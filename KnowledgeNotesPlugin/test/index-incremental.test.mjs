import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

let hostPlugin;
let outFile;
let kernelMod;

before(async () => {
  outFile = path.join(root, 'node_modules', `.kb-test-host-${process.pid}.mjs`);
  await build({
    entryPoints: [path.join(root, 'src/host/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: outFile,
    external: ['@deepseek-ai/*', 'node:*', 'foam-core', 'minisearch', 'zod'],
  });
  const mod = await import(outFile);
  await fs.rm(outFile, { force: true });
  hostPlugin = mod.default ?? mod;

  // Also load VaultIndex/VaultFs classes for fast per-step independent cold rebuild
  const kOut = path.join(root, 'node_modules', `.kb-test-kernel-${process.pid}.mjs`);
  await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export { VaultIndex } from './src/host/foam-kernel.ts'; export { VaultFs } from './src/host/vault-fs.ts';",
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: kOut,
    external: ['node:*', 'foam-core', 'minisearch', 'zod'],
  });
  const km = await import(kOut);
  await fs.rm(kOut, { force: true });
  kernelMod = km;
});

function createMockEnv() {
  let route;
  const effects = [];
  let value;
  const ctx = {
    storageDomain: {
      async open(spec) {
        value ??= structuredClone(spec.global.initial);
        return { global: { get: () => value, set: async (n) => { value = structuredClone(n); } }, close: async () => {} };
      },
    },
    tools: { register: () => () => {} },
    get: (k) => (k === 'connection' ? { fetch: { register: (r) => { route = r; return async () => {}; } } } : undefined),
    inject() {}, on: () => () => {},
    effect(fn) { const d = fn(); if (typeof d === 'function') effects.push(d); },
  };
  hostPlugin.apply(ctx, { persistentIndexCache: false, graphPrelayoutEnabled: false });
  const call = async (action, payload = {}, vaultId, signal) => {
    const r = await route.fetch(new Request('http://x', {
      method: 'POST',
      body: JSON.stringify({ contractVersion: 2, action, payload, vaultId }),
      ...(signal ? { signal } : {}),
    }));
    const body = await r.json();
    return { status: r.status, ok: body.ok, result: body.result, revision: body.revision, error: body.error, rawText: JSON.stringify(body) };
  };
  const dispose = async () => { for (const d of effects.splice(0)) await d(); };
  return { call, dispose };
}

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeOverview(o) {
  const { revision, vaultId, ...rest } = o;
  void revision;
  void vaultId;
  return rest;
}

async function snapshotQueries(call, vaultId) {
  const tree = (await call('tree.list', {}, vaultId)).result.tree;
  const graph = (await call('graph.get', {}, vaultId)).result;
  const overview = normalizeOverview((await call('overview.get', {}, vaultId)).result);
  const tagTree = (await call('tags.list', {}, vaultId)).result;
  const sampleTargets = ['a.md', 'dup.md', 'a/dup.md', 'b/dup.md', 'Foo.md', 'foo.md', 'target/dup.md'];
  const backlinks = {};
  for (const t of sampleTargets) backlinks[t] = (await call('note.backlinks', { path: t }, vaultId)).result;
  const searches = {};
  for (const q of ['季度目标', '链接关键词', 'alpha', '学习']) {
    const r = await call('note.search', { query: q, limit: 1000 }, vaultId);
    const hits = (r.result ?? []).map((h) => ({ path: h.path, line: h.line, excerpt: h.excerpt, matchedInTitle: h.matchedInTitle }));
    hits.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    searches[q] = hits;
  }
  const localA = (await call('graph.local', { path: 'a.md', depth: 2 }, vaultId)).result;
  return { tree, graph, overview, tagTree, backlinks, searches, localA };
}

async function coldIndexSnapshot(dir, sampleTargets = ['a.md', 'dup.md', 'a/dup.md', 'b/dup.md', 'Foo.md', 'foo.md', 'target/dup.md']) {
  const idx = new kernelMod.VaultIndex('cold-check', new kernelMod.VaultFs({
    rootPath: dir,
    ignoreGlobs: ['.foam/**', '.obsidian/**', '.git/**', 'node_modules/**'],
    maxNoteBytes: 2 * 1024 * 1024,
  }));
  try {
    await idx.ensureIndexed();
    const ov = { ...idx.getOverview() };
    delete ov.revision;
    delete ov.vaultId;
    const backlinks = {};
    for (const t of sampleTargets) backlinks[t] = idx.getBacklinks(t);
    const searches = {};
    for (const q of ['季度目标', '链接关键词', 'alpha', '学习']) {
      const hits = idx.searchFullText(q, undefined, 1000).map((h) => ({ path: h.path, line: h.line, excerpt: h.excerpt, matchedInTitle: h.matchedInTitle }));
      hits.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
      searches[q] = hits;
    }
    return JSON.parse(JSON.stringify({ tree: idx.getTree(), graph: idx.getGraph(), overview: ov, tagTree: idx.getTagTree(), backlinks, searches, localA: idx.getLocalGraph('a.md', 2) }));
  } finally {
    idx.dispose();
  }
}

describe('incremental index differential equivalence with cold rebuild', () => {
  it('matches fresh cold rebuild after >=200 mixed operations across multiple seeds', async () => {
    for (const seed of [11, 42, 2026]) {
      const rand = mulberry32(seed);
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), `kb-diff-${seed}-`));
      const live = createMockEnv();
      const cold = createMockEnv();
      try {
        const writeDisk = async (rel, content) => {
          const full = path.join(dir, rel);
          await fs.mkdir(path.dirname(full), { recursive: true });
          await fs.writeFile(full, content);
        };
        await writeDisk('a.md', '# A\n\n季度目标 [[dup]] [rel](b/dup.md) #x/y\n');
        await writeDisk('b/dup.md', '# Dup B\n\nalpha [[a]]\n');
        await writeDisk('a/dup.md', '# Dup A\n\nbeta\n');
        await writeDisk('Foo.md', '# Foo upper\n');
        await writeDisk('foo.md', '# Foo lower\n');
        await writeDisk('src1.md', '# S1\n\n[[dup]] [[a]] [m](a.md) #x\n');
        await writeDisk('src2.md', '# S2\n\n[[dup]] [m](a/dup.md) 季度目标\n');

        const liveVid = (await live.call('vault.add', { rootPath: dir })).result.id;
        await live.call('index.refresh', {}, liveVid);
        await live.call('note.search', { query: 'alpha' }, liveVid);

        const pathsPool = ['a.md', 'b/dup.md', 'a/dup.md', 'Foo.md', 'foo.md', 'src1.md', 'src2.md'];
        let generated = 0;
        const trashIds = [];

        for (let step = 0; step < 200; step++) {
          const op = Math.floor(rand() * 9);
          const target = pathsPool[Math.floor(rand() * pathsPool.length)];
          const bodyVariants = [
            '# T\n\n季度目标 [[dup]] [[a]] #x/y\n',
            '# T2\n\n链接关键词 alpha [[missing-x]] [rel](./a.md) #x\n',
            `# T${step}\n\n普通文本 ${step} [[dup]] #z${step % 4}\n`,
          ];
          const body = bodyVariants[Math.floor(rand() * bodyVariants.length)];

          if (op === 0 || op === 1) {
            const extPath = op === 0 ? target : `ext/auto-${generated++ % 25}.md`;
            await writeDisk(extPath, body);
            if (!pathsPool.includes(extPath)) pathsPool.push(extPath);
            const r = await live.call('index.refresh', {}, liveVid);
            assert.equal(r.ok, true, `step ${step} external index.refresh failed: ${r.rawText}`);
          } else if (op === 2) {
            const read = await live.call('note.read', { path: target }, liveVid);
            if (read.ok) {
              const r = await live.call('note.save', { path: target, content: body, expectedVersion: read.result.version }, liveVid);
              assert.equal(r.ok, true, `step ${step} save failed: ${r.rawText}`);
            }
          } else if (op === 3) {
            const newRel = `renamed/m${step % 15}.md`;
            const r = await live.call('note.rename', { oldPath: target, newPath: newRel, updateLinks: true }, liveVid);
            if (r.ok && !pathsPool.includes(newRel)) pathsPool.push(newRel);
          } else if (op === 4) {
            const r = await live.call('note.delete', { path: target }, liveVid);
            if (r.ok) trashIds.push(r.result.id);
          } else if (op === 5 && trashIds.length) {
            const tid = trashIds.shift();
            const newName = `restored/r-${step % 20}.md`;
            const r = await live.call('trash.restore', { trashId: tid, targetPath: newName }, liveVid);
            if (r.ok && !pathsPool.includes(newName)) pathsPool.push(newName);
          } else if (op === 6) {
            const createRel = `created/c-${generated++}.md`;
            const r = await live.call('note.create', { path: createRel, content: body }, liveVid);
            if (r.ok && !pathsPool.includes(createRel)) pathsPool.push(createRel);
          } else if (op === 7) {
            const dRel = 'c/dup.md';
            if (rand() < 0.5) await writeDisk(dRel, '# Dup C\n');
            else await fs.rm(path.join(dir, dRel), { force: true });
            const r = await live.call('index.refresh', {}, liveVid);
            assert.equal(r.ok, true);
          } else {
            await live.call('note.search', { query: '', tags: ['x'] }, liveVid);
            await live.call('note.quickOpen', { query: 'dup' }, liveVid);
          }

          // Per-step differential check against an independent cold rebuild from disk
          const stepLive = await snapshotQueries(live.call, liveVid);
          const stepCold = await coldIndexSnapshot(dir);
          assert.deepEqual(stepLive.tree, stepCold.tree, `seed ${seed} step ${step} tree mismatch`);
          assert.deepEqual(stepLive.graph, stepCold.graph, `seed ${seed} step ${step} graph mismatch`);
          assert.deepEqual(stepLive.overview, stepCold.overview, `seed ${seed} step ${step} overview mismatch`);
          assert.deepEqual(stepLive.tagTree, stepCold.tagTree, `seed ${seed} step ${step} tagTree mismatch`);
          assert.deepEqual(stepLive.backlinks, stepCold.backlinks, `seed ${seed} step ${step} backlinks mismatch`);
          assert.deepEqual(stepLive.searches, stepCold.searches, `seed ${seed} step ${step} searches mismatch`);
        }

        await live.call('index.refresh', {}, liveVid);
        await live.call('note.search', { query: '季度目标' }, liveVid);

        const coldVid = (await cold.call('vault.add', { rootPath: dir })).result.id;
        await cold.call('index.refresh', {}, coldVid);
        await cold.call('note.search', { query: '季度目标' }, coldVid);

        const liveSnap = await snapshotQueries(live.call, liveVid);
        const coldSnap = await snapshotQueries(cold.call, coldVid);
        assert.deepEqual(liveSnap.tree, coldSnap.tree, `seed ${seed} tree mismatch`);
        assert.deepEqual(liveSnap.graph, coldSnap.graph, `seed ${seed} graph mismatch`);
        assert.deepEqual(liveSnap.overview, coldSnap.overview, `seed ${seed} overview mismatch`);
        assert.deepEqual(liveSnap.tagTree, coldSnap.tagTree, `seed ${seed} tagTree mismatch`);
        assert.deepEqual(liveSnap.backlinks, coldSnap.backlinks, `seed ${seed} backlinks mismatch`);
        assert.deepEqual(liveSnap.searches, coldSnap.searches, `seed ${seed} searches mismatch`);
        assert.deepEqual(liveSnap.localA, coldSnap.localA, `seed ${seed} localGraph mismatch`);
      } finally {
        await live.dispose();
        await cold.dispose();
        await fs.rm(dir, { recursive: true, force: true });
      }
    }
  }, { timeout: 240000 });
});

describe('rename formats, save meta, quickOpen and zero-read reconciliation', () => {
  it('renames alias, heading, embed and duplicate links on one line and handles conflict stem path prefix', async () => {
    const env = createMockEnv();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-renfmt-'));
    try {
      await fs.mkdir(path.join(dir, 'other'), { recursive: true });
      await fs.writeFile(path.join(dir, 'old.md'), '# Old\n');
      await fs.writeFile(path.join(dir, 'src.md'), [
        '文本 ![[old]] 与 [[old#标题|我的别名]] 和 [[old|别名二]] [[old]] [[old]]',
        '[链接](old.md#节) [链接2](old.md) [链接](old.md)',
        '[[old]] [[old]]',
      ].join('\n'));

      // Rename old.md -> new/old.md (stem old stays unique)
      const v = (await env.call('vault.add', { rootPath: dir })).result.id;
      const r = await env.call('note.rename', { oldPath: 'old.md', newPath: 'new/renamed.md', updateLinks: true }, v);
      assert.equal(r.ok, true, r.rawText);
      const content = await fs.readFile(path.join(dir, 'src.md'), 'utf8');
      assert.match(content, /\[\[renamed#标题\|我的别名\]\]/);
      assert.match(content, /\[\[renamed\|别名二\]\]/);
      assert.match(content, /!\[\[renamed\]\]/);
      // Two identical markdown links on same line both replaced
      const line2 = content.split('\n')[1];
      assert.equal((line2.match(/\[链接\]\(\.\/new\/renamed\.md/g) || []).length, 2, `both links on line replaced: ${line2}`);

      // Conflict stem test: rename unique `sub/x.md` to `target/dup.md` where `other/dup.md` exists
      await fs.mkdir(path.join(dir, 'sub'), { recursive: true });
      await fs.writeFile(path.join(dir, 'sub/x.md'), '# X\n');
      await fs.writeFile(path.join(dir, 'other/dup.md'), '# Existing dup\n');
      await fs.writeFile(path.join(dir, 'linker.md'), '链接到 [[x]] 和 [[x|别名X]]\n');
      await env.call('index.refresh', {}, v);
      const r2 = await env.call('note.rename', { oldPath: 'sub/x.md', newPath: 'target/dup.md', updateLinks: true }, v);
      assert.equal(r2.ok, true, r2.rawText);
      const linkerContent = await fs.readFile(path.join(dir, 'linker.md'), 'utf8');
      assert.match(linkerContent, /\[\[target\/dup\]\]/);
      assert.match(linkerContent, /\[\[target\/dup\|别名X\]\]/);
      assert.ok(r2.result.skippedAmbiguous >= 0);
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('returns consistent meta on note.save and exact quickOpen forCompletion insertText', async () => {
    const env = createMockEnv();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-metactest-'));
    try {
      await fs.mkdir(path.join(dir, 'a'), { recursive: true });
      await fs.mkdir(path.join(dir, 'b'), { recursive: true });
      await fs.writeFile(path.join(dir, 'a/dup.md'), '# Dup A\n');
      await fs.writeFile(path.join(dir, 'b/dup.md'), '# Dup B\n');
      await fs.writeFile(path.join(dir, 'unique.md'), '# 唯一笔记\n\n正文 [[dup]]\n');
      await fs.writeFile(path.join(dir, 'linker.md'), '# L\n\n[[ghost]]\n');

      const v = (await env.call('vault.add', { rootPath: dir })).result.id;
      const read1 = await env.call('note.read', { path: 'unique.md' }, v);
      const saved = await env.call('note.save', { path: 'unique.md', content: read1.result.content + '\n新加 [[新目标]]\n', expectedVersion: read1.result.version }, v);
      assert.equal(saved.ok, true);
      const read2 = await env.call('note.read', { path: 'unique.md' }, v);
      for (const key of ['title', 'tags', 'headings', 'links']) {
        assert.deepEqual(saved.result.meta[key], read2.result[key], `meta.${key} must match note.read.${key}`);
      }

      const comp = await env.call('note.quickOpen', { query: 'dup', forCompletion: true, limit: 10 }, v);
      assert.equal(comp.ok, true);
      const inserts = comp.result.map((h) => h.insertText).sort();
      assert.deepEqual(inserts, ['a/dup', 'b/dup']);
      const defQ = await env.call('note.quickOpen', { query: 'dup', limit: 10 }, v);
      assert.ok(defQ.result.every((h) => !('insertText' in h)));
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('zero-change index.refresh reads zero file bodies, keeps revision, and detects content recheck via watch dirty', async () => {
    const env = createMockEnv();
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-noread-'));
    try {
      for (let d = 0; d < 40; d++) await fs.mkdir(path.join(dir, `folder-${String(d).padStart(3, '0')}`), { recursive: true });
      const writes = [];
      for (let i = 0; i < 1000; i++) writes.push(fs.writeFile(path.join(dir, `folder-${String(i % 40).padStart(3, '0')}`, `note-item-${i}.md`), `# F${i}\n内容 ${i}\n`));
      await Promise.all(writes);
      const v = (await env.call('vault.add', { rootPath: dir })).result.id;
      await env.call('index.refresh', {}, v);
      await env.call('note.search', { query: '内容' }, v);

      const { createRequire } = await import('node:module');
      const cjsRequire = createRequire(import.meta.url);
      const fsPromisesCjs = cjsRequire('node:fs/promises');
      const dummyFh = await fsPromisesCjs.open(path.join(dir, 'folder-000', 'note-item-0.md'));
      const proto = Object.getPrototypeOf(dummyFh);
      await dummyFh.close();
      const origFhRead = proto.readFile;
      const origFsRead = fsPromisesCjs.readFile;
      let contentReads = 0;
      proto.readFile = function (...args) { contentReads++; return origFhRead.apply(this, args); };
      fsPromisesCjs.readFile = function (...args) { contentReads++; return origFsRead.apply(this, args); };
      let revA, revB;
      try {
        revA = (await env.call('index.refresh', {}, v)).revision;
        revB = (await env.call('index.refresh', {}, v)).revision;
      } finally {
        proto.readFile = origFhRead;
        fsPromisesCjs.readFile = origFsRead;
      }
      assert.equal(contentReads, 0, `expected 0 file body reads on unchanged refresh, got ${contentReads}`);
      assert.equal(revA, revB);

      // Same-size same-mtime external edit -> detect via watch dirty hint (allow FSEvents delivery)
      const target = path.join(dir, 'folder-005', 'note-item-5.md');
      const stBefore = await fs.stat(target);
      const rawOrig = await fs.readFile(target, 'utf8');
      const replacement = rawOrig.replace('内容 5', '内容 6');
      assert.equal(Buffer.byteLength(replacement), Buffer.byteLength(rawOrig));
      await fs.writeFile(target, replacement);
      await fs.utimes(target, stBefore.atime, stBefore.mtime);

      // Give fs.watch callback time to enqueue path into watchDirtyPaths (debounce 250ms)
      await new Promise((r) => setTimeout(r, 600));
      await env.call('index.refresh', {}, v);
      const readBack = await env.call('note.read', { path: 'folder-005/note-item-5.md' }, v);
      assert.match(readBack.result.content, /内容 6/);

      const stBytes = await env.call('tree.list', {}, v);
      const stStatus = await env.call('index.status', {}, v);
      assert.ok(stStatus.ok && typeof stStatus.result.noteCount === 'number');
      assert.ok(stStatus.rawText.length < stBytes.rawText.length * 0.01, `status bytes ${stStatus.rawText.length} should be <1% of tree ${stBytes.rawText.length}`);
    } finally {
      await env.dispose();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
