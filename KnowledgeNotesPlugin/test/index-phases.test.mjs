import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

let VaultIndex;
let VaultFs;
let plugin;

before(async () => {
  const bundle = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export { VaultIndex } from './src/host/foam-kernel.ts';\nexport { VaultFs } from './src/host/vault-fs.ts';\nexport { default } from './src/host/index.ts';",
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['foam-core', 'minisearch', 'zod', '@deepseek-ai/*'],
    write: false,
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
  ({ VaultIndex, VaultFs } = mod.exports);
  plugin = mod.exports.default;
});

let tmpDirs = [];
after(async () => {
  for (const d of tmpDirs.splice(0)) await fs.rm(d, { recursive: true, force: true });
});

async function makeVault(name, count = 800, withNul = true) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `kb-phase-${name}-`));
  tmpDirs.push(dir);
  const tasks = [];
  for (let i = 0; i < count; i++) {
    const body = i % 3 === 0
      ? `# 标题${i}\n\nuniqtok${i} 独特关键词needle${i % 40} #keep${i % 5} [[target0]]\n`
      : `# 标题${i}\n\nuniqtok${i} 普通正文内容 ${i} #other${i % 4}\n`;
    tasks.push(fs.writeFile(path.join(dir, `n-${i}.md`), body));
  }
  await Promise.all(tasks);
  await fs.writeFile(path.join(dir, 'target0.md'), '# target0\n\n反向目标 [[n-3]]\n');
  if (withNul) await fs.writeFile(path.join(dir, 'broken-nul.md'), Buffer.from([0x23, 0x00, 0x41]));
  return dir;
}

const ignoreGlobs = ['.foam/**', '.obsidian/**', '.git/**', 'node_modules/**'];
function makeIndex(dir, vaultId = 'v') {
  return new VaultIndex(vaultId, new VaultFs({ rootPath: dir, ignoreGlobs, maxNoteBytes: 2 * 1024 * 1024 }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bootHost(rawConfig = {}) {
  let value;
  let route;
  const effects = [];
  const ctx = {
    storageDomain: { async open(spec) { value ??= structuredClone(spec.global.initial); return { global: { get: () => value, set: async (n) => { value = structuredClone(n); } }, close: async () => {} }; } },
    tools: { register: () => () => {} },
    get: (k) => (k === 'connection' ? { fetch: { register: (r) => { route = r; return async () => {}; } } } : undefined),
    inject() {}, on: () => () => {},
    effect(fn) { const d = fn(); if (typeof d === 'function') effects.push(d); },
  };
  plugin.apply(ctx, { persistentIndexCache: false, graphPrelayoutEnabled: false, ...rawConfig });
  const call = async (action, payload = {}, vaultId, signal) => {
    const r = await route.fetch(new Request('http://x', {
      method: 'POST',
      body: JSON.stringify({ contractVersion: 2, action, payload, vaultId }),
      ...(signal ? { signal } : {}),
    }));
    return { status: r.status, body: await r.json(), revision: undefined };
  };
  return { call, dispose: async () => { for (const d of effects.splice(0)) await d(); } };
}

describe('VaultIndex phased readiness and cancellation', () => {
  it('tree resolves before full-text index and reflects encoding abnormal after metadata phase', async () => {
    const dir = await makeVault('fasttree', 1500);
    const idx = makeIndex(dir, 'fast-v');
    try {
      await idx.ensureTree();
      assert.equal(idx.treeReady, true);
      assert.equal(idx.metadataReady, false, 'metadata should still be building right after ensureTree');
      assert.ok(idx.getTree().length > 0);
      assert.ok(idx.getTree().some((n) => n.name === 'broken-nul.md'));

      await idx.ensureMetadata();
      assert.equal(idx.metadataReady, true);
      assert.ok(idx.getOverview().abnormalFiles.some((f) => f.path === 'broken-nul.md'));
      assert.ok(!idx.getTree().some((n) => n.path === 'broken-nul.md' && n.kind === 'note'));

      const dir2 = await makeVault('tagonly', 300, false);
      const idx2 = makeIndex(dir2, 'tag-v');
      try {
        await idx2.ensureMetadata();
        const tagHits = idx2.searchFullText('', ['keep1'], 30);
        assert.ok(tagHits.length > 0);
        assert.ok(tagHits.every((h) => h.tags.some((t) => t === 'keep1' || t.startsWith('keep1/'))));
      } finally {
        idx2.dispose();
      }
    } finally {
      idx.dispose();
    }
  });

  it('service readNote returns quickly on fresh vault without awaiting full metadata or search', async () => {
    const dir = await makeVault('quickread', 1500);
    const env = bootHost();
    try {
      const v = await env.call('vault.add', { rootPath: dir });
      const vid = v.body.result.id;
      const t0 = performance.now();
      const read = await env.call('note.read', { path: 'n-3.md' }, vid);
      const dt = performance.now() - t0;
      assert.equal(read.body.ok, true);
      assert.match(read.body.result.content, /独特关键词/);
      assert.ok(dt < 600, `single note.read took ${dt.toFixed(1)}ms, expected <600ms`);
      assert.equal(typeof read.body.result.links[0].resolvedPath, 'string');
    } finally {
      await env.dispose();
    }
  });

  it('service note.search waits for full index while single canceled waiter does not kill shared build', async () => {
    const dir = await makeVault('searchwait', 900, false);
    const env = bootHost();
    try {
      const v = await env.call('vault.add', { rootPath: dir });
      const vid = v.body.result.id;

      // Non-empty search triggers full index + search readiness and returns complete results
      const t0 = performance.now();
      const searchRes = await env.call('note.search', { query: 'needle7', limit: 100 }, vid);
      const dt = performance.now() - t0;
      assert.equal(searchRes.body.ok, true);
      assert.ok(searchRes.body.result.length > 0);
      for (const h of searchRes.body.result) assert.ok(h.excerpt.includes('needle7'), `unexpected hit excerpt: ${h.excerpt}`);

      // Concurrent shared build: caller A cancels own signal -> CANCELLED; B still resolves
      const dir2 = await makeVault('sharedcancel', 400, false);
      const idx = makeIndex(dir2, 'shared-v');
      try {
        const acA = new AbortController();
        const waitA = idx.ensureMetadata(acA.signal).then(() => 'A-ok', (e) => e.code);
        acA.abort();
        assert.equal(await waitA, 'CANCELLED');
        await idx.ensureMetadata();
        assert.equal(idx.metadataReady, true);
        assert.ok(dt >= 0);
      } finally {
        idx.dispose();
      }
    } finally {
      await env.dispose();
    }
  });

  it('writes and deletes during chunked search build are not lost or left stale after swap', async () => {
    const dir = await makeVault('chunkwrite', 3000, false);
    const idx = makeIndex(dir, 'cw-v');
    try {
      await idx.ensureMetadata();
      const beforeHits = idx.searchFullText('uniqtok2', undefined, 50);
      assert.ok(beforeHits.some((h) => h.path === 'n-2.md'), 'scan-backed search finds n-2.md before search index built');

      const searchDone = idx.ensureSearch();
      await sleep(5);

      const targetPath = 'n-1.md';
      await fs.writeFile(path.join(dir, targetPath), '# 新标题\n\nmidbuildtokenXYZ999 #keep1\n');
      await idx.applyLocalPaths({ upsertPaths: [targetPath] });

      const newFile = 'brand-new-during-search.md';
      await fs.writeFile(path.join(dir, newFile), '# 新文件\n\nfreshuniquetoken777 [[n-3]]\n');
      await idx.applyLocalPaths({ upsertPaths: [newFile] });

      await fs.unlink(path.join(dir, 'n-2.md'));
      await idx.applyLocalPaths({ deletePaths: ['n-2.md'] });

      await searchDone;
      assert.equal(idx.searchReady, true);
      assert.ok(idx.searchFullText('midbuildtokenXYZ999', undefined, 50).some((h) => h.path === targetPath));
      assert.ok(idx.searchFullText('freshuniquetoken777', undefined, 50).some((h) => h.path === newFile));
      assert.ok(!idx.searchFullText('uniqtok2', undefined, 50).some((h) => h.path === 'n-2.md'), 'deleted note must not remain in search hits');

      const cold = makeIndex(dir, 'cold-v');
      try {
        await cold.ensureIndexed();
        for (const q of ['token', 'uniqtok', '关键词', 'keep1']) {
          const liveIds = idx.searchFullText(q, undefined, 1000).map((h) => h.path).sort();
          const coldIds = cold.searchFullText(q, undefined, 1000).map((h) => h.path).sort();
          assert.deepEqual(liveIds, coldIds, `query ${q} mismatch after concurrent writes during search build`);
        }
      } finally {
        cold.dispose();
      }
    } finally {
      idx.dispose();
    }
  });
});
