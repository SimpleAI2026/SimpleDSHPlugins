import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as bundleSource } from 'esbuild';
import { extractSource } from '../scripts/inspiration/lib/adapters.mjs';
import { readWebpDimensions } from '../scripts/inspiration/lib/webp.mjs';
import { attachThumbnails } from '../scripts/inspiration/lib/thumbnails.mjs';
import { readZipArchive } from '../scripts/inspiration/lib/zip-reader.mjs';
import { buildZip } from '../scripts/inspiration/lib/zip-writer.mjs';

const testDir = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(testDir, '..');
const repoRoot = resolve(pluginRoot, '..');
const WEBP_1X1 = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACwAQCdASoIAAgAAUAmJaACdLoABDAAAP7x3I/4DdfFtMv/vYL/3YL/3YL/WwAA', 'base64');
const VIDEO_SOURCE_IDS = [
  'GokuScraper-seedance-2-prompts-datasets',
  'awesome-ai-video-prompts',
  'awesome-seedance-2-prompts',
  'awesome-grok-imagine-prompts',
  'awesome-ad-video-prompts',
  'awesome-seedance-2-5-prompts',
  'LearnPrompt-awesome-seedance',
  'awesome-seedance',
  'awesome-video-prompts',
  'lanshu-awesome-ai-video-kit',
  'awesome-minimax-h3-prompts',
  'awesome-MiniMax-H3-cases',
  'awesome-seedance-2.5-prompts-skills',
  'awesome-seedance-2.5-prompts',
  'xianyu110-awesome-minimax-h3-prompts',
  'awesome-seedance-prompts',
  'awesome_sora2_prompt',
  'Awesome-Veo3-Prompts',
  'awesome-veo3-videos',
  'awesome-tiktok-shop-video-prompts',
  'h3-prompt-journal',
  'awesome-image-video-prompts',
];

async function loadHostInternals(t) {
  const dir = await mkdtemp(join(tmpdir(), 'mc-inspiration-internals-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const result = await bundleSource({
    absWorkingDir: pluginRoot,
    stdin: {
      contents: [
        'export { validateIndex, validateManifest, validateCaseFile, validateCase } from "./src/host/inspiration/schema.ts";',
        'export { readZipArchive } from "./src/host/inspiration/zip.ts";',
        'export { createInspirationStore } from "./src/host/inspiration/store.ts";',
        'export { createInspirationImageHandler } from "./src/host/routes/inspiration-image.ts";',
      ].join('\n'),
      resolveDir: pluginRoot,
      sourcefile: 'inspiration-test-entry.ts',
      loader: 'ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    write: false,
    external: ['node:*'],
    logLevel: 'silent',
  });
  const file = join(dir, 'internals.mjs');
  await writeFile(file, result.outputFiles[0].text);
  return import(pathToFileURL(file).href);
}

function sourceMeta(id, name) {
  return {
    id,
    name,
    repository: `https://github.com/example/${id}`,
    commit: '0123456789abcdef0123456789abcdef01234567',
    license: 'MIT',
    attribution: `example/${id}`,
  };
}

function validCase(overrides = {}) {
  return {
    id: 'test-source::case-1',
    name: 'Test Case',
    type: 'image',
    prompt: 'A complete prompt for testing.',
    description: 'A complete description for testing.',
    source: 'Test Source',
    sourceId: 'test-source',
    image: 'https://example.invalid/image.jpg',
    category: 'Other Use Cases',
    ...overrides,
  };
}

async function writeFixturePackage(root, { caseCount = 2, includeThumbnail = true, includeThumbnailEntry = true } = {}) {
  const source = sourceMeta('test-source', 'Test Source');
  const imagePath = 'images/local.webp';
  const thumbnailPath = 'thumbnails/url-1.webp';
  const manifest = {
    formatVersion: 1,
    caseSchemaVersion: 1,
    id: 'test-mixed',
    name: 'Mixed Package',
    description: 'A test package',
    caseFiles: ['cases/000.json'],
    caseCount,
    sources: [source],
  };
  const cases = [
    validCase({
      id: 'test-source::url-1',
      name: 'Remote Image',
      source: 'Test Source',
      sourceId: 'test-source',
      ...(includeThumbnail ? { thumbnail: thumbnailPath } : {}),
    }),
    validCase({
      id: 'test-source::local-1',
      name: 'Local Image',
      source: 'Test Source',
      sourceId: 'test-source',
      image: imagePath,
    }),
  ];
  const entries = [
    { name: 'manifest.json', data: JSON.stringify(manifest), compress: 'deflate' },
    { name: 'cases/000.json', data: JSON.stringify({ caseSchemaVersion: 1, libraryId: 'test-mixed', cases }), compress: 'deflate' },
    { name: imagePath, data: WEBP_1X1, compress: 'store' },
  ];
  if (includeThumbnailEntry) entries.push({ name: thumbnailPath, data: WEBP_1X1, compress: 'store' });
  const zip = buildZip(entries);
  const assets = join(root, 'assets', 'inspiration');
  await writeFile(join(assets, 'index.json'), JSON.stringify({
    formatVersion: 1,
    libraries: [{
      id: 'test-mixed',
      name: 'Mixed Package',
      description: 'A test package',
      caseCount,
      package: 'test-mixed.zip',
      sources: [source],
    }],
    total: caseCount,
  }));
  await writeFile(join(assets, 'test-mixed.zip'), zip);
  return { zip, manifest, cases };
}

test('灵感来源登记表覆盖 34 个候选并保留许可与排除原因', async () => {
  const registry = JSON.parse(await readFile(new URL('../scripts/inspiration/sources.json', import.meta.url), 'utf8'));
  assert.equal(registry.sources.length, 34);
  const included = registry.sources.filter((source) => source.included);
  const excluded = registry.sources.filter((source) => !source.included);
  assert.equal(included.length, 15);
  assert.equal(excluded.length, 19);
  for (const source of registry.sources) {
    for (const key of ['id', 'name', 'repository', 'commit', 'license', 'attribution']) assert.ok(source[key], `${source.id} missing ${key}`);
    assert.match(source.commit, /^[0-9a-f]{40}$/);
  }
  assert.deepEqual(included.map((source) => source.id).sort(), [
    'Awesome-Nano-Banana-images',
    'GPT-Image2-Skill',
    'YouMind-OpenLab-awesome-gpt-image-2',
    'awesome-ad-video-prompts',
    'awesome-ai-video-prompts',
    'awesome-gpt-image',
    'awesome-gpt-image-2',
    'awesome-gpt-image-2-API-Prompts',
    'awesome-grok-imagine-prompts',
    'awesome-nano-banana-pro-prompts',
    'awesome-nanobanana-pro',
    'awesome-seedance-2-5-prompts',
    'awesome-seedance-2-prompts',
    'banana-prompt-quicker',
    'handraw-style',
  ]);
  assert.ok(excluded.every((source) => source.reason));
  const videoSources = VIDEO_SOURCE_IDS.map((id) => registry.sources.find((source) => source.id === id));
  assert.ok(videoSources.every(Boolean), '22 个视频来源必须全部登记');
  assert.equal(videoSources.length, 22);
  assert.equal(videoSources.filter((source) => source.included).length, 5);
  assert.equal(videoSources.filter((source) => !source.included).length, 17);
  assert.deepEqual(videoSources.filter((source) => source.included).map((source) => source.id).sort(), [
    'awesome-ad-video-prompts',
    'awesome-ai-video-prompts',
    'awesome-grok-imagine-prompts',
    'awesome-seedance-2-5-prompts',
    'awesome-seedance-2-prompts',
  ]);
  const goku = registry.sources.find((source) => source.id === 'GokuScraper-seedance-2-prompts-datasets');
  assert.equal(goku.included, false);
  assert.match(goku.reason, /案例量过大/);
  const ofox = registry.sources.find((source) => source.id === 'awesome-ai-video-prompts');
  assert.deepEqual(ofox.libraryRoutes.map((route) => route.library), ['seedance', 'other-videos']);
  assert.deepEqual(ofox.libraryRoutes.flatMap((route) => route.models), ['Seedance 2.5', 'MiniMax Hailuo 3', 'Wan 3.0']);
  const licenses = Object.fromEntries(registry.sources.map((source) => [source.id, source.license]));
  assert.equal(licenses['awesome-gpt-image-2'], 'MIT');
  assert.equal(licenses['handraw-style'], 'MIT with Attribution Requirement');
  assert.equal(licenses['Awesome-Nano-Banana-images'], 'Apache-2.0');
  assert.equal(licenses['awesome-nanobanana-pro'], 'MIT');
  assert.equal(licenses['awesome-gpt-image-2-API-Prompts'], 'CC0-1.0');
  assert.equal(licenses['gpt4o-image-prompts'], '未发现 LICENSE');
  const report = JSON.parse(await readFile(new URL('../scripts/inspiration/build-report.json', import.meta.url), 'utf8'));
  assert.equal(report.candidates.length, 34);
  const glideaReport = report.candidates.find((item) => item.id === 'banana-prompt-quicker');
  assert.equal(glideaReport.dropped.safety, 33);
  assert.equal(glideaReport.keptBeforeDedup, 290);
  const expectedRaw = {
    'awesome-gpt-image-2': 546,
    'awesome-gpt-image-2-API-Prompts': 966,
    'GPT-Image2-Skill': 191,
    'awesome-gpt-image': 72,
    'YouMind-OpenLab-awesome-gpt-image-2': 126,
    'Awesome-Nano-Banana-images': 138,
    'awesome-nano-banana-pro-prompts': 129,
    'awesome-nanobanana-pro': 70,
    'banana-prompt-quicker': 323,
    'handraw-style': 626,
    'awesome-ai-video-prompts': 478,
    'awesome-seedance-2-prompts': 106,
    'awesome-grok-imagine-prompts': 103,
    'awesome-ad-video-prompts': 52,
    'awesome-seedance-2-5-prompts': 24,
  };
  for (const [id, count] of Object.entries(expectedRaw)) {
    const entry = report.candidates.find((item) => item.id === id);
    assert.equal(entry.rawCount, count, `${id} raw count`);
    assert.equal(entry.imageMode.local, 0, `${id} 当前来源应优先使用图片 URL`);
    assert.ok(entry.kept > 0, `${id} must keep cases`);
  }
  assert.equal(report.candidates.filter((item) => item.included).length, 15);
  assert.equal(report.candidates.find((item) => item.id === 'GokuScraper-seedance-2-prompts-datasets').included, false);
  const ofoxReport = report.candidates.find((item) => item.id === 'awesome-ai-video-prompts');
  assert.deepEqual(ofoxReport.libraries, ['seedance', 'other-videos']);
  assert.deepEqual(ofoxReport.libraryCounts, { seedance: 151, 'other-videos': 324 });
  assert.equal(ofoxReport.kept, 475);
  const notice = await readFile(new URL('../NOTICE', import.meta.url), 'utf8');
  for (const source of included) {
    assert.ok(notice.includes(source.repository), `NOTICE 缺少仓库 ${source.id}`);
    assert.ok(notice.includes(source.commit), `NOTICE 缺少提交 ${source.id}`);
  }
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(`${report.totals.cases.toLocaleString('en-US')} 条案例`), 'README 总数必须与构建报告一致');
  assert.ok(readme.includes(`GPT Images ${report.libraries.find((item) => item.id === 'gpt-images').caseCount.toLocaleString('en-US')}`));
  assert.ok(readme.includes(`Nano Banana ${report.libraries.find((item) => item.id === 'nano-banana').caseCount}`));
  assert.ok(readme.includes(`Seedance ${report.libraries.find((item) => item.id === 'seedance').caseCount}`));
  assert.ok(readme.includes(`广告视频 ${report.libraries.find((item) => item.id === 'ad-video').caseCount}`));
  assert.ok(readme.includes(`其他视频 ${report.libraries.find((item) => item.id === 'other-videos').caseCount}`));
});

test('视频来源拒绝未登记的模型目录', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mc-ofox-unknown-model-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  await mkdir(join(root, 'thirdparty', 'awesome-ai-video-prompts', 'models', 'future-model'), { recursive: true });
  await assert.rejects(
    () => extractSource(
      {
        id: 'awesome-ai-video-prompts',
        adapter: 'ofox-ai-video',
        libraryRoutes: [
          { library: 'seedance', models: ['Seedance 2.5'] },
          { library: 'other-videos', models: ['MiniMax Hailuo 3', 'Wan 3.0'] },
        ],
      },
      { root, repoDir: 'awesome-ai-video-prompts' },
    ),
    /unregistered model directory future-model/,
  );
});

test('视频案例库包不包含视频文件或内部路由字段', async (t) => {
  const { readZipArchive } = await loadHostInternals(t);
  for (const libraryId of ['seedance', 'ad-video', 'other-videos']) {
    const archive = readZipArchive(await readFile(new URL(`../assets/inspiration/${libraryId}.zip`, import.meta.url)));
    assert.ok(archive.names.every((name) => !/\.(?:mp4|webm|mov)$/i.test(name)), `${libraryId} 不得打包视频文件`);
    for (const name of archive.names.filter((entry) => entry.startsWith('cases/'))) {
      const file = JSON.parse(archive.read(name).toString('utf8'));
      for (const item of file.cases) {
        assert.equal(Object.prototype.hasOwnProperty.call(item, 'libraryId'), false, `${item.id} 泄漏内部 libraryId`);
        assert.equal(item.type, 'video');
      }
    }
  }
});

test('统一 case schema 拒绝缺字段、无图、空描述与非法类型', async (t) => {
  const { validateCase } = await loadHostInternals(t);
  const machineSchema = JSON.parse(await readFile(new URL('../scripts/inspiration/case.schema.json', import.meta.url), 'utf8'));
  assert.ok(machineSchema.properties.thumbnail, '机器可读 schema 必须声明可选 thumbnail');
  assert.equal(machineSchema.required.includes('thumbnail'), false, 'thumbnail 不得成为必填字段');
  assert.doesNotThrow(() => validateCase(validCase()));
  assert.doesNotThrow(() => validateCase(validCase({ thumbnail: 'thumbnails/case-1.webp' })));
  assert.throws(() => validateCase(validCase({ name: '' })), /invalid case\.name/);
  assert.throws(() => validateCase(validCase({ prompt: '' })), /invalid case\.prompt/);
  assert.throws(() => validateCase(validCase({ description: '' })), /invalid case\.description/);
  assert.throws(() => validateCase(validCase({ image: '' })), /invalid case\.image/);
  assert.throws(() => validateCase(validCase({ type: 'audio' })), /invalid case type/);
  assert.throws(() => validateCase(validCase({ id: 'case-1' })), /namespaced by sourceId/);
  assert.throws(() => validateCase(validCase({ image: '../secret.webp' })), /unsafe case image address/);
  assert.throws(() => validateCase(validCase({ image: 'images/not-webp.png' })), /unsafe case image address/);
  assert.throws(() => validateCase(validCase({ thumbnail: '../secret.webp' })), /unsafe case thumbnail/);
  assert.throws(() => validateCase(validCase({ thumbnail: '/absolute.webp' })), /unsafe case thumbnail/);
  assert.throws(() => validateCase(validCase({ thumbnail: 'thumbnails/not-webp.png' })), /unsafe case thumbnail/);
});

test('README 的三个维护示例通过 case schema 校验', async (t) => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const block = readme.match(/<!-- inspiration-case-examples:start -->\s*```json\s*([\s\S]*?)```\s*<!-- inspiration-case-examples:end -->/);
  assert.ok(block, 'README 必须包含 inspiration-case-examples 标记的 JSON 示例');
  const examples = JSON.parse(block[1]);
  assert.equal(examples.length, 3);
  const { validateCase } = await loadHostInternals(t);
  for (const example of examples) assert.doesNotThrow(() => validateCase(example), example.id);
  assert.ok(examples.every((example) => /^thumbnails\/[0-9a-f]{40}\.webp$/.test(example.thumbnail)), '文档示例必须展示 thumbnail');
  assert.deepEqual(examples.map((example) => example.sourceId), [
    'awesome-gpt-image',
    'Awesome-Nano-Banana-images',
    'handraw-style',
  ]);
});

test('写入器生成可确定的 ZIP，读取器校验 CRC 与条目完整性', async (t) => {
  const { readZipArchive } = await loadHostInternals(t);
  const entries = [
    { name: 'manifest.json', data: JSON.stringify({ hello: '世界' }), compress: 'deflate' },
    { name: 'images/a.webp', data: WEBP_1X1, compress: 'store' },
  ];
  const first = buildZip(entries);
  const second = buildZip(entries);
  assert.deepEqual(first, second, '相同条目必须生成相同 ZIP');
  const archive = readZipArchive(first);
  assert.deepEqual(archive.names.sort(), ['images/a.webp', 'manifest.json']);
  assert.deepEqual(JSON.parse(archive.read('manifest.json').toString('utf8')), { hello: '世界' });
  assert.deepEqual(archive.read('images/a.webp'), WEBP_1X1);
  assert.throws(() => archive.read('missing.json'), /missing zip entry/);
  const corrupted = Buffer.from(buildZip([{ name: 'x.txt', data: 'hello', compress: 'store' }]));
  const dataStart = 30 + Buffer.byteLength('x.txt');
  corrupted[dataStart] = (corrupted[dataStart] ?? 0) ^ 0xff;
  assert.throws(() => readZipArchive(corrupted).read('x.txt'), /crc mismatch/);
  assert.throws(() => buildZip([{ name: '../evil.txt', data: 'x' }]), /invalid or duplicate ZIP entry name/);
  assert.throws(() => buildZip([{ name: '/absolute.txt', data: 'x' }]), /invalid or duplicate ZIP entry name/);
  assert.throws(() => buildZip([{ name: 'dup.txt', data: '1' }, { name: 'dup.txt', data: '2' }]), /invalid or duplicate ZIP entry name/);
});

test('库索引按库加载、混合图片地址可解析，图片路由只服务包内图片', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mc-inspiration-fixture-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  await mkdir(join(root, 'assets', 'inspiration'), { recursive: true });
  await writeFixturePackage(root);
  const { createInspirationStore, createInspirationImageHandler } = await loadHostInternals(t);
  const store = createInspirationStore(root);
  const catalog = await store.catalog();
  assert.equal(catalog.schemaVersion, 2);
  assert.equal(catalog.libraries.length, 1);
  assert.equal(catalog.libraries[0].cases, undefined);
  const library = await store.library('test-mixed');
  assert.equal(library.caseCount, 2);
  assert.equal(library.cases[0].image.startsWith('https://'), true);
  assert.equal(library.cases[0].thumbnail, 'thumbnails/url-1.webp');
  assert.equal(library.cases[1].image, 'images/local.webp');
  await assert.rejects(() => store.localImage('test-mixed', library.cases[0].id), (error) => error.code === 'inspiration-image-not-local');
  assert.deepEqual(await store.localImage('test-mixed', library.cases[1].id), WEBP_1X1);
  assert.deepEqual(await store.localThumbnail('test-mixed', library.cases[0].id), WEBP_1X1);
  await assert.rejects(() => store.localThumbnail('test-mixed', library.cases[1].id), (error) => error.code === 'inspiration-thumbnail-not-found');
  const handler = createInspirationImageHandler({ inspiration: store });
  const base = 'http://127.0.0.1/api/mycreator/inspiration-image';
  const success = await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}`));
  assert.equal(success.status, 200);
  assert.equal(success.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await success.arrayBuffer()), WEBP_1X1);
  const thumbnail = await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[0].id)}&variant=thumbnail`));
  assert.equal(thumbnail.status, 200);
  assert.equal(thumbnail.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await thumbnail.arrayBuffer()), WEBP_1X1);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}&variant=thumbnail`))).status, 404);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[0].id)}&variant=other`))).status, 400);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[0].id)}`))).status, 404);
  assert.equal((await handler(new Request(`${base}?libraryId=missing&caseId=${encodeURIComponent(library.cases[1].id)}`))).status, 404);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}&url=https://evil.example/x.jpg`))).status, 400);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}`, { headers: { origin: 'https://evil.example' } }))).status, 403);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[0].id)}&variant=thumbnail`, { headers: { origin: 'https://evil.example' } }))).status, 403);
});

test('manifest 数量或版本不一致的包被拒绝', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mc-inspiration-bad-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  await mkdir(join(root, 'assets', 'inspiration'), { recursive: true });
  await writeFixturePackage(root, { caseCount: 1 });
  const { createInspirationStore } = await loadHostInternals(t);
  const store = createInspirationStore(root);
  await assert.rejects(() => store.library('test-mixed'), /案例数量不一致|实际案例数量不一致/);
});

test('Host 拒绝引用了缺失缩略图条目的包', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mc-inspiration-bad-thumbnail-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  await mkdir(join(root, 'assets', 'inspiration'), { recursive: true });
  await writeFixturePackage(root, { includeThumbnailEntry: false });
  const { createInspirationStore } = await loadHostInternals(t);
  const store = createInspirationStore(root);
  await assert.rejects(() => store.library('test-mixed'), /案例缩略图不在包中/);
});

test('旧 976 条灵感案例 ID 在新案例库中全部保留', async (t) => {
  const legacy = JSON.parse(await readFile(new URL('./fixtures/inspiration-legacy-ids.json', import.meta.url), 'utf8'));
  assert.equal(legacy.count, 976);
  const { readZipArchive } = await loadHostInternals(t);
  const ids = new Set();
  for (const packageName of ['gpt-images.zip', 'nano-banana.zip', 'styles.zip']) {
    const archive = readZipArchive(await readFile(new URL(`../assets/inspiration/${packageName}`, import.meta.url)));
    for (const name of archive.names) {
      if (!name.startsWith('cases/')) continue;
      const file = JSON.parse(archive.read(name).toString('utf8'));
      for (const item of file.cases) ids.add(item.id);
    }
  }
  const missing = legacy.ids.filter((id) => !ids.has(id));
  assert.deepEqual(missing, [], '旧收藏依赖的案例 ID 不得消失');
});

test('六库缩略图覆盖、尺寸门禁、来源记录与包内条目一致', async () => {
  const report = JSON.parse(await readFile(new URL('../scripts/inspiration/build-report.json', import.meta.url), 'utf8'));
  assert.equal(report.totals.thumbnails.available, 3624);
  assert.equal(report.totals.thumbnails.missing, 10);
  assert.equal(report.totals.thumbnails.maxDimension, 280);
  assert.ok(report.totals.thumbnails.maxBytes <= 20 * 1024);
  assert.equal(report.thumbnailItems.length, 3624);
  assert.equal(report.thumbnailFailures.length, 10);
  assert.ok(report.thumbnailItems.some((item) => item.sourceType === 'video-frame'), '必须记录 MP4 首帧来源');
  for (const item of report.thumbnailItems) {
    assert.match(item.sourceHash, /^[0-9a-f]{64}$/);
    assert.ok(item.bytes > 0 && item.bytes <= 20 * 1024, `${item.caseId} bytes`);
    assert.ok(item.width <= 280 && item.height <= 280, `${item.caseId} dimensions`);
    assert.match(item.thumbnail, /^thumbnails\/[0-9a-f]{40}\.webp$/);
  }
  const expectedMissing = report.thumbnailFailures.map((item) => item.caseId).sort();
  let available = 0;
  let missing = 0;
  let totalBytes = 0;
  let maxBytes = 0;
  let maxDimension = 0;
  const missingIds = [];
  const libraries = ['gpt-images', 'nano-banana', 'styles', 'seedance', 'ad-video', 'other-videos'];
  for (const libraryId of libraries) {
    const archive = readZipArchive(await readFile(new URL(`../assets/inspiration/${libraryId}.zip`, import.meta.url)));
    const referenced = new Set();
    assert.equal(archive.names.some((name) => /\.(?:mp4|webm|mov)$/i.test(name)), false, `${libraryId} 不得包含视频文件`);
    for (const name of archive.names) {
      if (name.startsWith('cases/') || name === 'manifest.json' || name.startsWith('thumbnails/')) continue;
      assert.fail(`${libraryId} 包含预期之外的资产条目 ${name}`);
    }
    for (const name of archive.names.filter((entry) => entry.startsWith('cases/'))) {
      const file = JSON.parse(archive.read(name).toString('utf8'));
      for (const item of file.cases) {
        assert.match(item.image, /^https?:\/\//, `${item.id} 必须保留原始 URL`);
        if (!item.thumbnail) {
          missing += 1;
          missingIds.push(item.id);
          continue;
        }
        assert.match(item.thumbnail, /^thumbnails\/[0-9a-f]{40}\.webp$/);
        assert.ok(archive.entries.has(item.thumbnail), `${item.id} 缩略图必须在包内`);
        assert.equal(referenced.has(item.thumbnail), false, `${item.id} 缩略图路径不得重复引用`);
        referenced.add(item.thumbnail);
        const bytes = archive.read(item.thumbnail);
        const dimensions = readWebpDimensions(bytes);
        assert.ok(dimensions, `${item.id} 缩略图必须是可解析 WebP`);
        assert.ok(dimensions.width <= 280 && dimensions.height <= 280, `${item.id} 缩略图尺寸超限`);
        assert.ok(bytes.length <= 20 * 1024, `${item.id} 缩略图体积超限`);
        available += 1;
        totalBytes += bytes.length;
        maxBytes = Math.max(maxBytes, bytes.length);
        maxDimension = Math.max(maxDimension, dimensions.width, dimensions.height);
      }
    }
    const thumbnailEntries = archive.names.filter((name) => name.startsWith('thumbnails/'));
    assert.equal(thumbnailEntries.length, referenced.size, `${libraryId} 存在未引用的缩略图条目或被引用的缺失条目`);
    for (const name of thumbnailEntries) assert.ok(referenced.has(name), `${libraryId} 缩略图条目未被案例引用: ${name}`);
  }
  assert.equal(available, 3624);
  assert.equal(missing, 10);
  assert.deepEqual(missingIds.sort(), expectedMissing);
  assert.equal(totalBytes, report.totals.thumbnails.bytes);
  assert.equal(maxBytes, report.totals.thumbnails.maxBytes);
  assert.equal(maxDimension, report.totals.thumbnails.maxDimension);
  assert.ok(report.thumbnailTools?.pillow, '报告必须记录 Pillow 版本');
  assert.ok(report.thumbnailTools?.ffmpeg, '报告必须记录 ffmpeg 版本');
  assert.deepEqual(report.thumbnailSettings, { version: 2, maxSide: 280, maxBytes: 20 * 1024, quality: 50 });
});

test('已提交缩略图可在离线检查中全部复用，缺失案例沿用报告且不触发下载', async () => {
  const index = JSON.parse(await readFile(new URL('../assets/inspiration/index.json', import.meta.url), 'utf8'));
  const registry = JSON.parse(await readFile(new URL('../scripts/inspiration/sources.json', import.meta.url), 'utf8'));
  const libraryData = [];
  for (const library of index.libraries) {
    const archive = readZipArchive(await readFile(new URL(`../assets/inspiration/${library.package}`, import.meta.url)));
    const cases = [];
    for (const name of archive.names.filter((entry) => entry.startsWith('cases/'))) {
      const file = JSON.parse(archive.read(name).toString('utf8'));
      cases.push(...file.cases);
    }
    libraryData.push({ library: { id: library.id }, cases });
  }
  const reportPath = new URL('../scripts/inspiration/build-report.json', import.meta.url);
  const result = await attachThumbnails({
    pluginRoot,
    repoRoot: resolve(pluginRoot, '..'),
    sources: registry.sources,
    libraryData,
    packagesRoot: resolve(pluginRoot, 'assets', 'inspiration'),
    reportPath: fileURLToPath(reportPath),
    proxyTemplate: '',
    refresh: false,
    dryRun: true,
  });
  assert.equal(result.totals.available, 3624);
  assert.equal(result.totals.missing, 10);
  assert.equal(result.totals.reused, 3624);
  assert.equal(result.items.length, 3624);
  assert.equal(result.failures.length, 10);
  assert.ok(result.items.every((item) => item.reused === true));
  assert.ok(result.items.every((item) => /^[0-9a-f]{64}$/.test(item.sourceHash)));
  assert.ok(result.tools?.pillow);
  const staleReport = JSON.parse(await readFile(reportPath, 'utf8'));
  staleReport.thumbnailSettings = { ...staleReport.thumbnailSettings, maxSide: 160 };
  const tempDir = await mkdtemp(join(tmpdir(), 'mc-thumb-settings-'));
  try {
    const staleReportPath = join(tempDir, 'build-report.json');
    await writeFile(staleReportPath, JSON.stringify(staleReport));
    const stale = await attachThumbnails({
      pluginRoot,
      repoRoot: resolve(pluginRoot, '..'),
      sources: registry.sources,
      libraryData,
      packagesRoot: resolve(pluginRoot, 'assets', 'inspiration'),
      reportPath: staleReportPath,
      proxyTemplate: '',
      refresh: false,
      dryRun: true,
    });
    assert.equal(stale.totals.available, 0, '生成参数变化后不得复用旧缩略图');
    assert.equal(stale.totals.missing, 3634);
    assert.equal(stale.totals.reused, 0);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
