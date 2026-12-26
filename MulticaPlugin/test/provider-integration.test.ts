import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ProviderId } from '../src/shared/runtime-protocol/index.ts';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { ClaudeAdapter } from '../src/host/agent/providers/claude.ts';
import { CodexAdapter } from '../src/host/agent/providers/codex.ts';
import { AntigravityAdapter } from '../src/host/agent/providers/antigravity.ts';
import type { ProviderAdapter } from '../src/host/agent/providers/types.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

function git(root: string, args: string[]): void {
  const result = spawnSync('git', ['-C', root, ...args], { shell: false, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function setup(t: TestContext, crashCodex = false) {
  let cleanup: () => Promise<void> = async () => undefined;
  t.after(() => cleanup());
  const fixture = createInboxFixture(t);
  const repository = mkdtempSync(path.join(TMP_ROOT, 'multica-provider-repo-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
  git(repository, ['add', 'tracked.txt']);
  git(repository, ['commit', '-m', 'Initial fixture']);
  const executables = new Map<ProviderId, string>();
  for (const [provider, fixtureName] of [['claude', 'fake-claude-cli.ts'], ['codex', 'fake-codex-app-server.ts'], ['antigravity', 'fake-antigravity-cli.ts']] as const) {
    const source = fileURLToPath(new URL(`./fixtures/${fixtureName}`, import.meta.url));
    const target = path.join(fixture.stateDir, `${provider}.ts`);
    copyFileSync(source, target);
    writeFileSync(target, readFileSync(target, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
    chmodSync(target, 0o755);
    executables.set(provider, target);
  }
  const releaseFile = path.join(fixture.stateDir, 'release-providers');
  let supervisor: AgentSupervisor;
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => repository,
    allowInPlace: true,
    isolatedAutonomy: true,
    interrupt: async (run) => supervisor.interrupt(run),
    steer: async (run, guidance) => supervisor.steer(run, guidance),
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const permissions = new RunPermissionService(fixture.db, runs, {
    allowInPlace: true, isolatedAutonomy: true, confirm: async () => true,
  });
  const agents = new Map<ProviderId, string>([['claude', fixture.agentId]]);
  for (const provider of ['codex', 'antigravity'] as const) {
    const runtimeId = crypto.randomUUID();
    const agentId = crypto.randomUUID();
    const now = new Date().toISOString();
    fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(runtimeId, fixture.workspace.id, 'machine', 'Local', provider, 'online', now, now);
    fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(agentId, fixture.workspace.id, fixture.owner.id, provider, runtimeId, 'worktree', 'isolated-autonomous', now, now);
    agents.set(provider, agentId);
  }
  const adapters = new Map<string, ProviderAdapter>();
  supervisor = new AgentSupervisor(fixture.db, runs, workdirs, permissions, {
    stateDir: fixture.stateDir,
    eventMaxBytes: 65536,
    rawLogMaxBytes: 1024 * 1024,
    resolveAdapter: (runtimeId) => {
      let adapter = adapters.get(runtimeId);
      if (!adapter) {
        const runtime = fixture.raw.prepare('SELECT provider FROM runtimes WHERE id=?').get(runtimeId) as { provider: ProviderId };
        const executable = executables.get(runtime.provider)!;
        if (runtime.provider === 'claude') adapter = new ClaudeAdapter(executable, { receiptTimeoutMs: 100 });
        else if (runtime.provider === 'codex') adapter = new CodexAdapter(executable, { handshakeTimeoutMs: 1000, receiptTimeoutMs: 100 });
        else adapter = new AntigravityAdapter(executable, { stateDir: fixture.stateDir, startupTimeoutMs: 1000 });
        adapters.set(runtimeId, adapter);
      }
      return adapter;
    },
    loadSecrets: async () => ({
      FAKE_CLAUDE_MODE: 'normal',
      FAKE_CODEX_MODE: crashCodex ? 'crash' : 'normal',
      FAKE_AGY_MODE: 'normal',
      FAKE_PROVIDER_RELEASE_FILE: releaseFile,
      SYNTHETIC_SECRET: 'secret-value',
    }),
  });
  const scheduler = new RunScheduler(runs, fixture.db, {
    globalMaxConcurrentRuns: 3,
    onClaim: (run) => supervisor.execute(run),
  });
  cleanup = async () => {
    writeFileSync(releaseFile, 'release');
    await scheduler.stop();
  };
  return { ...fixture, runs, scheduler, agents, executables, releaseFile };
}

async function dispatch(fixture: ReturnType<typeof setup>, provider: ProviderId) {
  const issue = (await fixture.issues.create(fixture.workspace.id, {
    title: `${provider} parallel fixture`, assigneeType: 'agent', assigneeId: fixture.agents.get(provider)!, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}`,
  })).issue;
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agents.get(provider)!,
    triggerType: 'manual',
    prompt: `${provider} parallel fixture`,
  });
  assert.equal(outcome.status, 'queued');
  return { issue, run: fixture.runs.get(fixture.workspace.id, outcome.runId!)!, provider };
}

async function waitStatus(fixture: ReturnType<typeof setup>, runId: string, status: string): Promise<void> {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (fixture.runs.get(fixture.workspace.id, runId)?.status === status) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Run ${runId} did not reach ${status}`);
}

function processListContains(executables: Map<ProviderId, string>): boolean {
  const list = execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
  return [...executables.values()].some((executable) => list.includes(executable));
}

test('three real adapters run fake CLIs concurrently with isolated events, comments, and no residual processes', { skip: process.platform === 'win32', timeout: 15000 }, async (t) => {
  const fixture = setup(t);
  const work = await Promise.all((['claude', 'codex', 'antigravity'] as ProviderId[]).map((provider) => dispatch(fixture, provider)));
  assert.equal(await fixture.scheduler.tick(), 3);
  for (const item of work) await waitStatus(fixture, item.run.id, 'running');
  assert.equal(processListContains(fixture.executables), true);
  writeFileSync(fixture.releaseFile, 'release');
  await fixture.scheduler.idle();
  for (const item of work) {
    const final = fixture.runs.get(fixture.workspace.id, item.run.id)!;
    assert.equal(final.status, 'completed', `${item.provider}: ${final.error}`);
    assert.equal(fixture.issues.get(fixture.workspace.id, item.issue.id)?.status, 'in_review');
    assert.equal(fixture.comments.list(fixture.workspace.id, item.issue.id).length, 1);
    const events = fixture.runs.events(fixture.workspace.id, item.run.id);
    assert.ok(events.some((event) => event.event.type === 'tool_use'), item.provider);
    assert.ok(events.some((event) => event.event.type === 'tool_result'), item.provider);
    assert.ok(events.every((event) => event.runId === item.run.id));
    assert.ok(events.every((event) => event.provider === item.provider));
    assert.equal(JSON.stringify(events).includes('secret-value'), false);
  }
  await fixture.scheduler.stop();
  assert.equal(processListContains(fixture.executables), false);
});

test('one provider crash cannot block or corrupt the other providers', { skip: process.platform === 'win32', timeout: 15000 }, async (t) => {
  const fixture = setup(t, true);
  const claude = await dispatch(fixture, 'claude');
  const codex = await dispatch(fixture, 'codex');
  const agy = await dispatch(fixture, 'antigravity');
  assert.equal(await fixture.scheduler.tick(), 3);
  await waitStatus(fixture, claude.run.id, 'running');
  await waitStatus(fixture, agy.run.id, 'running');
  await waitStatus(fixture, codex.run.id, 'failed');
  assert.equal(fixture.issues.get(fixture.workspace.id, codex.issue.id)?.status, 'todo');
  assert.equal(fixture.issues.get(fixture.workspace.id, claude.issue.id)?.status, 'in_progress');
  assert.equal(fixture.issues.get(fixture.workspace.id, agy.issue.id)?.status, 'in_progress');
  writeFileSync(fixture.releaseFile, 'release');
  await fixture.scheduler.idle();
  assert.equal(fixture.runs.get(fixture.workspace.id, claude.run.id)?.status, 'completed');
  assert.equal(fixture.runs.get(fixture.workspace.id, agy.run.id)?.status, 'completed');
  assert.equal(fixture.comments.list(fixture.workspace.id, codex.issue.id).length, 0);
  assert.ok(fixture.runs.events(fixture.workspace.id, codex.run.id).every((event) => event.provider === 'codex'));
  assert.ok((fixture.raw.prepare(`SELECT count(*) AS count FROM inbox_items WHERE issue_id=? AND type='task_failed'`).get(codex.issue.id) as { count: number }).count === 1);
  await fixture.scheduler.stop();
  assert.equal(processListContains(fixture.executables), false);
});
