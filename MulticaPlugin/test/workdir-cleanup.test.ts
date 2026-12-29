import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WorkdirInventory } from '../src/host/agent/workdir-inventory.ts';
import { WorkdirService } from '../src/host/agent/workdir.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });
const posix = { skip: process.platform === 'win32' };

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

async function setup(t: TestContext, processState: 'alive' | 'dead' | 'unknown' = 'dead') {
  const scratch = mkdtempSync(path.join(TMP_ROOT, 'multica-cleanup-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const repository = path.join(scratch, 'repo');
  mkdirSync(repository);
  git(repository, ['init']);
  git(repository, ['config', 'user.email', 'multica-test@example.invalid']);
  git(repository, ['config', 'user.name', 'Multica Test']);
  writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
  git(repository, ['add', '.']);
  git(repository, ['commit', '-m', 'Initial fixture']);

  const fixture = createInboxFixture(t);
  const ws = fixture.workspace.id;
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => repository, allowInPlace: true, isolatedAutonomy: true,
  });
  const workdirs = new WorkdirService(fixture.db, { stateDir: fixture.stateDir, allowInPlace: true });
  const inventory = new WorkdirInventory(fixture.db, { stateDir: fixture.stateDir, processInspector: { inspect: async () => ({ state: processState, detail: 'synthetic' }) } });
  const make = async (title: string) => {
    const issue = (await fixture.issues.create(ws, { title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: `issue-${title}` })).issue;
    const dispatch = () => runs.dispatch({ workspaceId: ws, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: 'work' }).runId!;
    const runId = dispatch();
    await runs.transition(ws, runId, 'dispatched', { lease: crypto.randomUUID() });
    const prepared = await workdirs.prepare(runs.get(ws, runId)!);
    const finish = () => runs.finalize(ws, runId, { status: 'completed', output: 'done', processCleanupConfirmed: true });
    return { issue, runId, prepared, dispatch, finish };
  };
  const list = () => inventory.list(ws);
  const remove = (target: string, extra: { discardChanges?: boolean } = {}) => inventory.remove(ws, { path: target, ...extra });
  const code = (expected: string) => (cause: unknown) => (cause as { code?: string }).code === expected;
  return { ...fixture, ws, scratch, repository, runs, inventory, make, list, remove, code };
}

test('managed worktrees are listed with owner, branch, size and whether they hold uncommitted work', async (t) => {
  const fixture = await setup(t);
  const clean = await fixture.make('Clean');
  await clean.finish();
  const dirty = await fixture.make('Dirty');
  writeFileSync(path.join(dirty.prepared.actualPath, 'new.txt'), 'x'.repeat(5000));
  await dirty.finish();

  const { items } = await fixture.list();
  const by = (title: string) => items.find((item) => item.issueTitle === title)!;
  assert.equal(items.length, 2);
  assert.equal(by('Clean').state, 'clean');
  assert.equal(by('Dirty').state, 'dirty');
  assert.equal(by('Dirty').branch, dirty.prepared.branch);
  assert.equal(by('Dirty').agentName, 'Builder');
  assert.equal(by('Dirty').path, realpathSync(dirty.prepared.actualPath));
  assert.ok(by('Dirty').sizeBytes! >= by('Clean').sizeBytes! + 5000);
  assert.equal(by('Dirty').inUseBy.length, 0);
  assert.ok(by('Dirty').lastUsedAt);
});

test('removing a worktree keeps its branch and run record and the user\'s other worktrees', async (t) => {
  const fixture = await setup(t);
  const user = path.join(fixture.scratch, 'user-worktree');
  git(fixture.repository, ['worktree', 'add', '-b', 'mine', user]);
  // Temporarily missing, as on an unmounted drive: its registration must survive.
  const parked = path.join(fixture.scratch, 'parked');
  spawnSync('mv', [user, parked]);
  const run = await fixture.make('Remove me');
  await run.finish();

  await fixture.remove(run.prepared.actualPath);
  assert.equal(existsSync(run.prepared.actualPath), false);
  assert.match(git(fixture.repository, ['branch', '--list', run.prepared.branch!]), /multica\//);
  const registered = git(fixture.repository, ['worktree', 'list', '--porcelain']);
  assert.doesNotMatch(registered, new RegExp(run.runId));
  assert.match(registered, /branch refs\/heads\/mine/);
  assert.ok(fixture.runs.get(fixture.ws, run.runId));
  assert.equal((await fixture.list()).items.length, 0);
});

test('uncommitted work is only discarded when the caller says so', async (t) => {
  const fixture = await setup(t);
  const run = await fixture.make('Keep');
  writeFileSync(path.join(run.prepared.actualPath, 'tracked.txt'), 'changed\n');
  await run.finish();
  await assert.rejects(fixture.remove(run.prepared.actualPath), fixture.code('workdir_dirty'));
  assert.ok(existsSync(run.prepared.actualPath));
  await fixture.remove(run.prepared.actualPath, { discardChanges: true });
  assert.equal(existsSync(run.prepared.actualPath), false);
});

test('a worktree with queued or running work, or an unverified process, is not removed', async (t) => {
  const fixture = await setup(t, 'alive');
  const run = await fixture.make('Busy');
  await assert.rejects(fixture.remove(run.prepared.actualPath), fixture.code('workdir_in_use'));
  await run.finish();
  const next = run.dispatch();
  assert.deepEqual((await fixture.list()).items[0]!.inUseBy, [next]);
  await assert.rejects(fixture.remove(run.prepared.actualPath), fixture.code('workdir_in_use'));
  await fixture.runs.cancel(fixture.ws, next);
  fixture.raw.prepare('UPDATE runs SET process_cleanup_confirmed=0,pid=4242 WHERE id=?').run(run.runId);
  await assert.rejects(fixture.remove(run.prepared.actualPath), fixture.code('process_cleanup_unconfirmed'));
  assert.ok(existsSync(run.prepared.actualPath));
});

test('only worktrees under the managed root that this workspace recorded can be removed', posix, async (t) => {
  const fixture = await setup(t);
  const run = await fixture.make('Scoped');
  await run.finish();
  for (const target of [fixture.repository, fixture.scratch, path.join(fixture.stateDir, 'worktrees'), `${run.prepared.actualPath}/..`]) {
    await assert.rejects(fixture.remove(target), fixture.code('workdir_not_managed'), target);
  }
  // A recorded directory replaced by a link must not delete what the link points at.
  const victim = path.join(fixture.scratch, 'victim');
  mkdirSync(victim);
  writeFileSync(path.join(victim, 'precious.txt'), 'keep');
  rmSync(run.prepared.actualPath, { recursive: true, force: true });
  symlinkSync(victim, run.prepared.actualPath);
  await assert.rejects(fixture.remove(run.prepared.actualPath, { discardChanges: true }), fixture.code('workdir_not_managed'));
  assert.ok(existsSync(path.join(victim, 'precious.txt')));
});

test('a replaced .git pointer reads as unknown, and removal needs the discard flag', posix, async (t) => {
  const fixture = await setup(t);
  const run = await fixture.make('Tampered');
  writeFileSync(path.join(run.prepared.actualPath, '.git'), 'gitdir: /nowhere\n');
  await run.finish();
  assert.equal((await fixture.list()).items[0]!.state, 'unknown');
  await assert.rejects(fixture.remove(run.prepared.actualPath), fixture.code('workdir_dirty'));
  await fixture.remove(run.prepared.actualPath, { discardChanges: true });
  assert.doesNotMatch(git(fixture.repository, ['worktree', 'list', '--porcelain']), new RegExp(run.runId));
});

test('sizing gives up on request without failing the list', async (t) => {
  const fixture = await setup(t);
  const run = await fixture.make('Slow');
  await run.finish();
  const expired = new WorkdirInventory(fixture.db, { stateDir: fixture.stateDir, sizeTimeoutMs: 0 });
  assert.equal((await expired.list(fixture.ws)).items[0]!.sizeBytes, null);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(expired.list(fixture.ws, controller.signal), { name: 'AbortError' });
});

test('work that plain status output leaves out still counts as uncommitted', posix, async (t) => {
  const fixture = await setup(t);
  git(fixture.repository, ['config', 'status.showUntrackedFiles', 'no']);
  const untracked = await fixture.make('Hidden untracked');
  writeFileSync(path.join(untracked.prepared.actualPath, 'agent-work.ts'), 'precious\n');
  await untracked.finish();
  const flagged = await fixture.make('Assumed unchanged');
  git(flagged.prepared.actualPath, ['update-index', '--assume-unchanged', 'tracked.txt']);
  writeFileSync(path.join(flagged.prepared.actualPath, 'tracked.txt'), 'changed behind the flag\n');
  await flagged.finish();

  const states = Object.fromEntries((await fixture.list()).items.map((item) => [item.issueTitle, item.state]));
  assert.deepEqual(states, { 'Hidden untracked': 'dirty', 'Assumed unchanged': 'unknown' });
  await assert.rejects(fixture.remove(untracked.prepared.actualPath), fixture.code('workdir_dirty'));
  await assert.rejects(fixture.remove(flagged.prepared.actualPath), fixture.code('workdir_dirty'));
});

test('a worktree with a populated submodule is never removed as clean', posix, async (t) => {
  const fixture = await setup(t);
  const library = path.join(path.dirname(fixture.repository), 'library');
  mkdirSync(library);
  const identity = ['-c', 'user.email=multica-test@example.invalid', '-c', 'user.name=Multica Test'];
  git(library, ['init']);
  writeFileSync(path.join(library, 'lib.txt'), 'library\n');
  git(library, ['add', '.']);
  git(library, [...identity, 'commit', '-m', 'library']);
  git(fixture.repository, ['-c', 'protocol.file.allow=always', 'submodule', 'add', library, 'vendor']);
  git(fixture.repository, [...identity, 'commit', '-m', 'add submodule']);

  const untouched = await fixture.make('Submodule not initialised');
  await untouched.finish();
  const used = await fixture.make('Submodule committed');
  const worktree = used.prepared.actualPath;
  git(worktree, ['-c', 'protocol.file.allow=always', 'submodule', 'update', '--init']);
  writeFileSync(path.join(worktree, 'vendor', 'lib.txt'), 'committed inside the submodule\n');
  git(path.join(worktree, 'vendor'), [...identity, 'commit', '-am', 'submodule work']);
  git(worktree, [...identity, 'commit', '-am', 'bump submodule']);
  await used.finish();

  const states = Object.fromEntries((await fixture.list()).items.map((item) => [item.issueTitle, item.state]));
  assert.deepEqual(states, { 'Submodule not initialised': 'clean', 'Submodule committed': 'unknown' });
  await assert.rejects(fixture.remove(worktree), fixture.code('workdir_dirty'));
  assert.equal(existsSync(path.join(worktree, 'vendor', 'lib.txt')), true);
  await fixture.remove(worktree, { discardChanges: true });
  assert.equal(existsSync(worktree), false);
});
