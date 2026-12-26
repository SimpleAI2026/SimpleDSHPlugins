import assert from 'node:assert/strict';
import test from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';

test('inbox read, archive, filters, snooze, recovery, bulk undo, and standalone reminders', async (t) => {
  const fixture = createInboxFixture(t);
  const first = await fixture.issue('First notification');
  const second = await fixture.issue('Second notification');
  await fixture.agentComment(first.id, 'First result');
  await fixture.agentComment(second.id, 'Second result');
  const list = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 1, cursor: 0 });
  assert.equal(list.total, 2);
  assert.equal(list.items.length, 1);
  assert.ok(list.nextCursor === 1);
  const secondPage = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 1, cursor: list.nextCursor });
  assert.equal(secondPage.items[0]?.id === list.items[0]?.id, false);

  const current = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).items.find((item) => item.issueId === first.id)!;
  await fixture.inbox.mark(fixture.workspace.id, fixture.owner.id, { id: current.id, read: true });
  assert.equal(fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread, 1);
  const archived = await fixture.inbox.archive(fixture.workspace.id, fixture.owner.id, { id: current.id, archived: true });
  assert.ok(archived.undoId);
  assert.equal((await fixture.inbox.archive(fixture.workspace.id, fixture.owner.id, { id: current.id, archived: true })).changed, 0);
  assert.equal((await fixture.inbox.mark(fixture.workspace.id, fixture.owner.id, { id: current.id, read: true })).changed, 0);
  const archivedItems = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'archived', types: ['new_comment'], limit: 50, cursor: 0 });
  assert.equal(archivedItems.items[0]?.read, true);
  await fixture.inbox.undo(fixture.workspace.id, fixture.owner.id, archived.undoId!);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', types: ['new_comment'], limit: 50, cursor: 0 }).items.some((item) => item.id === current.id), true);

  const until = new Date(Date.now() + 3600000).toISOString();
  const snoozed = await fixture.inbox.snooze(fixture.workspace.id, fixture.owner.id, second.id, until);
  assert.equal(fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread, 0);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'snoozed', limit: 50, cursor: 0 }).items[0]?.issueId, second.id);
  await fixture.agentComment(second.id, 'Quiet update');
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'snoozed', limit: 50, cursor: 0 }).items[0]?.updates, 1);
  await fixture.agentComment(second.id, 'Important mention', true);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).items.some((item) => item.issueId === second.id), true);
  await fixture.inbox.snooze(fixture.workspace.id, fixture.owner.id, second.id, until);
  await fixture.inbox.recoverDue(new Date(Date.parse(until) + 1000).toISOString());
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'snoozed', limit: 50, cursor: 0 }).total, 0);
  assert.ok(fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread > 0);

  const readAll = await fixture.inbox.bulk(fixture.workspace.id, fixture.owner.id, { action: 'read_all' });
  assert.ok(readAll.undoId);
  await fixture.inbox.undo(fixture.workspace.id, fixture.owner.id, readAll.undoId!);
  assert.ok(fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread > 0);
  await fixture.issues.update(fixture.workspace.id, first.id, { expectedRevision: 1, status: 'done', requestId: 'complete-first' });
  const completed = await fixture.inbox.bulk(fixture.workspace.id, fixture.owner.id, { action: 'archive_completed' });
  assert.ok(completed.changed > 0);
  await fixture.inbox.undo(fixture.workspace.id, fixture.owner.id, completed.undoId!);
  assert.equal(fixture.issues.get(fixture.workspace.id, first.id)?.status, 'done');
  await assert.rejects(fixture.inbox.bulk(fixture.workspace.id, fixture.owner.id, { action: 'archive_all' }), /confirmation/);
  const all = await fixture.inbox.bulk(fixture.workspace.id, fixture.owner.id, { action: 'archive_all', confirm: true });
  assert.ok(all.changed > 0);
  await fixture.inbox.undo(fixture.workspace.id, fixture.owner.id, all.undoId!);
  assert.ok(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).total > 0);

  const standaloneIssue = await fixture.issue('Standalone reminder');
  const standalone = await fixture.inbox.snooze(fixture.workspace.id, fixture.owner.id, standaloneIssue.id, until);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'snoozed', limit: 50, cursor: 0 }).items.some((item) => item.issueId === standaloneIssue.id), true);
  await fixture.inbox.undo(fixture.workspace.id, fixture.owner.id, standalone.undoId);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'snoozed', limit: 50, cursor: 0 }).items.some((item) => item.issueId === standaloneIssue.id), false);
  assert.equal(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).items.some((item) => item.issueId === standaloneIssue.id), false);
});
