import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

let hostPlugin;
let clientModel;

before(async () => {
  const hostOut = path.join(root, 'node_modules', `.kb-rpc-host-${process.pid}.mjs`);
  await build({
    entryPoints: [path.join(root, 'src/host/index.ts')],
    bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: hostOut,
    external: ['@deepseek-ai/*', 'node:*', 'foam-core', 'minisearch', 'zod'],
  });
  const hm = await import(hostOut);
  await fs.rm(hostOut, { force: true });
  hostPlugin = hm.default ?? hm;

  const b = await build({
    entryPoints: [path.join(root, 'src/client/model.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false,
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', b.outputFiles[0].text)(require, mod, mod.exports);
  clientModel = mod.exports;
});

function makeEnv(configOverrides = {}) {
  let route;
  let value;
  const effects = [];
  const tools = new Map();
  const listeners = new Map();
  const ctx = {
    storageDomain: { async open(spec) { value ??= structuredClone(spec.global.initial); return { global: { get: () => value, set: async (n) => { value = structuredClone(n); } }, close: async () => {} }; } },
    tools: { register(t) { tools.set(t.name, t); return () => tools.delete(t.name); } },
    get: (k) => (k === 'connection' ? { fetch: { register: (r) => { route = r; return async () => {}; } } } : undefined),
    inject(deps, fn) { if (deps.includes('connection')) fn(ctx); },
    on(ev, cb) { const arr = listeners.get(ev) ?? []; arr.push(cb); listeners.set(ev, arr); return () => listeners.set(ev, (listeners.get(ev) ?? []).filter((x) => x !== cb)); },
    effect(fn) { const d = fn(); if (typeof d === 'function') effects.push(d); },
  };
  hostPlugin.apply(ctx, { persistentIndexCache: false, graphPrelayoutEnabled: true, ...configOverrides });
  const call = async (action, payload = {}, vaultId, signal, contractVersion = 2) => {
    const r = await route.fetch(new Request('http://x/api/knowledge-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion, action, payload, ...(vaultId ? { vaultId } : {}) }),
      ...(signal ? { signal } : {}),
    }));
    const text = await r.text();
    const body = JSON.parse(text);
    return { status: r.status, body, ok: body.ok, result: body.result, revision: body.revision, bytes: Buffer.byteLength(text), text };
  };
  return { call, dispose: async () => { for (const d of effects.splice(0)) await d(); }, tools, listeners };
}

async function seedRichVault() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-rpc-'));
  for (let d = 0; d < 10; d++) await fs.mkdir(path.join(dir, `dir${d}`), { recursive: true });
  const writes = [];
  for (let i = 0; i < 500; i++) {
    const tags = i % 2 ? `x/y tag${i % 5} a/b/c` : `x tag${i % 3} 中文标签/子`;
    const links = `[[node${i % 50}]] [[ghost-missing]] ${i % 7 === 0 ? '[[node1]]' : ''}`;
    const body = `# 笔记标题${i}\n\n季度目标 内容关键词${i % 11} ${links} #${tags.split(' ').join(' #')}\n`;
    writes.push(fs.writeFile(path.join(dir, `dir${i % 10}`, `node${i}.md`), body));
  }
  await Promise.all(writes);
  await fs.writeFile(path.join(dir, 'node1.md'), '# 根节点\n\n#x #a/b\n');
  return dir;
}

describe('RPC lightweight status, tags, resolveLink and quickOpen (5.1)', () => {
  it('index.status is pure memory O(1), tiny response and tree.list only waits for scan', async () => {
    const env = makeEnv();
    const dir = await seedRichVault();
    const fsPromisesCjs = require('node:fs/promises');
    try {
      const vid = (await env.call('vault.add', { rootPath: dir })).result.id;
      const t0 = performance.now();
      const t = await env.call('tree.list', {}, vid);
      const treeMs = performance.now() - t0;
      assert.equal(t.ok, true);
      assert.ok(t.result.tree.length > 0);

      // Ensure metadata + search fully settled first
      await env.call('index.refresh', {}, vid);
      await env.call('note.search', { query: '季度目标' }, vid);

      const origReaddir = fsPromisesCjs.readdir;
      let readdirCalls = 0;
      fsPromisesCjs.readdir = function (...args) { readdirCalls++; return origReaddir.apply(this, args); };
      try {
        for (let i = 0; i < 20; i++) {
          const st = await env.call('index.status', {}, vid);
          assert.equal(st.ok, true);
          assert.equal(st.result.metadataReady, true);
          assert.equal(st.result.searchReady, true);
          assert.equal(typeof st.result.tagCount, 'number');
          assert.ok(st.bytes < t.bytes * 0.01, `status bytes ${st.bytes} should be <1% of tree ${t.bytes}`);
        }
      } finally {
        fsPromisesCjs.readdir = origReaddir;
      }
      assert.equal(readdirCalls, 0, 'index.status must not trigger readdir filesystem scans');
      assert.ok(treeMs >= 0);
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('tags.list equals client buildTagTree; note.resolveLink caps at 200 and excludes placeholders', async () => {
    const env = makeEnv();
    const dir = await seedRichVault();
    try {
      const vid = (await env.call('vault.add', { rootPath: dir })).result.id;
      const tags = await env.call('tags.list', {}, vid);
      assert.equal(tags.ok, true);

      const g = await env.call('graph.get', {}, vid);
      const expectedTags = clientModel.buildTagTree(g.result.nodes.filter((n) => !n.missing));
      assert.deepEqual(tags.result, expectedTags, 'tags.list must equal buildTagTree on same notes');

      // 205 distinct targets -> only first 200 keys returned
      const targets = ['ghost-missing', 'node2', 'node1'];
      for (let i = 0; i < 205; i++) targets.push(`node${i % 200}`);
      const uniqueTargets = [...new Set(targets)];
      const rr = await env.call('note.resolveLink', { targets: uniqueTargets }, vid);
      assert.equal(rr.ok, true);
      assert.ok(Object.keys(rr.result).length <= 200, `resolveLink processed ${Object.keys(rr.result).length} targets, expected <=200`);
      assert.equal(rr.result['ghost-missing'].resolvedPath, undefined);
      assert.ok(rr.result['node2'].resolvedPath, 'node2 is unique and should resolve');
      assert.ok(Array.isArray(rr.result['node1'].ambiguousCandidates) && rr.result['node1'].ambiguousCandidates.length === 2, 'node1 has 2 candidates and must stay ambiguous');
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('note.quickOpen returns only real notes and forCompletion insertText; contractVersion 1 still rejected on new actions', async () => {
    const env = makeEnv({ pollIntervalMs: 4321 });
    const dir = await seedRichVault();
    try {
      const vl = await env.call('vault.list');
      assert.equal(vl.result.pollIntervalMs, 4321);
      const vid = (await env.call('vault.add', { rootPath: dir })).result.id;
      const q = await env.call('note.quickOpen', { query: '', limit: 20 }, vid);
      assert.equal(q.ok, true);
      assert.ok(q.result.every((h) => !h.path.startsWith('missing:') && !('insertText' in h)));

      const q2 = await env.call('note.quickOpen', { query: '标题', forCompletion: true, limit: 10 }, vid);
      assert.equal(q2.ok, true);
      assert.ok(q2.result.every((h) => typeof h.insertText === 'string' && h.insertText.length > 0));

      for (const action of ['index.status', 'tags.list', 'graph.local', 'graph.layout', 'note.stat']) {
        const r = await env.call(action, { path: 'node1.md' }, vid, undefined, 1);
        assert.equal(r.ok, false);
        assert.equal(r.body.error.code, 'INVALID_INPUT');
        assert.equal(r.body.result, undefined);
      }
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('RPC graph.local and graph.layout (5.2)', () => {
  it('graph.local returns canonical bounded neighborhood matching BFS on full graph and validates paths', async () => {
    const env = makeEnv();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-lrpc-'));
    try {
      await fs.writeFile(path.join(dir, 'c.md'), '# C\n\n[[n1]] [[n2]] [[ghost]] [[dup]] [self](./c.md)\n');
      await fs.writeFile(path.join(dir, 'n1.md'), '# N1\n\n[[n3]] [[n4]]\n');
      await fs.writeFile(path.join(dir, 'n2.md'), '# N2\n\n[[n4]]\n');
      await fs.writeFile(path.join(dir, 'n3.md'), '# N3\n');
      await fs.writeFile(path.join(dir, 'n4.md'), '# N4\n');
      await fs.mkdir(path.join(dir, 'x'), { recursive: true });
      await fs.mkdir(path.join(dir, 'y'), { recursive: true });
      await fs.writeFile(path.join(dir, 'x/dup.md'), '# X dup\n');
      await fs.writeFile(path.join(dir, 'y/dup.md'), '# Y dup\n');

      const vid = (await env.call('vault.add', { rootPath: dir })).result.id;
      const full = (await env.call('graph.get', {}, vid)).result;

      for (const depth of [1, 2]) {
        const loc = await env.call('graph.local', { path: 'c.md', depth }, vid);
        assert.equal(loc.ok, true);
        // Build undirected BFS from canonical full graph edges
        const adj = new Map();
        for (const e of full.edges) {
          (adj.get(e.source) ?? adj.set(e.source, []).get(e.source)).push(e.target);
          (adj.get(e.target) ?? adj.set(e.target, []).get(e.target)).push(e.source);
        }
        const seen = new Set(['c.md']);
        let frontier = ['c.md'];
        for (let l = 0; l < depth; l++) {
          const next = [];
          for (const id of frontier) for (const nb of adj.get(id) ?? []) if (!seen.has(nb)) { seen.add(nb); next.push(nb); }
          frontier = next;
        }
        const expectedNodes = full.nodes.filter((n) => seen.has(n.id));
        const expectedEdges = full.edges.filter((e) => seen.has(e.source) && seen.has(e.target));
        assert.deepEqual(loc.result.nodes, expectedNodes);
        assert.deepEqual(loc.result.edges, expectedEdges);
        assert.ok(loc.result.nodes.every((n) => !n.id.startsWith('tag:') && !('title' in n) && !('folder' in n)));
      }

      const d1 = await env.call('graph.local', { path: 'c.md', depth: 1 }, vid);
      assert.ok(d1.result.nodes.every((n) => ['c.md', 'n1.md', 'n2.md', 'missing:ghost.md'].includes(n.id)), `unexpected nodes in 1-hop: ${d1.result.nodes.map((n) => n.id)}`);

      const bad1 = await env.call('graph.local', { path: '../outside.md', depth: 1 }, vid);
      assert.equal(bad1.ok, false);
      assert.equal(bad1.status, 403);
      const bad2 = await env.call('graph.local', { path: '/abs.md', depth: 1 }, vid);
      assert.equal(bad2.ok, false);
      const emptyCenter = await env.call('graph.local', { path: 'not-exist.md', depth: 1 }, vid);
      assert.equal(emptyCenter.ok, true);
      assert.deepEqual(emptyCenter.result, { nodes: [], edges: [] });
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('graph.layout returns finite positions for all nodes, reuses cache, supports force and disabled config, survives one waiter abort', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-glayout-'));
    try {
      for (let i = 0; i < 80; i++) await fs.writeFile(path.join(dir, `n${i}.md`), `# N${i}\n\n[[n${(i + 1) % 80}]] [[n${(i + 5) % 80}]]\n`);
      const env = makeEnv({ graphPrelayoutEnabled: true });
      try {
        const vid = (await env.call('vault.add', { rootPath: dir })).result.id;
        const g = (await env.call('graph.get', {}, vid)).result;
        const ids = g.nodes.map((n) => n.id);

        const t0 = performance.now();
        const l1 = await env.call('graph.layout', {}, vid);
        const ms1 = performance.now() - t0;
        assert.equal(l1.ok, true);
        assert.equal(l1.result.state, 'ready');
        assert.equal(typeof l1.result.layoutKey, 'string');
        for (const id of ids) assert.ok(Number.isFinite(l1.result.positions[id]?.[0]) && Number.isFinite(l1.result.positions[id]?.[1]));

        const t1 = performance.now();
        const l2 = await env.call('graph.layout', {}, vid);
        const ms2 = performance.now() - t1;
        assert.deepEqual(l2.result.positions, l1.result.positions, 'memory cache hit must return same positions');
        assert.ok(ms2 < ms1, `cached layout (${ms2.toFixed(1)}ms) should be faster than first layout (${ms1.toFixed(1)}ms)`);

        const lf = await env.call('graph.layout', { force: true }, vid);
        assert.equal(lf.ok, true);
        assert.equal(lf.result.layoutKey, l1.result.layoutKey);

        // Two concurrent graph.layout callers with force on fresh topology: A aborts signal, B resolves
        const a = new AbortController();
        const pA = env.call('graph.layout', { force: true }, vid, a.signal).then((r) => r.body?.error?.code ?? 'NO_ERROR', (e) => e.name);
        a.abort();
        const pB = env.call('graph.layout', {}, vid);
        const [ra, rb] = await Promise.all([pA, pB]);
        assert.ok(ra === 'CANCELLED' || ra === 'AbortError' || ra === 'NO_ERROR' || ra === 'INTERNAL_ERROR', `unexpected A outcome: ${ra}`);
        assert.equal(rb.ok, true, 'B layout must succeed despite A abort');
      } finally {
        await env.dispose();
      }

      // Disabled prelayout config
      const envOff = makeEnv({ graphPrelayoutEnabled: false });
      try {
        const vidOff = (await envOff.call('vault.add', { rootPath: dir })).result.id;
        const ld = await envOff.call('graph.layout', {}, vidOff);
        assert.equal(ld.ok, true);
        assert.equal(ld.result.state, 'disabled');
        assert.deepEqual(ld.result.positions, {});
      } finally {
        await envOff.dispose();
      }
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
