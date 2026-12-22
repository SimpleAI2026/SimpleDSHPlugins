import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { categoryCounts, filterPlugins, formatStars, isSafeHttpUrl } from '../src/client/filter.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const data = JSON.parse(await readFile(join(root, 'src/data/curated.json'), 'utf8'));
const plugins = data.plugins;

test('category counts cover all curated plugins and sort by count desc', () => {
  const counts = categoryCounts(plugins);
  assert.equal(counts.length, 22);
  assert.equal(counts.reduce((s, c) => s + c.count, 0), plugins.length);
  for (let i = 1; i < counts.length; i += 1) assert.ok(counts[i - 1].count >= counts[i].count);
  assert.equal(counts[0].category, '工具与能力');
  assert.equal(counts[0].count, 32);
});

test('category filter keeps only that category in rank order', () => {
  const out = filterPlugins(plugins, { category: '记忆' });
  assert.equal(out.length, 19);
  assert.ok(out.every((p) => p.category === '记忆'));
  assert.ok(out.every((p, i) => i === 0 || out[i - 1].rank < p.rank));
});

test('search matches name or description, case-insensitive, and combines with category', () => {
  const all = filterPlugins(plugins, {});
  assert.equal(all.length, 204);
  const byName = filterPlugins(plugins, { query: 'ARCHIFY' });
  assert.ok(byName.some((p) => p.id === 'tt-a1i/archify--integrations-deepseek-harness'));
  const byDesc = filterPlugins(plugins, { query: '架构图' });
  assert.ok(byDesc.some((p) => p.description.includes('架构图')));
  const combined = filterPlugins(plugins, { category: '记忆', query: '架构图' });
  assert.ok(combined.every((p) => p.category === '记忆'));
  assert.equal(filterPlugins(plugins, { query: 'zzz-no-such-plugin-zzz' }).length, 0);
});

test('star formatting and url safety', () => {
  assert.equal(formatStars(502), '502');
  assert.equal(formatStars(5500), '5.5k');
  assert.equal(formatStars(109084), '109.1k');
  assert.equal(isSafeHttpUrl('https://github.com/x'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
});

test('one plugin can match several purposes independently of category and query', () => {
  const witness = plugins.find((p) => p.id === 'yikart/AiToEarn--skills-dsh-plugin-aitoearn');
  const conditions = { category: witness.category, query: witness.name };
  for (const purpose of ['writing-knowledge', 'automation-integration']) {
    assert.ok(filterPlugins(plugins, { ...conditions, purpose }).includes(witness));
  }
  assert.equal(filterPlugins(plugins, { ...conditions, purpose: 'safety-audit' }).length, 0);
  assert.ok(filterPlugins(plugins, { ...conditions, purpose: '' }).includes(witness));
});
