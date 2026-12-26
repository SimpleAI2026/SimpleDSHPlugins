import assert from 'node:assert/strict';
import test from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';

test('agent inbox access requires active run attribution and records audited reads', async (t) => {
  const fixture = createInboxFixture(t);
  const issue = await fixture.issue('Agent inbox');
  await fixture.agentComment(issue.id);
  const runId = fixture.run(issue.id);
  const filter = { view: 'inbox' as const, limit: 50, cursor: 0 };
  const result = fixture.inbox.agentList(fixture.workspace.id, runId, fixture.agentId, fixture.owner.id, filter);
  assert.equal(result.items.length, 1);
  assert.throws(() => fixture.inbox.agentList(fixture.workspace.id, crypto.randomUUID(), fixture.agentId, fixture.owner.id, filter), /attribution/);
  assert.throws(() => fixture.inbox.agentList(fixture.workspace.id, runId, crypto.randomUUID(), fixture.owner.id, filter), /attribution/);
  assert.throws(() => fixture.inbox.agentList(fixture.workspace.id, runId, fixture.agentId, crypto.randomUUID(), filter), /attribution/);
  assert.throws(() => fixture.inbox.agentList(crypto.randomUUID(), runId, fixture.agentId, fixture.owner.id, filter), /attribution/);
  const completedRun = fixture.run(issue.id, 'completed');
  assert.throws(() => fixture.inbox.agentList(fixture.workspace.id, completedRun, fixture.agentId, fixture.owner.id, filter), /attribution/);
  const id = result.items[0]!.id;
  const marked = await fixture.inbox.agentMark(fixture.workspace.id, runId, fixture.agentId, fixture.owner.id, { id, read: true });
  assert.equal(marked.changed, 1);
  const audit = fixture.raw.prepare('SELECT * FROM agent_audit WHERE run_id=? AND agent_id=? AND member_id=?').get(runId, fixture.agentId, fixture.owner.id) as { action: string; resource_id: string } | undefined;
  assert.equal(audit?.action, 'inbox.read');
  assert.equal(audit?.resource_id, id);
  assert.equal(Object.hasOwn(fixture.inbox, 'agentDelete'), false);
});
