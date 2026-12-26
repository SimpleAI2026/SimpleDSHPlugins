import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';
import { InboxTriageService } from '../src/host/modules/inbox/triage-service.ts';
import { RevisionConflictError } from '../src/host/db/transaction.ts';
import { createInboxActions } from '../src/host/modules/inbox/actions.ts';
import { createApiHandler } from '../src/host/routes/api.ts';

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  const triage = new InboxTriageService(fixture.db, fixture.inbox, fixture.issues);
  return { ...fixture, triage };
}

test('done_archive is atomic and idempotent, and joint undo restores both sides once', async (t) => {
  const fixture = setup(t);
  const issue = await fixture.issue('Complete with notification');
  await fixture.agentComment(issue.id);
  const count = (sql: string) => (fixture.raw.prepare(sql).get() as { count: number }).count;
  const requestId = crypto.randomUUID();
  const done = await fixture.triage.doneArchive(fixture.workspace.id, fixture.owner.id, issue.id, requestId);
  assert.equal(done.issue.status, 'done');
  assert.ok(done.undoId);
  assert.equal(done.changed, 1);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'done');
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'archived', limit: 50, cursor: 0 }).total, 1);
  const undoRow = fixture.raw.prepare('SELECT kind,payload_json FROM undo_actions WHERE id=?').get(done.undoId) as { kind: string; payload_json: string };
  assert.equal(undoRow.kind, 'issue_done_archive');
  const payload = JSON.parse(undoRow.payload_json);
  assert.equal(payload.previousStatus, 'todo');
  assert.equal(payload.revisionAfterDone, 2);
  assert.ok(Array.isArray(payload.items));

  const repeated = await fixture.triage.doneArchive(fixture.workspace.id, fixture.owner.id, issue.id, requestId);
  assert.equal(repeated.undoId, done.undoId);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.revision, 2);
  assert.equal(count('SELECT count(*) AS count FROM undo_actions'), 1);
  assert.equal(count(`SELECT count(*) AS count FROM idempotency_keys WHERE action='inbox.done_archive'`), 1);

  const undoRequestId = crypto.randomUUID();
  const undone = await fixture.triage.undo(fixture.workspace.id, fixture.owner.id, done.undoId, undoRequestId);
  assert.equal(undone.undone, true);
  assert.equal(undone.issue?.status, 'todo');
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).total, 1);
  const repeatedUndo = await fixture.triage.undo(fixture.workspace.id, fixture.owner.id, done.undoId, undoRequestId);
  assert.equal(repeatedUndo.undone, true);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.revision, 3);
  assert.equal(count('SELECT count(*) AS count FROM runs'), 0);
});

test('done_archive rolls back issue, notification, activity and outbox when archive fails', async (t) => {
  const fixture = setup(t);
  const issue = await fixture.issue('Atomic failure');
  await fixture.agentComment(issue.id);
  const count = (sql: string) => (fixture.raw.prepare(sql).get() as { count: number }).count;
  const counts = () => ({
    activities: count('SELECT count(*) AS count FROM issue_activities'),
    outbox: count('SELECT count(*) AS count FROM event_outbox'),
  });
  const before = counts();
  fixture.raw.exec(`CREATE TRIGGER reject_inbox_archive BEFORE UPDATE OF archived ON inbox_items WHEN NEW.archived=1 BEGIN SELECT RAISE(ABORT,'archive rejected'); END`);
  await assert.rejects(fixture.triage.doneArchive(fixture.workspace.id, fixture.owner.id, issue.id, crypto.randomUUID()), /archive rejected/);
  fixture.raw.exec('DROP TRIGGER reject_inbox_archive');
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'todo');
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.revision, 1);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).total, 1);
  assert.deepEqual(counts(), before);
  assert.equal(count('SELECT count(*) AS count FROM undo_actions'), 0);
});

test('joint undo rejects revision conflicts and expiry without changing either side, while legacy undo still works', async (t) => {
  const fixture = setup(t);
  const issue = await fixture.issue('Conflict guard');
  await fixture.agentComment(issue.id);
  const done = await fixture.triage.doneArchive(fixture.workspace.id, fixture.owner.id, issue.id, crypto.randomUUID());
  await fixture.issues.update(fixture.workspace.id, issue.id, { expectedRevision: 2, priority: 'high', requestId: crypto.randomUUID() });
  await assert.rejects(fixture.triage.undo(fixture.workspace.id, fixture.owner.id, done.undoId, crypto.randomUUID()), RevisionConflictError);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'done');
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.priority, 'high');
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'archived', limit: 50, cursor: 0 }).total, 1);
  assert.equal((fixture.raw.prepare('SELECT count(*) AS count FROM undo_actions WHERE id=?').get(done.undoId) as { count: number }).count, 1);

  fixture.raw.prepare('UPDATE undo_actions SET expires_at=? WHERE id=?').run(new Date(Date.now() - 1000).toISOString(), done.undoId);
  await assert.rejects(fixture.triage.undo(fixture.workspace.id, fixture.owner.id, done.undoId, crypto.randomUUID()), /expired/);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'done');
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'archived', limit: 50, cursor: 0 }).total, 1);

  const legacy = await fixture.inbox.archive(fixture.workspace.id, fixture.owner.id, { issueId: issue.id, archived: false });
  assert.equal(legacy.undoId, null);
  const archived = await fixture.inbox.archive(fixture.workspace.id, fixture.owner.id, { issueId: issue.id, archived: true });
  assert.ok(archived.undoId);
  await fixture.triage.undo(fixture.workspace.id, fixture.owner.id, archived.undoId!, crypto.randomUUID());
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).total, 1);
});

test('done_archive API validates envelopes, returns revision conflicts and preserves ordinary actions', async (t) => {
  const fixture = setup(t);
  const actions = createInboxActions(fixture.inbox, fixture.workspaces, fixture.triage);
  assert.ok(actions['inbox.archive'] && actions['inbox.snooze'] && actions['inbox.preferences.get']);
  const handler = createApiHandler({
    actions,
    workspaceExists: (id) => id === fixture.workspace.id,
  });
  const issue = await fixture.issue('API triage');
  await fixture.agentComment(issue.id);
  const requestId = crypto.randomUUID();
  const call = (action: string, payload: unknown, id = crypto.randomUUID()) => new Request('http://localhost/api/multica', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contractVersion: 1, action, workspaceId: fixture.workspace.id, requestId: id, payload }),
  });
  const invalid = await handler(call('inbox.done_archive', { issueId: 'not-a-uuid' }));
  assert.equal(invalid.status, 400);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'todo');

  const first = await handler(call('inbox.done_archive', { issueId: issue.id }, requestId));
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  const undoId = firstBody.result.undoId;
  const repeated = await handler(call('inbox.done_archive', { issueId: issue.id }, requestId));
  const repeatedBody = await repeated.json();
  assert.equal(repeatedBody.result.undoId, undoId);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.revision, 2);

  await fixture.issues.update(fixture.workspace.id, issue.id, { expectedRevision: 2, priority: 'high', requestId: crypto.randomUUID() });
  const conflict = await handler(call('inbox.undo', { id: undoId }));
  assert.equal(conflict.status, 409);
  const conflictBody = await conflict.json();
  assert.equal(conflictBody.error.code, 'revision_conflict');
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'done');
});
