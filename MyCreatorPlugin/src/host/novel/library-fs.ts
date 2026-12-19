import { randomUUID } from 'node:crypto';
import {
  closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync,
  type BigIntStats,
} from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

export function fsCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

export function statMaybe(path: string): BigIntStats | undefined {
  try { return lstatSync(path, { bigint: true }); } catch (error) {
    if (fsCode(error) !== 'ENOENT') throw error;
  }
}

export function identity(stat: BigIntStats): string {
  return `${stat.dev}:${stat.ino}`;
}

export function insideOrEqual(parent: string, target: string): boolean {
  const rel = relative(parent, target);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Verify every component, not just the leaf: a symlink (even within the book) is not an owned artifact. */
export function directPath(root: string, rel: string, leaf: 'file' | 'directory'): string {
  const parts = rel.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[\\\0]/u.test(part) || (sep === '\\' && part.includes(':')))) {
    throw new Error('Invalid relative artifact path');
  }
  let target = root;
  for (const [index, part] of parts.entries()) {
    target = join(target, part);
    const stat = lstatSync(target);
    if (index < parts.length - 1 || leaf === 'directory' ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) {
      throw new Error('Artifact is not an owned regular file/directory');
    }
  }
  return target;
}

export class FileLimitError extends Error {}
export class FileChangedError extends Error {}

/** Limit allocation and bytes even if a local file changes while being read; do not open links, pipes or devices. */
export async function readRegular(path: string, limit: number, signal?: AbortSignal): Promise<Buffer> {
  signal?.throwIfAborted();
  const expected = lstatSync(path, { bigint: true });
  if (!expected.isFile() || expected.nlink !== 1n) throw new Error('Not an owned regular file');
  const fd = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = await fd.stat({ bigint: true });
    if (identity(expected) !== identity(stat) || stat.nlink === 0n) throw new FileChangedError();
    if (!stat.isFile() || stat.nlink !== 1n) throw new Error('Not an owned regular file');
    if (stat.size > BigInt(limit)) throw new FileLimitError();
    const buf = Buffer.allocUnsafe(Number(stat.size));
    let offset = 0;
    while (offset < buf.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await fd.read(buf, offset, Math.min(64 * 1024, buf.length - offset), offset);
      if (!bytesRead) throw new FileChangedError();
      offset += bytesRead;
    }
    const current = await fd.stat({ bigint: true });
    if (current.size !== stat.size || current.mtimeNs !== stat.mtimeNs) throw new FileChangedError();
    signal?.throwIfAborted();
    return buf;
  } finally {
    await fd.close();
  }
}

export function matchesOwnedText(path: string, file: string, text: string): boolean {
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = fstatSync(fd, { bigint: true });
    return stat.isFile() && stat.nlink === 1n && identity(stat) === file && stat.size === BigInt(Buffer.byteLength(text))
      && readFileSync(fd, 'utf8') === text;
  } finally { closeSync(fd); }
}

export function utf8(data: Buffer): string {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
}

/** Exclusive file creation; on a write failure discard only the file instance opened by us. */
export function createRegular(path: string, data: string | Buffer, mode: number): string {
  const fd = openSync(path, 'wx', mode);
  let file: string | undefined;
  try {
    try {
      file = identity(fstatSync(fd, { bigint: true }));
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    return file;
  } catch (error) {
    if (file) removeOwnedRegular(path, file);
    throw error;
  }
}

export function removeOwnedRegular(path: string, file: string) {
  try {
    const stat = statMaybe(path);
    if (stat?.isFile() && identity(stat) === file) unlinkSync(path);
  } catch { /* cleanup is best-effort; never replace the original result */ }
}

export function writeAtomicPrivate(path: string, data: string | Buffer) {
  const temp = join(dirname(path), `.tmp-${randomUUID()}`);
  const file = createRegular(temp, data, 0o600);
  try {
    renameSync(temp, path);
  } catch (error) {
    removeOwnedRegular(temp, file);
    throw error;
  }
}
