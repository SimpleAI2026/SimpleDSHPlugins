import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, realpathSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { sniffMime } from './artifacts.ts';

// Keep one Base64-encoded image (including action/lease metadata) below the 4 MiB JSON budget.
export const MAX_STAGED_IMAGE_BYTES = 3 * 1024 * 1024 - 1024;
export const MAX_PRIVATE_SNAPSHOT_BYTES = 48 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ASSET_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const DIGEST = /^[\da-f]{64}$/;
const LEASE_ID = /^[A-Za-z0-9_-]{16,128}$/;

type PrivateImageError = Error & { code: string; details?: Record<string, unknown> };

function error(code: string, message: string, details?: Record<string, unknown>): PrivateImageError {
  return Object.assign(new Error(message), { code, ...(details ? { details } : {}) });
}

function imageInvalid(): never {
  throw error('invalid_reference', '参考图不是可识别的 JPEG、PNG、WebP 或 GIF，或文件已损坏');
}

function imageTooLarge(limitBytes: number): never {
  throw error('reference_too_large', '参考图超过本地处理字节上限，请压缩后再试', { limitBytes });
}

function missingImage(): never {
  throw error('reference_expired', '参考图已过期或不可读取，请重新选择');
}

type ImageMetadata = { digest: string; mime: string; size: number; width: number; height: number };
export type PrivateImage = ImageMetadata & { bytes: Buffer };
type StagedImage = { assetId: string; image: PrivateImage; leaseId: string; until: number };

function pngSize(bytes: Buffer): [number, number] {
  if (bytes.length < 45 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a
      || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') return imageInvalid();
  let idat = false;
  for (let i = 33; i + 12 <= bytes.length; ) {
    const n = bytes.readUInt32BE(i);
    const next = i + 12 + n;
    if (next > bytes.length) return imageInvalid();
    const type = bytes.toString('ascii', i + 4, i + 8);
    if (type === 'IDAT' && n > 0) idat = true;
    if (type === 'IEND') {
      if (!idat || n !== 0 || next !== bytes.length) return imageInvalid();
      return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    }
    i = next;
  }
  return imageInvalid();
}

function jpegSize(bytes: Buffer): [number, number] {
  if (bytes.length < 12 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return imageInvalid();
  let size: [number, number] | undefined;
  for (let i = 2; i + 4 <= bytes.length; ) {
    if (bytes[i++] !== 0xff) return imageInvalid();
    while (bytes[i] === 0xff && i < bytes.length) i++;
    const marker = bytes[i++]!;
    if (i + 2 > bytes.length) return imageInvalid();
    const len = bytes.readUInt16BE(i);
    if (len < 2 || i + len > bytes.length) return imageInvalid();
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (len < 8) return imageInvalid();
      size = [bytes.readUInt16BE(i + 5), bytes.readUInt16BE(i + 3)];
    }
    if (marker === 0xda) return size || imageInvalid();
    i += len;
  }
  return imageInvalid();
}

function webpSize(bytes: Buffer): [number, number] {
  if (bytes.length < 25 || bytes.readUInt32LE(4) + 8 !== bytes.length) return imageInvalid();
  const kind = bytes.toString('ascii', 12, 16);
  const n = bytes.readUInt32LE(16);
  if (n + 20 > bytes.length) return imageInvalid();
  if (kind === 'VP8X' && n === 10 && bytes.length > 30) return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  if (kind === 'VP8L' && n >= 5 && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8 ' && n >= 10 && bytes.readUIntBE(23, 3) === 0x9d012a) {
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
  return imageInvalid();
}

function inspectImage(bytes: Buffer, claimedMime?: string): PrivateImage {
  const mime = sniffMime(bytes);
  if (!ALLOWED_MIME.has(mime) || (claimedMime && claimedMime !== mime)) return imageInvalid();
  const [width, height] = mime === 'image/png' ? pngSize(bytes)
    : mime === 'image/jpeg' ? jpegSize(bytes)
      : mime === 'image/webp' ? webpSize(bytes)
        : bytes.length >= 20 && bytes.at(-1) === 0x3b
          ? [bytes.readUInt16LE(6), bytes.readUInt16LE(8)]
          : imageInvalid();
  if (!width || !height) return imageInvalid();
  if (width * height > MAX_PIXELS) throw error('reference_too_large', '参考图像素数过大，请缩小后再试', { maxPixels: MAX_PIXELS });
  return { bytes, digest: createHash('sha256').update(bytes).digest('hex'), mime, size: bytes.length, width, height };
}

export function imageFromDataUrl(value: unknown, limitBytes = MAX_STAGED_IMAGE_BYTES): PrivateImage {
  if (typeof value !== 'string') return imageInvalid();
  if (value.length > Math.ceil(limitBytes / 3) * 4 + 32) return imageTooLarge(limitBytes);
  const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,/i.exec(value);
  if (!match) return imageInvalid();
  const encoded = value.slice(match[0].length);
  if (!encoded || encoded.length % 4 !== 0 || /[^A-Za-z0-9+/=]/u.test(encoded)) return imageInvalid();
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > limitBytes) return imageTooLarge(limitBytes);
  if (!bytes.length || bytes.toString('base64') !== encoded) return imageInvalid();
  const mime = match[1]!.toLowerCase().replace('image/jpg', 'image/jpeg');
  return inspectImage(bytes, mime);
}

export function privateImageDataUrl(image: PrivateImage): string {
  return `data:${image.mime};base64,${image.bytes.toString('base64')}`;
}

export function privateImageMetadata({ digest, mime, size, width, height }: PrivateImage): ImageMetadata {
  return { digest, mime, size, width, height };
}

function contained(parent: string, path: string): boolean {
  const rel = relative(parent, path);
  return !!rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function readFileBounded(path: string, limitBytes: number, signal?: AbortSignal): Buffer {
  signal?.throwIfAborted();
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size <= 0) return imageInvalid();
    if (stat.size > limitBytes) return imageTooLarge(limitBytes);
    const bytes = Buffer.allocUnsafe(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      signal?.throwIfAborted();
      const n = readSync(fd, bytes, offset, Math.min(64 * 1024, bytes.length - offset), null);
      if (n === 0) return missingImage();
      offset += n;
    }
    if (fstatSync(fd).size !== stat.size) return missingImage();
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** Only an output-root-relative path, not a browser-supplied workspace, URL, or arbitrary file path. */
export function readOwnedImage(outputDirectory: string, path: string, signal?: AbortSignal): PrivateImage {
  if (!path || isAbsolute(path) || /[\\\0]/u.test(path) || path.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw error('reference_source_unsupported', '作品参考图路径无效，请重新选择');
  }
  let actual: string;
  try {
    const root = realpathSync(outputDirectory);
    const target = resolve(root, path);
    actual = realpathSync(target);
    // Disallow symlinks in the path even when they happen to resolve under the owned root.
    if (!contained(root, actual) || target !== actual) throw error('reference_source_unsupported', '作品参考图路径无效，请重新选择');
  } catch (cause: any) {
    if (cause?.code === 'reference_source_unsupported') throw cause;
    return missingImage();
  }
  try {
    return inspectImage(readFileBounded(actual, MAX_STAGED_IMAGE_BYTES, signal));
  } catch (cause: any) {
    signal?.throwIfAborted();
    if (['invalid_reference', 'reference_too_large', 'reference_expired'].includes(cause?.code)) throw cause;
    return missingImage();
  }
}

export function createPrivateAssetStore(directory: string, {
  now = Date.now,
  ttlMs = 10 * 60 * 1000,
  maxLeaseBytes = MAX_PRIVATE_SNAPSHOT_BYTES,
  maxProfileBytes = 128 * 1024 * 1024,
  maxLeaseItems = 64,
  maxProfileItems = 256,
} = {}) {
  const staged = new Map<string, StagedImage>();
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function collectExpired() {
    const timestamp = now();
    for (const [id, item] of staged) if (item.until <= timestamp) staged.delete(id);
    if (expiry) clearTimeout(expiry);
    expiry = undefined;
    if (staged.size) {
      const first = Math.min(...Array.from(staged.values(), ({ until }) => until));
      expiry = setTimeout(collectExpired, Math.max(1, first - timestamp));
      expiry.unref();
    }
  }

  function validLease(leaseId: unknown): string {
    if (typeof leaseId !== 'string' || !LEASE_ID.test(leaseId)) {
      throw error('invalid_reference', '参考图选择状态无效，请重新选择');
    }
    return leaseId;
  }

  function stageReference(dataUrl: unknown, rawLeaseId: unknown, signal?: AbortSignal): { assetId: string } {
    signal?.throwIfAborted();
    const leaseId = validLease(rawLeaseId);
    const image = imageFromDataUrl(dataUrl);
    signal?.throwIfAborted();
    collectExpired();
    let profileBytes = 0;
    let leaseBytes = 0;
    let leaseItems = 0;
    for (const item of staged.values()) {
      profileBytes += item.image.size;
      if (item.leaseId !== leaseId) continue;
      if (item.image.digest === image.digest) return { assetId: item.assetId };
      leaseItems++;
      leaseBytes += item.image.size;
    }
    if (leaseBytes + image.size > maxLeaseBytes || profileBytes + image.size > maxProfileBytes
        || leaseItems + 1 > maxLeaseItems || staged.size + 1 > maxProfileItems) {
      throw error('reference_quota_exceeded', '参考图暂存已达上限，请减少图片数量或缩小图片');
    }
    const assetId = randomUUID();
    staged.set(assetId, { assetId, image, leaseId, until: now() + ttlMs });
    collectExpired();
    return { assetId };
  }

  function getStaged(assetId: unknown, leaseId: unknown): PrivateImage {
    const lease = validLease(leaseId);
    collectExpired();
    if (typeof assetId !== 'string' || !ASSET_ID.test(assetId)) return missingImage();
    const item = staged.get(assetId);
    return !item || item.leaseId !== lease ? missingImage() : item.image;
  }

  function discardReferenceLease(rawLeaseId: unknown) {
    const lease = validLease(rawLeaseId);
    for (const [id, item] of staged) if (item.leaseId === lease) staged.delete(id);
    collectExpired();
  }

  const frozenRoot = resolve(directory, 'frozen');

  function removeOwnedTemporary(path: string) {
    try { rmSync(path, { recursive: true, force: true }); } catch { /* best effort; never remove a committed bundle here */ }
  }

  function freeze(images: Iterable<PrivateImage>, signal?: AbortSignal): { id: string; rollback: () => void } {
    const id = randomUUID();
    const target = join(frozenRoot, id);
    const temporary = join(frozenRoot, `.${id}.tmp`);
    let madeTemporary = false;
    try {
      signal?.throwIfAborted();
      mkdirSync(resolve(directory), { recursive: true, mode: 0o700 });
      if (!lstatSync(resolve(directory)).isDirectory()) throw new Error('invalid asset root');
      mkdirSync(frozenRoot, { recursive: true, mode: 0o700 });
      if (!lstatSync(frozenRoot).isDirectory()) throw new Error('invalid asset root');
      mkdirSync(temporary, { mode: 0o700 });
      madeTemporary = true;
      for (const image of images) {
        signal?.throwIfAborted();
        if (!DIGEST.test(image.digest)) throw new Error('invalid asset digest');
        writeFileSync(join(temporary, image.digest), image.bytes, { flag: 'wx', mode: 0o600 });
      }
      renameSync(temporary, target);
    } catch {
      if (madeTemporary) removeOwnedTemporary(temporary);
      signal?.throwIfAborted();
      throw error('submission_store_unavailable', '无法保存参考图快照，未提交生成');
    }
    return { id, rollback: () => removeOwnedTemporary(target) };
  }

  function readFrozen(bundle: unknown, metadata: ImageMetadata, signal?: AbortSignal): PrivateImage {
    if (typeof bundle !== 'string' || !ASSET_ID.test(bundle) || typeof metadata?.digest !== 'string' || !DIGEST.test(metadata.digest)) return missingImage();
    try {
      const parent = join(frozenRoot, bundle);
      if (!lstatSync(frozenRoot).isDirectory() || !lstatSync(resolve(directory)).isDirectory() || !lstatSync(parent).isDirectory()) return missingImage();
      // A legacy inline record can be slightly larger than the staging allowance.
      const image = inspectImage(readFileBounded(join(parent, metadata.digest), 3 * 1024 * 1024, signal), metadata.mime);
      if (image.digest !== metadata.digest || image.size !== metadata.size || image.width !== metadata.width || image.height !== metadata.height) return missingImage();
      return image;
    } catch {
      signal?.throwIfAborted();
      return missingImage();
    }
  }

  return { stageReference, getStaged, discardReferenceLease, collectExpired, freeze, readFrozen };
}
