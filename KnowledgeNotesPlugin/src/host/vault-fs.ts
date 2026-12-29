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
  kind: 'note' | 'abnormal' | 'folder';
  reason?: string;
  sizeBytes?: number;
}

/** [size, mtimeMs, ctimeMs, ino]，仅用于快速判断文件元数据是否变化。 */
export type FileSig = [number, number, number, number];

export function statToFileSig(st: { size: number; mtimeMs: number; ctimeMs: number; ino: number }): FileSig {
  return [st.size, st.mtimeMs, st.ctimeMs, st.ino];
}

export function sameFileSig(a: FileSig | undefined, b: FileSig | undefined): boolean {
  return Boolean(a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);
}

export interface ScanFilesResult {
  entries: ScannedEntry[];
  folders: string[];
  notes: Array<{ relPath: string; sizeBytes: number }>;
  abnormal: Array<{ path: string; reason: string }>;
  sigMap: Map<string, FileSig>;
}

export interface ReadScannedNoteResult extends ReadNoteResult {
  sig: FileSig;
}

export const scanCollator = new Intl.Collator();
const compareNames = (a: string, b: string): number => scanCollator.compare(a, b);
const DIR_SCAN_CONCURRENCY = 64;
const STAT_BATCH = 32;

export async function mapWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const count = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const index = cursor++;
        if (index >= items.length) return;
        await worker(items[index]!, index);
      }
    }),
  );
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
  private dshResolvedRoot: string | null = null;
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
      await fs.lstat(this.rootPath);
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

  async getCanonicalRoot(): Promise<string> {
    return this.canonicalRoot ?? this.ensureAvailable();
  }

  async statFileSig(relPath: string): Promise<FileSig | null> {
    try {
      const clean = validateVaultRelativePath(relPath);
      const abs = path.join(await this.getCanonicalRoot(), ...clean.split('/'));
      const st = await fs.lstat(abs);
      if (!st.isFile() || st.isSymbolicLink()) return null;
      return statToFileSig(st);
    } catch {
      return null;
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
      this.dshResolvedRoot ??= await this.dshFs.resolve(canonicalRoot);
      const rRoot = this.dshResolvedRoot;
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

  /** 返回磁盘真实大小写的库内相对路径；文件不存在时返回校验后的原相对路径。 */
  async canonicalExistingRelPath(relPath: string, options: { forWrite?: boolean } = {}): Promise<string> {
    const canonicalRoot = await this.getCanonicalRoot();
    const resolved = await this.resolveContainedPath(relPath, { forWrite: options.forWrite ?? false });
    const rel = path.relative(canonicalRoot, resolved).split(path.sep).join('/');
    if (!rel || rel.startsWith('..')) throw new KbError('PATH_OUTSIDE_VAULT', 'Resolved path escapes vault root');
    return validateVaultRelativePath(rel);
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

  async createFolder(relPath: string): Promise<void> {
    if (this.isIgnored(relPath)) {
      throw new KbError('INVALID_INPUT', `Folder is ignored by this vault: ${relPath}`);
    }
    const absPath = await this.resolveContainedPath(relPath, { forWrite: true });
    try {
      await fs.lstat(absPath);
      throw new KbError('NAME_CONFLICT', `Already exists: ${relPath}`);
    } catch (err: unknown) {
      if (err instanceof KbError) throw err;
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
    }
    await fs.mkdir(absPath, { recursive: true });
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
    return (await this.scanFileSignatures(signal)).entries;
  }

  async scanFileSignatures(signal?: AbortSignal): Promise<ScanFilesResult> {
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const dirTasks: Array<{ abs: string; rel: string }> = [{ abs: canonicalRoot, rel: '' }];
    const folders: string[] = [];
    const mdCandidates: Array<{ relPath: string; fullPath: string }> = [];
    const entries: ScannedEntry[] = [];
    const notes: Array<{ relPath: string; sizeBytes: number }> = [];
    const abnormal: Array<{ path: string; reason: string }> = [];
    const sigMap = new Map<string, FileSig>();

    let cursor = 0;
    const inFlight = new Set<Promise<void>>();
    const runDir = async (task: { abs: string; rel: string }) => {
      if (signal?.aborted) throw new KbError('CANCELLED', 'Scan cancelled');
      let dirents;
      try {
        dirents = await fs.readdir(task.abs, { withFileTypes: true });
      } catch {
        return;
      }
      dirents.sort((a, b) => compareNames(a.name, b.name));
      const statsHere: Array<{ relPath: string; fullPath: string }> = [];
      for (const entry of dirents) {
        if (signal?.aborted) throw new KbError('CANCELLED', 'Scan cancelled');
        if (entry.isSymbolicLink()) continue;
        const relPath = task.rel ? `${task.rel}/${entry.name}` : entry.name;
        if (this.isIgnored(relPath)) continue;
        if (entry.isDirectory()) {
          folders.push(relPath);
          dirTasks.push({ abs: `${task.abs}/${entry.name}`, rel: relPath });
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          statsHere.push({ relPath, fullPath: `${task.abs}/${entry.name}` });
        }
      }
      for (let i = 0; i < statsHere.length; i += STAT_BATCH) {
        if (signal?.aborted) throw new KbError('CANCELLED', 'Scan cancelled');
        const batch = statsHere.slice(i, i + STAT_BATCH);
        await Promise.all(
          batch.map(async (item) => {
            try {
              const st = await fs.stat(item.fullPath);
              sigMap.set(item.relPath, statToFileSig(st));
              mdCandidates.push({ relPath: item.relPath, fullPath: item.fullPath });
            } catch {
              // 文件在扫描间隙消失则跳过
            }
          }),
        );
      }
    };

    while (cursor < dirTasks.length || inFlight.size > 0) {
      if (signal?.aborted) throw new KbError('CANCELLED', 'Scan cancelled');
      while (cursor < dirTasks.length && inFlight.size < DIR_SCAN_CONCURRENCY) {
        const task = dirTasks[cursor++]!;
        const p: Promise<void> = runDir(task).finally(() => { inFlight.delete(p); });
        inFlight.add(p);
      }
      if (inFlight.size > 0) await Promise.race(inFlight);
    }

    for (const item of mdCandidates) {
      const sig = sigMap.get(item.relPath);
      const sizeBytes = sig ? sig[0] : 0;
      if (sizeBytes > this.maxNoteBytes) {
        const reason = `File exceeds maxNoteBytes (${sizeBytes} bytes)`;
        abnormal.push({ path: item.relPath, reason });
        entries.push({ relPath: item.relPath, kind: 'abnormal', reason, sizeBytes });
      } else {
        notes.push({ relPath: item.relPath, sizeBytes });
        entries.push({ relPath: item.relPath, kind: 'note', sizeBytes });
      }
    }

    folders.sort(compareNames);
    abnormal.sort((a, b) => compareNames(a.path, b.path));
    notes.sort((a, b) => compareNames(a.relPath, b.relPath));
    entries.sort((a, b) => compareNames(a.relPath, b.relPath) || compareNames(a.kind, b.kind));
    return { entries, folders, notes, abnormal, sigMap };
  }

  /** 供已完成目录链扫描的批量索引用：O_NOFOLLOW 打开文件描述符，前后 fstat 双检，避免逐级路径 lstat/realpath。 */
  async readScannedNoteFast(relPath: string, signal?: AbortSignal): Promise<ReadScannedNoteResult> {
    validateVaultRelativePath(relPath);
    if (this.isIgnored(relPath)) {
      throw new KbError('PATH_OUTSIDE_VAULT', `Path is excluded by vault ignore rules: ${relPath}`);
    }
    const canonicalRoot = this.canonicalRoot ?? await this.ensureAvailable();
    const absPath = path.resolve(canonicalRoot, ...relPath.split('/'));
    if (!this.isInsideCanonicalRoot(canonicalRoot, absPath)) {
      throw new KbError('PATH_OUTSIDE_VAULT', 'Resolved path escapes vault root');
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) throw new KbError('CANCELLED', 'Read cancelled');
      let fh;
      try {
        fh = await fs.open(absPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
      } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'ELOOP') throw new KbError('SYMLINK_FORBIDDEN', `Symbolic links are not allowed: ${relPath}`);
        if (code === 'ENOENT') throw new KbError('NOT_FOUND', `Note not found: ${relPath}`);
        throw err;
      }
      try {
        const st1 = await fh.stat();
        if (!st1.isFile()) throw new KbError('INVALID_INPUT', `Path is not a file: ${relPath}`);
        if (st1.size > this.maxNoteBytes) {
          throw new KbError('FILE_TOO_LARGE', `File exceeds maxNoteBytes (${this.maxNoteBytes} bytes)`, { sizeBytes: st1.size, maxNoteBytes: this.maxNoteBytes });
        }
        const bytes = await fh.readFile();
        const st2 = await fh.stat();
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
            sig: statToFileSig(st2),
          };
        }
      } finally {
        await fh.close().catch(() => {});
      }
    }
    throw new KbError('STALE_VERSION', 'File changed concurrently during read; please retry');
  }
}
