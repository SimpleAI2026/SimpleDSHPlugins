import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { RunPermissionService, type PermissionRequest } from '../src/host/agent/permissions.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function setup(t: TestContext, options: { allowInPlace?: boolean; isolatedAutonomy?: boolean; directory?: string } = {}) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => options.directory ?? fixture.stateDir,
    allowInPlace: options.allowInPlace ?? true,
    isolatedAutonomy: options.isolatedAutonomy ?? true,
  });
  return { ...fixture, runs };
}

async function dispatch(fixture: ReturnType<typeof setup>, title: string, approval: { authorized?: boolean; inPlaceAuthorized?: boolean } = {}) {
  const issue = (await fixture.issues.create(fixture.workspace.id, { title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}` })).issue;
  return fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'manual',
    prompt: title,
    ...approval,
  });
}

function audit(fixture: ReturnType<typeof setup>, runId: string | null, action: string) {
  return (fixture.raw.prepare('SELECT * FROM agent_audit WHERE run_id IS ? AND action=? ORDER BY created_at,id').all(runId, action) as Array<Record<string, unknown>>)
    .map((row) => ({ ...row, details: JSON.parse(String(row.details_json)) as Record<string, unknown> }));
}

test('dispatch separates isolated autonomy from per-Run in-place confirmation', async (t) => {
  const blockedAutonomy = setup(t, { isolatedAutonomy: false });
  const denied = await dispatch(blockedAutonomy, 'Needs autonomous approval');
  assert.equal(denied.status, 'blocked');
  assert.equal(denied.reason, 'permission_confirmation_required');
  assert.equal(blockedAutonomy.runs.list(blockedAutonomy.workspace.id).length, 0);
  assert.equal(audit(blockedAutonomy, null, 'run.authorization_blocked')[0]?.details.reason, 'permission_confirmation_required');
  const approved = await dispatch(blockedAutonomy, 'Approved autonomous run', { authorized: true });
  assert.equal(approved.status, 'queued');
  assert.ok(approved.run?.authorizedAt);
  assert.equal(audit(blockedAutonomy, approved.runId!, 'run.authorized')[0]?.details.autonomy, true);

  const inPlace = setup(t, { isolatedAutonomy: true });
  inPlace.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', inPlace.agentId);
  const missing = await dispatch(inPlace, 'Missing directory approval', { authorized: true });
  assert.equal(missing.status, 'blocked');
  assert.equal(missing.reason, 'in_place_confirmation_required');
  const confirmed = await dispatch(inPlace, 'Confirmed directory run', { authorized: true, inPlaceAuthorized: true });
  assert.equal(confirmed.status, 'queued');
  const details = audit(inPlace, confirmed.runId!, 'run.authorized')[0]?.details;
  assert.ok(details);
  assert.equal(details.autonomy, true);
  assert.equal(details.inPlace, true);
  assert.equal(details.workdirPath, inPlace.stateDir);

  const disabledInPlace = setup(t, { allowInPlace: false, isolatedAutonomy: true });
  disabledInPlace.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', disabledInPlace.agentId);
  const disabledDispatch = await dispatch(disabledInPlace, 'Disabled in-place run', { inPlaceAuthorized: true });
  assert.deepEqual(disabledDispatch, { status: 'blocked', reason: 'in_place_disabled' });
  assert.equal(disabledInPlace.runs.list(disabledInPlace.workspace.id).length, 0);
  assert.equal(audit(disabledInPlace, null, 'run.authorization_blocked')[0]?.details.reason, 'in_place_disabled');
});

test('denial and timeout never invoke process start and persist a cancelled audit trail', async (t) => {
  const fixture = setup(t);
  fixture.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', fixture.agentId);
  for (const scenario of ['denied', 'timeout'] as const) {
    const dispatched = await dispatch(fixture, scenario, { inPlaceAuthorized: true });
    const runId = dispatched.runId!;
    fixture.raw.prepare('UPDATE runs SET authorized_at=NULL WHERE id=?').run(runId);
    fixture.raw.prepare('DELETE FROM agent_audit WHERE run_id=?').run(runId);
    let starts = 0;
    const requests: PermissionRequest[] = [];
    const gate = new RunPermissionService(fixture.db, fixture.runs, {
      allowInPlace: true,
      isolatedAutonomy: true,
      confirmationTimeoutMs: scenario === 'timeout' ? 10 : 1000,
      confirm: async (request) => {
        requests.push(request);
        if (scenario === 'timeout') return new Promise<boolean>(() => undefined);
        return false;
      },
    });
    const result = await gate.confirmAndStart(fixture.runs.get(fixture.workspace.id, runId)!, async () => {
      starts += 1;
    });
    assert.equal(result.started, false);
    assert.equal(starts, 0);
    assert.deepEqual(requests.map((request) => request.scope), ['in-place']);
    assert.equal(fixture.runs.get(fixture.workspace.id, runId)?.status, 'cancelled');
    assert.equal(fixture.runs.get(fixture.workspace.id, runId)?.failureReason, scenario === 'timeout' ? 'permission_timeout' : 'permission_denied');
    assert.equal(audit(fixture, runId, 'run.permission_denied').length, 1);
  }
});

test('approved starts record actual directory changes and every in-place retry needs fresh approval', async (t) => {
  const fixture = setup(t);
  fixture.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', fixture.agentId);
  mkdirSync(path.join(fixture.stateDir, 'actual'));
  const dispatched = await dispatch(fixture, 'Approved in-place', { inPlaceAuthorized: true });
  await fixture.runs.transition(fixture.workspace.id, dispatched.runId!, 'dispatched', { lease: crypto.randomUUID() });
  let starts = 0;
  const gate = new RunPermissionService(fixture.db, fixture.runs, {
    allowInPlace: true,
    isolatedAutonomy: true,
    confirm: async () => { throw new Error('Approved Run should not ask again'); },
  });
  const started = await gate.confirmAndStart(fixture.runs.get(fixture.workspace.id, dispatched.runId!)!, async () => {
    starts += 1;
    return 'fake-process-handle';
  });
  assert.deepEqual(started, { started: true, value: 'fake-process-handle' });
  assert.equal(starts, 1);
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const run = fixture.runs.get(fixture.workspace.id, dispatched.runId!)!;
  fixture.raw.prepare('UPDATE runs SET workdir_path=? WHERE id=?').run(path.join(fixture.stateDir, 'actual'), run.id);
  const prepared = await workdirs.prepare(fixture.runs.get(fixture.workspace.id, run.id)!, { inPlace: true });
  assert.equal(prepared.actualPath, path.join(fixture.stateDir, 'actual'));
  assert.equal(audit(fixture, run.id, 'run.workdir_prepared')[0]?.details.actualPath, path.join(fixture.stateDir, 'actual'));
  await fixture.runs.transition(fixture.workspace.id, run.id, 'running', { pid: 1234 });
  const failed = await fixture.runs.finalize(fixture.workspace.id, run.id, {
    status: 'failed', error: 'network', failureReason: 'provider_network', retryable: true, processCleanupConfirmed: true,
  });
  assert.equal(failed.retryRun, null);
  await assert.rejects(fixture.runs.retry(fixture.workspace.id, run.id), (cause: unknown) => {
    assert.equal((cause as { code?: string }).code, 'in_place_confirmation_required');
    return true;
  });
  const retried = await fixture.runs.retry(fixture.workspace.id, run.id, { inPlaceAuthorized: true });
  assert.equal(retried.retryOf, run.id);
  assert.ok(retried.authorizedAt);
  assert.notEqual(retried.id, run.id);
  assert.equal(audit(fixture, retried.id, 'run.authorized')[0]?.details.inPlace, true);
  workdirs.release(run.id);
});
