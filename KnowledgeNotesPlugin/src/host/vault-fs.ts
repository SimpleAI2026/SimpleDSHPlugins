import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { TrashManifest } from '../shared/contracts.ts';
import { KbError } from './errors.ts';

export interface DshFsLike {
  resolve?(p: string): Promise<string> | string;
  contains?(root: string, child: string): Promise<boolean> | boolean;
  stat?(p: string): Promise<{ size: number; mtimeMs?: number; version?: string; isFile?: boolean; isDirectory?: boolean }>;
  readText?(p: string): Promise<string>;
  readBytes?(p: string): Promise<Uint8Array>;
  writeText?(p: string, text: string, opts?: { createIfAbsent?: boolean; replaceIfVersion?: string }): Promise<{ version?: string } | void>;
  watch?(root: string, cb: (event: { type: 'create' | 'change' | 'delete'; path: string }) => void): () => void;
}

export interface ReadNoteResult {
  content: string;
  version: string;
  sizeBytes: number;
}

export interface ScannedEntry {
  relPath: string;
  kind: 'note' | 'abnormal';
  reason?: string;
  sizeBytes?: number;
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export function validateVaultRelativePath(relPath: string): string {
  if (typeof relPath !== 'string' || relPath.length === 0) {
    throw new KbError('INVALID_INPUT', 'Relative path must be a non-empty string');
  }
  if (/[\u0000-\u001f\u007f]/.test(relPath)) {
    throw new KbError('PATH_OUTSIDE_VAULT', 'Path contains control characters or NUL bytes');
  }
  if (relPath.includes('\\') || /%2e|%2f|%5c/i.test(relPath)) {
    throw new KbError('PATH_OUTSIDE_VAULT', 'Path contains forbidden separator or encoded traversal');
  }
  if (relPath.startsWith('/') || /^[a-zA-Z]:/.test(relPath)) {
    throw new KbError('PATH_OUTSIDE_VAULT', 'Absolute paths are not allowed');
  }
  const segments = relPath.split('/');
  for (const seg of segments) {
    if (seg.length === 0 || seg === '.' || seg === '..') {
      throw new KbError('PATH_OUTSIDE_VAULT', `Invalid path segment in "${relPath}"`);
    }
  }
  return segments.join('/');
}

export function normalizeRelativeLink(fromNoteRelPath: string, rawTarget: string): string {
  if (typeof rawTarget !== 'string' || rawTarget.trim().length === 0) {
    throw new KbError('INVALID_INPUT', 'Empty link target');
  }
  const cleaned = rawTarget.trim().split('#')[0]!.split('?')[0]!;
  if (/[\u0000-\u001f\u007f]/.test(cleaned) || cleaned.includes('\\')) {
    throw new KbError('PATH_OUTSIDE_VAULT', 'Invalid characters in relative link');
  }
  if (cleaned.startsWith('/') || /^[a-zA-Z]:/.test(cleaned)) {
    throw new KbError('PATH_OUTSIDE_VAULT', 'Absolute links are outside vault scope');
  }
  const fromDir = path.posix.dirname(fromNoteRelPath);
  const joined = path.posix.normalize(fromDir === '.' ? cleaned : path.posix.join(fromDir, cleaned));
  if (joined === '.' || joined === '..' || joined.startsWith('../') || joined.startsWith('/')) {
    throw new KbError('PATH_OUTSIDE_VAULT', 'Relative link escapes vault root');
  }
  return validateVaultRelativePath(joined);
}

function globToRegExp(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^$()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}$`);
}

export function computeContentVersion(stat: { mtimeMs: number; size: number; ino?: number }, content: Uint8Array | string): string {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
  return `v1:${Math.floor(stat.mtimeMs)}:${stat.size}:${stat.ino ?? 0}:${hash}`;
}

export class VaultFs {
  readonly rootPath: string;
  private canonicalRoot: string | null = null;
  private readonly dshFs?: DshFsLike;
  private readonly ignoreMatchers: RegExp[];
  readonly maxNoteBytes: number;

  constructor(options: { rootPath: string; dshFs?: DshFsLike; ignoreGlobs: string[]; maxNoteBytes: number }) {
    this.rootPath = path.resolve(options.rootPath);
    this.dshFs = options.dshFs;
    this.ignoreMatchers = options.ignoreGlobs.map(globToRegExp);
    this.maxNoteBytes = options.maxNoteBytes;
  }

  isIgnored(relPath: string): boolean {
    const normalized = relPath.replace(/^\/+/, '');
    if (
      normalized === '.foam' ||
      normalized.startsWith('.foam/') ||
      normalized === '.obsidian' ||
      normalized.startsWith('.obsidian/') ||
      normalized === '.git' ||
      normalized.startsWith('.git/') ||
      normalized === 'node_modules' ||
      normalized.startsWith('node_modules/')
    ) {
      return true;
    }
    return this.ignoreMatchers.some((re) => re.test(normalized));
  }

  async ensureAvailable(): Promise<string> {
    try {
      const stat = await fs.lstat(this.rootPath);
      if (stat.isSymbolicLink()) {
        // Resolve root symlink once, but still verify directory exists
      }
      const real = await fs.realpath(this.rootPath);
      const realStat = await fs.stat(real);
      if (!realStat.isDirectory()) {
        throw new KbError('VAULT_UNAVAILABLE', 'Vault root is not a directory');
      }
      this.canonicalRoot = real;
      return real;
    } catch (cause) {
      if (cause instanceof KbError) throw cause;
      throw new KbError('VAULT_UNAVAILABLE', 'Vault directory is unavailable or cannot be accessed');
    }
  }

  private isInsideCanonicalRoot(canonicalRoot: string, candidate: string): boolean {
    const rel = path.relative(canonicalRoot, candidate);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  }

  async resolveContainedPath(relPath: string, options: { allowTrash?: boolean; forWrite?: boolean } = {}): Promise<string> {
    const cleanRel = validateVaultRelativePath(relPath);
    if (!options.allowTrash && (cleanRel === '.foam' || cleanRel.startsWith('.foam/'))) {
      throw new KbError('PATH_OUTSIDE_VAULT', 'Access to internal .foam directory is restricted');
    }
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const segments = cleanRel.split('/');

    // Walk segments checking lstat to reject any symlink component
    let current = canonicalRoot;
    for (let i = 0; i < segments.length; i++) {
      current = path.join(current, segments[i]!);
      try {
        const st = await fs.lstat(current);
        if (st.isSymbolicLink()) {
          throw new KbError('SYMLINK_FORBIDDEN', `Symbolic links are not allowed: ${cleanRel}`);
        }
      } catch (err: unknown) {
        if (err instanceof KbError) throw err;
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'ENOENT') {
          if (!options.forWrite) break;
          // Remaining segments do not exist yet; safe since parent chain is symlink-free and inside root
          current = path.join(canonicalRoot, ...segments);
          break;
        }
        throw err;
      }
    }

    const finalTarget = path.resolve(canonicalRoot, ...segments);
    if (!this.isInsideCanonicalRoot(canonicalRoot, finalTarget)) {
      throw new KbError('PATH_OUTSIDE_VAULT', 'Resolved path escapes vault root');
    }

    if (this.dshFs?.resolve && this.dshFs?.contains) {
      const rRoot = await this.dshFs.resolve(canonicalRoot);
      const rTarget = await this.dshFs.resolve(finalTarget);
      const ok = await this.dshFs.contains(rRoot, rTarget);
      if (!ok) {
        throw new KbError('PATH_OUTSIDE_VAULT', 'DSH fs boundary check rejected path');
      }
    }

    // If file already exists, double-check realpath containment
    try {
      const realTarget = await fs.realpath(finalTarget);
      if (!this.isInsideCanonicalRoot(canonicalRoot, realTarget)) {
        throw new KbError('PATH_OUTSIDE_VAULT', 'Canonical path escapes vault root');
      }
      return realTarget;
    } catch (err: unknown) {
      if (err instanceof KbError) throw err;
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        return finalTarget;
      }
      throw err;
    }
  }

  async readNote(relPath: string, signal?: AbortSignal): Promise<ReadNoteResult> {
    if (signal?.aborted) throw new KbError('CANCELLED', 'Read cancelled');
    const absPath = await this.resolveContainedPath(relPath, { forWrite: false });

    // stat -> read -> stat loop for stable content + version token
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) throw new KbError('CANCELLED', 'Read cancelled');
      let st1;
      try {
        st1 = await fs.lstat(absPath);
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
          throw new KbError('NOT_FOUND', `Note not found: ${relPath}`);
        }
        throw err;
      }
      if (st1.isSymbolicLink()) {
        throw new KbError('SYMLINK_FORBIDDEN', `Symbolic links are not allowed: ${relPath}`);
      }
      if (!st1.isFile()) {
        throw new KbError('INVALID_INPUT', `Path is not a file: ${relPath}`);
      }
      if (st1.size > this.maxNoteBytes) {
        throw new KbError('FILE_TOO_LARGE', `File exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`, { sizeBytes: st1.size, maxNoteBytes: this.maxNoteBytes });
      }
      const bytes = await fs.readFile(absPath);
      const st2 = await fs.lstat(absPath);
      if (st1.mtimeMs === st2.mtimeMs && st1.size === st2.size && st1.ino === st2.ino) {
        if (bytes.includes(0)) {
          throw new KbError('UNSUPPORTED_ENCODING', 'File contains NUL bytes and cannot be edited as UTF-8 Markdown');
        }
        let content: string;
        try {
          content = utf8Decoder.decode(bytes);
        } catch {
          throw new KbError('UNSUPPORTED_ENCODING', 'File is not valid UTF-8');
        }
        return {
          content,
          version: computeContentVersion(st2, bytes),
          sizeBytes: bytes.byteLength,
        };
      }
    }
    throw new KbError('STALE_VERSION', 'File changed concurrently during read; please retry');
  }

  async readAssetBytes(relPath: string, maxBytes = 10 * 1024 * 1024): Promise<{ bytes: Uint8Array; mimeType: string }> {
    const absPath = await this.resolveContainedPath(relPath, { forWrite: false });
    const st = await fs.lstat(absPath);
    if (st.isSymbolicLink()) throw new KbError('SYMLINK_FORBIDDEN', 'Symlink asset forbidden');
    if (!st.isFile()) throw new KbError('NOT_FOUND', 'Asset not found');
    if (st.size > maxBytes) throw new KbError('FILE_TOO_LARGE', `Asset exceeds ${maxBytes} bytes`);
    const bytes = await fs.readFile(absPath);
    const ext = path.extname(relPath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.bmp': 'image/bmp',
      '.svg': 'image/svg+xml',
      '.pdf': 'application/pdf',
    };
    return { bytes: new Uint8Array(bytes), mimeType: mimeMap[ext] ?? 'application/octet-stream' };
  }

  async createNote(relPath: string, content: string): Promise<{ version: string; sizeBytes: number }> {
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    const bytes = Buffer.from(content, 'utf8');
    if (bytes.byteLength > this.maxNoteBytes) {
      throw new KbError('FILE_TOO_LARGE', `Note exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`);
    }
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    try {
      const handle = await fs.open(absPath, 'wx');
      try {
        await handle.writeFile(bytes);
      } finally {
        await handle.close();
      }
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
        throw new KbError('NAME_CONFLICT', `Note already exists: ${relPath}`);
      }
      throw err;
    }
    const st = await fs.lstat(absPath);
    return { version: computeContentVersion(st, bytes), sizeBytes: bytes.byteLength };
  }

  async replaceNoteIfVersion(relPath: string, content: string, expectedVersion: string): Promise<{ version: string; sizeBytes: number }> {
    if (!expectedVersion) {
      throw new KbError('INVALID_INPUT', 'expectedVersion is required for updates');
    }
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    const bytes = Buffer.from(content, 'utf8');
    if (bytes.byteLength > this.maxNoteBytes) {
      throw new KbError('FILE_TOO_LARGE', `Note exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`);
    }

    // Verify current version first
    const current = await this.readNote(relPath);
    if (current.version !== expectedVersion) {
      throw new KbError('STALE_VERSION', 'Note was modified externally since it was last read', {
        expectedVersion,
        currentVersion: current.version,
        diskContent: current.content,
      });
    }

    // Atomic write via sibling temp file + rename
    const dir = path.dirname(absPath);
    const tmpPath = path.join(dir, `.kb-tmp-${process.pid}-${randomUUID()}`);
    try {
      await fs.writeFile(tmpPath, bytes, { flag: 'wx' });
      // Re-verify right before rename to narrow race window
      const check = await this.readNote(relPath);
      if (check.version !== expectedVersion) {
        await fs.rm(tmpPath, { force: true });
        throw new KbError('STALE_VERSION', 'Note was modified externally before commit', {
          expectedVersion,
          currentVersion: check.version,
          diskContent: check.content,
        });
      }
      await fs.rename(tmpPath, absPath);
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
      throw err;
    }

    const st = await fs.lstat(absPath);
    return { version: computeContentVersion(st, bytes), sizeBytes: bytes.byteLength };
  }

  async movePath(oldRelPath: string, newRelPath: string): Promise<void> {
    const oldAbs = await this.resolveContainedPath(oldRelPath, { forWrite: true });
    const newAbs = await this.resolveContainedPath(newRelPath, { forWrite: true });
    try {
      await fs.lstat(newAbs);
      throw new KbError('NAME_CONFLICT', `Target already exists: ${newRelPath}`);
    } catch (err: unknown) {
      if (err instanceof KbError) throw err;
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
    }
    await fs.mkdir(path.dirname(newAbs), { recursive: true });
    await fs.rename(oldAbs, newAbs);
  }

  async moveToTrash(relPath: string): Promise<TrashManifest> {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    let st;
    try {
      st = await fs.lstat(absPath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new KbError('NOT_FOUND', `Not found: ${relPath}`);
      }
      throw err;
    }
    if (st.isSymbolicLink()) {
      throw new KbError('SYMLINK_FORBIDDEN', 'Cannot trash symbolic links');
    }
    const id = randomUUID();
    const trashEntryDir = path.join(canonicalRoot, '.foam', 'trash', id);
    await fs.mkdir(trashEntryDir, { recursive: true });
    const payloadName = st.isDirectory() ? 'payload-dir' : 'payload.md';
    const dest = path.join(trashEntryDir, payloadName);
    await fs.rename(absPath, dest);
    const manifest: TrashManifest = {
      id,
      originalPath: validateVaultRelativePath(relPath),
      deletedAt: new Date().toISOString(),
      kind: st.isDirectory() ? 'folder' : 'note',
    };
    await fs.writeFile(path.join(trashEntryDir, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
    return manifest;
  }

  async listTrash(): Promise<TrashManifest[]> {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const trashRoot = path.join(canonicalRoot, '.foam', 'trash');
    let entries;
    try {
      entries = await fs.readdir(trashRoot, { withFileTypes: true });
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
      throw err;
    }
    const items: TrashManifest[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(trashRoot, entry.name, 'manifest.json');
      try {
        const raw = await fs.readFile(manifestPath, 'utf8');
        const parsed = JSON.parse(raw) as TrashManifest;
        if (parsed && typeof parsed.id === 'string' && typeof parsed.originalPath === 'string') {
          items.push(parsed);
        }
      } catch {
        // Ignore malformed trash entries
      }
    }
    items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    return items;
  }

  async restoreFromTrash(trashId: string, overrideTargetRelPath?: string): Promise<{ restoredPath: string }> {
    if (!/^[a-zA-Z0-9-]+$/.test(trashId)) {
      throw new KbError('INVALID_INPUT', 'Invalid trash entry id');
    }
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const entryDir = path.join(canonicalRoot, '.foam', 'trash', trashId);
    let manifest: TrashManifest;
    try {
      manifest = JSON.parse(await fs.readFile(path.join(entryDir, 'manifest.json'), 'utf8')) as TrashManifest;
    } catch {
      throw new KbError('NOT_FOUND', `Trash entry not found: ${trashId}`);
    }
    const targetRel = validateVaultRelativePath(overrideTargetRelPath ?? manifest.originalPath);
    const targetAbs = await this.resolveContainedPath(targetRel, { forWrite: true });
    try {
      await fs.lstat(targetAbs);
      throw new KbError('NAME_CONFLICT', `Cannot restore because target already exists: ${targetRel}`, { targetPath: targetRel });
    } catch (err: unknown) {
      if (err instanceof KbError) throw err;
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
    }
    const payloadName = manifest.kind === 'folder' ? 'payload-dir' : 'payload.md';
    await fs.mkdir(path.dirname(targetAbs), { recursive: true });
    await fs.rename(path.join(entryDir, payloadName), targetAbs);
    await fs.rm(entryDir, { recursive: true, force: true });
    return { restoredPath: targetRel };
  }

  async scanMarkdownFiles(signal?: AbortSignal): Promise<ScannedEntry[]> {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const results: ScannedEntry[] = [];

    const walk = async (dirAbs: string, dirRel: string) => {
      if (signal?.aborted) throw new KbError('CANCELLED', 'Scan cancelled');
      let entries;
      try {
        entries = await fs.readdir(dirAbs, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (signal?.aborted) throw new KbError('CANCELLED', 'Scan cancelled');
        const relPath = dirRel ? `${dirRel}/${entry.name}` : entry.name;
        if (this.isIgnored(relPath)) continue;
        const fullPath = path.join(dirAbs, entry.name);
        let st;
        try {
          st = await fs.lstat(fullPath);
        } catch {
          continue;
        }
        // Skip all symlinks during scan to prevent escape or aliasing
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) {
          await walk(fullPath, relPath);
        } else if (st.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          if (st.size > this.maxNoteBytes) {
            results.push({ relPath, kind: 'abnormal', reason: `File exceeds maxNoteBytes (${st.size} bytes)`, sizeBytes: st.size });
          } else {
            results.push({ relPath, kind: 'note', sizeBytes: st.size });
          }
        }
      }
    };

    await walk(canonicalRoot, '');
    return results;
  }
}
