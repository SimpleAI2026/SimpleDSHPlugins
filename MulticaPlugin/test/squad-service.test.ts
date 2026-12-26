import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { SquadService, squadInputSchema } from '../src/host/modules/team/squad-service.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  const squads = new SquadService(fixture.db);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => process.cwd(),
    allowInPlace: false,
    isolatedAutonomy: true,
  });
  return { ...fixture, squads, runs };
}

function addAgent(fixture: ReturnType<typeof setup>, name: string, runtimeId = fixture.runtimeId) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (
    id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, fixture.workspace.id, fixture.owner.id, name, runtimeId, 'worktree', 'default', now, now);
  return id;
}

test('Squad CRUD is idempotent, case-insensitively unique and validates active leaders and members', async (t) => {
  const fixture = setup(t);
  const memberId = addAgent(fixture, 'Reviewer');
  const requestId = crypto.randomUUID();
  const created = await fixture.squads.create(fixture.workspace.id, {
    name: 'Delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, memberId], requestId,
  });
  assert.deepEqual(created.memberIds, [fixture.agentId, memberId].sort((a, b) => {
    const an = a === fixture.agentId ? 'Builder' : 'Reviewer';
    const bn = b === fixture.agentId ? 'Builder' : 'Reviewer';
    return an.localeCompare(bn) || a.localeCompare(b);
  }));
  assert.equal(created.leaderAvailable, true);
  const repeated = await fixture.squads.create(fixture.workspace.id, {
    name: 'Delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, memberId], requestId,
  });
  assert.equal(repeated.id, created.id);
  assert.equal(fixture.squads.list(fixture.workspace.id).length, 1);
  await assert.rejects(fixture.squads.create(fixture.workspace.id, {
    name: 'delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId], requestId: crypto.randomUUID(),
  }), /already exists/);

  const updated = await fixture.squads.update(fixture.workspace.id, created.id, {
    leaderAgentId: memberId, memberIds: [memberId], requestId: crypto.randomUUID(),
  });
  assert.equal(updated.leaderAgentId, memberId);
  assert.deepEqual(updated.memberIds, [memberId]);
  fixture.raw.prepare('UPDATE agents SET archived_at=? WHERE id=?').run(new Date().toISOString(), memberId);
  await assert.rejects(fixture.squads.update(fixture.workspace.id, created.id, {
    name: 'Unavailable', requestId: crypto.randomUUID(),
  }), /must be an active Agent/);
  const archived = await fixture.squads.archive(fixture.workspace.id, created.id);
  assert.ok(archived.squad.archivedAt);
  assert.equal((await fixture.squads.archive(fixture.workspace.id, created.id)).unchanged, true);
  assert.throws(() => fixture.squads.get(crypto.randomUUID(), created.id), /Squad not found/);
});

test('Squad dispatch creates only the leader Run and blocks unavailable leaders without reassignment', async (t) => {
  const fixture = setup(t);
  const memberId = addAgent(fixture, 'Reviewer');
  const squad = await fixture.squads.create(fixture.workspace.id, {
    name: 'Delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, memberId], requestId: crypto.randomUUID(),
  });
  const issue = (await fixture.issues.create(fixture.workspace.id, {
    title: 'Squad delivery', assigneeType: 'squad', assigneeId: squad.id, requestId: crypto.randomUUID(),
  })).issue;
  const dispatched = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'squad',
    assigneeId: squad.id,
    triggerType: 'assigned',
    prompt: issue.title,
  });
  assert.equal(dispatched.status, 'queued');
  const run = fixture.runs.get(fixture.workspace.id, dispatched.runId!)!;
  assert.equal(run.agentId, fixture.agentId);
  assert.equal(run.squadId, squad.id);
  assert.notEqual(run.agentId, memberId);
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.assigneeType, 'squad');
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.assigneeId, squad.id);

  const offlineIssue = await fixture.issue('Offline leader');
  fixture.raw.prepare('UPDATE runtimes SET status=? WHERE id=?').run('offline', fixture.runtimeId);
  const offline = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: offlineIssue.id,
    assigneeType: 'squad',
    assigneeId: squad.id,
    triggerType: 'assigned',
    prompt: offlineIssue.title,
  });
  assert.deepEqual(offline, { status: 'blocked', reason: 'squad_leader_unavailable' });
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: offlineIssue.id }).length, 0);
  fixture.raw.prepare('UPDATE runtimes SET status=? WHERE id=?').run('online', fixture.runtimeId);
  fixture.raw.prepare('UPDATE agents SET archived_at=? WHERE id=?').run(new Date().toISOString(), fixture.agentId);
  const archived = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: offlineIssue.id,
    assigneeType: 'squad',
    assigneeId: squad.id,
    triggerType: 'assigned',
    prompt: offlineIssue.title,
  });
  assert.deepEqual(archived, { status: 'blocked', reason: 'squad_leader_unavailable' });
  fixture.raw.prepare('UPDATE agents SET archived_at=NULL WHERE id=?').run(fixture.agentId);
  await fixture.squads.archive(fixture.workspace.id, squad.id);
  assert.equal(fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: offlineIssue.id,
    assigneeType: 'squad',
    assigneeId: squad.id,
    triggerType: 'assigned',
    prompt: offlineIssue.title,
  }).status, 'blocked');
});


test('Squad input enforces the 1-64 member limit and rejects archived Agents', async (t) => {
  const fixture = setup(t);
  const memberId = addAgent(fixture, 'Archived member');
  fixture.raw.prepare('UPDATE agents SET archived_at=? WHERE id=?').run(new Date().toISOString(), memberId);
  await assert.rejects(fixture.squads.create(fixture.workspace.id, {
    name: 'Archived squad', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, memberId], requestId: crypto.randomUUID(),
  }), /active Agent/);
  const tooMany = squadInputSchema.safeParse({
    name: 'Too many', leaderAgentId: fixture.agentId,
    memberIds: Array.from({ length: 65 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`),
  });
  assert.equal(tooMany.success, false);
});
