import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as bundleSource } from 'esbuild';
import { buildZip } from '../scripts/inspiration/lib/zip-writer.mjs';

const testDir = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(testDir, '..');
const repoRoot = resolve(pluginRoot, '..');
const WEBP_1X1 = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACwAQCdASoIAAgAAUAmJaACdLoABDAAAP7x3I/4DdfFtMv/vYL/3YL/3YL/WwAA', 'base64');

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

async function writeFixturePackage(root, { caseCount = 2 } = {}) {
  const source = sourceMeta('test-source', 'Test Source');
  const imagePath = 'images/local.webp';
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
    validCase({ id: 'test-source::url-1', name: 'Remote Image', source: 'Test Source', sourceId: 'test-source' }),
    validCase({
      id: 'test-source::local-1',
      name: 'Local Image',
      source: 'Test Source',
      sourceId: 'test-source',
      image: imagePath,
    }),
  ];
  const zip = buildZip([
    { name: 'manifest.json', data: JSON.stringify(manifest), compress: 'deflate' },
    { name: 'cases/000.json', data: JSON.stringify({ caseSchemaVersion: 1, libraryId: 'test-mixed', cases }), compress: 'deflate' },
    { name: imagePath, data: WEBP_1X1, compress: 'store' },
  ]);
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

test('灵感来源登记表覆盖 13 个候选并保留许可与排除原因', async () => {
  const registry = JSON.parse(await readFile(new URL('../scripts/inspiration/sources.json', import.meta.url), 'utf8'));
  assert.equal(registry.sources.length, 13);
  const included = registry.sources.filter((source) => source.included);
  const excluded = registry.sources.filter((source) => !source.included);
  assert.equal(included.length, 10);
  assert.equal(excluded.length, 3);
  for (const source of registry.sources) {
    for (const key of ['id', 'name', 'repository', 'commit', 'license', 'attribution']) assert.ok(source[key], `${source.id} missing ${key}`);
    assert.match(source.commit, /^[0-9a-f]{40}$/);
  }
  assert.deepEqual(included.map((source) => source.id).sort(), [
    'Awesome-Nano-Banana-images',
    'GPT-Image2-Skill',
    'YouMind-OpenLab-awesome-gpt-image-2',
    'awesome-gpt-image',
    'awesome-gpt-image-2',
    'awesome-gpt-image-2-API-Prompts',
    'awesome-nano-banana-pro-prompts',
    'awesome-nanobanana-pro',
    'banana-prompt-quicker',
    'handraw-style',
  ]);
  assert.ok(excluded.every((source) => source.reason));
  const licenses = Object.fromEntries(registry.sources.map((source) => [source.id, source.license]));
  assert.equal(licenses['awesome-gpt-image-2'], 'MIT');
  assert.equal(licenses['handraw-style'], 'MIT with Attribution Requirement');
  assert.equal(licenses['Awesome-Nano-Banana-images'], 'Apache-2.0');
  assert.equal(licenses['awesome-nanobanana-pro'], 'MIT');
  assert.equal(licenses['awesome-gpt-image-2-API-Prompts'], 'CC0-1.0');
  assert.equal(licenses['gpt4o-image-prompts'], '未发现 LICENSE');
  const report = JSON.parse(await readFile(new URL('../scripts/inspiration/build-report.json', import.meta.url), 'utf8'));
  assert.equal(report.candidates.length, 13);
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
  };
  for (const [id, count] of Object.entries(expectedRaw)) {
    const entry = report.candidates.find((item) => item.id === id);
    assert.equal(entry.rawCount, count, `${id} raw count`);
    assert.equal(entry.imageMode.local, 0, `${id} 当前来源应优先使用图片 URL`);
    assert.ok(entry.kept > 0, `${id} must keep cases`);
  }
  const notice = await readFile(new URL('../NOTICE', import.meta.url), 'utf8');
  for (const source of included) {
    assert.ok(notice.includes(source.repository), `NOTICE 缺少仓库 ${source.id}`);
    assert.ok(notice.includes(source.commit), `NOTICE 缺少提交 ${source.id}`);
  }
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(`${report.totals.cases.toLocaleString('en-US')} 条案例`), 'README 总数必须与构建报告一致');
  assert.ok(readme.includes(`GPT Images ${report.libraries.find((item) => item.id === 'gpt-images').caseCount.toLocaleString('en-US')}`));
  assert.ok(readme.includes(`Nano Banana ${report.libraries.find((item) => item.id === 'nano-banana').caseCount}`));
});

test('统一 case schema 拒绝缺字段、无图、空描述与非法类型', async (t) => {
  const { validateCase } = await loadHostInternals(t);
  assert.doesNotThrow(() => validateCase(validCase()));
  assert.throws(() => validateCase(validCase({ name: '' })), /invalid case\.name/);
  assert.throws(() => validateCase(validCase({ prompt: '' })), /invalid case\.prompt/);
  assert.throws(() => validateCase(validCase({ description: '' })), /invalid case\.description/);
  assert.throws(() => validateCase(validCase({ image: '' })), /invalid case\.image/);
  assert.throws(() => validateCase(validCase({ type: 'audio' })), /invalid case type/);
  assert.throws(() => validateCase(validCase({ id: 'case-1' })), /namespaced by sourceId/);
  assert.throws(() => validateCase(validCase({ image: '../secret.webp' })), /unsafe case image address/);
  assert.throws(() => validateCase(validCase({ image: 'images/not-webp.png' })), /unsafe case image address/);
});

test('README 的三个维护示例通过 case schema 校验', async (t) => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const block = readme.match(/<!-- inspiration-case-examples:start -->\s*```json\s*([\s\S]*?)```\s*<!-- inspiration-case-examples:end -->/);
  assert.ok(block, 'README 必须包含 inspiration-case-examples 标记的 JSON 示例');
  const examples = JSON.parse(block[1]);
  assert.equal(examples.length, 3);
  const { validateCase } = await loadHostInternals(t);
  for (const example of examples) assert.doesNotThrow(() => validateCase(example), example.id);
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
  assert.equal(library.cases[1].image, 'images/local.webp');
  await assert.rejects(() => store.localImage('test-mixed', library.cases[0].id), (error) => error.code === 'inspiration-image-not-local');
  assert.deepEqual(await store.localImage('test-mixed', library.cases[1].id), WEBP_1X1);
  const handler = createInspirationImageHandler({ inspiration: store });
  const base = 'http://127.0.0.1/api/mycreator/inspiration-image';
  const success = await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}`));
  assert.equal(success.status, 200);
  assert.equal(success.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await success.arrayBuffer()), WEBP_1X1);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[0].id)}`))).status, 404);
  assert.equal((await handler(new Request(`${base}?libraryId=missing&caseId=${encodeURIComponent(library.cases[1].id)}`))).status, 404);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}&url=https://evil.example/x.jpg`))).status, 400);
  assert.equal((await handler(new Request(`${base}?libraryId=test-mixed&caseId=${encodeURIComponent(library.cases[1].id)}`, { headers: { origin: 'https://evil.example' } }))).status, 403);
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
