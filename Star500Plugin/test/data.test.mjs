import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCurated, csvToRecords, parseCsv, serialize } from '../scripts/generate-data.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const csvPath = resolve(root, '..', 'docs', 'dsh-star-top500-2026-12-14.csv');

test('CSV parser handles BOM, CRLF, quoted commas and escaped quotes', () => {
  const rows = parseCsv('\uFEFF' + 'a,b\r\n"x, y","say ""hi"""\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('curated data keeps only GitHub Stars > 500 and preserves Stars排名', async () => {
  const records = csvToRecords(await readFile(csvPath, 'utf8'));
  assert.equal(records.length, 500);
  const data = buildCurated(records, 'docs/dsh-star-top500-2026-12-14.csv');
  assert.equal(data.count, 141);
  assert.equal(data.plugins.length, 141);
  assert.ok(data.plugins.every((p) => p.stars > 500));
  assert.deepEqual(data.plugins.map((p) => p.rank), Array.from({ length: 141 }, (_, i) => i + 1));
  assert.equal(data.plugins.at(-1).stars, 502);
  const excluded = records.filter((r) => Number(r['GitHub Stars']) <= 500);
  assert.equal(excluded.length, 359);
  const ids = new Set(data.plugins.map((p) => p.id));
  assert.ok(excluded.every((r) => !ids.has(r['条目ID'])));
});

test('feature and description both come verbatim from 简介; 收录日期 is not included', async () => {
  const records = csvToRecords(await readFile(csvPath, 'utf8'));
  const byId = new Map(records.map((r) => [r['条目ID'], r]));
  const data = buildCurated(records, 'x');
  for (const p of data.plugins) {
    const src = byId.get(p.id);
    assert.equal(p.feature, src['简介']);
    assert.equal(p.description, src['简介']);
    assert.equal(p.category, src['市场分类']);
    assert.equal(p.name, src['插件']);
    assert.equal('收录日期' in p, false);
    assert.equal('addedAt' in p, false);
  }
  assert.equal(new Set(data.plugins.map((p) => p.category)).size, 21);
});

test('install commands cover every curated plugin and prefer npm, then release, then GitHub', async () => {
  const curated = JSON.parse(await readFile(join(root, 'src/data/curated.json'), 'utf8'));
  const installs = JSON.parse(await readFile(join(root, 'src/data/install-commands.json'), 'utf8'));
  assert.deepEqual(Object.keys(installs.commands).sort(), curated.plugins.map((p) => p.id).sort());
  for (const info of Object.values(installs.commands)) {
    assert.ok(info.installCommands.length >= 1);
    assert.ok(info.installCommands.every((c) => c.startsWith('dsh plugin --profile web add ')));
    assert.ok(info.installCommands.includes(info.githubCommand));
    const specCmd = info.installCommands.find((c) => c.includes(info.installSpec));
    assert.ok(specCmd, 'installSpec comes from a recorded command');
    assert.ok(['npm', 'release', 'github'].includes(info.installSource));
    if (info.installSource === 'github') assert.ok(info.installSpec.startsWith('github:'));
  }
  assert.equal(installs.commands['tt-a1i/archify--integrations-deepseek-harness'].installSpec, '@tt-a1i/archify-dsh');
  assert.equal(installs.commands['tw93/Mole--plugins-mole'].githubCommand, 'dsh plugin --profile web add github:tw93/Mole#path:/plugins/mole');
});

test('curated data records the update time from the CSV file time', async () => {
  const curated = JSON.parse(await readFile(join(root, 'src/data/curated.json'), 'utf8'));
  assert.equal(curated.updatedAt, '2026-12-14 10:19');
});

test('bundled src/data/curated.json matches the CSV', async () => {
  const records = csvToRecords(await readFile(csvPath, 'utf8'));
  const expected = serialize(buildCurated(records, 'docs/dsh-star-top500-2026-12-14.csv'));
  const actual = await readFile(join(root, 'src/data/curated.json'), 'utf8');
  assert.equal(actual, expected);
});

test('purpose catalog covers all curated entries and rejects invalid mappings', async () => {
  const records = csvToRecords(await readFile(csvPath, 'utf8'));
  const catalog = JSON.parse(await readFile(join(root, 'src/data/purposes.json'), 'utf8'));
  const data = buildCurated(records, 'x', catalog);
  const declared = new Set(data.purposes.map((purpose) => purpose.id));
  assert.equal(data.plugins.length, 141);
  assert.deepEqual(new Set(data.plugins.flatMap((plugin) => plugin.purposes)), declared);
  assert.ok(data.plugins.every((plugin) => plugin.purposes.length && new Set(plugin.purposes).size === plugin.purposes.length));
  const id = data.plugins[0].id;
  for (const invalid of [undefined, [], ['unknown-purpose'], ['writing-knowledge', 'writing-knowledge']]) {
    const byPlugin = { ...catalog.byPlugin, [id]: invalid };
    assert.throws(() => buildCurated(records, 'x', { ...catalog, byPlugin }), /Missing, unknown or duplicate purpose tags/);
  }
  assert.throws(() => buildCurated(records, 'x', { ...catalog, byPlugin: { ...catalog.byPlugin, 'not-curated': ['writing-knowledge'] } }), /unknown curated plugin/);
  assert.throws(() => buildCurated(records, 'x', { ...catalog, purposes: [...catalog.purposes, catalog.purposes[0]] }), /duplicate purpose/);
});
