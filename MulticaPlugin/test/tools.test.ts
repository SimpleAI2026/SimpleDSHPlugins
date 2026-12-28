import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { createSecretStore } from '../src/host/secrets.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { AgentService } from '../src/host/modules/team/agent-service.ts';
import { SquadService } from '../src/host/modules/team/squad-service.ts';
import type { RuntimeService } from '../src/host/agent/providers/registry.ts';
import { createOpenTool } from '../src/host/tools/open.ts';
import { createIssueTool, createWorkspaceTool } from '../src/host/tools/workspace-issue.ts';
import { createInboxTool, createTeamTool } from '../src/host/tools/inbox-team.ts';
import { createRunTool } from '../src/host/tools/run.ts';
import { UiIntentService } from '../src/host/tools/ui-intents.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function exec(callId = crypto.randomUUID(), signal = new AbortController().signal): ToolRunContext {
  return { callId, signal, deferContext: () => undefined, concludeTurn: () => undefined } as unknown as ToolRunContext;
}

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  let runs: RunService;
  const issues = new IssueService(fixture.db, fixture.workspaces, {
    notifications: fixture.inbox,
    dispatch: (input) => runs.dispatch(input),
    cancelRuns: async (workspaceId, issueId) => { await runs.cancelIssue(workspaceId, issueId); },
  });
  const comments = new CommentService(fixture.db, fixture.workspaces, issues, fixture.inbox);
  runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues,
    inbox: fixture.inbox,
    comments,
    defaultWorkdir: () => process.cwd(),
    allowInPlace: true,
    isolatedAutonomy: true,
  });
  const secrets = createSecretStore({ get: () => undefined } as unknown as Context);
  const agents = new AgentService(fixture.db, {
    secrets,
    cancelRuns: async (workspaceId, agentId) => {
      const active = runs.list(workspaceId, { agentId }).filter((run) => ['queued', 'dispatched', 'running'].includes(run.status));
      for (const run of active) await runs.cancel(workspaceId, run.id);
      return active.length;
    },
  });
  const squads = new SquadService(fixture.db);
  let probes = 0;
  const runtimes = {
    list: () => [{ id: fixture.runtimeId, provider: 'claude', status: 'online' }],
    scan: async () => {
      probes += 1;
      return [{ provider: 'claude', status: 'online', executablePath: '/fake/claude', version: 'fake 1.0', capabilities: {}, models: [], error: null }];
    },
  } as unknown as RuntimeService;
  return {
    ...fixture,
    issues,
    comments,
    runs,
    agents,
    squads,
    runtimes,
    secrets,
    probes: () => probes,
    workspaceTool: createWorkspaceTool(fixture.workspaces) as any,
    issueTool: createIssueTool(issues, comments, fixture.workspaces) as any,
    inboxTool: createInboxTool(fixture.inbox, fixture.workspaces) as any,
    teamTool: createTeamTool(agents, runtimes, squads, fixture.workspaces) as any,
    runTool: createRunTool(runs, fixture.workspaces) as any,
  };
}

test('six tool contracts keep their names and Workspace input schema', async (t) => {
  const fixture = setup(t);
  const openTool = createOpenTool(new UiIntentService(), fixture.runs, fixture.workspaces) as any;
  const tools = [openTool, fixture.workspaceTool, fixture.issueTool, fixture.inboxTool, fixture.teamTool, fixture.runTool];
  assert.deepEqual(tools.map((tool) => tool.name), ['multica_open', 'multica_workspace', 'multica_issue', 'multica_inbox', 'multica_team', 'multica_run']);
  assert.deepEqual(fixture.workspaceTool.parameters.required, ['action']);
  assert.deepEqual(fixture.workspaceTool.parameters.properties.action.enum, ['list', 'create', 'update', 'switch']);
  assert.deepEqual(Object.keys(fixture.workspaceTool.parameters.properties).sort(), ['action', 'clientId', 'description', 'issuePrefix', 'name', 'slug', 'workspaceId']);
});

test('multica_open reports headless honestly and delivers each ready UI intent once', async (t) => {
  let now = 1000;
  const ui = new UiIntentService(() => now);
  const fixture = setup(t);
  const tool = createOpenTool(ui, fixture.runs, fixture.workspaces) as any;
  const headless = await tool.execute({ area: 'team', teamSection: 'agents' }, exec());
  assert.equal(headless.ok, false);
  assert.equal(headless.clientReady, false);
  ui.heartbeat('client-a', { mainSlotReady: true, layoutAvailable: true });
  const accepted = await tool.execute({ area: 'team', teamSection: 'agents' }, exec());
  assert.equal(accepted.ok, true);
  assert.equal(accepted.clientReady, true);
  assert.ok(accepted.intentId);
  assert.equal(ui.matches(accepted.seq, accepted.intentId), true);
  const delivered = ui.heartbeat('client-a', { mainSlotReady: true, layoutAvailable: true });
  assert.equal(delivered.intent!.intentId, accepted.intentId);
  const acknowledged = ui.heartbeat('client-a', { mainSlotReady: true, layoutAvailable: true, ackSeq: accepted.seq, ackIntentId: accepted.intentId });
  assert.equal(acknowledged.intent, null);
  assert.equal(ui.heartbeat('client-b', { mainSlotReady: true, layoutAvailable: true }).intent, null);
  now += 16000;
  const expired = await tool.execute({ area: 'issues' }, exec());
  assert.equal(expired.clientReady, false);
});

test('multica_workspace and multica_issue cover dispatch, comments, relations, conflicts, deletion and cancellation', async (t) => {
  const fixture = setup(t);
  const workspaceResult = await fixture.workspaceTool.execute({ action: 'list' }, exec());
  assert.equal(workspaceResult.currentWorkspaceId, fixture.workspace.id);
  const created = await fixture.issueTool.execute({
    action: 'create', title: 'Tool dispatch', description: 'Run later', assigneeType: 'agent', assigneeId: fixture.agentId,
  }, exec());
  assert.equal(created.ok, true);
  assert.equal(created.runOutcome.status, 'queued');
  assert.equal(created.issue.status, 'todo');
  const runId = created.runOutcome.runId;
  assert.equal(fixture.runs.get(fixture.workspace.id, runId)!.status, 'queued');
  const second = await fixture.issueTool.execute({ action: 'create', title: 'Blocker' }, exec());
  await fixture.issueTool.execute({ action: 'relation.add', id: created.issue.id, blockerId: second.issue.id }, exec());
  assert.equal(fixture.issues.get(fixture.workspace.id, created.issue.id)!.blockedCount, 1);
  await fixture.issueTool.execute({ action: 'relation.remove', id: created.issue.id, blockerId: second.issue.id }, exec());
  assert.equal(fixture.issues.get(fixture.workspace.id, created.issue.id)!.blockedCount, 0);
  const commented = await fixture.issueTool.execute({ action: 'comment', id: created.issue.id, content: 'Tool **comment**' }, exec());
  assert.equal(commented.comment.content, 'Tool **comment**');
  const updated = await fixture.issueTool.execute({ action: 'update', id: created.issue.id, expectedRevision: created.issue.revision, priority: 'high' }, exec());
  assert.equal(updated.issue.priority, 'high');
  await assert.rejects(fixture.issueTool.execute({ action: 'update', id: created.issue.id, expectedRevision: created.issue.revision, priority: 'low' }, exec()), /Revision conflict/);

  const controller = new AbortController();
  controller.abort(new Error('cancelled by caller'));
  await assert.rejects(fixture.issueTool.execute({ action: 'create', title: 'Must not persist' }, exec(crypto.randomUUID(), controller.signal)), /cancelled by caller/);
  assert.equal(fixture.issues.list(fixture.workspace.id, { query: 'Must not persist' }).total, 0);
  const blocked = await fixture.issueTool.execute({ action: 'delete', id: second.issue.id }, exec());
  assert.equal(blocked.confirmationRequired, true);
  assert.ok(fixture.issues.get(fixture.workspace.id, second.issue.id));
  const deleted = await fixture.issueTool.execute({ action: 'delete', id: second.issue.id, confirm: true }, exec());
  assert.equal(deleted.ok, true);
  assert.equal(fixture.issues.get(fixture.workspace.id, second.issue.id), null);
});

test('multica_inbox and multica_team return structured counts and sanitized configuration', async (t) => {
  const fixture = setup(t);
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Inbox tool', requestId: crypto.randomUUID() })).issue;
  await fixture.comments.add(fixture.workspace.id, {
    issueId: issue.id, content: 'Agent update', authorType: 'agent', authorId: fixture.agentId, requestId: crypto.randomUUID(),
  });
  const count = await fixture.inboxTool.execute({ action: 'count' }, exec());
  assert.equal(count.unread, 1);
  const listed = await fixture.inboxTool.execute({ action: 'list', view: 'inbox' }, exec());
  assert.equal(listed.items[0].issueId, issue.id);
  const read = await fixture.inboxTool.execute({ action: 'read', issueId: issue.id }, exec());
  assert.ok(read.changed >= 1);
  assert.equal((await fixture.inboxTool.execute({ action: 'count' }, exec())).unread, 0);
  const bulk = await fixture.inboxTool.execute({ action: 'bulk', bulkAction: 'archive_all' }, exec());
  assert.equal(bulk.confirmationRequired, true);

  await fixture.agents.setEnvironment(fixture.workspace.id, fixture.agentId, { values: { TOKEN: 'never-return-this' }, persist: false });
  const agent = await fixture.teamTool.execute({ action: 'agent.get', id: fixture.agentId }, exec());
  assert.equal(JSON.stringify(agent).includes('never-return-this'), false);
  const dangerous = await fixture.teamTool.execute({
    action: 'agent.create', name: 'Autonomous', runtimeId: fixture.runtimeId, permissionMode: 'isolated-autonomous',
  }, exec());
  assert.equal(dangerous.confirmationRequired, true);
  const allowed = await fixture.teamTool.execute({
    action: 'agent.create', name: 'Autonomous', runtimeId: fixture.runtimeId, permissionMode: 'isolated-autonomous', confirm: true,
  }, exec());
  assert.equal(allowed.ok, true);
  const probe = await fixture.teamTool.execute({ action: 'runtime.probe' }, exec());
  assert.equal(probe.runtimes[0].provider, 'claude');
  assert.equal(fixture.probes(), 1);
  const squad = await fixture.teamTool.execute({ action: 'squad.create', name: 'Tools', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, allowed.agent.id] }, exec());
  assert.equal(squad.squad.leaderAgentId, fixture.agentId);
});

test('multica_run returns after queued acceptance and keeps Run independent from the originating call', async (t) => {
  const fixture = setup(t);
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Run tool', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
  const controller = new AbortController();
  const dispatched = await fixture.runTool.execute({
    action: 'dispatch', issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, prompt: 'Start now',
  }, exec(crypto.randomUUID(), controller.signal));
  assert.equal(dispatched.ok, true);
  assert.equal(dispatched.status, 'queued');
  controller.abort();
  assert.equal(fixture.runs.get(fixture.workspace.id, dispatched.runId)!.status, 'queued');
  const listed = await fixture.runTool.execute({ action: 'list', issueId: issue.id }, exec());
  assert.equal(listed.runs.length, 1);
  const got = await fixture.runTool.execute({ action: 'get', id: dispatched.runId }, exec());
  assert.equal(got.run.prompt, 'Start now');
  assert.deepEqual((await fixture.runTool.execute({ action: 'events', id: dispatched.runId }, exec())).events, []);
  const steering = await fixture.runTool.execute({ action: 'steer', id: dispatched.runId, guidance: 'Use another approach' }, exec());
  assert.equal(steering.accepted, false);
  assert.ok(steering.queuedRunId);
  const cancelled = await fixture.runTool.execute({ action: 'cancel', id: dispatched.runId }, exec());
  assert.equal(cancelled.run.status, 'cancelled');
  const retry = await fixture.runTool.execute({ action: 'retry', id: dispatched.runId, fresh: true }, exec());
  assert.equal(retry.run.status, 'queued');
  assert.equal(retry.run.retryOf, dispatched.runId);
});

test('multica_team accepts the auto workdir strategy without confirm and still confirms fixed in place', async (t) => {
  const fixture = setup(t);
  assert.deepEqual(fixture.teamTool.parameters.properties.workdirMode.enum, ['auto', 'worktree', 'in_place']);
  const blocked = await fixture.teamTool.execute({ action: 'agent.create', name: 'Pinned', workdirMode: 'in_place' }, exec());
  assert.equal(blocked.ok, false);
  const created = await fixture.teamTool.execute({ action: 'agent.create', name: 'Automatic', workdirMode: 'auto' }, exec());
  assert.equal(created.agent.workdirMode, 'auto');
});
