#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProviderRegistry, RuntimeService } from '../src/host/agent/providers/registry.ts';
import { ClaudeAdapter } from '../src/host/agent/providers/claude.ts';
import { CodexAdapter } from '../src/host/agent/providers/codex.ts';
import { AntigravityAdapter } from '../src/host/agent/providers/antigravity.ts';
import { KimiAdapter } from '../src/host/agent/providers/kimi.ts';
import { DshAdapter } from '../src/host/agent/providers/dsh.ts';
import { checkRealSmokeAuthorization } from './smoke-guard.mjs';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from '../test/inbox-fixture.ts';

const auth = checkRealSmokeAuthorization(process.env, process.argv.slice(2));
if (!auth.ok) {
  console.error(auth.reason);
  process.exit(2);
}
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/smoke');
mkdirSync(output, { recursive: true });
const fixtureRoot = mkdtempSync(path.join(output, 'parallel-'));
const repository = path.join(fixtureRoot, 'repository');
mkdirSync(repository, { recursive: true });
function git(...args) {
  const result = spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8', shell: false });
  if (result.status !== 0) throw new Error(result.stderr);
}
git('init');
git('config', 'user.email', 'multica-smoke@example.invalid');
git('config', 'user.name', 'Multica Smoke');
writeFileSync(path.join(repository, 'README.md'), '# Multica synthetic parallel smoke\n');
git('add', 'README.md');
git('commit', '-m', 'Initial smoke fixture');
const requestedProviders = (process.env.MULTICA_SMOKE_PROVIDERS ?? 'claude,codex,antigravity,kimi,dsh').split(',').map((value) => value.trim()).filter(Boolean);
const providers = ['claude', 'codex', 'antigravity', 'kimi', 'dsh'].filter((provider) => requestedProviders.includes(provider));
if (!providers.length) throw new Error('MULTICA_SMOKE_PROVIDERS must name at least one supported Provider');
const evidence = {
  startedAt: new Date().toISOString(),
  repository,
  providers: Object.fromEntries(providers.map((provider) => [provider, { status: 'not-tested', cliVersion: null, checks: {} }])),
  errors: [],
};
const cleanups = [];
const t = { after: (callback) => cleanups.push(callback) };
let scheduler;
let supervisor;
try {
  const fixture = createInboxFixture(t);
  const registry = new ProviderRegistry({ enabledProviders: providers, machineName: 'Synthetic smoke machine' });
  const runtimes = new RuntimeService(fixture.db, registry);
  for (const provider of providers) {
    const executable = registry.executable(provider);
    if (!executable) continue;
    if (provider === 'claude') registry.register(new ClaudeAdapter(executable, { receiptTimeoutMs: 10000 }));
    else if (provider === 'codex') registry.register(new CodexAdapter(executable, { handshakeTimeoutMs: 30000, receiptTimeoutMs: 10000 }));
    else if (provider === 'antigravity') registry.register(new AntigravityAdapter(executable, { stateDir: fixtureRoot, startupTimeoutMs: 30000 }));
    else if (provider === 'kimi') registry.register(new KimiAdapter(executable));
    else if (provider === 'dsh') registry.register(new DshAdapter(executable));
  }
  const probes = await runtimes.scan(fixture.workspace.id);
  for (const probe of probes) {
    const item = evidence.providers[probe.provider];
    item.cliVersion = probe.version;
    item.probe = { status: probe.status, capabilities: probe.capabilities, error: probe.error };
    if (probe.status !== 'online') continue;
    const runtime = runtimes.list(fixture.workspace.id).find((entry) => entry.provider === probe.provider);
    const now = new Date().toISOString();
    fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(probe.provider, fixture.workspace.id, fixture.owner.id, probe.provider, runtime.id, 'worktree', 'isolated-autonomous', now, now);
    item.agentId = probe.provider;
  }
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => repository,
    allowInPlace: false,
    isolatedAutonomy: true,
    interrupt: async (run) => supervisor.interrupt(run),
    steer: async (run, guidance) => supervisor.steer(run, guidance),
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: false });
  const permissions = new RunPermissionService(fixture.db, runs, { allowInPlace: false, isolatedAutonomy: true, confirm: async () => true });
  supervisor = new AgentSupervisor(fixture.db, runs, workdirs, permissions, {
    stateDir: fixture.stateDir,
    eventMaxBytes: 262144,
    runTimeoutMs: 180000,
    resolveAdapter: (runtimeId) => {
      const runtime = fixture.raw.prepare('SELECT provider FROM runtimes WHERE id=?').get(runtimeId);
      return registry.adapter(runtime.provider);
    },
    loadSecrets: async () => ({}),
  });
  scheduler = new RunScheduler(runs, fixture.db, { globalMaxConcurrentRuns: 3, onClaim: (run) => supervisor.execute(run) });
  const work = [];
  for (const provider of providers) {
    if (!evidence.providers[provider].agentId) continue;
    const marker = `${provider}-${crypto.randomUUID()}`;
    const issue = (await fixture.issues.create(fixture.workspace.id, {
      title: `${provider} real parallel smoke`, description: `Create ${provider}-smoke.txt containing exactly ${marker}. Reply with ${marker}.`, requestId: crypto.randomUUID(),
    })).issue;
    const outcome = runs.dispatch({
      workspaceId: fixture.workspace.id,
      issueId: issue.id,
      assigneeType: 'agent',
      assigneeId: provider,
      triggerType: 'manual',
      prompt: `Create ${provider}-smoke.txt containing exactly ${marker}. Reply with ${marker}. Work only in this synthetic worktree.`,
    });
    work.push({ provider, issue, runId: outcome.runId, marker, file: `${provider}-smoke.txt` });
    evidence.providers[provider].status = 'running';
  }
  if (work.length) await scheduler.tick();
  const deadline = Date.now() + 240000;
  while (work.some((item) => !['completed', 'failed', 'cancelled'].includes(runs.get(fixture.workspace.id, item.runId)?.status)) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await scheduler.idle();
  for (const item of work) {
    const target = evidence.providers[item.provider];
    const run = runs.get(fixture.workspace.id, item.runId);
    const events = runs.events(fixture.workspace.id, item.runId, 0, 1000);
    const issue = fixture.issues.get(fixture.workspace.id, item.issue.id);
    const comments = fixture.comments.list(fixture.workspace.id, item.issue.id);
    const worktreeFile = path.join(run.workdirPath, item.file);
    target.status = run.status === 'completed' ? 'passed' : 'failed';
    target.checks = {
      completed: run.status === 'completed',
      isolatedWorktree: run.workdirPath !== repository && run.workdirPath.includes(item.runId),
      transcriptAttribution: events.length > 0 && events.every((event) => event.runId === item.runId && event.provider === item.provider),
      finalComment: comments.length === 1 && comments[0].sourceRunId === item.runId,
      markerFile: existsSync(worktreeFile) && readFileSync(worktreeFile, 'utf8').includes(item.marker),
      inReview: issue.status === 'in_review',
      cleanupConfirmed: run.processCleanupConfirmed === true,
    };
    target.run = { id: item.runId, status: run.status, failureReason: run.failureReason, error: run.error, workdirPath: run.workdirPath, eventCount: events.length };
    if (Object.values(target.checks).some((value) => value !== true)) target.status = 'failed';
  }
  const unread = fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread;
  evidence.inboxUnread = unread;
  evidence.checks = { inbox: unread >= work.length };
  if (!evidence.checks.inbox) evidence.errors.push('Expected one Inbox notification per completed Run');
} catch (cause) {
  evidence.errors.push(cause instanceof Error ? cause.message : String(cause));
} finally {
  if (scheduler) await scheduler.stop().catch(() => undefined);
  for (const cleanup of cleanups.reverse()) await cleanup();
  evidence.completedAt = new Date().toISOString();
  const resultPath = path.join(output, 'parallel-result.json');
  writeFileSync(resultPath, `${JSON.stringify(evidence, null, 2)}\n`);
  rmSync(fixtureRoot, { recursive: true, force: true });
  console.log(`Real parallel agent smoke evidence=${resultPath}`);
  console.log(JSON.stringify(Object.fromEntries(providers.map((provider) => [provider, evidence.providers[provider].status])), null, 2));
}
const unavailable = providers.filter((provider) => evidence.providers[provider].status === 'not-tested');
const failed = providers.filter((provider) => evidence.providers[provider].status === 'failed');
if (failed.length || evidence.errors.length || unavailable.length === providers.length) process.exitCode = 2;
