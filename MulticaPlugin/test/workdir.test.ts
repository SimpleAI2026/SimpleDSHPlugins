import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { detectWorkdirMode, WorkdirError, WorkdirService } from '../src/host/agent/workdir.ts';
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

function setup(t: TestContext, workdirPath: string) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => workdirPath,
    allowInPlace: true,
    isolatedAutonomy: true,
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  return { ...fixture, runs, workdirs };
}

async function queuedRun(fixture: ReturnType<typeof setup>, title: string, inPlace = false): Promise<RunView> {
  if (inPlace) fixture.raw.prepare('UPDATE agents SET workdir_mode=? WHERE id=?').run('in_place', fixture.agentId);
  const issue = (await fixture.issues.create(fixture.workspace.id, { title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${crypto.randomUUID()}` })).issue;
  const outcome = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'manual',
    prompt: title,
    authorized: inPlace,
    inPlaceAuthorized: inPlace,
  });
  assert.equal(outcome.status, 'queued');
  await fixture.runs.transition(fixture.workspace.id, outcome.runId!, 'dispatched', { lease: crypto.randomUUID() });
  return fixture.runs.get(fixture.workspace.id, outcome.runId!)!;
}

test('parallel Runs receive isolated worktrees, stable base commits, branches, and diff summaries', async (t) => {
  const repository = mkdtempSync(path.join(TMP_ROOT, 'multica-git-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
  git(repository, ['add', 'tracked.txt']);
  git(repository, ['commit', '-m', 'Initial fixture']);
  const base = git(repository, ['rev-parse', 'HEAD']);
  const fixture = setup(t, repository);
  const first = await queuedRun(fixture, 'First isolated task');
  const second = await queuedRun(fixture, 'Second isolated task');
  const [left, right] = await Promise.all([fixture.workdirs.prepare(first), fixture.workdirs.prepare(second)]);
  assert.equal(left.mode, 'worktree');
  assert.equal(right.mode, 'worktree');
  assert.equal(left.baseCommit, base);
  assert.equal(right.baseCommit, base);
  assert.notEqual(left.actualPath, right.actualPath);
  assert.notEqual(left.branch, right.branch);
  assert.ok(left.actualPath.startsWith(path.join(fixture.stateDir, 'worktrees')));
  assert.ok(right.actualPath.startsWith(path.join(fixture.stateDir, 'worktrees')));
  writeFileSync(path.join(left.actualPath, 'tracked.txt'), 'base\nleft\n');
  writeFileSync(path.join(right.actualPath, 'tracked.txt'), 'base\nright\n');
  const leftSummary = await fixture.workdirs.summarize(fixture.workspace.id, first.id);
  const rightSummary = await fixture.workdirs.summarize(fixture.workspace.id, second.id);
  assert.deepEqual(leftSummary, { filesChanged: 1, additions: 1, deletions: 0, untrackedFiles: 0 });
  assert.deepEqual(rightSummary, { filesChanged: 1, additions: 1, deletions: 0, untrackedFiles: 0 });
  assert.equal(readFileSync(path.join(repository, 'tracked.txt'), 'utf8'), 'base\n');
  assert.equal(readFileSync(path.join(left.actualPath, 'tracked.txt'), 'utf8'), 'base\nleft\n');
  assert.equal(readFileSync(path.join(right.actualPath, 'tracked.txt'), 'utf8'), 'base\nright\n');
  assert.equal(git(repository, ['status', '--porcelain']), '');
  assert.equal((fixture.raw.prepare('SELECT count(*) AS count FROM run_workdirs').get() as { count: number }).count, 2);
  assert.deepEqual(await fixture.workdirs.prepare(fixture.runs.get(fixture.workspace.id, first.id)!), { ...left, summary: leftSummary });
});

test('non-Git worktree and unauthorized in-place Runs fail before use, with a real path lock', async (t) => {
  const directory = mkdtempSync(path.join(TMP_ROOT, 'multica-nongit-'));
  writeFileSync(path.join(directory, '.git'), `gitdir: ${path.join(directory, 'missing-git-dir')}\n`);
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const fixture = setup(t, directory);
  const worktreeRun = await queuedRun(fixture, 'Needs Git');
  await assert.rejects(fixture.workdirs.prepare(worktreeRun), (cause: unknown) => {
    assert.ok(cause instanceof WorkdirError);
    assert.equal(cause.code, 'git_worktree_required');
    return true;
  });

  const first = await queuedRun(fixture, 'In-place first', true);
  const second = await queuedRun(fixture, 'In-place second', true);
  await assert.rejects(fixture.workdirs.prepare(first), (cause: unknown) => {
    assert.ok(cause instanceof WorkdirError);
    assert.equal(cause.code, 'in_place_confirmation_required');
    return true;
  });
  const confirmed = await fixture.workdirs.prepare(first, { inPlace: true });
  assert.equal(confirmed.actualPath, directory);
  assert.equal(confirmed.mode, 'in_place');
  await assert.rejects(fixture.workdirs.prepare(second, { inPlace: true }), (cause: unknown) => {
    assert.ok(cause instanceof WorkdirError);
    assert.equal(cause.code, 'workdir_locked');
    assert.equal(cause.retryable, true);
    return true;
  });
  fixture.workdirs.release(first.id);
  const secondConfirmed = await fixture.workdirs.prepare(second, { inPlace: true });
  assert.equal(secondConfirmed.actualPath, directory);
  assert.ok(fixture.runs.get(fixture.workspace.id, first.id)?.authorizedAt);
  assert.ok(fixture.runs.get(fixture.workspace.id, second.id)?.authorizedAt);
  fixture.workdirs.release(second.id);
});

test('detectWorkdirMode uses worktree only for committed, tracked Git directories and blocks on Git errors', (t) => {
  const scratch = (parent: string) => {
    const directory = mkdtempSync(path.join(parent, 'multica-detect-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    return directory;
  };
  // TMP_ROOT lives inside this repository, so "not a repository" needs the system temp directory.
  const plain = scratch(tmpdir());
  assert.deepEqual(detectWorkdirMode(plain), { mode: 'in_place' });
  assert.deepEqual(detectWorkdirMode(plain, { gitExecutable: path.join(plain, 'no-git') }), { mode: 'in_place' }, 'non-Git directories do not need Git');

  const repo = scratch(tmpdir());
  git(repo, ['init']);
  assert.deepEqual(detectWorkdirMode(repo), { mode: 'in_place' }, 'no commit yet');
  mkdirSync(path.join(repo, 'tracked'));
  writeFileSync(path.join(repo, 'tracked', 'file.txt'), 'base\n');
  writeFileSync(path.join(repo, 'swapped'), 'file\n');
  git(repo, ['add', '.']);
  git(repo, ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-m', 'init']);
  mkdirSync(path.join(repo, 'untracked'));
  rmSync(path.join(repo, 'swapped'));
  mkdirSync(path.join(repo, 'swapped'));
  assert.deepEqual(detectWorkdirMode(repo), { mode: 'worktree' });
  assert.deepEqual(detectWorkdirMode(path.join(repo, 'tracked')), { mode: 'worktree' });
  assert.deepEqual(detectWorkdirMode(path.join(repo, 'untracked')), { mode: 'in_place' });
  assert.deepEqual(detectWorkdirMode(path.join(repo, 'swapped')), { mode: 'in_place' }, 'a tracked file is not a tracked directory');

  for (const missing of [path.join(plain, 'missing'), 'relative/path', path.join(repo, 'tracked', 'file.txt')]) {
    assert.deepEqual(detectWorkdirMode(missing), { blocked: 'local_directory_required' }, missing);
  }

  const failed = { blocked: 'workdir_detection_failed' };
  assert.deepEqual(detectWorkdirMode(repo, { gitExecutable: path.join(plain, 'no-git') }), failed);
  assert.deepEqual(detectWorkdirMode(path.join(repo, '.git')), failed);
  const broken = scratch(tmpdir());
  writeFileSync(path.join(broken, '.git'), 'gitdir: /nonexistent/multica\n');
  assert.deepEqual(detectWorkdirMode(broken), failed);
});
