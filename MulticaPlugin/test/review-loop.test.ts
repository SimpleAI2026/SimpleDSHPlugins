import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService, type RequestChanges } from '../src/host/modules/run/service.ts';
import { requestChangesInput } from '../src/shared/contracts/actions.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

async function setup(t: TestContext, options: { isolatedAutonomy?: boolean } = {}) {
  const fixture = createInboxFixture(t);
  const directory = mkdtempSync(path.join(TMP_ROOT, 'multica-review-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  fixture.raw.prepare(`UPDATE runtimes SET capabilities_json='{"resume":true,"steering":true}' WHERE id=?`).run(fixture.runtimeId);
  const steering = { accepted: true, calls: 0 };
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => directory, allowInPlace: true, isolatedAutonomy: options.isolatedAutonomy ?? true,
    steer: async () => { steering.calls += 1; return { accepted: steering.accepted }; },
  });
  const scheduler = new RunScheduler(runs, fixture.db, { globalMaxConcurrentRuns: 6, onClaim: async () => {} });
  t.after(() => scheduler.stop());
  const ws = fixture.workspace.id;
  const issue = (await fixture.issues.create(ws, { title: 'Export CSV', description: 'Quote commas.', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: 'issue-review' })).issue;
  const dispatch = (authorized = !options.isolatedAutonomy && options.isolatedAutonomy !== undefined) => {
    const outcome = runs.dispatch({ workspaceId: ws, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'Export CSV', authorized });
    assert.equal(outcome.status, 'queued', JSON.stringify(outcome));
    return outcome.runId!;
  };
  const get = (id: string) => runs.get(ws, id)!;
  const start = async (id: string) => {
    await scheduler.tick();
    await scheduler.idle();
    assert.equal(get(id).status, 'dispatched', `run ${id} was not claimed`);
    await runs.transition(ws, id, 'running', {});
    // The workdir record normally comes from preparing the worktree.
    fixture.raw.prepare(`INSERT INTO run_workdirs (run_id,workspace_id,original_path,actual_path,mode,base_commit,branch,source_root,diff_summary_json,created_at,updated_at)
      VALUES (?,?,?,?,'worktree','abc','multica/b',?,'{}',?,?)`).run(id, ws, directory, directory, directory, new Date().toISOString(), new Date().toISOString());
  };
  const complete = (id: string, sessionId = 'session-1') => runs.finalize(ws, id, { status: 'completed', output: `delivered ${id}`, sessionId, processCleanupConfirmed: true });
  const fail = (id: string, extra: { retryable?: boolean } = {}) => runs.finalize(ws, id, { status: 'failed', error: 'boom', processCleanupConfirmed: true, ...extra });
  const issueStatus = () => fixture.issues.get(ws, issue.id)!.status;
  const commentCount = () => fixture.comments.list(ws, issue.id).length;
  const runCount = () => runs.list(ws, { issueId: issue.id }).length;
  const review = (sourceRunId: string, extra: Partial<RequestChanges> = {}, requestId = 'review-1') => runs.requestChanges(ws, {
    issueId: issue.id, sourceRunId, feedback: 'Add a test for empty values.',
    notes: [{ path: 'src/export.ts', line: 12, side: 'new', quote: 'return row;', body: 'Quote this value.' }], ...extra,
  }, requestId);
  const delivered = async () => {
    const id = dispatch();
    await start(id);
    await complete(id);
    assert.equal(issueStatus(), 'in_review');
    return id;
  };
  return { ...fixture, ws, directory, runs, scheduler, steering, issue, dispatch, get, start, complete, fail, issueStatus, commentCount, runCount, review, delivered };
}

test('requesting changes records one comment and one Run that resumes, then returns to review', async (t) => {
  const fixture = await setup(t);
  const source = await fixture.delivered();
  const comments = fixture.commentCount();
  const result = fixture.review(source);
  assert.equal(result.status, 'queued');
  assert.equal(result.status === 'queued' && result.continuity, 'resumed');
  assert.equal(fixture.issueStatus(), 'in_progress');
  assert.equal(fixture.commentCount(), comments + 1);
  const run = fixture.get(result.status === 'queued' ? result.runId : '');
  assert.equal(run.triggerType, 'review');
  assert.equal(run.retryOf, source);
  assert.equal(run.providerSessionId, 'session-1');
  assert.equal(run.workdirPath, fixture.directory);
  assert.match(run.prompt, /Task MUL-1: Export CSV\n\nQuote commas\./);
  assert.match(run.prompt, /Add a test for empty values\./);
  assert.match(run.prompt, /1\. src\/export\.ts:12\n> return row;\nQuote this value\./);

  assert.deepEqual(fixture.review(source), result, 'a resent request is replayed');
  assert.equal(fixture.commentCount(), comments + 1);
  assert.equal(fixture.runCount(), 2);

  await fixture.start(run.id);
  await fixture.complete(run.id);
  assert.equal(fixture.issueStatus(), 'in_review');
});

test('a blocked or failing change request writes nothing', async (t) => {
  const fixture = await setup(t, { isolatedAutonomy: false });
  const source = await fixture.delivered();
  const before = [fixture.commentCount(), fixture.runCount()];
  assert.deepEqual(fixture.review(source), { status: 'blocked', reason: 'permission_confirmation_required' });
  assert.deepEqual([fixture.commentCount(), fixture.runCount()], before);
  assert.equal(fixture.issueStatus(), 'in_review');

  fixture.raw.exec(`CREATE TRIGGER fail_review BEFORE INSERT ON runs WHEN NEW.trigger_type='review' BEGIN SELECT RAISE(ABORT, 'synthetic'); END`);
  assert.throws(() => fixture.review(source, { authorized: true }), /synthetic/);
  assert.deepEqual([fixture.commentCount(), fixture.runCount()], before);
  assert.equal(fixture.issueStatus(), 'in_review');
  fixture.raw.exec('DROP TRIGGER fail_review');

  assert.equal(fixture.review(source, { authorized: true }).status, 'queued', 'the same request id still works after confirmation');
});

test('review is refused outside in_review, for a lost worktree, and downgrades when the session cannot resume', async (t) => {
  const fixture = await setup(t);
  const source = await fixture.delivered();
  fixture.raw.prepare('UPDATE run_workdirs SET actual_path=? WHERE run_id=?').run(path.join(fixture.directory, 'gone'), source);
  assert.deepEqual(fixture.review(source), { status: 'blocked', reason: 'workdir_missing' });
  fixture.raw.prepare('UPDATE run_workdirs SET actual_path=? WHERE run_id=?').run(fixture.directory, source);
  fixture.raw.prepare(`UPDATE runtimes SET capabilities_json='{}' WHERE id=?`).run(fixture.runtimeId);
  const result = fixture.review(source);
  assert.equal(result.status === 'queued' && result.continuity, 'new');
  assert.deepEqual(fixture.review(source, {}, 'review-2'), { status: 'blocked', reason: 'issue_not_in_review' });
  assert.equal(requestChangesInput.safeParse({ issueId: crypto.randomUUID(), sourceRunId: crypto.randomUUID(), feedback: '  ', notes: [] }).success, false);
});

test('queueing skips steering; steering that is not acknowledged queues the follow-up', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.start(source);
  const queued = await fixture.runs.steer(fixture.ws, source, 'also add docs', {}, 'queue');
  assert.equal(fixture.steering.calls, 0);
  assert.equal(fixture.get(queued.queuedRunId!).triggerType, 'follow_up');

  assert.equal((await fixture.runs.steer(fixture.ws, source, 'use tabs')).accepted, true);
  assert.equal(fixture.runCount(), 2);
  fixture.steering.accepted = false;
  const fallback = await fixture.runs.steer(fixture.ws, source, 'use spaces');
  assert.equal(fallback.accepted, false);
  assert.equal(fixture.get(fallback.queuedRunId!).status, 'queued');
});

test('a follow-up runs after its source succeeds and continues the session the source ended with', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.start(source);
  const followUp = (await fixture.runs.steer(fixture.ws, source, 'also add docs', {}, 'queue')).queuedRunId!;
  await fixture.scheduler.tick();
  assert.equal(fixture.get(followUp).status, 'queued');
  await fixture.complete(source, 'session-final');
  assert.equal(fixture.issueStatus(), 'in_progress', 'pending follow-up keeps the issue in progress');
  await fixture.start(followUp);
  assert.equal(fixture.get(followUp).providerSessionId, 'session-final');
  assert.equal(fixture.get(followUp).continuity, 'resumed');
});

test('a follow-up is not run after its source fails or is cancelled, and keeps its text', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.start(source);
  const first = (await fixture.runs.steer(fixture.ws, source, 'first request', {}, 'queue')).queuedRunId!;
  const second = (await fixture.runs.steer(fixture.ws, first, 'second request', {}, 'queue')).queuedRunId!;
  await fixture.fail(source);
  for (const id of [first, second]) {
    assert.equal(fixture.get(id).status, 'cancelled');
    assert.equal(fixture.get(id).failureReason, 'source_run_failed');
  }
  assert.equal(fixture.get(first).prompt, 'first request');
  assert.equal(fixture.issueStatus(), 'todo');
  const resent = (await fixture.runs.steer(fixture.ws, source, 'first request', {}, 'queue')).queuedRunId!;
  await fixture.start(resent);
});

test('a follow-up waits for the automatic retry of its source', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.start(source);
  const followUp = (await fixture.runs.steer(fixture.ws, source, 'also add docs', {}, 'queue')).queuedRunId!;
  const settled = await fixture.runs.finalize(fixture.ws, source, { status: 'failed', error: 'network', failureReason: 'provider_network', retryable: true, automaticRetry: true, processCleanupConfirmed: true });
  assert.ok(settled.retryRun, 'the source is retried');
  assert.equal(fixture.get(followUp).status, 'queued');
  assert.equal(fixture.get(followUp).retryOf, settled.retryRun.id);
});

test('withdrawing a queued follow-up after delivery leaves the issue waiting for review', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.start(source);
  const followUp = (await fixture.runs.steer(fixture.ws, source, 'also add docs', {}, 'queue')).queuedRunId!;
  await fixture.complete(source);
  await fixture.runs.cancel(fixture.ws, followUp);
  assert.equal(fixture.get(followUp).status, 'cancelled');
  assert.equal(fixture.issueStatus(), 'in_review');
});

test('running again carries the member comments written since the last delivery', async (t) => {
  const fixture = await setup(t);
  const comment = (content: string) => fixture.comments.add(fixture.ws, { issueId: fixture.issue.id, content, requestId: `comment-${crypto.randomUUID()}` });
  await comment('before any delivery');
  const first = fixture.dispatch();
  assert.equal(fixture.get(first).prompt, 'Export CSV');
  await fixture.start(first);
  await fixture.complete(first);
  await new Promise((resolve) => setTimeout(resolve, 5));

  const second = fixture.dispatch();
  assert.equal(fixture.get(second).prompt, 'Export CSV', 'no new comments, nothing added');
  await fixture.runs.cancel(fixture.ws, second);

  await comment('add the empty-value test');
  const third = fixture.dispatch();
  assert.match(fixture.get(third).prompt, /^Export CSV\n\nComments since the last delivery:\n\n- add the empty-value test$/);
  await fixture.runs.cancel(fixture.ws, third);

  await comment(`old ${'a'.repeat(5000)}`);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await comment(`new ${'b'.repeat(5000)}`);
  const fourth = fixture.get(fixture.dispatch()).prompt;
  assert.match(fourth, /older omitted/);
  assert.match(fourth, /new bbbb/);
  assert.doesNotMatch(fourth, /old aaaa/);
});
