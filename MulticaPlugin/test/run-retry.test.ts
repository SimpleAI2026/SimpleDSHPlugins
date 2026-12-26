import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { RunService } from '../src/host/modules/run/service.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function setup(t: TestContext, interrupt?: (run: RunView) => Promise<{ confirmed: boolean; error?: string }>) {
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

async function running(fixture: ReturnType<typeof setup>, title: string) {
  const value = await queued(fixture, title);
  await fixture.runs.transition(fixture.workspace.id, value.run.id, 'dispatched', { lease: crypto.randomUUID() });
  await fixture.runs.transition(fixture.workspace.id, value.run.id, 'running', { pid: 1234, processStartedAt: new Date().toISOString() });
  return { issue: value.issue, run: fixture.runs.get(fixture.workspace.id, value.run.id)! };
}

test('transient failure creates one atomic resumed retry, then stops at the automatic attempt limit', async (t) => {
  const fixture = setup(t);
  const first = await running(fixture, 'Network retry');
  await fixture.runs.appendEvent(fixture.workspace.id, first.run.id, 'claude', 'message', { type: 'message', content: 'original event' });
  const failed = await fixture.runs.finalize(fixture.workspace.id, first.run.id, {
    status: 'failed', error: 'temporary network', failureReason: 'provider_network', sessionId: 'session-1', retryable: true,
  });
  const second = failed.retryRun!;
  assert.equal(second.attempt, 2);
  assert.equal(second.retryOf, first.run.id);
  assert.equal(second.providerSessionId, 'session-1');
  assert.equal(second.continuity, 'resumed');
  assert.equal(second.workdirPath, first.run.workdirPath);
  assert.equal(second.prompt, first.run.prompt);
  assert.equal(fixture.issues.get(fixture.workspace.id, first.issue.id)?.status, 'in_progress');
  assert.equal(fixture.runs.events(fixture.workspace.id, second.id).length, 0);
  await fixture.runs.transition(fixture.workspace.id, second.id, 'dispatched', { lease: crypto.randomUUID() });
  await fixture.runs.transition(fixture.workspace.id, second.id, 'running');
  const final = await fixture.runs.finalize(fixture.workspace.id, second.id, {
    status: 'failed', error: 'network failed again', failureReason: 'provider_network', sessionId: 'session-2', retryable: true,
  });
  assert.equal(final.retryRun, null);
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: first.issue.id }).length, 2);
  assert.equal(fixture.issues.get(fixture.workspace.id, first.issue.id)?.status, 'todo');
  assert.equal(fixture.runs.get(fixture.workspace.id, first.run.id)?.error, 'temporary network');
  assert.equal(fixture.runs.get(fixture.workspace.id, first.run.id)?.providerSessionId, 'session-1');
  const fresh = await fixture.runs.retry(fixture.workspace.id, second.id, { fresh: true });
  assert.equal(fresh.attempt, 3);
  assert.equal(fresh.retryOf, second.id);
  assert.equal(fresh.providerSessionId, null);
  assert.equal(fresh.continuity, 'new');
  assert.equal(fresh.workdirPath, second.workdirPath);
  assert.equal(fixture.runs.get(fixture.workspace.id, second.id)?.providerSessionId, 'session-2');
});

test('authentication, quota, model, configuration, and unknown errors never auto retry', async (t) => {
  const fixture = setup(t);
  const reasons = ['authentication', 'quota_exceeded', 'model_error', 'configuration', 'unknown'];
  for (const reason of reasons) {
    const value = await running(fixture, `Failure ${reason}`);
    const result = await fixture.runs.finalize(fixture.workspace.id, value.run.id, {
      status: 'failed', error: `synthetic ${reason}`, failureReason: reason, retryable: true,
    });
    assert.equal(result.retryRun, null, reason);
    assert.equal(result.run.status, 'failed');
    assert.equal(fixture.issues.get(fixture.workspace.id, value.issue.id)?.status, 'todo');
  }
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 0);
  const timeout = await running(fixture, 'Timeout retry');
  const retried = await fixture.runs.finalize(fixture.workspace.id, timeout.run.id, {
    status: 'failed', error: 'provider timeout', failureReason: 'provider_timeout', retryable: true,
  });
  assert.equal(retried.retryRun?.attempt, 2);
});

test('queued and running cancellation prevent future starts and return eligible Issues to Todo', async (t) => {
  const fixture = setup(t);
  const pending = await queued(fixture, 'Cancel queued');
  const cancelled = await fixture.runs.cancel(fixture.workspace.id, pending.run.id);
  assert.equal(cancelled.run.status, 'cancelled');
  await assert.rejects(fixture.runs.transition(fixture.workspace.id, pending.run.id, 'dispatched'), /Cannot transition/);
  const active = await running(fixture, 'Cancel running');
  const stopped = await fixture.runs.cancel(fixture.workspace.id, active.run.id);
  assert.equal(stopped.run.status, 'cancelled');
  assert.equal(fixture.issues.get(fixture.workspace.id, active.issue.id)?.status, 'todo');
  const retry = await fixture.runs.retry(fixture.workspace.id, active.run.id, { fresh: false });
  assert.equal(retry.retryOf, active.run.id);
  assert.equal(fixture.runs.get(fixture.workspace.id, active.run.id)?.status, 'cancelled');
});

test('unconfirmed process cleanup becomes a non-retryable diagnostic failure', async (t) => {
  const fixture = setup(t, async () => ({ confirmed: false, error: 'synthetic process still alive' }));
  const active = await running(fixture, 'Cleanup failure');
  const result = await fixture.runs.cancel(fixture.workspace.id, active.run.id);
  assert.equal(result.run.status, 'failed');
  assert.equal(result.run.failureReason, 'cleanup_unconfirmed');
  assert.equal(result.run.error, 'synthetic process still alive');
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 0);
});

test('automatic retry insertion and original finalization commit or roll back together', async (t) => {
  const fixture = setup(t);
  const active = await running(fixture, 'Atomic retry');
  fixture.raw.prepare(`CREATE TRIGGER fail_retry_insert BEFORE INSERT ON runs WHEN NEW.retry_of IS NOT NULL
    BEGIN SELECT RAISE(ABORT, 'synthetic retry insert failure'); END`).run();
  await assert.rejects(fixture.runs.finalize(fixture.workspace.id, active.run.id, {
    status: 'failed', error: 'network', failureReason: 'provider_network', retryable: true,
  }), /synthetic retry insert failure/);
  assert.equal(fixture.runs.get(fixture.workspace.id, active.run.id)?.status, 'running');
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 0);
  assert.equal((fixture.raw.prepare('SELECT count(*) AS count FROM inbox_items WHERE issue_id=?').get(active.issue.id) as { count: number }).count, 0);
  fixture.raw.prepare('DROP TRIGGER fail_retry_insert').run();
  const completed = await fixture.runs.finalize(fixture.workspace.id, active.run.id, {
    status: 'failed', error: 'network', failureReason: 'provider_network', retryable: true,
  });
  assert.equal(completed.run.status, 'failed');
  assert.equal(completed.retryRun?.status, 'queued');
});
