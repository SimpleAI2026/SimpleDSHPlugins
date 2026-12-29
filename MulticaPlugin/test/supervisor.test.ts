import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ProviderId } from '../src/shared/runtime-protocol/index.ts';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { runLogPath } from '../src/host/agent/stream.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { FakeProviderAdapter } from './fixtures/fake-provider.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

function git(cwd: string, args: string[]): void {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
}

function repository(t: TestContext): string {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-supervisor-git-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ['init']);
  git(root, ['config', 'user.email', 'multica-test@example.invalid']);
  git(root, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(root, 'tracked.txt'), 'base\n');
  git(root, ['add', 'tracked.txt']);
  git(root, ['commit', '-m', 'Initial fixture']);
  return root;
}

function setup(t: TestContext, execution: { runTimeoutMs?: number } = {}) {
  let cleanup: () => Promise<void> = async () => undefined;
  t.after(() => cleanup());
  const fixture = createInboxFixture(t);
  const root = repository(t);
  let supervisor: AgentSupervisor;
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => root,
    allowInPlace: true,
    isolatedAutonomy: true,
    interrupt: async (run) => supervisor.interrupt(run),
    steer: async (run, guidance) => supervisor.steer(run, guidance),
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const permissions = new RunPermissionService(fixture.db, runs, {
    allowInPlace: true,
    isolatedAutonomy: true,
    confirm: async () => true,
    confirmationTimeoutMs: 50,
  });
  const adapters = new Map<string, FakeProviderAdapter>();
  const releaseFile = path.join(fixture.stateDir, 'release-slow');
  supervisor = new AgentSupervisor(fixture.db, runs, workdirs, permissions, {
    stateDir: fixture.stateDir,
    eventMaxBytes: 4096,
    rawLogMaxBytes: 65536,
    runTimeoutMs: execution.runTimeoutMs,
    resolveAdapter: (runtimeId) => {
      let adapter = adapters.get(runtimeId);
      if (!adapter) {
        const runtime = fixture.raw.prepare('SELECT provider FROM runtimes WHERE id=?').get(runtimeId) as { provider: ProviderId };
        adapter = new FakeProviderAdapter(runtime.provider);
        adapters.set(runtimeId, adapter);
      }
      return adapter;
    },
    loadSecrets: async () => ({ SYNTHETIC_SECRET: 'secret-value', FAKE_AGENT_RELEASE_FILE: releaseFile }),
  });
  const scheduler = new RunScheduler(runs, fixture.db, {
    globalMaxConcurrentRuns: 6,
    onClaim: (run) => supervisor.execute(run),
  });
  cleanup = async () => {
    writeFileSync(releaseFile, 'release');
    await scheduler.stop();
  };
  return { ...fixture, root, runs, workdirs, supervisor, scheduler, releaseFile };
}

async function dispatch(fixture: ReturnType<typeof setup>, title: string, agentId = fixture.agentId, issueId?: string) {
  const issue = issueId
    ? fixture.issues.get(fixture.workspace.id, issueId)!
    : (await fixture.issues.create(fixture.workspace.id, { title, assigneeType: 'agent', assigneeId: agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}` })).issue;
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: agentId,
    triggerType: 'manual',
    prompt: title,
  });
  assert.equal(outcome.status, 'queued');
  return { issue, run: fixture.runs.get(fixture.workspace.id, outcome.runId!)! };
}

async function waitForStatus(fixture: ReturnType<typeof setup>, runId: string, status: string, attempts = 200): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (fixture.runs.get(fixture.workspace.id, runId)?.status === status) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Run ${runId} did not reach ${status}`);
}

test('fake CLI execution persists transcript, isolated changes, final comment, review state, and Inbox together', async (t) => {
  const fixture = setup(t);
  const { issue, run } = await dispatch(fixture, 'success task');
  assert.equal(await fixture.scheduler.tick(), 1);
  await fixture.scheduler.idle();
  const final = fixture.runs.get(fixture.workspace.id, run.id)!;
  assert.equal(final.status, 'completed');
  assert.equal(final.providerSessionId, 'fake-session-success');
  assert.ok(final.pid);
  assert.ok(final.processStartedAt);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'in_review');
  assert.deepEqual(fixture.comments.list(fixture.workspace.id, issue.id).map((comment) => comment.content), ['Implemented: success task']);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 20, cursor: 0 }).items[0]?.type, 'new_comment');
  const events = fixture.runs.events(fixture.workspace.id, run.id);
  assert.ok(events.some((entry) => entry.event.type === 'tool_use'));
  assert.ok(events.some((entry) => entry.event.type === 'tool_result'));
  assert.equal(JSON.stringify(events).includes('secret-value'), false);
  const rawLog = readFileSync(runLogPath(fixture.stateDir, run.id), 'utf8');
  assert.equal(rawLog.includes('secret-value'), false);
  assert.ok(rawLog.includes('[REDACTED]'));
  assert.equal(existsSync(path.join(fixture.root, 'agent-output.txt')), false);
  assert.equal(readFileSync(path.join(final.workdirPath, 'agent-output.txt'), 'utf8'), 'success task\n');
  assert.equal(fixture.workdirs.existing(fixture.workspace.id, run.id)?.summary?.untrackedFiles, 1);
  await fixture.scheduler.stop();
});

test('empty final output is a visible failure with transcript, no fabricated comment, and Todo fallback', async (t) => {
  const fixture = setup(t);
  const { issue, run } = await dispatch(fixture, 'empty result');
  await fixture.scheduler.tick();
  await fixture.scheduler.idle();
  const final = fixture.runs.get(fixture.workspace.id, run.id)!;
  assert.equal(final.status, 'failed');
  assert.equal(final.failureReason, 'empty_or_unparseable_output');
  assert.match(final.error ?? '', /without a final response/);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'todo');
  assert.equal(fixture.comments.list(fixture.workspace.id, issue.id).length, 0);
  assert.ok(fixture.runs.events(fixture.workspace.id, run.id).some((entry) => entry.event.type === 'tool_use'));
  const inbox = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 20, cursor: 0 });
  assert.ok(inbox.items.some((item) => item.type === 'task_failed'));
  await fixture.scheduler.stop();
});

test('running cancellation cleans the process tree and queued cancellation cannot later start', async (t) => {
  const fixture = setup(t);
  const active = await dispatch(fixture, 'slow cancellation task');
  await fixture.scheduler.tick();
  await waitForStatus(fixture, active.run.id, 'running');
  const pid = fixture.runs.get(fixture.workspace.id, active.run.id)?.pid;
  assert.ok(pid);
  const cancelled = await fixture.runs.cancel(fixture.workspace.id, active.run.id);
  assert.equal(cancelled.run.status, 'cancelled');
  await fixture.scheduler.idle();
  assert.equal(fixture.issues.get(fixture.workspace.id, active.issue.id)?.status, 'todo');
  assert.equal(fixture.comments.list(fixture.workspace.id, active.issue.id).length, 0);
  assert.throws(() => process.kill(-pid!, 0), (cause: unknown) => (cause as NodeJS.ErrnoException).code === 'ESRCH');
  assert.equal(await fixture.scheduler.tick(), 0);
  const queued = await dispatch(fixture, 'queued cancellation task');
  await fixture.runs.cancel(fixture.workspace.id, queued.run.id);
  assert.equal(await fixture.scheduler.tick(), 0);
  assert.equal(fixture.runs.get(fixture.workspace.id, queued.run.id)?.status, 'cancelled');
  await fixture.scheduler.stop();
});

test('one failed Run cannot move an Issue while another provider is still active', async (t) => {
  const fixture = setup(t);
  const slow = await dispatch(fixture, 'slow multi-provider task');
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(runtimeId, fixture.workspace.id, 'machine', 'Local', 'codex', 'online', now, now);
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(agentId, fixture.workspace.id, fixture.owner.id, 'Codex', runtimeId, 'worktree', 'isolated-autonomous', now, now);
  fixture.raw.prepare('UPDATE issues SET assignee_id=? WHERE id=?').run(agentId, slow.issue.id);
  const failed = await dispatch(fixture, 'fail multi-provider task', agentId, slow.issue.id);
  assert.equal(await fixture.scheduler.tick(), 2);
  await waitForStatus(fixture, failed.run.id, 'failed');
  assert.equal(fixture.runs.get(fixture.workspace.id, slow.run.id)?.status, 'running');
  assert.equal(fixture.issues.get(fixture.workspace.id, slow.issue.id)?.status, 'in_progress');
  assert.ok(fixture.runs.events(fixture.workspace.id, failed.run.id).some((entry) => entry.event.type === 'tool_use'));
  writeFileSync(fixture.releaseFile, 'release');
  await fixture.scheduler.idle();
  assert.equal(fixture.runs.get(fixture.workspace.id, slow.run.id)?.status, 'completed');
  assert.equal(fixture.issues.get(fixture.workspace.id, slow.issue.id)?.status, 'in_review');
  assert.equal(fixture.comments.list(fixture.workspace.id, slow.issue.id).length, 1);
  const types = (fixture.raw.prepare('SELECT type FROM inbox_items WHERE issue_id=?').all(slow.issue.id) as Array<{ type: string }>).map((item) => item.type);
  assert.ok(types.includes('task_failed'));
  assert.ok(types.includes('new_comment'));
  await fixture.scheduler.stop();
});


test('plugin disable stops active Runs, preserves queued work and cleans the process group', { skip: process.platform === 'win32' }, async (t) => {
  const fixture = setup(t);
  const active = await dispatch(fixture, 'active during plugin disable');
  await fixture.scheduler.tick();
  await waitForStatus(fixture, active.run.id, 'running');
  const queued = await dispatch(fixture, 'queued during plugin disable');
  const pid = fixture.runs.get(fixture.workspace.id, active.run.id)?.pid;
  assert.ok(pid);
  await fixture.supervisor.stopAll();
  assert.equal(fixture.runs.get(fixture.workspace.id, active.run.id)?.status, 'cancelled');
  assert.equal(fixture.runs.get(fixture.workspace.id, queued.run.id)?.status, 'queued');
  assert.throws(() => process.kill(-pid!, 0), (cause: unknown) => (cause as NodeJS.ErrnoException).code === 'ESRCH');
  await fixture.scheduler.stop();
});


test('configured total Run timeout fails visibly and cleans the process tree', { skip: process.platform === 'win32' }, async (t) => {
  // The slow scenario never finishes by itself, so only the timeout can end the Run. The limit leaves a
  // busy machine time to start the process first.
  const fixture = setup(t, { runTimeoutMs: 1500 });
  const active = await dispatch(fixture, 'total timeout slow task');
  await fixture.scheduler.tick();
  await waitForStatus(fixture, active.run.id, 'running');
  await waitForStatus(fixture, active.run.id, 'failed', 2000);
  const final = fixture.runs.get(fixture.workspace.id, active.run.id)!;
  assert.equal(final.failureReason, 'run_timeout');
  assert.ok(final.pid);
  assert.throws(() => process.kill(-final.pid!, 0), (cause: unknown) => (cause as NodeJS.ErrnoException).code === 'ESRCH');
  await fixture.scheduler.stop();
});
