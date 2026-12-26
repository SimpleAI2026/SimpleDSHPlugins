import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { IssuePriority } from '../src/shared/domain/index.ts';
import type { ProviderId } from '../src/shared/runtime-protocol/index.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function setup(t: TestContext, globalMaxConcurrentRuns = 6) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => '/tmp/multica-scheduler-worktree',
    allowInPlace: true,
    isolatedAutonomy: true,
  });
  const claimed: RunView[] = [];
  const releases = new Map<string, () => void>();
  const completions = new Map<string, Promise<void>>();
  const schedulers: RunScheduler[] = [];
  const hold = async (run: RunView) => {
    claimed.push(run);
    const gate = deferred();
    releases.set(run.id, gate.resolve);
    const completion = (async () => {
      await runs.transition(run.workspaceId, run.id, 'running', { lease: run.lease });
      await gate.promise;
    })();
    completions.set(run.id, completion);
    await completion;
  };
  const scheduler = (onClaim: (run: RunView) => Promise<void> = hold) => {
    const value = new RunScheduler(runs, fixture.db, { globalMaxConcurrentRuns, onClaim });
    schedulers.push(value);
    return value;
  };
  t.after(async () => {
    for (const release of releases.values()) release();
    await Promise.all(schedulers.map((value) => value.stop()));
  });
  return {
    ...fixture,
    runs,
    claimed,
    scheduler,
    releaseAll() {
      for (const release of releases.values()) release();
    },
    async finish(runId: string, workspaceId = fixture.workspace.id) {
      releases.get(runId)?.();
      await completions.get(runId);
      await runs.finalize(workspaceId, runId, { status: 'completed', output: `Finished ${runId}` });
    },
  };
}

type Fixture = ReturnType<typeof setup>;

function addRuntime(fixture: Fixture, provider: ProviderId, maxConcurrent = 3, status = 'online') {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runtimes (
    id,workspace_id,machine_id,machine_name,provider,status,max_concurrent_tasks,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(id, fixture.workspace.id, 'machine', 'Local', provider, status, maxConcurrent, now, now);
  return id;
}

function addAgent(fixture: Fixture, name: string, runtimeId: string, options: { maxConcurrent?: number; workdirMode?: 'worktree' | 'in_place' } = {}) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (
    id,workspace_id,owner_member_id,name,runtime_id,max_concurrent_tasks,workdir_mode,permission_mode,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
    id, fixture.workspace.id, fixture.owner.id, name, runtimeId, options.maxConcurrent ?? 2,
    options.workdirMode ?? 'worktree', 'isolated-autonomous', now, now,
  );
  return id;
}

async function queue(fixture: Fixture, options: {
  title: string;
  agentId?: string;
  priority?: IssuePriority;
  createdAt?: string;
  workdirPath?: string;
}) {
  const issue = (await fixture.issues.create(fixture.workspace.id, {
    title: options.title,
    priority: options.priority,
    assigneeType: 'agent',
    assigneeId: options.agentId ?? fixture.agentId,
    requestId: `create-${crypto.randomUUID()}`,
  })).issue;
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: options.agentId ?? fixture.agentId,
    triggerType: 'manual',
    prompt: issue.title,
    inPlaceAuthorized: true,
  });
  assert.equal(outcome.status, 'queued');
  const runId = outcome.runId!;
  if (options.createdAt) fixture.raw.prepare('UPDATE runs SET created_at=? WHERE id=?').run(options.createdAt, runId);
  if (options.workdirPath) fixture.raw.prepare('UPDATE runs SET workdir_path=? WHERE id=?').run(options.workdirPath, runId);
  return fixture.runs.get(fixture.workspace.id, runId)!;
}

async function flushTransitions() {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

test('scheduler runs three providers in parallel and isolates a provider failure', async (t) => {
  const fixture = setup(t, 3);
  const codexRuntime = addRuntime(fixture, 'codex');
  const codexAgent = addAgent(fixture, 'Codex', codexRuntime);
  const agyRuntime = addRuntime(fixture, 'antigravity');
  const agyAgent = addAgent(fixture, 'Antigravity', agyRuntime);
  const claude = await queue(fixture, { title: 'Claude task' });
  const codex = await queue(fixture, { title: 'Codex task', agentId: codexAgent });
  const agy = await queue(fixture, { title: 'Antigravity task', agentId: agyAgent });
  const scheduler = fixture.scheduler();
  assert.equal(await scheduler.tick(), 3);
  await flushTransitions();
  assert.deepEqual(new Set(fixture.claimed.map((run) => run.id)), new Set([claude.id, codex.id, agy.id]));
  for (const run of [claude, codex, agy]) assert.equal(fixture.runs.get(fixture.workspace.id, run.id)?.status, 'running');
  for (const run of [claude, codex, agy]) await fixture.finish(run.id);

  const secondClaude = await queue(fixture, { title: 'Second Claude task' });
  const failedCodex = await queue(fixture, { title: 'Crashing Codex task', agentId: codexAgent });
  const isolated = fixture.scheduler(async (run) => {
    await fixture.runs.transition(run.workspaceId, run.id, 'running', { lease: run.lease });
    if (run.id === failedCodex.id) throw new Error('fake codex crash');
  });
  assert.equal(await isolated.tick(), 2);
  await isolated.idle();
  assert.equal(fixture.runs.get(fixture.workspace.id, failedCodex.id)?.status, 'failed');
  assert.equal(fixture.runs.get(fixture.workspace.id, failedCodex.id)?.error, 'fake codex crash');
  assert.equal(fixture.runs.get(fixture.workspace.id, secondClaude.id)?.status, 'running');
  await scheduler.stop();
  await isolated.stop();
});

test('agent saturation, offline runtimes, and in-place path locks leave other capacity usable', async (t) => {
  const fixture = setup(t, 4);
  fixture.raw.prepare('UPDATE agents SET max_concurrent_tasks=1 WHERE id=?').run(fixture.agentId);
  const secondClaude = addAgent(fixture, 'Reviewer', fixture.runtimeId, { maxConcurrent: 1 });
  const codexRuntime = addRuntime(fixture, 'codex', 3, 'offline');
  const codexAgent = addAgent(fixture, 'Codex', codexRuntime, { workdirMode: 'in_place' });
  const agyRuntime = addRuntime(fixture, 'antigravity');
  const agyAgent = addAgent(fixture, 'Antigravity', agyRuntime, { workdirMode: 'in_place' });
  const first = await queue(fixture, { title: 'First builder task', createdAt: '2026-01-01T00:00:00.000Z' });
  const saturated = await queue(fixture, { title: 'Second builder task', createdAt: '2026-01-01T00:00:01.000Z' });
  const otherAgent = await queue(fixture, { title: 'Reviewer task', agentId: secondClaude, createdAt: '2026-01-01T00:00:02.000Z' });
  const offline = await queue(fixture, { title: 'Offline Codex task', agentId: codexAgent, createdAt: '2026-01-01T00:00:03.000Z' });
  const locked = await queue(fixture, { title: 'Locked in-place task', agentId: agyAgent, workdirPath: '/tmp/shared', createdAt: '2026-01-01T00:00:04.000Z' });
  fixture.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', fixture.agentId);
  fixture.raw.prepare('UPDATE runs SET workdir_mode=?,workdir_path=? WHERE id=?').run('in_place', '/tmp/shared', first.id);
  const scheduler = fixture.scheduler();
  assert.equal(await scheduler.tick(), 2);
  await flushTransitions();
  assert.deepEqual(fixture.claimed.map((run) => run.id), [first.id, otherAgent.id]);
  assert.equal(fixture.runs.get(fixture.workspace.id, saturated.id)?.status, 'queued');
  assert.equal(fixture.runs.get(fixture.workspace.id, offline.id)?.status, 'queued');
  assert.equal(fixture.runs.get(fixture.workspace.id, locked.id)?.status, 'queued');
  await fixture.finish(first.id);
  assert.equal(await scheduler.tick(), 2);
  assert.deepEqual(fixture.claimed.slice(-2).map((run) => run.id), [saturated.id, locked.id]);
  fixture.releaseAll();
  await scheduler.stop();
});

test('persistent priority and FIFO order survive scheduler recreation', async (t) => {
  const fixture = setup(t, 1);
  const medium = await queue(fixture, { title: 'Medium', priority: 'medium', createdAt: '2026-01-01T00:00:00.000Z' });
  const highLater = await queue(fixture, { title: 'High later', priority: 'high', createdAt: '2026-01-01T00:00:03.000Z' });
  const urgent = await queue(fixture, { title: 'Urgent', priority: 'urgent', createdAt: '2026-01-01T00:00:04.000Z' });
  const highFirst = await queue(fixture, { title: 'High first', priority: 'high', createdAt: '2026-01-01T00:00:02.000Z' });
  const expected = [urgent, highFirst, highLater, medium];
  let scheduler = fixture.scheduler();
  for (const [index, run] of expected.entries()) {
    if (index === 2) {
      await scheduler.stop();
      scheduler = fixture.scheduler();
    }
    assert.equal(await scheduler.tick(), 1);
    assert.equal(fixture.claimed.at(-1)?.id, run.id);
    await fixture.finish(run.id);
    assert.equal(fixture.runs.get(fixture.workspace.id, run.id)?.status, 'completed');
  }
  assert.deepEqual(fixture.claimed.map((run) => run.id), expected.map((run) => run.id));
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 0);
  await scheduler.stop();
});

test('a retry waits for its active parent and concurrent schedulers cannot double claim', async (t) => {
  const fixture = setup(t, 2);
  const parent = await queue(fixture, { title: 'Parent' });
  const first = fixture.scheduler();
  assert.equal(await first.tick(), 1);
  await flushTransitions();
  const steered = await fixture.runs.steer(fixture.workspace.id, parent.id, 'Follow-up work');
  assert.equal(steered.accepted, false);
  const child = fixture.runs.get(fixture.workspace.id, steered.queuedRunId!)!;
  const second = fixture.scheduler();
  const [firstCount, secondCount] = await Promise.all([first.tick(), second.tick()]);
  assert.equal(firstCount + secondCount, 0);
  assert.equal(fixture.runs.get(fixture.workspace.id, child.id)?.status, 'queued');
  await fixture.finish(parent.id);
  const [thirdCount, fourthCount] = await Promise.all([first.tick(), second.tick()]);
  assert.equal(thirdCount + fourthCount, 1);
  assert.equal(fixture.claimed.filter((run) => run.id === child.id).length, 1);
  const claimed = fixture.runs.get(fixture.workspace.id, child.id)!;
  assert.equal(claimed.status, 'running');
  assert.ok(claimed.lease);
  const outbox = fixture.raw.prepare(`SELECT payload_json FROM event_outbox
    WHERE type='run.status' AND entity_id=? AND json_extract(payload_json,'$.to')='dispatched'
    ORDER BY seq DESC LIMIT 1`).get(child.id) as { payload_json: string };
  assert.equal(JSON.parse(outbox.payload_json).lease, claimed.lease);
  fixture.releaseAll();
  await Promise.all([first.stop(), second.stop()]);
});

test('same-millisecond Runs retain insertion order instead of UUID order', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-01-01T00:00:00.000Z') });
  const fixture = setup(t, 1);
  const first = await queue(fixture, { title: 'First FIFO', priority: 'high' });
  const second = await queue(fixture, { title: 'Second FIFO', priority: 'high' });
  const third = await queue(fixture, { title: 'Third FIFO', priority: 'high' });
  assert.ok(Date.parse(second.createdAt) > Date.parse(first.createdAt));
  assert.ok(Date.parse(third.createdAt) > Date.parse(second.createdAt));
  const scheduler = fixture.scheduler();
  for (const run of [first, second, third]) {
    assert.equal(await scheduler.tick(), 1);
    assert.equal(fixture.claimed.at(-1)?.id, run.id);
    await fixture.finish(run.id);
  }
  await scheduler.stop();
});

test('global capacity is shared across workspaces and stop waits for the active tick', async (t) => {
  const fixture = setup(t, 1);
  const secondWorkspace = await fixture.workspaces.create({
    name: 'Second', issuePrefix: 'SEC', requestId: `workspace-${crypto.randomUUID()}`, idempotencyWorkspaceId: fixture.workspace.id,
  });
  const secondOwner = fixture.workspaces.localMember(secondWorkspace.id)!;
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(runtimeId, secondWorkspace.id, 'machine', 'Local', 'codex', 'online', now, now);
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(agentId, secondWorkspace.id, secondOwner.id, 'Second Codex', runtimeId, 'worktree', 'isolated-autonomous', now, now);
  const secondIssue = (await fixture.issues.create(secondWorkspace.id, { title: 'Second workspace task', assigneeType: 'agent', assigneeId: agentId, requestId: `issue-${crypto.randomUUID()}` })).issue;
  const secondOutcome = fixture.runs.dispatch({
    workspaceId: secondWorkspace.id, issueId: secondIssue.id, assigneeType: 'agent', assigneeId: agentId,
    triggerType: 'manual', prompt: secondIssue.title,
  });
  await queue(fixture, { title: 'First workspace task' });
  const scheduler = fixture.scheduler();
  assert.equal(await scheduler.tick(secondWorkspace.id), 1);
  assert.equal(await scheduler.tick(), 0);
  assert.equal(fixture.runs.get(secondWorkspace.id, secondOutcome.runId!)?.status, 'running');
  assert.equal(fixture.runs.list(fixture.workspace.id, { status: 'queued' }).length, 1);
  await fixture.finish(secondOutcome.runId!, secondWorkspace.id);
  const ticking = scheduler.tick();
  let stopped = false;
  const stopping = scheduler.stop().then(() => { stopped = true; });
  assert.equal(await ticking, 1);
  await flushTransitions();
  assert.equal(stopped, false);
  fixture.releaseAll();
  await stopping;
  assert.equal(stopped, true);
});
