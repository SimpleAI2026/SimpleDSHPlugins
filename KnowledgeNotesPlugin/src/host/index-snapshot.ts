import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';
import type { RawLink } from './foam-kernel.ts';
import type { FileSig } from './vault-fs.ts';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

const MAGIC = 'dsh-kb-index';
const FORMAT_VERSION = 1;
const MAX_COMPRESSED_BYTES = 512 * 1024 * 1024;
const MAX_TOTAL_CONTENT_BYTES = 200 * 1024 * 1024;
const PARSE_CHUNK = 400;

export interface SnapshotLinkRecord {
  rawLinks: RawLink[];
  headings: Array<{ level: number; text: string; line: number }>;
  tags: string[];
  title: string;
  content: string;
  relPath: string;
  lines: string[];
  sig: FileSig;
}

interface SnapshotInputNote {
  relPath: string;
  content: string;
  title: string;
  headings: Array<{ level: number; text: string; line: number }>;
  tags: string[];
  rawLinks: RawLink[];
  lines?: string[];
  sig: FileSig;
}

export function computeSnapshotConfigHash(config: { ignoreGlobs: string[]; maxNoteBytes: number }): string {
  return createHash('sha1')
    .update(JSON.stringify([[...config.ignoreGlobs].sort(), config.maxNoteBytes]))
    .digest('hex');
}

function contentSha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 32);
}

function snapshotPaths(vaultRoot: string): { dir: string; file: string } {
  const dir = path.join(vaultRoot, '.foam', 'cache');
  return { dir, file: path.join(dir, 'index-snapshot.json.gz') };
}

const isValidSig = (s: unknown): s is FileSig =>
  Array.isArray(s) && s.length === 4 && s.every((n) => typeof n === 'number' && Number.isFinite(n));

export async function loadIndexSnapshot(options: {
  vaultRoot: string;
  configHash: string;
  maxNoteBytes: number;
  enabled: boolean;
  signal?: AbortSignal;
}): Promise<Map<string, SnapshotLinkRecord> | null> {
  if (!options.enabled) return null;
  try {
    const { file } = snapshotPaths(options.vaultRoot);
    const st = await fs.stat(file);
    if (!st.isFile() || st.size > MAX_COMPRESSED_BYTES || st.size < 32) return null;
    const compressed = await fs.readFile(file);
    const decompressed = await gunzipAsync(compressed);
    if (options.signal?.aborted) return null;
    const text = decompressed.toString('utf8');
    const lines = text.split('\n');
    if (lines.length < 3) return null;
    const lastIdx = lines.length - 1;
    const endEmpty = lines[lastIdx] === '';
    const trailerLineIdx = endEmpty ? lastIdx - 1 : lastIdx;
    if (trailerLineIdx < 2) return null;

    const header = JSON.parse(lines[0]!);
    if (!header || header.magic !== MAGIC || header.v !== FORMAT_VERSION || header.root !== options.vaultRoot || header.cfg !== options.configHash) return null;
    const trailer = JSON.parse(lines[trailerLineIdx]!);
    if (!trailer || trailer.end !== true || typeof trailer.count !== 'number' || typeof trailer.sum !== 'string') return null;

    const recordLines = lines.slice(1, trailerLineIdx);
    if (recordLines.length !== trailer.count || header.count !== trailer.count) return null;

    const checksum = createHash('sha1');
    const records = new Map<string, SnapshotLinkRecord>();
    let totalContentBytes = 0;

    for (let i = 0; i < recordLines.length; i++) {
      const line = recordLines[i]!;
      checksum.update(line, 'utf8');
      checksum.update('\n', 'utf8');
      const obj = JSON.parse(line) as Record<string, unknown>;
      if (!obj || typeof obj.p !== 'string' || !isValidSig(obj.s) || typeof obj.t !== 'string' || typeof obj.c !== 'string') return null;
      if (!Array.isArray(obj.tg) || !Array.isArray(obj.h) || !Array.isArray(obj.rl) || typeof obj.sha !== 'string') return null;
      if (obj.s[0] > options.maxNoteBytes) return null;
      totalContentBytes += Buffer.byteLength(obj.c, 'utf8');
      if (totalContentBytes > MAX_TOTAL_CONTENT_BYTES) return null;
      if (contentSha256(obj.c) !== obj.sha) return null;

      const content = obj.c as string;
      const splitLines = content.split(/\r?\n/);
      records.set(obj.p as string, {
        relPath: obj.p as string,
        content,
        title: obj.t as string,
        headings: obj.h as SnapshotLinkRecord['headings'],
        tags: (obj.tg as unknown[]).filter((t): t is string => typeof t === 'string'),
        rawLinks: obj.rl as RawLink[],
        lines: splitLines,
        sig: obj.s as FileSig,
      });

      if ((i + 1) % PARSE_CHUNK === 0) {
        if (options.signal?.aborted) return null;
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }

    if (checksum.digest('hex') !== trailer.sum) return null;
    if (records.size !== trailer.count) return null;
    return records;
  } catch {
    return null;
  }
}

export async function saveIndexSnapshot(options: {
  vaultRoot: string;
  configHash: string;
  notes: SnapshotInputNote[];
  enabled: boolean;
  shouldCancel?: () => boolean;
}): Promise<void> {
  if (!options.enabled || options.notes.length === 0) return;
  if (options.shouldCancel?.()) return;

  const ordered = [...options.notes].sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));
  const recordLines: string[] = [];
  const hash = createHash('sha1');
  let totalBytes = 0;

  for (let i = 0; i < ordered.length; i++) {
    const n = ordered[i]!;
    if (n.content.length > options.notes.length * 100000 && n.content.length > MAX_TOTAL_CONTENT_BYTES) return;
    totalBytes += Buffer.byteLength(n.content, 'utf8');
    if (totalBytes > MAX_TOTAL_CONTENT_BYTES) return;
    const payload = {
      p: n.relPath,
      s: n.sig,
      t: n.title,
      tg: n.tags,
      h: n.headings,
      rl: n.rawLinks,
      sha: contentSha256(n.content),
      c: n.content,
    };
    const line = JSON.stringify(payload);
    recordLines.push(line);
    hash.update(line, 'utf8');
    hash.update('\n', 'utf8');
    if ((i + 1) % 1000 === 0) {
      if (options.shouldCancel?.()) return;
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }

  const headerLine = JSON.stringify({
    magic: MAGIC,
    v: FORMAT_VERSION,
    root: options.vaultRoot,
    cfg: options.configHash,
    count: recordLines.length,
  });
  const trailerLine = JSON.stringify({ end: true, count: recordLines.length, sum: hash.digest('hex') });
  const ndjson = `${headerLine}\n${recordLines.join('\n')}\n${trailerLine}\n`;
  const compressed = await gzipAsync(Buffer.from(ndjson, 'utf8'), { level: 1 });
  if (options.shouldCancel?.()) return;

  const { dir, file } = snapshotPaths(options.vaultRoot);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.index-snapshot-${process.pid}-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmp, compressed, { flag: 'wx' });
    if (options.shouldCancel?.()) {
      await fs.rm(tmp, { force: true });
      return;
    }
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

