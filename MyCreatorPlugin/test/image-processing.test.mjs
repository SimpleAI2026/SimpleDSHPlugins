import assert from 'node:assert/strict';
import { Blob, File } from 'node:buffer';
import test from 'node:test';
import {
  MAX_INPUT_IMAGE_BYTES, imageInputIssue, prepareImageBlob, readImageMetadata, withImageProcessingSlot,
} from '../src/client/domain/image-processing.ts';
import { createLocalImagePool } from '../src/client/domain/image-picker.ts';
import { imageFromDataUrl } from '../src/host/media/private-assets.ts';
import { createHostClient } from '../src/client/api/host-client.ts';
import { referenceStageIssue } from '../src/client/domain/media-reference-input.ts';

// Pillow 生成的无隐私单色/透明图，解码器与画布在 Node 里使用桩。
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQACADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAQF/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AhAFbGAAf/9k=', 'base64');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPg0YnQAAABkQC5JxqlggAAAABJRU5ErkJggg==', 'base64');
const WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAEAdQljIUqyiBiOh/AAA=', 'base64');
const MIB = 1024 * 1024;

const asBuffer = (bytes) => Uint8Array.from(bytes).buffer;
const pngBlob = () => new Blob([PNG], { type: 'image/png' });
const jpegBlob = () => new Blob([JPEG], { type: 'image/jpeg' });
function paddedJPEG(targetSize) {
  // Grow the file using in-container APP15 segments, not bytes after EOI.
  const padding = Buffer.alloc(targetSize - JPEG.length);
  for (let at = 0; at < padding.length;) {
    const remaining = padding.length - at;
    let size = Math.min(remaining, 65537);
    if (remaining - size > 0 && remaining - size < 4) size -= 4;
    padding.writeUInt16BE(0xffef, at);
    padding.writeUInt16BE(size - 2, at + 2);
    at += size;
  }
  return new File([JPEG.subarray(0, 2), padding, JPEG.subarray(2)], 'fixture.jpg', { type: 'image/jpeg' });
}

function paddedPNG(bytes) {
  const comment = Buffer.alloc(bytes + 12, 0x61);
  comment.writeUInt32BE(bytes, 0);
  comment.write('tEXtComment\0', 4, 'ascii');
  let crc = -1;
  for (let at = 4; at < comment.length - 4; at++) {
    crc ^= comment[at];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  comment.writeUInt32BE((crc ^ -1) >>> 0, comment.length - 4);
  return new Blob([PNG.subarray(0, 33), comment, PNG.subarray(33)], { type: 'image/png' });
}

function fakeBrowser(t, encode) {
  const inputs = [];
  const closes = [];
  const draws = [];
  const requests = [];
  const values = {
    createImageBitmap: async (blob, options) => {
      const { width, height } = readImageMetadata(await blob.arrayBuffer(), blob.type);
      inputs.push({ blob, options });
      return { width, height, close: () => closes.push(blob) };
    },
    OffscreenCanvas: class {
      constructor(width, height) { this.width = width; this.height = height; }
      getContext(kind, options) { return { drawImage: (...args) => draws.push({ kind, options, args }) }; }
      async convertToBlob(options) {
        const req = { ...options, width: this.width, height: this.height };
        requests.push(req);
        return encode?.(req) ?? new Blob([]);
      }
    },
  };
  for (const [key, value] of Object.entries(values)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  return { inputs, closes, draws, requests };
}

test('仅依据实际签名/图像头判定 PNG、JPEG、WebP，识别 EXIF 方向', () => {
  assert.deepEqual(readImageMetadata(asBuffer(JPEG)), { mime: 'image/jpeg', width: 32, height: 16, hasAlpha: false });
  assert.deepEqual(readImageMetadata(asBuffer(PNG)), { mime: 'image/png', width: 1, height: 1, hasAlpha: true });
  assert.deepEqual(readImageMetadata(asBuffer(WEBP)), { mime: 'image/webp', width: 1, height: 1, hasAlpha: true });
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
  const rotated = Buffer.concat([JPEG.subarray(0, 2), exif, JPEG.subarray(2)]);
  assert.deepEqual(readImageMetadata(asBuffer(rotated)), { mime: 'image/jpeg', width: 16, height: 32, hasAlpha: false });
});

test('浏览器可读的带尾数据 JPEG、PNG、WebP 暂存前只发送主图片', async (t) => {
  const { requests } = fakeBrowser(t);
  const pool = createLocalImagePool();
  t.after(() => pool.clear());
  for (const [mime, fixture] of [['image/jpeg', JPEG], ['image/png', PNG], ['image/webp', WEBP]]) {
    // The fake marker in the trailer must not be mistaken for the JPEG's end.
    const original = new File([fixture, Buffer.from([0, 0xff, 0xd9, 0, 0])], `with-tail.${mime.split('/')[1]}`, { type: mime });
    const candidate = await pool.importFile(original);
    const prepared = await pool.prepare(candidate.key);
    assert.equal(prepared.compressed, false);
    const bytes = Buffer.from(await prepared.blob.arrayBuffer());
    const staged = imageFromDataUrl(`data:${mime};base64,${bytes.toString('base64')}`);
    assert.deepEqual(staged.bytes, fixture);
    assert.equal(original.size, fixture.length + 5);
  }
  assert.equal(requests.length, 0, '规范化只去掉图片容器之外的内容，不调用 canvas 重编码');
});

test('素材暂存错误保留 HTTP 状态和 Host 错误类别', async () => {
  for (const [status, body, issue] of [
    [413, 'Request too large', 'issueReferenceStageSize'],
    [401, '{"ok":false}', 'issueReferenceStageAuth'],
    [200, '{"ok":false,"error":{"code":"reference_quota_exceeded"}}', 'issueReferenceStageQuota'],
    [400, '{"ok":false,"error":{"message":"unknown action: media_stage_reference"}}', 'issueReferenceStageUnavailable'],
  ]) {
    const api = createHostClient({ getBaseURI: () => '', getOrigin: () => 'http://localhost', fetchRequest: async () => new Response(body, { status }) });
    await assert.rejects(api.call('media_stage_reference'), (error) => error.httpStatus === status && referenceStageIssue(error) === issue);
  }
});

test('允许大于 2 MiB 的合法格式；拒绝伪 MIME、损坏、脚本、动画和超大像素', async (t) => {
  const { inputs } = fakeBrowser(t);
  assert.equal(imageInputIssue({ type: '', size: 2 * MIB + 1 }), null);
  assert.equal(imageInputIssue({ type: 'image/png', size: MAX_INPUT_IMAGE_BYTES + 1 }), 'imagePickerUnsafeSize');
  assert.equal(imageInputIssue({ type: 'image/svg+xml', size: 42 }), 'imagePickerUnsupportedFormat');
  assert.equal(imageInputIssue({ type: 'text/html', size: 1 }), 'uploadImageOnly');
  await assert.rejects(prepareImageBlob(new Blob([JPEG], { type: 'image/png' })), /imagePickerUnsupportedFormat/);
  await assert.rejects(prepareImageBlob(new Blob([JPEG.subarray(0, -2)], { type: 'image/jpeg' })), /readImageFailed/);
  const tooManyPixels = Buffer.from(PNG);
  tooManyPixels.writeUInt32BE(10_000, 16);
  tooManyPixels.writeUInt32BE(10_000, 20);
  await assert.rejects(prepareImageBlob(new Blob([tooManyPixels], { type: 'image/png' })), /imagePickerUnsafePixels/);
  const animated = Buffer.concat([PNG.subarray(0, 33), Buffer.from('000000086163544c000000020000000000000000', 'hex'), PNG.subarray(33)]);
  await assert.rejects(prepareImageBlob(new Blob([animated], { type: 'image/png' })), /imagePickerUnsupportedFormat/);
  assert.equal(inputs.length, 0, '非法或像素过大的图不进入浏览器解码');
});

test('无压缩条件时保留原 Blob；压缩 6 MiB 原图后切换预算总是从原 Blob 重算', async (t) => {
  const { inputs, draws, requests } = fakeBrowser(t, ({ type }) => type === 'image/jpeg' ? jpegBlob() : new Blob([]));
  const pool = createLocalImagePool();
  t.after(() => pool.clear());
  const original = paddedJPEG(6 * MIB);
  const firstLimit = { maxBytes: 2 * MIB, acceptedMimeTypes: ['image/jpeg'] };
  const candidate = await pool.importFile(original, firstLimit);
  assert.equal(candidate.blob, original);
  assert.equal(candidate.size, 6 * MIB);
  assert.equal(pool.getPrepared(candidate.key, firstLimit)?.compressed, true);
  assert.equal((await pool.prepare(candidate.key, firstLimit)).size, JPEG.length);
  assert.equal(inputs.length, 1, '确认使用已准备的当前能力版本');
  const next = await pool.prepare(candidate.key, { ...firstLimit, maxBytes: MIB });
  assert.equal(next.size, JPEG.length);
  assert.equal(inputs[1].blob, original);
  assert.equal(inputs[1].options.imageOrientation, 'from-image');
  assert.deepEqual(draws[0].args.slice(1), [0, 0, 32, 16]);
  assert.equal(requests[0].quality, 0.9);
  const passThrough = await pool.prepare(candidate.key, { maxBytes: 7 * MIB });
  assert.equal(passThrough.blob, original);
  assert.equal(passThrough.compressed, false);
  const barelyAboveOldLimit = paddedJPEG(2 * MIB + 1);
  const unmodified = await prepareImageBlob(barelyAboveOldLimit, { maxBytes: 3 * MIB });
  assert.equal(unmodified.blob, barelyAboveOldLimit);
});

test('透明 PNG 保持透明；不支持透明时不展平，也不提交不可达到的压缩结果', async (t) => {
  const { draws, requests, closes } = fakeBrowser(t, ({ type }) => type === 'image/png' ? pngBlob() : new Blob([]));
  const seed = paddedPNG(MIB);
  const prepared = await prepareImageBlob(seed, { maxBytes: 1024, acceptedMimeTypes: ['image/png', 'image/jpeg'] });
  assert.equal(prepared.compressed, true);
  assert.equal(prepared.hasAlpha, true);
  assert.equal(prepared.mime, 'image/png');
  assert.equal(draws[0].options.alpha, true);
  assert.ok(requests.every(({ type }) => type !== 'image/jpeg'));
  await assert.rejects(prepareImageBlob(seed, { acceptedMimeTypes: ['image/jpeg'] }), /imagePickerUnsupportedFormat/);
  await assert.rejects(prepareImageBlob(seed, { allowAlpha: false }), /imagePickerUnsupportedFormat/);
  await assert.rejects(prepareImageBlob(seed, { maxBytes: 1, acceptedMimeTypes: ['image/png'] }), /imagePickerCannotCompress/);
  assert.equal(closes.length, 2, '压缩失败也释放原生位图');
});

test('失配的独立尺寸限制不会拉伸图像或静默输出错误像素', async (t) => {
  const { requests } = fakeBrowser(t, () => jpegBlob());
  await assert.rejects(prepareImageBlob(jpegBlob(), { minHeight: 10, maxWidth: 16 }), /imagePickerInvalidDimensions/);
  assert.equal(requests.length, 0);
  await assert.rejects(prepareImageBlob(jpegBlob(), { maxWidth: 16 }), /imagePickerCannotCompress/);
  assert.deepEqual({ width: requests[0].width, height: requests[0].height }, { width: 16, height: 8 });
});

test('候选预览限制为缩略图像素，未压缩的提交仍取原图', async (t) => {
  const { requests } = fakeBrowser(t, () => jpegBlob());
  const makeUrl = t.mock.method(URL, 'createObjectURL');
  const jpeg = Buffer.from(JPEG);
  const dimensions = jpeg.indexOf(Buffer.from('ffc00011', 'hex'));
  assert.ok(dimensions >= 0);
  jpeg.writeUInt16BE(1000, dimensions + 5);
  jpeg.writeUInt16BE(2000, dimensions + 7);
  const large = new File([jpeg], '2000x1000.jpg', { type: 'image/jpeg' });
  const pool = createLocalImagePool();
  t.after(() => pool.clear());
  const candidate = await pool.importFile(large);
  assert.equal(candidate.blob, large);
  assert.equal((await pool.prepare(candidate.key)).blob, large);
  assert.notEqual(makeUrl.mock.calls[0].arguments[0], large);
  assert.deepEqual(requests[0], { type: 'image/jpeg', quality: 0.82, width: 384, height: 192 });
});

test('批量池中拒绝非法项后仍可导入合法图，队列有并发上限且排队可取消', async (t) => {
  fakeBrowser(t);
  const pool = createLocalImagePool();
  t.after(() => pool.clear());
  const results = await Promise.allSettled([
    pool.importFile(new File(['<svg onload=evil()>'], 'fake.png', { type: 'image/png' })),
    pool.importFile(new File([PNG], 'good.png', { type: 'image/png' })),
  ]);
  assert.deepEqual(results.map(({ status }) => status), ['rejected', 'fulfilled']);
  assert.equal(pool.list()[0].name, 'good.png');

  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const active = t.mock.fn(() => held);
  const one = withImageProcessingSlot(active);
  const two = withImageProcessingSlot(active);
  const signal = new AbortController();
  const queued = withImageProcessingSlot(active, signal.signal);
  signal.abort();
  await assert.rejects(queued, { name: 'AbortError' });
  assert.equal(active.mock.callCount(), 2);
  release();
  await Promise.all([one, two]);
});
