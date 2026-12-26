import assert from 'node:assert/strict';
import test from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';

test('notification rules cover own actions, agent comments, mentions, preferences, and failure dedup', async (t) => {
  const fixture = createInboxFixture(t);
  const issue = await fixture.issue('Notify me');
  await fixture.comments.add(fixture.workspace.id, { issueId: issue.id, content: 'My own comment', requestId: 'own' });
  assert.equal(fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread, 0);
  await fixture.agentComment(issue.id, 'Agent result');
  await fixture.agentComment(issue.id, 'Agent follow-up');
  assert.equal(fixture.inbox.count(fixture.workspace.id, fixture.owner.id).unread, 2);
  const grouped = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 });
  assert.equal(grouped.items.length, 1);
  assert.equal(grouped.items[0]?.updateCount, 2);
  assert.equal(grouped.items[0]?.unreadCount, 2);

  const mentionedIssue = await fixture.issue('Direct mention');
  await fixture.issues.subscribe(fixture.workspace.id, mentionedIssue.id, fixture.owner.id, false);
  await fixture.agentComment(mentionedIssue.id, 'Please decide @Local User', true);
  const mention = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', types: ['mentioned'], limit: 50, cursor: 0 });
  assert.equal(mention.items[0]?.issueId, mentionedIssue.id);
  assert.equal(mention.items[0]?.type, 'mentioned');

  const runId = fixture.run(issue.id, 'failed');
  const failure = { workspaceId: fixture.workspace.id, issueId: issue.id, runId, agentId: fixture.agentId, title: issue.title, error: 'Provider failed' };
  assert.equal(fixture.inbox.notifyRunFailure(failure), 1);
  assert.equal(fixture.inbox.notifyRunFailure(failure), 0);

  await fixture.inbox.setPreference(fixture.workspace.id, fixture.owner.id, 'comments', false);
  await fixture.agentComment(issue.id, 'This should not notify');
  const ordinary = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', types: ['new_comment'], limit: 50, cursor: 0 });
  assert.equal(ordinary.items[0]?.updateCount, 2);
  await fixture.agentComment(issue.id, 'Direct mention still works', true);
  const mentions = fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', types: ['mentioned'], limit: 50, cursor: 0 });
  assert.ok(mentions.items.some((item) => item.issueId === issue.id));
  assert.equal(fixture.inbox.preferences(fixture.workspace.id, fixture.owner.id).find((item) => item.kind === 'status_changes')?.enabled, false);
});
