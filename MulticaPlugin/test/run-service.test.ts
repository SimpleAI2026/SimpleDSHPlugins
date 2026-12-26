import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';
import { RunService } from '../src/host/modules/run/service.ts';

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  let acceptSteer = false;
  let interrupted = 0;
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => '/tmp/multica-not-used',
    allowInPlace: true,
    isolatedAutonomy: true,
    interrupt: async () => { interrupted += 1; },
    steer: async (run) => ({ accepted: acceptSteer, receipt: acceptSteer ? `receipt-${run.id}` : undefined }),
  });
  return { ...fixture, runs, setSteer: (value: boolean) => { acceptSteer = value; }, interrupts: () => interrupted };
}

async function runningRun(fixture: ReturnType<typeof setup>, title = 'Run task') {
  const issue = await fixture.issue(title);
  const dispatched = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'assigned',
    prompt: issue.title,
  });
  const runId = dispatched.runId!;
  await fixture.runs.transition(fixture.workspace.id, runId, 'dispatched', { lease: 'lease-1' });
  await fixture.runs.transition(fixture.workspace.id, runId, 'running', { pid: 12345, processStartedAt: new Date().toISOString() });
  return { issue, runId };
}

test('Run lifecycle writes one result comment and enters review without overwriting history', async (t) => {
  const fixture = setup(t);
  const { issue, runId } = await runningRun(fixture);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'in_progress');
  assert.equal(fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'assigned',
    prompt: issue.title,
  }).status, 'coalesced');
  await fixture.runs.appendEvent(fixture.workspace.id, runId, 'claude', 'message', { type: 'message', content: 'Working', delta: false });
  await fixture.runs.appendEvent(fixture.workspace.id, runId, 'claude', 'tool_result', {
    type: 'tool_result', callId: 'call-1', tool: 'Bash', output: `secret-value ${'x'.repeat(1000)}`,
  }, { maxBytes: 180, secrets: ['secret-value'] });
  const finalized = await fixture.runs.finalize(fixture.workspace.id, runId, { status: 'completed', output: 'Implemented and tested.', sessionId: 'session-1', usage: { 'model': { inputTokens: 10 } } });
  assert.equal(finalized.run.status, 'completed');
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'in_review');
  assert.equal(fixture.comments.list(fixture.workspace.id, issue.id).length, 1);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).items[0]?.type, 'new_comment');
  const duplicate = await fixture.runs.finalize(fixture.workspace.id, runId, { status: 'completed', output: 'Duplicate' });
  assert.equal(duplicate.unchanged, true);
  assert.equal(fixture.comments.list(fixture.workspace.id, issue.id).length, 1);
  const events = fixture.runs.events(fixture.workspace.id, runId);
  assert.equal(events.length, 2);
  assert.equal(events[1]?.truncated, true);
  assert.ok(events[1]!.omittedBytes > 0);
  assert.equal(JSON.stringify(events[1]?.event).includes('secret-value'), false);
  const retry = await fixture.runs.retry(fixture.workspace.id, runId, { fresh: true });
  assert.equal(retry.attempt, 2);
  assert.equal(retry.retryOf, runId);
  assert.equal(retry.providerSessionId, null);
  assert.equal(fixture.runs.get(fixture.workspace.id, runId)?.output, 'Implemented and tested.');
});

test('failure, automatic retry, steering, cancellation, and recovery retain real state', async (t) => {
  const fixture = setup(t);
  const failed = await runningRun(fixture, 'Failed task');
  const final = await fixture.runs.finalize(fixture.workspace.id, failed.runId, { status: 'failed', error: 'network', failureReason: 'provider_network', retryable: true, automaticRetry: true });
  assert.equal(final.retryRun?.status, 'queued');
  assert.equal(final.retryRun?.attempt, 2);
  assert.equal(fixture.issues.get(fixture.workspace.id, failed.issue.id)?.status, 'in_progress');
  assert.equal((fixture.raw.prepare(`SELECT count(*) AS count FROM inbox_items WHERE type='task_failed' AND issue_id=?`).get(failed.issue.id) as { count: number }).count, 0);

  const active = await runningRun(fixture, 'Steer task');
  fixture.setSteer(false);
  const queued = await fixture.runs.steer(fixture.workspace.id, active.runId, 'Use a fallback');
  assert.equal(queued.accepted, false);
  assert.ok(queued.queuedRunId);
  fixture.setSteer(true);
  const accepted = await fixture.runs.steer(fixture.workspace.id, active.runId, 'Use a fallback');
  assert.equal(accepted.accepted, true);
  assert.ok(accepted.receipt);
  await fixture.runs.cancel(fixture.workspace.id, active.runId);
  assert.equal(fixture.runs.get(fixture.workspace.id, active.runId)?.status, 'cancelled');
  assert.equal(fixture.interrupts(), 1);

  const empty = await runningRun(fixture, 'Empty result');
  const emptyResult = await fixture.runs.finalize(fixture.workspace.id, empty.runId, { status: 'completed', output: '' });
  assert.equal(emptyResult.run.status, 'failed');
  assert.equal(emptyResult.run.failureReason, 'empty_or_unparseable_output');
  assert.equal(fixture.comments.list(fixture.workspace.id, empty.issue.id).length, 0);

  const recovered = await runningRun(fixture, 'Recover task');
  const recoveredResult = await fixture.runs.recover(fixture.workspace.id);
  assert.ok(recoveredResult.recovered.includes(recovered.runId));
  assert.equal(fixture.runs.get(fixture.workspace.id, recovered.runId)?.failureReason, 'runtime_recovery');
  const retry = fixture.runs.list(fixture.workspace.id, { issueId: recovered.issue.id }).find((run) => run.retryOf === recovered.runId);
  assert.ok(retry);
  const activeAfter = await runningRun(fixture, 'Cancel from issue');
  assert.equal(await fixture.runs.cancelIssue(fixture.workspace.id, activeAfter.issue.id), 1);
  assert.equal(fixture.runs.repository().activeForIssue(fixture.workspace.id, activeAfter.issue.id).length, 0);
});


test('fresh-session fallback is visible in the Run and Issue activity without changing the old Run', async (t) => {
  const fixture = setup(t);
  const { issue, runId } = await runningRun(fixture, 'Fresh fallback task');
  const finalized = await fixture.runs.finalize(fixture.workspace.id, runId, {
    status: 'completed', output: 'Completed in a fresh session', sessionId: 'new-session', continuity: 'fresh-fallback',
  });
  assert.equal(finalized.run.continuity, 'fresh-fallback');
  const activity = fixture.comments.activity(fixture.workspace.id, issue.id);
  assert.ok(activity.some((entry) => entry.kind === 'run.continuity_fallback' && entry.runId === runId && String(entry.data).includes('resume_rejected')));
  assert.equal(fixture.runs.get(fixture.workspace.id, runId)?.output, 'Completed in a fresh session');
});
