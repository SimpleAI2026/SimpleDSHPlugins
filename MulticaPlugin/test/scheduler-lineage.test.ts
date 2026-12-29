import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { ProcessInspectionState } from '../src/host/agent/process-inspector.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

async function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => '/tmp/multica-scheduler-lineage', allowInPlace: true, isolatedAutonomy: true,
  });
  fixture.raw.prepare('UPDATE agents SET max_concurrent_tasks=3 WHERE id=?').run(fixture.agentId);
  const inspection = { state: 'alive' as ProcessInspectionState };
  const claimed: string[] = [];
  const scheduler = new RunScheduler(runs, fixture.db, {
    globalMaxConcurrentRuns: 6,
    onClaim: async (run) => { claimed.push(run.id); },
    processInspector: { inspect: async () => ({ state: inspection.state, detail: 'synthetic' }) },
  });
  t.after(() => scheduler.stop());
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Shared worktree', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: 'issue-shared' })).issue;
  const dispatch = (extra: { agentId?: string; workdir?: 'reuse' | 'new' } = {}) => {
    const outcome = runs.dispatch({
      workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: extra.agentId ?? fixture.agentId,
      triggerType: 'mentioned', prompt: 'work', allowConcurrent: true, workdir: extra.workdir,
    });
    assert.equal(outcome.status, 'queued', JSON.stringify(outcome));
    return outcome.runId!;
  };
  const tick = async () => { await scheduler.tick(); await scheduler.idle(); };
  const status = (id: string) => runs.get(fixture.workspace.id, id)!.status;
  const queueReason = (id: string) => runs.list(fixture.workspace.id, { issueId: issue.id }).find((run) => run.id === id)?.queueReason ?? null;
  const settle = (id: string, cleanup = true) => runs.finalize(fixture.workspace.id, id, { status: 'completed', output: 'done', processCleanupConfirmed: cleanup });
  return { ...fixture, runs, scheduler, inspection, claimed, issue, dispatch, tick, status, queueReason, settle };
}

test('Runs that share a worktree are claimed one at a time and say why they wait', async (t) => {
  const fixture = await setup(t);
  const first = fixture.dispatch();
  const second = fixture.dispatch();
  await fixture.tick();
  assert.deepEqual(fixture.claimed, [first]);
  assert.equal(fixture.status(second), 'queued');
  assert.equal(fixture.queueReason(second), 'workdir_busy');
  await fixture.settle(first);
  await fixture.tick();
  assert.deepEqual(fixture.claimed, [first, second]);
});

test('another agent and a start-over Run use their own directory and are not serialized', async (t) => {
  const fixture = await setup(t);
  const otherAgent = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(otherAgent, fixture.workspace.id, fixture.owner.id, 'Reviewer', fixture.runtimeId, 'worktree', 'isolated-autonomous', now, now);
  const first = fixture.dispatch();
  const other = fixture.dispatch({ agentId: otherAgent });
  const fresh = fixture.dispatch({ workdir: 'new' });
  await fixture.tick();
  assert.deepEqual([...fixture.claimed].sort(), [first, other, fresh].sort());
});

test('an unconfirmed previous process keeps the worktree blocked until it is verified dead', async (t) => {
  const fixture = await setup(t);
  const first = fixture.dispatch();
  await fixture.tick();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO run_workdirs (run_id,workspace_id,original_path,actual_path,mode,base_commit,branch,source_root,diff_summary_json,created_at,updated_at)
    VALUES (?,?,'/repo','/worktrees/first','worktree','abc','b','/repo','{}',?,?)`).run(first, fixture.workspace.id, now, now);
  await fixture.settle(first, false);
  const second = fixture.dispatch();
  await fixture.tick();
  assert.equal(fixture.status(second), 'queued');
  assert.equal(fixture.queueReason(second), 'cleanup_unconfirmed');
  fixture.inspection.state = 'dead';
  await fixture.tick();
  assert.equal(fixture.status(second), 'dispatched');
});
