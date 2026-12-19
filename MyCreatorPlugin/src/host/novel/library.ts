import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants, lstatSync, mkdirSync, opendirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve as absolute } from 'node:path';
import { MAX_NOVEL_COVER_BYTES } from '../../shared/novel-cover.ts';
import { NovelError } from './errors.ts';
import { committedChapters, countCommittedBody, readCommittedBody, type LibraryChapter } from './library-chapters.ts';
import { isCoverMime, validateNovelCover, type CoverMime } from './library-cover.ts';
import {
  createRegular, directPath, FileChangedError, fsCode, identity, insideOrEqual, matchesOwnedText, readRegular, removeOwnedRegular, statMaybe, utf8, writeAtomicPrivate,
} from './library-fs.ts';
import { initialNovelSkeleton } from './scaffold.ts';

const ID = /^[A-Za-z0-9_-]{1,128}$/u;
const FILE_ID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/u;
const FILE_DIGEST = /^[a-f\d]{64}$/u;
const FS_ID = /^-?\d+:\d+$/u;
const STORE_LIMIT = 8 * 1024 * 1024;
const MAX_TITLE = 200;

interface WorkspaceRegistry {
  get(id: string): { id: string; path: string; sessionIds: readonly string[] } | undefined;
  resolveByPath(path: string): Promise<{ id: string; path: string } | undefined>;
}
interface WorkspaceController {
  create(input: { path: string }): Promise<{ workspace: { workspaceId: string; path: string }; created: boolean }>;
}
interface Options {
  directory: string;
  workspaceRegistry: () => WorkspaceRegistry | undefined;
  workspaceController: () => WorkspaceController | undefined;
}

export interface NovelLibraryWork {
  novelId: string;
  title: string;
  workspaceId: string;
  createdAt: string;
  available: boolean;
  hasCover: boolean;
  chapterCount?: number;
  totalWords?: number;
  error?: { code: string; message: string };
}

interface CoverPointer { key: string; mime: CoverMime; digest: string }
interface Binding { novelId: string; title: string; path: string; rootId: string; createdAt: string }
interface Work extends Binding { stage: 'ready'; workspaceId: string; cover?: CoverPointer }
interface Intent extends Binding { stage: 'pending'; workspaceId?: string; receipts: Record<string, string> }
interface Library { version: 1; entries: Array<Work | Intent> }
export type VerifiedNovelWork = Pick<Work, 'novelId' | 'title' | 'path' | 'workspaceId' | 'createdAt'>;
export type NovelLibraryRead = { chapters: LibraryChapter[] } | (LibraryChapter & { content: string });

const mutationQueues = new Map<string, Promise<void>>();

function error(code: string, message: string): never {
  throw new NovelError(code, message);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}

function validTitle(value: unknown): value is string {
  return typeof value === 'string' && !!value && value === value.trim() && value.length <= MAX_TITLE && !/[\x00-\x1f\x7f\u2028\u2029]/u.test(value);
}

function validPath(value: unknown): value is string {
  return typeof value === 'string' && !value.includes('\0') && isAbsolute(value);
}

function validFsId(value: unknown): value is string {
  return typeof value === 'string' && FS_ID.test(value);
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validWorkspaceId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function validLibrary(value: unknown): value is Library {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.entries)) return false;
  const ids = new Set<string>();
  const workspaceIds = new Set<string>();
  const paths = new Set<string>();
  const roots = new Set<string>();
  for (const item of value.entries) {
    if (!object(item) || !validId(item.novelId) || !validTitle(item.title) || !validPath(item.path) || absolute(item.path) !== item.path
        || !validFsId(item.rootId) || typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt))
        || ids.has(item.novelId.toLowerCase()) || paths.has(item.path) || roots.has(item.rootId)) return false;
    ids.add(item.novelId.toLowerCase());
    paths.add(item.path);
    roots.add(item.rootId);
    if (item.workspaceId !== undefined) {
      if (!validWorkspaceId(item.workspaceId) || workspaceIds.has(item.workspaceId)) return false;
      workspaceIds.add(item.workspaceId);
    }
    if (item.stage === 'ready') {
      if (!item.workspaceId) return false;
      if (item.cover !== undefined && (!object(item.cover) || typeof item.cover.key !== 'string' || !FILE_ID.test(item.cover.key)
          || typeof item.cover.digest !== 'string' || !FILE_DIGEST.test(item.cover.digest) || !isCoverMime(item.cover.mime))) return false;
    } else if (item.stage === 'pending') {
      if (!object(item.receipts) || Object.values(item.receipts).some((receipt) => !validFsId(receipt))) return false;
      if (!item.workspaceId && Object.keys(item.receipts).length) return false;
    } else return false;
  }
  return true;
}

function checkedDirectory(path: string, write: boolean) {
  try {
    const actual = realpathSync.native(path);
    const stat = lstatSync(actual, { bigint: true });
    if (!stat.isDirectory()) return error('novel_directory_invalid', '小说目录不是文件夹，请选择专用空文件夹或恢复原绑定。');
    accessSync(actual, constants.R_OK | constants.X_OK | (write ? constants.W_OK : 0));
    return { path: actual, rootId: identity(stat) };
  } catch (cause) {
    if (cause instanceof NovelError) throw cause;
    if (['ENOENT', 'ENOTDIR'].includes(fsCode(cause) ?? '')) return error('novel_directory_missing', '小说目录不存在或已移动，请恢复原目录或选择新的空文件夹。');
    return error('novel_directory_inaccessible', `小说目录无法${write ? '读写' : '读取'}，请检查目录权限。`);
  }
}

function verifyDirectory(work: Binding, write: boolean) {
  const actual = checkedDirectory(work.path, write);
  if (actual.path !== work.path || actual.rootId !== work.rootId) {
    return error('novel_directory_changed', '绑定的小说目录已被替换或重定向；不会使用其他目录。');
  }
}

function* directoryNames(path: string) {
  const dir = opendirSync(path);
  try {
    for (let entry = dir.readSync(); entry; entry = dir.readSync()) yield entry.name;
  } finally { dir.closeSync(); }
}

function isEmpty(path: string): boolean {
  for (const _ of directoryNames(path)) return false;
  return true;
}

function ancestorIds(path: string): Set<string> {
  const out = new Set<string>();
  for (let parent = path; ; parent = dirname(parent)) {
    try {
      const stat = statMaybe(parent);
      if (stat?.isDirectory()) out.add(identity(stat));
    } catch { /* lexical overlap is still checked when a registered directory is unavailable */ }
    if (parent === dirname(parent)) return out;
  }
}

function overlaps(path: string, other: string) {
  return insideOrEqual(path, other) || insideOrEqual(other, path);
}

/** Canonicalize an existing ancestor of a not-yet-created leaf (e.g. a generic save target). */
function canonicalCandidate(path: string): string {
  const suffix: string[] = [];
  for (let current = path; ; current = dirname(current)) {
    try { return join(realpathSync.native(current), ...suffix); } catch (cause) {
      if (current === dirname(current) || !['ENOENT', 'ENOTDIR'].includes(fsCode(cause) ?? '')) return path;
      suffix.unshift(basename(current));
    }
  }
}

function verified({ novelId, title, path, workspaceId, createdAt }: Work): VerifiedNovelWork {
  return { novelId, title, path, workspaceId, createdAt };
}

function summary({ novelId, title, workspaceId, createdAt, cover }: Work): NovelLibraryWork {
  return { novelId, title, workspaceId, createdAt, available: true, hasCover: Boolean(cover) };
}

function userError(cause: unknown, fallback: { code: string; message: string }) {
  return cause instanceof NovelError ? { code: cause.code, message: cause.message } : fallback;
}

function unknownScaffold(): never {
  return error('novel_creation_ownership_unknown', '无法确认未完成骨架的归属；不会覆盖或认领现有文件。请检查目录，或另选专用空文件夹。');
}

/** Directories are seeded first; files and dirs must have an individual durable ownership receipt to be resumed. */
function skeleton(intent: Intent): Map<string, string | null> {
  const plan = new Map<string, string | null>();
  for (const [path, body] of initialNovelSkeleton(intent.title, intent.createdAt)) {
    const parent = path.slice(0, path.lastIndexOf('/'));
    if (!plan.has(parent)) plan.set(parent, null);
    plan.set(path, body);
  }
  return plan;
}

function checkScaffold(intent: Intent, plan: Map<string, string | null>) {
  const seen = new Set<string>();
  function visit(rel: string) {
    for (const name of directoryNames(rel ? join(intent.path, rel) : intent.path)) {
      const path = rel ? `${rel}/${name}` : name;
      const expected = plan.get(path);
      const stat = statMaybe(join(intent.path, path));
      if (expected === undefined || !Object.hasOwn(intent.receipts, path) || !stat || identity(stat) !== intent.receipts[path]) return unknownScaffold();
      seen.add(path);
      if (expected === null) {
        if (!stat.isDirectory()) return unknownScaffold();
        visit(path);
      } else if (!stat.isFile() || !matchesOwnedText(join(intent.path, path), intent.receipts[path]!, expected)) return unknownScaffold();
    }
  }
  visit('');
  if (Object.keys(intent.receipts).some((path) => !seen.has(path))) return unknownScaffold();
}

function createScaffoldEntry(intent: Intent, path: string, body: string | null) {
  verifyDirectory(intent, true);
  const target = join(intent.path, path);
  if (body === null) {
    mkdirSync(target);
    return identity(lstatSync(target, { bigint: true }));
  }
  const parent = path.slice(0, path.lastIndexOf('/'));
  const stat = statMaybe(join(intent.path, parent));
  if (!stat?.isDirectory() || identity(stat) !== intent.receipts[parent]) return unknownScaffold();
  return createRegular(target, body, 0o666);
}

export function createNovelLibrary(options: Options) {
  const directory = absolute(options.directory);
  const indexName = 'library.json';
  const activeReads = new Set<Promise<unknown>>();
  let pendingReads = 0;

  async function mutation<T>(op: () => Promise<T>): Promise<T> {
    const prev = mutationQueues.get(directory) ?? Promise.resolve();
    const task = prev.then(op);
    const settled = task.then(() => {}, () => {});
    mutationQueues.set(directory, settled);
    try { return await task; } finally {
      if (mutationQueues.get(directory) === settled) mutationQueues.delete(directory);
    }
  }

  async function boundedRead<T>(op: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();
    if (pendingReads >= 32) return error('novel_library_busy', '小说书架正在处理多个读取请求，请稍后重试。');
    pendingReads++;
    try {
      while (activeReads.size >= 4) await Promise.race(activeReads);
      signal?.throwIfAborted();
      const task = op();
      const settled = task.then(() => {}, () => {});
      activeReads.add(settled);
      try { return await task; } finally { activeReads.delete(settled); }
    } finally { pendingReads--; }
  }

  function storageRoot(create = false): string | undefined {
    if (create) mkdirSync(directory, { mode: 0o700, recursive: true });
    const stat = statMaybe(directory);
    if (!stat) return;
    if (!stat.isDirectory()) throw new Error('Invalid library directory');
    return realpathSync.native(directory);
  }

  async function load(signal?: AbortSignal): Promise<Library> {
    signal?.throwIfAborted();
    try {
      const root = storageRoot();
      if (!root || !statMaybe(join(root, indexName))) return { version: 1, entries: [] };
      const file = directPath(root, indexName, 'file');
      let bytes: Buffer;
      try { bytes = await readRegular(file, STORE_LIMIT, signal); } catch (cause) {
        // The registry is replaced atomically. A read that raced a publication can retry the new inode.
        if (!(cause instanceof FileChangedError)) throw cause;
        bytes = await readRegular(file, STORE_LIMIT, signal);
      }
      const value: unknown = JSON.parse(utf8(bytes));
      if (!validLibrary(value)) throw new Error('Invalid novel library registry');
      return value;
    } catch {
      signal?.throwIfAborted();
      return error('novel_library_unreadable', '无法读取当前 profile 的小说作品登记，可能是权限或登记数据损坏。');
    }
  }

  function publish(data: Library) {
    try {
      if (!validLibrary(data)) throw new Error('Invalid novel library registry');
      const json = `${JSON.stringify(data, null, 2)}\n`;
      if (Buffer.byteLength(json) > STORE_LIMIT) throw new Error('Novel library registry exceeds limit');
      const root = storageRoot(true)!;
      const target = join(root, indexName);
      const current = statMaybe(target);
      if (current && (!current.isFile() || current.nlink !== 1n)) throw new Error('Invalid novel library registry');
      writeAtomicPrivate(target, json);
    } catch {
      return error('novel_library_write_failed', '无法保存当前 profile 的小说作品登记，请检查存储权限后重试。');
    }
  }

  function registry() {
    const value = options.workspaceRegistry();
    if (typeof value?.get !== 'function') return error('novel_workspace_unavailable', '当前 DSH 不提供可用的空间登记服务。');
    return value;
  }

  function verify(work: Binding & { workspaceId: string }, write = false) {
    verifyDirectory(work, write);
    const wsRegistry = registry();
    let workspace: ReturnType<WorkspaceRegistry['get']>;
    try { workspace = wsRegistry.get(work.workspaceId); } catch {
      return error('novel_workspace_unavailable', '无法查询小说绑定的 DSH 空间，请稍后重试。');
    }
    if (!workspace || workspace.id !== work.workspaceId) return error('novel_workspace_missing', '小说绑定的 DSH 空间不存在；不会重新注册或切换空间。');
    try { if (validPath(workspace.path) && realpathSync.native(workspace.path) === work.path) return; } catch { /* stale workspace path */ }
    return error('novel_workspace_mismatch', 'DSH 空间的目录与小说登记不一致；不会使用其他目录。');
  }

  async function getWork(novelId: unknown, signal?: AbortSignal) {
    if (!validId(novelId)) return error('novel_id_invalid', '小说作品 ID 无效。');
    const found = (await load(signal)).entries.find((item): item is Work => item.stage === 'ready' && item.novelId === novelId);
    if (!found) return error('novel_not_found', '当前 profile 中不存在这部已登记的小说。');
    return found;
  }

  async function describe(work: Work, signal?: AbortSignal): Promise<NovelLibraryWork> {
    const base = summary(work);
    const unavailable = (cause: unknown) => ({ ...base, available: false, error: userError(cause, { code: 'novel_binding_unavailable', message: '无法验证小说的目录或空间绑定。' }) });
    try { verify(work); } catch (cause) { return unavailable(cause); }
    let counts: Awaited<ReturnType<typeof countCommittedBody>>;
    try {
      counts = await countCommittedBody(work.path, signal);
    } catch (cause) {
      signal?.throwIfAborted();
      return { ...base, error: userError(cause, { code: 'novel_stats_unavailable', message: '暂时无法核对这部小说的已提交正文统计。' }) };
    }
    try { verify(work); } catch (cause) { return unavailable(cause); }
    return { ...base, ...counts };
  }

  async function list(signal?: AbortSignal): Promise<NovelLibraryWork[]> {
    return boundedRead(async () => {
      const data = await load(signal);
      const works: NovelLibraryWork[] = [];
      for (const work of data.entries) {
        signal?.throwIfAborted();
        if (work.stage === 'ready') works.push(await describe(work, signal));
      }
      return works.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }, signal);
  }

  async function resolve(novelId: unknown, { write = false }: { write?: boolean } = {}): Promise<VerifiedNovelWork> {
    const work = await getWork(novelId);
    verify(work, write);
    return verified(work);
  }

  async function findByPath(path: unknown): Promise<VerifiedNovelWork | null> {
    if (!validPath(path)) return null;
    const data = await load();
    const works = data.entries.filter((item): item is Work => item.stage === 'ready');
    const exact = works.find((item) => item.path === absolute(path));
    if (exact) { verify(exact); return verified(exact); }
    let actual: ReturnType<typeof checkedDirectory>;
    try { actual = checkedDirectory(path, false); } catch { return null; }
    const found = works.find((item) => item.path === actual.path && item.rootId === actual.rootId);
    if (!found) return null;
    verify(found);
    return verified(found);
  }

  /** Generic filesystem APIs use this guard, not the authenticated ID lookup. A missing space never widens access. */
  async function containsPath(path: string): Promise<boolean> {
    if (!validPath(path)) return false;
    const logical = absolute(path);
    const actual = canonicalCandidate(logical);
    const privateRoot = canonicalCandidate(directory);
    const entries = (await load()).entries;
    if (insideOrEqual(directory, logical) || insideOrEqual(privateRoot, actual)
        || entries.some((item) => insideOrEqual(item.path, logical) || insideOrEqual(item.path, actual))) return true;
    const ancestors = ancestorIds(actual);
    const stateRoot = statMaybe(privateRoot);
    if (stateRoot?.isDirectory() && ancestors.has(identity(stateRoot))) return true;
    // Compare directory identity on case-folding filesystems without lowercasing the path on case-sensitive volumes.
    const fold = (value: string) => value.normalize('NFC').toLowerCase();
    return entries.some((item) => {
      if (ancestors.has(item.rootId)) return true;
      try {
        // Also guard a replaced directory at the same spelling/case alias, but never follow a rebind to a different path.
        const current = statMaybe(item.path);
        return Boolean(current?.isDirectory() && ancestors.has(identity(current)) && fold(realpathSync.native(item.path)) === fold(item.path));
      } catch { return false; }
    });
  }

  async function create(input: { novelId?: unknown; title?: unknown; path?: unknown; confirm?: unknown }, signal?: AbortSignal): Promise<NovelLibraryWork> {
    const { novelId, path } = input ?? {};
    const title = typeof input?.title === 'string' ? input.title.trim() : input?.title;
    signal?.throwIfAborted();
    if (input?.confirm !== true) return error('novel_create_confirmation_required', '请先确认将专用空文件夹用于这部小说。');
    if (!validId(novelId) || !validTitle(title) || !validPath(path)) return error('novel_create_invalid', '请填写有效书名并选择小说专用空文件夹。');
    const result = await mutation(async () => {
      signal?.throwIfAborted();
      const data = await load(signal);
      const directoryInfo = checkedDirectory(path, true);
      const existing = data.entries.find((item) => item.novelId.toLowerCase() === novelId.toLowerCase());
      if (existing && (existing.novelId !== novelId || existing.title !== title || existing.path !== directoryInfo.path || existing.rootId !== directoryInfo.rootId)) {
        return error('novel_create_id_conflict', '此创建标识已用于另一项小说创建，请重新发起创建。');
      }
      if (existing?.stage === 'ready') {
        verify(existing, true);
        return { work: existing, created: false };
      }

      const { path: canonical } = directoryInfo;
      const ancestors = ancestorIds(canonical);
      if (overlaps(canonical, canonicalCandidate(directory)) || data.entries.some((item) => item !== existing && (
        overlaps(canonical, item.path) || ancestors.has(item.rootId) || ancestorIds(item.path).has(directoryInfo.rootId)
      ))) return error('novel_directory_overlap', '选择的文件夹与已登记或创建中的小说目录重叠，请另选专用空文件夹。');

      let intent = existing;
      if (!intent?.workspaceId) {
        const wsRegistry = registry();
        const controller = options.workspaceController();
        if (typeof wsRegistry.resolveByPath !== 'function' || typeof controller?.create !== 'function') {
          return error('novel_workspace_unavailable', '当前 DSH 不提供创建独立空间所需的服务。');
        }
        let occupied: Awaited<ReturnType<WorkspaceRegistry['resolveByPath']>>;
        try { occupied = await wsRegistry.resolveByPath(canonical); } catch {
          return error('novel_workspace_unavailable', '无法核对该目录是否已有 DSH 空间，请检查目录后重试。');
        }
        signal?.throwIfAborted();
        if (occupied) {
          if (intent) return error('novel_creation_ownership_unknown', '已有 DSH 空间，但无法证明它属于本次未完成的创建；不会自动认领，请另选空文件夹。');
          return error('novel_workspace_occupied', '该目录已绑定 DSH 空间，请另选专用空文件夹。');
        }
        verifyDirectory({ novelId, title, ...directoryInfo, createdAt: '' }, true);
        try {
          if (!isEmpty(canonical)) return error('novel_directory_not_empty', '该文件夹非空，不能用于创建新小说。');
        } catch (cause) {
          if (cause instanceof NovelError) throw cause;
          return error('novel_directory_inaccessible', '无法检查小说目录内容，请检查目录权限。');
        }
        if (!intent) {
          intent = { stage: 'pending', novelId, title, ...directoryInfo, createdAt: new Date().toISOString(), receipts: {} };
          data.entries.push(intent);
          publish(data);
        }
        // Once the confirmed intent is durable, disconnect is not interpreted as rollback.
        let created: Awaited<ReturnType<WorkspaceController['create']>>;
        try { created = await controller.create({ path: canonical }); } catch {
          return error('novel_workspace_create_failed', 'DSH 空间注册未确认，请重试；若空间归属无法确定，将不会自动认领。');
        }
        if (created?.created !== true || !validWorkspaceId(created.workspace?.workspaceId) || created.workspace.path !== canonical) {
          return error('novel_creation_ownership_unknown', 'DSH 未确认本次操作新建了对应空间；不会认领已有空间，请另选空文件夹。');
        }
        intent.workspaceId = created.workspace.workspaceId;
        publish(data);
      }

      const workspaceId = intent.workspaceId!;
      verify({ ...intent, workspaceId }, true);
      const plan = skeleton(intent);
      try {
        checkScaffold(intent, plan);
        for (const [entry, body] of plan) {
          if (Object.hasOwn(intent.receipts, entry)) continue;
          intent.receipts[entry] = createScaffoldEntry(intent, entry, body);
          publish(data);
        }
        checkScaffold(intent, plan);
      } catch (cause) {
        if (cause instanceof NovelError) throw cause;
        if (fsCode(cause) === 'EEXIST') return unknownScaffold();
        return error('novel_scaffold_write_failed', '无法完成小说目录初始化，请检查目录权限后用同一次创建重试。');
      }
      verify({ ...intent, workspaceId }, true);
      const { path: boundPath, rootId, createdAt } = intent;
      const work: Work = { stage: 'ready', novelId, title, path: boundPath, rootId, createdAt, workspaceId };
      data.entries[data.entries.indexOf(intent)] = work;
      publish(data);
      return { work, created: true };
    });
    if (result.created) return { ...summary(result.work), chapterCount: 0, totalWords: 0 };
    return boundedRead(() => describe(result.work, signal), signal);
  }

  async function read(novelId: unknown, chapter?: unknown, signal?: AbortSignal): Promise<NovelLibraryRead> {
    if (chapter !== undefined && (typeof chapter !== 'number' || !Number.isSafeInteger(chapter) || chapter < 1)) {
      return error('novel_chapter_invalid', '章号必须是正整数。');
    }
    return boundedRead(async () => {
      const work = await getWork(novelId, signal);
      verify(work);
      const chapters = await committedChapters(work.path, signal);
      verify(work);
      if (chapter === undefined) return { chapters: chapters.map(({ chapter, title }) => ({ chapter, title })) };
      const item = chapters.find((candidate) => candidate.chapter === chapter);
      if (!item) return error('novel_chapter_not_committed', '该章不在已提交的正文清单内。');
      const content = await readCommittedBody(work.path, item, signal);
      verify(work);
      return { chapter: item.chapter, title: item.title, content };
    }, signal);
  }

  const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
  const coverRel = (work: Work) => `covers/${digest(work.novelId)}`;

  async function cover(novelId: unknown, signal?: AbortSignal): Promise<string | null> {
    return boundedRead(async () => {
      const work = await getWork(novelId, signal);
      verify(work);
      if (!work.cover) return null;
      try {
        const file = directPath(storageRoot()!, `${coverRel(work)}/${work.cover.key}`, 'file');
        const bytes = await readRegular(file, MAX_NOVEL_COVER_BYTES, signal);
        return digest(bytes) === work.cover.digest ? `data:${work.cover.mime};base64,${bytes.toString('base64')}` : null;
      } catch { signal?.throwIfAborted(); return null; }
    }, signal);
  }

  async function saveCover(novelId: unknown, value: unknown): Promise<{ cover: string | null }> {
    return mutation(async () => {
      if (!validId(novelId)) return error('novel_id_invalid', '小说作品 ID 无效。');
      const data = await load();
      const work = data.entries.find((item): item is Work => item.stage === 'ready' && item.novelId === novelId);
      if (!work) return error('novel_not_found', '当前 profile 中不存在这部已登记的小说。');
      verify(work);
      const image = value === null ? null : validateNovelCover(value);
      const previous = work.cover;
      if (!image && !previous) return { cover: null };
      const root = storageRoot()!;
      let blob: { path: string; id: string } | undefined;
      try {
        if (image) {
          for (const rel of ['covers', coverRel(work)]) {
            const path = join(root, rel);
            try { mkdirSync(path, { mode: 0o700 }); } catch (cause) { if (fsCode(cause) !== 'EEXIST') throw cause; }
            directPath(root, rel, 'directory');
          }
          const key = randomUUID();
          const path = join(root, coverRel(work), key);
          blob = { path, id: createRegular(path, image.bytes, 0o600) };
          work.cover = { key, digest: image.digest, mime: image.mime };
        } else delete work.cover;
        publish(data);
      } catch {
        if (blob) removeOwnedRegular(blob.path, blob.id);
        return error('novel_cover_write_failed', '无法保存小说封面；旧封面保持不变。');
      }
      if (previous) {
        try {
          const file = directPath(root, `${coverRel(work)}/${previous.key}`, 'file');
          removeOwnedRegular(file, identity(lstatSync(file, { bigint: true })));
        } catch { /* missing/broken previous blob does not affect committed metadata */ }
      }
      return { cover: image ? `data:${image.mime};base64,${image.bytes.toString('base64')}` : null };
    });
  }

  return { list, create, resolve, findByPath, containsPath, read, cover, saveCover };
}
