import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ChangeReader, CHANGE_LIMITS } from '../src/host/agent/changes.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { RunChanges } from '../src/shared/contracts/actions.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });
const posix = { skip: process.platform === 'win32' };

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function setup(t: TestContext, limits: Partial<typeof CHANGE_LIMITS> = {}) {
  const scratch = mkdtempSync(path.join(TMP_ROOT, 'multica-changes-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const repository = path.join(scratch, 'repo');
  mkdirSync(repository);
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'one\ntwo\n');
  writeFileSync(path.join(repository, 'committed.txt'), 'base\n');
  writeFileSync(path.join(repository, 'removed.txt'), 'gone\n');
  writeFileSync(path.join(repository, 'moved.txt'), 'a line that moves\nanother line that moves\nand a third\n');
  git(repository, ['add', '.']);
  git(repository, ['commit', '-m', 'Initial fixture']);

  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => repository, allowInPlace: true, isolatedAutonomy: true,
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const reader = new ChangeReader(fixture.db, { stateDir: fixture.stateDir, limits, loadSecrets: async () => ({ TOKEN: 'sk-synthetic-secret' }) });
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Changes', assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: 'issue-changes' })).issue;
  const outcome = runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'work' });
  const runId = outcome.runId!;
  await runs.transition(fixture.workspace.id, runId, 'dispatched', { lease: 'lease' });
  const prepared = await workdirs.prepare(runs.get(fixture.workspace.id, runId)!);
  const inTree = (name: string) => path.join(prepared.actualPath, name);
  const list = async (): Promise<RunChanges> => reader.list(fixture.workspace.id, runId);
  const listed = async () => {
    const changes = await list();
    assert.ok(changes.available, JSON.stringify(changes));
    return changes;
  };
  const file = (name: string) => reader.file(fixture.workspace.id, runId, name);
  return { ...fixture, scratch, repository, runs, workdirs, reader, runId, prepared, inTree, list, listed, file };
}

test('committed, uncommitted and untracked changes are listed cumulatively and readable per file', async (t) => {
  const fixture = await setup(t);
  writeFileSync(fixture.inTree('committed.txt'), 'base\nagent commit\n');
  git(fixture.prepared.actualPath, ['add', 'committed.txt']);
  git(fixture.prepared.actualPath, ['commit', '-m', 'agent commit']);
  writeFileSync(fixture.inTree('tracked.txt'), 'one\nTWO with sk-synthetic-secret\n');
  rmSync(fixture.inTree('removed.txt'));
  git(fixture.prepared.actualPath, ['mv', 'moved.txt', 'renamed.txt']);
  writeFileSync(fixture.inTree('new [1].txt'), 'fresh\nlines\n');

  const changes = await fixture.listed();
  assert.deepEqual(changes.files.map((entry) => [entry.path, entry.status, entry.additions, entry.deletions]), [
    ['committed.txt', 'modified', 1, 0],
    ['new [1].txt', 'untracked', 2, 0],
    ['removed.txt', 'deleted', 0, 1],
    ['renamed.txt', 'renamed', 0, 0],
    ['tracked.txt', 'modified', 1, 1],
  ]);
  assert.equal(changes.files.find((entry) => entry.path === 'renamed.txt')?.oldPath, 'moved.txt');
  assert.deepEqual(changes.totals, { files: 5, additions: 4, deletions: 2 });
  assert.equal(changes.omittedFiles, 0);
  assert.equal(changes.branch, fixture.prepared.branch);

  assert.match((await fixture.file('committed.txt')).diff, /^\+agent commit$/m);
  assert.match((await fixture.file('new [1].txt')).diff, /^@@ -0,0 \+1,2 @@\n\+fresh\n\+lines$/m);
  assert.match((await fixture.file('renamed.txt')).diff, /rename from moved\.txt/);
  const redacted = await fixture.file('tracked.txt');
  assert.match(redacted.diff, /\[REDACTED\]/);
  assert.doesNotMatch(redacted.diff, /sk-synthetic-secret/);
});

test('binary and oversized content is flagged instead of shown, and long lists are capped', async (t) => {
  const fixture = await setup(t, { files: 3, fileBytes: 64, fileLines: 3 });
  writeFileSync(fixture.inTree('binary.bin'), Buffer.from([0, 1, 2, 3]));
  writeFileSync(fixture.inTree('big.txt'), 'x'.repeat(200));
  writeFileSync(fixture.inTree('long.txt'), '1\n2\n3\n4\n5\n');
  writeFileSync(fixture.inTree('tracked.txt'), `${'changed line\n'.repeat(40)}`);

  const changes = await fixture.listed();
  assert.equal(changes.files.length, 3);
  assert.equal(changes.omittedFiles, 1);
  assert.equal(changes.totals.files, 4);
  assert.deepEqual(await fixture.file('binary.bin'), { path: 'binary.bin', diff: '', truncated: false, binary: true });
  assert.deepEqual(await fixture.file('big.txt'), { path: 'big.txt', diff: '', truncated: true, binary: false });
  const long = await fixture.file('long.txt');
  assert.equal(long.truncated, true);
  assert.equal(long.diff.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++')).length, 3);
  assert.equal((await fixture.file('tracked.txt')).truncated, true);
});

test('only listed files can be read and symlinks never leave the worktree', posix, async (t) => {
  const fixture = await setup(t);
  const outside = path.join(fixture.scratch, 'outside');
  mkdirSync(outside);
  writeFileSync(path.join(outside, 'private.txt'), 'private content\n');
  symlinkSync(path.join(outside, 'private.txt'), fixture.inTree('link.txt'));
  symlinkSync(outside, fixture.inTree('linked-dir'));

  const changes = await fixture.listed();
  assert.deepEqual(changes.files.map((entry) => entry.path), ['link.txt', 'linked-dir']);
  for (const name of ['link.txt', 'linked-dir']) {
    const shown = await fixture.file(name);
    assert.equal(shown.note, 'symlink');
    assert.doesNotMatch(shown.diff, /private content/);
  }
  for (const name of ['../outside/private.txt', path.join(outside, 'private.txt'), 'linked-dir/private.txt', 'committed.txt', '.git']) {
    await assert.rejects(fixture.file(name), (cause: unknown) => (cause as { code?: string }).code === 'change_not_found', name);
  }
});

test('repository-configured diff programs and monitors are not executed', posix, async (t) => {
  const fixture = await setup(t);
  const marker = path.join(fixture.scratch, 'executed');
  const script = path.join(fixture.scratch, 'run.sh');
  writeFileSync(script, `#!/bin/sh\ntouch '${marker}'\n`);
  chmodSync(script, 0o755);
  for (const key of ['diff.external', 'core.fsmonitor', 'diff.probe.textconv', 'diff.probe.command']) git(fixture.repository, ['config', key, script]);
  writeFileSync(fixture.inTree('.gitattributes'), '*.txt diff=probe\n');
  writeFileSync(fixture.inTree('tracked.txt'), 'changed\n');

  await fixture.listed();
  assert.match((await fixture.file('tracked.txt')).diff, /^\+changed$/m);
  await fixture.workdirs.summarize(fixture.workspace.id, fixture.runId);
  assert.equal(existsSync(marker), false);
});

test('a replaced .git pointer makes the worktree unreadable instead of loading its configuration', posix, async (t) => {
  const fixture = await setup(t);
  const marker = path.join(fixture.scratch, 'executed');
  const planted = fixture.inTree('planted');
  git(fixture.prepared.actualPath, ['init', '--separate-git-dir', path.join(fixture.scratch, 'planted.git'), planted]);
  git(planted, ['config', 'filter.run.clean', `touch '${marker}'; cat`]);
  writeFileSync(fixture.inTree('.gitattributes'), '* filter=run\n');
  writeFileSync(fixture.inTree('tracked.txt'), 'changed\n');
  writeFileSync(fixture.inTree('.git'), `gitdir: ${path.join(fixture.scratch, 'planted.git')}\n`);
  writeFileSync(path.join(fixture.scratch, 'planted.git/objects/info/alternates'), `${path.join(fixture.repository, '.git/objects')}\n`);
  // Control: a plain `git diff` in this worktree does run the planted filter.
  git(fixture.prepared.actualPath, ['read-tree', fixture.prepared.baseCommit!]);
  spawnSync('git', ['-C', fixture.prepared.actualPath, 'diff', fixture.prepared.baseCommit!], { shell: false });
  assert.equal(existsSync(marker), true, 'the fixture must be able to execute without the guard');
  rmSync(marker);

  assert.deepEqual(await fixture.list(), { available: false, reason: 'workdir_missing', summary: null });
  await assert.rejects(fixture.file('tracked.txt'), (cause: unknown) => (cause as { code?: string }).code === 'changes_unavailable');
  await assert.rejects(fixture.workdirs.summarize(fixture.workspace.id, fixture.runId), (cause: unknown) => (cause as { code?: string }).code === 'workdir_missing');
  assert.equal(existsSync(marker), false);
});

test('unavailable changes say why and keep the recorded summary', async (t) => {
  const fixture = await setup(t);
  writeFileSync(fixture.inTree('tracked.txt'), 'changed\n');
  const summary = await fixture.workdirs.summarize(fixture.workspace.id, fixture.runId);
  rmSync(fixture.prepared.actualPath, { recursive: true, force: true });
  assert.deepEqual(await fixture.list(), { available: false, reason: 'workdir_missing', summary });

  fixture.raw.prepare(`UPDATE run_workdirs SET mode='in_place' WHERE run_id=?`).run(fixture.runId);
  assert.deepEqual(await fixture.list(), { available: false, reason: 'in_place', summary: null });
  fixture.raw.prepare('DELETE FROM run_workdirs WHERE run_id=?').run(fixture.runId);
  assert.deepEqual(await fixture.list(), { available: false, reason: 'not_prepared', summary: null });
  await assert.rejects(fixture.reader.list(fixture.workspace.id, crypto.randomUUID()), (cause: unknown) => (cause as { code?: string }).code === 'run_not_found');
});
