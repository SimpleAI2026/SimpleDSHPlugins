import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

async function setup(t: TestContext, options: { isolatedAutonomy?: boolean } = {}) {
  const fixture = createInboxFixture(t);
  fixture.raw.prepare(`UPDATE runtimes SET capabilities_json='{"resume":true}' WHERE id=?`).run(fixture.runtimeId);
  let runs: RunService;
  const issues = new IssueService(fixture.db, fixture.workspaces, { notifications: fixture.inbox, dispatch: (input) => runs.dispatch(input) });
  const comments = new CommentService(fixture.db, fixture.workspaces, issues, fixture.inbox);
  runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues, inbox: fixture.inbox, comments,
    defaultWorkdir: () => '/tmp/multica-wake', allowInPlace: true, isolatedAutonomy: options.isolatedAutonomy ?? true,
  });
  const scheduler = new RunScheduler(runs, fixture.db, { globalMaxConcurrentRuns: 6, onClaim: async () => {} });
  t.after(() => scheduler.stop());
  const ws = fixture.workspace.id;
  const issue = (await issues.create(ws, { title: 'Export CSV', description: 'Quote commas.', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: 'issue-wake' })).issue;
  const comment = (content: string, extra: Partial<Parameters<CommentService['add']>[1]> = {}) =>
    comments.add(ws, { issueId: issue.id, content, requestId: `comment-${crypto.randomUUID()}`, ...extra });
  const issueRuns = () => runs.list(ws, { issueId: issue.id });
  const deliver = async (sessionId: string) => {
    const outcome = runs.dispatch({ workspaceId: ws, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'work', authorized: true });
    await scheduler.tick();
    await scheduler.idle();
    await runs.transition(ws, outcome.runId!, 'running', {});
    await runs.finalize(ws, outcome.runId!, { status: 'completed', output: 'delivered', sessionId, processCleanupConfirmed: true });
    return outcome.runId!;
  };
  const setStatus = (status: string) => fixture.raw.prepare('UPDATE issues SET status=? WHERE id=?').run(status, issue.id);
  const status = () => issues.get(ws, issue.id)!.status;
  return { ...fixture, ws, issues, comments, runs, scheduler, issue, comment, issueRuns, deliver, setStatus, status };
}

test('a comment without the switch never creates a run', async (t) => {
  const fixture = await setup(t);
  await fixture.deliver('s1');
  const before = fixture.issueRuns().length;
  const saved = await fixture.comment('just a note');
  await fixture.comment('a reply', { parentId: saved.comment.id });
  assert.equal(fixture.issueRuns().length, before);
  assert.deepEqual(saved.runOutcomes, []);
});

test('waking the assignee resumes the session, carries the task and comment, and reopens a delivered issue', async (t) => {
  const fixture = await setup(t);
  await fixture.deliver('session-7');
  const result = await fixture.comment('also handle empty values', { wakeAssignee: true, requestId: 'wake-1' });
  assert.equal((result.runOutcomes[0]!.outcome as { status: string }).status, 'queued');
  const [run] = fixture.issueRuns();
  assert.equal(run!.triggerType, 'comment_wake');
  assert.equal(run!.triggerId, result.comment.id);
  assert.equal(run!.providerSessionId, 'session-7');
  assert.equal(run!.continuity, 'resumed');
  assert.match(run!.prompt, /Task MUL-1: Export CSV\n\nQuote commas\.\n\nNew comment from the user:\n\nalso handle empty values/);
  assert.equal(fixture.status(), 'in_progress');
  await fixture.comment('also handle empty values', { wakeAssignee: true, requestId: 'wake-1' });
  assert.equal(fixture.issueRuns().length, 2, 'a resent comment is replayed');
});

test('waking a busy assignee queues the comment behind the running work', async (t) => {
  const fixture = await setup(t);
  fixture.setStatus('todo');
  const outcome = fixture.runs.dispatch({ workspaceId: fixture.ws, issueId: fixture.issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'work' });
  const result = await fixture.comment('one more thing', { wakeAssignee: true });
  assert.equal((result.runOutcomes[0]!.outcome as { status: string }).status, 'queued');
  const [followUp] = fixture.issueRuns();
  assert.equal(followUp!.triggerType, 'follow_up');
  assert.equal(followUp!.retryOf, outcome.runId);
  assert.equal(followUp!.prompt, 'one more thing');
});

test('the comment is saved and the reason reported when the assignee cannot be woken', async (t) => {
  const fixture = await setup(t);
  const reason = async () => {
    const saved = await fixture.comment('please', { wakeAssignee: true });
    assert.ok(saved.comment.id);
    return (saved.runOutcomes[0]!.outcome as { reason: string }).reason;
  };
  fixture.setStatus('done');
  assert.equal(await reason(), 'status_or_dependencies');
  fixture.setStatus('todo');
  const blocker = (await fixture.issues.create(fixture.ws, { title: 'blocker', requestId: 'blocker' })).issue;
  await fixture.issues.addBlocker(fixture.ws, fixture.issue.id, blocker.id, 'block-wake');
  assert.equal(await reason(), 'status_or_dependencies');
  await fixture.issues.removeBlocker(fixture.ws, fixture.issue.id, blocker.id, 'unblock-wake');
  fixture.raw.prepare('UPDATE agents SET archived_at=? WHERE id=?').run(new Date().toISOString(), fixture.agentId);
  assert.equal(await reason(), 'agent_unavailable');
  // Releasing the blocker starts the assignee by itself; none of the comments did.
  assert.deepEqual(fixture.issueRuns().map((run) => run.triggerType), ['assigned']);
});

test('a wake that needs permission is retried for the saved comment after confirmation', async (t) => {
  const fixture = await setup(t, { isolatedAutonomy: false });
  const saved = await fixture.comment('please', { wakeAssignee: true });
  assert.equal((saved.runOutcomes[0]!.outcome as { reason: string }).reason, 'permission_confirmation_required');
  assert.equal(fixture.issueRuns().length, 0);
  const outcome = await fixture.comments.wake(fixture.ws, { issueId: fixture.issue.id, commentId: saved.comment.id, authorized: true, requestId: 'confirm-1' });
  assert.equal(outcome.status, 'queued');
  assert.deepEqual(await fixture.comments.wake(fixture.ws, { issueId: fixture.issue.id, commentId: saved.comment.id, authorized: true, requestId: 'confirm-1' }), outcome);
  assert.equal(fixture.issueRuns().length, 1);
  await assert.rejects(fixture.comments.wake(fixture.ws, { issueId: fixture.issue.id, commentId: crypto.randomUUID(), requestId: 'confirm-2' }), (cause: unknown) => (cause as { code?: string }).code === 'comment_not_found');
});

test('mentioning an agent still wakes it and ignores the switch', async (t) => {
  const fixture = await setup(t);
  const result = await fixture.comment('@Builder look', { wakeAssignee: true, mentions: [{ type: 'agent', id: fixture.agentId }] });
  assert.equal(result.runOutcomes.length, 1);
  assert.equal(fixture.issueRuns().length, 1);
  assert.equal(fixture.issueRuns()[0]!.triggerType, 'mentioned');
});

test('confirming the same comment twice does not start a second run', async (t) => {
  const fixture = await setup(t);
  await fixture.deliver('s1');
  const saved = await fixture.comment('please fix');
  const wake = (requestId: string) => fixture.comments.wake(fixture.ws, { issueId: fixture.issue.id, commentId: saved.comment.id, requestId });
  const first = await wake('confirm-1') as { status: string; runId: string };
  const before = fixture.issueRuns().length;
  const second = await wake('confirm-2') as { status: string; runId: string; reason?: string };
  assert.equal(fixture.issueRuns().length, before);
  assert.deepEqual([second.status, second.runId, second.reason], ['coalesced', first.runId, 'already_woken']);
});
