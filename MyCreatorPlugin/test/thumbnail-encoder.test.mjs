import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { readWebpDimensions } from '../scripts/inspiration/lib/webp.mjs';

const execFileAsync = promisify(execFile);
const testDir = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(testDir, '..');
const encoderScript = join(pluginRoot, 'scripts', 'inspiration', 'encode-thumbnails.py');
const python = process.env.INSPIRATION_PYTHON || 'python3';
const WEBP_1X1 = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACwAQCdASoIAAgAAUAmJaACdLoABDAAAP7x3I/4DdfFtMv/vYL/3YL/3YL/WwAA', 'base64');

async function hasTool(command, args) {
  try {
    await execFileAsync(command, args, { timeout: 30000 });
    return true;
  } catch {
    return false;
  }
}

test('缩略图编码器把图片压缩为 ≤160px/≤10KiB WebP，并支持视频首帧且不放大', async (t) => {
  if (!(await hasTool(python, ['-c', 'import PIL'])) || !(await hasTool('ffmpeg', ['-version']))) {
    t.skip('Python/Pillow or ffmpeg is unavailable');
    return;
  }
  const dir = await mkdtemp(join(tmpdir(), 'mc-thumbnail-encoder-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const smallSource = join(dir, 'small.webp');
  await writeFile(smallSource, WEBP_1X1);
  const sourceImage = await readFile(join(testDir, 'fixtures', 'thumbnail-source.png'));
  const sourceVideo = await readFile(join(testDir, 'fixtures', 'thumbnail-source.mp4'));
  const imagePath = join(dir, 'image.png');
  const videoPath = join(dir, 'video.mp4');
  await writeFile(imagePath, sourceImage);
  await writeFile(videoPath, sourceVideo);
  const manifestPath = join(dir, 'jobs.json');
  const resultPath = join(dir, 'results.json');
  const outputDir = join(dir, 'out');
  await writeFile(manifestPath, JSON.stringify({
    maxSide: 160,
    maxBytes: 10 * 1024,
    quality: 50,
    jobs: [
      { id: 'image', source: imagePath, output: 'image.webp' },
      { id: 'video', source: videoPath, output: 'video.webp' },
      { id: 'small', source: smallSource, output: 'small.webp' },
    ],
  }));
  await execFileAsync(python, [encoderScript, '--manifest', manifestPath, '--result', resultPath, '--output-dir', outputDir], {
    timeout: 120000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const payload = JSON.parse(await readFile(resultPath, 'utf8'));
  assert.ok(payload.tools?.pillow, '结果必须记录 Pillow 版本');
  const resultById = new Map(payload.results.map((item) => [item.id, item]));
  for (const id of ['image', 'video', 'small']) {
    const result = resultById.get(id);
    assert.equal(result?.status, 'ok', `${id} 必须编码成功`);
    assert.ok(result.bytes > 0 && result.bytes <= 10 * 1024);
    assert.ok(result.width <= 160 && result.height <= 160);
    const bytes = await readFile(join(outputDir, `${id}.webp`));
    assert.equal(bytes.length, result.bytes);
    const dimensions = readWebpDimensions(bytes);
    assert.deepEqual(dimensions, { width: result.width, height: result.height });
    const expectedHash = createHash('sha256').update(id === 'image' ? sourceImage : id === 'video' ? sourceVideo : WEBP_1X1).digest('hex');
    assert.equal(result.sourceHash, expectedHash);
  }
  assert.equal(resultById.get('video').frame, true, '非图片视频必须走首帧路径');
  assert.equal(resultById.get('small').width, 8, '小于 160px 的源图不得放大');
  assert.equal(resultById.get('small').height, 8);
});
