import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { SquadService } from '../src/host/modules/team/squad-service.ts';
import { createRunActions } from '../src/host/modules/run/actions.ts';
import { createApiHandler } from '../src/host/routes/api.ts';

function setup(t: TestContext, isolatedAutonomy = true) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => '/tmp/multica-manual-dispatch',
    allowInPlace: true,
    isolatedAutonomy,
  });
  const squads = new SquadService(fixture.db);
  return { ...fixture, runs, squads };
}

function dispatch(fixture: ReturnType<typeof setup>, issueId: string, assigneeId: string = fixture.agentId, type: 'agent' | 'squad' = 'agent') {
  return fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId, assigneeType: type, assigneeId, triggerType: 'manual', prompt: 'Manual prompt' });
}

test('manual dispatch validates assignee, terminal state and blockers while allowing active review states', async (t) => {
  const fixture = setup(t);
  const valid = (await fixture.issues.create(fixture.workspace.id, { title: 'Valid', assigneeType: 'agent', assigneeId: fixture.agentId, requestId: crypto.randomUUID() })).issue;
  const queued = dispatch(fixture, valid.id);
  assert.equal(queued.status, 'queued');
  assert.equal(dispatch(fixture, valid.id).status, 'coalesced');

  const mismatch = await fixture.issue('Mismatch');
  assert.deepEqual(dispatch(fixture, mismatch.id), { status: 'blocked', reason: 'assignee_mismatch' });
  const terminal = (await fixture.issues.create(fixture.workspace.id, { title: 'Terminal', status: 'done', assigneeType: 'agent', assigneeId: fixture.agentId, requestId: crypto.randomUUID() })).issue;
  assert.deepEqual(dispatch(fixture, terminal.id), { status: 'blocked', reason: 'status_or_dependencies' });

  const blocker = await fixture.issue('Blocker');
  const blocked = (await fixture.issues.create(fixture.workspace.id, { title: 'Blocked', assigneeType: 'agent', assigneeId: fixture.agentId, requestId: crypto.randomUUID() })).issue;
  await fixture.issues.addBlocker(fixture.workspace.id, blocked.id, blocker.id, crypto.randomUUID());
  assert.deepEqual(dispatch(fixture, blocked.id), { status: 'blocked', reason: 'status_or_dependencies' });

  for (const status of ['in_progress', 'in_review'] as const) {
    const issue = (await fixture.issues.create(fixture.workspace.id, { title: status, status, assigneeType: 'agent', assigneeId: fixture.agentId, requestId: crypto.randomUUID() })).issue;
    assert.equal(dispatch(fixture, issue.id).status, 'queued');
  }
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: mismatch.id }).length, 0);
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: terminal.id }).length, 0);
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: blocked.id }).length, 0);
});

test('manual Squad dispatch keeps the fixed leader and offline Agent behavior', async (t) => {
  const fixture = setup(t);
  const squad = await fixture.squads.create(fixture.workspace.id, { name: 'Squad', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId], requestId: crypto.randomUUID() });
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Squad manual', assigneeType: 'squad', assigneeId: squad.id, requestId: crypto.randomUUID() })).issue;
  const first = dispatch(fixture, issue.id, squad.id, 'squad');
  assert.equal(first.status, 'queued');
  const run = fixture.runs.get(fixture.workspace.id, first.runId!)!;
  assert.equal(run.agentId, fixture.agentId);
  assert.equal(run.squadId, squad.id);
  assert.equal(dispatch(fixture, issue.id, squad.id, 'squad').status, 'coalesced');

  fixture.raw.prepare('UPDATE runtimes SET status=? WHERE id=?').run('offline', fixture.runtimeId);
  const offline = (await fixture.issues.create(fixture.workspace.id, { title: 'Offline', assigneeType: 'agent', assigneeId: fixture.agentId, requestId: crypto.randomUUID() })).issue;
  assert.equal(dispatch(fixture, offline.id).status, 'queued');
});

test('manual dispatch keeps permission blocks and API validation does not insert illegal Runs', async (t) => {
  const fixture = setup(t, false);
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Permission', assigneeType: 'agent', assigneeId: fixture.agentId, requestId: crypto.randomUUID() })).issue;
  assert.deepEqual(dispatch(fixture, issue.id), { status: 'blocked', reason: 'permission_confirmation_required' });
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: issue.id }).length, 0);

  const handler = createApiHandler({ actions: createRunActions(fixture.runs), workspaceExists: (id) => id === fixture.workspace.id });
  const response = await handler(new Request('http://localhost/api/multica', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contractVersion: 1, action: 'run.dispatch', workspaceId: fixture.workspace.id, requestId: crypto.randomUUID(), payload: { issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId } }),
  }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.result.status, 'blocked');
  assert.equal(body.result.reason, 'permission_confirmation_required');
  assert.equal(fixture.runs.list(fixture.workspace.id, { issueId: issue.id }).length, 0);
});
