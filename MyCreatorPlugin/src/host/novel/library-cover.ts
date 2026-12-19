import { imageFromDataUrl, type PrivateImage } from '../media/private-assets.ts';
import { MAX_NOVEL_COVER_BYTES, MAX_NOVEL_COVER_EDGE, MAX_NOVEL_COVER_PIXELS } from '../../shared/novel-cover.ts';
import { NovelError } from './errors.ts';

export type CoverMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type NovelCoverImage = PrivateImage & { mime: CoverMime };
export const isCoverMime = (mime: unknown): mime is CoverMime => mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp';

function invalid(): never {
  throw new NovelError('novel_cover_invalid', '封面必须是有效的本地 PNG、JPEG 或 WebP 图片。');
}

const PNG_CRC = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
  return value >>> 0;
});

function checkPng({ bytes, width, height }: PrivateImage) {
  const depth = bytes[24]!;
  const color = bytes[25]!;
  const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
  if (!depths[color]?.includes(depth) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28]! > 1) return invalid();
  let hasPalette = false;
  for (let i = 8; i + 12 <= bytes.length; ) {
    const n = bytes.readUInt32BE(i);
    const end = i + 8 + n;
    if (end + 4 > bytes.length) return invalid();
    const kind = bytes.toString('ascii', i + 4, i + 8);
    if (kind === 'IHDR' && i !== 8) return invalid();
    if (kind === 'PLTE') hasPalette = true;
    if (kind === 'IDAT' && color === 3 && !hasPalette) return invalid();
    if (kind === 'fcTL') {
      if (n !== 26) return invalid();
      const w = bytes.readUInt32BE(i + 12);
      const h = bytes.readUInt32BE(i + 16);
      const x = bytes.readUInt32BE(i + 20);
      const y = bytes.readUInt32BE(i + 24);
      if (w < 1 || h < 1 || x + w > width || y + h > height) return invalid();
    }
    let crc = 0xffffffff;
    for (let j = i + 4; j < end; j++) crc = (crc >>> 8) ^ PNG_CRC[(crc ^ bytes[j]!) & 0xff]!;
    if (((crc ^ 0xffffffff) >>> 0) !== bytes.readUInt32BE(end)) return invalid();
    i = end + 4;
  }
}

function checkJpeg({ bytes, width, height }: PrivateImage) {
  let frame = false;
  for (let i = 2; i + 4 <= bytes.length; ) {
    if (bytes[i++] !== 0xff) return invalid();
    while (bytes[i] === 0xff && i < bytes.length) i++;
    const marker = bytes[i++]!;
    if (i + 2 > bytes.length) return invalid();
    const len = bytes.readUInt16BE(i);
    if (len < 2 || i + len > bytes.length) return invalid();
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (frame || len < 11 || len !== 8 + 3 * bytes[i + 7]! || bytes.readUInt16BE(i + 3) !== height
          || bytes.readUInt16BE(i + 5) !== width) return invalid();
      frame = true;
    } else if (marker === 0xda) {
      if (!frame || len < 8 || len !== 6 + 2 * bytes[i + 2]! || i + len >= bytes.length - 2) return invalid();
      return;
    }
    i += len;
  }
  return invalid();
}

/** VP8X describes the canvas, not necessarily the bitstream. Check actual raster chunks and all frame bounds as well. */
function checkWebP({ bytes, width, height }: PrivateImage) {
  function chunks(from: number, end: number) {
    const result: Array<{ kind: string; start: number; size: number }> = [];
    while (from < end) {
      if (from + 8 > end) return invalid();
      const kind = bytes.toString('ascii', from, from + 4);
      const size = bytes.readUInt32LE(from + 4);
      const start = from + 8;
      from = start + size + (size & 1);
      if (from > end || result.length >= 1024) return invalid();
      result.push({ kind, start, size });
    }
    return result;
  }
  function checkRaster(parts: ReturnType<typeof chunks>, w: number, h: number) {
    const rasters = parts.filter(({ kind }) => kind === 'VP8 ' || kind === 'VP8L');
    if (rasters.length !== 1) return invalid();
    const { kind, start, size } = rasters[0]!;
    if (kind === 'VP8L') {
      if (size <= 5 || bytes[start] !== 0x2f) return invalid();
      const bits = bytes.readUInt32LE(start + 1);
      if ((bits >>> 29) !== 0 || ((bits & 0x3fff) + 1) !== w || (((bits >>> 14) & 0x3fff) + 1) !== h) return invalid();
    } else if (size <= 10 || bytes.readUIntBE(start + 3, 3) !== 0x9d012a
        || (bytes.readUInt16LE(start + 6) & 0x3fff) !== w || (bytes.readUInt16LE(start + 8) & 0x3fff) !== h) return invalid();
  }
  const parts = chunks(12, bytes.length);
  const first = parts[0];
  if (!first) return invalid();
  if (first.kind !== 'VP8X' || !(bytes[first.start]! & 2)) {
    if (parts.some(({ kind }) => kind === 'ANMF' || kind === 'ANIM')) return invalid();
    checkRaster(parts, width, height);
    return;
  }
  const animation = parts.filter(({ kind }) => kind === 'ANIM');
  const frames = parts.filter(({ kind }) => kind === 'ANMF');
  if (animation.length !== 1 || animation[0]!.size !== 6 || !frames.length
      || parts.some(({ kind }) => kind === 'VP8 ' || kind === 'VP8L')) return invalid();
  for (const { start, size } of frames) {
    if (size <= 16) return invalid();
    const x = bytes.readUIntLE(start, 3) * 2;
    const y = bytes.readUIntLE(start + 3, 3) * 2;
    const w = bytes.readUIntLE(start + 6, 3) + 1;
    const h = bytes.readUIntLE(start + 9, 3) + 1;
    if (x + w > width || y + h > height) return invalid();
    checkRaster(chunks(start + 16, start + size), w, h);
  }
}

export function validateNovelCover(value: unknown): NovelCoverImage {
  let image: PrivateImage;
  try { image = imageFromDataUrl(value, MAX_NOVEL_COVER_BYTES); } catch (error) {
    if ((error as { code?: string })?.code === 'reference_too_large') {
      throw new NovelError('novel_cover_too_large', '封面文件或像素尺寸过大，请缩小后重试。');
    }
    return invalid();
  }
  if (!isCoverMime(image.mime)) return invalid();
  if (image.width > MAX_NOVEL_COVER_EDGE || image.height > MAX_NOVEL_COVER_EDGE || image.width * image.height > MAX_NOVEL_COVER_PIXELS) {
    throw new NovelError('novel_cover_too_large', '封面像素尺寸过大，请缩小后重试。');
  }
  if (image.mime === 'image/png') checkPng(image);
  else if (image.mime === 'image/jpeg') checkJpeg(image);
  else checkWebP(image);
  return image as NovelCoverImage;
}
