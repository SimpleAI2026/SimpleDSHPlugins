import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { chmod, link, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createNovelLibrary } from '../src/host/novel/library.ts';
import { commitNovelState } from '../src/host/novel/commit.ts';
import { readNovelEditorFile, writeNovelEditorFile } from '../src/host/novel/files.ts';
import { createRun, writeRun } from '../src/host/novel/ledger.ts';
import { readNovelIndex } from '../src/host/novel/projection.ts';
import { verifyReviewFindings } from '../src/host/novel/review.ts';
import { scaffoldNovel } from '../src/host/novel/scaffold.ts';
import { validateNovelState } from '../src/host/novel/schema.ts';
import { readNovelState, readOutlineState, writeNovelState } from '../src/host/novel/store.ts';
import { novelTemplateDefaultInstruction, novelTemplateFiles } from '../src/host/novel/templates.ts';
import { MAX_NOVEL_COVER_BYTES } from '../src/shared/novel-cover.ts';
import { FIRST_CHAPTER_OUTLINE_PATH, NOVEL_TEMPLATE_IDS, NOVEL_TEMPLATE_VERSION } from '../src/shared/novel-template.ts';

const STYLE_TEMPLATE_ID = 'wuxia-jinyong';

async function setup(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'mycreator-novel-library-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, 'profile-a', 'novels');
  const index = join(directory, 'library-v2.json');
  const spaces = new Map();
  const envs = new Map();
  let nextSpaceSeq = 0;
  const attempts = [];
  const registry = {
    get: (id) => spaces.get(id),
    environments: {
      mainDirectory: (envId) => {
        const env = envs.get(envId);
        if (!env) throw Object.assign(new Error(`unknown environment ${envId}`), { code: 'ENVIRONMENT_UNKNOWN' });
        return env.resources[0].path;
      },
      get: (envId) => envs.get(envId),
    },
    async resolveByPath(path) {
      const canonical = await realpath(path);
      return [...spaces.values()].find((workspace) => envs.get(workspace.defaultEnvironmentId)?.resources[0]?.path === canonical);
    },
    async delete(id) {
      const workspace = spaces.get(id);
      if (!workspace) return false;
      spaces.delete(id);
      envs.delete(workspace.defaultEnvironmentId);
      return true;
    },
  };
  async function register(path) {
    const real = await realpath(path);
    let workspace = await registry.resolveByPath(real);
    const created = !workspace;
    if (!workspace) {
      const id = `workspace-${++nextSpaceSeq}`;
      const defaultEnvironmentId = `env-${id}`;
      workspace = { id, defaultEnvironmentId, title: id, sessionIds: [] };
      spaces.set(id, workspace);
      envs.set(defaultEnvironmentId, { resources: [{ kind: 'dir', path: real }] });
    }
    const mainDir = envs.get(workspace.defaultEnvironmentId).resources[0].path;
    return { workspace: { workspaceId: workspace.id, defaultEnvironmentId: workspace.defaultEnvironmentId, path: mainDir }, created };
  }
  const controller = { async create(args) { attempts.push(args.path); return register(args.path); } };
  const build = (overrides = {}) => createNovelLibrary({ directory, workspaceRegistry: () => registry, workspaceController: () => controller, ...overrides });
  const library = build();
  async function select(novelId, title = novelId) {
    const path = join(root, novelId);
    await mkdir(path);
    return { novelId, title, path, confirm: true };
  }
  return { root, directory, index, spaces, envs, attempts, registry, controller, register, build, library, select };
}

async function mockedFs(method, hook, fn) {
  const original = fs[method];
  fs[method] = (...args) => hook(original, ...args);
  syncBuiltinESMExports();
  try { return await fn(); } finally {
    fs[method] = original;
    syncBuiltinESMExports();
  }
}

function diskError() { return Object.assign(new Error('simulated disk write failure'), { code: 'EIO' }); }

test('书库仅发布登记作品，重启和不同 profile 隔离；已失联作品不伪装成空书', async (t) => {
  const { root, index, spaces, envs, register, build, library, select } = await setup(t);
  const old = await select('old', '旧小说');
  scaffoldNovel(old.path, { title: old.title });
  await register(old.path);
  assert.deepEqual(await library.list(), []);
  assert.equal(await library.findByPath(old.path), null);

  const a = await select('novel-a', '第一本书');
  const b = await select('novel-b', '第二本书');
  const wa = await library.create(a);
  const wb = await library.create(b);
  assert.deepEqual({ ...wa, createdAt: '<time>' }, { novelId: 'novel-a', title: a.title, workspaceId: wa.workspaceId, createdAt: '<time>', available: true, hasCover: false, chapterCount: 0, totalWords: 0 });
  assert.notEqual(wa.workspaceId, wb.workspaceId);
  assert.equal((await build().resolve(a.novelId)).path, a.path);
  assert.equal((await build().findByPath(b.path)).novelId, b.novelId);
  assert.deepEqual((await build().list()).map(({ novelId }) => novelId).sort(), [a.novelId, b.novelId]);
  assert.deepEqual(await build({ directory: join(root, 'profile-b', 'novels') }).list(), []);
  assert.deepEqual((await readdir(a.path)).sort(), ['.novel', '大纲', '设定', '追踪'].sort());
  assert.deepEqual(await library.read(a.novelId), { chapters: [] });

  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    await chmod(a.path, 0o500);
    try {
      await assert.rejects(build().resolve(a.novelId, { write: true }), { code: 'novel_directory_inaccessible' });
      await chmod(a.path, 0o000);
      const unavailable = (await build().list()).find((work) => work.novelId === a.novelId);
      assert.equal(unavailable.error.code, 'novel_directory_inaccessible');
    } finally { await chmod(a.path, 0o700); }
  }
  const originallyBound = spaces.get(wb.workspaceId);
  const envOfB = envs.get(originallyBound.defaultEnvironmentId);
  const savedMain = envOfB.resources[0].path;
  envOfB.resources[0].path = join(root, 'no-such-folder');
  await assert.rejects(build().resolve(b.novelId), { code: 'novel_workspace_mismatch' });
  envOfB.resources[0].path = savedMain;
  spaces.delete(wb.workspaceId);
  const [moved, missing] = await Promise.all([
    rename(a.path, `${a.path}-moved`),
    assert.rejects(build().resolve(b.novelId), { code: 'novel_workspace_missing' }),
  ]);
  assert.equal(moved, undefined);
  assert.equal(missing, undefined);
  const cards = new Map((await build().list()).map((work) => [work.novelId, work]));
  assert.equal(cards.get(a.novelId).error.code, 'novel_directory_missing');
  assert.equal(cards.get(b.novelId).error.code, 'novel_workspace_missing');
  for (const card of cards.values()) {
    assert.equal(card.available, false);
    assert.equal(card.chapterCount, undefined);
  }
  await mkdir(a.path);
  await assert.rejects(build().resolve(a.novelId), { code: 'novel_directory_changed' });
  await writeFile(index, '{broken', 'utf8');
  await assert.rejects(build().list(), { code: 'novel_library_unreadable' });
});

test('空间主目录以 environments.mainDirectory 为准，忽略实体 path 干扰并区分环境缺失', async (t) => {
  const { root, spaces, envs, registry, build, library, select } = await setup(t);
  const input = await select('env-primary', '以环境为准的书');
  const created = await library.create(input);
  assert.equal(created.available, true);
  const entity = spaces.get(created.workspaceId);
  assert.equal('path' in entity, false, '真实 WorkspaceEntity 不含 path 字段');

  entity.path = join(root, 'decoy-wrong-folder');
  assert.equal((await library.resolve(input.novelId)).path, input.path, '实体上的 path 干扰字段不得覆盖默认环境主目录');
  delete entity.path;

  const otherDir = join(root, 'other-real-dir');
  await mkdir(otherDir);
  const envRecord = envs.get(entity.defaultEnvironmentId);
  const saved = envRecord.resources[0].path;
  envRecord.resources[0].path = otherDir;
  await assert.rejects(library.resolve(input.novelId), { code: 'novel_workspace_mismatch' });
  assert.equal((await library.list())[0].error.code, 'novel_workspace_mismatch');
  envRecord.resources[0].path = saved;
  assert.equal(registry.environments.mainDirectory(entity.defaultEnvironmentId), input.path);

  envs.delete(entity.defaultEnvironmentId);
  await assert.rejects(library.resolve(input.novelId), { code: 'novel_workspace_missing' });
  assert.equal((await library.list())[0].available, false);

  envs.set(entity.defaultEnvironmentId, envRecord);
  const offlineRegistry = {
    get: (id) => spaces.get(id),
    environments: { mainDirectory: () => { throw new Error('environment store offline'); } },
    resolveByPath: (path) => registry.resolveByPath(path),
  };
  await assert.rejects(build({ workspaceRegistry: () => offlineRegistry }).resolve(input.novelId), { code: 'novel_workspace_unavailable' });
  assert.equal((await library.resolve(input.novelId)).path, input.path);
});

test('取消、非法参数、既有空间、非空目录和缺服务均不创建作品', async (t) => {
  const { index, build, library, select, attempts, register } = await setup(t);
  const empty = await select('new-book', '新书');
  await assert.rejects(library.create({ ...empty, confirm: false }), { code: 'novel_create_confirmation_required' });
  await assert.rejects(library.create({ ...empty, path: 'relative' }), { code: 'novel_create_invalid' });
  await assert.rejects(library.create({ ...empty, novelId: '../anything' }), { code: 'novel_create_invalid' });
  await assert.rejects(library.create({ ...empty, title: ' ' }), { code: 'novel_create_invalid' });
  await assert.rejects(library.create(empty, AbortSignal.abort()), { name: 'AbortError' });
  await assert.rejects(build({ workspaceController: () => undefined }).create(empty), { code: 'novel_workspace_unavailable' });
  await assert.rejects(build({ workspaceRegistry: () => undefined }).create(empty), { code: 'novel_workspace_unavailable' });
  const occupied = await select('occupied-book');
  await register(occupied.path);
  await assert.rejects(library.create(occupied), { code: 'novel_workspace_occupied' });
  const nonEmpty = await select('nonempty-book');
  await writeFile(join(nonEmpty.path, '.author-notes'), '不覆盖');
  await assert.rejects(library.create(nonEmpty), { code: 'novel_directory_not_empty' });
  await assert.rejects(stat(index), { code: 'ENOENT' });
  assert.deepEqual(attempts, []);
  assert.deepEqual(await readdir(empty.path), []);
  assert.deepEqual(await readdir(occupied.path), []);
  assert.equal(await readFile(join(nonEmpty.path, '.author-notes'), 'utf8'), '不覆盖');
});

test('目录重叠区分已登记作品与未完成记录，非空优先于空间占用且不误判非空', async (t) => {
  const { root, spaces, register, library, select } = await setup(t);
  const readyInput = await select('overlap-ready', '已上架的书');
  await library.create(readyInput);
  const readyNested = join(readyInput.path, 'inner');
  await mkdir(readyNested);
  await assert.rejects(library.create({ novelId: 'overlap-other', title: '别的书', path: readyNested, confirm: true }), (error) => {
    assert.equal(error.code, 'novel_directory_overlap');
    assert.equal(error.details?.conflictKind, 'work');
    assert.match(error.message, /已上架的书/);
    return true;
  });

  const nonEmptyOccupied = await select('nonempty-occupied', '非空已占用');
  await writeFile(join(nonEmptyOccupied.path, '.author-notes'), 'keep');
  await register(nonEmptyOccupied.path);
  await assert.rejects(library.create(nonEmptyOccupied), { code: 'novel_directory_not_empty' });
  assert.equal(await readFile(join(nonEmptyOccupied.path, '.author-notes'), 'utf8'), 'keep');

  const dotBook = await select('dot-active-book');
  await writeFile(join(dotBook.path, '.active-book'), 'book');
  await assert.rejects(library.create(dotBook), { code: 'novel_directory_not_empty' });

  const parentWrap = join(root, 'wrap-pending');
  await mkdir(parentWrap);
  const stuckPath = join(parentWrap, 'stuck-dir');
  await mkdir(stuckPath);
  let failOnce = true;
  await mockedFs('mkdirSync', (original, target, ...rest) => {
    if (failOnce && String(target).startsWith(`${stuckPath}/`)) {
      failOnce = false;
      throw diskError();
    }
    return original(target, ...rest);
  }, () => assert.rejects(
    library.create({ novelId: 'stuck-1', title: '卡死草稿', path: stuckPath, confirm: true }),
    { code: 'novel_scaffold_write_failed' },
  ));
  assert.equal(spaces.size, 3, 'ready 与 stuck 共两个书空间，加上手动 register 的非空占用空间共 3 个');

  await assert.rejects(library.create({ novelId: 'new-title-id', title: '换个书名', path: stuckPath, confirm: true }), (error) => {
    assert.equal(error.code, 'novel_directory_overlap');
    assert.equal(error.details?.conflictKind, 'pending');
    assert.match(error.message, /卡死草稿/);
    assert.match(error.message, /清理/);
    return true;
  });
  await assert.rejects(library.create({ novelId: 'parent-id', title: '父目录', path: parentWrap, confirm: true }), (error) => {
    assert.equal(error.code, 'novel_directory_overlap');
    assert.equal(error.details?.conflictKind, 'pending');
    return true;
  });
});

test('目录中的 .DS_Store 不算非空、不参与骨架归属且不被改动', async (t) => {
  const { library, select } = await setup(t);
  const input = await select('with-dsstore', '带 DS_Store 的书');
  const dsPath = join(input.path, '.DS_Store');
  await writeFile(dsPath, 'finder-metadata');
  const nestedDs = join(input.path, '设定', '.DS_Store');
  await mockedFs('mkdirSync', (original, target, ...rest) => {
    const result = original(target, ...rest);
    if (String(target) === join(input.path, '设定')) fs.writeFileSync(nestedDs, 'nested-ds');
    return result;
  }, async () => {
    const work = await library.create(input);
    assert.equal(work.available, true);
  });
  assert.equal(await readFile(dsPath, 'utf8'), 'finder-metadata');
  assert.equal(await readFile(nestedDs, 'utf8'), 'nested-ds');
  const again = await library.create(input);
  assert.equal(again.novelId, input.novelId);
});

async function makeStuckPending(t, select, library, novelId, title) {
  const input = await select(novelId, title);
  let failOnce = true;
  await mockedFs('mkdirSync', (original, target, ...rest) => {
    if (failOnce && String(target).startsWith(`${input.path}/`)) {
      failOnce = false;
      throw diskError();
    }
    return original(target, ...rest);
  }, () => assert.rejects(library.create(input), { code: 'novel_scaffold_write_failed' }));
  return input;
}

test('目录预检与正式创建同规则且零副作用，半成品回执续作不被误报非空', async (t) => {
  const { index, spaces, root, register, build, library, select } = await setup(t);
  const fresh = await select('pre-fresh');
  assert.deepEqual(await library.validateDirectory({ path: fresh.path }), { valid: true, canonicalPath: fresh.path });
  await assert.rejects(stat(index), { code: 'ENOENT' });
  assert.deepEqual(await readdir(fresh.path), []);
  assert.equal(spaces.size, 0);

  const ready = await library.create(await select('pre-ready', '已存在书'));
  const readySub = join((await library.resolve(ready.novelId)).path, 'sub');
  await mkdir(readySub);
  const nonEmpty = await select('pre-nonempty');
  await writeFile(join(nonEmpty.path, 'note.txt'), 'hi');
  const occupied = await select('pre-occupied');
  await register(occupied.path);
  const missing = join(root, 'missing-not-created');
  assert.deepEqual(await library.validateDirectory({ path: 'relative' }), {
    valid: false, code: 'novel_create_invalid', message: '请填写有效书名并选择小说专用空文件夹。',
  });
  assert.equal((await library.validateDirectory({ path: nonEmpty.path })).code, 'novel_directory_not_empty');
  const overlapWork = await library.validateDirectory({ path: readySub });
  assert.equal(overlapWork.valid, false);
  assert.equal(overlapWork.code, 'novel_directory_overlap');
  assert.equal(overlapWork.conflictKind, 'work');
  assert.equal((await library.validateDirectory({ path: occupied.path })).code, 'novel_workspace_occupied');
  assert.equal((await library.validateDirectory({ path: missing })).code, 'novel_directory_missing');

  const stuck = await makeStuckPending(t, select, library, 'pre-stuck', '残留意图');
  const overlapPending = await library.validateDirectory({ path: stuck.path });
  assert.deepEqual({ valid: overlapPending.valid, code: overlapPending.code, conflictKind: overlapPending.conflictKind }, {
    valid: false, code: 'novel_directory_overlap', conflictKind: 'pending',
  });

  const partialInput = await select('pre-partial');
  const failedFile = join(partialInput.path, '大纲/细纲_第001章.md');
  await mockedFs('openSync', (original, path, ...args) => {
    if (path === failedFile && args[0] === 'wx') throw diskError();
    return original(path, ...args);
  }, () => assert.rejects(library.create(partialInput), { code: 'novel_scaffold_write_failed' }));
  const partialRetry = await library.validateDirectory({ path: partialInput.path, novelId: partialInput.novelId });
  assert.equal(partialRetry.valid, true, '同一 novelId 续作部分骨架时预检应通过而非误报非空');
  assert.equal((await library.validateDirectory({ path: partialInput.path, novelId: 'different-id' })).valid, false);
  assert.equal((await build().list()).length, 1);
});

test('放弃未完成记录安全清理无会话空壳空间、保留目录文件并支持原地重建', async (t) => {
  const { index, spaces, envs, library, select } = await setup(t);
  const stuckA = await makeStuckPending(t, select, library, 'discard-a', '卡死甲');
  const stuckB = await makeStuckPending(t, select, library, 'discard-b', '卡死乙');
  const listBefore = await library.pendingList();
  assert.deepEqual(listBefore.map((item) => item.novelId).sort(), [stuckA.novelId, stuckB.novelId].sort());
  for (const item of listBefore) {
    for (const forbidden of ['receipts', 'rootId', 'workspaceId']) assert.equal(Object.hasOwn(item, forbidden), false);
    assert.equal(typeof item.title, 'string');
    assert.equal(typeof item.path, 'string');
  }

  const rawA = JSON.parse(await readFile(index, 'utf8')).entries.find((item) => item.novelId === stuckA.novelId);
  const wsAId = rawA.workspaceId;
  assert.ok(spaces.has(wsAId));
  const envAId = spaces.get(wsAId).defaultEnvironmentId;
  assert.deepEqual(await readdir(stuckA.path), []);

  await assert.rejects(library.discardPending({ novelId: stuckA.novelId, confirm: false }), { code: 'novel_delete_confirmation_required' });
  await assert.rejects(library.discardPending({ novelId: '../bad', confirm: true }), { code: 'novel_id_invalid' });
  assert.equal((await library.pendingList()).length, 2);
  assert.ok(spaces.has(wsAId));

  assert.deepEqual(await library.discardPending({ novelId: stuckA.novelId, confirm: true }), { novelId: stuckA.novelId, workspaceRemoved: true });
  assert.equal(spaces.has(wsAId), false, '无会话空壳 DSH 空间登记被注销');
  assert.equal(envs.has(envAId), false, '对应空环境记录一并清理');
  assert.deepEqual(await readdir(stuckA.path), [], '磁盘目录保留且仍为空');
  assert.deepEqual((await library.pendingList()).map((item) => item.novelId), [stuckB.novelId]);

  const recreated = await library.create({ novelId: 'brand-new-id', title: '原地新书名', path: stuckA.path, confirm: true });
  assert.equal(recreated.chapterCount, 0);
  assert.equal(recreated.title, '原地新书名');

  const rawB = JSON.parse(await readFile(index, 'utf8')).entries.find((item) => item.novelId === stuckB.novelId);
  spaces.get(rawB.workspaceId).sessionIds.push('user-session-kept');
  assert.deepEqual(await library.discardPending({ novelId: stuckB.novelId, confirm: true }), {
    novelId: stuckB.novelId, workspaceRemoved: false, workspaceKeptReason: 'has_sessions',
  });
  assert.ok(spaces.has(rawB.workspaceId), '有会话的空间不被注销');
  assert.deepEqual(spaces.get(rawB.workspaceId).sessionIds, ['user-session-kept']);
  assert.deepEqual(await library.pendingList(), []);
  assert.deepEqual(await readdir(stuckB.path), []);
  await assert.rejects(library.create({ novelId: 'after-keep', title: '仍占用', path: stuckB.path, confirm: true }), { code: 'novel_workspace_occupied' });
});

test('放弃记录在路径不符/不支持注销时不删空间，未确认/已上架拒绝，注销失败可重试', async (t) => {
  const { index, spaces, envs, root, registry, build, library, select } = await setup(t);

  const mismatch = await makeStuckPending(t, select, library, 'discard-mismatch', '路径不符');
  const rawM = JSON.parse(await readFile(index, 'utf8')).entries.find((item) => item.novelId === mismatch.novelId);
  const envMId = spaces.get(rawM.workspaceId).defaultEnvironmentId;
  const otherDir = join(root, 'other-env-target');
  await mkdir(otherDir);
  envs.get(envMId).resources[0].path = otherDir;
  assert.deepEqual(await library.discardPending({ novelId: mismatch.novelId, confirm: true }), {
    novelId: mismatch.novelId, workspaceRemoved: false, workspaceKeptReason: 'path_mismatch',
  });
  assert.ok(spaces.has(rawM.workspaceId));
  assert.ok(envs.has(envMId));

  const unsupported = await makeStuckPending(t, select, library, 'discard-no-del', '不支持注销');
  const rawU = JSON.parse(await readFile(index, 'utf8')).entries.find((item) => item.novelId === unsupported.novelId);
  const noDeleteRegistry = { ...registry, delete: undefined };
  const libNoDelete = build({ workspaceRegistry: () => noDeleteRegistry });
  assert.deepEqual(await libNoDelete.discardPending({ novelId: unsupported.novelId, confirm: true }), {
    novelId: unsupported.novelId, workspaceRemoved: false, workspaceKeptReason: 'unsupported',
  });
  assert.ok(spaces.has(rawU.workspaceId));

  const ready = await library.create(await select('discard-ready'));
  const beforeReady = await readFile(index, 'utf8');
  await assert.rejects(library.discardPending({ novelId: ready.novelId, confirm: true }), { code: 'novel_not_found' });
  await assert.rejects(library.discardPending({ novelId: 'does-not-exist', confirm: true }), { code: 'novel_not_found' });
  assert.equal(await readFile(index, 'utf8'), beforeReady);
  assert.equal((await library.list()).length, 1);

  const flakyTarget = await makeStuckPending(t, select, library, 'discard-flaky', '注销重试');
  const rawF = JSON.parse(await readFile(index, 'utf8')).entries.find((item) => item.novelId === flakyTarget.novelId);
  const patched = JSON.parse(beforeReady);
  patched.templateTargets = { 'wuxia-jinyong': rawF.novelId };
  patched.entries = JSON.parse(await readFile(index, 'utf8')).entries;
  await writeFile(index, `${JSON.stringify(patched, null, 2)}\n`, 'utf8');

  let failDelete = true;
  const flakyRegistry = {
    ...registry,
    async delete(id) {
      if (failDelete) { failDelete = false; throw new Error('storage locked'); }
      return registry.delete(id);
    },
  };
  const flakyLib = build({ workspaceRegistry: () => flakyRegistry });
  await assert.rejects(flakyLib.discardPending({ novelId: rawF.novelId, confirm: true }), { code: 'novel_pending_discard_failed' });
  assert.ok((await flakyLib.pendingList()).some((item) => item.novelId === rawF.novelId), '注销失败时插件 pending 记录保留');
  assert.ok(spaces.has(rawF.workspaceId));

  const retried = await flakyLib.discardPending({ novelId: rawF.novelId, confirm: true });
  assert.deepEqual(retried, { novelId: rawF.novelId, workspaceRemoved: true });
  assert.equal(spaces.has(rawF.workspaceId), false);
  const after = JSON.parse(await readFile(index, 'utf8'));
  assert.equal(after.entries.some((item) => item.novelId === rawF.novelId), false);
  assert.equal(after.templateTargets, undefined, '指向被放弃记录的 templateTargets 引用被清理');
});

test('模板目录为只读内置白名单，未确认或非法模板不发起空间、模型或文件操作', async (t) => {
  const { build, library, index, select, attempts, spaces } = await setup(t);
  const noServices = build({
    workspaceRegistry: () => assert.fail('template lookup must not use DSH workspace services'),
    workspaceController: () => assert.fail('template lookup must not create a DSH workspace or session'),
  });
  assert.deepEqual(noServices.templates().map(({ id }) => id), [...NOVEL_TEMPLATE_IDS]);
  for (const option of noServices.templates()) {
    assert.equal(option.version, NOVEL_TEMPLATE_VERSION);
    assert.deepEqual(Object.keys(option).sort(), ['descriptionKey', 'id', 'labelKey', 'structureKey', 'version']);
  }
  const input = await select('unconfirmed-template');
  await assert.rejects(noServices.create({ ...input, templateId: STYLE_TEMPLATE_ID, confirm: false }), { code: 'novel_create_confirmation_required' });
  for (const templateId of ['../outside.md', 'https://example.com/novel', 'constructor', '', null, { body: '外部种子' }]) {
    await assert.rejects(noServices.create({ ...input, templateId }), { code: 'novel_template_invalid' });
  }
  await assert.rejects(noServices.create({ ...input, templateId: STYLE_TEMPLATE_ID, templateVersion: 1 }), { code: 'novel_template_invalid' });
  assert.deepEqual(await library.list(), []);
  await assert.rejects(stat(index), { code: 'ENOENT' });
  assert.deepEqual(await readdir(input.path), []);
  assert.deepEqual(attempts, []);
  assert.equal(spaces.size, 0);
});

test('题材模板种子通过既有首章门槛、可编辑且不预写故事进度，空白作品不带模板标识', async (t) => {
  const { library, build, select, attempts, spaces } = await setup(t);
  const templateId = STYLE_TEMPLATE_ID;
  const templateVersion = NOVEL_TEMPLATE_VERSION;
  const metadata = { templateId, templateVersion };
  const input = { ...await select('wuxia-ready', '汛后有路'), templateId };
  const [created, duplicate] = await Promise.all([library.create(input), library.create(input)]);
  assert.deepEqual(created, duplicate);
  assert.deepEqual(attempts, [input.path]);
  assert.deepEqual(spaces.get(created.workspaceId).sessionIds, []);
  assert.deepEqual({ templateId: created.templateId, templateVersion: created.templateVersion }, metadata);
  assert.equal(created.chapterCount, 0);
  assert.equal(created.totalWords, 0);
  assert.deepEqual(await library.read(input.novelId), { chapters: [] });
  assert.deepEqual(await build().list(), [created]);
  const bound = await build().resolve(input.novelId);
  assert.deepEqual(bound, { novelId: input.novelId, title: input.title, path: input.path, workspaceId: created.workspaceId, createdAt: created.createdAt, ...metadata });
  assert.deepEqual(await build().findByPath(input.path), bound);

  const state = readNovelState(input.path);
  assert.equal(validateNovelState(state).ok, true);
  assert.equal(state.book.title, input.title);
  assert.equal(state.state_revision, 0);
  assert.equal(state.last_chapter, 0);
  assert.deepEqual(state.chapter_summaries, []);
  assert.deepEqual(state.foreshadows, []);
  assert.deepEqual(state.timeline_events, []);
  assert.deepEqual(state.character_snapshots, {});
  assert.deepEqual(readNovelIndex(input.path).chapters, []);
  assert.equal(readNovelIndex(input.path).totalWords, 0);
  assert.deepEqual((await readdir(input.path)).sort(), ['.novel', '大纲', '设定', '追踪'].sort());

  const files = novelTemplateFiles(input.title, templateId, templateVersion);
  assert.deepEqual(files.map(([file]) => file).sort(), [FIRST_CHAPTER_OUTLINE_PATH, '大纲/总纲.md', '设定/人物卡.md', '设定/世界观.md', '设定/文风基准.md'].sort());
  const outline = readOutlineState(input.path, 1);
  assert.equal(outline.ready, true);
  assert.equal(outline.path, FIRST_CHAPTER_OUTLINE_PATH);
  assert.deepEqual(outline.candidates, [FIRST_CHAPTER_OUTLINE_PATH]);
  assert.equal(readOutlineState(input.path, 2).reason, 'missing');
  const brief = (await readNovelEditorFile(bound.path, FIRST_CHAPTER_OUTLINE_PATH)).content;
  assert.match(brief, /^# 第1章 细纲/mu);
  for (const field of ['本章目标', '主要冲突', '关键事件', '结尾钩子']) {
    const lines = [...brief.matchAll(new RegExp(`^- ${field}：(.+)$`, 'gmu'))];
    assert.equal(lines.length, 1, field);
    assert.ok(lines[0][1].match(/\p{L}/gu).length >= 30, `substantive seed section: ${field}`);
  }
  const instruction = novelTemplateDefaultInstruction(templateId, templateVersion);
  const material = [instruction, ...files.map(([, text]) => text)].join('\n');
  assert.match(material, /韩砚秋/u);
  assert.match(material, /邮袋/u);
  assert.doesNotMatch(material, /射雕英雄传|金庸|郭靖|黄蓉|杨康|洪七公|黄药师|江南七怪|桃花岛|华山论剑|九阴真经|降龙十八掌|!\[|https?:\/\//u);
  assert.match(instruction, /已保存的本章细纲.*已提交正文/u);
  for (const [file, original] of files) {
    assert.equal((await readNovelEditorFile(bound.path, file)).content, original);
    writeNovelEditorFile(bound.path, file, `${original}\n作者追加创作笔记。\n`);
  }
  assert.deepEqual(await library.create(input), created, 'a published retry returns the work and does not rebuild its edited seed');
  assert.match(await readFile(join(input.path, FIRST_CHAPTER_OUTLINE_PATH), 'utf8'), /作者追加创作笔记。/u);

  const blank = await select('wuxia-blank', '另一部书');
  const blankWork = await library.create(blank);
  assert.equal(Object.hasOwn(blankWork, 'templateId'), false);
  assert.equal(Object.hasOwn(await library.resolve(blank.novelId), 'templateVersion'), false);
  assert.equal(readOutlineState(blank.path, 1).ready, false);
  await assert.rejects(library.create({ ...blank, templateId }), { code: 'novel_create_id_conflict' });
  await assert.rejects(library.create({ ...input, templateId: undefined }), { code: 'novel_create_id_conflict' });
});

test('模板创建重启后使用已钉版本，保留旧版字节，不覆盖未知归属的内容或回退到现版本', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { index, build, library, select, attempts } = await setup(t);
  // A future catalog update should leave the earlier seed untouched for pending v1 intents.
  const v1 = JSON.stringify([novelTemplateFiles('汛后有路', templateId, 1), novelTemplateDefaultInstruction(templateId, 1)]);
  assert.equal(createHash('sha256').update(v1).digest('hex'), '9b3247ba03fc9360bfcfdb0c5585a6727318ed3b262cec7d7164d802a457b7bf');
  const pending = { ...await select('wuxia-partial'), templateId };
  const conflict = { ...await select('wuxia-conflict'), templateId };
  for (const input of [pending, conflict]) {
    const failedFile = join(input.path, FIRST_CHAPTER_OUTLINE_PATH);
    await mockedFs('openSync', (original, path, ...args) => {
      if (path === failedFile && args[0] === 'wx') throw diskError();
      return original(path, ...args);
    }, () => assert.rejects(library.create(input), { code: 'novel_scaffold_write_failed' }));
  }
  const saved = JSON.parse(await readFile(index, 'utf8')).entries.find((entry) => entry.novelId === pending.novelId);
  assert.equal(saved.stage, 'pending');
  assert.equal(saved.templateId, templateId);
  assert.equal(saved.templateVersion, NOVEL_TEMPLATE_VERSION);
  const [master, initialText] = novelTemplateFiles(pending.title, saved.templateId, saved.templateVersion)[0];
  assert.equal(await readFile(join(pending.path, master), 'utf8'), initialText);
  assert.deepEqual(await library.list(), []);
  await assert.rejects(library.templateTarget(templateId), { code: 'novel_template_initialization_pending' });
  await assert.rejects(build().create({ ...pending, templateId: undefined }), { code: 'novel_create_id_conflict' });
  const resumed = await build().create(pending);
  assert.equal(resumed.templateVersion, saved.templateVersion);
  assert.equal(resumed.chapterCount, 0);
  assert.equal(attempts.filter((path) => path === pending.path).length, 1);
  assert.equal(await readFile(join(pending.path, master), 'utf8'), initialText);

  const conflictingFile = join(conflict.path, master);
  await writeFile(conflictingFile, '作者自行编辑的总纲。');
  await assert.rejects(build().create(conflict), { code: 'novel_creation_ownership_unknown' });
  assert.equal(await readFile(conflictingFile, 'utf8'), '作者自行编辑的总纲。');
  assert.equal(await library.findByPath(conflict.path), null);

  // Simulate retrying a pinned intent under a build that cannot serve its version.
  const lost = { ...await select('wuxia-version-missing'), templateId };
  const unavailable = build({ workspaceController: () => ({ async create() { throw new Error('temporary DSH failure'); } }) });
  await assert.rejects(unavailable.create(lost), { code: 'novel_workspace_create_failed' });
  const registry = JSON.parse(await readFile(index, 'utf8'));
  registry.entries.find((entry) => entry.novelId === lost.novelId).templateVersion = Number.MAX_SAFE_INTEGER;
  await writeFile(index, JSON.stringify(registry));
  await assert.rejects(build().create(lost), { code: 'novel_template_version_unavailable' });
  assert.deepEqual(await readdir(lost.path), []);
  assert.ok(!attempts.includes(lost.path));
  assert.equal(novelTemplateDefaultInstruction(templateId, Number.MAX_SAFE_INTEGER), undefined);
});

test('模板首次确认按 profile 串行化，不写入未经确认的目录，精确重放只得到一本书', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { index, build, library, select, controller, attempts, spaces } = await setup(t);
  const input = { ...await select('launch-initial', '首部武侠'), templateId, templateLaunch: true };
  const other = { ...await select('launch-rival', '另一位作者选的书名'), templateId, templateLaunch: true };
  const noServices = build({
    workspaceRegistry: () => assert.fail('empty template lookup must not query DSH workspaces'),
    workspaceController: () => assert.fail('unconfirmed template launch must not create a workspace'),
  });
  assert.deepEqual(await noServices.templateTarget(templateId), { state: 'empty' });
  await assert.rejects(noServices.create({ ...input, confirm: false }), { code: 'novel_create_confirmation_required' });
  await assert.rejects(noServices.create({ ...input, templateId: undefined }), { code: 'novel_template_invalid' });
  await assert.rejects(noServices.create({ ...input, templateLaunch: 'true' }), { code: 'novel_template_invalid' });
  await assert.rejects(noServices.create({ ...input, templateVersion: 1 }), { code: 'novel_template_invalid' });
  await assert.rejects(noServices.create(input, AbortSignal.abort()), { name: 'AbortError' });
  await assert.rejects(stat(index), { code: 'ENOENT' });
  assert.deepEqual(await readdir(input.path), []);

  const started = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const firstPage = build({ workspaceController: () => ({ async create(args) { started.resolve(); await resume.promise; return controller.create(args); } }) });
  const first = firstPage.create(input);
  await started.promise;
  const identical = library.create(input);
  const competing = assert.rejects(library.create(other), { code: 'novel_template_work_exists' });
  try {
    assert.deepEqual(await library.templateTarget(templateId), { state: 'empty', pending: true });
    assert.deepEqual(await library.list(), []);
    const pending = JSON.parse(await readFile(index, 'utf8'));
    assert.equal(pending.entries[0].stage, 'pending');
    assert.equal(pending.templateTargets, undefined);
  } finally { resume.resolve(); }
  const [created, duplicate] = await Promise.all([first, identical, competing]);
  assert.deepEqual(created, duplicate);
  assert.equal(created.novelId, input.novelId);
  assert.equal(created.templateVersion, NOVEL_TEMPLATE_VERSION);
  assert.equal(created.chapterCount, 0);
  assert.equal(created.available, true);
  assert.deepEqual(attempts, [input.path]);
  assert.deepEqual(spaces.get(created.workspaceId).sessionIds, []);
  assert.deepEqual(await readdir(other.path), []);
  const ready = JSON.parse(await readFile(index, 'utf8'));
  assert.deepEqual(ready.templateTargets, { [templateId]: input.novelId });
  assert.equal(ready.entries[0].stage, 'ready');
  assert.deepEqual(await build().templateTarget(templateId), { state: 'ready', work: created });
  await assert.rejects(build().create({ ...input, path: other.path }), { code: 'novel_create_id_conflict' });
  const outline = join(input.path, FIRST_CHAPTER_OUTLINE_PATH);
  await writeFile(outline, '由作者编辑的细纲。');
  assert.deepEqual(await build().create(input), created, 'a lost HTTP response replays the original result, not its scaffold');
  assert.equal(await readFile(outline, 'utf8'), '由作者编辑的细纲。');
});

test('模板未完成的确认重启后可用原版本重放，发布作品和关联不可分割', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { index, build, library, select, attempts } = await setup(t);
  const input = { ...await select('launch-publish-failure'), templateId, templateLaunch: true };
  const other = { ...await select('launch-competitor'), templateId, templateLaunch: true };
  const failing = build({ workspaceController: () => ({ async create() { throw new Error('temporary DSH failure'); } }) });
  await assert.rejects(failing.create(input), { code: 'novel_workspace_create_failed' });
  assert.deepEqual(await build().templateTarget(templateId), { state: 'empty', pending: true });
  await assert.rejects(build().templateTarget(templateId, input.novelId), { code: 'novel_template_work_not_found' });
  await assert.rejects(build().create(other), { code: 'novel_template_initialization_pending' });
  await assert.rejects(build().create({ ...other, templateLaunch: undefined }), { code: 'novel_template_initialization_pending' });
  await assert.rejects(build().create({ ...input, templateLaunch: undefined }), { code: 'novel_create_id_conflict' });
  await assert.rejects(build().create({ ...input, title: '不同书名' }), { code: 'novel_create_id_conflict' });
  const pending = JSON.parse(await readFile(index, 'utf8'));
  assert.equal(pending.entries[0].templateVersion, NOVEL_TEMPLATE_VERSION);
  pending.entries[0].templateVersion = Number.MAX_SAFE_INTEGER;
  await writeFile(index, JSON.stringify(pending));
  await assert.rejects(build().create(input), { code: 'novel_template_version_unavailable' });
  assert.deepEqual(attempts, []);
  assert.deepEqual(await readdir(input.path), []);
  pending.entries[0].templateVersion = NOVEL_TEMPLATE_VERSION;
  await writeFile(index, JSON.stringify(pending));

  const proposals = [];
  await mockedFs('renameSync', (original, from, to) => {
    if (to === index) {
      const proposed = JSON.parse(fs.readFileSync(from, 'utf8'));
      proposals.push(proposed);
      if (proposed.entries[0].stage === 'ready') throw diskError();
    }
    return original(from, to);
  }, () => assert.rejects(library.create(input), { code: 'novel_library_write_failed' }));
  assert.equal(proposals.at(-1).entries[0].stage, 'ready');
  assert.deepEqual(proposals.at(-1).templateTargets, { [templateId]: input.novelId });
  assert.ok(proposals.slice(0, -1).every((state) => state.entries[0].stage === 'pending' && state.templateTargets === undefined));
  assert.deepEqual(await build().templateTarget(templateId), { state: 'empty', pending: true });
  assert.deepEqual(await build().list(), []);
  assert.equal(JSON.parse(await readFile(index, 'utf8')).templateTargets, undefined);
  const restarted = build({ workspaceController: () => assert.fail('resuming a workspace receipt must not register it again') });
  const exactRecovery = { ...input, novelId: 'lost-tab-new-request-id', resumePending: true };
  const beforeResume = await readFile(index, 'utf8');
  await assert.rejects(restarted.create({ ...exactRecovery, title: '不是原标题' }), { code: 'novel_template_resume_mismatch' });
  await assert.rejects(restarted.create({ ...exactRecovery, path: other.path }), { code: 'novel_template_resume_mismatch' });
  assert.equal(await readFile(index, 'utf8'), beforeResume);
  const resumed = await restarted.create(exactRecovery);
  assert.equal(resumed.novelId, input.novelId, 'recovery uses the original durable ID, not the new browser-generated ID');
  assert.equal(resumed.createdAt, pending.entries[0].createdAt);
  assert.equal(resumed.templateVersion, NOVEL_TEMPLATE_VERSION);
  assert.deepEqual(await restarted.templateTarget(templateId), { state: 'ready', work: resumed });
  assert.deepEqual(await restarted.create(exactRecovery), resumed, 'same recovery after a lost completion response');
  assert.deepEqual(attempts, [input.path]);
  assert.deepEqual(await readdir(other.path), []);
});

test('模板仅匹配本 profile 的旧作品，多候选须显式选择，已关联作品失联也不会换书', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { root, index, build, library, select, spaces, attempts } = await setup(t);
  const blank = await library.create(await select('launch-blank'));
  const first = await library.create({ ...await select('launch-first'), templateId });
  const newRequest = { ...await select('launch-new'), templateId, templateLaunch: true };
  const singleBefore = await readFile(index, 'utf8');
  assert.deepEqual(await build().templateTarget(templateId), { state: 'ready', work: first });
  await assert.rejects(library.create(newRequest), { code: 'novel_template_work_exists' });
  assert.equal(await readFile(index, 'utf8'), singleBefore, 'a read-only single match must not modify old registry data');
  const secondInput = await select('launch-second');
  const second = await library.create({ ...secondInput, templateId });
  const multipleBefore = await readFile(index, 'utf8');
  const choices = await library.templateTarget(templateId);
  assert.equal(choices.state, 'choose');
  assert.deepEqual(new Set(choices.works), new Set([first, second]));
  const otherProfile = build({ directory: join(root, 'profile-b', 'novels') });
  assert.deepEqual(await otherProfile.templateTarget(templateId), { state: 'empty' });
  await assert.rejects(otherProfile.templateTarget(templateId, first.novelId), { code: 'novel_template_work_not_found' });
  await assert.rejects(library.templateTarget(templateId, blank.novelId), { code: 'novel_template_work_not_found' });
  await assert.rejects(library.templateTarget(templateId, '../other'), { code: 'novel_id_invalid' });
  await assert.rejects(library.templateTarget('constructor', first.novelId), { code: 'novel_template_invalid' });
  await assert.rejects(library.templateTarget(templateId, first.novelId, AbortSignal.abort()), { name: 'AbortError' });
  await assert.rejects(library.create(newRequest), { code: 'novel_template_work_exists' });
  assert.equal(await readFile(index, 'utf8'), multipleBefore);

  const [selected] = await Promise.all([
    library.templateTarget(templateId, second.novelId),
    assert.rejects(build().templateTarget(templateId, first.novelId), { code: 'novel_template_target_conflict' }),
  ]);
  assert.deepEqual(selected, { state: 'ready', work: second });
  assert.deepEqual(await build().templateTarget(templateId), selected);
  assert.deepEqual(await build().templateTarget(templateId, second.novelId), selected);
  assert.deepEqual(new Set(await library.list()), new Set([blank, first, second]));

  const workspace = spaces.get(second.workspaceId);
  spaces.delete(second.workspaceId);
  const lostSpace = await build().templateTarget(templateId);
  assert.equal(lostSpace.state, 'ready');
  assert.equal(lostSpace.work.novelId, second.novelId);
  assert.equal(lostSpace.work.available, false);
  assert.equal(lostSpace.work.error.code, 'novel_workspace_missing');
  await assert.rejects(build().templateTarget(templateId, first.novelId), { code: 'novel_template_target_conflict' });
  spaces.set(second.workspaceId, workspace);
  await rename(secondInput.path, `${secondInput.path}-moved`);
  const lostDirectory = await build().templateTarget(templateId);
  assert.equal(lostDirectory.state, 'ready');
  assert.equal(lostDirectory.work.novelId, second.novelId);
  assert.equal(lostDirectory.work.available, false);
  assert.equal(lostDirectory.work.error.code, 'novel_directory_missing');
  await assert.rejects(build().create(newRequest), { code: 'novel_template_work_exists' });
  assert.equal(attempts.length, 3);
  assert.deepEqual(await readdir(newRequest.path), []);
});

test('无效或过期模板关联不会回退到同模板的其他登记或写入新目录', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { index, build, library, select, attempts } = await setup(t);
  const blank = await library.create(await select('stale-blank'));
  const first = await library.create({ ...await select('stale-first'), templateId });
  const newRequest = { ...await select('stale-new'), templateId, templateLaunch: true };
  const data = JSON.parse(await readFile(index, 'utf8'));
  for (const invalid of [null, [first.novelId], { [templateId]: '../elsewhere' }, JSON.parse('{"__proto__":"stale-first"}')]) {
    await writeFile(index, JSON.stringify({ ...data, templateTargets: invalid }));
    await assert.rejects(build().templateTarget(templateId), { code: 'novel_library_unreadable' });
  }
  for (const stale of ['no-such-work', blank.novelId]) {
    const staleData = JSON.stringify({ ...data, templateTargets: { [templateId]: stale } });
    await writeFile(index, staleData);
    await assert.rejects(build().templateTarget(templateId), { code: 'novel_template_target_stale' });
    await assert.rejects(build().templateTarget(templateId, first.novelId), { code: 'novel_template_target_stale' });
    await assert.rejects(build().create(newRequest), { code: 'novel_template_target_stale' });
    assert.deepEqual(new Set(await library.list()), new Set([blank, first]));
    assert.equal(await readFile(index, 'utf8'), staleData);
  }
  assert.deepEqual(await readdir(newRequest.path), []);
  assert.equal(attempts.length, 2);
});

test('同请求并发、别名及重叠路径仅能注册一个空间；只有已发布作品可见', async (t) => {
  const { root, build, library, select, controller, attempts, spaces } = await setup(t);
  const input = await select('novel-a');
  const alias = join(root, 'novel-alias');
  await symlink(input.path, alias, 'dir');
  let entered;
  let finish;
  const started = new Promise((resolve) => { entered = resolve; });
  const pause = new Promise((resolve) => { finish = resolve; });
  const delayed = build({ workspaceController: () => ({ async create(args) { entered(); await pause; return controller.create(args); } }) });
  const first = delayed.create(input);
  await started;
  const duplicate = library.create({ ...input, path: alias });
  const aliasDuplicate = assert.rejects(library.create({ ...input, path: alias, novelId: 'novel-b' }), { code: 'novel_directory_overlap' });
  assert.deepEqual(await library.list(), []);
  await assert.rejects(library.resolve(input.novelId), { code: 'novel_not_found' });
  finish();
  const [a, b] = await Promise.all([first, duplicate, aliasDuplicate]);
  assert.deepEqual(a, b);
  assert.deepEqual(attempts, [input.path]);
  assert.equal(spaces.size, 1);
  assert.equal((await library.findByPath(alias)).path, input.path);
  const nested = join(input.path, 'nested');
  await mkdir(nested);
  await assert.rejects(library.create({ ...input, path: nested, novelId: 'nested' }), { code: 'novel_directory_overlap' });
  await assert.rejects(library.create({ ...input, path: root, novelId: 'parent' }), { code: 'novel_directory_overlap' });
  await assert.rejects(library.create({ ...input, title: 'changed' }), { code: 'novel_create_id_conflict' });
});

test('通用文件入口保留独立游戏目录、拒绝未完成和失联小说及未创建的别名目标', async (t) => {
  const { build, directory, library, select, spaces } = await setup(t);
  const input = await select('guard-book');
  const game = await select('guard-book-game');
  const alias = `${input.path}-alias`;
  await symlink(input.path, alias, 'dir');
  const pending = await select('guard-pending');
  const failing = build({ workspaceController: () => ({ async create() { throw new Error('temporary error'); } }) });
  await assert.rejects(failing.create(pending), { code: 'novel_workspace_create_failed' });
  const work = await library.create(input);
  assert.equal(await library.containsPath(input.path), true);
  assert.equal(await library.containsPath(join(alias, '尚未生成', '新文件.md')), true);
  assert.equal(await library.containsPath(join(directory, 'covers', 'private')), true);
  assert.equal(await library.containsPath(join(pending.path, '尚未生成.md')), true);
  assert.equal(await library.containsPath(game.path), false);
  const alternateCase = `${input.path.slice(0, -'guard-book'.length)}GUARD-BOOK`;
  let volumeIgnoresCase = true;
  try { await stat(alternateCase); } catch { volumeIgnoresCase = false; }
  assert.equal(await library.containsPath(join(alternateCase, 'alternate.md')), volumeIgnoresCase);
  spaces.delete(work.workspaceId);
  await rename(input.path, `${input.path}-moved`);
  await assert.rejects(library.resolve(input.novelId), { code: 'novel_directory_missing' });
  assert.equal(await library.containsPath(join(input.path, 'unavailable.md')), true);
  assert.equal(await library.containsPath(game.path), false);
});

test('创建意图、注册、已确认骨架、最终发布失败可安全恢复；未知归属不认领', async (t) => {
  const { index, spaces, attempts, library, build, controller, register, select } = await setup(t);
  const before = await select('before-intent');
  await mockedFs('renameSync', (original, from, to) => {
    if (to === index) throw diskError();
    return original(from, to);
  }, () => assert.rejects(library.create(before), { code: 'novel_library_write_failed' }));
  assert.deepEqual(attempts, []);
  assert.deepEqual(await readdir(before.path), []);

  const reg = await select('registry-flake');
  const refused = build({ workspaceController: () => ({ async create() { throw new Error('temporary DSH service error'); } }) });
  await assert.rejects(refused.create(reg), { code: 'novel_workspace_create_failed' });
  assert.deepEqual(await library.list(), []);
  assert.equal((await build().create(reg)).chapterCount, 0);

  const pending = await select('partial-scaffold');
  const failedFile = join(pending.path, '大纲/细纲_第001章.md');
  await mockedFs('openSync', (original, path, ...args) => {
    if (path === failedFile && args[0] === 'wx') throw diskError();
    return original(path, ...args);
  }, () => assert.rejects(library.create(pending), { code: 'novel_scaffold_write_failed' }));
  assert.equal(await library.findByPath(pending.path), null);
  assert.deepEqual(await readdir(join(pending.path, '大纲')), ['总纲.md']);
  assert.equal((await build().create(pending)).chapterCount, 0);
  assert.equal(attempts.filter((path) => path === pending.path).length, 1);

  const publish = await select('publish-flake');
  await mockedFs('renameSync', (original, from, to) => {
    if (to === index && JSON.parse(fs.readFileSync(from, 'utf8')).entries.some((item) => item.novelId === publish.novelId && item.stage === 'ready')) throw diskError();
    return original(from, to);
  }, () => assert.rejects(library.create(publish), { code: 'novel_library_write_failed' }));
  assert.equal(await library.findByPath(publish.path), null);
  const recovered = await build().create(publish);
  assert.equal(recovered.chapterCount, 0);
  assert.equal(attempts.filter((path) => path === publish.path).length, 1);

  const unknownSpace = await select('unknown-space');
  const lostResponse = build({ workspaceController: () => ({ async create(args) { await controller.create(args); throw new Error('lost response after DSH registration'); } }) });
  await assert.rejects(lostResponse.create(unknownSpace), { code: 'novel_workspace_create_failed' });
  await assert.rejects(build().create(unknownSpace), { code: 'novel_creation_ownership_unknown' });
  const child = join(unknownSpace.path, 'child');
  await mkdir(child);
  await assert.rejects(library.create({ ...unknownSpace, path: child, novelId: 'new-child' }), { code: 'novel_directory_overlap' });
  assert.equal((await library.list()).some((entry) => entry.novelId === unknownSpace.novelId), false);
  assert.equal(spaces.size, 4);

  const createdFalse = await select('racing-external-space');
  const reused = build({ workspaceController: () => ({ async create(args) { await register(args.path); return register(args.path); } }) });
  await assert.rejects(reused.create(createdFalse), { code: 'novel_creation_ownership_unknown' });
  assert.deepEqual(await readdir(createdFalse.path), []);

  const unknownFile = await select('unknown-file');
  await mockedFs('renameSync', (original, from, to) => {
    if (to === index && JSON.parse(fs.readFileSync(from, 'utf8')).entries.some((item) => item.novelId === unknownFile.novelId && item.receipts?.['大纲/总纲.md'])) throw diskError();
    return original(from, to);
  }, () => assert.rejects(library.create(unknownFile), { code: 'novel_library_write_failed' }));
  const file = join(unknownFile.path, '大纲/总纲.md');
  const saved = await readFile(file, 'utf8');
  await assert.rejects(build().create(unknownFile), { code: 'novel_creation_ownership_unknown' });
  assert.equal(await readFile(file, 'utf8'), saved, 'even exact scaffold bytes without a receipt do not prove ownership');
  assert.equal(await library.findByPath(unknownFile.path), null);
});

async function commit(root, chapter, text, action = 'write_next') {
  const state = readNovelState(root);
  const runId = `r-test-${state.state_revision + 1}`;
  const run = createRun({ runId, action, chapter, sessionId: 's-test', stateRevisionAtStart: state.state_revision });
  run.status = 'awaiting_commit';
  run.currentStage = 'commit';
  writeRun(root, run);
  const directory = join(root, '.novel', 'runs', runId);
  const verified = verifyReviewFindings({ schema_version: 1, chapter, findings: [] }, text, { runId, chapter });
  await writeFile(join(directory, 'draft.md'), text);
  await writeFile(join(directory, 'review-verified.json'), JSON.stringify(verified));
  await writeFile(join(directory, 'delta.json'), JSON.stringify({ chapter_summary: `第 ${chapter} 章摘要`, character_changes: [], foreshadow_changes: [], timeline_events: [], constraints: [], next_chapter_commitments: [] }));
  return commitNovelState({ rootDir: root, runId, expectedStateRevision: state.state_revision });
}

test('统计和读取只信任当前提交与原地正文；跳号、重写、草稿、另存与损坏状态互相区分', async (t) => {
  const { library, select, root } = await setup(t);
  const input = await select('reading');
  const created = await library.create(input);
  assert.equal(created.totalWords, 0);
  const state = readNovelState(input.path);
  state.book.min_words_per_chapter = 1;
  writeNovelState(input.path, state);
  // 副本在第一次提交后写入，即使文件名会在旧正文扫描中排到前面，也不应加入清单。
  const t10 = '南 风\n入夜。';
  const t2 = '花 满\r\n城。';
  const mocked10 = await commit(input.path, 10, t10);
  await commit(input.path, 2, t2);
  await writeFile(join(input.path, '正文/第2章 另存副本.md'), '副本'.repeat(999));
  await writeFile(join(input.path, '正文/第011章.md'), '未提交'.repeat(999));
  await rm(join(input.path, '.novel/index.json'));
  const [card] = await library.list();
  assert.equal(card.chapterCount, 2);
  assert.equal(card.totalWords, (t2 + t10).replace(/\s+/gu, '').length);
  assert.deepEqual(await library.read(input.novelId), { chapters: [{ chapter: 2, title: '第 2 章' }, { chapter: 10, title: '第 10 章' }] });
  assert.equal((await library.read(input.novelId, 2)).content, t2);
  await assert.rejects(library.read(input.novelId, 11), { code: 'novel_chapter_not_committed' });
  await assert.rejects(library.read(input.novelId, '../malicious'), { code: 'novel_chapter_invalid' });

  await commit(input.path, 10, '改版。', 'rewrite_chapter');
  const edit = '作者 原地\t修改。';
  await writeFile(join(input.path, mocked10.chapterPath), edit);
  const [revised] = await library.list();
  assert.equal(revised.chapterCount, 2);
  assert.equal(revised.totalWords, (t2 + edit).replace(/\s+/gu, '').length);
  assert.equal((await library.read(input.novelId, 10)).content, edit);
  const bodyPath = join(input.path, mocked10.chapterPath);
  await rm(bodyPath);
  const foreign = join(root, 'private-external.md');
  await writeFile(foreign, '不得返回外部正文');
  await symlink(foreign, bodyPath);
  await assert.rejects(library.read(input.novelId, 10), { code: 'novel_chapter_unreadable' });
  await rm(bodyPath);
  await link(foreign, bodyPath);
  await assert.rejects(library.read(input.novelId, 10), { code: 'novel_chapter_unreadable' });
  const [unavailable] = await library.list();
  assert.equal(unavailable.available, true, '坏正文不阻止用户返回工作台修复');
  assert.equal(unavailable.chapterCount, undefined);
  assert.equal(unavailable.error.code, 'novel_chapter_unreadable');
  await rm(bodyPath);
  await writeFile(bodyPath, Buffer.alloc(2 * 1024 * 1024 + 1, 'x'));
  await assert.rejects(library.read(input.novelId, 10), { code: 'novel_chapter_too_large' });
  const record = (await readdir(join(input.path, '.novel/commits'))).find((name) => name.includes('rev3-'));
  await rm(join(input.path, '.novel/commits', record));
  await assert.rejects(library.read(input.novelId), { code: 'novel_commit_record_missing' });
  await assert.rejects(library.read(input.novelId, 10, AbortSignal.abort()), { name: 'AbortError' });
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg/G//HwAEgwI/IvrfEQAAAABJRU5ErkJggg==', 'base64');
const JPEG = 'data:image/jpeg;base64,/9j//gAQTGF2YzYyLjExLjEwMAD/2wBDAAgSEhUSFRgYGBgYGB0bHR4eHh0dHR0eHh4gICAmJiYgICAeHiAgJCQmJikqKScnJicqKi0tLTY2MzM/P0FNTV3/xABNAAEBAAAAAAAAAAAAAAAAAAAABQEBAQEAAAAAAAAAAAAAAAAAAAYHEAEAAAAAAAAAAAAAAAAAAAAAEQEAAAAAAAAAAAAAAAAAAAAA/8AAEQgAAQABAwESAAISAAMSAP/aAAwDAQACEQMRAD8AuiJGHj//2Q==';
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
const dataUrl = (bytes = PNG, mime = 'image/png') => `data:${mime};base64,${bytes.toString('base64')}`;

test('封面验证、私有存储、原子替换、作品隔离与不可读回退', async (t) => {
  const { root, index, directory, library, build, select } = await setup(t);
  const input = await select('cover-a');
  const other = await select('cover-b');
  await library.create(input);
  await library.create(other);
  assert.equal(await library.cover(input.novelId), null);
  assert.deepEqual(await library.saveCover(input.novelId, dataUrl()), { cover: dataUrl() });
  assert.equal(await build().cover(input.novelId), dataUrl());
  assert.equal(await build().cover(other.novelId), null);
  assert.equal((await build().list()).find((item) => item.novelId === input.novelId).hasCover, true);
  assert.deepEqual(await library.saveCover(other.novelId, JPEG), { cover: JPEG });
  assert.deepEqual(await library.saveCover(other.novelId, WEBP), { cover: WEBP });
  assert.equal(await build().cover(other.novelId), WEBP);

  const largest = Buffer.from(PNG);
  largest.writeUInt32BE(4096, 16);
  largest.writeUInt32BE(4096, 20);
  await assert.rejects(library.saveCover(input.novelId, dataUrl(largest)), { code: 'novel_cover_too_large' });
  await assert.rejects(library.saveCover(input.novelId, dataUrl(Buffer.alloc(MAX_NOVEL_COVER_BYTES + 1))), { code: 'novel_cover_too_large' });
  for (const invalid of ['https://example.com/cover.png', '/private/cover.png', 'data:image/svg+xml;base64,PHN2Zz4=', dataUrl(PNG, 'image/jpeg'), dataUrl(PNG.subarray(0, 33)), `data:image/png;base64,${PNG.toString('base64')}garbage`]) {
    await assert.rejects(library.saveCover(input.novelId, invalid), { code: 'novel_cover_invalid' });
  }
  const corruptWebp = Buffer.from('UklGRh4AAABXRUJQVlA4WAoAAAAAAAAAAAAAAFhYWFgAAAAA', 'base64');
  await assert.rejects(library.saveCover(input.novelId, dataUrl(corruptWebp, 'image/webp')), { code: 'novel_cover_invalid' });
  const badChecksum = Buffer.from(PNG);
  badChecksum[badChecksum.length - 1] ^= 1;
  await assert.rejects(library.saveCover(input.novelId, dataUrl(badChecksum)), { code: 'novel_cover_invalid' });
  assert.equal(await library.cover(input.novelId), dataUrl());
  await assert.rejects(library.cover('../any'), { code: 'novel_id_invalid' });

  const coverRoot = join(directory, 'covers', createHash('sha256').update(input.novelId).digest('hex'));
  await mockedFs('renameSync', (original, from, to) => {
    if (to === index) throw diskError();
    return original(from, to);
  }, () => assert.rejects(library.saveCover(input.novelId, dataUrl()), { code: 'novel_cover_write_failed' }));
  const blobs = await readdir(coverRoot);
  assert.equal(blobs.length, 1);
  assert.equal(await build().cover(input.novelId), dataUrl());
  if (process.platform !== 'win32') assert.equal((await stat(join(coverRoot, blobs[0]))).mode & 0o777, 0o600);
  assert.equal((await readFile(index, 'utf8')).includes('base64'), false);
  const outside = join(root, 'external.png');
  await writeFile(outside, PNG);
  await rm(join(coverRoot, blobs[0]));
  await symlink(outside, join(coverRoot, blobs[0]));
  assert.equal(await build().cover(input.novelId), null);
  assert.equal(await build().cover(other.novelId), WEBP);
  assert.deepEqual(await library.saveCover(input.novelId, null), { cover: null });
  assert.equal(await build().cover(input.novelId), null);
  assert.equal((await build().list()).find((item) => item.novelId === input.novelId).hasCover, false);
  assert.deepEqual(await readFile(outside), PNG);
});

test('移除作品只取消登记并清理封面与模板关联，目录文件、空间及其他作品原样保留', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { index, directory, spaces, build, library, select } = await setup(t);
  const keep = await library.create(await select('remove-keep', '保留的书'));
  const input = { ...await select('remove-me', '待移除的书'), templateId, templateLaunch: true };
  const created = await library.create(input);
  await library.saveCover(input.novelId, dataUrl());
  assert.deepEqual(await build().templateTarget(templateId), { state: 'ready', work: { ...created, hasCover: true } });
  const author = join(input.path, '大纲', '作者笔记.md');
  await writeFile(author, '作者自己的文件', 'utf8');
  const before = (await readdir(input.path)).sort();
  assert.ok((await readdir(join(directory, 'covers'))).length >= 1);

  assert.deepEqual(await library.remove(input.novelId), { novelId: input.novelId });
  assert.deepEqual((await build().list()).map(({ novelId }) => novelId), [keep.novelId]);
  assert.deepEqual(await build().templateTarget(templateId), { state: 'empty' });
  assert.equal(JSON.parse(await readFile(index, 'utf8')).templateTargets, undefined);
  assert.deepEqual((await readdir(input.path)).sort(), before, 'work directory must not be touched');
  assert.equal(await readFile(author, 'utf8'), '作者自己的文件');
  assert.ok(spaces.has(created.workspaceId), 'the DSH workspace must not be removed');
  assert.deepEqual(await readdir(join(directory, 'covers')), [], 'plugin-owned cover data is cleaned');
  assert.equal((await build().resolve(keep.novelId)).title, '保留的书');

  await assert.rejects(library.remove(input.novelId), { code: 'novel_not_found' });
  for (const bad of ['../other', '', null, undefined, 42]) await assert.rejects(library.remove(bad), { code: 'novel_id_invalid' });
});

test('移除作品遇到进行中运行或无法确认运行状态时拒绝，登记保持不变；失联作品仍可移除', async (t) => {
  const { index, build, select, root } = await setup(t);
  let active = true;
  const guarded = build({ hasActiveRun: (path) => { if (active === 'throw') throw new Error('boom'); return active; } });
  const input = await select('remove-guard', '带运行的书');
  await guarded.create(input);
  const registered = await readFile(index, 'utf8');
  await assert.rejects(guarded.remove(input.novelId), { code: 'novel_delete_run_active' });
  active = 'throw';
  await assert.rejects(guarded.remove(input.novelId), { code: 'novel_delete_state_unknown' });
  assert.equal(await readFile(index, 'utf8'), registered);
  assert.equal((await guarded.list()).length, 1);

  active = false;
  await rename(input.path, join(root, 'moved-away'));
  assert.equal((await guarded.list())[0].available, false);
  assert.deepEqual(await guarded.remove(input.novelId), { novelId: input.novelId });
  assert.deepEqual(await guarded.list(), []);
});

test('目录已从磁盘删除后移除仍注销登记并清理封面与模板关联、保留 DSH 空间', async (t) => {
  const templateId = STYLE_TEMPLATE_ID;
  const { index, directory, spaces, build, library, select } = await setup(t);
  const input = { ...await select('remove-gone-dir', '目录已删的书'), templateId, templateLaunch: true };
  const created = await library.create(input);
  await library.saveCover(input.novelId, dataUrl());
  assert.ok(spaces.has(created.workspaceId));

  await rm(input.path, { recursive: true, force: true });
  await assert.rejects(stat(input.path), { code: 'ENOENT' });
  assert.deepEqual(await library.remove(input.novelId), { novelId: input.novelId });
  assert.deepEqual(await library.list(), []);
  assert.equal(JSON.parse(await readFile(index, 'utf8')).templateTargets, undefined);
  assert.ok(spaces.has(created.workspaceId), '移除不注销或改动 DSH 空间');
  assert.deepEqual(await readdir(join(directory, 'covers')), [], '私有封面数据被清理');
});

test('登记写入失败时移除保持原登记不变，可重试', async (t) => {
  const { index, library, select } = await setup(t);
  const input = await select('remove-fail', '写入失败的书');
  await library.create(input);
  const before = await readFile(index, 'utf8');
  await mockedFs('renameSync', (original, ...args) => {
    if (String(args[1]).endsWith('library-v2.json')) throw diskError();
    return original(...args);
  }, async () => {
    await assert.rejects(library.remove(input.novelId), { code: 'novel_library_write_failed' });
  });
  assert.equal(await readFile(index, 'utf8'), before);
  assert.deepEqual(await library.remove(input.novelId), { novelId: input.novelId });
});

const CLASSIC_TEMPLATES = [
  { id: 'three-act-structure', count: (text) => ['第一幕', '第二幕', '第三幕'].filter((h) => new RegExp(`^## ${h} · `, 'mu').test(text)).length, expected: 3, extra: /激励事件[\s\S]*中点[\s\S]*低谷[\s\S]*高潮/u },
  { id: 'heros-journey', count: (text) => text.split('示例填写')[1].match(/^### \d+\. /gmu)?.length ?? 0, expected: 12 },
  { id: 'save-the-cat', count: (text) => text.split('示例填写')[1].match(/^### \d+\. /gmu)?.length ?? 0, expected: 15 },
  { id: 'qi-cheng-zhuan-he', count: (text) => ['起', '承', '转', '合'].filter((h) => new RegExp(`^## ${h} · `, 'mu').test(text)).length, expected: 4 },
  { id: 'snowflake-method', count: (text) => text.match(/^## 第 [1-7] 步 · /gmu)?.length ?? 0, expected: 7 },
];

test('五个结构模板：结构节点齐全、首章细纲通过既有门槛、原创且无外部素材', async (t) => {
  const { library, build, select } = await setup(t);
  for (const entry of CLASSIC_TEMPLATES) {
    const input = { ...await select(`classic-${entry.id}`, `${entry.id} 示例书`), templateId: entry.id };
    const created = await library.create(input);
    assert.deepEqual({ templateId: created.templateId, templateVersion: created.templateVersion }, { templateId: entry.id, templateVersion: 1 });
    assert.equal(created.chapterCount, 0);
    assert.equal(created.totalWords, 0);
    const state = readNovelState(input.path);
    assert.equal(validateNovelState(state).ok, true);
    assert.equal(state.last_chapter, 0);
    assert.deepEqual(state.chapter_summaries, []);
    assert.deepEqual((await readdir(input.path)).sort(), ['.novel', '大纲', '设定', '追踪'].sort());

    const files = novelTemplateFiles(input.title, entry.id, 1);
    assert.deepEqual(files.map(([file]) => file).sort(), [FIRST_CHAPTER_OUTLINE_PATH, '大纲/总纲.md', '设定/人物卡.md', '设定/世界观.md', '设定/文风基准.md'].sort());
    const outline = readOutlineState(input.path, 1);
    assert.equal(outline.ready, true, entry.id);
    assert.equal(outline.path, FIRST_CHAPTER_OUTLINE_PATH);
    assert.equal(readOutlineState(input.path, 2).reason, 'missing');
    const brief = (await readNovelEditorFile(input.path, FIRST_CHAPTER_OUTLINE_PATH)).content;
    assert.match(brief, /^# 第1章 细纲/mu);
    for (const field of ['本章目标', '主要冲突', '关键事件', '结尾钩子']) {
      const lines = [...brief.matchAll(new RegExp(`^- ${field}：(.+)$`, 'gmu'))];
      assert.equal(lines.length, 1, `${entry.id} ${field}`);
      assert.ok(lines[0][1].match(/\p{L}/gu).length >= 30, `${entry.id} substantive seed section: ${field}`);
    }
    const outlineText = files.find(([file]) => file === '大纲/总纲.md')[1];
    assert.match(outlineText, new RegExp(`^# ${input.title} 总纲`, 'mu'));
    assert.match(outlineText, /示例，请替换/u);
    assert.equal(entry.count(outlineText), entry.expected, `${entry.id} node count`);
    if (entry.extra) assert.match(outlineText, entry.extra);

    const instruction = novelTemplateDefaultInstruction(entry.id, 1);
    assert.match(instruction, /已保存的本章细纲.*已提交正文/u);
    assert.match(instruction, /只写本章/u);
    const material = [instruction, ...files.map(([, text]) => text)].join('\n');
    assert.doesNotMatch(material, /射雕|金庸|韩砚秋|!\[|https?:\/\/|\$\{/u);
    for (const [file, original] of files) assert.equal((await readNovelEditorFile(input.path, file)).content, original);
    assert.equal((await build().resolve(input.novelId)).templateId, entry.id);
  }
});

test('结构模板与题材模板各自关联一部作品，互不串联，未知版本不回退', async (t) => {
  const { library, select } = await setup(t);
  const a = await library.create({ ...await select('assoc-three', '三幕书'), templateId: 'three-act-structure', templateLaunch: true });
  const b = await library.create({ ...await select('assoc-wuxia', '武侠书'), templateId: STYLE_TEMPLATE_ID, templateLaunch: true });
  assert.deepEqual(await library.templateTarget('three-act-structure'), { state: 'ready', work: a });
  assert.deepEqual(await library.templateTarget(STYLE_TEMPLATE_ID), { state: 'ready', work: b });
  assert.deepEqual(await library.templateTarget('save-the-cat'), { state: 'empty' });
  assert.throws(() => novelTemplateFiles('书', 'three-act-structure', 2), { code: 'novel_template_version_unavailable' });
  await library.remove(a.novelId);
  assert.deepEqual(await library.templateTarget('three-act-structure'), { state: 'empty' });
  assert.deepEqual(await library.templateTarget(STYLE_TEMPLATE_ID), { state: 'ready', work: b });
});

test('hasActiveRun 仅在有排队、运行、待提交或待投影的运行时为真，目录缺失或空时为假', async (t) => {
  const { createNovelService } = await import('../src/host/novel/service.ts');
  const { root, library, select } = await setup(t);
  const input = await select('active-run', '运行守卫');
  await library.create(input);
  const service = createNovelService({ get: () => undefined, jobs: undefined });
  assert.equal(service.hasActiveRun(input.path), false);
  assert.equal(service.hasActiveRun(join(root, 'does-not-exist')), false);
  assert.equal(service.hasActiveRun(''), false);
  const state = readNovelState(input.path);
  const record = (runId, status) => {
    const run = createRun({ runId, action: 'write_next', chapter: 1, sessionId: 's-test', stateRevisionAtStart: state.state_revision });
    run.status = status;
    writeRun(input.path, run);
  };
  for (const status of ['succeeded', 'failed', 'cancelled']) record(`done-${status}`, status);
  assert.equal(service.hasActiveRun(input.path), false, 'finished runs do not block removal');
  for (const status of ['queued', 'running', 'awaiting_commit', 'projection_pending']) {
    record('active-run-1', status);
    assert.equal(service.hasActiveRun(input.path), true, status);
  }
});

test('旧版书架登记不读取、不改写：书架为空且可正常建书，重启后可读', async (t) => {
  const { directory, index, library, build, select } = await setup(t);
  await mkdir(directory, { recursive: true });
  const legacy = join(directory, 'library.json');
  const bytes = '{"version":1,"entries":[{"novelId":"old","templateId":"wuxia-borderlands"}]}\n';
  await writeFile(legacy, bytes);
  const before = await stat(legacy);
  assert.deepEqual(await library.list(), []);
  await assert.rejects(stat(index), { code: 'ENOENT' });
  const created = await library.create(await select('after-upgrade'));
  assert.deepEqual(await build().list(), [created]);
  assert.equal(JSON.parse(await readFile(index, 'utf8')).version, 2);
  assert.equal(await readFile(legacy, 'utf8'), bytes);
  assert.equal((await stat(legacy)).mtimeMs, before.mtimeMs);
});
