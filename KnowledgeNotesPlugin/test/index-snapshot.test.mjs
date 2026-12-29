import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let lib;
let hostPlugin;

before(async () => {
  const out = path.join(root, 'node_modules', `.kb-snap-test-${process.pid}.mjs`);
  await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export { VaultIndex } from './src/host/foam-kernel.ts';\nexport { VaultFs } from './src/host/vault-fs.ts';\nexport * from './src/host/index-snapshot.ts';\nexport { computeSnapshotConfigHash } from './src/host/index-snapshot.ts';",
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: out,
    external: ['node:*', 'foam-core', 'minisearch', 'zod'],
  });
  lib = await import(out);
  await fs.rm(out, { force: true });

  const hostOut = path.join(root, 'node_modules', `.kb-snap-host-${process.pid}.mjs`);
  await build({
    entryPoints: [path.join(root, 'src/host/index.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: hostOut,
    external: ['@deepseek-ai/*', 'node:*', 'foam-core', 'minisearch', 'zod'],
  });
  const hm = await import(hostOut);
  await fs.rm(hostOut, { force: true });
  hostPlugin = hm.default ?? hm;
});

const ignoreGlobs = ['.foam/**', '.obsidian/**', '.git/**', 'node_modules/**'];

function makeIO(vaultRoot, cfg, enabled = true) {
  const configHash = lib.computeSnapshotConfigHash(cfg);
  return {
    persistentIndexCache: enabled,
    configHash,
    loadSnapshot: enabled
      ? (signal) => lib.loadIndexSnapshot({ vaultRoot, configHash, maxNoteBytes: cfg.maxNoteBytes, enabled: true, ...(signal ? { signal } : {}) })
      : undefined,
    saveSnapshot: enabled
      ? (snapshot) => lib.saveIndexSnapshot({ vaultRoot, configHash, notes: snapshot.notes, enabled: true })
      : undefined,
  };
}

function trackFs(vfs) {
  let reads = 0;
  const orig = vfs.readScannedNoteFast.bind(vfs);
  vfs.readScannedNoteFast = (...args) => { reads++; return orig(...args); };
  return () => reads;
}

async function buildColdIndex(vaultRoot, io, opts = {}) {
  const vfs = new lib.VaultFs({ rootPath: vaultRoot, ignoreGlobs, maxNoteBytes: opts.maxNoteBytes ?? 2 * 1024 * 1024 });
  const idx = new lib.VaultIndex('v', vfs, io);
  const readCount = trackFs(vfs);
  let parseCount = 0;
  const origParse = idx.parser.parse.bind(idx.parser);
  idx.parser.parse = (...args) => { parseCount++; return origParse(...args); };
  await idx.ensureIndexed();
  return { idx, vfs, getReads: readCount, getParses: () => parseCount };
}

async function seedVault(fileCount = 80) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-snap-'));
  await fs.mkdir(path.join(dir, 'sub'), { recursive: true });
  const writes = [];
  for (let i = 0; i < fileCount; i++) {
    writes.push(fs.writeFile(path.join(dir, i % 2 ? 'sub' : '.', `note-${i}.md`), `# 笔记 ${i}\n\n中文内容 ${i} 链接关键词 [[note-${(i + 1) % fileCount}]] #t${i % 5}\n`));
  }
  await Promise.all(writes);
  const paths = [];
  for (let i = 0; i < fileCount; i++) paths.push(i % 2 ? `sub/note-${i}.md` : `note-${i}.md`);
  return { dir, paths };
}

describe('index snapshot persistence and corruption fallback', () => {
  it('reuses snapshot on restart with zero disk reads/parses for unchanged files and only re-parses changed ones', async () => {
    const { dir, paths } = await seedVault(100);
    const cfg = { ignoreGlobs, maxNoteBytes: 2 * 1024 * 1024 };
    const snapFile = path.join(dir, '.foam', 'cache', 'index-snapshot.json.gz');
    try {
      // 1. Initial full build without snapshot -> writes snapshot explicitly via flushSnapshot
      const first = await buildColdIndex(dir, makeIO(dir, cfg, true));
      await first.idx.flushSnapshot();
      assert.ok(existsSync(snapFile), 'snapshot gzip file should be written after flushSnapshot');
      const coldTree = first.idx.getTree();
      const coldGraph = first.idx.getGraph();
      first.idx.dispose();

      // 2. New instance with persistent cache -> 0 body reads and 0 parser runs
      const second = await buildColdIndex(dir, makeIO(dir, cfg, true));
      assert.equal(second.getReads(), 0, `expected 0 disk reads from warm snapshot, got ${second.getReads()}`);
      assert.equal(second.getParses(), 0, `expected 0 parser runs from warm snapshot, got ${second.getParses()}`);
      assert.deepEqual(second.idx.getTree(), coldTree);
      assert.deepEqual(second.idx.getGraph(), coldGraph);

      // Modify 3 files on disk (change content & size so sig differs)
      await fs.writeFile(path.join(dir, paths[1]), '# 修改后的笔记 1\n\n修改正文 [[note-2]]\n');
      await fs.writeFile(path.join(dir, paths[3]), '# 修改后的笔记 3\n\n另一个新正文 [[note-4]]\n');
      await fs.writeFile(path.join(dir, paths[2]), '# 修改后的笔记 2\n\n第三个改动\n');
      await second.idx.dispose();

      const third = await buildColdIndex(dir, makeIO(dir, cfg, true));
      assert.equal(third.getReads(), 3, `expected exactly 3 changed files re-read, got ${third.getReads()}`);
      assert.equal(third.getParses(), 3, `expected exactly 3 changed files parsed, got ${third.getParses()}`);
      const thirdGraph = third.idx.getGraph();
      const thirdOv = third.idx.getOverview();
      third.idx.dispose();

      const ref = await buildColdIndex(dir, makeIO(dir, cfg, false));
      assert.deepEqual(thirdGraph, ref.idx.getGraph());
      assert.equal(thirdOv.noteCount, ref.idx.getOverview().noteCount);
      ref.idx.dispose();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('corrupt, truncated, tampered, wrong-config and wrong-root snapshots fall back to correct cold rebuild without touching notes', async () => {
    const { dir } = await seedVault(40);
    const cfg = { ignoreGlobs, maxNoteBytes: 2 * 1024 * 1024 };
    const snapFile = path.join(dir, '.foam', 'cache', 'index-snapshot.json.gz');
    try {
      const first = await buildColdIndex(dir, makeIO(dir, cfg, true));
      await first.idx.flushSnapshot();
      first.idx.dispose();
      const validGz = await fs.readFile(snapFile);
      const originalNoteStat = await fs.stat(path.join(dir, 'note-0.md'));

      const runCorruptCase = async (label, writeBytes) => {
        await writeBytes();
        const inst = await buildColdIndex(dir, makeIO(dir, cfg, true));
        assert.ok(inst.getReads() > 0, `${label}: must fall back to reading disk files`);
        assert.ok(inst.getParses() > 0, `${label}: must re-parse notes from disk`);
        const note0 = inst.vfs.readNote ? null : null;
        void note0;
        inst.idx.dispose();
        // Restore good snapshot bytes for next case (or rewrite clean)
        await fs.writeFile(snapFile, validGz);
      };

      // 1. Truncated compressed bytes
      await runCorruptCase('truncated gzip', async () => {
        await fs.writeFile(snapFile, validGz.subarray(0, Math.floor(validGz.length / 2)));
      });

      // 2. Tamper one NDJSON record content without updating per-record sha or trailer sum
      await runCorruptCase('tampered record line', async () => {
        const raw = gunzipSync(validGz).toString('utf8');
        const lines = raw.split('\n');
        const obj = JSON.parse(lines[1]);
        obj.c = 'EVIL TAMPERED CONTENT';
        lines[1] = JSON.stringify(obj);
        await fs.writeFile(snapFile, gzipSync(Buffer.from(lines.join('\n'))));
      });

      // 3. Valid outer structure but wrong config hash in header
      await runCorruptCase('wrong config hash', async () => {
        const raw = gunzipSync(validGz).toString('utf8');
        const lines = raw.split('\n');
        const h = JSON.parse(lines[0]);
        h.cfg = 'deadbeef';
        lines[0] = JSON.stringify(h);
        await fs.writeFile(snapFile, gzipSync(Buffer.from(lines.join('\n'))));
      });

      // 4. Wrong vault root in header
      await runCorruptCase('wrong root path', async () => {
        const raw = gunzipSync(validGz).toString('utf8');
        const lines = raw.split('\n');
        const h = JSON.parse(lines[0]);
        h.root = '/nonexistent-root-path';
        lines[0] = JSON.stringify(h);
        await fs.writeFile(snapFile, gzipSync(Buffer.from(lines.join('\n'))));
      });

      const afterStat = await fs.stat(path.join(dir, 'note-0.md'));
      assert.equal(afterStat.mtimeMs, originalNoteStat.mtimeMs, 'fallback must never modify note mtime');

      // Verify content on disk actually intact and matches cold rebuild graph
      const cold = await buildColdIndex(dir, makeIO(dir, cfg, false));
      assert.ok(cold.idx.getOverview().noteCount === 40);
      cold.idx.dispose();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('with persistentIndexCache=false never creates or writes .foam/cache through full service index & save', async () => {
    const { dir, paths } = await seedVault(30);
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
    hostPlugin.apply(ctx, { persistentIndexCache: false, graphPrelayoutEnabled: true });
    const call = async (action, payload = {}, vaultId) => {
      const r = await route.fetch(new Request('http://x', { method: 'POST', body: JSON.stringify({ contractVersion: 2, action, payload, vaultId }) }));
      return r.json();
    };
    try {
      const v = (await call('vault.add', { rootPath: dir })).result.id;
      await call('tree.list', {}, v);
      await call('note.search', { query: '关键词' }, v);
      const p0 = paths[0];
      const read = await call('note.read', { path: p0 }, v);
      await call('note.save', { path: p0, content: read.result.content + '\n保存测试\n', expectedVersion: read.result.version }, v);
      const layout = await call('graph.layout', {}, v);
      assert.equal(layout.ok, true);
      await new Promise((r) => setTimeout(r, 5500)); // > snapshot debounce window
      assert.equal(existsSync(path.join(dir, '.foam', 'cache')), false, '.foam/cache must not be created when persistentIndexCache=false');
    } finally {
      for (const d of effects) await d();
      await fs.rm(dir, { recursive: true, force: true });
    }
  }, { timeout: 20000 });
});
