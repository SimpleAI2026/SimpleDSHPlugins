import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { Context } from '@deepseek-ai/cordis';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { apply as applyHost } from '../src/host/index.ts';
import { DEFAULT_CONFIG, type MulticaConfig } from '../src/host/config.ts';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase, withTransaction } from '../src/host/db/transaction.ts';
import { appendOutbox, pruneOutbox } from '../src/host/db/outbox.ts';
import { createSecretStore } from '../src/host/secrets.ts';
import { DomainError } from '../src/host/modules/issue/rules.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { AttachmentService } from '../src/host/modules/issue/attachment-service.ts';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunRecoveryService } from '../src/host/modules/run/recovery.ts';
import { createRunActions } from '../src/host/modules/run/actions.ts';
import { InboxService } from '../src/host/modules/inbox/service.ts';
import { AgentService } from '../src/host/modules/team/agent-service.ts';
import { createApiHandler, type ActionDefinition } from '../src/host/routes/api.ts';
import { JobProjectionService } from '../src/host/jobs.ts';
import { createRunTool } from '../src/host/tools/run.ts';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import { filterClaudeArgs } from '../src/host/agent/providers/claude-protocol.ts';
import { filterAntigravityArgs } from '../src/host/agent/providers/antigravity.ts';
import { DshAdapter } from '../src/host/agent/providers/dsh.ts';
import { KimiAdapter } from '../src/host/agent/providers/kimi.ts';
import { ProviderRegistry, RuntimeService, type ProviderProbeResult } from '../src/host/agent/providers/registry.ts';
import type { ProviderAdapter } from '../src/host/agent/providers/types.ts';
import type { BridgeRequest } from '../src/shared/agent-bridge-protocol/index.ts';
import type { ModelCatalogResult } from '../src/shared/runtime-protocol/index.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FAKE_DSH = fileURLToPath(new URL('./fixtures/fake-dsh-stdio.ts', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

function runsFixture(t: TestContext, interrupt?: (run: RunView) => Promise<{ confirmed: boolean; error?: string }>) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => fixture.stateDir,
    allowInPlace: true,
    isolatedAutonomy: true,
    ...(interrupt ? { interrupt } : {}),
  });
  return { ...fixture, runs };
}

async function queuedRun(fixture: ReturnType<typeof runsFixture>, title = 'Hardening run') {
  const issue = (await fixture.issues.create(fixture.workspace.id, {
    title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: crypto.randomUUID(),
  })).issue;
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId,
    triggerType: 'manual', prompt: title, inPlaceAuthorized: true,
  });
  assert.equal(outcome.status, 'queued');
  return { issue, run: fixture.runs.get(fixture.workspace.id, outcome.runId!)! };
}

async function runningRun(fixture: ReturnType<typeof runsFixture>, title?: string) {
  const value = await queuedRun(fixture, title);
  await fixture.runs.transition(fixture.workspace.id, value.run.id, 'dispatched', { lease: crypto.randomUUID() });
  await fixture.runs.transition(fixture.workspace.id, value.run.id, 'running', { pid: 12345, processStartedAt: new Date().toISOString() });
  return { issue: value.issue, run: fixture.runs.get(fixture.workspace.id, value.run.id)! };
}

function hostHarness(t: TestContext) {
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-host-hardening-'));
  const disposers: Array<(() => void | Promise<void>) | void> = [];
  const intervals = new Map<number, () => void>();
  const originalSetInterval = globalThis.setInterval;
  (globalThis as unknown as { setInterval: unknown }).setInterval = (callback: () => void, milliseconds: number) => {
    intervals.set(milliseconds, callback);
    return milliseconds;
  };
  const tools = { register: () => () => undefined };
  const ctx = {
    tools,
    effect(setup: () => (() => void | Promise<void>) | void) { disposers.push(setup()); },
    inject() {},
    get(name: string) {
      if (name === 'workingDirectory') return { path: stateDir };
      return undefined;
    },
  } as unknown as Context;
  const config: MulticaConfig = { ...DEFAULT_CONFIG, providerPaths: {}, enabledProviders: [], stateDir };
  applyHost(ctx, config);
  let disposed = false;
  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers.reverse()) {
      try { await dispose?.(); } catch { /* test cleanup continues after the asserted failure */ }
    }
  };
  t.after(async () => {
    (globalThis as unknown as { setInterval: unknown }).setInterval = originalSetInterval;
    await dispose();
    rmSync(stateDir, { recursive: true, force: true });
  });
  return { stateDir, intervals, dispose, cleanup: disposers.at(-1)! };
}

function apiRequest(action: string, payload: unknown, workspaceId?: string) {
  return new Request('http://localhost/api/multica', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contractVersion: 1, action, workspaceId, requestId: crypto.randomUUID(), payload }),
  });
}

test('TEST-02 issue.delete removes workdirs and committed disk artifacts', async (t) => {
  const fixture = createInboxFixture(t);
  const issue = await fixture.issue('Delete with execution artifacts');
  const runId = fixture.run(issue.id, 'completed');
  const workdir = path.join(fixture.stateDir, 'worktrees', runId);
  mkdirSync(workdir, { recursive: true });
  writeFileSync(path.join(workdir, 'artifact.txt'), 'worktree artifact');
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO run_workdirs (run_id,workspace_id,original_path,actual_path,mode,base_commit,branch,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(runId, fixture.workspace.id, fixture.stateDir, workdir, 'worktree', 'base', 'multica/test', now, now);
  const attachments = new AttachmentService(fixture.db, fixture.stateDir);
  const attachment = await attachments.create({ workspaceId: fixture.workspace.id, ownerType: 'issue', ownerId: issue.id, filename: 'proof.txt', contentType: 'text/plain', bytes: new TextEncoder().encode('attachment') });
  const attachmentPath = path.join(fixture.stateDir, attachment.relativePath);
  assert.equal(existsSync(attachmentPath), true);
  await assert.doesNotReject(() => fixture.issues.delete(fixture.workspace.id, issue.id, { confirm: true, requestId: 'delete-with-workdir' }));
  assert.equal((fixture.raw.prepare('SELECT count(*) AS count FROM run_workdirs WHERE run_id=?').get(runId) as { count: number }).count, 0);
  assert.equal((fixture.raw.prepare('SELECT count(*) AS count FROM attachments WHERE owner_id=?').get(issue.id) as { count: number }).count, 0);
  assert.equal(existsSync(workdir), false);
  assert.equal(existsSync(attachmentPath), false);
});

test('TEST-03 managed arguments reject privilege escalation on save and launch', async (t) => {
  const dangerous = ['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--allowedTools', 'Bash', '--add-dir', '/tmp', '--max-turns', '2'];
  const filtered = filterClaudeArgs(dangerous);
  assert.deepEqual(filtered.args, ['--max-turns', '2']);
  assert.ok(filtered.blocked.includes('--dangerously-skip-permissions'));
  assert.ok(filterAntigravityArgs(['--dangerously-skip-permissions']).blocked.includes('--dangerously-skip-permissions'));
  const fixture = createInboxFixture(t);
  const agents = new AgentService(fixture.db, { secrets: createSecretStore({ get: () => undefined } as unknown as Context) });
  const created = await agents.create(fixture.workspace.id, { name: 'Least privilege', instructions: '', runtimeId: fixture.runtimeId, customArgs: dangerous, maxConcurrentTasks: 2, workdirMode: 'worktree', permissionMode: 'default', requestId: 'safe-args' });
  assert.deepEqual(created.agent.customArgs, ['--max-turns', '2']);
  assert.ok(created.blockedArgs.includes('--allowedTools'));
  assert.ok(created.blockedArgs.includes('--add-dir'));
});

test('TEST-04 late stdin errors stay inside the managed process', async (t) => {
  const managed = spawnManagedProcess({ executable: process.execPath, args: ['-e', 'setTimeout(() => process.exit(0), 5000)'] });
  t.after(async () => { await managed.stop(); });
  await managed.ready;
  const uncaught: unknown[] = [];
  const listener = (cause: unknown) => { uncaught.push(cause); };
  process.on('uncaughtException', listener);
  t.after(() => process.off('uncaughtException', listener));
  managed.child.stdin!.destroy(new Error('synthetic asynchronous stdin failure'));
  await new Promise<void>((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(uncaught, []);
  await managed.stop();
  const next = spawnManagedProcess({ executable: process.execPath, args: ['-e', 'process.exit(0)'] });
  assert.equal((await next.done).code, 0);
});

test('TEST-05 DSH execute uses the resolved executable path', { skip: process.platform === 'win32' }, async (t) => {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-dsh-hardening-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'resolved-dsh');
  copyFileSync(FAKE_DSH, executable);
  writeFileSync(executable, readFileSync(executable, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
  chmodSync(executable, 0o755);
  writeFileSync(`${executable}.config.json`, '{}');
  const dshHome = path.join(root, 'home');
  mkdirSync(dshHome, { recursive: true });
  const adapter = new DshAdapter(path.join(root, 'missing-dsh'), { baseEnv: { PATH: '' }, dshHome, cancelGraceMs: 50, postResultGraceMs: 50 });
  const rawLog = new FileRawLog(path.join(root, 'raw.jsonl'));
  const input = {
    runId: crypto.randomUUID(), issueId: crypto.randomUUID(), prompt: 'Use resolved executable', instructions: '', model: null,
    customArgs: [], cwd: root, env: { HOME: root, DSH_HOME: dshHome }, sessionId: null, permissionMode: 'isolated-autonomous',
    signal: new AbortController().signal, rawLog, maxLineBytes: 65536, executablePath: executable,
  };
  const execution = await adapter.execute(input);
  const consume = (async () => { for await (const event of execution.events) void event; })();
  const result = await execution.result;
  await execution.stop();
  await consume;
  await rawLog.close();
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.ok(existsSync(`${executable}.calls.jsonl`));
});

test('TEST-06 bridge status idempotency replays the real issue response', async (t) => {
  const fixture = runsFixture(t);
  const { issue, run } = await runningRun(fixture, 'Bridge idempotency');
  const { AgentBridgeService } = await import('../src/host/agent/bridge/service.ts');
  const service = new AgentBridgeService(fixture.db, { workspaces: fixture.workspaces, issues: fixture.issues, comments: fixture.comments, runs: fixture.runs });
  const request = {
    version: 1, requestId: 'same-status-request', runId: run.id, workspaceId: fixture.workspace.id, token: '1234567890123456',
    action: 'issue.status', payload: { issueId: issue.id, status: 'in_review' },
  } as BridgeRequest;
  const first = await service.handle(run, request) as { issue: { id: string; status: string } };
  const second = await service.handle(run, request) as { issue: { id: string; status: string } };
  assert.deepEqual(second, first);
  assert.equal(second.issue.id, issue.id);
  assert.equal(second.issue.status, 'in_review');
  const stored = fixture.raw.prepare(`SELECT response_json FROM idempotency_keys WHERE request_id=?`).get(`bridge-${run.id}-same-status-request`) as { response_json: string };
  assert.ok(stored.response_json.includes(issue.id));
});

test('TEST-07 retention prunes run events', async (t) => {
  const fixture = runsFixture(t);
  const { run } = await queuedRun(fixture, 'Event retention');
  for (const sequence of [1, 2]) {
    await fixture.runs.appendEvent(fixture.workspace.id, run.id, 'claude', 'message', { type: 'message', content: `event-${sequence}` });
  }
  pruneOutbox(fixture.raw, { maxRows: 1 });
  assert.equal((fixture.raw.prepare('SELECT count(*) AS count FROM run_events WHERE run_id=?').get(run.id) as { count: number }).count, 1);
});

test('TEST-07b Host cleanup effect invokes outbox retention', async (t) => {
  const host = hostHarness(t);
  const raw = new DatabaseSync(path.join(host.stateDir, 'state.sqlite3'));
  const workspaceId = (raw.prepare('SELECT id FROM workspaces LIMIT 1').get() as { id: string }).id;
  const insert = raw.prepare(`INSERT INTO event_outbox (workspace_id,type,entity_id,occurred_at,payload_json) VALUES (?,?,?,?,?)`);
  raw.exec('BEGIN IMMEDIATE');
  for (let index = 0; index < 50001; index += 1) insert.run(workspaceId, 'fixture.event', 'fixture', new Date().toISOString(), '{}');
  raw.exec('COMMIT');
  raw.close();
  await host.intervals.get(24 * 60 * 60 * 1000)!();
  const retained = new DatabaseSync(path.join(host.stateDir, 'state.sqlite3'));
  const count = (retained.prepare('SELECT count(*) AS count FROM event_outbox').get() as { count: number }).count;
  retained.close();
  assert.ok(count <= 50000, `retained ${count} outbox rows`);
});

test('TEST-08 dispose stops claiming before stopAll and always closes the database', async (t) => {
  const order: string[] = [];
  t.mock.method(AgentSupervisor.prototype, 'stopAll', async () => { order.push('stopAll'); throw new Error('synthetic stop failure'); });
  t.mock.method(RunScheduler.prototype, 'stopClaiming', async () => { order.push('scheduler.stopClaiming'); });
  t.mock.method(RunScheduler.prototype, 'stop', async () => { order.push('scheduler.stop'); });
  const close = HostDatabase.prototype.close;
  t.mock.method(HostDatabase.prototype, 'close', async function (this: HostDatabase) { order.push('database.close'); await close.call(this); });
  const host = hostHarness(t);
  let failure: unknown = null;
  try { await host.cleanup(); } catch (cause) { failure = cause; }
  assert.equal(failure, null);
  assert.deepEqual(order, ['scheduler.stopClaiming', 'stopAll', 'scheduler.stop', 'database.close']);
});

test('TEST-09 process-only overrides take precedence and delete persisted keys', async () => {
  const records = new Map<string, any>();
  const service = {
    readRecord: async (key: string) => records.get(key),
    modifyRecord: async (key: string, mutate: (current: any) => Promise<any>) => {
      const next = await mutate(records.get(key));
      if (next) records.set(key, next);
      return next;
    },
    deleteRecord: async (key: string) => { records.delete(key); },
  };
  const store = createSecretStore({ get: (name: string) => name === 'credentials' ? service : undefined } as unknown as Context);
  const agentId = crypto.randomUUID();
  await store.saveAgentEnv(agentId, { TOKEN: 'persisted', REMOVE: 'old' }, { persist: true });
  await store.saveAgentEnv(agentId, { TOKEN: 'volatile' }, { persist: false, deleteKeys: ['REMOVE'] });
  assert.deepEqual(await store.loadAgentEnv(agentId), { TOKEN: 'volatile' });
  assert.deepEqual(await store.describeAgentEnv(agentId), { configured: true, keys: ['TOKEN'], persistent: false });
});

test('TEST-10a tool retry cannot self-certify process cleanup', async (t) => {
  const fixture = runsFixture(t, async () => ({ confirmed: false, error: 'synthetic process alive' }));
  const active = await runningRun(fixture, 'Tool recovery check');
  await fixture.runs.cancel(fixture.workspace.id, active.run.id);
  assert.equal(fixture.runs.get(fixture.workspace.id, active.run.id)?.processCleanupConfirmed, false);
  let inspections = 0;
  const recovery = new RunRecoveryService(fixture.db, fixture.runs, { inspect: async () => { inspections += 1; return { state: 'alive', detail: 'synthetic process alive' }; } });
  const tool = (createRunTool as unknown as (...args: unknown[]) => any)(fixture.runs, fixture.workspaces, undefined, recovery);
  await assert.rejects(tool.execute({ action: 'retry', workspaceId: fixture.workspace.id, id: active.run.id, recoveryConfirmed: true }, {
    callId: 'retry-call', signal: new AbortController().signal, deferContext: () => undefined, concludeTurn: () => undefined,
  } as unknown as ToolRunContext), (cause) => (cause as { code?: string }).code === 'process_cleanup_unconfirmed');
  assert.equal(inspections, 1);
});

test('TEST-10b API retry uses the process inspector for unconfirmed cleanup', async (t) => {
  const fixture = runsFixture(t, async () => ({ confirmed: false, error: 'synthetic process alive' }));
  const active = await runningRun(fixture, 'API recovery check');
  await fixture.runs.cancel(fixture.workspace.id, active.run.id);
  let inspections = 0;
  const recovery = new RunRecoveryService(fixture.db, fixture.runs, { inspect: async () => { inspections += 1; return { state: 'alive', detail: 'synthetic process alive' }; } });
  const actions = createRunActions(fixture.runs, { recovery } as any);
  await assert.rejects(Promise.resolve(actions['run.retry']!.handle({ id: active.run.id, fresh: false }, {
    request: apiRequest('run.retry', { id: active.run.id }, fixture.workspace.id), workspaceId: fixture.workspace.id, requestId: 'retry-api',
  })), (cause) => (cause as { code?: string }).code === 'process_cleanup_unconfirmed');
  assert.equal(inspections, 1);
});

test('TEST-11 model discovery merges concurrent probe fields', async (t) => {
  const fixture = createInboxFixture(t);
  fixture.raw.prepare('UPDATE runtimes SET capabilities_json=? WHERE id=?').run(JSON.stringify({ structuredEvents: true, resume: true, models: ['old'] }), fixture.runtimeId);
  let release!: (result: ModelCatalogResult) => void;
  const discovered = new Promise<ModelCatalogResult>((resolve) => { release = resolve; });
  const adapter: ProviderAdapter = {
    id: 'claude',
    execute: async () => { throw new Error('not used'); },
    models: () => discovered,
  };
  const registry = new ProviderRegistry({ enabledProviders: ['claude'], environment: {}, machineId: 'machine', machineName: 'Local' });
  registry.register(adapter);
  const runtimes = new RuntimeService(fixture.db, registry);
  const pending = runtimes.models(fixture.workspace.id, fixture.runtimeId);
  await new Promise<void>((resolve) => setImmediate(resolve));
  const probe: ProviderProbeResult = {
    provider: 'claude', status: 'offline', executablePath: '/fake/claude', version: 'probe-version',
    capabilities: { structuredEvents: false, resume: false, steering: false, modelCatalog: false, interrupt: false }, models: [], error: 'probe offline',
  };
  registry.probe = async () => probe;
  await runtimes.scan(fixture.workspace.id);
  release({ status: 'ready', items: [{ id: 'new-model', label: 'New model', isDefault: true, efforts: [] }] });
  const runtime = await pending;
  assert.equal(runtime.status, 'offline');
  assert.equal(runtime.cliVersion, 'probe-version');
  assert.equal(runtime.capabilities.structuredEvents, false);
  assert.deepEqual(runtime.models, ['new-model']);
});

test('TEST-11b model discovery aborts the adapter on timeout', async (t) => {
  const timedFixture = createInboxFixture(t);
  let signal: AbortSignal | undefined;
  const slowAdapter: ProviderAdapter = {
    id: 'claude', execute: async () => { throw new Error('not used'); },
    models: (options) => { signal = options?.signal; return new Promise<ModelCatalogResult>(() => undefined); },
  };
  const slowRegistry = new ProviderRegistry({ enabledProviders: ['claude'] });
  slowRegistry.register(slowAdapter);
  const slowRuntimes = new RuntimeService(timedFixture.db, slowRegistry);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const timeout = slowRuntimes.models(timedFixture.workspace.id, timedFixture.runtimeId);
  await new Promise<void>((resolve) => setImmediate(resolve));
  t.mock.timers.tick(25000);
  await timeout;
  assert.equal(signal?.aborted, true);
});

test('TEST-12 API maps domain failures and rejects large bodies before reading', async () => {
  const definitions: Array<[string, number, boolean | undefined]> = [['issue_not_found', 404, undefined], ['confirmation_required', 409, undefined], ['revision_conflict', 409, true]];
  for (const [code, status, retryable] of definitions) {
    const handler = createApiHandler({
      workspaceExists: () => true,
      actions: { 'fixture.fail': { input: z.object({}).strict(), handle: () => { throw new DomainError(code, `sensitive ${code} detail`, retryable); } } },
    });
    const response = await handler(apiRequest('fixture.fail', {}, crypto.randomUUID()));
    assert.equal(response.status, status);
    const body = await response.json() as any;
    assert.equal(body.error.code, code);
    assert.equal(body.error.retryable, retryable ?? false);
  }
  const internal = createApiHandler({ workspaceExists: () => true, actions: { 'fixture.fail': { input: z.object({}).strict(), handle: () => { throw new Error('SQL at /private/state.sqlite3'); } } } });
  const internalResponse = await internal(apiRequest('fixture.fail', {}, crypto.randomUUID()));
  const internalBody = await internalResponse.json() as any;
  assert.equal(internalBody.error.code, 'internal_error');
  assert.equal(JSON.stringify(internalBody).includes('/private/state.sqlite3'), false);

  const handler = createApiHandler({ maxBodyBytes: 16, workspaceExists: () => true, actions: {} });
  const request = apiRequest('unknown', {}, crypto.randomUUID());
  request.headers.set('content-length', '1024');
  let reads = 0;
  Object.defineProperty(request, 'text', { value: async () => { reads += 1; return '{}'; } });
  const response = await handler(request);
  assert.equal(response.status, 413);
  assert.equal(reads, 0);
});

test('TEST-13 finalize preserves concurrent revisions', async (t) => {
  const fixture = runsFixture(t);
  const active = await runningRun(fixture, 'Concurrent revision');
  const pending = fixture.runs.finalize(fixture.workspace.id, active.run.id, { status: 'completed', output: 'done' });
  fixture.raw.prepare('UPDATE runs SET revision=41 WHERE id=?').run(active.run.id);
  await pending;
  assert.ok((fixture.runs.get(fixture.workspace.id, active.run.id)?.revision ?? 0) >= 42);
});

test('TEST-13b scheduler rejects queued runs for terminal issues', async (t) => {
  const fixture = runsFixture(t);
  const terminal = await queuedRun(fixture, 'Terminal issue gate');
  fixture.raw.prepare(`UPDATE issues SET status='done' WHERE id=?`).run(terminal.issue.id);
  const scheduler = new RunScheduler(fixture.runs, fixture.db, { globalMaxConcurrentRuns: 1, onClaim: async () => undefined });
  assert.equal(await scheduler.tick(), 0);
  assert.notEqual(fixture.runs.get(fixture.workspace.id, terminal.run.id)?.status, 'dispatched');
  await scheduler.stop();
});

test('TEST-13c retry rejects a terminal issue', async (t) => {
  const fixture = runsFixture(t);
  const active = await runningRun(fixture, 'Terminal retry gate');
  await fixture.runs.finalize(fixture.workspace.id, active.run.id, { status: 'completed', output: 'done' });
  fixture.raw.prepare(`UPDATE issues SET status='cancelled' WHERE id=?`).run(active.issue.id);
  await assert.rejects(fixture.runs.retry(fixture.workspace.id, active.run.id), /issue_terminal|terminal/i);
});

test('TEST-14 recoverDue rejection is captured and logged', async (t) => {
  const errors: string[] = [];
  const unhandled: unknown[] = [];
  const listener = (cause: unknown) => { unhandled.push(cause); };
  process.on('unhandledRejection', listener);
  t.after(() => process.off('unhandledRejection', listener));
  t.mock.method(console, 'error', (message: unknown) => { errors.push(String(message)); });
  t.mock.method(InboxService.prototype, 'recoverDue', async () => { throw new Error('synthetic recoverDue failure'); });
  hostHarness(t);
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
  assert.ok(errors.some((message) => message.includes('synthetic recoverDue failure')));
});

test('TEST-15 terminal job projections release their runId', async (t) => {
  const fixture = runsFixture(t);
  const { run } = await queuedRun(fixture, 'Projection cleanup');
  const specs: Array<{ hooks: { done: Promise<unknown> } }> = [];
  const jobs = {
    start(spec: any) {
      const id = `job-${specs.length + 1}`;
      const hooks = spec.run({ id, append: () => undefined, updateProgress: () => undefined });
      specs.push({ hooks });
      return id;
    },
  };
  const projection = new JobProjectionService({ get: (name: string) => name === 'jobs' ? jobs : undefined } as unknown as Context, fixture.runs, { pollMs: 2 });
  projection.project(fixture.workspace.id, run.id, { callId: 'call', signal: new AbortController().signal } as unknown as ToolRunContext);
  await fixture.runs.cancel(fixture.workspace.id, run.id);
  await specs[0]!.hooks.done;
  assert.equal((projection as unknown as { projections: Map<string, string> }).projections.has(run.id), false);
  projection.stop();
});

test('TEST-16 activeForIssue queries status beyond the latest 200 runs', async (t) => {
  const fixture = runsFixture(t);
  const issue = await fixture.issue('More than 200 runs');
  const activeId = fixture.run(issue.id, 'running');
  for (let index = 0; index < 201; index += 1) {
    const runId = fixture.run(issue.id, 'completed');
    fixture.raw.prepare('UPDATE runs SET created_at=? WHERE id=?').run(new Date(Date.now() + index + 1).toISOString(), runId);
  }
  assert.ok(fixture.runs.repository().activeForIssue(fixture.workspace.id, issue.id).some((run) => run.id === activeId));
});

test('TEST-17 invalid foreign-key migration is not marked applied', async (t) => {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-migration-hardening-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const migrations = path.join(root, 'migrations');
  mkdirSync(migrations, { recursive: true });
  writeFileSync(path.join(migrations, '0001_good.sql'), 'CREATE TABLE good (id TEXT PRIMARY KEY);');
  writeFileSync(path.join(migrations, '0002_invalid.sql'), `-- multica:foreign-keys-off\nCREATE TABLE parent (id TEXT PRIMARY KEY);\nCREATE TABLE child (id TEXT REFERENCES parent(id));\nINSERT INTO child VALUES ('missing-parent');`);
  assert.throws(() => openDatabase({ stateDir: root, migrationsDir: migrations, backup: false }), /foreign key violations/);
  const raw = new DatabaseSync(path.join(root, 'state.sqlite3'));
  assert.equal((raw.prepare(`SELECT count(*) AS count FROM schema_migrations WHERE version='0002_invalid.sql'`).get() as { count: number }).count, 0);
  raw.close();
});

test('TEST-17b rollback failure preserves the original exception', async (t) => {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-rollback-hardening-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const raw = openDatabase({ stateDir: root });
  assert.throws(() => withTransaction(raw, () => { raw.exec('COMMIT'); throw new Error('original transaction failure'); }), /original transaction failure/);
  raw.close();
});

test('TEST-17c Kimi synchronous discovery failures remove temporary directories', async () => {
  const before = new Set(readdirSync(tmpdir()).filter((name) => name.startsWith('multica-kimi-discovery-')));
  const adapter = new KimiAdapter('kimi');
  await adapter.models({ executablePath: 'invalid\0executable' });
  const leaked = readdirSync(tmpdir()).filter((name) => name.startsWith('multica-kimi-discovery-') && !before.has(name));
  try { assert.deepEqual(leaked, []); }
  finally { for (const name of leaked) rmSync(path.join(tmpdir(), name), { recursive: true, force: true }); }
});
