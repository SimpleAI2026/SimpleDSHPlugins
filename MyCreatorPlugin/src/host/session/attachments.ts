import { randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { copyFile, mkdir, open, realpath, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { ASSET_PATH, extensionFor, sniffMime } from '../media/artifacts.ts';
import { MAX_SESSION_UPLOAD_IMAGE_BYTES } from '../../shared/media-image-limits.ts';

const SUPPORTED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const DATA_URL_PATTERN = /^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/s;

export type SessionImageRole = 'reference' | 'first_frame' | 'last_frame';

export interface MaterializedSessionImage {
  role: SessionImageRole;
  path: string;
  name?: string;
}

const ROLE_PREFIX: Record<SessionImageRole, string> = {
  reference: 'reference',
  first_frame: 'first-frame',
  last_frame: 'last-frame',
};

function fail(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRole(value: unknown): value is SessionImageRole {
  return value === 'reference' || value === 'first_frame' || value === 'last_frame';
}

function decodeUpload(url: string): { bytes: Buffer; mime: string } {
  const match = DATA_URL_PATTERN.exec(url);
  if (!match) throw fail('不支持的图片 data URL', 'attachment_invalid');
  const encoded = (match[2] || '').replace(/\s+/g, '');
  if (!encoded) throw fail('图片内容为空', 'attachment_empty');
  if (encoded.length > Math.ceil(MAX_SESSION_UPLOAD_IMAGE_BYTES / 3) * 4 + 1024) {
    throw fail('上传图片超过 2 MiB 上限', 'attachment_too_large');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.byteLength === 0) throw fail('图片内容为空', 'attachment_empty');
  if (bytes.byteLength > MAX_SESSION_UPLOAD_IMAGE_BYTES) throw fail('上传图片超过 2 MiB 上限', 'attachment_too_large');
  const mime = sniffMime(bytes);
  if (!SUPPORTED_IMAGE_MIME.has(mime)) throw fail('上传内容不是受支持的图片', 'attachment_not_image');
  return { bytes, mime };
}

async function resolveAssetImage(url: string, outputDir: string): Promise<{ sourcePath: string; mime: string }> {
  let parsed: URL;
  try {
    parsed = new URL(url, 'http://localhost');
  } catch {
    throw fail('图片地址无效', 'attachment_invalid');
  }
  if (parsed.pathname !== ASSET_PATH) throw fail('仅支持插件生成的图片资产地址', 'attachment_unsupported_source');
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw fail('仅支持插件生成的图片资产地址', 'attachment_unsupported_source');
  }
  if ([...parsed.searchParams.keys()].some((key) => key !== 'path')) {
    throw fail('图片资产地址参数不受支持', 'attachment_unsupported_source');
  }
  const requested = parsed.searchParams.get('path') || '';
  if (!requested || isAbsolute(requested) || requested.includes('\0')) {
    throw fail('图片路径无效', 'attachment_invalid_path');
  }

  let sourcePath: string;
  try {
    const root = await realpath(resolve(outputDir));
    const candidate = resolve(root, requested);
    const candidateRel = relative(root, candidate);
    if (!candidateRel || candidateRel.startsWith('..') || isAbsolute(candidateRel)) {
      throw fail('图片路径超出允许目录', 'attachment_invalid_path');
    }
    sourcePath = await realpath(candidate);
    const targetRel = relative(root, sourcePath);
    if (!targetRel || targetRel.startsWith('..') || isAbsolute(targetRel)) {
      throw fail('图片路径超出允许目录', 'attachment_invalid_path');
    }
    const info = await stat(sourcePath);
    if (!info.isFile()) throw fail('图片资产不是文件', 'attachment_not_image');
  } catch (error) {
    if ((error as any)?.code === 'attachment_invalid_path' || (error as any)?.code === 'attachment_not_image') throw error;
    throw fail(`无法读取作品图片：${errorMessage(error)}`, 'attachment_unreadable');
  }

  let mime = 'application/octet-stream';
  try {
    const handle = await open(sourcePath, 'r');
    try {
      const header = Buffer.alloc(16);
      const { bytesRead } = await handle.read(header, 0, header.length, 0);
      mime = sniffMime(header.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  } catch (error) {
    throw fail(`无法读取作品图片：${errorMessage(error)}`, 'attachment_unreadable');
  }
  if (!SUPPORTED_IMAGE_MIME.has(mime)) throw fail('作品资产不是受支持的图片', 'attachment_not_image');
  return { sourcePath, mime };
}

export async function materializeSessionImages(input: {
  images: unknown;
  workspace?: string;
  stateDir: string;
  outputDir: string;
  signal?: AbortSignal;
}): Promise<MaterializedSessionImage[]> {
  if (!Array.isArray(input.images)) throw fail('images must be an array', 'attachment_invalid');
  if (input.images.length === 0) return [];

  const workspace = typeof input.workspace === 'string' ? input.workspace.trim() : '';
  const destDir = workspace
    ? resolve(workspace, '.mycreator', 'attachments')
    : resolve(input.stateDir, 'attachments');
  try {
    await mkdir(destDir, { recursive: true });
  } catch (error) {
    throw fail(`无法创建图片目录：${errorMessage(error)}`, 'attachment_write_failed');
  }

  const images: MaterializedSessionImage[] = [];
  for (const raw of input.images) {
    input.signal?.throwIfAborted();
    if (raw === null || typeof raw !== 'object') throw fail('图片条目无效', 'attachment_invalid');
    const item = raw as Record<string, unknown>;
    if (!isRole(item.role)) throw fail(`不支持的图片角色：${String(item.role ?? '')}`, 'attachment_invalid');
    const role = item.role;
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!url) throw fail('图片地址必填', 'attachment_invalid');
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : undefined;

    let bytes: Buffer | undefined;
    let sourcePath: string | undefined;
    let mime: string;
    if (url.startsWith('data:')) {
      const decoded = decodeUpload(url);
      bytes = decoded.bytes;
      mime = decoded.mime;
    } else {
      const asset = await resolveAssetImage(url, input.outputDir);
      sourcePath = asset.sourcePath;
      mime = asset.mime;
    }

    const filename = `${ROLE_PREFIX[role]}-${randomUUID()}.${extensionFor({ mime_type: mime, kind: 'image' })}`;
    const dest = join(destDir, filename);
    input.signal?.throwIfAborted();
    try {
      if (bytes) await writeFile(dest, bytes, { flag: 'wx' });
      else if (sourcePath) await copyFile(sourcePath, dest, fsConstants.COPYFILE_EXCL);
      else throw fail('图片内容缺失', 'attachment_invalid');
    } catch (error) {
      throw fail(`无法保存图片 ${name || filename}：${errorMessage(error)}`, 'attachment_write_failed');
    }
    images.push({ role, path: dest, ...(name ? { name } : {}) });
  }
  return images;
}
