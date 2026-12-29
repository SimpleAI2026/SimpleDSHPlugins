#!/usr/bin/env node
// 开发用性能基准脚本（不随包发布）：对比基线与优化后 Host bundle 在固定种子数据集上的目录、保存与对账耗时。
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DEFAULT_IGNORE_GLOBS = ['.foam/**', '.obsidian/**', '.git/**', 'node_modules/**'];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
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

function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
}

const CJK_WORDS = [
  '知识管理', '深度学习', '架构设计', '会议记录', '读书笔记', '项目规划', '系统演进', '性能优化',
  '分布式', '缓存策略', '索引结构', '数据一致性', '工程实践', '用户反馈', '产品迭代', '设计原则',
];
const EN_WORDS = [
  'architecture', 'knowledge', 'indexing', 'performance', 'consistent', 'distributed', 'latency',
  'throughput', 'observability', 'metadata', 'pipeline', 'concurrency', 'benchmark', 'storage', 'query',
];

function makeBody(rand, linkPool, linksPerNote, withLinks) {
  const parts = [];
  for (let p = 0; p < 7; p++) {
    const sentence = [];
    for (let w = 0; w < 14; w++) {
      sentence.push(rand() < 0.55 ? CJK_WORDS[Math.floor(rand() * CJK_WORDS.length)] : EN_WORDS[Math.floor(rand() * EN_WORDS.length)]);
    }
    parts.push(sentence.join(' '));
  }
  parts.push(`标签 #topic${Math.floor(rand() * 30)} #领域/子类${Math.floor(rand() * 8)}`);
  if (withLinks && linkPool.length) {
    const links = [];
    for (let k = 0; k < linksPerNote; k++) {
      links.push(`[[${linkPool[Math.floor(rand() * linkPool.length)]}]]`);
    }
    parts.push(links.join(' '));
  }
  return `# 标题\n\n${parts.join('\n\n')}\n`;
}

async function writeFilesInBatches(tasks, concurrency = 200) {
  let cursor = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      await fs.mkdir(path.dirname(task.file), { recursive: true });
      await fs.writeFile(task.file, task.content);
    }
  });
  await Promise.all(workers);
}

async function ensureFixtures(baseDir) {
  await fs.mkdir(baseDir, { recursive: true });
  const manifestPath = path.join(baseDir, '.kb-bench-manifest.json');
  const marker = { fixtureVersion: 2, seed: 42, dir20k: 20000, link5k: 5000 };
  if (existsSync(manifestPath)) {
    try {
      const existing = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
      if (existing.fixtureVersion === marker.fixtureVersion && existsSync(path.join(baseDir, 'dir20k', 'bench-edit-target.md'))) {
        return {
          dir20k: path.join(baseDir, 'dir20k'),
          link5k: path.join(baseDir, 'link5k'),
        };
      }
    } catch {
      // regenerate
    }
  }

  const dir20k = path.join(baseDir, 'dir20k');
  const link5k = path.join(baseDir, 'link5k');
  await fs.rm(dir20k, { recursive: true, force: true });
  await fs.rm(link5k, { recursive: true, force: true });

  const rand = mulberry32(42);
  const tasks20k = [];
  for (let d = 0; d < 100; d++) {
    const sub = path.join(dir20k, `folder-${String(d).padStart(3, '0')}`);
    for (let i = 0; i < (d === 99 ? 199 : 200); i++) {
      const content = makeBody(rand, [], 0, false);
      tasks20k.push({
        file: path.join(sub, `note-${String(d).padStart(3, '0')}-${String(i).padStart(3, '0')}.md`),
        content,
      });
      if (i % 25 === 0) {
        tasks20k.push({ file: path.join(sub, `asset-${i}.png`), content: 'fake-png-bytes' });
      }
    }
  }
  tasks20k.push({ file: path.join(dir20k, 'bench-edit-target.md'), content: `# 编辑目标\n\n原始内容。\n` });
  tasks20k.push({ file: path.join(dir20k, '.git', 'ignored.md'), content: '# ignored\n' });
  tasks20k.push({ file: path.join(dir20k, '.obsidian', 'config-note.md'), content: '# obsidian\n' });
  await writeFilesInBatches(tasks20k);
  const mdFilesInDir20k = tasks20k.filter((t) => t.file.endsWith('.md') && !t.file.includes('/.git/') && !t.file.includes('/.obsidian/')).length;
  if (mdFilesInDir20k !== 20000 || !existsSync(path.join(dir20k, 'bench-edit-target.md'))) {
    throw new Error(`Fixture generation invariant failed: md=${mdFilesInDir20k}`);
  }

  const stems5k = [];
  const tasks5k = [];
  for (let i = 0; i < 5000; i++) stems5k.push(`n${i}`);
  // Add duplicate basenames and broken targets to exercise disambiguation
  const extraNames = Array.from({ length: 120 }, (_, i) => `dup-${i % 30}`).concat(['missing-a', 'missing-b']);
  const pool = [...stems5k, ...extraNames];
  const rand5k = mulberry32(4200);
  for (let d = 0; d < 20; d++) {
    const sub = path.join(link5k, `dir-${String(d).padStart(2, '0')}`);
    for (let j = 0; j < 250; j++) {
      const i = d * 250 + j;
      const content = makeBody(rand5k, pool, 15, true).replace('# 标题', `# Note ${i}`);
      tasks5k.push({ file: path.join(sub, `n${i}.md`), content });
    }
  }
  await writeFilesInBatches(tasks5k);

  await fs.writeFile(manifestPath, JSON.stringify(marker, null, 2));
  return { dir20k, link5k };
}

function createMockContext(mod, rawConfig) {
  const routes = new Map();
  const tools = new Map();
  const effects = [];
  const listeners = new Map();
  const domains = new Map();
  const ctx = {
    storageDomain: {
      async open(spec) {
        let value = structuredClone(spec.global.initial);
        const domain = {
          global: {
            get: () => value,
            set: async (next) => { value = structuredClone(next); },
          },
          close: async () => {},
        };
        domains.set(spec.name, domain);
        return domain;
      },
    },
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
    get(key) {
      if (key === 'connection') {
        return {
          fetch: {
            register(route) {
              routes.set(route.path, route);
              return async () => { routes.delete(route.path); };
            },
          },
        };
      }
      return undefined;
    },
    inject(deps, fn) {
      if (deps.includes('connection')) fn(ctx);
    },
    on(event, listener) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      return () => listeners.set(event, (listeners.get(event) ?? []).filter((x) => x !== listener));
    },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === 'function') effects.push(dispose);
    },
    async disposeAll() {
      for (const dispose of effects.splice(0)) {
        try { await dispose(); } catch {}
      }
      tools.clear();
      routes.clear();
      listeners.clear();
    },
    toolsByName: tools,
    routesByPath: routes,
  };
  const applyFn = mod.apply ?? mod.default?.apply;
  applyFn(ctx, rawConfig);
  const route = routes.get('/api/knowledge-notes');
  if (!route) throw new Error('Knowledge notes route not registered');
  return { ctx, route, tools };
}

async function apiCall(route, action, payload = {}, vaultId, signal) {
  const body = JSON.stringify({ contractVersion: 2, action, vaultId, payload });
  const res = await route.fetch(new Request('http://127.0.0.1/api/knowledge-notes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    ...(signal ? { signal } : {}),
  }));
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
  return { status: res.status, ok: parsed.ok, body: parsed, text, bytes: Buffer.byteLength(text) };
}

async function closeInstance(inst) {
  await inst.ctx.disposeAll();
  await new Promise((r) => setTimeout(r, 25));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function measureColdTreeAndMetadata(mod, vaultPath, runs, hasIndexStatus, configOverride) {
  const treeTimes = [];
  const metadataTimes = [];
  for (let i = 0; i < runs; i++) {
    const inst = createMockContext(mod, configOverride);
    try {
      const added = await apiCall(inst.route, 'vault.add', { rootPath: vaultPath, name: 'bench' });
      if (!added.ok) throw new Error(`vault.add failed: ${added.text}`);
      const vid = added.body.result.id;
      await sleep(30);
      const t0 = performance.now();
      const treeRes = await apiCall(inst.route, 'tree.list', {}, vid);
      const treeMs = performance.now() - t0;
      if (!treeRes.ok) throw new Error(`tree.list failed: ${treeRes.text}`);
      if (!hasIndexStatus) {
        treeTimes.push(treeMs);
        metadataTimes.push(treeMs);
      } else {
        treeTimes.push(treeMs);
        let metaMs = treeMs;
        for (let guard = 0; guard < 2000; guard++) {
          const st = await apiCall(inst.route, 'index.status', {}, vid);
          if (st.ok && st.body.result?.metadataReady) {
            metaMs = performance.now() - t0;
            break;
          }
          await sleep(10);
        }
        metadataTimes.push(metaMs);
      }
    } finally {
      await closeInstance(inst);
    }
  }
  return {
    treeP50Ms: median(treeTimes),
    treeSamplesMs: treeTimes.map((n) => Number(n.toFixed(1))),
    metadataReadyP50Ms: median(metadataTimes),
    metadataSamplesMs: metadataTimes.map((n) => Number(n.toFixed(1))),
  };
}

async function measureSaveAndRefresh(mod, vaultPath, saveRuns, refreshRuns) {
  // Warm instance with fully indexed content (baseline ensures full index on first call; optimized await search too via first non-empty search)
  const inst = createMockContext(mod);
  try {
    const added = await apiCall(inst.route, 'vault.add', { rootPath: vaultPath, name: 'bench' });
    const vid = added.body.result.id;
    const tTreeRes = await apiCall(inst.route, 'tree.list', {}, vid);
    const treeListBytes = tTreeRes.bytes;

    // Ensure index/search warm for both baseline and optimized
    await apiCall(inst.route, 'note.search', { query: '知识管理' }, vid);
    await apiCall(inst.route, 'overview.get', {}, vid);

    const targetRel = 'bench-edit-target.md';
    const saveSamples = [];
    let lastVersion;
    for (let k = 0; k < saveRuns + 1; k++) {
      const read = await apiCall(inst.route, 'note.read', { path: targetRel }, vid);
      if (!read.ok) throw new Error(`note.read failed for ${targetRel}: ${read.text}`);
      lastVersion = read.body.result.version;
      const content = `# 编辑目标\n\n保存基准迭代 ${k} 时间 ${Date.now()}\n\n关联 [[folder-000/note-000-000]]\n`;
      if (k === 0) {
        // untimed warmup write so write queues / search index are hot
        await apiCall(inst.route, 'note.save', { path: targetRel, content, expectedVersion: lastVersion }, vid);
        continue;
      }
      const t0 = performance.now();
      const saved = await apiCall(inst.route, 'note.save', { path: targetRel, content, expectedVersion: lastVersion }, vid);
      saveSamples.push(performance.now() - t0);
      if (!saved.ok) throw new Error(`note.save failed: ${saved.text}`);
    }

    // Post-save immediate consistency probe on the last save
    const afterRead = await apiCall(inst.route, 'note.read', { path: targetRel }, vid);
    const afterBacklinks = await apiCall(inst.route, 'note.backlinks', { path: 'folder-000/note-000-000.md' }, vid);
    const backlinkHasTarget = afterBacklinks.ok && afterBacklinks.body.result.some((b) => b.sourcePath === targetRel);

    // Settle one refresh before timing unchanged refreshes (clears watch dirty flags etc.)
    await apiCall(inst.route, 'index.refresh', {}, vid);
    await sleep(60);
    await apiCall(inst.route, 'index.refresh', {}, vid);

    const refreshSamples = [];
    let lastRefreshBytes = 0;
    let revBefore = 0;
    for (let i = 0; i < refreshRuns; i++) {
      const t0 = performance.now();
      const r = await apiCall(inst.route, 'index.refresh', {}, vid);
      refreshSamples.push(performance.now() - t0);
      lastRefreshBytes = r.bytes;
      if (i === 0) revBefore = r.body.revision;
      else if (r.body.revision !== revBefore) throw new Error(`index.refresh changed revision on unchanged disk: ${revBefore} -> ${r.body.revision}`);
    }

    const refreshTreeRes = await apiCall(inst.route, 'tree.list', {}, vid);
    let indexStatusBytes = null;
    const stRes = await apiCall(inst.route, 'index.status', {}, vid);
    if (stRes.ok) indexStatusBytes = stRes.bytes;

    return {
      saveP50Ms: median(saveSamples),
      saveSamplesMs: saveSamples.map((n) => Number(n.toFixed(1))),
      refreshUnchangedP50Ms: median(refreshSamples),
      refreshSamplesMs: refreshSamples.map((n) => Number(n.toFixed(1))),
      treeListBytes: refreshTreeRes.bytes ?? treeListBytes,
      indexRefreshBytes: lastRefreshBytes,
      indexStatusBytes,
      pollToTreeByteRatio: (indexStatusBytes ?? lastRefreshBytes) / (refreshTreeRes.bytes || treeListBytes),
      postSaveBacklinkVisible: backlinkHasTarget && afterRead.ok,
    };
  } finally {
    await closeInstance(inst);
  }
}


async function ensureGraph10kFixture(baseDir) {
  const dir = path.join(baseDir, 'graph10k');
  const markerPath = path.join(dir, '.kb-graph10k-ready');
  if (existsSync(markerPath)) return dir;
  await fs.rm(dir, { recursive: true, force: true });
  const rand = mulberry32(10010);
  const tasks = [];
  const nodeCount = 10000;
  for (let d = 0; d < 20; d++) {
    const sub = path.join(dir, `g${String(d).padStart(2, '0')}`);
    for (let j = 0; j < 500; j++) {
      const i = d * 500 + j;
      const links = [];
      for (let k = 0; k < 4; k++) {
        const target = (i * 7 + k * 977 + Math.floor(rand() * 101)) % nodeCount;
        links.push(`[[n${target}]]`);
      }
      tasks.push({
        file: path.join(sub, `n${i}.md`),
        content: `# Graph Node ${i}\n\n#gtag${i % 25}\n\n${links.join(' ')}\n`,
      });
    }
  }
  await writeFilesInBatches(tasks, 200);
  await fs.writeFile(markerPath, JSON.stringify({ count: nodeCount, linksPerNote: 4 }));
  return dir;
}

async function measureGraph10k(mod, graph10kPath, bundlePath, runs) {
  const { Worker } = await import('node:worker_threads');
  const workerPath = path.join(path.dirname(bundlePath), 'graph-layout-worker.js');
  let workerSmokeOk = false;
  if (existsSync(workerPath)) {
    workerSmokeOk = await new Promise((resolve) => {
      const w = new Worker(workerPath);
      const timer = setTimeout(() => { try { w.terminate(); } catch {} resolve(false); }, 8000);
      w.on('message', (msg) => {
        if (msg?.type === 'done' && msg.positions?.length === 6) {
          clearTimeout(timer);
          w.terminate().then(() => resolve(true), () => resolve(true));
        }
      });
      w.on('error', () => { clearTimeout(timer); resolve(false); });
      w.postMessage({ type: 'run', jobId: 'smoke-1', layoutKey: 'smoke', input: { count: 3, edges: [0, 1, 1, 2, 0, 2], groups: ['a', 'a', 'b'], params: { maxTicks: 5 } } });
    });
  }

  const inst = createMockContext(mod, { persistentIndexCache: true, graphPrelayoutEnabled: true });
  try {
    const added = await apiCall(inst.route, 'vault.add', { rootPath: graph10kPath, name: 'graph10k-bench' });
    if (!added.ok) throw new Error(`graph10k vault.add failed: ${added.text}`);
    const vid = added.body.result.id;

    const tMeta0 = performance.now();
    let metadataReadyMs = null;
    for (let guard = 0; guard < 3000; guard++) {
      const st = await apiCall(inst.route, 'index.status', {}, vid);
      if (st.ok && st.body.result?.metadataReady) { metadataReadyMs = performance.now() - tMeta0; break; }
      await sleep(10);
    }

    const tG0 = performance.now();
    const g1 = await apiCall(inst.route, 'graph.get', {}, vid);
    const graphGetFirstMs = performance.now() - tG0;
    if (!g1.ok) throw new Error(`graph10k graph.get failed: ${g1.text}`);
    const nodeTotal = g1.body.result.nodes.length;
    const edgeTotal = g1.body.result.edges.length;

    const graphGetCachedSamples = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      await apiCall(inst.route, 'graph.get', {}, vid);
      graphGetCachedSamples.push(performance.now() - t0);
    }

    const local1 = [];
    const local2 = [];
    for (let i = 0; i < runs; i++) {
      let t0 = performance.now();
      const r1 = await apiCall(inst.route, 'graph.local', { path: 'g00/n1.md', depth: 1 }, vid);
      local1.push(performance.now() - t0);
      if (!r1.ok) throw new Error(`graph.local d1 failed: ${r1.text}`);
      t0 = performance.now();
      const r2 = await apiCall(inst.route, 'graph.local', { path: 'g00/n1.md', depth: 2 }, vid);
      local2.push(performance.now() - t0);
      if (!r2.ok) throw new Error(`graph.local d2 failed: ${r2.text}`);
    }

    // Uncached Worker layout with concurrent RPC latency probes while layout is in flight
    const tL0 = performance.now();
    const layoutPromise = apiCall(inst.route, 'graph.layout', { force: true }, vid);
    const treeLatencies = [];
    const readLatencies = [];
    for (let i = 0; i < 20; i++) {
      let t0 = performance.now();
      const tr = await apiCall(inst.route, 'tree.list', {}, vid);
      treeLatencies.push(performance.now() - t0);
      if (!tr.ok) throw new Error(`concurrent tree.list failed: ${tr.text}`);
      t0 = performance.now();
      const rd = await apiCall(inst.route, 'note.read', { path: 'g00/n1.md' }, vid);
      readLatencies.push(performance.now() - t0);
      if (!rd.ok) throw new Error(`concurrent note.read failed: ${rd.text}`);
    }
    const layoutMiss = await layoutPromise;
    const graphLayoutMissMs = performance.now() - tL0;
    if (!layoutMiss.ok || layoutMiss.body.result?.state !== 'ready') {
      throw new Error(`graph.layout miss did not return ready: ${layoutMiss.text.slice(0, 300)}`);
    }
    const layoutPositionCount = Object.keys(layoutMiss.body.result.positions ?? {}).length;

    // Wait for fire-and-forget disk layout cache write to settle
    const cacheDir = path.join(await fs.realpath(graph10kPath), '.foam', 'cache');
    for (let guard = 0; guard < 100; guard++) {
      const files = existsSync(cacheDir) ? await fs.readdir(cacheDir).catch(() => []) : [];
      if (files.some((f) => f.startsWith('layout-') && f.endsWith('.json'))) break;
      await sleep(30);
    }

    const layoutHitSamples = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      await apiCall(inst.route, 'graph.layout', {}, vid);
      layoutHitSamples.push(performance.now() - t0);
    }
    await closeInstance(inst);

    // Fresh instance reading disk layout cache
    const inst2 = createMockContext(mod, { persistentIndexCache: true, graphPrelayoutEnabled: true });
    let graphLayoutDiskHitMs = null;
    try {
      const added2 = await apiCall(inst2.route, 'vault.add', { rootPath: graph10kPath, name: 'graph10k-bench-2' });
      const vid2 = added2.body.result.id;
      const tD0 = performance.now();
      const diskLayout = await apiCall(inst2.route, 'graph.layout', {}, vid2);
      graphLayoutDiskHitMs = performance.now() - tD0;
      if (!diskLayout.ok || diskLayout.body.result?.state !== 'ready') {
        throw new Error(`graph.layout disk cache hit failed: ${diskLayout.text.slice(0, 300)}`);
      }
    } finally {
      await closeInstance(inst2);
    }

    return {
      noteCount: nodeTotal,
      edgeCount: edgeTotal,
      workerBundlePresent: existsSync(workerPath),
      workerSmokeOk,
      metadataReadyMs: Number(metadataReadyMs.toFixed(1)),
      graphGetFirstMs: Number(graphGetFirstMs.toFixed(1)),
      graphGetCachedP50Ms: Number(median(graphGetCachedSamples).toFixed(1)),
      graphLocalDepth1P50Ms: Number(median(local1).toFixed(2)),
      graphLocalDepth2P50Ms: Number(median(local2).toFixed(2)),
      graphLayoutMissMs: Number(graphLayoutMissMs.toFixed(1)),
      layoutPositionCount,
      graphLayoutCacheHitP50Ms: Number(median(layoutHitSamples).toFixed(2)),
      graphLayoutDiskHitMs: graphLayoutDiskHitMs === null ? null : Number(graphLayoutDiskHitMs.toFixed(1)),
      concurrentDuringLayoutTreeListP95Ms: Number(percentile(treeLatencies, 95).toFixed(2)),
      concurrentDuringLayoutNoteReadP95Ms: Number(percentile(readLatencies, 95).toFixed(2)),
    };
  } catch (err) {
    await closeInstance(inst).catch(() => {});
    throw err;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const bundlePath = path.resolve(rootDir, String(args.bundle ?? './lib/index.js'));
  const runs = Math.max(5, Number(args.runs ?? 5) || 5);
  const outPath = args.out ? path.resolve(String(args.out)) : null;
  const fixturesDir = args['fixtures-dir']
    ? path.resolve(String(args['fixtures-dir']))
    : path.join(os.tmpdir(), `kb-bench-fixtures-${process.pid}`);

  const fixtures = await ensureFixtures(fixturesDir);
  const bundleUrl = pathToFileURL(bundlePath).href + `?bench=${Date.now()}`;
  const mod = await import(bundleUrl);

  // Detect whether bundle supports index.status via a tiny temporary probe vault
  let hasIndexStatus = false;
  {
    const probeVault = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-probe-vault-'));
    await fs.writeFile(path.join(probeVault, 'a.md'), '# a\n');
    const inst = createMockContext(mod, { persistentIndexCache: false, graphPrelayoutEnabled: false });
    try {
      const added = await apiCall(inst.route, 'vault.add', { rootPath: probeVault });
      const st = await apiCall(inst.route, 'index.status', {}, added.body.result.id);
      hasIndexStatus = Boolean(st.ok);
    } finally {
      await closeInstance(inst);
      await fs.rm(probeVault, { recursive: true, force: true });
    }
  }

  const baseConfig = { persistentIndexCache: false, graphPrelayoutEnabled: false };

  // Warmup OS page cache pass (not timed)
  await measureColdTreeAndMetadata(mod, fixtures.dir20k, 1, hasIndexStatus, baseConfig);
  const dir20kCold = await measureColdTreeAndMetadata(mod, fixtures.dir20k, runs, hasIndexStatus, baseConfig);

  await measureColdTreeAndMetadata(mod, fixtures.link5k, 1, hasIndexStatus, baseConfig);
  const link5kCold = await measureColdTreeAndMetadata(mod, fixtures.link5k, runs, hasIndexStatus, baseConfig);

  const graph10kPath = await ensureGraph10kFixture(fixturesDir);
  const graph10kMetrics = hasIndexStatus ? await measureGraph10k(mod, graph10kPath, bundlePath, Math.min(runs, 5)) : null;

  const saveRefresh = await measureSaveAndRefresh(mod, fixtures.dir20k, runs, runs);

  // Restore fixture edit target for subsequent comparison runs on same fixture dir
  await fs.writeFile(path.join(fixtures.dir20k, 'bench-edit-target.md'), '# 编辑目标\n\n原始内容。\n');

  // Optional: measure with persistentIndexCache enabled too for reference
  let dir20kDefaultCacheCold = null;
  if (args['with-cache-metrics']) {
    await measureColdTreeAndMetadata(mod, fixtures.dir20k, 1, hasIndexStatus, {});
    dir20kDefaultCacheCold = await measureColdTreeAndMetadata(mod, fixtures.dir20k, runs, hasIndexStatus, {});
  }

  const report = {
    generatedAt: new Date().toISOString(),
    bundle: bundlePath,
    hasIndexStatus,
    platform: { os: process.platform, arch: process.arch, node: process.version, cpus: os.cpus()[0]?.model },
    runs,
    workloads: {
      WL_DIR_20K: { treeListColdP50Ms: dir20kCold.treeP50Ms, treeSamplesMs: dir20kCold.treeSamplesMs, ...saveRefresh, ...(dir20kDefaultCacheCold ? { treeListDefaultCacheColdP50Ms: dir20kDefaultCacheCold.treeP50Ms } : {}) },
      WL_LINK_5K: { treeListColdP50Ms: link5kCold.treeP50Ms, treeSamplesMs: link5kCold.treeSamplesMs, metadataReadyP50Ms: link5kCold.metadataReadyP50Ms, metadataSamplesMs: link5kCold.metadataSamplesMs },
      WL_GRAPH_10K: graph10kMetrics,
    },
  };

  if (args['baseline-report']) {
    const baseline = JSON.parse(await fs.readFile(path.resolve(String(args['baseline-report'])), 'utf8'));
    const bDir = baseline.workloads.WL_DIR_20K;
    const bLink = baseline.workloads.WL_LINK_5K;
    const oDir = report.workloads.WL_DIR_20K;
    const oLink = report.workloads.WL_LINK_5K;
    const comparisons = {
      dir20kTreeList: { baselineMs: bDir.treeListColdP50Ms, optimizedMs: oDir.treeListColdP50Ms, speedup: bDir.treeListColdP50Ms / oDir.treeListColdP50Ms, specMaxMs: 250 },
      link5kTreeList: { baselineMs: bLink.treeListColdP50Ms, optimizedMs: oLink.treeListColdP50Ms, speedup: bLink.treeListColdP50Ms / oLink.treeListColdP50Ms, specMaxMs: 200 },
      link5kMetadataReady: { baselineMs: bLink.metadataReadyP50Ms, optimizedMs: oLink.metadataReadyP50Ms, speedup: bLink.metadataReadyP50Ms / oLink.metadataReadyP50Ms, specMaxMs: null },
      singleSave: { baselineMs: bDir.saveP50Ms, optimizedMs: oDir.saveP50Ms, speedup: bDir.saveP50Ms / oDir.saveP50Ms, specMaxMs: 100 },
      unchangedRefresh: { baselineMs: bDir.refreshUnchangedP50Ms, optimizedMs: oDir.refreshUnchangedP50Ms, speedup: bDir.refreshUnchangedP50Ms / oDir.refreshUnchangedP50Ms, specMaxMs: 90 },
    };
    report.comparisons = comparisons;
    report.pollByteRatioOk = oDir.pollToTreeByteRatio < 0.01;
  }

  if (outPath) {
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify(report, null, 2));
  }

  console.log(JSON.stringify({
    hasIndexStatus,
    WL_DIR_20K_treeColdP50: report.workloads.WL_DIR_20K.treeListColdP50Ms.toFixed(1) + 'ms',
    WL_DIR_20K_saveP50: report.workloads.WL_DIR_20K.saveP50Ms.toFixed(1) + 'ms',
    WL_DIR_20K_refreshP50: report.workloads.WL_DIR_20K.refreshUnchangedP50Ms.toFixed(1) + 'ms',
    pollRatio: report.workloads.WL_DIR_20K.pollToTreeByteRatio.toFixed(5),
    WL_LINK_5K_treeColdP50: report.workloads.WL_LINK_5K.treeListColdP50Ms.toFixed(1) + 'ms',
    WL_LINK_5K_metaP50: report.workloads.WL_LINK_5K.metadataReadyP50Ms.toFixed(1) + 'ms',
    WL_GRAPH_10K: report.workloads.WL_GRAPH_10K,
  }, null, 2));

  if (report.comparisons) {
    console.log('Comparisons:');
    let failed = false;
    for (const [key, c] of Object.entries(report.comparisons)) {
      const speedOk = c.speedup >= 10;
      const absOk = c.specMaxMs === null || c.optimizedMs <= c.specMaxMs;
      const ok = speedOk && absOk;
      if (!ok) failed = true;
      console.log(`  ${ok ? 'PASS' : 'FAIL'} ${key}: ${c.baselineMs.toFixed(1)}ms -> ${c.optimizedMs.toFixed(1)}ms (${c.speedup.toFixed(2)}x)${c.specMaxMs !== null ? ` [abs budget ≤${c.specMaxMs}ms: ${absOk ? 'ok' : 'FAIL'}]` : ''}`);
    }
    if (!report.pollByteRatioOk) failed = true;
    if (report.workloads.WL_GRAPH_10K) {
      const g10 = report.workloads.WL_GRAPH_10K;
      const hostConcurrentOk = g10.concurrentDuringLayoutTreeListP95Ms <= 50 && g10.concurrentDuringLayoutNoteReadP95Ms <= 50;
      if (!hostConcurrentOk) failed = true;
      console.log(`  ${hostConcurrentOk ? 'PASS' : 'FAIL'} graph10k concurrent during layout P95 ≤ 50ms: tree.list=${g10.concurrentDuringLayoutTreeListP95Ms}ms, note.read=${g10.concurrentDuringLayoutNoteReadP95Ms}ms`);
      const workerOk = g10.workerSmokeOk && g10.layoutPositionCount >= 10000;
      if (!workerOk) failed = true;
      console.log(`  ${workerOk ? 'PASS' : 'FAIL'} graph10k worker layout produced real positions: smoke=${g10.workerSmokeOk}, positions=${g10.layoutPositionCount}`);
    }
    console.log(`  ${report.pollByteRatioOk ? 'PASS' : 'FAIL'} pollByteRatio < 0.01: ${report.workloads.WL_DIR_20K.pollToTreeByteRatio.toFixed(5)}`);
    if (failed && !args['no-fail']) process.exitCode = 1;
  }

  if (!args['fixtures-dir']) {
    await fs.rm(fixturesDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
