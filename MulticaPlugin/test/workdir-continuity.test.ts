import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WorkdirError, WorkdirService, type PreparedWorkdir } from '../src/host/agent/workdir.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function setup(t: TestContext, options: { subdirectory?: string } = {}) {
  const repository = mkdtempSync(path.join(TMP_ROOT, 'multica-lineage-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
  if (options.subdirectory) {
    mkdirSync(path.join(repository, options.subdirectory));
    writeFileSync(path.join(repository, options.subdirectory, 'keep.txt'), 'keep\n');
  }
  git(repository, ['add', '.']);
  git(repository, ['commit', '-m', 'Initial fixture']);
  const workdirPath = options.subdirectory ? path.join(repository, options.subdirectory) : repository;
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => workdirPath, allowInPlace: true, isolatedAutonomy: true,
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  return { ...fixture, runs, workdirs, repository };
}

type Fixture = ReturnType<typeof setup>;

async function createIssue(fixture: Fixture, title: string) {
  return (await fixture.issues.create(fixture.workspace.id, {
    title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}`,
  })).issue;
}

async function prepare(fixture: Fixture, runId: string): Promise<PreparedWorkdir> {
  await fixture.runs.transition(fixture.workspace.id, runId, 'dispatched', { lease: crypto.randomUUID() });
  return fixture.workdirs.prepare(fixture.runs.get(fixture.workspace.id, runId)!);
}

async function start(fixture: Fixture, issueId: string, extra: { agentId?: string; workdir?: 'reuse' | 'new' } = {}) {
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id, issueId, assigneeType: 'agent', assigneeId: extra.agentId ?? fixture.agentId,
    triggerType: extra.agentId ? 'mentioned' : 'manual', prompt: 'work', workdir: extra.workdir,
  });
  assert.equal(outcome.status, 'queued', JSON.stringify(outcome));
  return { runId: outcome.runId!, workdir: await prepare(fixture, outcome.runId!) };
}

function edit(workdir: PreparedWorkdir): void {
  writeFileSync(path.join(workdir.actualPath, 'tracked.txt'), 'agent edit\n');
  writeFileSync(path.join(workdir.actualPath, 'new.txt'), 'agent file\n');
}

async function finish(fixture: Fixture, runId: string, status: 'completed' | 'failed' = 'failed'): Promise<void> {
  await fixture.runs.finalize(fixture.workspace.id, runId, { status, output: status === 'completed' ? 'done' : '', error: status === 'failed' ? 'boom' : null, processCleanupConfirmed: true });
}

function assertEditsKept(workdir: PreparedWorkdir): void {
  assert.equal(readFileSync(path.join(workdir.actualPath, 'tracked.txt'), 'utf8'), 'agent edit\n');
  assert.equal(readFileSync(path.join(workdir.actualPath, 'new.txt'), 'utf8'), 'agent file\n');
}

function addAgent(fixture: Fixture, name: string): string {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(id, fixture.workspace.id, fixture.owner.id, name, fixture.runtimeId, 'worktree', 'isolated-autonomous', now, now);
  return id;
}

test('retry continues in the same worktree and keeps uncommitted work, repeatedly', async (t) => {
  const fixture = setup(t);
  const issue = await createIssue(fixture, 'Retry keeps work');
  const first = await start(fixture, issue.id);
  edit(first.workdir);
  await finish(fixture, first.runId);

  let previous = first.runId;
  for (let round = 0; round < 2; round += 1) {
    const retry = await fixture.runs.retry(fixture.workspace.id, previous);
    const workdir = await prepare(fixture, retry.id);
    assert.equal(workdir.actualPath, first.workdir.actualPath);
    assert.equal(workdir.branch, first.workdir.branch);
    assert.equal(workdir.baseCommit, first.workdir.baseCommit);
    assertEditsKept(workdir);
    await finish(fixture, retry.id);
    previous = retry.id;
  }
});

test('running the issue again with the same agent continues the worktree, also from a repository subdirectory', async (t) => {
  const fixture = setup(t, { subdirectory: 'packages' });
  const issue = await createIssue(fixture, 'Run again');
  const first = await start(fixture, issue.id);
  edit(first.workdir);
  await finish(fixture, first.runId, 'completed');
  const second = await start(fixture, issue.id);
  assert.equal(second.workdir.actualPath, first.workdir.actualPath);
  assertEditsKept(second.workdir);
});

test('another agent on the same issue gets its own worktree', async (t) => {
  const fixture = setup(t);
  const issue = await createIssue(fixture, 'Isolation');
  const first = await start(fixture, issue.id);
  edit(first.workdir);
  await finish(fixture, first.runId, 'completed');
  const other = await start(fixture, issue.id, { agentId: addAgent(fixture, 'Reviewer') });
  assert.notEqual(other.workdir.actualPath, first.workdir.actualPath);
  assert.equal(readFileSync(path.join(other.workdir.actualPath, 'tracked.txt'), 'utf8'), 'base\n');
});

test('a lost worktree fails the follow-up instead of silently starting empty', async (t) => {
  const fixture = setup(t);
  const issue = await createIssue(fixture, 'Lost directory');
  const first = await start(fixture, issue.id);
  await finish(fixture, first.runId);
  rmSync(first.workdir.actualPath, { recursive: true, force: true });
  const retry = await fixture.runs.retry(fixture.workspace.id, first.runId);
  await assert.rejects(prepare(fixture, retry.id), (cause: unknown) => cause instanceof WorkdirError && cause.code === 'workdir_missing' && !cause.retryable);
});

test('starting over branches from the source repository and leaves the old worktree alone', async (t) => {
  const fixture = setup(t);
  const issue = await createIssue(fixture, 'Start over');
  const first = await start(fixture, issue.id);
  edit(first.workdir);
  git(first.workdir.actualPath, ['add', '.']);
  git(first.workdir.actualPath, ['commit', '-m', 'agent commit']);
  await finish(fixture, first.runId);

  const retry = await fixture.runs.retry(fixture.workspace.id, first.runId, { workdir: 'new' });
  const fresh = await prepare(fixture, retry.id);
  assert.notEqual(fresh.actualPath, first.workdir.actualPath);
  assert.equal(readFileSync(path.join(fresh.actualPath, 'tracked.txt'), 'utf8'), 'base\n');
  assert.equal(existsSync(path.join(fresh.actualPath, 'new.txt')), false);
  assertEditsKept(first.workdir);
  await finish(fixture, retry.id);

  // The newer lineage is the one that continues from here on.
  const again = await start(fixture, issue.id);
  assert.equal(again.workdir.actualPath, fresh.actualPath);
});

test('a start-over Run that failed before preparing still starts over when retried', async (t) => {
  const fixture = setup(t);
  const issue = await createIssue(fixture, 'Start over retry');
  const first = await start(fixture, issue.id);
  edit(first.workdir);
  await finish(fixture, first.runId);
  const unprepared = await fixture.runs.retry(fixture.workspace.id, first.runId, { workdir: 'new' });
  await fixture.runs.transition(fixture.workspace.id, unprepared.id, 'dispatched', { lease: crypto.randomUUID() });
  await finish(fixture, unprepared.id);
  const retry: RunView = await fixture.runs.retry(fixture.workspace.id, unprepared.id);
  const workdir = await prepare(fixture, retry.id);
  assert.notEqual(workdir.actualPath, first.workdir.actualPath);
});
