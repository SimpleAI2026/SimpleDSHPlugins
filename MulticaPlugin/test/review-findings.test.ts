import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { captureProcessFingerprint } from '../src/host/agent/process-inspector.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunRecoveryService } from '../src/host/modules/run/recovery.ts';
import { RunScheduler } from '../src/host/modules/run/scheduler.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

function git(cwd: string, args: string[]): void {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
}

async function setup(t: TestContext) {
  const repository = mkdtempSync(path.join(TMP_ROOT, 'multica-findings-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
  git(repository, ['add', '.']);
  git(repository, ['commit', '-m', 'Initial fixture']);
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => repository, allowInPlace: true, isolatedAutonomy: true,
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const scheduler = new RunScheduler(runs, fixture.db, { globalMaxConcurrentRuns: 6, onClaim: async () => {} });
  t.after(() => scheduler.stop());
  const ws = fixture.workspace.id;
  const issue = (await fixture.issues.create(ws, { title: 'Findings', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: 'issue-findings' })).issue;
  const get = (id: string) => runs.get(ws, id)!;
  const dispatch = (workdir?: 'reuse' | 'new') => {
    const outcome = runs.dispatch({ workspaceId: ws, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'work', workdir });
    assert.equal(outcome.status, 'queued', JSON.stringify(outcome));
    return outcome.runId!;
  };
  const claim = async (id: string) => {
    await scheduler.tick();
    await scheduler.idle();
    assert.equal(get(id).status, 'dispatched', `run ${id} was not claimed`);
  };
  const prepare = async (id: string) => { await claim(id); return workdirs.prepare(get(id)); };
  const complete = (id: string) => runs.finalize(ws, id, { status: 'completed', output: 'done', processCleanupConfirmed: true });
  const fail = (id: string, extra: Record<string, unknown> = {}) => runs.finalize(ws, id, { status: 'failed', error: 'boom', processCleanupConfirmed: true, ...extra });
  return { ...fixture, ws, runs, workdirs, scheduler, issue, get, dispatch, claim, prepare, complete, fail };
}

test('a follow-up that is retried automatically does not end up waiting for itself', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.prepare(source);
  await fixture.complete(source);
  const followUp = (await fixture.runs.steer(fixture.ws, source, 'more', {}, 'queue')).queuedRunId!;
  await fixture.prepare(followUp);
  const settled = await fixture.fail(followUp, { failureReason: 'provider_network', retryable: true });
  assert.equal(fixture.get(settled.retryRun!.id).retryOf, followUp);
  await fixture.claim(settled.retryRun!.id);
});

test('a Run that failed before starting a process can be retried, also from scratch', async (t) => {
  const fixture = await setup(t);
  const recovery = new RunRecoveryService(fixture.db, fixture.runs);
  const first = fixture.dispatch();
  const workdir = await fixture.prepare(first);
  await fixture.fail(first);
  rmSync(workdir.actualPath, { recursive: true, force: true });
  const lost = await fixture.runs.retry(fixture.ws, first);
  await assert.rejects(fixture.prepare(lost.id), /previous worktree/);
  await fixture.fail(lost.id, { failureReason: 'workdir_missing' });
  const fresh = await recovery.retry(fixture.ws, lost.id, { workdir: 'new' });
  assert.equal((await fixture.prepare(fresh.id)).mode, 'worktree');
});

test('an unverifiable process blocks only its own worktree, not the ones started afterwards', async (t) => {
  const fixture = await setup(t);
  const crashed = fixture.dispatch();
  await fixture.prepare(crashed);
  // Claimed and prepared, then the Host died before a process ID was stored.
  await fixture.runs.finalize(fixture.ws, crashed, { status: 'failed', failureReason: 'runtime_recovery', error: 'gone', processCleanupConfirmed: false });
  const blocked = fixture.dispatch();
  await fixture.scheduler.tick();
  assert.equal(fixture.get(blocked).status, 'queued');
  await fixture.runs.cancel(fixture.ws, blocked);
  const fresh = fixture.dispatch('new');
  const workdir = await fixture.prepare(fresh);
  await fixture.complete(fresh);
  const next = fixture.dispatch();
  assert.equal((await fixture.prepare(next)).actualPath, workdir.actualPath);
});

test('changes requested on a delivery continue the worktree that was reviewed', async (t) => {
  const fixture = await setup(t);
  const delivered = fixture.dispatch();
  const reviewed = await fixture.prepare(delivered);
  await fixture.runs.transition(fixture.ws, delivered, 'running', {});
  writeFileSync(path.join(reviewed.actualPath, 'delivered.txt'), 'reviewed work\n');
  await fixture.complete(delivered);
  const attempt = fixture.dispatch('new');
  await fixture.prepare(attempt);
  await fixture.fail(attempt);
  assert.equal(fixture.issues.get(fixture.ws, fixture.issue.id)!.status, 'in_review');
  const result = fixture.runs.requestChanges(fixture.ws, { issueId: fixture.issue.id, sourceRunId: delivered, feedback: 'fix it', notes: [] }, 'review-a');
  assert.equal(result.status, 'queued');
  const id = result.status === 'queued' ? result.runId : '';
  await fixture.claim(id);
  // The review Run failing before preparation must not lose the pin on retry.
  await fixture.fail(id);
  const retry = await fixture.runs.retry(fixture.ws, id);
  assert.equal((await fixture.prepare(retry.id)).actualPath, reviewed.actualPath);
});

test('withdrawing only removes a follow-up that has not started', async (t) => {
  const fixture = await setup(t);
  const source = fixture.dispatch();
  await fixture.prepare(source);
  await fixture.complete(source);
  const followUp = (await fixture.runs.steer(fixture.ws, source, 'more', {}, 'queue')).queuedRunId!;
  await fixture.claim(followUp);
  const result = await fixture.runs.cancel(fixture.ws, followUp, { queuedOnly: true });
  assert.equal(result.unchanged, true);
  assert.equal(fixture.get(followUp).status, 'dispatched');
});

test('process fingerprints do not depend on the time zone of the Host that takes them', { skip: process.platform === 'win32' }, async (t) => {
  const previous = process.env.TZ;
  t.after(() => { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; });
  const seen = new Set<string | null>();
  for (const zone of ['UTC', 'Asia/Tokyo', 'America/New_York']) {
    process.env.TZ = zone;
    seen.add(await captureProcessFingerprint(process.pid));
  }
  assert.equal(seen.size, 1, [...seen].join(' | '));
  const { startedAt } = JSON.parse([...seen][0]!) as { startedAt: string };
  assert.ok(Math.abs(Date.now() - process.uptime() * 1000 - Date.parse(startedAt)) < 5000, startedAt);
});
