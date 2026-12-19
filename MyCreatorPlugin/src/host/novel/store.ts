/**
 * 小说工作区文件层：路径防穿越、原子写入、hash、状态读取、章号匹配与受保护路径快照。
 * 约定：这里只处理文件事实，不调用模型，也不读派生视图作为权威。
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { NovelError } from './errors.ts';
import {
  chapterFileName,
  outlineBodyChars,
  parseChapterFileName,
  parseOutlineChapter,
  validateNovelState,
  type NovelState,
} from './schema.ts';

export const NOVEL_DIR = '.novel';
export const STATE_REL = '追踪/state.json';
export const DERIVED_VIEWS: Record<string, string> = {
  '追踪/上下文.md': 'context',
  '追踪/伏笔.md': 'foreshadows',
  '追踪/时间线.md': 'timeline',
};
export const DERIVED_PATHS = Object.keys(DERIVED_VIEWS);

export function normalizeText(text: string): string {
  return String(text ?? '').replace(/\r\n?/g, '\n');
}

export function contentHash(text: string | Buffer): string {
  const payload = typeof text === 'string' ? normalizeText(text) : text;
  return `sha256-12:${createHash('sha256').update(payload).digest('hex').slice(0, 12)}`;
}

export function shortHash(text: string | Buffer): string {
  return contentHash(text).slice('sha256-12:'.length);
}

/** 解析根目录内相对路径，拒绝 `..` 与符号链接逃逸。 */
export function resolveNovelPath(rootDir: string, relPath: string): string {
  const root = realpathSync(resolve(rootDir));
  const candidate = resolve(root, relPath);
  const rel = relative(root, candidate);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new NovelError('novel_path_escape', `路径越界：${relPath}`);
  }
  if (existsSync(candidate)) {
    const actual = realpathSync(candidate);
    const actualRel = relative(root, actual);
    if (!actualRel || actualRel.startsWith('..') || isAbsolute(actualRel)) {
      throw new NovelError('novel_path_escape', `符号链接越界：${relPath}`);
    }
    return actual;
  }
  const parent = dirname(candidate);
  if (existsSync(parent)) {
    const actualParent = realpathSync(parent);
    const parentRel = relative(root, actualParent);
    if (parentRel.startsWith('..') || isAbsolute(parentRel)) {
      throw new NovelError('novel_path_escape', `父目录越界：${relPath}`);
    }
  }
  return candidate;
}

export function writeAtomic(target: string, data: string | Buffer): void {
  mkdirSync(dirname(target), { recursive: true });
  const tmp = `${target}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  try {
    writeFileSync(tmp, data);
    renameSync(tmp, target);
  } catch (error) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      /* ignore cleanup failure */
    }
    throw error;
  }
}

export function writeNovelFile(rootDir: string, relPath: string, data: string | Buffer): string {
  const target = resolveNovelPath(rootDir, relPath);
  writeAtomic(target, data);
  return target;
}

export function readNovelFile(rootDir: string, relPath: string): string {
  const target = resolveNovelPath(rootDir, relPath);
  return readFileSync(target, 'utf8');
}

export function readJsonFile<T = any>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function readJsonIfExists<T = any>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    return readJsonFile<T>(file);
  } catch {
    return null;
  }
}

export function createInitialNovelState(title = '未命名小说'): NovelState {
  return {
    schema_version: 1,
    state_revision: 0,
    last_chapter: 0,
    book: {
      title,
      min_words_per_chapter: 2000,
      target_words_per_chapter: 3000,
      context_budget_chars: 12000,
    },
    character_snapshots: {},
    foreshadows: [],
    timeline_events: [],
    constraints: [],
    next_chapter_commitments: [],
    chapter_summaries: [],
  };
}

export function stateFile(rootDir: string): string {
  return join(rootDir, STATE_REL);
}

export function stateExists(rootDir: string): boolean {
  return existsSync(stateFile(rootDir));
}

export function readNovelState(rootDir: string): NovelState {
  const file = stateFile(rootDir);
  if (!existsSync(file)) {
    throw new NovelError('novel_state_missing', '尚未初始化：缺少 追踪/state.json，请先初始化小说目录');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new NovelError('novel_state_invalid', `追踪/state.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
  const validation = validateNovelState(parsed);
  if (!validation.ok) {
    throw new NovelError('novel_state_invalid', `追踪/state.json 校验失败：${validation.errors.slice(0, 6).join('；')}`, validation.errors);
  }
  return parsed as NovelState;
}

export function tryReadNovelState(rootDir: string): {
  exists: boolean;
  state: NovelState | null;
  errors: string[];
} {
  const file = stateFile(rootDir);
  if (!existsSync(file)) return { exists: false, state: null, errors: ['缺少 追踪/state.json'] };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    const validation = validateNovelState(parsed);
    return { exists: true, state: validation.ok ? (parsed as NovelState) : null, errors: validation.errors };
  } catch (error) {
    return { exists: true, state: null, errors: [error instanceof Error ? error.message : String(error)] };
  }
}

export function writeNovelState(rootDir: string, state: NovelState): void {
  writeNovelFile(rootDir, STATE_REL, `${JSON.stringify(state, null, 2)}\n`);
}

export interface NovelOutlineCandidate {
  chapter: number;
  fileName: string;
  path: string;
}

export function listOutlineCandidates(rootDir: string): NovelOutlineCandidate[] {
  const dir = join(rootDir, '大纲');
  if (!existsSync(dir)) return [];
  let entries: string[] = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const out: NovelOutlineCandidate[] = [];
  for (const name of entries) {
    const chapter = parseOutlineChapter(name);
    if (chapter === null) continue;
    out.push({ chapter, fileName: name, path: `大纲/${name}` });
  }
  return out.sort((a, b) => (a.chapter - b.chapter) || a.fileName.localeCompare(b.fileName));
}

export function findOutlineCandidates(rootDir: string, chapter: number): NovelOutlineCandidate[] {
  return listOutlineCandidates(rootDir).filter((item) => item.chapter === chapter);
}

export function readOutlineState(rootDir: string, chapter: number): {
  chapter: number;
  found: boolean;
  ready: boolean;
  chars: number;
  path: string | null;
  ambiguous: boolean;
  candidates: string[];
  reason: string;
} {
  const matches = findOutlineCandidates(rootDir, chapter);
  if (matches.length === 0) {
    return {
      chapter,
      found: false,
      ready: false,
      chars: 0,
      path: null,
      ambiguous: false,
      candidates: [],
      reason: 'missing',
    };
  }
  if (matches.length > 1) {
    return {
      chapter,
      found: true,
      ready: false,
      chars: 0,
      path: null,
      ambiguous: true,
      candidates: matches.map((item) => item.path),
      reason: 'ambiguous',
    };
  }
  const match = matches[0]!;
  let text = '';
  try {
    text = readFileSync(join(rootDir, match.path), 'utf8');
  } catch {
    return {
      chapter,
      found: true,
      ready: false,
      chars: 0,
      path: match.path,
      ambiguous: false,
      candidates: [match.path],
      reason: 'unreadable',
    };
  }
  const chars = outlineBodyChars(text);
  return {
    chapter,
    found: text.length > 0,
    ready: chars >= 40,
    chars,
    path: match.path,
    ambiguous: false,
    candidates: [match.path],
    reason: chars >= 40 ? 'ready' : 'shell',
  };
}

export interface BodyChapterRef {
  chapter: number;
  fileName: string;
  path: string;
}

export function listBodyChapters(rootDir: string): BodyChapterRef[] {
  const out: BodyChapterRef[] = [];
  const rootBody = join(rootDir, '正文.md');
  if (existsSync(rootBody)) {
    out.push({ chapter: 1, fileName: '正文.md', path: '正文.md' });
  }
  const dir = join(rootDir, '正文');
  if (existsSync(dir)) {
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      entries = [];
    }
    for (const name of entries) {
      const chapter = parseChapterFileName(name);
      if (chapter === null) continue;
      if (!name.endsWith('.md')) continue;
      out.push({ chapter, fileName: name, path: `正文/${name}` });
    }
  }
  const seen = new Set<string>();
  return out
    .filter((item) => {
      if (seen.has(item.path)) return false;
      seen.add(item.path);
      return true;
    })
    .sort((a, b) => (a.chapter - b.chapter) || a.path.localeCompare(b.path));
}

export function findBodyChapter(rootDir: string, chapter: number): BodyChapterRef | null {
  return listBodyChapters(rootDir).find((item) => item.chapter === chapter) || null;
}

export function readBodyChapterText(rootDir: string, chapter: number): { path: string; text: string } | null {
  const entry = findBodyChapter(rootDir, chapter);
  if (!entry) return null;
  try {
    return { path: entry.path, text: readFileSync(join(rootDir, entry.path), 'utf8') };
  } catch {
    return null;
  }
}

export function targetChapterPath(rootDir: string, chapter: number): string {
  return findBodyChapter(rootDir, chapter)?.path || chapterFileName(chapter);
}

/** 统计正文字数：仅正文文件，去空白；`.novel/`、state.json 与派生视图绝不进入。 */
export function countNovelWords(rootDir: string): { totalWords: number; chapterCount: number } {
  let totalWords = 0;
  const chapters = listBodyChapters(rootDir);
  for (const item of chapters) {
    try {
      totalWords += normalizeText(readFileSync(join(rootDir, item.path), 'utf8')).replace(/\s+/g, '').length;
    } catch {
      /* ignore unreadable */
    }
  }
  return { totalWords, chapterCount: chapters.length };
}

export function listFilePathsRecursive(dir: string, base = dir, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  let entries: Array<{ name: string; isDirectory(): boolean; isFile(): boolean }> = [];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) listFilePathsRecursive(full, base, out);
    else if (entry.isFile()) out.push(relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

export interface ProtectedSnapshot {
  files: Array<{ path: string; hash: string; contentBase64: string }>;
  dirs: string[];
  hash: string;
}

const PROTECTED_ROOTS = ['正文', '追踪', '大纲', '设定'];

/** 阶段前后对比：覆盖 正文/、追踪/、大纲/、设定/ 的全部文件。 */
export function snapshotProtected(rootDir: string): ProtectedSnapshot {
  const files: ProtectedSnapshot['files'] = [];
  const dirs: string[] = [];
  for (const relDir of PROTECTED_ROOTS) {
    const fullDir = join(rootDir, relDir);
    if (!existsSync(fullDir)) continue;
    dirs.push(relDir);
    for (const rel of listFilePathsRecursive(fullDir)) {
      const abs = join(fullDir, rel);
      let info: ReturnType<typeof statSync> | null = null;
      try {
        info = statSync(abs);
      } catch {
        continue;
      }
      if (!info.isFile()) continue;
      const buf = readFileSync(abs);
      const path = `${relDir}/${rel}`;
      files.push({ path, hash: contentHash(buf), contentBase64: buf.toString('base64') });
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  const hash = contentHash(files.map((f) => `${f.path}:${f.hash}`).join('\n'));
  return { files, dirs, hash };
}

export function diffProtected(snapshot: ProtectedSnapshot, rootDir: string): Array<{
  path: string;
  kind: 'modified' | 'added' | 'deleted';
}> {
  const current = snapshotProtected(rootDir);
  const before = new Map(snapshot.files.map((item) => [item.path, item.hash]));
  const after = new Map(current.files.map((item) => [item.path, item.hash]));
  const changes: Array<{ path: string; kind: 'modified' | 'added' | 'deleted' }> = [];
  for (const [path, hash] of before) {
    if (!after.has(path)) changes.push({ path, kind: 'deleted' });
    else if (after.get(path) !== hash) changes.push({ path, kind: 'modified' });
  }
  for (const path of after.keys()) {
    if (!before.has(path)) changes.push({ path, kind: 'added' });
  }
  return changes;
}

/** 模型越界修改时恢复原文件，保证守卫/审稿失败时不留下污染。 */
export function restoreProtected(snapshot: ProtectedSnapshot, rootDir: string): void {
  const current = snapshotProtected(rootDir);
  const original = new Map(snapshot.files.map((item) => [item.path, item]));
  for (const item of current.files) {
    if (original.has(item.path)) continue;
    try {
      rmSync(join(rootDir, item.path), { force: true });
    } catch {
      /* ignore */
    }
  }
  for (const item of snapshot.files) {
    const target = join(rootDir, item.path);
    mkdirSync(dirname(target), { recursive: true });
    writeAtomic(target, Buffer.from(item.contentBase64, 'base64'));
  }
  // 删掉保护目录中新增的空目录
  try {
    const now = snapshotProtected(rootDir);
    if (now.hash !== snapshot.hash) {
      // 第二遍兜底：仍以原快照内容为准
      for (const item of snapshot.files) {
        writeAtomic(join(rootDir, item.path), Buffer.from(item.contentBase64, 'base64'));
      }
    }
  } catch {
    /* ignore */
  }
}

export function listDerivedMissing(rootDir: string): string[] {
  return DERIVED_PATHS.filter((rel) => !existsSync(join(rootDir, rel)));
}

export function isProjectionFile(rootDir: string, rel: string): boolean {
  const full = join(rootDir, rel);
  if (!existsSync(full)) return false;
  try {
    const head = readFileSync(full, 'utf8').split('\n')[0] || '';
    return /^> 由 MyCreator 投影生成 · 依据 state_revision=\d+ · 请勿手改/.test(head);
  } catch {
    return false;
  }
}

export function readNovelSummaryCounts(rootDir: string, state: NovelState | null): {
  openForeshadows: number;
  chapterWords: number;
  chapterCount: number;
} {
  const words = countNovelWords(rootDir);
  const openForeshadows = state
    ? state.foreshadows.filter((item) => item.status !== 'resolved' && item.status !== 'superseded').length
    : 0;
  return { openForeshadows, chapterWords: words.totalWords, chapterCount: words.chapterCount };
}
