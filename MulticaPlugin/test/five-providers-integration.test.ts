import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { ProviderRegistry, RuntimeService } from '../src/host/agent/providers/registry.ts';
import { ClaudeAdapter } from '../src/host/agent/providers/claude.ts';
import { CodexAdapter } from '../src/host/agent/providers/codex.ts';
import { AntigravityAdapter } from '../src/host/agent/providers/antigravity.ts';
import { KimiAdapter } from '../src/host/agent/providers/kimi.ts';
import { DshAdapter } from '../src/host/agent/providers/dsh.ts';
import type { ProviderAdapter } from '../src/host/agent/providers/types.ts';
import type { ModelDescriptor } from '../src/shared/runtime-protocol/index.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { ProviderId } from '../src/shared/runtime-protocol/index.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

const PROVIDERS: ProviderId[] = ['claude', 'codex', 'antigravity', 'kimi', 'dsh'];
const COMMANDS: Record<ProviderId, string> = { claude: 'claude', codex: 'codex', antigravity: 'agy', kimi: 'kimi', dsh: 'dsh' };
const FIXTURE_FILES: Record<ProviderId, string> = {
  claude: 'fake-claude-cli.ts',
  codex: 'fake-codex-app-server.ts',
  antigravity: 'fake-antigravity-cli.ts',
  kimi: 'fake-kimi-acp.ts',
  dsh: 'fake-dsh-stdio.ts',
};

interface ModelSpec { model: string; effort: string | null }

const MODEL_SPECS: Record<ProviderId, ModelSpec> = {
  claude: { model: 'claude-test', effort: 'high' },
  codex: { model: 'gpt-codex-synthetic', effort: 'medium' },
  antigravity: { model: 'antigravity-test', effort: null },
  kimi: { model: 'kimi-code/k3', effort: 'high' },
  dsh: { model: 'deepseek-official/deepseek-v4-flash', effort: 'high' },
};

function catalogItems(provider: ProviderId): ModelDescriptor[] {
  const spec = MODEL_SPECS[provider];
  return [{
    id: spec.model,
    label: `${provider} synthetic model`,
    isDefault: true,
    efforts: spec.effort ? [{ id: spec.effort, label: spec.effort.toUpperCase() }] : [],
    ...(spec.effort ? { defaultEffort: spec.effort } : {}),
  }];
}

function git(root: string, args: string[]): void {
  const result = spawnSync('git', ['-C', root, ...args], { shell: false, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function processListContains(executables: string[]): boolean {
  const list = execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' });
  return executables.some((executable) => list.includes(executable));
}

async function setupFive(t: TestContext, options: {
  crashCodex?: boolean;
  kimiCatalogConfig?: Record<string, unknown>;
} = {}) {
  let cleanupResources: () => Promise<void> = async () => undefined;
  t.after(async () => { await cleanupResources(); });
  const fixture = createInboxFixture(t);
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-five-'));
  const fakeBin = path.join(root, 'fake-bin');
  const fakeHome = path.join(root, 'home');
  const dshHome = path.join(fakeHome, '.dsh');
  mkdirSync(fakeBin, { recursive: true });
  mkdirSync(path.join(dshHome, 'profiles', 'multica'), { recursive: true });
  mkdirSync(path.join(dshHome, 'profiles', 'default'), { recursive: true });
  writeFileSync(path.join(dshHome, 'profiles', 'default', 'sentinel.txt'), 'real-default-profile-sentinel');
  writeFileSync(path.join(dshHome, 'profiles', 'multica', 'package.json'), JSON.stringify({
    dependencies: { '@multica-ai/dsh-runtime': '1.0.0' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@multica-ai/dsh-runtime'] } },
  }, null, 2));

  const executables: string[] = [];
  const executableByProvider = new Map<ProviderId, string>();
  for (const provider of PROVIDERS) {
    const target = path.join(fakeBin, COMMANDS[provider]);
    const source = fileURLToPath(new URL(`./fixtures/${FIXTURE_FILES[provider]}`, import.meta.url));
    writeFileSync(target, `#!${process.execPath}\n` + transformSync(readFileSync(source, 'utf8').replace(/^#!.*$/m, ''), { loader: 'ts', format: 'esm', target: 'node24' }).code);
    chmodSync(target, 0o755);
    executables.push(target);
    executableByProvider.set(provider, target);
  }
  const baseKimiConfig: Record<string, unknown> = { mode: 'deliverable', configOptions: [{ id: 'thinking', category: 'thought_level', currentValue: 'low', options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }, { value: 'max', name: 'Max' }] }] };
  writeFileSync(`${path.join(fakeBin, 'kimi')}.config.json`, JSON.stringify({ ...baseKimiConfig, ...(options.kimiCatalogConfig ?? {}) }));
  writeFileSync(`${path.join(fakeBin, 'dsh')}.config.json`, JSON.stringify({ scenario: 'normal' }));

  const repository = path.join(root, 'repository');
  mkdirSync(repository, { recursive: true });
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
  git(repository, ['add', 'tracked.txt']);
  git(repository, ['commit', '-m', 'Initial fixture']);

  const childBaseEnv: NodeJS.ProcessEnv = {
    PATH: `${fakeBin}${path.delimiter}${path.dirname(process.execPath)}${path.delimiter}/usr/bin${path.delimiter}/bin`,
    HOME: fakeHome,
    DSH_HOME: dshHome,
  };
  const registryEnv = { PATH: fakeBin, HOME: fakeHome, DSH_HOME: dshHome };
  const registry = new ProviderRegistry({
    environment: registryEnv,
    enabledProviders: [...PROVIDERS],
    machineId: 'five-fake-machine',
    machineName: 'Five Fake Machine',
  });

  const adapters = new Map<ProviderId, ProviderAdapter>();
  const claude = new ClaudeAdapter(executableByProvider.get('claude')!, { receiptTimeoutMs: 200 });
  const codex = new CodexAdapter(executableByProvider.get('codex')!, { handshakeTimeoutMs: 3000, receiptTimeoutMs: 200 });
  const antigravity = new AntigravityAdapter(executableByProvider.get('antigravity')!, { stateDir: fixture.stateDir, startupTimeoutMs: 5000 });
  const kimi = new KimiAdapter(executableByProvider.get('kimi')!, { baseEnv: childBaseEnv, requestTimeoutMs: 5000, startupTimeoutMs: 5000, drainQuietMs: 80, drainMaxMs: 500 });
  const dsh = new DshAdapter(executableByProvider.get('dsh')!, { baseEnv: childBaseEnv, dshHome, probeTimeoutMs: 5000, cancelGraceMs: 300, postResultGraceMs: 300 });

  // Claude/Codex/Antigravity fixtures are execution fixtures rather than catalog probes;
  // give them deterministic catalog descriptors so catalog gating is exercised end-to-end.
  for (const [adapter, provider] of ([[claude, 'claude'], [codex, 'codex'], [antigravity, 'antigravity']] as Array<[ProviderAdapter, ProviderId]>)) {
    adapter.models = async () => ({ status: 'ready', items: catalogItems(provider), error: null });
    adapter.probe = async () => ({
      version: `${provider}-fake-1.0.0`,
      capabilities: { structuredEvents: true, resume: true, steering: false, modelCatalog: true, interrupt: true },
      models: catalogItems(provider).map((item) => item.id),
    });
  }
  for (const [provider, adapter] of [['claude', claude], ['codex', codex], ['antigravity', antigravity], ['kimi', kimi], ['dsh', dsh]] as const) {
    registry.register(adapter);
    adapters.set(provider, adapter);
  }

  const runtimes = new RuntimeService(fixture.db, registry, { defaultConcurrency: 2 });
  const probes = await runtimes.scan(fixture.workspace.id);
  assert.deepEqual(probes.map((probe) => [probe.provider, probe.status]), PROVIDERS.map((p) => [p, 'online']), JSON.stringify(probes));
  for (const provider of PROVIDERS) {
    const resolved = registry.executable(provider);
    assert.ok(resolved && path.dirname(resolved) === realpathSync(fakeBin), `${provider} resolves inside fakeBin, got ${resolved}`);
    const runtimeView = runtimes.list(fixture.workspace.id).find((entry) => entry.provider === provider)!;
    const catalog = await runtimes.models(fixture.workspace.id, runtimeView.id);
    assert.equal(catalog.modelCatalogStatus, 'ready', `${provider} catalog ready: ${JSON.stringify(catalog)}`);
    assert.ok(catalog.modelCatalogItems?.some((item) => item.id === MODEL_SPECS[provider].model), `${provider} selected model present in catalog: ${JSON.stringify(catalog.modelCatalogItems)}`);
  }

  const releaseFile = path.join(root, 'release-providers');
  const agentIds = new Map<ProviderId, string>();
  const runtimeIds = new Map<ProviderId, string>();
  for (const provider of PROVIDERS) {
    const runtime = runtimes.list(fixture.workspace.id).find((entry) => entry.provider === provider)!;
    runtimeIds.set(provider, runtime.id);
    const agentId = crypto.randomUUID();
    const now = new Date().toISOString();
    fixture.raw.prepare(`INSERT INTO agents (
      id,workspace_id,owner_member_id,name,instructions,runtime_id,model,reasoning_effort,workdir_mode,permission_mode,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      agentId, fixture.workspace.id, fixture.owner.id, `Agent ${provider}`, 'Complete synthetic issue', runtime.id,
      MODEL_SPECS[provider].model, MODEL_SPECS[provider].effort, 'worktree', 'isolated-autonomous', now, now,
    );
    agentIds.set(provider, agentId);
  }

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
  const permissions = new RunPermissionService(fixture.db, runs, { allowInPlace: true, isolatedAutonomy: true, confirm: async () => true });
  supervisor = new AgentSupervisor(fixture.db, runs, workdirs, permissions, {
    stateDir: fixture.stateDir,
    eventMaxBytes: 65536,
    rawLogMaxBytes: 4 * 1024 * 1024,
    terminateGraceMs: 500,
    cleanupConfirmMs: 5000,
    resolveAdapter: (runtimeId) => {
      const row = fixture.raw.prepare('SELECT provider FROM runtimes WHERE id=?').get(runtimeId) as { provider: ProviderId };
      return adapters.get(row.provider)!;
    },
    loadSecrets: async (agentId) => {
      const provider = [...agentIds.entries()].find(([, id]) => id === agentId)?.[0] ?? 'claude';
      return {
        FAKE_CLAUDE_MODE: 'normal',
        FAKE_CODEX_MODE: options.crashCodex && provider === 'codex' ? 'crash' : 'normal',
        FAKE_AGY_MODE: 'normal',
        FAKE_PROVIDER_RELEASE_FILE: releaseFile,
        SYNTHETIC_SECRET: 'secret-value',
      };
    },
  });
  const scheduler = new RunScheduler(runs, fixture.db, {
    globalMaxConcurrentRuns: 6,
    onClaim: (run) => supervisor.execute(run),
  });
  cleanupResources = async () => {
    try { writeFileSync(releaseFile, 'release'); } catch { /* already removed */ }
    await scheduler.stop().catch(() => undefined);
    await supervisor.stopAll().catch(() => undefined);
    rmSync(root, { recursive: true, force: true });
  };

  async function waitFor(predicate: () => boolean, label: string, timeoutMs = 15000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  return {
    fixture, root, fakeBin, fakeHome, dshHome, repository, releaseFile, executables,
    executableByProvider, adapters, runtimes, runs, scheduler, supervisor, agentIds, runtimeIds,
    baseKimiConfig, waitFor,
  };
}

test('five fake CLIs run five Issue Runs in parallel through real adapters with model snapshots, tool events, and process isolation', { skip: process.platform === 'win32', timeout: 60000 }, async (t) => {
  const s = await setupFive(t);
  const work = new Map<ProviderId, { issueId: string; runId: string }>();
  for (const provider of PROVIDERS) {
    const issue = (await s.fixture.issues.create(s.fixture.workspace.id, { title: `${provider} five-way parallel`, assigneeType: 'agent', assigneeId: s.agentIds.get(provider)!, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
    const outcome = s.runs.dispatch({
      workspaceId: s.fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: s.agentIds.get(provider)!,
      triggerType: 'manual', prompt: `Run ${provider} fixture`,
    });
    work.set(provider, { issueId: issue.id, runId: outcome.runId! });
  }
  assert.equal(await s.scheduler.tick(), 5);
  await s.waitFor(() => {
    const statuses = [...work.entries()].map(([provider, { runId }]) => ({ provider, run: s.runs.get(s.fixture.workspace.id, runId)! }));
    const failed = statuses.filter((entry) => entry.run.status === 'failed');
    if (failed.length) throw new Error("Runs failed before reaching running: " + JSON.stringify(failed.map((f) => ({ provider: f.provider, error: f.run.error }))));
    return statuses.every((entry) => entry.run.status === 'running');
  }, 'all five Runs running');

  writeFileSync(s.releaseFile, 'release');
  await s.scheduler.idle();
  await s.waitFor(() => [...work.values()].every(({ runId }) => ['completed', 'failed', 'cancelled'].includes(s.runs.get(s.fixture.workspace.id, runId)?.status ?? '')), 'all five Runs terminal');

  for (const provider of PROVIDERS) {
    const ids = work.get(provider)!;
    const run = s.runs.get(s.fixture.workspace.id, ids.runId)!;
    assert.equal(run.status, 'completed', `${provider}: ${run.error}`);
    assert.equal(run.model, MODEL_SPECS[provider].model, `${provider} Run snapshot model`);
    assert.equal(run.reasoningEffort, MODEL_SPECS[provider].effort, `${provider} Run snapshot effort`);
    assert.equal(run.modelSnapshotSource, 'agent');
    assert.equal(run.processCleanupConfirmed, true);
    assert.ok(run.usage && typeof run.usage === 'object', `${provider} usage recorded`);
    if (provider === 'kimi' || provider === 'dsh' || provider === 'claude') assert.ok(run.effectiveModel, `${provider} effectiveModel recorded: ${run.effectiveModel}`);
    if (provider === 'dsh') assert.equal(run.effectiveModel, 'deepseek-official/deepseek-v4-flash');

    const events = s.runs.events(s.fixture.workspace.id, run.id);
    assert.ok(events.every((event) => event.provider === provider), `${provider} events attributed only to ${provider}`);
    assert.ok(events.some((event) => event.event.type === 'tool_use'), `${provider} has tool_use event`);
    assert.ok(events.some((event) => event.event.type === 'tool_result'), `${provider} has tool_result event`);
    assert.equal(s.fixture.comments.list(s.fixture.workspace.id, ids.issueId).length, 1, `${provider} exactly one final comment`);
    assert.equal(s.fixture.issues.get(s.fixture.workspace.id, ids.issueId)?.status, 'in_review');
  }

  // Verify prompt-time model application inside Kimi and DSH protocol logs.
  const kimiRpc = readFileSync(`${s.executableByProvider.get('kimi')}.rpc.jsonl`, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((entry) => entry.dir === 'in').map((entry) => entry.msg);
  const setModel = kimiRpc.find((msg) => msg.method === 'session/set_model');
  assert.equal(setModel?.params?.modelId, 'kimi-code/k3');
  assert.ok(kimiRpc.findIndex((msg) => msg.method === 'session/set_model') < kimiRpc.findIndex((msg) => msg.method === 'session/prompt'));
  const setEffort = kimiRpc.find((msg) => msg.method === 'session/set_config_option');
  assert.equal(setEffort?.params?.value, 'high');

  const dshExec = readFileSync(`${s.executableByProvider.get('dsh')}.commands.jsonl`, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).find((cmd) => cmd.type === 'execute');
  assert.deepEqual(dshExec.model, { provider: 'deepseek-official', id: 'deepseek-v4-flash' });
  assert.equal(dshExec.reasoning_effort, 'high');

  // Audit: zero profile installs, zero default profile access, zero real CLI resolution, zero residual processes.
  const dshCalls = readFileSync(`${s.executableByProvider.get('dsh')}.calls.jsonl`, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.ok(!dshCalls.some((call) => call.kind === 'plugin-add' || call.kind === 'default-profile-touched'));
  assert.equal(readFileSync(path.join(s.dshHome, 'profiles', 'default', 'sentinel.txt'), 'utf8'), 'real-default-profile-sentinel');
  assert.equal(processListContains(s.executables), false, 'no fake CLI process remains after completion');
});

test('model catalog discovery failure preserves prior verified catalog without blocking other providers, and ready-catalog drift fails before prompt', { skip: process.platform === 'win32', timeout: 60000 }, async (t) => {
  const s = await setupFive(t);
  const kimiRuntime = s.runtimeIds.get('kimi')!;
  const before = s.runtimes.list(s.fixture.workspace.id).find((entry) => entry.id === kimiRuntime)!;
  assert.equal(before.modelCatalogStatus, 'ready');
  const beforeItems = before.modelCatalogItems;

  // Make real Kimi ACP session/new fail now, then refresh models via real adapter discovery.
  const kimiExe = s.executableByProvider.get('kimi')!;
  writeFileSync(`${kimiExe}.config.json`, JSON.stringify({ ...s.baseKimiConfig, newError: { code: -32000, message: 'synthetic model catalog outage' } }));
  await new Promise((resolve) => setTimeout(resolve, 30));
  const failedRefresh = await s.runtimes.models(s.fixture.workspace.id, kimiRuntime);
  assert.equal(failedRefresh.modelCatalogStatus, 'unavailable');
  assert.deepEqual(failedRefresh.modelCatalogItems, beforeItems, 'failed refresh keeps previous verified items');
  assert.equal(failedRefresh.modelCatalogUpdatedAt, before.modelCatalogUpdatedAt, 'failed refresh must not fake a new verified timestamp');

  // Restore Kimi fixture and test ready-catalog model drift on DSH only while other four providers run fine.
  writeFileSync(`${kimiExe}.config.json`, JSON.stringify(s.baseKimiConfig));
  const dshExe = s.executableByProvider.get('dsh')!;

  const driftModel = 'deepseek-official/removed-from-catalog';
  s.fixture.raw.prepare('UPDATE agents SET model=? WHERE id=?').run(driftModel, s.agentIds.get('dsh')!);

  const healthy = ['claude', 'antigravity', 'kimi', 'codex'] as ProviderId[];
  const runIds: Record<string, string> = {};
  for (const provider of [...healthy, 'dsh'] as ProviderId[]) {
    const issue = (await s.fixture.issues.create(s.fixture.workspace.id, { title: `${provider} isolation`, assigneeType: 'agent', assigneeId: s.agentIds.get(provider)!, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
    const outcome = s.runs.dispatch({
      workspaceId: s.fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: s.agentIds.get(provider)!,
      triggerType: 'manual', prompt: `Run ${provider} isolation fixture`,
    });
    runIds[provider] = outcome.runId!;
  }
  writeFileSync(s.releaseFile, 'release');
  await s.scheduler.tick();
  await s.scheduler.idle();
  await s.waitFor(() => Object.values(runIds).every((id) => ['completed', 'failed', 'cancelled'].includes(s.runs.get(s.fixture.workspace.id, id)?.status ?? '')), 'isolation runs settled');

  for (const provider of healthy) {
    const run = s.runs.get(s.fixture.workspace.id, runIds[provider]!)!;
    assert.equal(run.status, 'completed', `${provider} unaffected by catalog failure/drift: ${run.error}`);
  }
  const driftRun = s.runs.get(s.fixture.workspace.id, runIds.dsh!)!;
  assert.equal(driftRun.status, 'failed');
  assert.equal(driftRun.failureReason, 'model_error');
  const dshCommands = existsSync(`${dshExe}.commands.jsonl`) ? readFileSync(`${dshExe}.commands.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((cmd) => cmd.type === 'execute') : [];
  assert.equal(dshCommands.length, 0, 'rejected DSH model must never reach any stdio execute prompt');
});

test('single Provider crash is contained while remaining four fake CLIs complete with isolated transcripts and one failure Inbox item', { skip: process.platform === 'win32', timeout: 60000 }, async (t) => {
  const s = await setupFive(t, { crashCodex: true });
  writeFileSync(s.releaseFile, 'release');
  const runIds: Record<string, string> = {};
  for (const provider of PROVIDERS) {
    const issue = (await s.fixture.issues.create(s.fixture.workspace.id, { title: `${provider} crash isolation`, assigneeType: 'agent', assigneeId: s.agentIds.get(provider)!, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
    const outcome = s.runs.dispatch({
      workspaceId: s.fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: s.agentIds.get(provider)!,
      triggerType: 'manual', prompt: `Run ${provider} crash isolation`,
    });
    runIds[provider] = outcome.runId!;
  }
  await s.scheduler.tick();
  await s.scheduler.idle();
  await s.waitFor(() => Object.values(runIds).every((id) => ['completed', 'failed', 'cancelled'].includes(s.runs.get(s.fixture.workspace.id, id)?.status ?? '')), 'crash isolation runs settled');

  const codexRun = s.runs.get(s.fixture.workspace.id, runIds.codex!)!;
  assert.equal(codexRun.status, 'failed', JSON.stringify(codexRun));
  assert.equal(processListContains(s.executables), false);
  for (const provider of ['claude', 'antigravity', 'kimi', 'dsh'] as ProviderId[]) {
    const run = s.runs.get(s.fixture.workspace.id, runIds[provider]!)!;
    assert.equal(run.status, 'completed', `${provider} completed despite codex crash: ${run.error}`);
    assert.ok(s.runs.events(s.fixture.workspace.id, run.id).every((event) => event.provider === provider));
    assert.equal(s.fixture.comments.list(s.fixture.workspace.id, run.issueId!).length, 1);
  }
  assert.equal(s.fixture.comments.list(s.fixture.workspace.id, codexRun.issueId!).length, 0);
});
