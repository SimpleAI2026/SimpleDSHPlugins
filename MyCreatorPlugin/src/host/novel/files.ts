import { opendirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, sep } from 'node:path';
import { NovelError } from './errors.ts';
import { directPath, readRegular, statMaybe, utf8, writeAtomicPrivate } from './library-fs.ts';

const MANAGED_DIRECTORIES = ['大纲', '设定', '正文', '追踪', '.novel'];
const FILE_LIMIT = 512 * 1024;

function unsafeFile(path: string): never {
  throw new NovelError('novel_file_unsafe', `小说文件路径无效、含链接或已被替换：${path}`);
}

/** The legacy pipeline reads several structured directories via synchronous
 * helpers. Refuse linked or non-regular entries before giving it a book root. */
export function assertNovelPipelineTree(root: string): void {
  if (realpathSync(root) !== root) unsafeFile('小说目录');
  const dirs: Array<[string, number]> = [];
  for (const directory of MANAGED_DIRECTORIES) {
    const info = statMaybe(join(root, directory));
    if (!info) continue;
    if (!info.isDirectory()) unsafeFile(directory);
    dirs.push([directory, 1]);
  }
  const shortBody = statMaybe(join(root, '正文.md'));
  if (shortBody && (!shortBody.isFile() || shortBody.nlink !== 1n)) unsafeFile('正文.md');
  let visited = 0;
  while (dirs.length) {
    const [relative, depth] = dirs.pop()!;
    const path = join(root, relative);
    if (!statMaybe(path)?.isDirectory() || realpathSync(path) !== path) unsafeFile(relative);
    const dir = opendirSync(path);
    try {
      for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
        if (++visited > 50_000 || depth > 32) throw new NovelError('novel_files_limit', '小说目录超出流水线检查范围，请移出与创作无关的目录或文件');
        const path = `${relative}/${entry.name}`;
        if (entry.isDirectory()) dirs.push([path, depth + 1]);
        else {
          const file = statMaybe(join(root, path));
          if (!file?.isFile() || file.nlink !== 1n) unsafeFile(path);
        }
      }
    } finally { dir.closeSync(); }
  }
}

function normalizeRelative(raw: unknown): string {
  const input = typeof raw === 'string' ? raw.trim() : '';
  if (!input || isAbsolute(input) || input.split('/').some((part) => (
    !part || part === '.' || part === '..' || /[\\\0]/u.test(part) || (sep === '\\' && part.includes(':'))
  ))) throw new NovelError('novel_path_invalid', '需要作品目录内的相对文件路径');
  return input;
}

export async function readNovelEditorFile(root: string, rawPath: unknown, signal?: AbortSignal) {
  const path = normalizeRelative(rawPath);
  const target = directPath(root, path, 'file');
  const bytes = await readRegular(target, FILE_LIMIT, signal);
  return { path, content: utf8(bytes), size: bytes.length };
}

export function writeNovelEditorFile(root: string, rawPath: unknown, content: unknown, signal?: AbortSignal) {
  const path = normalizeRelative(rawPath);
  if (path.toLowerCase() === '.novel' || path.toLowerCase().startsWith('.novel/') || /^追踪\/(state\.json|上下文\.md|伏笔\.md|时间线\.md)$/i.test(path)) {
    throw new NovelError('novel_readonly', '运行产物、权威状态和派生视图为只读');
  }
  if (typeof content !== 'string') throw new NovelError('novel_content_invalid', '需要文本内容');
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > FILE_LIMIT) throw new NovelError('novel_file_too_large', '小说工作台只支持保存不大于 512 KiB 的文本');
  const target = join(root, path);
  const parent = path.slice(0, path.lastIndexOf('/'));
  if (path.includes('/')) directPath(root, parent, 'directory');
  const existing = statMaybe(target);
  if (existing && (!existing.isFile() || existing.nlink !== 1n)) unsafeFile(path);
  if (realpathSync(dirname(target)) !== dirname(target)) unsafeFile(path);
  signal?.throwIfAborted();
  writeAtomicPrivate(target, content);
  return { path, bytes };
}
