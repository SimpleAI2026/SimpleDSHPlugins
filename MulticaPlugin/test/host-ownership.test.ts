import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test, { type TestContext } from 'node:test';
import type { ProcessInspector } from '../src/host/agent/process-inspector.ts';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { InboxService } from '../src/host/modules/inbox/service.ts';
import { HostOwnership } from '../src/host/modules/run/ownership.ts';
import { RunRecoveryService } from '../src/host/modules/run/recovery.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const deadRunProcess: ProcessInspector = { inspect: async () => ({ state: 'dead', detail: 'synthetic' }) };

async function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  /** One DSH Host: its own connection, services and ownership over the shared state directory. */
  const openHost = (options: { pid?: number } = {}) => {
    const database = new HostDatabase(openDatabase({ stateDir: fixture.stateDir }));
    const workspaces = new WorkspaceService(database, { defaultName: 'Multica', issuePrefix: 'MUL' });
    const inbox = new InboxService(database);
    const issues = new IssueService(database, workspaces, { notifications: inbox, stateDir: fixture.stateDir });
    const comments = new CommentService(database, workspaces, issues, inbox);
    const ownership = new HostOwnership(database, options);
    const runs = new RunService(database, {
      workspaces, issues, inbox, comments, defaultWorkdir: () => fixture.stateDir, allowInPlace: true, isolatedAutonomy: true,
      ownerState: (run) => ownership.stateOf(run.ownerInstanceId),
    });
    const recovery = new RunRecoveryService(database, runs, deadRunProcess, ownership);
    const scheduler = new RunScheduler(runs, database, { globalMaxConcurrentRuns: 6, ownerInstanceId: ownership.instanceId, onClaim: async () => {} });
    t.after(async () => { await scheduler.stop(); await database.close(); });
    return { database, ownership, runs, recovery, scheduler };
  };
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Owned run', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: 'issue-owned' })).issue;
  const claim = async (host: ReturnType<typeof openHost>) => {
    const outcome = host.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'work' });
    assert.equal(outcome.status, 'queued');
    await host.scheduler.tick();
    await host.scheduler.idle();
    await host.runs.transition(fixture.workspace.id, outcome.runId!, 'running', { pid: 4242, processFingerprint: 'synthetic' });
    return outcome.runId!;
  };
  const run = (id: string) => fixture.raw.prepare('SELECT status,owner_instance_id AS owner FROM runs WHERE id=?').get(id) as { status: string; owner: string | null };
  const issueStatus = () => (fixture.raw.prepare('SELECT status FROM issues WHERE id=?').get(issue.id) as { status: string }).status;
  const failures = () => Number((fixture.raw.prepare(`SELECT count(*) AS count FROM inbox_items WHERE type='task_failed'`).get() as { count: number }).count);
  return { ...fixture, issueId: issue.id, openHost, claim, run, issueStatus, failures };
}

function exitedPid(): number {
  const child = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8' });
  assert.ok(child.pid);
  return child.pid;
}

test('a second Host starting up leaves the first Host\'s live Run, Issue and Inbox alone', async (t) => {
  const fixture = await setup(t);
  const first = fixture.openHost();
  await first.ownership.register();
  const runId = await fixture.claim(first);
  assert.equal(fixture.run(runId).owner, first.ownership.instanceId);

  const second = fixture.openHost();
  await second.ownership.register();
  assert.deepEqual((await second.recovery.recoverAll()).recovered, []);
  assert.equal(fixture.run(runId).status, 'running');
  assert.equal(fixture.issueStatus(), 'in_progress');
  assert.equal(fixture.failures(), 0);

  await assert.rejects(second.runs.cancel(fixture.workspace.id, runId), (cause: unknown) => (cause as { code?: string }).code === 'run_owned_elsewhere');
  assert.equal(fixture.run(runId).status, 'running');

  const settled = await first.runs.finalize(fixture.workspace.id, runId, { status: 'completed', output: 'delivered', processCleanupConfirmed: true });
  assert.equal(settled.unchanged, false);
  assert.equal(fixture.issueStatus(), 'in_review');
});

test('Runs of a Host whose process is gone are recovered, at startup and periodically', async (t) => {
  const fixture = await setup(t);
  const gone = fixture.openHost({ pid: exitedPid() });
  await gone.ownership.register();
  const runId = await fixture.claim(gone);
  const survivor = fixture.openHost();
  await survivor.ownership.register();
  assert.deepEqual((await survivor.recovery.recoverAll({ startup: false })).recovered, [runId]);
  assert.equal(fixture.run(runId).status, 'failed');
});

test('a Host that shut down leaves no owner behind, and a reused PID does not keep a Run alive', async (t) => {
  const fixture = await setup(t);
  const first = fixture.openHost();
  await first.ownership.register();
  const runId = await fixture.claim(first);
  fixture.raw.prepare('UPDATE host_instances SET fingerprint=? WHERE id=?').run('{"pid":1,"startedAt":"2000-01-01T00:00:00.000Z","command":"other"}', first.ownership.instanceId);
  const second = fixture.openHost();
  await second.ownership.register();
  if (process.platform !== 'win32') assert.equal(await second.ownership.stateOf(first.ownership.instanceId), 'dead');
  assert.equal(first.ownership.unregister(), false, 'a Host with active Runs keeps its record');
  await first.runs.finalize(fixture.workspace.id, runId, { status: 'cancelled', processCleanupConfirmed: true });
  assert.equal(first.ownership.unregister(), true);
  assert.equal(await second.ownership.stateOf(first.ownership.instanceId), 'dead');
});

test('Runs without an owner record are settled at startup only', async (t) => {
  const fixture = await setup(t);
  const host = fixture.openHost();
  await host.ownership.register();
  const runId = await fixture.claim(host);
  fixture.raw.prepare('UPDATE runs SET owner_instance_id=NULL WHERE id=?').run(runId);
  assert.deepEqual((await host.recovery.recoverAll({ startup: false })).recovered, []);
  assert.equal(fixture.run(runId).status, 'running');
  assert.deepEqual((await host.recovery.recoverAll()).recovered, [runId]);
});
