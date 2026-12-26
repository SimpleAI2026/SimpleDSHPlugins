import assert from 'node:assert/strict';
import { createConnection } from 'node:net';
import test, { type TestContext } from 'node:test';
import { bridgeRequestSchema, type BridgeAction, type BridgeRequest } from '../src/shared/agent-bridge-protocol/index.ts';
import { AgentBridgeServer } from '../src/host/agent/bridge/server.ts';
import { AgentBridgeService } from '../src/host/agent/bridge/service.ts';
import { requestBridge } from '../src/host/agent/bridge/cli.ts';
import { SquadService } from '../src/host/modules/team/squad-service.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => process.cwd(),
    allowInPlace: false,
    isolatedAutonomy: true,
  });
  const squads = new SquadService(fixture.db);
  const memberId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(memberId, fixture.workspace.id, fixture.owner.id, 'Member', fixture.runtimeId, 'worktree', 'default', now, now);
  const service = new AgentBridgeService(fixture.db, { workspaces: fixture.workspaces, issues: fixture.issues, comments: fixture.comments, runs });
  const server = new AgentBridgeServer(fixture.stateDir, runs, service);
  t.after(() => server.stopAll());
  return { ...fixture, runs, squads, memberId, server };
}

async function leaderRun(fixture: Awaited<ReturnType<typeof setup>>) {
  const squad = await fixture.squads.create(fixture.workspace.id, {
    name: 'Delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, fixture.memberId], requestId: crypto.randomUUID(),
  });
  const issue = (await fixture.issues.create(fixture.workspace.id, {
    title: 'Bridge delegation', assigneeType: 'squad', assigneeId: squad.id, requestId: crypto.randomUUID(),
  })).issue;
  const dispatched = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'squad', assigneeId: squad.id, triggerType: 'assigned', prompt: issue.title,
  });
  const runId = dispatched.runId!;
  await fixture.runs.transition(fixture.workspace.id, runId, 'dispatched', { lease: 'leader-lease' });
  await fixture.runs.transition(fixture.workspace.id, runId, 'running');
  return { squad, issue, run: fixture.runs.get(fixture.workspace.id, runId)! };
}

function request(fixture: Awaited<ReturnType<typeof setup>>, credentials: { socketPath: string; token: string }, runId: string, action: BridgeAction, payload: BridgeRequest['payload'], requestId = crypto.randomUUID()) {
  return requestBridge({
    ...credentials,
    runId,
    workspaceId: fixture.workspace.id,
    requestId,
    action,
    payload,
  });
}

function rawRequest(socketPath: string, message: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('connect', () => socket.write(message));
    socket.on('data', (chunk: string) => { buffer += chunk; });
    socket.on('end', () => {
      try { resolve(JSON.parse(buffer.trim()) as Record<string, unknown>); } catch (cause) { reject(cause); }
    });
    socket.on('error', reject);
  });
}

test('Run-scoped socket rejects wrong tokens, cross-Workspace and oversized messages and revokes terminal Runs', async (t) => {
  const fixture = setup(t);
  const { issue, run } = await leaderRun(fixture);
  const credentials = await fixture.server.start(run.id);
  assert.ok(credentials.socketPath.endsWith('.sock'));
  assert.equal(credentials.token.length >= 40, true);

  await assert.rejects(request(fixture, { ...credentials, token: 'x'.repeat(43) }, run.id, 'issue.comment', {
    issueId: issue.id, content: 'Wrong token',
  }), /invalid or revoked/);
  await assert.rejects(requestBridge({
    ...credentials, runId: run.id, workspaceId: crypto.randomUUID(), action: 'issue.comment', payload: { issueId: issue.id, content: 'Wrong workspace' },
  }), /expired/);
  const oversized = await rawRequest(credentials.socketPath, `${'x'.repeat(65 * 1024)}\n`);
  assert.equal((oversized.error as { code: string }).code, 'message_too_large');
  const malformed = await rawRequest(credentials.socketPath, 'not-json\n');
  assert.equal((malformed.error as { code: string }).code, 'invalid_json');

  await fixture.runs.cancel(fixture.workspace.id, run.id);
  await assert.rejects(request(fixture, credentials, run.id, 'issue.comment', {
    issueId: issue.id, content: 'Expired Run',
  }), /expired/);
  await fixture.server.stop(run.id);
  await assert.rejects(request(fixture, credentials, run.id, 'issue.comment', {
    issueId: issue.id, content: 'Revoked token',
  }), /ENOENT/);
  const persisted = JSON.stringify({
    runs: fixture.raw.prepare('SELECT * FROM runs').all(),
    events: fixture.raw.prepare('SELECT * FROM run_events').all(),
    audit: fixture.raw.prepare('SELECT * FROM agent_audit').all(),
  });
  assert.equal(persisted.includes(credentials.token), false);
});

test('Bridge whitelist writes comments/status and creates independent audited Squad delegation Runs', async (t) => {
  const fixture = setup(t);
  const { squad, issue, run } = await leaderRun(fixture);
  const credentials = await fixture.server.start(run.id);
  const comment = await request(fixture, credentials, run.id, 'issue.comment', { issueId: issue.id, content: 'Leader progress' });
  const commentId = (comment as { comment: { id: string } }).comment.id;
  assert.equal(fixture.comments.list(fixture.workspace.id, issue.id)[0]?.sourceRunId, run.id);
  await request(fixture, credentials, run.id, 'issue.status', { issueId: issue.id, status: 'in_review' });
  assert.equal(fixture.issues.get(fixture.workspace.id, issue.id)?.status, 'in_review');
  const activity = fixture.comments.activity(fixture.workspace.id, issue.id);
  assert.ok(activity.some((entry) => entry.kind === 'issue.updated' && entry.actorType === 'agent'));

  const first = await request(fixture, credentials, run.id, 'squad.delegate', { issueId: issue.id, agentId: fixture.memberId, prompt: 'Review API' });
  const second = await request(fixture, credentials, run.id, 'squad.delegate', { issueId: issue.id, agentId: fixture.memberId, prompt: 'Review UI' });
  const firstId = (first as { runId: string }).runId;
  const secondId = (second as { runId: string }).runId;
  assert.notEqual(firstId, secondId);
  const delegated = [fixture.runs.get(fixture.workspace.id, firstId)!, fixture.runs.get(fixture.workspace.id, secondId)!];
  assert.ok(delegated.every((item) => item.issueId === issue.id && item.squadId === squad.id && item.agentId === fixture.memberId));
  assert.equal(delegated[0]?.triggerId, run.id);
  const repeatedRequestId = crypto.randomUUID();
  const repeated = await request(fixture, credentials, run.id, 'squad.delegate', { issueId: issue.id, agentId: fixture.memberId, prompt: 'Idempotent delegate' }, repeatedRequestId);
  const repeatedAgain = await request(fixture, credentials, run.id, 'squad.delegate', { issueId: issue.id, agentId: fixture.memberId, prompt: 'Idempotent delegate' }, repeatedRequestId);
  assert.equal((repeated as { runId: string }).runId, (repeatedAgain as { runId: string }).runId);
  assert.ok(commentId);
  assert.ok((fixture.raw.prepare(`SELECT count(*) AS count FROM agent_audit WHERE run_id=? AND action='bridge.squad.delegate'`).get(run.id) as { count: number }).count >= 3);

  const nonLeaderDispatch = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.memberId,
    squadId: squad.id, allowConcurrent: true, triggerType: 'comment', prompt: 'Member run',
  });
  const nonLeaderId = nonLeaderDispatch.runId!;
  await fixture.runs.transition(fixture.workspace.id, nonLeaderId, 'dispatched', { lease: 'member-lease' });
  await fixture.runs.transition(fixture.workspace.id, nonLeaderId, 'running');
  const nonLeaderCredentials = await fixture.server.start(nonLeaderId);
  await assert.rejects(request(fixture, nonLeaderCredentials, nonLeaderId, 'squad.delegate', {
    issueId: issue.id, agentId: fixture.agentId, prompt: 'Not allowed',
  }), /Only the Squad leader/);

  const nonSquadDispatch = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId,
    allowConcurrent: true, triggerType: 'comment', prompt: 'Non-Squad run',
  });
  const nonSquadId = nonSquadDispatch.runId!;
  await fixture.runs.transition(fixture.workspace.id, nonSquadId, 'dispatched', { lease: 'non-squad-lease' });
  await fixture.runs.transition(fixture.workspace.id, nonSquadId, 'running');
  const nonSquadCredentials = await fixture.server.start(nonSquadId);
  await assert.rejects(request(fixture, nonSquadCredentials, nonSquadId, 'squad.delegate', {
    issueId: issue.id, agentId: fixture.memberId, prompt: 'Not a Squad Run',
  }), /Only a Squad leader Run/);

  const outsiderId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(outsiderId, fixture.workspace.id, fixture.owner.id, 'Outsider', fixture.runtimeId, 'worktree', 'default', now, now);
  await assert.rejects(request(fixture, credentials, run.id, 'squad.delegate', {
    issueId: issue.id, agentId: outsiderId, prompt: 'Not a member',
  }), /does not belong/);
  fixture.raw.prepare('UPDATE agents SET archived_at=? WHERE id=?').run(now, fixture.memberId);
  await assert.rejects(request(fixture, credentials, run.id, 'squad.delegate', {
    issueId: issue.id, agentId: fixture.memberId, prompt: 'Archived member',
  }), /archived/);
  assert.equal(bridgeRequestSchema.safeParse({
    version: 1, requestId: crypto.randomUUID(), runId: run.id, workspaceId: fixture.workspace.id,
    token: 'x'.repeat(43), action: 'shell.execute', payload: {},
  }).success, false);
});
