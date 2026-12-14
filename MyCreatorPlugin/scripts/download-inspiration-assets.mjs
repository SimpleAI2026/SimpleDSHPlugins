import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cacheRoot = process.env.MYCREATOR_INSPIRATION_CACHE || '.cache/inspiration-originals';
const originalRoot = resolve(root, cacheRoot);
const SOURCES = [
  {
    id: 'awesome-gpt-image-2',
    data: 'src/host/inspiration/data/awesome-gpt-image-2.json',
    urls: [
      (path) => `https://cdn.jsdelivr.net/gh/freestylefly/awesome-gpt-image-2@c7d293963b21c60bf338003915438cc5c39dd3ca/data${path}`,
      (path) => `https://gpt-image2.canghe.ai${path}`,
      (path) => `https://raw.githubusercontent.com/freestylefly/awesome-gpt-image-2/c7d293963b21c60bf338003915438cc5c39dd3ca/data${path}`,
    ],
  },
  {
    id: 'handraw-style',
    data: 'src/host/inspiration/data/handraw-style.json',
    urls: [
      (path) => `https://cdn.jsdelivr.net/gh/yang0/handraw-style@50998b094866e22007001161bca12c892a3796b1${path}`,
      (path) => `https://raw.githubusercontent.com/yang0/handraw-style/50998b094866e22007001161bca12c892a3796b1${path}`,
    ],
  },
];

const CONCURRENCY = 8;
const MAX_ORIGINAL_BYTES = 32 * 1024 * 1024;

function targetPath(sourceId, image) {
  if (typeof image !== 'string' || !image.startsWith('/images/') || image.includes('..')) {
    throw new Error(`Unsafe image path: ${image}`);
  }
  return join(originalRoot, sourceId, image.slice(1));
}

function matchesMagic(bytes, path) {
  const ext = path.toLowerCase().split('.').pop();
  if (ext === 'jpg' || ext === 'jpeg') return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (ext === 'png') return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === 'webp') return bytes.length > 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  return false;
}

async function existingValid(filePath) {
  try {
    const info = await stat(filePath);
    if (!info.isFile() || info.size <= 64 || info.size > MAX_ORIGINAL_BYTES) return false;
    const bytes = await readFile(filePath);
    return matchesMagic(bytes, filePath);
  } catch {
    return false;
  }
}

async function downloadOne(source, item) {
  const target = targetPath(source.id, item.image);
  if (await existingValid(target)) return 'skipped';
  let lastError = 'no candidate URL';
  for (const urlFor of source.urls) {
    const url = urlFor(item.image);
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(60_000),
        headers: { accept: 'image/avif,image/webp,image/png,image/jpeg' },
      });
      if (!response.ok) {
        lastError = `${response.status} ${url}`;
        continue;
      }
      const type = (response.headers.get('content-type') ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) {
        lastError = `unexpected content-type ${type} ${url}`;
        continue;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length <= 64 || bytes.length > MAX_ORIGINAL_BYTES || !matchesMagic(bytes, target)) {
        lastError = `invalid image payload ${url}`;
        continue;
      }
      await mkdir(dirname(target), { recursive: true });
      const temp = `${target}.download`;
      await writeFile(temp, bytes);
      await rename(temp, target);
      return 'downloaded';
    } catch (error) {
      lastError = `${error instanceof Error ? error.message : String(error)} ${url}`;
    }
  }
  throw new Error(`[${source.id}] ${item.id} ${item.image} failed: ${lastError}`);
}

async function runPool(items, worker) {
  let index = 0;
  let completed = 0;
  const failures = [];
  const counts = { skipped: 0, downloaded: 0 };
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      const item = items[current];
      try {
        const outcome = await worker(item.source, item.caseItem);
        counts[outcome] = (counts[outcome] ?? 0) + 1;
        completed += 1;
        if (completed % 25 === 0 || completed === items.length) {
          console.log(`originals progress ${completed}/${items.length} (${outcome})`);
        }
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
        completed += 1;
        console.error(failures[failures.length - 1]);
      }
    }
  });
  await Promise.all(workers);
  return { failures, counts };
}

const work = [];
for (const source of SOURCES) {
  const document = JSON.parse(await readFile(join(root, source.data), 'utf8'));
  const cases = Array.isArray(document.cases) ? document.cases : [];
  console.log(`${source.id}: ${cases.length} cases`);
  for (const item of cases) work.push({ source, caseItem: item });
}

console.log(`Downloading original images into ${originalRoot} ...`);
const { failures, counts } = await runPool(work, downloadOne);
if (failures.length > 0) {
  console.error(`\n${failures.length} original image(s) failed to download.`);
  process.exitCode = 1;
} else {
  console.log(`\nOriginal images ready: ${counts.downloaded + counts.skipped} files in ${originalRoot}.`);
  console.log(`Next: npm run assets:inspiration:compress`);
}
