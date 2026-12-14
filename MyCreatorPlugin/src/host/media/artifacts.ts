import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve, isAbsolute } from 'node:path';

export const ASSET_PATH = '/api/mycreator/asset';

export function directoryOpenCommand(directory: string, platform = process.platform): { command: string; args: string[] } {
  if (platform === 'darwin') return { command: 'open', args: [directory] };
  if (platform === 'win32') return { command: 'explorer', args: [directory] };
  return { command: 'xdg-open', args: [directory] };
}

export async function revealDirectory(directory: string): Promise<void> {
  const { command, args } = directoryOpenCommand(directory);
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} exited with code ${code ?? 'unknown'}`));
    });
  });
}

export function sniffMime(bytes: Uint8Array): string {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(0, 4)).toString('ascii') === 'RIFF' && Buffer.from(bytes.subarray(8, 12)).toString('ascii') === 'WEBP') return 'image/webp';
  if (bytes.length >= 6 && (Buffer.from(bytes.subarray(0, 6)).toString('ascii') === 'GIF87a' || Buffer.from(bytes.subarray(0, 6)).toString('ascii') === 'GIF89a')) return 'image/gif';
  if (bytes.length >= 12 && Buffer.from(bytes.subarray(4, 8)).toString('ascii') === 'ftyp') return 'video/mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'video/webm';
  return 'application/octet-stream';
}

export function extensionFor(artifact: { mime_type?: string; kind?: string }): string {
  const mime = String(artifact?.mime_type || '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  return artifact?.kind === 'video' ? 'mp4' : 'png';
}

export function artifactUrlFor(localPath: string, outputDir: string): string {
  const rel = relative(resolve(outputDir), resolve(localPath));
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return '';
  return `${ASSET_PATH}?path=${encodeURIComponent(rel.replace(/\\/g, '/'))}`;
}

export function sanitizeSlug(value: string, fallback = 'artifact'): string {
  const cleaned = String(value || '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

export async function downloadTaskArtifacts(
  task: any,
  outputDir: string,
  { artifactIndex, signal }: { artifactIndex?: number; signal?: AbortSignal } = {},
): Promise<{ dir: string; saved: Array<{ index: number; kind: string; path: string; bytes?: number; mime_type?: string; error?: string }> }> {
  const dir = resolve(outputDir);
  await mkdir(dir, { recursive: true });
  const list = Array.isArray(task?.artifacts) ? task.artifacts : [];
  const selected = Number.isInteger(artifactIndex)
    ? list.filter((_: unknown, idx: number) => idx === artifactIndex)
    : list;

  const saved: Array<{ index: number; kind: string; path: string; bytes?: number; mime_type?: string; error?: string }> = [];
  for (let i = 0; i < selected.length; i += 1) {
    signal?.throwIfAborted();
    const item = selected[i];
    const index = Number.isInteger(item?.index) ? item.index : i;
    if (typeof item?.local_path === 'string' && item.local_path) {
      const ext = extensionFor({ mime_type: item.mime_type, kind: item.kind || task.type });
      const dest = join(dir, basename(`${sanitizeSlug(task.id || 'task')}-${index}.${ext}`));
      try {
        const bytes = await readFile(item.local_path);
        if (resolve(item.local_path) !== dest) await writeFile(dest, bytes);
        saved.push({
          index,
          kind: item.kind || task.type || 'image',
          path: resolve(item.local_path) === dest ? item.local_path : dest,
          bytes: bytes.byteLength,
          mime_type: item.mime_type || sniffMime(bytes),
        });
      } catch (err) {
        saved.push({
          index,
          kind: item.kind || task.type || 'image',
          path: dest,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }
    if (typeof item?.url !== 'string' || !/^https?:\/\//i.test(item.url)) {
      saved.push({ index, kind: item?.kind || 'image', path: '', error: 'no downloadable url' });
      continue;
    }
    const ext = extensionFor({ mime_type: item.mime_type, kind: item.kind || task.type });
    const filename = `${sanitizeSlug(task.id || 'task')}-${index}.${ext}`;
    const dest = join(dir, basename(filename));
    try {
      const fetchSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(45000)])
        : AbortSignal.timeout(45000);
      const response = await fetch(item.url, { signal: fetchSignal });
      if (!response.ok) {
        saved.push({ index, kind: item.kind || 'image', path: dest, error: `HTTP ${response.status}` });
        continue;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      await writeFile(dest, bytes);
      saved.push({
        index,
        kind: item.kind || task.type || 'image',
        path: dest,
        bytes: bytes.byteLength,
        mime_type: item.mime_type || sniffMime(bytes),
      });
    } catch (err) {
      signal?.throwIfAborted();
      saved.push({
        index,
        kind: item.kind || 'image',
        path: dest,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { dir, saved };
}
