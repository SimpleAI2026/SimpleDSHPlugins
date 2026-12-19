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
import { createRun, writeRun } from '../src/host/novel/ledger.ts';
import { verifyReviewFindings } from '../src/host/novel/review.ts';
import { scaffoldNovel } from '../src/host/novel/scaffold.ts';
import { readNovelState, writeNovelState } from '../src/host/novel/store.ts';
import { MAX_NOVEL_COVER_BYTES } from '../src/shared/novel-cover.ts';

async function setup(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'mycreator-novel-library-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, 'profile-a', 'novels');
  const index = join(directory, 'library.json');
  const spaces = new Map();
  const attempts = [];
  const registry = {
    get: (id) => spaces.get(id),
    async resolveByPath(path) {
      const canonical = await realpath(path);
      return [...spaces.values()].find((workspace) => workspace.path === canonical);
    },
  };
  async function register(path) {
    const real = await realpath(path);
    let workspace = await registry.resolveByPath(real);
    const created = !workspace;
    if (!workspace) {
      const id = `workspace-${spaces.size + 1}`;
      workspace = { id, path: real, sessionIds: [] };
      spaces.set(id, workspace);
    }
    return { workspace: { workspaceId: workspace.id, path: real }, created };
  }
  const controller = { async create(args) { attempts.push(args.path); return register(args.path); } };
  const build = (overrides = {}) => createNovelLibrary({ directory, workspaceRegistry: () => registry, workspaceController: () => controller, ...overrides });
  const library = build();
  async function select(novelId, title = novelId) {
    const path = join(root, novelId);
    await mkdir(path);
    return { novelId, title, path, confirm: true };
  }
  return { root, directory, index, spaces, attempts, registry, controller, register, build, library, select };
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
  const { root, index, spaces, register, build, library, select } = await setup(t);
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
  spaces.set(wb.workspaceId, { ...originallyBound, path: join(root, 'no-such-folder') });
  await assert.rejects(build().resolve(b.novelId), { code: 'novel_workspace_mismatch' });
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
