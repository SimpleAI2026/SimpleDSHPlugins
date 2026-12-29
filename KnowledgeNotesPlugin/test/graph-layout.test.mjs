import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let core;
let LayoutManager;

before(async () => {
  const out = path.join(root, 'node_modules', `.kb-layout-test-${process.pid}.mjs`);
  await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export * as core from './src/host/graph-layout-core.ts';\nexport { LayoutManager, computeGraphLayoutKey } from './src/host/layout-manager.ts';",
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: out,
    external: ['node:*'],
  });
  const m = await import(out);
  await fs.rm(out, { force: true });
  core = m.core;
  LayoutManager = m.LayoutManager;
});

function makeGraph(n, edgesPerNode = 4, offsets = [1, 2, 17, 101]) {
  const nodes = [];
  for (let i = 0; i < n; i++) {
    nodes.push({ id: `note-${String(i).padStart(5, '0')}.md`, label: `Note ${i}`, group: `g${i % 20}`, tags: [], missing: false });
  }
  const edges = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < Math.min(edgesPerNode, offsets.length); k++) {
      const j = (i + offsets[k]) % n;
      if (i !== j) edges.push({ source: nodes[i].id, target: nodes[j].id });
    }
  }
  return { nodes, edges };
}

function makeInputFromGraph(g) {
  const idx = new Map(g.nodes.map((n, i) => [n.id, i]));
  const edges = [];
  for (const e of g.edges) {
    const s = idx.get(e.source), t = idx.get(e.target);
    if (s !== undefined && t !== undefined) edges.push(s, t);
  }
  return { count: g.nodes.length, edges, groups: g.nodes.map((n) => n.group) };
}

function allFinite(record, ids) {
  for (const id of ids) {
    const p = record[id];
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return false;
  }
  return true;
}

describe('graph-layout-core and worker bundle', () => {
  it('produces deterministic, finite layout and chunked stepper matches sync result', () => {
    const g = makeGraph(1200, 4);
    const input = makeInputFromGraph(g);
    const r1 = core.computeForceLayout(input);
    const r2 = core.computeForceLayout(input);
    assert.deepEqual(Array.from(r1.positions), Array.from(r2.positions), 'layout must be deterministic bit-for-bit');
    for (const v of r1.positions) assert.ok(Number.isFinite(v));

    const stepper = core.createChunkedLayout(input);
    let done = false;
    let maxSlice = 0;
    while (!done) {
      const s = stepper.step(12);
      done = s.done;
      maxSlice = Math.max(maxSlice, s.sliceMs);
      assert.ok(s.sliceMs < 150, `single slice took too long: ${s.sliceMs.toFixed(1)}ms`);
    }
    assert.deepEqual(Array.from(stepper.result()), Array.from(r1.positions), 'chunked stepper must equal sync positions');
  });

  it('tuned 10k/40k layout is substantially faster than default d3 params with reasonable spread', () => {
    const g = makeGraph(10000, 4);
    const input = makeInputFromGraph(g);
    const tDef0 = performance.now();
    core.computeForceLayout({ ...input, params: { theta: 0.9, distanceMax: Infinity, alphaDecay: 0.0228, maxTicks: 230, alphaMin: 0.005 } });
    const defMs = performance.now() - tDef0;

    const tTuned0 = performance.now();
    const tuned = core.computeForceLayout(input);
    const tunedMs = performance.now() - tTuned0;
    for (const v of tuned.positions) assert.ok(Number.isFinite(v));

    // Spread sanity: bounding box area per node reasonable (not collapsed into point)
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < tuned.positions.length; i += 2) {
      minX = Math.min(minX, tuned.positions[i]); maxX = Math.max(maxX, tuned.positions[i]);
      minY = Math.min(minY, tuned.positions[i + 1]); maxY = Math.max(maxY, tuned.positions[i + 1]);
    }
    const areaPerNode = ((maxX - minX) * (maxY - minY)) / 10000;
    const ratio = defMs / tunedMs;
    console.log(`10k/40k physics: default=${defMs.toFixed(0)}ms tuned=${tunedMs.toFixed(0)}ms speedup=${ratio.toFixed(2)}x areaPerNode=${areaPerNode.toFixed(0)}px²`);
    assert.ok(ratio > 1.8, `expected >1.8x faster physics, got ${ratio.toFixed(2)}x`);
    assert.ok(areaPerNode > 500, 'layout must not collapse to overlapping point');
  });

  it('built lib/graph-layout-worker.js runs in a real worker thread and returns transferable positions', async () => {
    const workerPath = path.join(root, 'lib', 'graph-layout-worker.js');
    const st = await fs.stat(workerPath);
    assert.ok(st.size > 1000, 'worker bundle should be non-trivial and exist');
    const positions = await new Promise((resolve, reject) => {
      const w = new Worker(workerPath);
      const timer = setTimeout(() => { w.terminate(); reject(new Error('worker timeout')); }, 15000);
      w.on('message', (msg) => {
        clearTimeout(timer);
        w.terminate();
        if (msg.type === 'done') resolve(msg.positions);
        else reject(new Error(msg.message || 'worker error'));
      });
      w.on('error', (err) => { clearTimeout(timer); reject(err); });
      w.postMessage({ type: 'run', jobId: 't1', layoutKey: 'lk1', input: { count: 50, edges: [0, 1, 1, 2, 2, 3], groups: ['a', 'a', 'b', 'b'] } });
    });
    assert.equal(positions.length, 100);
    for (const v of positions) assert.ok(Number.isFinite(v));
  });
});

describe('LayoutManager caching, cancellation, timeout and fallback', () => {
  it('shares Worker job, caches in memory and disk, and force recomputes', async () => {
    const vaultRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-lm-cache-'));
    try {
      let workerCount = 0;
      let posted = 0;
      const lm = new LayoutManager({
        prelayoutEnabled: true,
        persistentIndexCache: true,
        timeoutMs: 20000,
        workerPath: path.join(root, 'lib', 'graph-layout-worker.js'),
        workerFactory: (p) => {
          workerCount++;
          const w = new Worker(p);
          const orig = w.postMessage.bind(w);
          w.postMessage = (...args) => { posted++; return orig(...args); };
          return w;
        },
      });
      const g = makeGraph(300, 4);
      const ids = g.nodes.map((n) => n.id);

      const r1 = await lm.getLayout({ graph: g, vaultRoot });
      assert.equal(r1.state, 'ready');
      assert.ok(allFinite(r1.positions, ids));
      const workersAfterFirst = workerCount;
      assert.equal(workersAfterFirst, 1);

      const r2 = await lm.getLayout({ graph: g, vaultRoot });
      assert.deepEqual(r2.positions, r1.positions);
      assert.equal(workerCount, 1, 'second same-topology call must hit memory cache without new Worker');

      // Force recompute posts new job to existing worker
      const postedBefore = posted;
      const r3 = await lm.getLayout({ graph: g, vaultRoot, force: true });
      assert.ok(posted > postedBefore, 'force must submit a new worker job');
      assert.ok(allFinite(r3.positions, ids));

      // New LayoutManager instance (cold memory) hits persisted disk layout without creating any Worker
      await new Promise((r) => setTimeout(r, 100)); // let best-effort disk write finish
      let newWorkerCalls = 0;
      const lm2 = new LayoutManager({
        prelayoutEnabled: true,
        persistentIndexCache: true,
        workerPath: path.join(root, 'lib', 'graph-layout-worker.js'),
        workerFactory: () => { newWorkerCalls++; throw new Error('must not spawn worker on disk cache hit'); },
      });
      const rDisk = await lm2.getLayout({ graph: g, vaultRoot });
      assert.equal(newWorkerCalls, 0, 'disk cache hit should avoid spawning worker');
      assert.deepEqual(rDisk.positions, r1.positions);

      await lm.dispose();
      await lm2.dispose();
      assert.equal(lm.activeWorkerCount(), 0);
    } finally {
      await fs.rm(vaultRoot, { recursive: true, force: true });
    }
  });

  it('falls back to chunked layout when Worker constructor throws, times out, or errors', async () => {
    const vaultRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-lm-fallback-'));
    const g = makeGraph(120, 4);
    const ids = g.nodes.map((n) => n.id);
    try {
      // 1. Constructor throws
      const lm1 = new LayoutManager({
        prelayoutEnabled: true, persistentIndexCache: false,
        workerFactory: () => { throw new Error('simulated constructor failure'); },
      });
      const r1 = await lm1.getLayout({ graph: g, vaultRoot });
      assert.equal(r1.state, 'ready');
      assert.ok(allFinite(r1.positions, ids));
      await lm1.dispose();

      // 2. Worker hangs -> timeout -> terminate -> fallback
      let terminated = 0;
      const lm2 = new LayoutManager({
        prelayoutEnabled: true, persistentIndexCache: false, timeoutMs: 80,
        workerFactory: () => ({
          postMessage() {}, on() {}, terminate() { terminated++; return Promise.resolve(0); },
        }),
      });
      const r2 = await lm2.getLayout({ graph: g, vaultRoot, timeoutMs: 80 });
      assert.ok(allFinite(r2.positions, ids), 'timeout fallback must return finite positions');
      assert.ok(terminated >= 1, 'timed-out worker must be terminated');
      await lm2.dispose();

      // 3. Worker emits error message -> fallback
      const lm3 = new LayoutManager({
        prelayoutEnabled: true, persistentIndexCache: false, timeoutMs: 2000,
        workerFactory: () => ({
          handlers: {},
          postMessage() { queueMicrotask(() => { this.handlers.message?.({ type: 'error', jobId: Object.keys(this.pending || {}).length ? '' : this.lastJobId, message: 'boom' }); }); },
          on(ev, cb) { this.handlers[ev] = cb; },
          terminate() { return Promise.resolve(0); },
        }),
      });
      // Simpler fake error worker using real jobId captured in postMessage
      const lm3b = new LayoutManager({
        prelayoutEnabled: true, persistentIndexCache: false, timeoutMs: 2000,
        workerFactory: () => {
          const handlers = {};
          return {
            postMessage(msg) { queueMicrotask(() => handlers.message?.({ type: 'error', jobId: msg.jobId, message: 'boom' })); },
            on(ev, cb) { handlers[ev] = cb; },
            terminate() { return Promise.resolve(0); },
          };
        },
      });
      const r3 = await lm3b.getLayout({ graph: g, vaultRoot });
      assert.ok(allFinite(r3.positions, ids), 'error-message fallback must return finite positions');
      void lm3;
      await lm3.dispose();
      await lm3b.dispose();
    } finally {
      await fs.rm(vaultRoot, { recursive: true, force: true });
    }
  });

  it('single canceled waiter does not cancel shared layout for other waiter, and dispose cleans Worker', async () => {
    const vaultRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-lm-cancel-'));
    try {
      const lm = new LayoutManager({
        prelayoutEnabled: true, persistentIndexCache: false, timeoutMs: 20000,
        workerPath: path.join(root, 'lib', 'graph-layout-worker.js'),
      });
      const g = makeGraph(2000, 4);
      const acA = new AbortController();
      const pA = lm.getLayout({ graph: g, vaultRoot, signal: acA.signal }).then(() => 'A-ok', (e) => e.code);
      acA.abort();
      assert.equal(await pA, 'CANCELLED');
      const rb = await lm.getLayout({ graph: g, vaultRoot });
      assert.ok(allFinite(rb.positions, g.nodes.map((n) => n.id)));

      const pLong = lm.getLayout({ graph: makeGraph(3000, 4), vaultRoot, force: true }).then(() => 'done', (e) => e.code);
      await lm.dispose();
      const outcome = await pLong;
      assert.ok(outcome === 'CANCELLED' || outcome === 'done');
      assert.equal(lm.activeWorkerCount(), 0);
    } finally {
      await fs.rm(vaultRoot, { recursive: true, force: true });
    }
  });
});
