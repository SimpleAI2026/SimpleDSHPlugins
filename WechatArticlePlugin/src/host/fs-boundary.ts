import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { WxError } from './errors.ts';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export function computeVersion(stat: { mtimeMs: number; size: number; ino?: number }, bytes: Uint8Array): string {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  return `v1:${Math.floor(stat.mtimeMs)}:${stat.size}:${stat.ino ?? 0}:${hash}`;
}

export async function isInsideAnyRoot(targetPath: string, allowedRoots: string[]): Promise<string | null> {
  const resolvedTarget = path.resolve(targetPath);
  for (const root of allowedRoots) {
    if (!root) continue;
    try {
      const canonicalRoot = await fs.realpath(path.resolve(root));
      // Check existing or non-existing target safely
      let canonicalTarget: string;
      try {
        const st = await fs.lstat(resolvedTarget);
        if (st.isSymbolicLink()) {
          throw new WxError('SYMLINK_FORBIDDEN', 'Symbolic links are not allowed');
        }
        canonicalTarget = await fs.realpath(resolvedTarget);
      } catch (err: unknown) {
        if (err instanceof WxError) throw err;
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          const parentReal = await fs.realpath(path.dirname(resolvedTarget)).catch(() => path.dirname(resolvedTarget));
          canonicalTarget = path.join(parentReal, path.basename(resolvedTarget));
        } else {
          continue;
        }
      }
      const rel = path.relative(canonicalRoot, canonicalTarget);
      if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
        return canonicalTarget;
      }
    } catch (err) {
      if (err instanceof WxError) throw err;
    }
  }
  return null;
}

export async function assertSymlinkFreeWithinRoot(rootDir: string, relOrChildPath: string): Promise<string> {
  const canonicalRoot = await fs.realpath(path.resolve(rootDir));
  const candidate = path.isAbsolute(relOrChildPath)
    ? path.resolve(relOrChildPath)
    : path.resolve(canonicalRoot, relOrChildPath);
  const rel = path.relative(canonicalRoot, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new WxError('PATH_OUTSIDE_SCOPE', 'Path escapes allowed root directory');
  }
  const segments = rel.split(path.sep).filter(Boolean);
  let cur = canonicalRoot;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    try {
      const st = await fs.lstat(cur);
      if (st.isSymbolicLink()) {
        throw new WxError('SYMLINK_FORBIDDEN', 'Symbolic links are forbidden inside authorized scope');
      }
    } catch (err: unknown) {
      if (err instanceof WxError) throw err;
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') break;
      throw err;
    }
  }
  return candidate;
}

export async function readMarkdownFile(filePath: string, maxBytes: number): Promise<{ content: string; version: string; sizeBytes: number; realPath: string }> {
  const resolved = path.resolve(filePath);
  let st;
  try {
    st = await fs.lstat(resolved);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new WxError('NOT_FOUND', 'Markdown file not found');
    }
    throw err;
  }
  if (st.isSymbolicLink()) {
    throw new WxError('SYMLINK_FORBIDDEN', 'Symbolic link source files are not allowed');
  }
  if (!st.isFile()) {
    throw new WxError('INVALID_INPUT', 'Target path is not a regular file');
  }
  if (st.size > maxBytes) {
    throw new WxError('SOURCE_TOO_LARGE', `Source file exceeds maxSourceBytes (${maxBytes} bytes)`);
  }
  const realPath = await fs.realpath(resolved);
  const bytes = await fs.readFile(realPath);
  if (bytes.includes(0)) {
    throw new WxError('INVALID_INPUT', 'File contains NUL bytes and is not valid UTF-8 Markdown');
  }
  let content: string;
  try {
    content = utf8Decoder.decode(bytes);
  } catch {
    throw new WxError('INVALID_INPUT', 'File is not valid UTF-8');
  }
  return { content, version: computeVersion(st, bytes), sizeBytes: bytes.byteLength, realPath };
}

export async function writeNewFileCreateIfAbsent(targetPath: string, content: string | Uint8Array): Promise<{ path: string; bytes: number }> {
  const resolved = path.resolve(targetPath);
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  try {
    const handle = await fs.open(resolved, 'wx');
    try {
      await handle.writeFile(bytes);
    } finally {
      await handle.close();
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
      throw new WxError('FILE_EXISTS', 'Output file already exists and will not be overwritten');
    }
    throw err;
  }
  return { path: resolved, bytes: bytes.byteLength };
}

export async function replaceMarkdownIfVersion(filePath: string, content: string, expectedVersion: string, maxBytes: number): Promise<{ version: string; sizeBytes: number }> {
  const current = await readMarkdownFile(filePath, maxBytes);
  if (current.version !== expectedVersion) {
    throw new WxError('STALE_VERSION', 'Markdown file was modified externally since it was opened', {
      expectedVersion,
      currentVersion: current.version,
      diskContent: current.content,
    });
  }
  const bytes = Buffer.from(content, 'utf8');
  if (bytes.byteLength > maxBytes) {
    throw new WxError('SOURCE_TOO_LARGE', `Content exceeds maxSourceBytes (${maxBytes} bytes)`);
  }
  const tmpPath = path.join(path.dirname(current.realPath), `.wx-tmp-${process.pid}-${randomUUID()}`);
  try {
    await fs.writeFile(tmpPath, bytes, { flag: 'wx' });
    await fs.rename(tmpPath, current.realPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
  const st = await fs.lstat(current.realPath);
  return { version: computeVersion(st, bytes), sizeBytes: bytes.byteLength };
}

const BITMAP_MIMES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

export async function readAuthorizedLocalBitmap(
  baseDir: string,
  relImagePath: string,
  maxImageBytes: number,
): Promise<{ dataUri: string; mimeType: string; bytes: number }> {
  if (/^(?:https?:|data:|javascript:|file:)/i.test(relImagePath)) {
    throw new WxError('INVALID_INPUT', 'Expected local relative image path');
  }
  const absImg = await assertSymlinkFreeWithinRoot(baseDir, relImagePath);
  const ext = path.extname(absImg).toLowerCase();
  const mimeType = BITMAP_MIMES[ext];
  if (!mimeType) {
    throw new WxError('INVALID_INPUT', `Unsupported or non-bitmap local image format: ${ext || '(none)'}`);
  }
  const st = await fs.lstat(absImg);
  if (st.isSymbolicLink()) throw new WxError('SYMLINK_FORBIDDEN', 'Symlink image forbidden');
  if (!st.isFile()) throw new WxError('NOT_FOUND', 'Local image not found');
  if (st.size > maxImageBytes) {
    throw new WxError('INVALID_INPUT', `Image exceeds maxImageBytes (${maxImageBytes} bytes)`);
  }
  const bytes = await fs.readFile(absImg);
  return {
    dataUri: `data:${mimeType};base64,${bytes.toString('base64')}`,
    mimeType,
    bytes: bytes.byteLength,
  };
}
