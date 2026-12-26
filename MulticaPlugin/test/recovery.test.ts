import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { captureProcessFingerprint, LocalProcessInspector, type ProcessInspector } from '../src/host/agent/process-inspector.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { RunRecoveryService } from '../src/host/modules/run/recovery.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function inspector(state: 'alive' | 'dead' | 'mismatch' | 'unknown'): ProcessInspector {
  return { inspect: async () => ({ state, detail: `synthetic ${state}` }) };
}

function setup(t: TestContext, processInspector: ProcessInspector) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => fixture.stateDir,
    allowInPlace: true,
    isolatedAutonomy: true,
  });
  const recovery = new RunRecoveryService(fixture.db, runs, processInspector);
  return { ...fixture, runs, recovery };
}

async function queued(fixture: ReturnType<typeof setup>, title: string) {
  const issue = (await fixture.issues.create(fixture.workspace.id, { title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}` })).issue;
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'manual',
    prompt: title,
  });
  assert.equal(outcome.status, 'queued');
  return { issue, run: fixture.runs.get(fixture.workspace.id, outcome.runId!)! };
}

async function running(
  fixture: ReturnType<typeof setup>,
  title: string,
  process: { pid?: number; fingerprint?: string | null } = {},
) {
  const value = await queued(fixture, title);
  await fixture.runs.transition(fixture.workspace.id, value.run.id, 'dispatched', { lease: crypto.randomUUID() });
  await fixture.runs.transition(fixture.workspace.id, value.run.id, 'running', {
    pid: process.pid ?? 4242,
    processStartedAt: new Date().toISOString(),
    processFingerprint: process.fingerprint ?? 'synthetic-fingerprint',
  });
  return { issue: value.issue, run: fixture.runs.get(fixture.workspace.id, value.run.id)! };
}

test('queued Runs survive recovery and a confirmed dead process gets exactly one automatic retry', async (t) => {
  const fixture = setup(t, inspector('dead'));
  const pending = await queued(fixture, 'Persistent queued');
  const active = await running(fixture, 'Dead previous process');
  const recovered = await fixture.recovery.recoverWorkspace(fixture.workspace.id);
  assert.equal(recovered.queued, 1);
  assert.deepEqual(recovered.recovered, [active.run.id]);
  assert.deepEqual(recovered.blocked, []);
  const final = fixture.runs.get(fixture.workspace.id, active.run.id)!;
  assert.equal(final.status, 'failed');
  assert.equal(final.failureReason, 'runtime_recovery');
  assert.equal(final.processCleanupConfirmed, true);
  const retries = fixture.runs.list(fixture.workspace.id, { issueId: active.issue.id }).filter((run) => run.retryOf === active.run.id);
  assert.equal(retries.length, 1);
  assert.equal(retries[0]?.attempt, 2);
  assert.equal(fixture.runs.get(fixture.workspace.id, pending.run.id)?.status, 'queued');
  await fixture.recovery.recoverWorkspace(fixture.workspace.id);
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: active.issue.id }).length, 2);
  assert.equal((fixture.raw.prepare(`SELECT count(*) AS count FROM agent_audit WHERE run_id=? AND action='run.runtime_recovery'`).get(active.run.id) as { count: number }).count, 1);
});

test('a live process is failed without retry and can only be retried after the tree is confirmed gone', { skip: process.platform === 'win32' }, async (t) => {
  const managed = spawnManagedProcess({
    executable: process.execPath,
    args: ['-e', "process.on('SIGTERM',()=>process.exit(0));setInterval(()=>undefined,1000)"],
    terminateGraceMs: 50,
    cleanupConfirmMs: 1000,
  });
  t.after(async () => {
    await managed.stop();
    await managed.done;
  });
  await managed.ready;
  const fingerprint = await captureProcessFingerprint(managed.pid);
  assert.ok(fingerprint);
  const fixture = setup(t, new LocalProcessInspector());
  const active = await running(fixture, 'Still alive', { pid: managed.pid, fingerprint });
  const result = await fixture.recovery.recoverWorkspace(fixture.workspace.id);
  assert.deepEqual(result.blocked, [active.run.id]);
  const final = fixture.runs.get(fixture.workspace.id, active.run.id)!;
  assert.equal(final.status, 'failed');
  assert.equal(final.processCleanupConfirmed, false);
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 0);
  assert.equal(process.kill(managed.pid, 0), true);
  await assert.rejects(fixture.recovery.retry(fixture.workspace.id, active.run.id), /not confirmed stopped/);
  await managed.stop();
  await managed.done;
  const retry = await fixture.recovery.retry(fixture.workspace.id, active.run.id);
  assert.equal(retry.retryOf, active.run.id);
  assert.equal(retry.attempt, 2);
  assert.equal(fixture.runs.get(fixture.workspace.id, active.run.id)?.status, 'failed');
});

test('PID fingerprint mismatch and unknown dispatched Runs never auto retry', async (t) => {
  const mismatchFixture = setup(t, inspector('mismatch'));
  const mismatched = await running(mismatchFixture, 'PID reuse');
  await mismatchFixture.recovery.recoverWorkspace(mismatchFixture.workspace.id);
  assert.equal(mismatchFixture.runs.get(mismatchFixture.workspace.id, mismatched.run.id)?.processCleanupConfirmed, false);
  assert.equal(mismatchFixture.runs.list(mismatchFixture.workspace.id, { status: 'queued' }).length, 0);
  await assert.rejects(mismatchFixture.recovery.retry(mismatchFixture.workspace.id, mismatched.run.id), /not confirmed stopped/);

  const unknownFixture = setup(t, inspector('unknown'));
  const dispatched = await queued(unknownFixture, 'No persisted PID');
  await unknownFixture.runs.transition(unknownFixture.workspace.id, dispatched.run.id, 'dispatched', { lease: crypto.randomUUID() });
  const result = await unknownFixture.recovery.recoverWorkspace(unknownFixture.workspace.id);
  assert.deepEqual(result.blocked, [dispatched.run.id]);
  assert.equal(unknownFixture.runs.get(unknownFixture.workspace.id, dispatched.run.id)?.processCleanupConfirmed, false);
  assert.equal(unknownFixture.runs.list(unknownFixture.workspace.id, { status: 'queued' }).length, 0);
});

test('local inspector detects PID reuse and dead process groups', async (t) => {
  const fixture = setup(t, inspector('alive'));
  const active = await running(fixture, 'Inspector', { pid: 777, fingerprint: 'original-fingerprint' });
  let observedPid = 0;
  const reused = new LocalProcessInspector({
    kill: (pid) => { observedPid = pid; return true; },
    capture: async () => 'new-fingerprint',
  });
  assert.equal((await reused.inspect(active.run)).state, 'mismatch');
  assert.equal(observedPid, -777);
  const dead = new LocalProcessInspector({
    kill: () => { throw Object.assign(new Error('gone'), { code: 'ESRCH' }); },
    capture: async () => null,
  });
  assert.equal((await dead.inspect(active.run)).state, 'dead');
});

test('recovery write failure leaves active state intact and a later recovery is idempotent', async (t) => {
  const fixture = setup(t, inspector('dead'));
  const active = await running(fixture, 'Crash during recovery');
  fixture.raw.prepare(`CREATE TRIGGER fail_recovery BEFORE UPDATE ON runs WHEN NEW.status='failed'
    BEGIN SELECT RAISE(ABORT, 'synthetic recovery crash'); END`).run();
  await assert.rejects(fixture.recovery.recoverWorkspace(fixture.workspace.id), /synthetic recovery crash/);
  assert.equal(fixture.runs.get(fixture.workspace.id, active.run.id)?.status, 'running');
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 0);
  fixture.raw.prepare('DROP TRIGGER fail_recovery').run();
  await fixture.recovery.recoverWorkspace(fixture.workspace.id);
  await fixture.recovery.recoverWorkspace(fixture.workspace.id);
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: active.issue.id }).filter((run) => run.retryOf === active.run.id).length, 1);
});
