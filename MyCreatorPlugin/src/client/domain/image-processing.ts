/** 客户端安全预算，与任何厂商的上传限制无关。 */
export const MAX_INPUT_IMAGE_BYTES = 32 * 1024 * 1024;
export const MAX_INPUT_IMAGE_PIXELS = 40_000_000;
export const MAX_INPUT_IMAGE_EDGE = 16_384;
const PREVIEW_IMAGE_EDGE = 384;
const MAX_PREVIEW_IMAGE_BYTES = 768 * 1024;
export const LOCAL_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

type RasterMime = typeof LOCAL_IMAGE_MIME_TYPES[number];

export interface ImageProcessingLimits {
  maxBytes?: number;
  maxWidth?: number;
  maxHeight?: number;
  minWidth?: number;
  minHeight?: number;
  minAspectRatio?: number;
  maxAspectRatio?: number;
  acceptedMimeTypes?: readonly string[];
  allowAlpha?: boolean;
}

export interface ImageMetadata {
  mime: RasterMime;
  width: number;
  height: number;
  hasAlpha: boolean;
}

type ImageContainer = ImageMetadata & { containerBytes: number };

export interface PreparedImage extends ImageMetadata {
  blob: Blob;
  size: number;
  compressed: boolean;
}

const ISSUE_KEYS = [
  'uploadImageOnly', 'readImageFailed', 'imagePickerUnsafeSize', 'imagePickerUnsafePixels',
  'imagePickerPoolFull', 'imagePickerUnsupportedFormat', 'imagePickerInvalidDimensions', 'imagePickerCannotCompress',
] as const;
export type ImageProcessingIssue = typeof ISSUE_KEYS[number];

export function imageProcessingIssue(error: unknown): ImageProcessingIssue {
  const message = error instanceof Error ? error.message : '';
  return ISSUE_KEYS.find((issue) => issue === message) ?? 'readImageFailed';
}

function fail(issue: ImageProcessingIssue): never {
  throw new Error(issue);
}

function normalizeMime(mime: string): string {
  const type = mime.toLowerCase().trim();
  return type === 'image/jpg' || type === 'image/pjpeg' ? 'image/jpeg' : type === 'image/x-png' ? 'image/png' : type;
}

export function imageInputIssue(file: { type?: string; size?: number } | null | undefined): ImageProcessingIssue | null {
  if (!file || !Number.isFinite(file.size) || Number(file.size) <= 0) return 'readImageFailed';
  if (Number(file.size) > MAX_INPUT_IMAGE_BYTES) return 'imagePickerUnsafeSize';
  const mime = normalizeMime(file.type || '');
  if (mime && mime !== 'application/octet-stream' && !mime.startsWith('image/')) return 'uploadImageOnly';
  if (mime.startsWith('image/') && !LOCAL_IMAGE_MIME_TYPES.some((type) => type === mime)) return 'imagePickerUnsupportedFormat';
  return null;
}

function marker(bytes: Uint8Array, at: number, literal: string): boolean {
  for (let index = 0; index < literal.length; index++) {
    if (bytes[at + index] !== literal.charCodeAt(index)) return false;
  }
  return true;
}

function orientation(view: DataView, start: number, end: number): number {
  if (start + 8 > end) return 1;
  const order = view.getUint16(start);
  if (order !== 0x4949 && order !== 0x4d4d) return 1;
  const little = order === 0x4949;
  if (view.getUint16(start + 2, little) !== 42) return 1;
  const offset = start + view.getUint32(start + 4, little);
  if (offset + 2 > end) return 1;
  const count = view.getUint16(offset, little);
  for (let index = 0; index < count; index++) {
    const field = offset + 2 + index * 12;
    if (field + 12 > end) break;
    if (view.getUint16(field, little) !== 0x0112) continue;
    if (view.getUint16(field + 2, little) !== 3 || view.getUint32(field + 4, little) !== 1) break;
    const result = view.getUint16(field + 8, little);
    return result >= 1 && result <= 8 ? result : 1;
  }
  return 1;
}

function metadata(mime: RasterMime, width: number, height: number, hasAlpha: boolean, orient: number): ImageMetadata {
  if (!width || !height) fail('imagePickerInvalidDimensions');
  if (width > MAX_INPUT_IMAGE_EDGE || height > MAX_INPUT_IMAGE_EDGE || width * height > MAX_INPUT_IMAGE_PIXELS) {
    fail('imagePickerUnsafePixels');
  }
  return orient >= 5 ? { mime, width: height, height: width, hasAlpha } : { mime, width, height, hasAlpha };
}

function pngMetadata(bytes: Uint8Array, view: DataView): ImageContainer {
  if (bytes.length < 45 || view.getUint32(8) !== 13 || !marker(bytes, 12, 'IHDR')) fail('readImageFailed');
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  metadata('image/png', width, height, false, 1);
  let hasAlpha = bytes[25] === 4 || bytes[25] === 6;
  let orient = 1;
  let hasData = false;
  for (let at = 8, chunks = 0; at + 12 <= bytes.length && chunks < 65_536; chunks++) {
    const length = view.getUint32(at);
    const data = at + 8;
    const next = data + length + 4;
    if (next > bytes.length) fail('readImageFailed');
    if (marker(bytes, at + 4, 'acTL')) fail('imagePickerUnsupportedFormat');
    if (marker(bytes, at + 4, 'tRNS')) hasAlpha = true;
    if (marker(bytes, at + 4, 'eXIf')) orient = orientation(view, data, data + length);
    if (marker(bytes, at + 4, 'IDAT') && length > 0) hasData = true;
    if (marker(bytes, at + 4, 'IEND')) {
      if (length !== 0 || !hasData) fail('readImageFailed');
      return { ...metadata('image/png', width, height, hasAlpha, orient), containerBytes: next };
    }
    at = next;
  }
  return fail('readImageFailed');
}

/** Traverse scan markers so an EOI in segment content or a later appended image is not used. */
function jpegEnd(bytes: Uint8Array, view: DataView, start: number): number {
  let at = start;
  for (;;) {
    const marker = bytes.indexOf(0xff, at);
    if (marker < 0) break;
    at = marker + 1;
    while (bytes[at] === 0xff) at++;
    const kind = bytes[at++];
    if (kind === 0xd9) return at;
    if (kind === 0x00 || kind === 0x01 || (kind !== undefined && kind >= 0xd0 && kind <= 0xd7)) continue;
    if (kind === undefined || kind === 0xd8 || at + 2 > bytes.length) break;
    const length = view.getUint16(at);
    if (length < 2 || at + length > bytes.length) break;
    at += length;
  }
  return fail('readImageFailed');
}

function jpegMetadata(bytes: Uint8Array, view: DataView): ImageContainer {
  let width = 0;
  let height = 0;
  let orient = 1;
  for (let at = 2, chunks = 0; at + 3 < bytes.length && chunks < 65_536; chunks++) {
    if (bytes[at++] !== 0xff) fail('readImageFailed');
    while (bytes[at] === 0xff) at++;
    const kind = bytes[at++];
    if (kind === undefined || at + 2 > bytes.length || kind === 0xd9) break;
    const length = view.getUint16(at);
    const next = at + length;
    if (length < 2 || next > bytes.length) fail('readImageFailed');
    if (kind === 0xe1 && length >= 10 && marker(bytes, at + 2, 'Exif\0\0')) orient = orientation(view, at + 8, next);
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind) && length >= 8) {
      height = view.getUint16(at + 3);
      width = view.getUint16(at + 5);
      metadata('image/jpeg', width, height, false, 1);
    }
    if (kind === 0xda) {
      // Require an end marker; the browser still validates actual pixels.
      return { ...metadata('image/jpeg', width, height, false, orient), containerBytes: jpegEnd(bytes, view, next) };
    }
    at = next;
  }
  return fail('readImageFailed');
}

function webpMetadata(bytes: Uint8Array, view: DataView): ImageContainer {
  if (bytes.length < 20) fail('readImageFailed');
  const end = view.getUint32(4, true) + 8;
  if (end > bytes.length || end < 20) fail('readImageFailed');
  let width = 0;
  let height = 0;
  let frameWidth = 0;
  let frameHeight = 0;
  let orient = 1;
  let hasAlpha = false;
  for (let at = 12, chunks = 0; at + 8 <= end && chunks < 65_536; chunks++) {
    const length = view.getUint32(at + 4, true);
    const data = at + 8;
    const next = data + length + (length % 2);
    if (next > end) fail('readImageFailed');
    if (marker(bytes, at, 'ANIM') || marker(bytes, at, 'ANMF')) fail('imagePickerUnsupportedFormat');
    if (marker(bytes, at, 'ALPH')) hasAlpha = true;
    if (marker(bytes, at, 'VP8X') && length === 10) {
      const flags = bytes[data]!;
      if ((flags & 0x02) !== 0) fail('imagePickerUnsupportedFormat');
      hasAlpha ||= (flags & 0x10) !== 0;
      const le24 = (loc: number) => (view.getUint16(loc, true) | (view.getUint8(loc + 2) << 16)) + 1;
      width = le24(data + 4);
      height = le24(data + 7);
      metadata('image/webp', width, height, hasAlpha, 1);
    }
    if (marker(bytes, at, 'VP8 ') && length >= 10 && bytes[data + 3] === 0x9d && bytes[data + 4] === 0x01 && bytes[data + 5] === 0x2a) {
      frameWidth = view.getUint16(data + 6, true) & 0x3fff;
      frameHeight = view.getUint16(data + 8, true) & 0x3fff;
    }
    if (marker(bytes, at, 'VP8L') && length >= 5 && bytes[data] === 0x2f) {
      const bits = view.getUint32(data + 1, true);
      frameWidth = (bits & 0x3fff) + 1;
      frameHeight = ((bits >>> 14) & 0x3fff) + 1;
      hasAlpha ||= (bits & 0x10000000) !== 0;
    }
    if (marker(bytes, at, 'EXIF')) {
      orient = orientation(view, length >= 6 && marker(bytes, data, 'Exif\0\0') ? data + 6 : data, data + length);
    }
    at = next;
  }
  if (!frameWidth || !frameHeight || (width && (width !== frameWidth || height !== frameHeight))) fail('readImageFailed');
  return { ...metadata('image/webp', frameWidth, frameHeight, hasAlpha, orient), containerBytes: end };
}

function readImageContainer(buffer: ArrayBuffer, declaredMime: string): { meta: ImageMetadata; containerBytes: number } {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let result: ImageContainer;
  if (bytes.length >= 8 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) result = pngMetadata(bytes, view);
  else if (bytes.length >= 3 && view.getUint16(0) === 0xffd8 && bytes[2] === 0xff) result = jpegMetadata(bytes, view);
  else if (marker(bytes, 0, 'RIFF') && marker(bytes, 8, 'WEBP')) result = webpMetadata(bytes, view);
  else if (declaredMime.startsWith('image/')) return fail('imagePickerUnsupportedFormat');
  else return fail('uploadImageOnly');
  const declared = normalizeMime(declaredMime);
  if (declared && declared !== 'application/octet-stream' && declared !== result.mime) fail('imagePickerUnsupportedFormat');
  const { containerBytes, ...meta } = result;
  return { meta, containerBytes };
}

/** 读容器头校验 MIME、方向、动画和像素预算；在解码前执行。 */
export function readImageMetadata(buffer: ArrayBuffer, declaredMime = ''): ImageMetadata {
  return readImageContainer(buffer, declaredMime).meta;
}

function toContainerBlob(blob: Blob, mime: RasterMime, containerBytes: number): Blob {
  return blob.size === containerBytes && blob.type === mime ? blob : blob.slice(0, containerBytes, mime);
}

const activeLimit = 2;
let active = 0;
const pending: Array<() => void> = [];

/** 约束原始读取与浏览器解码的并行量；取消队列不必等已有操作结束。 */
export async function withImageProcessingSlot<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const start = () => {
      signal?.removeEventListener('abort', abort);
      active += 1;
      resolve();
    };
    const abort = () => {
      const index = pending.indexOf(start);
      if (index !== -1) pending.splice(index, 1);
      reject(signal?.reason);
    };
    if (active < activeLimit) start();
    else {
      pending.push(start);
      signal?.addEventListener('abort', abort, { once: true });
    }
  });
  try {
    signal?.throwIfAborted();
    return await operation();
  } finally {
    active -= 1;
    pending.shift()?.();
  }
}

type DecodedImage = { source: CanvasImageSource; width: number; height: number; close: () => void };

async function decodeImage(blob: Blob, signal?: AbortSignal): Promise<DecodedImage> {
  signal?.throwIfAborted();
  if (typeof globalThis.createImageBitmap === 'function') {
    const image = await globalThis.createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { source: image, width: image.width, height: image.height, close: () => image.close() };
  }
  if (typeof globalThis.Image !== 'function') return fail('readImageFailed');
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        image.onload = null;
        image.onerror = null;
        signal?.removeEventListener('abort', abort);
      };
      const abort = () => {
        cleanup();
        image.removeAttribute('src');
        reject(signal?.reason);
      };
      image.onload = () => { cleanup(); resolve(); };
      image.onerror = () => { cleanup(); reject(new Error('readImageFailed')); };
      signal?.addEventListener('abort', abort, { once: true });
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => image.removeAttribute('src') };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function makeEncoder(source: CanvasImageSource, width: number, height: number, alpha: boolean) {
  const canvas = typeof globalThis.OffscreenCanvas === 'function'
    ? new OffscreenCanvas(width, height)
    : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha });
  if (!context || !('drawImage' in context)) return fail('imagePickerCannotCompress');
  context.drawImage(source, 0, 0, width, height);
  return {
    encode: (type: string, quality?: number): Promise<Blob | null> => 'convertToBlob' in canvas
      ? canvas.convertToBlob({ type, quality })
      : new Promise((resolve) => canvas.toBlob(resolve, type, quality)),
    close: () => { canvas.width = 1; canvas.height = 1; },
  };
}

async function makePreview(image: DecodedImage, original: Blob, hasAlpha: boolean, signal?: AbortSignal): Promise<Blob> {
  const factor = PREVIEW_IMAGE_EDGE / Math.max(image.width, image.height);
  if (factor >= 1) return original;
  const width = Math.max(1, Math.round(image.width * factor));
  const height = Math.max(1, Math.round(image.height * factor));
  const encoder = makeEncoder(image.source, width, height, hasAlpha);
  try {
    for (const format of hasAlpha ? ['image/webp', 'image/png'] : ['image/jpeg', 'image/webp', 'image/png']) {
      signal?.throwIfAborted();
      const blob = await encoder.encode(format, 0.82).catch(() => null);
      signal?.throwIfAborted();
      if (blob?.type === format && blob.size > 0 && blob.size <= MAX_PREVIEW_IMAGE_BYTES) return blob;
    }
    return fail('readImageFailed');
  } finally {
    encoder.close();
  }
}

function numberOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

export function imagePreparationKey(limits: ImageProcessingLimits = {}): string {
  return JSON.stringify([
    limits.maxBytes, limits.maxWidth, limits.maxHeight, limits.minWidth, limits.minHeight,
    limits.minAspectRatio, limits.maxAspectRatio,
    limits.acceptedMimeTypes?.map(normalizeMime).sort(), limits.allowAlpha,
  ]);
}

/** 已持有并发配额时调用；始终从原图编码，从不对历史派生版本二次压缩。 */
export async function prepareInspectedImage(
  original: Blob,
  meta: ImageMetadata,
  limits: ImageProcessingLimits = {},
  signal?: AbortSignal,
  validateDecode = false,
  onPreview?: (blob: Blob) => void,
): Promise<PreparedImage> {
  signal?.throwIfAborted();
  const accepted = limits.acceptedMimeTypes === undefined ? [...LOCAL_IMAGE_MIME_TYPES] : limits.acceptedMimeTypes.map(normalizeMime);
  const maxBytes = numberOr(limits.maxBytes, MAX_INPUT_IMAGE_BYTES);
  const maxWidth = Math.floor(numberOr(limits.maxWidth, MAX_INPUT_IMAGE_EDGE));
  const maxHeight = Math.floor(numberOr(limits.maxHeight, MAX_INPUT_IMAGE_EDGE));
  const minWidth = Math.max(1, Math.ceil(numberOr(limits.minWidth, 1)));
  const minHeight = Math.max(1, Math.ceil(numberOr(limits.minHeight, 1)));
  const minRatio = numberOr(limits.minAspectRatio, 0);
  const maxRatio = numberOr(limits.maxAspectRatio, Infinity);
  const dimensionsMatch = (width: number, height: number) => (
    width >= minWidth && width <= maxWidth && height >= minHeight && height <= maxHeight
    && width / height >= minRatio && width / height <= maxRatio
  );
  if (meta.width < minWidth || meta.height < minHeight || meta.width / meta.height < minRatio || meta.width / meta.height > maxRatio) {
    fail('imagePickerInvalidDimensions');
  }
  if (meta.hasAlpha && limits.allowAlpha === false) fail('imagePickerUnsupportedFormat');
  const formats = [...new Set([meta.mime, 'image/webp', 'image/jpeg', 'image/png'] as const)]
    .filter((mime) => accepted.includes(mime) && (mime !== 'image/jpeg' || !meta.hasAlpha));
  if (!formats.length) fail('imagePickerUnsupportedFormat');
  if (maxBytes <= 0) fail('imagePickerCannotCompress');

  const source = original.type === meta.mime ? original : original.slice(0, undefined, meta.mime);
  const useOriginal = accepted.includes(meta.mime) && source.size <= maxBytes && dimensionsMatch(meta.width, meta.height);
  if (useOriginal && !validateDecode && !onPreview) return { ...meta, blob: source, size: source.size, compressed: false };

  const image = await decodeImage(source, signal).catch((error: unknown) => {
    signal?.throwIfAborted();
    if (imageProcessingIssue(error) === 'readImageFailed') fail('readImageFailed');
    throw error;
  });
  try {
    signal?.throwIfAborted();
    if (image.width !== meta.width || image.height !== meta.height) fail('imagePickerInvalidDimensions');
    if (useOriginal) {
      if (onPreview) onPreview(await makePreview(image, source, meta.hasAlpha, signal));
      return { ...meta, blob: source, size: source.size, compressed: false };
    }

    const floor = Math.max(minWidth / meta.width, minHeight / meta.height);
    let scale = Math.min(1, maxWidth / meta.width, maxHeight / meta.height);
    if (scale < floor) fail('imagePickerInvalidDimensions');
    // 每轮在相同大小先尝试压缩质量，失败才等比缩小；最多 8 轮。
    for (let attempt = 0; attempt < 8; attempt++) {
      signal?.throwIfAborted();
      const widths = [Math.round, Math.floor, Math.ceil].map((round) => round(meta.width * scale));
      const heights = [Math.round, Math.floor, Math.ceil].map((round) => round(meta.height * scale));
      const dimensions = widths.flatMap((width) => heights.map((height) => ({ width, height })))
        .find((item) => dimensionsMatch(item.width, item.height));
      if (!dimensions) fail('imagePickerInvalidDimensions');
      const { width, height } = dimensions;
      const encoder = makeEncoder(image.source, width, height, meta.hasAlpha);
      let smallest = Infinity;
      try {
        for (const format of formats) {
          for (const quality of format === 'image/png' ? [undefined] : [0.9, 0.72, 0.54]) {
            signal?.throwIfAborted();
            const next = await encoder.encode(format, quality).catch(() => null);
            signal?.throwIfAborted();
            if (!next || next.size === 0 || next.type !== format) continue;
            smallest = Math.min(smallest, next.size);
            if (next.size > maxBytes) continue;
            const { meta: encoded, containerBytes } = readImageContainer(await next.arrayBuffer(), next.type);
            signal?.throwIfAborted();
            if (encoded.width !== width || encoded.height !== height || encoded.mime !== format) fail('imagePickerCannotCompress');
            if ((meta.hasAlpha && !encoded.hasAlpha) || (limits.allowAlpha === false && encoded.hasAlpha)) continue;
            if (onPreview) onPreview(await makePreview(image, source, meta.hasAlpha, signal));
            const output = toContainerBlob(next, encoded.mime, containerBytes);
            return { ...encoded, blob: output, size: output.size, compressed: true };
          }
        }
      } finally {
        encoder.close();
      }
      if (scale === floor || !Number.isFinite(smallest)) break;
      const speed = Math.min(0.82, Math.max(0.45, Math.sqrt(maxBytes / smallest) * 0.92));
      const nextScale = Math.max(floor, scale * speed);
      if (nextScale >= scale) break;
      scale = nextScale;
    }
    return fail('imagePickerCannotCompress');
  } finally {
    image.close();
  }
}

export async function inspectImageBlob(blob: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const issue = imageInputIssue(blob);
  if (issue) fail(issue);
  const bytes = await blob.arrayBuffer();
  signal?.throwIfAborted();
  const { meta, containerBytes } = readImageContainer(bytes, blob.type);
  // Native decoders may ignore bytes following IEND/EOI/RIFF; staging requires
  // only the declared image. Preserve all in-container bytes without re-encoding.
  return { bytes, meta, blob: toContainerBlob(blob, meta.mime, containerBytes) };
}

/** 供受控作品图片与本地图共用，不读取任意 URL。 */
export function prepareImageBlob(blob: Blob, limits?: ImageProcessingLimits, signal?: AbortSignal): Promise<PreparedImage> {
  return withImageProcessingSlot(async () => {
    const { meta, blob: source } = await inspectImageBlob(blob, signal);
    return prepareInspectedImage(source, meta, limits, signal, true);
  }, signal);
}
