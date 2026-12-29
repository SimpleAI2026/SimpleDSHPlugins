import { createHash, randomUUID } from 'node:crypto';
import { accessSync, constants, lstatSync, mkdirSync, opendirSync, realpathSync, rmdirSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve as absolute } from 'node:path';
import { MAX_NOVEL_COVER_BYTES } from '../../shared/novel-cover.ts';
import { isNovelTemplateId, isNovelTemplateVersion, type NovelTemplateId, type NovelTemplateMetadata } from '../../shared/novel-template.ts';
import { NovelError } from './errors.ts';
import { committedChapters, countCommittedBody, readCommittedBody, type LibraryChapter } from './library-chapters.ts';
import { isCoverMime, validateNovelCover, type CoverMime } from './library-cover.ts';
import {
  createRegular, directPath, FileChangedError, fsCode, identity, insideOrEqual, matchesOwnedText, readRegular, removeOwnedRegular, statMaybe, utf8, writeAtomicPrivate,
} from './library-fs.ts';
import { initialNovelSkeleton } from './scaffold.ts';
import { currentNovelTemplate, listNovelTemplates } from './templates.ts';

const ID = /^[A-Za-z0-9_-]{1,128}$/u;
const FILE_ID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/u;
const FILE_DIGEST = /^[a-f\d]{64}$/u;
const FS_ID = /^-?\d+:\d+$/u;
const STORE_LIMIT = 8 * 1024 * 1024;
const MAX_TITLE = 200;

interface WorkspaceEnvironmentInfo {
  resources?: Array<{ kind?: string; path?: string }>;
}
interface WorkspaceEntityInfo {
  id: string;
  defaultEnvironmentId?: string;
  path?: string;
  cwd?: string;
  sessionIds: readonly string[];
}
interface WorkspaceEnvironmentStore {
  mainDirectory?(environmentId: string): string | undefined;
  get?(environmentId: string): WorkspaceEnvironmentInfo | undefined;
}
interface WorkspaceRegistry {
  get(id: string): WorkspaceEntityInfo | undefined;
  resolveByPath(path: string): Promise<WorkspaceEntityInfo | undefined>;
  delete?(id: string): Promise<boolean | void>;
  environments?: WorkspaceEnvironmentStore;
}
interface WorkspaceController {
  create(input: { path: string }): Promise<{ workspace: { workspaceId: string; path: string }; created: boolean }>;
}
interface Options {
  directory: string;
  workspaceRegistry: () => WorkspaceRegistry | undefined;
  workspaceController: () => WorkspaceController | undefined;
  /** Optional guard: true when the work still has an unfinished chapter run. A throw is treated as "unknown" and blocks removal. */
  hasActiveRun?: (path: string) => boolean | Promise<boolean>;
}

export interface NovelLibraryWork extends NovelTemplateMetadata {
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
interface Binding extends NovelTemplateMetadata { novelId: string; title: string; path: string; rootId: string; createdAt: string; templateLaunch?: true }
interface Work extends Binding { stage: 'ready'; workspaceId: string; cover?: CoverPointer }
interface Intent extends Binding { stage: 'pending'; workspaceId?: string; receipts: Record<string, string> }
interface Library { version: 2; entries: Array<Work | Intent>; templateTargets?: Partial<Record<NovelTemplateId, string>> }
export type VerifiedNovelWork = Pick<Work, 'novelId' | 'title' | 'path' | 'workspaceId' | 'createdAt'> & NovelTemplateMetadata;
export type NovelLibraryRead = { chapters: LibraryChapter[] } | (LibraryChapter & { content: string });
export type NovelTemplateTarget = { state: 'empty'; pending?: true } | { state: 'ready'; work: NovelLibraryWork } | { state: 'choose'; works: NovelLibraryWork[] };

const mutationQueues = new Map<string, Promise<void>>();

function error(code: string, message: string, details?: unknown): never {
  throw new NovelError(code, message, details);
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
  if (!object(value) || value.version !== 2 || !Array.isArray(value.entries)) return false;
  if (value.templateTargets !== undefined && (!object(value.templateTargets)
      || !Object.entries(value.templateTargets).every(([templateId, novelId]) => isNovelTemplateId(templateId) && validId(novelId)))) return false;
  const ids = new Set<string>();
  const workspaceIds = new Set<string>();
  const paths = new Set<string>();
  const roots = new Set<string>();
  for (const item of value.entries) {
    if (!object(item) || !validId(item.novelId) || !validTitle(item.title) || !validPath(item.path) || absolute(item.path) !== item.path
        || !validFsId(item.rootId) || typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt))
        || ids.has(item.novelId.toLowerCase()) || paths.has(item.path) || roots.has(item.rootId)) return false;
    if (item.templateId !== undefined && !isNovelTemplateId(item.templateId)) return false;
    if (item.templateVersion !== undefined && (item.templateId === undefined || !isNovelTemplateVersion(item.templateVersion))) return false;
    if (item.templateLaunch !== undefined && (item.templateLaunch !== true || item.templateVersion === undefined)) return false;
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

function matchesTemplate<T extends NovelTemplateId>(item: Work | Intent, templateId: T): item is Work & { templateId: T } {
  return item.stage === 'ready' && item.templateId === templateId;
}

function staleTemplateTarget(): never {
  return error('novel_template_target_stale', '模板关联的作品登记已失效；不会切换到其他作品或另建新书。');
}

function assignedTemplateWork(data: Library, templateId: NovelTemplateId): Work | undefined {
  const targets = data.templateTargets;
  if (!targets || !Object.hasOwn(targets, templateId)) return;
  const work = data.entries.find((item): item is Work => matchesTemplate(item, templateId) && item.novelId === targets[templateId]);
  return work ?? staleTemplateTarget();
}

function templateInitializationPending(): never {
  return error('novel_template_initialization_pending', '该模板已有未完成的初始化；请使用原书名、原目录和同一次确认重试，不会另建作品。');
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

const FINDER_METADATA = '.DS_Store';

function isEmpty(path: string): boolean {
  for (const name of directoryNames(path)) if (name !== FINDER_METADATA) return false;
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

function realpathOrAbsolute(path: string): string {
  try { return realpathSync.native(path); } catch { return absolute(path); }
}

function workspaceMainPath(registry: WorkspaceRegistry, workspace: WorkspaceEntityInfo): { path?: string; unreadable?: boolean } {
  const envId = typeof workspace.defaultEnvironmentId === 'string' && workspace.defaultEnvironmentId
    ? workspace.defaultEnvironmentId : undefined;
  let mainFailed = false;
  if (envId && typeof registry.environments?.mainDirectory === 'function') {
    try {
      const value = registry.environments.mainDirectory(envId);
      if (typeof value === 'string' && value) return { path: value };
    } catch (cause) {
      if ((cause as { code?: string } | null)?.code !== 'ENVIRONMENT_UNKNOWN') mainFailed = true;
    }
  }
  if (envId && typeof registry.environments?.get === 'function') {
    try {
      const found = registry.environments.get(envId)?.resources?.find((resource) => typeof resource?.path === 'string' && resource.path);
      if (found?.path) return { path: found.path };
    } catch { mainFailed = true; }
  }
  if (typeof workspace.path === 'string' && workspace.path) return { path: workspace.path };
  if (typeof workspace.cwd === 'string' && workspace.cwd) return { path: workspace.cwd };
  return mainFailed ? { unreadable: true } : {};
}

function templateMetadata({ templateId, templateVersion }: NovelTemplateMetadata): NovelTemplateMetadata {
  return {
    ...(templateId === undefined ? {} : { templateId }),
    ...(templateVersion === undefined ? {} : { templateVersion }),
  };
}

function verified(work: Work): VerifiedNovelWork {
  const { novelId, title, path, workspaceId, createdAt } = work;
  return { novelId, title, path, workspaceId, createdAt, ...templateMetadata(work) };
}

function summary(work: Work): NovelLibraryWork {
  const { novelId, title, workspaceId, createdAt, cover } = work;
  return { novelId, title, workspaceId, createdAt, available: true, hasCover: Boolean(cover), ...templateMetadata(work) };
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
  for (const [path, body] of initialNovelSkeleton(intent.title, intent.createdAt, intent)) {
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
      if (name === FINDER_METADATA) continue;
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
  // Releases before 0.11 wrote library.json. That file is never opened, changed or removed.
  const indexName = 'library-v2.json';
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
      if (!root || !statMaybe(join(root, indexName))) return { version: 2, entries: [] };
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
    let workspace: WorkspaceEntityInfo | undefined;
    try { workspace = wsRegistry.get(work.workspaceId); } catch {
      return error('novel_workspace_unavailable', '无法查询小说绑定的 DSH 空间，请稍后重试。');
    }
    if (!workspace || workspace.id !== work.workspaceId) return error('novel_workspace_missing', '小说绑定的 DSH 空间不存在；不会重新注册或切换空间。');
    const main = workspaceMainPath(wsRegistry, workspace);
    if (main.unreadable) return error('novel_workspace_unavailable', '无法读取小说绑定空间的主目录信息，请稍后重试。');
    if (!main.path || !validPath(main.path)) return error('novel_workspace_missing', '小说绑定空间的默认目录环境不存在；不会自动重绑或新建空间。');
    if (realpathOrAbsolute(main.path) === work.path) return;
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

  async function templateTarget(templateId: unknown, novelId?: unknown, signal?: AbortSignal): Promise<NovelTemplateTarget> {
    signal?.throwIfAborted();
    if (!isNovelTemplateId(templateId)) return error('novel_template_invalid', '请选择内置小说模板。');
    if (novelId !== undefined) {
      if (!validId(novelId)) return error('novel_id_invalid', '小说作品 ID 无效。');
      const work = await mutation(async () => {
        const data = await load(signal);
        const assigned = assignedTemplateWork(data, templateId);
        const selected = data.entries.find((item): item is Work => matchesTemplate(item, templateId) && item.novelId === novelId);
        if (!selected) return error('novel_template_work_not_found', '当前 profile 中没有这部与模板匹配的已登记作品。');
        if (assigned) {
          if (assigned.novelId !== selected.novelId) return error('novel_template_target_conflict', '该模板已关联另一部作品；请重新查看当前关联。');
          return assigned;
        }
        // A new explicit selection must pass binding verification. A stored association, once made, stays intact even if unavailable.
        signal?.throwIfAborted();
        verify(selected);
        (data.templateTargets ??= {})[templateId] = selected.novelId;
        publish(data);
        return selected;
      });
      return boundedRead(async () => ({ state: 'ready', work: await describe(work, signal) }), signal);
    }

    return boundedRead(async () => {
      const data = await load(signal);
      const assigned = assignedTemplateWork(data, templateId);
      if (assigned) return { state: 'ready', work: await describe(assigned, signal) };
      const works = data.entries.filter((item) => matchesTemplate(item, templateId));
      if (works.length === 1) return { state: 'ready', work: await describe(works[0]!, signal) };
      if (!works.length) {
        const intents = data.entries.filter((item) => item.stage === 'pending' && item.templateId === templateId);
        // Do not expose an incomplete work or its binding. The browser can retry with its own original confirmation receipt.
        if (intents.length === 1 && intents[0]!.templateLaunch) return { state: 'empty', pending: true };
        if (intents.length) return templateInitializationPending();
        return { state: 'empty' };
      }
      const choices: NovelLibraryWork[] = [];
      for (const work of works) {
        signal?.throwIfAborted();
        choices.push(await describe(work, signal));
      }
      return { state: 'choose', works: choices.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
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

  async function checkCreateTarget(data: Library, input: { path?: unknown; novelId?: unknown }, signal?: AbortSignal): Promise<{
    directoryInfo: ReturnType<typeof checkedDirectory>;
    canonical: string;
    existing?: Work | Intent;
  }> {
    signal?.throwIfAborted();
    if (!validPath(input?.path)) return error('novel_create_invalid', '请填写有效书名并选择小说专用空文件夹。');
    const directoryInfo = checkedDirectory(input.path, true);
    const { path: canonical } = directoryInfo;
    const existing = validId(input.novelId)
      ? data.entries.find((item) => item.novelId.toLowerCase() === (input.novelId as string).toLowerCase())
      : undefined;

    const ancestors = ancestorIds(canonical);
    const conflicts = (item: Work | Intent) => item !== existing && item.novelId !== existing?.novelId
      && (overlaps(canonical, item.path) || ancestors.has(item.rootId) || ancestorIds(item.path).has(directoryInfo.rootId));
    if (overlaps(canonical, canonicalCandidate(directory))) {
      return error('novel_directory_overlap', '所选文件夹与插件小说登记存储目录重叠，请另选专用空文件夹。', { conflictKind: 'private' });
    }
    const readyConflict = data.entries.find((item): item is Work => item.stage === 'ready' && conflicts(item));
    if (readyConflict) {
      return error('novel_directory_overlap', `所选文件夹与已登记小说「${readyConflict.title}」的目录重叠，请另选专用空文件夹。`, {
        conflictKind: 'work', novelId: readyConflict.novelId,
      });
    }
    const pendingConflict = data.entries.find((item): item is Intent => item.stage === 'pending' && conflicts(item));
    if (pendingConflict) {
      return error('novel_directory_overlap', `所选文件夹与未完成的创建「${pendingConflict.title}」（${pendingConflict.path}）重叠；可在创建面板清理该未完成记录后重试，或另选专用空文件夹。`, {
        conflictKind: 'pending', pendingNovelId: pendingConflict.novelId,
      });
    }

    if (existing?.stage === 'pending' && existing.workspaceId) {
      verify({ ...existing, workspaceId: existing.workspaceId }, true);
      try { checkScaffold(existing, skeleton(existing)); } catch (cause) {
        if (cause instanceof NovelError) throw cause;
        return error('novel_directory_inaccessible', '无法检查小说目录内容，请检查目录权限。');
      }
      return { directoryInfo, canonical, existing };
    }

    try {
      if (!isEmpty(canonical)) return error('novel_directory_not_empty', '该文件夹非空，不能用于创建新小说。');
    } catch (cause) {
      if (cause instanceof NovelError) throw cause;
      return error('novel_directory_inaccessible', '无法检查小说目录内容，请检查目录权限。');
    }
    const wsRegistry = registry();
    if (typeof wsRegistry.resolveByPath !== 'function') return error('novel_workspace_unavailable', '当前 DSH 不提供创建独立空间所需的服务。');
    let occupied: Awaited<ReturnType<WorkspaceRegistry['resolveByPath']>>;
    try { occupied = await wsRegistry.resolveByPath(canonical); } catch {
      signal?.throwIfAborted();
      return error('novel_workspace_unavailable', '无法核对该目录是否已有 DSH 空间，请检查目录后重试。');
    }
    signal?.throwIfAborted();
    if (occupied) {
      if (existing?.templateLaunch) return error('novel_creation_ownership_unknown', '检测到原目录已有 DSH 空间，但无法确认是本次创建。不会自动认领或删除；请先核对并处理该空间的登记，再用原书名和目录重试。');
      if (existing) return error('novel_creation_ownership_unknown', '已有 DSH 空间，但无法证明它属于本次未完成的创建；不会自动认领，请另选空文件夹。');
      return error('novel_workspace_occupied', '该目录已绑定 DSH 空间，请另选专用空文件夹。');
    }
    return { directoryInfo, canonical, existing };
  }

  async function create(input: { novelId?: unknown; title?: unknown; path?: unknown; confirm?: unknown; templateId?: unknown; templateVersion?: unknown; templateLaunch?: unknown; resumePending?: unknown }, signal?: AbortSignal): Promise<NovelLibraryWork> {
    const { novelId: requestNovelId, path, templateId, templateLaunch, resumePending } = input ?? {};
    const title = typeof input?.title === 'string' ? input.title.trim() : input?.title;
    signal?.throwIfAborted();
    if (input?.confirm !== true) return error('novel_create_confirmation_required', '请先确认将专用空文件夹用于这部小说。');
    if (!validId(requestNovelId) || !validTitle(title) || !validPath(path)) return error('novel_create_invalid', '请填写有效书名并选择小说专用空文件夹。');
    const template = currentNovelTemplate(templateId);
    if ((templateId !== undefined && !template) || input?.templateVersion !== undefined
        || (templateLaunch !== undefined && (templateLaunch !== true || !template))
        || (resumePending !== undefined && (resumePending !== true || templateLaunch !== true))) {
      return error('novel_template_invalid', '请选择内置小说模板；不能提供自定义模板或模板版本。');
    }
    const result = await mutation(async () => {
      signal?.throwIfAborted();
      const data = await load(signal);
      let novelId: string = requestNovelId;
      let directoryInfo: ReturnType<typeof checkedDirectory> | undefined;
      if (resumePending === true && template) {
        // Losing a local tab receipt cannot authorize a new work. The user must
        // explicitly re-confirm the exact title and filesystem identity of the
        // original launch. In that case reuse its durable ID, even after reload.
        const assigned = assignedTemplateWork(data, template.id);
        const selectedDirectory = checkedDirectory(path, true);
        directoryInfo = selectedDirectory;
        const candidates = assigned ? [assigned] : data.entries.filter((item) => item.stage === 'pending');
        const matched = candidates.filter((item) => item.templateLaunch && item.templateId === template.id
          && item.title === title && item.path === selectedDirectory.path && item.rootId === selectedDirectory.rootId);
        if (matched.length !== 1) return error('novel_template_resume_mismatch', '没有找到与原书名和专用目录一致的模板确认。请检查后重试；没有创建新作品。');
        novelId = matched[0]!.novelId;
      }
      const existing = data.entries.find((item) => item.novelId.toLowerCase() === novelId.toLowerCase());
      if (existing && (existing.novelId !== novelId || existing.title !== title
          || existing.templateId !== template?.id || existing.templateLaunch !== templateLaunch)) {
        return error('novel_create_id_conflict', '此创建标识已用于另一项小说创建，请重新发起创建。');
      }
      if (template) {
        if (templateLaunch) {
          const assigned = assignedTemplateWork(data, template.id);
          if (existing?.stage === 'ready') {
            if (assigned?.novelId !== existing.novelId) return staleTemplateTarget();
          } else {
            if (assigned || data.entries.some((item) => matchesTemplate(item, template.id))) {
              return error('novel_template_work_exists', '该模板已有已登记作品，请返回模板续写页；不会重复创建。');
            }
            if (data.entries.some((item) => item !== existing && item.templateId === template.id)) return templateInitializationPending();
          }
        } else if (!existing && data.entries.some((item) => item.stage === 'pending' && item.templateLaunch && item.templateId === template.id)) {
          // Legacy direct creation still permits multiple template works, but cannot fork an active first launch.
          return templateInitializationPending();
        }
      }
      directoryInfo ??= checkedDirectory(path, true);
      if (existing && (existing.path !== directoryInfo.path || existing.rootId !== directoryInfo.rootId)) {
        return error('novel_create_id_conflict', '此创建标识已用于另一项小说创建，请重新发起创建。');
      }
      if (existing?.stage === 'ready') {
        verify(existing, true);
        return { work: existing, created: false };
      }

      const { canonical } = await checkCreateTarget(data, { path, novelId }, signal);

      const intent: Intent = existing ?? {
        stage: 'pending', novelId, title, ...directoryInfo, createdAt: new Date().toISOString(), receipts: {},
        ...(template ? { templateId: template.id, templateVersion: template.version } : {}),
        ...(templateLaunch === true ? { templateLaunch } : {}),
      };
      // Read the pending intent's pinned version before making any new side effects.
      const plan = skeleton(intent);
      if (!intent.workspaceId) {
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
          if (existing?.templateLaunch) return error('novel_creation_ownership_unknown', '检测到原目录已有 DSH 空间，但无法确认是本次创建。不会自动认领或删除；请先核对并处理该空间的登记，再用原书名和目录重试。');
          if (existing) return error('novel_creation_ownership_unknown', '已有 DSH 空间，但无法证明它属于本次未完成的创建；不会自动认领，请另选空文件夹。');
          return error('novel_workspace_occupied', '该目录已绑定 DSH 空间，请另选专用空文件夹。');
        }
        verifyDirectory(intent, true);
        try {
          if (!isEmpty(canonical)) return error('novel_directory_not_empty', '该文件夹非空，不能用于创建新小说。');
        } catch (cause) {
          if (cause instanceof NovelError) throw cause;
          return error('novel_directory_inaccessible', '无法检查小说目录内容，请检查目录权限。');
        }
        if (!existing) {
          data.entries.push(intent);
          publish(data);
        }
        // Once the confirmed intent is durable, disconnect is not interpreted as rollback.
        let created: Awaited<ReturnType<WorkspaceController['create']>>;
        try { created = await controller.create({ path: canonical }); } catch {
          return error('novel_workspace_create_failed', 'DSH 空间注册未确认，请重试；若空间归属无法确定，将不会自动认领。');
        }
        const createdPath = created?.workspace?.path;
        let createdPathMatches = false;
        try { createdPathMatches = validPath(createdPath) && realpathSync.native(createdPath) === canonical; } catch { createdPathMatches = false; }
        if (created?.created !== true || !validWorkspaceId(created.workspace?.workspaceId) || !createdPathMatches) {
          if (templateLaunch) return error('novel_creation_ownership_unknown', 'DSH 没有确认本次创建的空间。不会自动认领或删除；请先核对并处理该目录的空间登记，再用原书名和目录重试。');
          return error('novel_creation_ownership_unknown', 'DSH 未确认本次操作新建了对应空间；不会认领已有空间，请另选空文件夹。');
        }
        intent.workspaceId = created.workspace.workspaceId;
        publish(data);
      }

      const workspaceId = intent.workspaceId!;
      verify({ ...intent, workspaceId }, true);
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
      const work: Work = { stage: 'ready', novelId, title, path: boundPath, rootId, createdAt, workspaceId, ...templateMetadata(intent),
        ...(intent.templateLaunch ? { templateLaunch: true } : {}) };
      data.entries[data.entries.indexOf(intent)] = work;
      // Never publish a selected target until the initialized work is published in the same replacement.
      if (intent.templateLaunch && intent.templateId) (data.templateTargets ??= {})[intent.templateId] = work.novelId;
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

  /**
   * Removes only the registration and plugin-owned cover data. The work directory, its DSH workspace
   * and sessions belong to the author and are never touched. The directory need not still be valid.
   */
  async function remove(novelId: unknown): Promise<{ novelId: string }> {
    return mutation(async () => {
      if (!validId(novelId)) return error('novel_id_invalid', '小说作品 ID 无效。');
      const data = await load();
      const work = data.entries.find((item): item is Work => item.stage === 'ready' && item.novelId === novelId);
      if (!work) return error('novel_not_found', '当前 profile 中不存在这部已登记的小说，可能已被删除；请刷新书架。');
      let active: boolean;
      try { active = options.hasActiveRun ? await options.hasActiveRun(work.path) : false; } catch {
        return error('novel_delete_state_unknown', '无法确认这部小说是否还有进行中的运行，已取消移除。请稍后重试。');
      }
      if (active) return error('novel_delete_run_active', '这部小说还有未完成的运行（进行中、待提交或待恢复）。请先在作品里取消或处理，再从书架移除。');
      data.entries = data.entries.filter((item) => item !== work);
      if (data.templateTargets) {
        const targets = data.templateTargets as Record<string, string>;
        for (const [templateId, target] of Object.entries(targets)) if (target === work.novelId) delete targets[templateId];
        if (!Object.keys(targets).length) delete data.templateTargets;
      }
      publish(data);
      // The registration is already durable; cover cleanup is best effort and leaves only unreferenced bytes on failure.
      if (work.cover) {
        try {
          const root = storageRoot()!;
          const file = directPath(root, `${coverRel(work)}/${work.cover.key}`, 'file');
          removeOwnedRegular(file, identity(lstatSync(file, { bigint: true })));
        } catch { /* missing or foreign file: leave it */ }
        try { rmdirSync(join(storageRoot()!, coverRel(work))); } catch { /* not empty or already gone */ }
      }
      return { novelId: work.novelId };
    });
  }

  async function validateDirectory(input: { path?: unknown; novelId?: unknown }, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const data = await load(signal);
    try {
      const { canonical } = await checkCreateTarget(data, input ?? {}, signal);
      return { valid: true as const, canonicalPath: canonical };
    } catch (cause) {
      signal?.throwIfAborted();
      if ((cause as { name?: string } | null)?.name === 'AbortError') throw cause;
      if (cause instanceof NovelError) {
        const conflictKind = (cause.details as { conflictKind?: unknown } | undefined)?.conflictKind;
        return {
          valid: false as const,
          code: cause.code,
          message: cause.message,
          ...(typeof conflictKind === 'string' ? { conflictKind } : {}),
        };
      }
      return { valid: false as const, code: 'novel_directory_inaccessible', message: '无法检查小说目录，请检查目录权限后重试。' };
    }
  }

  async function pendingList(signal?: AbortSignal) {
    return boundedRead(async () => {
      const data = await load(signal);
      return data.entries
        .filter((item): item is Intent => item.stage === 'pending')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => ({
          novelId: item.novelId,
          title: item.title,
          path: item.path,
          createdAt: item.createdAt,
          ...(item.templateId === undefined ? {} : { templateId: item.templateId }),
          ...(item.templateLaunch ? { templateLaunch: true as const } : {}),
        }));
    }, signal);
  }

  async function discardPending(input: { novelId?: unknown; confirm?: unknown }, signal?: AbortSignal): Promise<{
    novelId: string;
    workspaceRemoved: boolean;
    workspaceKeptReason?: 'has_sessions' | 'path_mismatch' | 'unsupported' | 'not_found';
  }> {
    if (input?.confirm !== true) return error('novel_delete_confirmation_required', '请先确认放弃这条未完成的创建记录；不会删除磁盘目录或文件。');
    if (!validId(input.novelId)) return error('novel_id_invalid', '小说作品 ID 无效。');
    return mutation(async () => {
      signal?.throwIfAborted();
      const data = await load(signal);
      const entry = data.entries.find((item): item is Intent => item.stage === 'pending' && item.novelId === input.novelId);
      if (!entry) return error('novel_not_found', '该未完成的创建记录不存在或已处理，请刷新。');
      let workspaceRemoved = false;
      let workspaceKeptReason: 'has_sessions' | 'path_mismatch' | 'unsupported' | 'not_found' | undefined;
      if (entry.workspaceId) {
        const wsRegistry = registry();
        let workspace: WorkspaceEntityInfo | undefined;
        try { workspace = wsRegistry.get(entry.workspaceId); } catch {
          return error('novel_workspace_unavailable', '无法查询未完成创建绑定的 DSH 空间，请稍后重试。');
        }
        if (!workspace) {
          workspaceKeptReason = 'not_found';
        } else {
          const main = workspaceMainPath(wsRegistry, workspace);
          const mainMatches = Boolean(main.path)
            && (absolute(main.path!) === entry.path || realpathOrAbsolute(main.path!) === entry.path);
          if (!Array.isArray(workspace.sessionIds) || workspace.sessionIds.length > 0) workspaceKeptReason = 'has_sessions';
          else if (!mainMatches) workspaceKeptReason = 'path_mismatch';
          else if (typeof wsRegistry.delete !== 'function') workspaceKeptReason = 'unsupported';
          else {
            signal?.throwIfAborted();
            try {
              const result = await wsRegistry.delete(workspace.id);
              workspaceRemoved = result !== false;
              if (!workspaceRemoved) workspaceKeptReason = 'not_found';
            } catch {
              signal?.throwIfAborted();
              return error('novel_pending_discard_failed', '无法注销未完成创建对应的空 DSH 空间登记；记录已保留，请重试。');
            }
          }
        }
      }
      data.entries = data.entries.filter((item) => item !== entry);
      if (data.templateTargets) {
        const targets = data.templateTargets as Record<string, string>;
        for (const [templateId, target] of Object.entries(targets)) if (target === entry.novelId) delete targets[templateId];
        if (!Object.keys(targets).length) delete data.templateTargets;
      }
      publish(data);
      return {
        novelId: entry.novelId,
        workspaceRemoved,
        ...(workspaceKeptReason ? { workspaceKeptReason } : {}),
      };
    });
  }

  return {
    templates: listNovelTemplates, templateTarget, list, create, resolve, findByPath, containsPath, read, cover, saveCover, remove,
    validateDirectory, pendingList, discardPending,
  };
}
