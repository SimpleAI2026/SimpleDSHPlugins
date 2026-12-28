import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createChatActions } from '../src/host/modules/run/chat-actions.ts';
import { createApiHandler } from '../src/host/routes/api.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import type { ProviderExecutionInput } from '../src/host/agent/providers/types.ts';
import { FakeProviderAdapter } from './fixtures/fake-provider.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

function setup(t: TestContext, workdir = '/tmp/multica-chat-test', defaultWorkdir: string | null = workdir) {
  const fixture = createInboxFixture(t);
  fixture.raw.prepare('UPDATE agents SET permission_mode=? WHERE id=?').run('default', fixture.agentId);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => defaultWorkdir,
    allowInPlace: true,
    isolatedAutonomy: false,
  });
  return { ...fixture, runs, workdir };
}

function insertChatRun(fixture: ReturnType<typeof setup>, options: { conversationId: string; workspaceId?: string; memberId?: string; agentId?: string; runtimeId?: string; prompt?: string; workdirPath?: string; workdirMode?: 'worktree' | 'in_place'; permissionMode?: string; authorizedAt?: string | null }): RunView {
  const agentId = options.agentId ?? fixture.agentId;
  const runtimeId = options.runtimeId ?? fixture.runtimeId;
  const workdirMode = options.workdirMode ?? 'worktree';
  return (fixture.runs as any).insertRun({
    workspaceId: options.workspaceId ?? fixture.workspace.id,
    issueId: null,
    agentId,
    runtimeId,
    squadId: null,
    triggerType: 'chat',
    triggerId: options.conversationId,
    triggerMemberId: options.memberId ?? fixture.owner.id,
    prompt: options.prompt ?? 'Hello from direct chat',
    attempt: 1,
    retryOf: null,
    providerSessionId: null,
    continuity: 'new',
    workdirMode,
    workdirPath: options.workdirPath ?? fixture.workdir,
    permissionMode: options.permissionMode ?? 'default',
    model: null,
    reasoningEffort: null,
    modelSnapshotSource: 'agent',
    authorizedAt: options.authorizedAt ?? null,
    authorization: { autonomy: false, inPlace: workdirMode === 'in_place' && Boolean(options.authorizedAt) },
  });
}

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function createGitRepo(t: TestContext): string {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-chat-git-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ['init']);
  git(root, ['config', 'user.email', 'multica-test@example.invalid']);
  git(root, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(root, 'tracked.txt'), 'base\n');
  git(root, ['add', 'tracked.txt']);
  git(root, ['commit', '-m', 'Initial fixture']);
  return root;
}

function chatHttp(fixture: ReturnType<typeof setup>) {
  const handler = createApiHandler({
    actions: createChatActions(fixture.runs),
    workspaceExists: (id) => Boolean(fixture.raw.prepare('SELECT 1 FROM workspaces WHERE id=?').get(id)),
  });
  return async (action: string, payload: unknown, options: { requestId?: string; workspaceId?: string } = {}) => {
    const requestId = options.requestId ?? crypto.randomUUID();
    const workspaceId = options.workspaceId ?? fixture.workspace.id;
    const response = await handler(new Request('http://localhost/api/multica', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId, requestId, payload }),
    }));
    return { status: response.status, body: await response.json() as any };
  };
}

function chatRunCount(fixture: ReturnType<typeof setup>, conversationId?: string): number {
  return Number((fixture.raw.prepare(`SELECT count(*) AS count FROM runs WHERE workspace_id=? AND trigger_type='chat'${conversationId ? ' AND trigger_id=?' : ''}`)
    .get(...(conversationId ? [fixture.workspace.id, conversationId] : [fixture.workspace.id])) as { count: number }).count);
}

function idempotencyCount(fixture: ReturnType<typeof setup>, requestId: string): number {
  return Number((fixture.raw.prepare(`SELECT count(*) AS count FROM idempotency_keys WHERE workspace_id=? AND request_id=? AND action='chat.send'`)
    .get(fixture.workspace.id, requestId) as { count: number }).count);
}

test('chat.send HTTP strict validation, workspace/agent/runtime/workdir prechecks and audit matrix', async (t) => {
  const fixture = setup(t);
  const call = chatHttp(fixture);
  const before = chatRunCount(fixture);
  const base = { agentId: fixture.agentId, conversationId: crypto.randomUUID(), text: 'Hello' };
  for (const payload of [
    { ...base, text: '   ' },
    { ...base, text: 'x'.repeat(65537) },
    { ...base, agentId: 'not-a-uuid' },
    { ...base, extra: true },
  ]) {
    const response = await call('chat.send', payload);
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'invalid_payload');
  }
  assert.equal(chatRunCount(fixture), before);

  const valid = await call('chat.send', base, { requestId: 'valid-chat-1' });
  assert.equal(valid.status, 200);
  assert.equal(valid.body.result.status, 'queued');
  assert.equal(valid.body.result.conversationId, base.conversationId);
  assert.equal(valid.body.result.run.issueId, null);
  assert.equal(valid.body.result.run.triggerType, 'chat');
  assert.equal(valid.body.result.run.triggerId, base.conversationId);
  assert.equal(valid.body.result.run.prompt, 'Hello');
  assert.equal(valid.body.result.run.squadId, null);
  assert.equal(valid.body.result.run.retryOf, null);
  assert.equal(valid.body.result.run.providerSessionId, null);
  assert.equal(valid.body.result.run.continuity, 'new');

  const nonexistent = crypto.randomUUID();
  const missing = await call('chat.send', { ...base, agentId: nonexistent });
  assert.deepEqual(missing.body.result, { status: 'blocked', reason: 'agent_unavailable' });
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM agent_audit WHERE agent_id=?').get(nonexistent) as { count: number }).count), 0);

  const otherWorkspaceId = crypto.randomUUID();
  const otherOwnerId = crypto.randomUUID();
  const otherAgentId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare('INSERT INTO workspaces (id,name,slug,issue_prefix,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(otherWorkspaceId, 'Other', `other-${otherWorkspaceId.slice(0, 8)}`, 'MUL', now, now);
  fixture.raw.prepare(`INSERT INTO members (id,workspace_id,user_id,role,name,created_at) VALUES (?,?,?,?,?,?)`).run(otherOwnerId, otherWorkspaceId, 'local-owner', 'owner', 'Owner', now);
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(otherAgentId, otherWorkspaceId, otherOwnerId, 'Other agent', fixture.runtimeId, 'worktree', 'default', now, now);
  const cross = await call('chat.send', { ...base, agentId: otherAgentId });
  assert.deepEqual(cross.body.result, { status: 'blocked', reason: 'agent_unavailable' });
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM agent_audit WHERE agent_id=?').get(otherAgentId) as { count: number }).count), 0);

  fixture.raw.prepare('UPDATE agents SET archived_at=? WHERE id=?').run(now, fixture.agentId);
  const auditBeforeArchived = Number((fixture.raw.prepare('SELECT count(*) AS count FROM agent_audit WHERE agent_id=?').get(fixture.agentId) as { count: number }).count);
  const archived = await call('chat.send', { ...base, conversationId: crypto.randomUUID() });
  assert.deepEqual(archived.body.result, { status: 'blocked', reason: 'agent_unavailable' });
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM agent_audit WHERE agent_id=?').get(fixture.agentId) as { count: number }).count), auditBeforeArchived);
  fixture.raw.prepare('UPDATE agents SET archived_at=NULL WHERE id=?').run(fixture.agentId);

  fixture.raw.prepare('UPDATE agents SET runtime_id=NULL WHERE id=?').run(fixture.agentId);
  const noRuntime = await call('chat.send', { ...base, conversationId: crypto.randomUUID() });
  assert.deepEqual(noRuntime.body.result, { status: 'blocked', reason: 'runtime_unavailable' });
  fixture.raw.prepare('UPDATE agents SET runtime_id=? WHERE id=?').run(fixture.runtimeId, fixture.agentId);

  const noWorkdirFixture = setup(t, '/tmp/unused', null);
  const noWorkdir = chatHttp(noWorkdirFixture);
  const noDirResult = await noWorkdir('chat.send', { ...base, agentId: noWorkdirFixture.agentId });
  assert.deepEqual(noDirResult.body.result, { status: 'blocked', reason: 'local_directory_required' });
  assert.equal(chatRunCount(noWorkdirFixture), 0);
});

test('chat.send permission confirmation reuses requestId, audits scope, skips confirmAndStart re-prompt and prevents loops', async (t) => {
  const fixture = setup(t);
  const call = chatHttp(fixture);
  fixture.raw.prepare('UPDATE agents SET workdir_mode=?,workdir_path=?,permission_mode=? WHERE id=?').run('in_place', fixture.workdir, 'default', fixture.agentId);
  const requestId = crypto.randomUUID();
  const payload = { agentId: fixture.agentId, conversationId: crypto.randomUUID(), text: 'First in place turn' };
  const first = await call('chat.send', payload, { requestId });
  assert.deepEqual(first.body.result, { status: 'blocked', reason: 'in_place_confirmation_required' });
  assert.equal(chatRunCount(fixture), 0);
  assert.equal(idempotencyCount(fixture, requestId), 0);
  assert.ok(fixture.raw.prepare(`SELECT 1 FROM agent_audit WHERE workspace_id=? AND action='run.authorization_blocked'`).get(fixture.workspace.id));

  const confirmed = await call('chat.send', { ...payload, inPlaceAuthorized: true }, { requestId });
  assert.equal(confirmed.body.result.status, 'queued');
  assert.equal(chatRunCount(fixture), 1);
  assert.equal(idempotencyCount(fixture, requestId), 1);
  const approved = fixture.raw.prepare(`SELECT details_json FROM agent_audit WHERE workspace_id=? AND run_id=? AND action='run.authorized'`).get(fixture.workspace.id, confirmed.body.result.runId) as { details_json: string };
  assert.equal(JSON.parse(approved.details_json).inPlace, true);

  let confirmations = 0;
  const permissions = new RunPermissionService(fixture.db, fixture.runs, {
    allowInPlace: true,
    isolatedAutonomy: false,
    confirm: async () => { confirmations += 1; return false; },
  });
  const started = await permissions.confirmAndStart(fixture.runs.get(fixture.workspace.id, confirmed.body.result.runId)!, async (approvedRun) => approvedRun);
  assert.equal(started.started, true);
  assert.equal(confirmations, 0);

  fixture.raw.prepare('UPDATE agents SET workdir_mode=?,permission_mode=? WHERE id=?').run('worktree', 'isolated-autonomous', fixture.agentId);
  const autonomyRequest = crypto.randomUUID();
  const autonomyPayload = { agentId: fixture.agentId, conversationId: crypto.randomUUID(), text: 'Autonomy turn' };
  const autonomyBlocked = await call('chat.send', autonomyPayload, { requestId: autonomyRequest });
  assert.equal(autonomyBlocked.body.result.reason, 'permission_confirmation_required');
  const autonomyQueued = await call('chat.send', { ...autonomyPayload, authorized: true }, { requestId: autonomyRequest });
  assert.equal(autonomyQueued.body.result.status, 'queued');
  const autonomyAudit = fixture.raw.prepare(`SELECT details_json FROM agent_audit WHERE run_id=? AND action='run.authorized'`).get(autonomyQueued.body.result.runId) as { details_json: string };
  assert.equal(JSON.parse(autonomyAudit.details_json).autonomy, true);

  const noAllowRuns = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => fixture.workdir, allowInPlace: false, isolatedAutonomy: false,
  });
  fixture.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', fixture.agentId);
  const runsBeforeDisabled = chatRunCount(fixture);
  const disabledRequestId = crypto.randomUUID();
  const disallowed = noAllowRuns.sendChat(fixture.workspace.id, { ...autonomyPayload, conversationId: crypto.randomUUID(), inPlaceAuthorized: true }, { requestId: disabledRequestId });
  assert.deepEqual(disallowed, { status: 'blocked', reason: 'in_place_disabled' });
  const disallowedNoFlag = noAllowRuns.sendChat(fixture.workspace.id, { ...autonomyPayload, conversationId: crypto.randomUUID() }, { requestId: crypto.randomUUID() });
  assert.deepEqual(disallowedNoFlag, { status: 'blocked', reason: 'in_place_disabled' });
  assert.equal(chatRunCount(fixture), runsBeforeDisabled, 'disabled in-place never queues Runs even with inPlaceAuthorized');
  assert.equal(idempotencyCount(fixture, disabledRequestId), 0, 'disabled in-place precheck does not occupy idempotency key');
  const disabledAudits = fixture.raw.prepare(`SELECT details_json FROM agent_audit WHERE workspace_id=? AND action='run.authorization_blocked'`).all(fixture.workspace.id) as Array<{ details_json: string }>;
  assert.ok(disabledAudits.some((row) => JSON.parse(row.details_json).reason === 'in_place_disabled'), 'in_place_disabled blocked audit recorded');
  await fixture.runs.finalize(fixture.workspace.id, confirmed.body.result.runId!, { status: 'cancelled', error: 'test cleanup', failureReason: 'user_cancelled', processCleanupConfirmed: true });
  await assert.rejects(
    noAllowRuns.retry(fixture.workspace.id, confirmed.body.result.runId!, { inPlaceAuthorized: true }),
    (cause: unknown) => (cause as { code?: string }).code === 'in_place_disabled',
  );
});

test('chat.send idempotency and conversation target binding prevent duplicate or cross-target Runs', async (t) => {
  const fixture = setup(t);
  const call = chatHttp(fixture);
  const payload = { agentId: fixture.agentId, conversationId: crypto.randomUUID(), text: 'Idempotent message' };
  const requestId = crypto.randomUUID();
  const [left, right] = await Promise.all([call('chat.send', payload, { requestId }), call('chat.send', payload, { requestId })]);
  assert.equal(left.body.result.status, 'queued');
  assert.equal(right.body.result.status, 'queued');
  assert.equal(left.body.result.runId, right.body.result.runId);
  assert.equal(chatRunCount(fixture, payload.conversationId), 1);
  assert.equal(idempotencyCount(fixture, requestId), 1);

  const otherAgentId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(otherAgentId, fixture.workspace.id, fixture.owner.id, 'Second chat agent', fixture.runtimeId, 'worktree', 'default', now, now);
  const crossAgent = await call('chat.send', { ...payload, agentId: otherAgentId, text: 'Other agent' }, { requestId: crypto.randomUUID() });
  assert.deepEqual(crossAgent.body.result, { status: 'blocked', reason: 'conversation_target_mismatch' });

  const otherRuntimeId = crypto.randomUUID();
  fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(otherRuntimeId, fixture.workspace.id, 'machine-2', 'Other runtime', 'claude', 'online', now, now);
  fixture.raw.prepare('UPDATE agents SET runtime_id=? WHERE id=?').run(otherRuntimeId, fixture.agentId);
  const crossRuntime = await call('chat.send', { ...payload, text: 'Other runtime' }, { requestId: crypto.randomUUID() });
  assert.deepEqual(crossRuntime.body.result, { status: 'blocked', reason: 'conversation_target_mismatch' });
  assert.equal(chatRunCount(fixture, payload.conversationId), 1);
});

test('chat.history and chat.threads enforce workspace scope, recent-N window, event bounds and aggregates', async (t) => {
  const fixture = setup(t);
  const call = chatHttp(fixture);
  const emptyId = crypto.randomUUID();
  const empty = await call('chat.history', { conversationId: emptyId });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.result, { conversationId: emptyId, runs: [], eventsByRun: {} });

  const otherWorkspaceId = crypto.randomUUID();
  const otherOwnerId = crypto.randomUUID();
  const otherAgentId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare('INSERT INTO workspaces (id,name,slug,issue_prefix,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(otherWorkspaceId, 'Other history workspace', `other-history-${otherWorkspaceId.slice(0, 8)}`, 'MUL', now, now);
  fixture.raw.prepare('INSERT INTO members (id,workspace_id,user_id,role,name,created_at) VALUES (?,?,?,?,?,?)').run(otherOwnerId, otherWorkspaceId, 'local-owner', 'owner', 'Owner', now);
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(otherAgentId, otherWorkspaceId, otherOwnerId, 'Other agent', fixture.runtimeId, 'worktree', 'default', now, now);
  const foreignConversation = crypto.randomUUID();
  insertChatRun(fixture, { conversationId: foreignConversation, workspaceId: otherWorkspaceId, memberId: otherOwnerId, agentId: otherAgentId, prompt: 'Foreign secret' });
  const foreignFromCurrent = await call('chat.history', { conversationId: foreignConversation });
  assert.equal(foreignFromCurrent.body.result.runs.length, 0);
  assert.deepEqual(foreignFromCurrent.body.result.eventsByRun, {});
  const foreignThreadsFromCurrent = await call('chat.threads', { agentId: otherAgentId });
  assert.deepEqual(foreignThreadsFromCurrent.body.result.threads, []);
  const currentAgentInOther = await call('chat.threads', { agentId: fixture.agentId }, { workspaceId: otherWorkspaceId });
  assert.deepEqual(currentAgentInOther.body.result.threads, []);

  const windowConversation = crypto.randomUUID();
  const insertedIds: string[] = [];
  for (let index = 1; index <= 25; index += 1) {
    const run = insertChatRun(fixture, { conversationId: windowConversation, prompt: `Turn ${index}` });
    insertedIds.push(run.id);
  }
  const lastRunId = insertedIds.at(-1)!;
  const insertEvent = fixture.raw.prepare(`INSERT INTO run_events (id,workspace_id,run_id,sequence,provider,provider_type,event_json,created_at)
    VALUES (?,?,?,?,?,?,?,?)`);
  for (let sequence = 1; sequence <= 501; sequence += 1) {
    insertEvent.run(crypto.randomUUID(), fixture.workspace.id, lastRunId, sequence, 'claude', 'message', JSON.stringify({ type: 'message', content: `part ${sequence}`, delta: true }), now);
  }
  const windowed = await call('chat.history', { conversationId: windowConversation, runLimit: 20 });
  assert.deepEqual(windowed.body.result.runs.map((run: RunView) => run.id), insertedIds.slice(-20));
  assert.equal(windowed.body.result.eventsByRun[lastRunId].events.length, 500);
  assert.equal(windowed.body.result.eventsByRun[lastRunId].omittedEvents, 1);
  assert.equal(windowed.body.result.eventsByRun[lastRunId].events[0].sequence, 1);
  assert.equal(windowed.body.result.eventsByRun[lastRunId].events.at(-1).sequence, 500);

  const aggregate = setup(t);
  const aggregateCall = chatHttp(aggregate);
  const c1 = crypto.randomUUID();
  const c2 = crypto.randomUUID();
  const r1 = insertChatRun(aggregate, { conversationId: c1, prompt: '  First   line of a very long title that exceeds forty characters and keeps going  ' });
  const r2 = insertChatRun(aggregate, { conversationId: c1, prompt: 'Second turn' });
  const r3 = insertChatRun(aggregate, { conversationId: c2, prompt: 'Newer conversation title' });
  aggregate.raw.prepare('UPDATE runs SET status=?,created_at=?,updated_at=? WHERE id=?').run('completed', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:05.000Z', r1.id);
  aggregate.raw.prepare('UPDATE runs SET status=?,created_at=?,updated_at=? WHERE id=?').run('failed', '2026-01-01T00:00:10.000Z', '2026-01-01T00:00:20.000Z', r2.id);
  aggregate.raw.prepare('UPDATE runs SET status=?,created_at=?,updated_at=? WHERE id=?').run('completed', '2026-01-01T00:01:00.000Z', '2026-01-01T00:01:05.000Z', r3.id);
  const nonChatIssue = (await aggregate.issues.create(aggregate.workspace.id, { title: 'Non chat issue', requestId: `issue-${crypto.randomUUID()}` })).issue;
  aggregate.runs.dispatch({ workspaceId: aggregate.workspace.id, issueId: nonChatIssue.id, assigneeType: 'agent', assigneeId: aggregate.agentId, triggerType: 'manual', triggerId: c1, prompt: 'non chat', authorized: true });

  const threads = await aggregateCall('chat.threads', { agentId: aggregate.agentId, limit: 20 });
  assert.equal(threads.body.result.threads.length, 2);
  assert.equal(threads.body.result.threads[0].conversationId, c2);
  const c1Thread = threads.body.result.threads.find((item: { conversationId: string }) => item.conversationId === c1);
  assert.equal(c1Thread.runCount, 2);
  assert.equal(c1Thread.lastStatus, 'failed');
  assert.equal(c1Thread.agentId, aggregate.agentId);
  assert.equal(c1Thread.runtimeId, aggregate.runtimeId);
  assert.equal(c1Thread.title.startsWith('First line of a very long title'), true);
  assert.equal(c1Thread.title.endsWith('…'), true);
  assert.equal(c1Thread.updatedAt, '2026-01-01T00:00:20.000Z');

  const runtimeFiltered = await aggregateCall('chat.threads', { runtimeId: crypto.randomUUID() });
  assert.deepEqual(runtimeFiltered.body.result.threads, []);
});

test('chat Run without Issue settles completed without Issue comments, activities or Inbox writes', async (t) => {
  const fixture = setup(t);
  const conversationId = crypto.randomUUID();
  const run = insertChatRun(fixture, { conversationId });
  await fixture.runs.transition(fixture.workspace.id, run.id, 'dispatched', { lease: crypto.randomUUID() });
  const commentsBefore = Number((fixture.raw.prepare('SELECT count(*) AS count FROM comments').get() as { count: number }).count);
  const activityBefore = Number((fixture.raw.prepare('SELECT count(*) AS count FROM issue_activities').get() as { count: number }).count);
  const inboxBefore = Number((fixture.raw.prepare('SELECT count(*) AS count FROM inbox_items').get() as { count: number }).count);
  const result = await fixture.runs.finalize(fixture.workspace.id, run.id, { status: 'completed', output: 'Direct answer', sessionId: 'session-1' });
  assert.equal(result.run.status, 'completed');
  assert.equal(result.run.output, 'Direct answer');
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM comments').get() as { count: number }).count), commentsBefore);
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM issue_activities').get() as { count: number }).count), activityBefore);
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM inbox_items').get() as { count: number }).count), inboxBefore);
});

async function startChatTurn(fixture: ReturnType<typeof setup>, conversationId: string) {
  const run = insertChatRun(fixture, { conversationId });
  await fixture.runs.transition(fixture.workspace.id, run.id, 'dispatched', { lease: crypto.randomUUID() });
  return fixture.runs.get(fixture.workspace.id, run.id)!;
}

function counts(fixture: ReturnType<typeof setup>) {
  return {
    comments: Number((fixture.raw.prepare('SELECT count(*) AS count FROM comments').get() as { count: number }).count),
    activities: Number((fixture.raw.prepare('SELECT count(*) AS count FROM issue_activities').get() as { count: number }).count),
    inbox: Number((fixture.raw.prepare('SELECT count(*) AS count FROM inbox_items').get() as { count: number }).count),
  };
}

test('chat finalize guards blank/failure/cancelled paths, disables automatic retry, and preserves Issue behavior', async (t) => {
  const fixture = setup(t);
  const initialCounts = counts(fixture);
  const conversationId = crypto.randomUUID();

  const completed = await fixture.runs.finalize(fixture.workspace.id, (await startChatTurn(fixture, conversationId)).id, { status: 'completed', output: 'answer' });
  assert.equal(completed.run.status, 'completed');
  assert.deepEqual(counts(fixture), initialCounts);

  const blank = await fixture.runs.finalize(fixture.workspace.id, (await startChatTurn(fixture, conversationId)).id, { status: 'completed', output: '  ' });
  assert.equal(blank.run.status, 'failed');
  assert.equal(blank.run.failureReason, 'empty_or_unparseable_output');
  assert.equal(blank.retryRun, null);

  const retryable = await fixture.runs.finalize(fixture.workspace.id, (await startChatTurn(fixture, conversationId)).id, {
    status: 'failed', error: 'temporary provider error', failureReason: 'provider_network', retryable: true, automaticRetry: true,
  });
  assert.equal(retryable.run.status, 'failed');
  assert.equal(retryable.retryRun, null);

  const cancelled = await fixture.runs.finalize(fixture.workspace.id, (await startChatTurn(fixture, conversationId)).id, { status: 'cancelled', error: 'Cancelled by user' });
  assert.equal(cancelled.run.status, 'cancelled');
  assert.deepEqual(counts(fixture), initialCounts);
  assert.equal(fixture.runs.list(fixture.workspace.id, { limit: 200 }).filter((item) => item.issueId === null && item.retryOf).length, 0);

  fixture.raw.prepare('UPDATE agents SET permission_mode=? WHERE id=?').run('default', fixture.agentId);
  const makeIssue = async (title: string) => (await fixture.issues.create(fixture.workspace.id, { title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}` })).issue;
  const completedIssue = await makeIssue('Issue completed regression');
  const completedOutcome = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: completedIssue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: completedIssue.title });
  assert.equal(completedOutcome.status, 'queued');
  const issueRun = fixture.runs.get(fixture.workspace.id, completedOutcome.runId!)!;
  await fixture.runs.transition(fixture.workspace.id, issueRun.id, 'dispatched', { lease: crypto.randomUUID() });
  await fixture.runs.transition(fixture.workspace.id, issueRun.id, 'running', { pid: 4321, processStartedAt: new Date().toISOString() });
  assert.equal(fixture.issues.get(fixture.workspace.id, completedIssue.id)?.status, 'in_progress');
  const issueCompleted = await fixture.runs.finalize(fixture.workspace.id, issueRun.id, { status: 'completed', output: 'Issue result' });
  assert.equal(issueCompleted.run.status, 'completed');
  assert.equal(fixture.issues.get(fixture.workspace.id, completedIssue.id)?.status, 'in_review');
  assert.equal(fixture.comments.list(fixture.workspace.id, completedIssue.id).at(-1)?.content, 'Issue result');

  const failedIssue = await makeIssue('Issue failed regression');
  const failedOutcome = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: failedIssue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: failedIssue.title });
  const failedRunId = failedOutcome.runId!;
  await fixture.runs.transition(fixture.workspace.id, failedRunId, 'dispatched', { lease: crypto.randomUUID() });
  await fixture.runs.transition(fixture.workspace.id, failedRunId, 'running', { pid: 4322, processStartedAt: new Date().toISOString() });
  const failedIssueResult = await fixture.runs.finalize(fixture.workspace.id, failedRunId, { status: 'failed', error: 'boom', failureReason: 'process_failure' });
  assert.equal(failedIssueResult.run.status, 'failed');
  assert.equal(fixture.issues.get(fixture.workspace.id, failedIssue.id)?.status, 'todo');
  assert.ok(fixture.inbox.list(fixture.workspace.id, fixture.owner.id, { view: 'inbox', limit: 50, cursor: 0 }).items.some((item) => item.issueId === failedIssue.id && item.type === 'task_failed'));

  const cancelledIssue = await makeIssue('Issue cancelled regression');
  const cancelledOutcome = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: cancelledIssue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: cancelledIssue.title });
  const cancelResult = await fixture.runs.cancel(fixture.workspace.id, cancelledOutcome.runId!);
  assert.equal(cancelResult.run.status, 'cancelled');
  assert.equal(fixture.issues.get(fixture.workspace.id, cancelledIssue.id)?.status, 'todo');
});

test('chat scheduler serializes queued runs sharing one conversationId', async (t) => {
  const fixture = setup(t);
  fixture.raw.prepare('UPDATE runtimes SET capabilities_json=? WHERE id=?').run(JSON.stringify({ resume: true }), fixture.runtimeId);
  const conversationId = crypto.randomUUID();
  const first = insertChatRun(fixture, { conversationId, prompt: 'First' });
  const second = insertChatRun(fixture, { conversationId, prompt: 'Second' });
  const claimed: string[] = [];
  const scheduler = new RunScheduler(fixture.runs, fixture.db, {
    globalMaxConcurrentRuns: 8,
    onClaim: async (run) => {
      claimed.push(run.id);
      await fixture.runs.transition(run.workspaceId, run.id, 'running', { lease: run.lease });
    },
  });
  t.after(async () => { await scheduler.stop(); });
  const count = await scheduler.tick();
  await scheduler.idle();
  assert.equal(count, 1);
  assert.deepEqual(claimed, [first.id]);
  assert.equal(fixture.runs.get(fixture.workspace.id, second.id)?.status, 'queued');
});

test('chat scheduler holds later turns while cancelled cleanup is unconfirmed and resumes after dead inspection', async (t) => {
  const fixture = setup(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => fixture.workdir, allowInPlace: true, isolatedAutonomy: false,
    interrupt: async () => ({ confirmed: false, error: 'Process group still alive' }),
  });
  const conversationId = crypto.randomUUID();
  const first = insertChatRun(fixture, { conversationId });
  const second = insertChatRun(fixture, { conversationId });
  await runs.transition(fixture.workspace.id, first.id, 'dispatched', { lease: crypto.randomUUID() });
  await runs.transition(fixture.workspace.id, first.id, 'running', { pid: 54321, processStartedAt: new Date().toISOString() });
  const cancelled = await runs.cancel(fixture.workspace.id, first.id);
  assert.equal(cancelled.run.status, 'failed');
  assert.equal(cancelled.run.processCleanupConfirmed, false);

  let inspectionState = 'alive';
  const scheduler = new RunScheduler(runs, fixture.db, {
    globalMaxConcurrentRuns: 4,
    processInspector: { inspect: async () => ({ state: inspectionState as 'alive' | 'dead', detail: 'fixture inspection' }) },
    onClaim: async () => undefined,
  });
  t.after(async () => { await scheduler.stop(); });
  assert.equal(await scheduler.tick(), 0);
  assert.equal(runs.get(fixture.workspace.id, second.id)?.status, 'queued');

  inspectionState = 'dead';
  assert.equal(await scheduler.tick(), 1);
  assert.equal(runs.get(fixture.workspace.id, second.id)?.status, 'dispatched');
  assert.equal(Number((fixture.raw.prepare('SELECT process_cleanup_confirmed FROM runs WHERE id=?').get(first.id) as { process_cleanup_confirmed: number }).process_cleanup_confirmed), 1);
});

test('chat scheduler resolves session at claim time, enforces strict FIFO, resume fallback and cross-session capacity', async (t) => {
  const fixture = setup(t);
  fixture.raw.prepare('UPDATE runtimes SET capabilities_json=? WHERE id=?').run(JSON.stringify({ resume: true }), fixture.runtimeId);
  const conversationId = crypto.randomUUID();
  const r1 = insertChatRun(fixture, { conversationId, prompt: 'R1' });
  const r2 = insertChatRun(fixture, { conversationId, prompt: 'R2' });
  const r3 = insertChatRun(fixture, { conversationId, prompt: 'R3' });
  const claimed: RunView[] = [];
  const scheduler = new RunScheduler(fixture.runs, fixture.db, {
    globalMaxConcurrentRuns: 8,
    onClaim: async (run) => { claimed.push(run); },
    processInspector: { inspect: async () => ({ state: 'dead', detail: 'none' }) },
  });
  t.after(async () => { await scheduler.stop(); });

  assert.equal(await scheduler.tick(), 1);
  assert.deepEqual(claimed.map((run) => run.id), [r1.id]);
  await fixture.runs.transition(fixture.workspace.id, r1.id, 'running', { lease: fixture.runs.get(fixture.workspace.id, r1.id)!.lease });
  await fixture.runs.finalize(fixture.workspace.id, r1.id, { status: 'completed', output: 'one', sessionId: 'S1' });

  assert.equal(await scheduler.tick(), 1);
  const claimedR2 = fixture.runs.get(fixture.workspace.id, r2.id)!;
  assert.equal(claimedR2.providerSessionId, 'S1');
  assert.equal(claimedR2.continuity, 'resumed');
  assert.equal(fixture.runs.get(fixture.workspace.id, r3.id)?.status, 'queued');
  await fixture.runs.finalize(fixture.workspace.id, r2.id, { status: 'completed', output: 'two', sessionId: 'S2' });

  assert.equal(await scheduler.tick(), 1);
  const claimedR3 = fixture.runs.get(fixture.workspace.id, r3.id)!;
  assert.equal(claimedR3.providerSessionId, 'S2');
  assert.equal(claimedR3.continuity, 'resumed');
  assert.deepEqual(claimed.map((run) => run.prompt), ['R1', 'R2', 'R3']);
  await fixture.runs.finalize(fixture.workspace.id, r3.id, { status: 'completed', output: 'three' });

  fixture.raw.prepare('UPDATE runtimes SET capabilities_json=? WHERE id=?').run(JSON.stringify({ resume: false }), fixture.runtimeId);
  const noResumeConversation = crypto.randomUUID();
  const oldRun = insertChatRun(fixture, { conversationId: noResumeConversation, prompt: 'Old' });
  fixture.raw.prepare(`UPDATE runs SET status='completed',output='old',provider_session_id=? WHERE id=?`).run('OLD-SESSION', oldRun.id);
  const freshNext = insertChatRun(fixture, { conversationId: noResumeConversation, prompt: 'Fresh next' });
  assert.equal(await scheduler.tick(), 1);
  const freshClaim = fixture.runs.get(fixture.workspace.id, freshNext.id)!;
  assert.equal(freshClaim.providerSessionId, null);
  assert.equal(freshClaim.continuity, 'new');
  await fixture.runs.finalize(fixture.workspace.id, freshNext.id, { status: 'completed', output: 'done' });

  const sessionA = insertChatRun(fixture, { conversationId: crypto.randomUUID(), prompt: 'Conversation A' });
  const sessionB = insertChatRun(fixture, { conversationId: crypto.randomUUID(), prompt: 'Conversation B' });
  assert.equal(await scheduler.tick(), 2);
  assert.equal(fixture.runs.get(fixture.workspace.id, sessionA.id)?.status, 'dispatched');
  assert.equal(fixture.runs.get(fixture.workspace.id, sessionB.id)?.status, 'dispatched');
});

test('second chat Run in one conversation reuses the first worktree and uncommitted files', async (t) => {
  const repository = createGitRepo(t);
  const fixture = setup(t, repository);
  const conversationId = crypto.randomUUID();
  const first = insertChatRun(fixture, { conversationId, workdirPath: repository });
  const second = insertChatRun(fixture, { conversationId, workdirPath: repository });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const preparedFirst = await workdirs.prepare(fixture.runs.get(fixture.workspace.id, first.id)!);
  writeFileSync(path.join(preparedFirst.actualPath, 'chat-note.txt'), 'keep me\n');
  const preparedSecond = await workdirs.prepare(fixture.runs.get(fixture.workspace.id, second.id)!);
  assert.equal(preparedSecond.actualPath, preparedFirst.actualPath);
  assert.equal(preparedSecond.originalPath, preparedFirst.originalPath);
  assert.equal(readFileSync(path.join(preparedSecond.actualPath, 'chat-note.txt'), 'utf8'), 'keep me\n');
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM run_workdirs').get() as { count: number }).count), 2);
  const workdirRows = fixture.raw.prepare('SELECT original_path,actual_path FROM run_workdirs ORDER BY created_at ASC').all() as Array<{ original_path: string; actual_path: string }>;
  assert.equal(workdirRows[0]!.original_path, workdirRows[1]!.original_path);
  assert.equal(workdirRows[0]!.actual_path, workdirRows[1]!.actual_path);
});

test('AgentSupervisor skips Bridge for chat Runs and keeps Bridge env out of child execution', async (t) => {
  const fixture = setup(t);
  const conversationId = crypto.randomUUID();
  const run = insertChatRun(fixture, { conversationId });
  await fixture.runs.transition(fixture.workspace.id, run.id, 'dispatched', { lease: crypto.randomUUID() });
  const workdirs = {
    prepare: async (value: RunView) => ({ runId: value.id, workspaceId: value.workspaceId, originalPath: fixture.workdir, actualPath: fixture.workdir, mode: 'worktree' as const, baseCommit: null, branch: null, summary: null }),
    existing: () => ({ mode: 'worktree' }),
    summarize: async () => ({ filesChanged: 0, additions: 0, deletions: 0, untrackedFiles: 0 }),
    release: () => undefined,
  };
  const permissions = new RunPermissionService(fixture.db, fixture.runs, {
    allowInPlace: true,
    isolatedAutonomy: false,
    confirm: async () => false,
  });
  let bridgeStarts = 0;
  let bridgeStops = 0;
  let capturedEnv: Record<string, string> = {};
  const adapter = new FakeProviderAdapter('claude');
  const supervisor = new AgentSupervisor(fixture.db, fixture.runs, workdirs as any, permissions, {
    stateDir: fixture.stateDir,
    eventMaxBytes: 4096,
    rawLogMaxBytes: 65536,
    resolveAdapter: () => ({ ...adapter, execute: async (input: ProviderExecutionInput) => {
      capturedEnv = { ...input.env };
      return {
        pid: 1234,
        processStartedAt: new Date().toISOString(),
        events: (async function* () { yield { type: 'message' as const, content: 'ok', delta: false }; })(),
        result: Promise.resolve({ status: 'completed' as const, output: 'ok', error: null, durationMs: 1, sessionId: 'S1', continuity: 'new' as const, failureReason: null, retryable: false, usage: {} }),
        steer: async () => ({ accepted: false }),
        interrupt: async () => ({ accepted: true }),
        stop: async () => ({ confirmed: true, diagnostics: [] }),
      };
    } }) as any,
    loadSecrets: async () => ({ SECRET_TOKEN: 'secret-value' }),
    bridge: {
      start: async () => { bridgeStarts += 1; return { token: 'bridge-token', socketPath: '/tmp/bridge.sock' }; },
      stop: async () => { bridgeStops += 1; },
    },
  });
  try {
    await supervisor.execute(fixture.runs.get(fixture.workspace.id, run.id)!);
  } catch {
    // The pre-fix finalize defect is covered separately; Bridge assertions below remain isolated.
  }
  assert.equal(bridgeStarts, 0);
  assert.equal('DSH_MULTICA_BRIDGE_SOCKET' in capturedEnv, false);
  assert.equal('DSH_MULTICA_BRIDGE_TOKEN' in capturedEnv, false);
  assert.equal(bridgeStops, 0);
  assert.equal(capturedEnv.SECRET_TOKEN, 'secret-value');

  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Issue bridge control', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}` })).issue;
  const issueDispatch = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: issue.title });
  assert.equal(issueDispatch.status, 'queued');
  await fixture.runs.transition(fixture.workspace.id, issueDispatch.runId!, 'dispatched', { lease: crypto.randomUUID() });
  await supervisor.execute(fixture.runs.get(fixture.workspace.id, issueDispatch.runId!)!);
  assert.equal(bridgeStarts, 1);
  assert.equal(capturedEnv.DSH_MULTICA_BRIDGE_SOCKET, '/tmp/bridge.sock');
  assert.equal(capturedEnv.DSH_MULTICA_BRIDGE_TOKEN, 'bridge-token');
  assert.equal(capturedEnv.DSH_MULTICA_ISSUE_ID, issue.id);
  assert.equal(bridgeStops, 1);
});

test('missing or escaped conversation worktree fails without provider or requeue; in_place keeps locks', async (t) => {
  const repository = createGitRepo(t);
  const fixture = setup(t, repository);
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const permissions = new RunPermissionService(fixture.db, fixture.runs, {
    allowInPlace: true, isolatedAutonomy: false, confirm: async () => true,
  });
  let providerCalls = 0;
  const supervisor = new AgentSupervisor(fixture.db, fixture.runs, workdirs, permissions, {
    stateDir: fixture.stateDir,
    eventMaxBytes: 4096,
    rawLogMaxBytes: 65536,
    resolveAdapter: async () => ({
      id: 'claude',
      execute: async () => {
        providerCalls += 1;
        throw new Error('provider must not be executed when workdir preparation fails');
      },
    }) as any,
    loadSecrets: async () => ({}),
  });

  const conversationId = crypto.randomUUID();
  const first = insertChatRun(fixture, { conversationId, workdirPath: repository });
  await workdirs.prepare(fixture.runs.get(fixture.workspace.id, first.id)!);

  const third = insertChatRun(fixture, { conversationId, workdirPath: repository });
  const firstWorkdirPath = (fixture.raw.prepare('SELECT actual_path FROM run_workdirs WHERE run_id=?').get(first.id) as { actual_path: string }).actual_path;
  rmSync(firstWorkdirPath, { recursive: true, force: true });
  await fixture.runs.transition(fixture.workspace.id, third.id, 'dispatched', { lease: crypto.randomUUID() });
  await supervisor.execute(fixture.runs.get(fixture.workspace.id, third.id)!);
  const missing = fixture.runs.get(fixture.workspace.id, third.id)!;
  assert.equal(missing.status, 'failed');
  assert.equal(missing.failureReason, 'conversation_workdir_missing');
  assert.equal(missing.retryOf, null);
  assert.equal(providerCalls, 0);

  const firstPath = firstWorkdirPath;
  const outside = mkdtempSync(path.join(TMP_ROOT, 'multica-chat-outside-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  symlinkSync(outside, firstPath, 'dir');
  const fourth = insertChatRun(fixture, { conversationId, workdirPath: repository });
  await fixture.runs.transition(fixture.workspace.id, fourth.id, 'dispatched', { lease: crypto.randomUUID() });
  await supervisor.execute(fixture.runs.get(fixture.workspace.id, fourth.id)!);
  const escaped = fixture.runs.get(fixture.workspace.id, fourth.id)!;
  assert.equal(escaped.status, 'failed');
  assert.equal(escaped.failureReason, 'unsafe_workdir');
  assert.equal(providerCalls, 0);

  const inPlaceConversation = crypto.randomUUID();
  const inPlaceFirst = insertChatRun(fixture, { conversationId: inPlaceConversation, workdirPath: repository, workdirMode: 'in_place' });
  const inPlaceSecond = insertChatRun(fixture, { conversationId: inPlaceConversation, workdirPath: repository, workdirMode: 'in_place' });
  const prepared = await workdirs.prepare(inPlaceFirst, { inPlace: true });
  assert.equal(prepared.mode, 'in_place');
  assert.equal(prepared.actualPath, prepared.originalPath);
  await assert.rejects(workdirs.prepare(inPlaceSecond, { inPlace: true }), (cause: unknown) => (cause as { code?: string }).code === 'workdir_locked');
  workdirs.release(inPlaceFirst.id);
});

function plainDirectory(t: TestContext): string {
  const root = mkdtempSync(path.join(tmpdir(), 'multica-chat-plain-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function commitAll(root: string): void {
  git(root, ['init']);
  writeFileSync(path.join(root, 'tracked.txt'), 'base\n');
  git(root, ['add', '.']);
  git(root, ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-m', 'init']);
}

function useAutoAgent(fixture: ReturnType<typeof setup>, directory: string): void {
  fixture.raw.prepare(`UPDATE agents SET workdir_auto=1,workdir_mode='worktree',workdir_path=? WHERE id=?`).run(directory, fixture.agentId);
}

test('auto Agents pick the mode per Run: in place needs confirmation, Git runs in a worktree', async (t) => {
  const fixture = setup(t);
  const plain = plainDirectory(t);
  useAutoAgent(fixture, plain);
  const send = (extra: object = {}, conversationId: string = crypto.randomUUID(), runs = fixture.runs) =>
    runs.sendChat(fixture.workspace.id, { agentId: fixture.agentId, conversationId, text: 'Turn', ...extra }, { requestId: crypto.randomUUID() });
  const dispatch = async () => {
    const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Unattended', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
    return fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'assigned', prompt: 'Go' });
  };

  assert.deepEqual(send(), { status: 'blocked', reason: 'in_place_confirmation_required' });
  assert.deepEqual(await dispatch(), { status: 'blocked', reason: 'in_place_confirmation_required' });
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM runs').get() as { count: number }).count), 0);
  const inPlace = send({ inPlaceAuthorized: true });
  assert.equal(inPlace.status === 'queued' && inPlace.run.workdirMode, 'in_place');

  const disabled = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => plain, allowInPlace: false, isolatedAutonomy: false,
  });
  assert.deepEqual(send({ inPlaceAuthorized: true }, crypto.randomUUID(), disabled), { status: 'blocked', reason: 'in_place_disabled' });

  const repo = createGitRepo(t);
  useAutoAgent(fixture, repo);
  const isolated = send();
  assert.equal(isolated.status === 'queued' && isolated.run.workdirMode, 'worktree');
  assert.equal((await dispatch()).status, 'queued');
  assert.equal(send({}, crypto.randomUUID(), disabled).status, 'queued', 'worktree Runs do not need allowInPlace');

  fixture.raw.prepare(`UPDATE agents SET workdir_auto=0,workdir_mode='in_place' WHERE id=?`).run(fixture.agentId);
  assert.deepEqual(send(), { status: 'blocked', reason: 'in_place_confirmation_required' }, 'a fixed in-place Agent stays in place inside Git');
});

test('auto Agents block without queueing when the directory cannot be judged', async (t) => {
  const fixture = setup(t);
  const broken = plainDirectory(t);
  writeFileSync(path.join(broken, '.git'), 'gitdir: /nonexistent/multica\n');
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Broken', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
  for (const [directory, reason] of [[broken, 'workdir_detection_failed'], [path.join(broken, 'missing'), 'local_directory_required']] as const) {
    useAutoAgent(fixture, directory);
    const requestId = crypto.randomUUID();
    const chat = fixture.runs.sendChat(fixture.workspace.id, { agentId: fixture.agentId, conversationId: crypto.randomUUID(), text: 'Turn', inPlaceAuthorized: true }, { requestId });
    assert.deepEqual(chat, { status: 'blocked', reason });
    assert.equal(idempotencyCount(fixture, requestId), 0);
    const dispatched = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'Go', inPlaceAuthorized: true });
    assert.deepEqual(dispatched, { status: 'blocked', reason });
  }
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM runs').get() as { count: number }).count), 0);
});

test('retries and conversations keep the mode they started with after the directory becomes a Git repository', async (t) => {
  const fixture = setup(t);
  const directory = plainDirectory(t);
  useAutoAgent(fixture, directory);
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const conversationId = crypto.randomUUID();
  const send = (conversation: string, extra: object = {}) =>
    fixture.runs.sendChat(fixture.workspace.id, { agentId: fixture.agentId, conversationId: conversation, text: 'Turn', ...extra }, { requestId: crypto.randomUUID() });
  const first = send(conversationId, { inPlaceAuthorized: true });
  assert.equal(first.status, 'queued');
  if (first.status !== 'queued') return;
  await workdirs.prepare(fixture.runs.get(fixture.workspace.id, first.runId)!, { inPlace: true });
  workdirs.release(first.runId);
  await fixture.runs.finalize(fixture.workspace.id, first.runId, { status: 'completed', output: 'done', processCleanupConfirmed: true });
  commitAll(directory);

  await assert.rejects(fixture.runs.retry(fixture.workspace.id, first.runId), (cause: unknown) => (cause as { code?: string }).code === 'in_place_confirmation_required');
  assert.equal((await fixture.runs.retry(fixture.workspace.id, first.runId, { inPlaceAuthorized: true })).workdirMode, 'in_place');
  assert.deepEqual(send(conversationId), { status: 'blocked', reason: 'in_place_confirmation_required' });
  const followUp = send(conversationId, { inPlaceAuthorized: true });
  assert.equal(followUp.status === 'queued' && followUp.run.workdirMode, 'in_place');
  const fresh = send(crypto.randomUUID());
  assert.equal(fresh.status === 'queued' && fresh.run.workdirMode, 'worktree');

  // Pinning the Agent to worktree must not reuse the in-place directory of the earlier turn.
  fixture.raw.prepare('UPDATE agents SET workdir_auto=0 WHERE id=?').run(fixture.agentId);
  const pinned = send(conversationId);
  assert.equal(pinned.status, 'queued');
  if (pinned.status !== 'queued') return;
  const prepared = await workdirs.prepare(fixture.runs.get(fixture.workspace.id, pinned.runId)!);
  assert.equal(prepared.mode, 'worktree');
  assert.notEqual(prepared.actualPath, prepared.originalPath);
});
