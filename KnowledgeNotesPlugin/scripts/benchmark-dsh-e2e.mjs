#!/usr/bin/env node
// 开发用真实 DSH Web + Playwright 端到端性能测量脚本（不随包发布）。
// 同一脚本在隔离 DSH_HOME 中安装指定插件暂存目录，测量 WL-GRAPH-10K 与 WL-DIR-20K 的真实面板加载。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(pluginRoot, '..');
const DSH_BIN = process.env.DSH_BIN || '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function loadPlaywright() {
  for (const base of [path.join(repoRoot, 'MulticaPlugin', 'package.json'), path.join(pluginRoot, 'package.json')]) {
    try {
      const req = createRequire(base);
      return req('playwright');
    } catch {}
  }
  throw new Error('Cannot resolve playwright from MulticaPlugin/node_modules');
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++; }
    else out[key] = true;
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
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

async function ensureGraph10kFixture(dir) {
  const manifest = path.join(dir, '.manifest.json');
  const marker = { version: 2, nodes: 10000, edges: 40000, offsets: [1, 2, 17, 101] };
  if (fs.existsSync(manifest)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      if (m.version === marker.version) return;
    } catch {}
  }
  await fsp.rm(dir, { recursive: true, force: true });
  const tasks = [];
  for (let i = 0; i < 10000; i++) {
    const folder = `g${String(i % 50).padStart(2, '0')}`;
    const links = [1, 2, 17, 101].map((off) => `[[note-${String((i + off) % 10000).padStart(5, '0')}]]`).join(' ');
    const content = `# 图谱节点 ${i}\n\n主题标签 #g${i % 12} ${links}\n`;
    tasks.push({ file: path.join(dir, folder, `note-${String(i).padStart(5, '0')}.md`), content });
  }
  let cursor = 0;
  await Promise.all(Array.from({ length: 200 }, async () => {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      await fsp.mkdir(path.dirname(t.file), { recursive: true });
      await fsp.writeFile(t.file, t.content);
    }
  }));
  await fsp.writeFile(manifest, JSON.stringify(marker));
}

async function runCmd(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (c) => { out += c.toString(); });
    child.stderr.on('data', (c) => { err += c.toString(); });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve({ out, err });
      else reject(new Error(`${cmd} ${args.join(' ')} exited ${code}:\n${out}\n${err}`));
    });
  });
}

function startWebServer(dshHome, profile, serverLogPath) {
  return new Promise((resolve, reject) => {
    const logStream = fs.createWriteStream(serverLogPath, { flags: 'w' });
    const child = spawn(DSH_BIN, ['--profile', profile, '--no-open', '--host', '127.0.0.1', '--port', '0'], {
      env: { ...process.env, DSH_HOME: dshHome },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let url = null;
    const onData = (chunk) => {
      const s = chunk.toString();
      output += s;
      logStream.write(s);
      const m = output.match(/dsh web:\s*(https?:\/\/[^\s]+)/);
      if (m && !url) {
        url = m[1];
        resolve({ child, url, logStream, getOutput: () => output });
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      logStream.end();
      if (!url) reject(new Error(`dsh web exited early (${code}):\n${output}`));
    });
    setTimeout(() => {
      if (!url) {
        child.kill('SIGKILL');
        reject(new Error(`Timed out waiting for dsh web URL:\n${output}`));
      }
    }, 30000).unref();
  });
}

async function stopWebServer(srv) {
  if (!srv) return;
  const { child } = srv;
  if (child.exitCode !== null) { srv.logStream.end(); return; }
  await new Promise((resolve) => {
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} resolve(); }, 3000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    try { child.kill('SIGTERM'); } catch { resolve(); }
  });
  srv.logStream.end();
}

async function dismissDialogs(page) {
  for (let round = 0; round < 6; round++) {
    const acted = await page.evaluate(() => {
      const visible = (el) => Boolean(el && el.getClientRects().length);
      const buttons = Array.from(document.querySelectorAll('button')).filter(visible);
      const cont = buttons.find((b) => (b.textContent || '').trim() === '继续');
      if (cont) { cont.click(); return 'continue'; }
      const closeBtn = buttons.find((b) => /^(关闭|Close)$/.test((b.getAttribute('aria-label') || b.getAttribute('title') || '').trim()));
      // Only click close buttons that sit inside a dialog-like overlay so we don't close the app panel
      const dialogClose = buttons.find((b) => {
        const label = (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
        if (!/关闭|close/i.test(label)) return false;
        return Boolean(b.closest('[role="dialog"]')) || (b.className && /close/i.test(b.className));
      });
      if (dialogClose) { dialogClose.click(); return 'close-dialog'; }
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [class*="UClBqW_root"]')).filter(visible);
      const loginLike = dialogs.some((d) => /开始使用|登录 DeepSeek|添加 API Key/.test(d.textContent || ''));
      if (loginLike) {
        const iconBtns = buttons.filter((b) => (b.closest('[role="dialog"]') || b.closest('[class*="UClBqW_root"]')) && (b.textContent || '').trim() === '');
        if (iconBtns.length) { iconBtns[0].click(); return 'click-empty-dialog-btn'; }
        return 'escape-login';
      }
      return null;
    });
    if (!acted) break;
    if (acted === 'escape-login') await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
}

function initInstrumentation() {
  window.__perf = { longTasks: [], apiCalls: [] };
  try {
    const obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__perf.longTasks.push({ startTime: e.startTime, duration: e.duration });
    });
    obs.observe({ entryTypes: ['longtask'] });
  } catch {}
  const origFetch = window.fetch;
  window.fetch = function (...args) {
    const start = performance.now();
    let action = null;
    const input = args[0];
    const init = args[1];
    const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : input?.url);
    if (typeof url === 'string' && url.includes('/api/knowledge-notes')) {
      try {
        const raw = typeof init?.body === 'string' ? init.body : null;
        action = raw ? JSON.parse(raw).action : 'unknown';
      } catch { action = 'unknown'; }
    }
    const p = origFetch.apply(this, args);
    if (action !== null) {
      const rec = { action, start, end: null };
      window.__perf.apiCalls.push(rec);
      return p.then((res) => { rec.end = performance.now(); return res; }, (err) => { rec.end = performance.now(); throw err; });
    }
    return p;
  };
}

async function api(page, action, payload = {}, vaultId) {
  return page.evaluate(async ({ action, payload, vaultId }) => {
    const r = await fetch('/api/knowledge-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 2, action, payload, ...(vaultId ? { vaultId } : {}) }),
    });
    return { status: r.status, body: await r.json() };
  }, { action, payload, vaultId });
}

async function measureGraphOpen(page, label) {
  return page.evaluate((label) => new Promise((resolve) => {
    window.__perf.longTasks.length = 0;
    window.__perf.apiCalls.length = 0;
    const start = performance.now();
    const frameTimes = [];
    let firstCanvasMs = null;
    let firstInteractiveMs = null;
    let settledMs = null;
    let rafId = 0;

    const button = document.querySelector('button[aria-label="知识图谱"]');
    if (!button) { resolve({ error: 'graph ribbon button not found' }); return; }

    function check() {
      const now = performance.now();
      frameTimes.push(now);
      while (frameTimes.length && now - frameTimes[0] > 900) frameTimes.shift();

      const canvas = document.querySelector('.kb-graph-stage canvas');
      const statusEl = document.querySelector('.kb-graph-panel [role="status"]');
      const statusText = statusEl ? (statusEl.textContent || '') : '';
      const mCount = statusText.match(/(\d+)\s*个节点/);
      const visibleNodeCount = mCount ? Number(mCount[1]) : 0;
      const canvasReady = Boolean(canvas && canvas.width > 0 && canvas.height > 0 && visibleNodeCount > 0);
      if (canvasReady && firstCanvasMs === null) firstCanvasMs = now - start;

      let lastLtEnd = -1e9;
      for (const lt of window.__perf.longTasks) lastLtEnd = Math.max(lastLtEnd, lt.startTime + lt.duration);
      const quietFor = now - lastLtEnd;

      let maxGap = 0;
      for (let i = 1; i < frameTimes.length; i++) {
        if (frameTimes[i] >= now - 150) maxGap = Math.max(maxGap, frameTimes[i] - frameTimes[i - 1]);
      }
      const recentWindowOk = now - start >= 160 && maxGap <= 40;

      const graphCalls = window.__perf.apiCalls.filter((c) => c.action === 'graph.get' || c.action === 'graph.layout');
      const pendingGraphCalls = graphCalls.filter((c) => c.end === null).length;
      const pendingGraphGetCalls = graphCalls.filter((c) => c.action === 'graph.get' && c.end === null).length;
      let lastGraphActivity = -1e9;
      for (const c of graphCalls) lastGraphActivity = Math.max(lastGraphActivity, c.start, c.end ?? 0);
      const graphApiQuietFor = now - lastGraphActivity;
      const layoutCalls = window.__perf.apiCalls.filter((c) => c.action === 'graph.layout');

      if (canvasReady && firstInteractiveMs === null && recentWindowOk && quietFor >= 80 && pendingGraphGetCalls === 0) {
        firstInteractiveMs = now - start;
      }

      const settledNow = canvasReady
        && recentWindowOk
        && quietFor >= 150
        && pendingGraphCalls === 0
        && graphApiQuietFor >= 100;

      if ((settledNow && now - start >= 160) || now - start > 35000) {
        cancelAnimationFrame(rafId);
        const endNow = performance.now();
        const windowLongTasks = window.__perf.longTasks.filter((lt) => lt.startTime <= endNow);
        const longTaskTotalMs = windowLongTasks.reduce((s, lt) => s + lt.duration, 0);
        resolve({
          timedOut: now - start > 35000,
          firstCanvasMs,
          firstInteractiveMs,
          settledMs: now - start,
          longTaskCount: windowLongTasks.length,
          longTaskTotalMs,
          graphLayoutEndMs: layoutCalls.length ? Math.max(...layoutCalls.map((c) => c.end ?? c.start)) - start : null,
          graphGetEndMs: (() => {
            const g = window.__perf.apiCalls.filter((c) => c.action === 'graph.get');
            return g.length ? Math.max(...g.map((c) => c.end ?? c.start)) - start : null;
          })(),
          apiSummary: window.__perf.apiCalls.slice(0, 30).map((c) => ({ action: c.action, startMs: +(c.start - start).toFixed(1), endMs: c.end ? +(c.end - start).toFixed(1) : null })),
        });
        return;
      }
      rafId = requestAnimationFrame(check);
    }
    rafId = requestAnimationFrame(check);
    button.click();
  }), label);
}

async function measureReopenGraph(page) {
  return page.evaluate(() => new Promise((resolve) => {
    window.__perf.longTasks.length = 0;
    window.__perf.apiCalls.length = 0;
    const start = performance.now();
    const frameTimes = [];
    let rafId = 0;
    const button = document.querySelector('button[aria-label="知识图谱"]');
    if (!button) { resolve({ error: 'graph ribbon button not found on reopen' }); return; }

    function check() {
      const now = performance.now();
      frameTimes.push(now);
      while (frameTimes.length && now - frameTimes[0] > 900) frameTimes.shift();
      const canvas = document.querySelector('.kb-graph-stage canvas');
      const statusEl = document.querySelector('.kb-graph-panel [role="status"]');
      const mCount = statusEl ? (statusEl.textContent || '').match(/(\d+)\s*个节点/) : null;
      const visibleNodeCount = mCount ? Number(mCount[1]) : 0;
      const canvasReady = Boolean(canvas && canvas.width > 0 && canvas.height > 0 && visibleNodeCount > 0);
      let lastLtEnd = -1e9;
      for (const lt of window.__perf.longTasks) lastLtEnd = Math.max(lastLtEnd, lt.startTime + lt.duration);
      let maxGap = 0;
      for (let i = Math.max(1, frameTimes.length - 12); i < frameTimes.length; i++) maxGap = Math.max(maxGap, frameTimes[i] - frameTimes[i - 1]);
      const smooth = frameTimes.length >= 4 && now - frameTimes[0] >= 130 && maxGap <= 40;
      const layoutCalls = window.__perf.apiCalls.filter((c) => c.action === 'graph.layout');
      const graphCalls = window.__perf.apiCalls.filter((c) => c.action === 'graph.get' || c.action === 'graph.layout');
      const pendingGraph = graphCalls.filter((c) => c.end === null).length;
      let lastGraphActivity = -1e9;
      for (const c of graphCalls) lastGraphActivity = Math.max(lastGraphActivity, c.start, c.end ?? 0);

      if ((canvasReady && smooth && (now - lastLtEnd) >= 130 && pendingGraph === 0 && (now - lastGraphActivity) >= 100 && now - start >= 140) || now - start > 35000) {
        cancelAnimationFrame(rafId);
        resolve({
          settledMs: now - start,
          timedOut: now - start > 35000,
          longTaskTotalMs: window.__perf.longTasks.reduce((s, lt) => s + lt.duration, 0),
          graphLayoutEndMs: layoutCalls.length ? Math.max(...layoutCalls.map((c) => c.end ?? c.start)) - start : null,
        });
        return;
      }
      rafId = requestAnimationFrame(check);
    }
    rafId = requestAnimationFrame(check);
    button.click();
  }));
}

async function measureDirectoryLoad(page, { reload = true } = {}) {
  if (reload) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await dismissDialogs(page);
  }
  const noteBtn = page.locator('button[aria-label="笔记"]').first();
  await noteBtn.waitFor({ state: 'visible', timeout: 15000 });
  if (await page.locator('.kb-root').count()) {
    await noteBtn.click({ force: true });
    await page.waitForFunction(() => !document.querySelector('.kb-root'), { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(200);
  }

  return page.evaluate(() => new Promise((resolve) => {
    window.__perf.longTasks.length = 0;
    window.__perf.apiCalls.length = 0;
    const btn = document.querySelector('button[aria-label="笔记"]');
    if (!btn) { resolve({ error: 'note panel button not found' }); return; }
    const start = performance.now();
    let treeMs = null;
    let rafId = 0;
    function check() {
      const now = performance.now();
      const rows = document.querySelectorAll('[role="treeitem"]');
      const rootTreeItems = document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]');
      if (treeMs === null && rootTreeItems.length > 0) treeMs = now - start;
      if (treeMs !== null && now - start - treeMs > 120) {
        cancelAnimationFrame(rafId);
        const firstLeaf = document.querySelector('.kb-root .kb-sidebar [role="treeitem"]:not([aria-expanded])');
        resolve({ treeVisibleMs: treeMs, rowCount: rootTreeItems.length, hasLeaf: Boolean(firstLeaf) });
        return;
      }
      if (now - start > 60000) { cancelAnimationFrame(rafId); resolve({ treeVisibleMs: treeMs, timedOut: true }); return; }
      rafId = requestAnimationFrame(check);
    }
    rafId = requestAnimationFrame(check);
    btn.click();
  }));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const label = String(args.label || 'baseline');
  const pluginDir = path.resolve(String(args['plugin-dir'] || path.join(pluginRoot)));
  const outPath = path.resolve(String(args.out || `/tmp/dsh-e2e-${label}.json`));
  const evidenceDir = args['evidence-dir'] ? path.resolve(String(args['evidence-dir'])) : path.dirname(outPath);
  await fsp.mkdir(evidenceDir, { recursive: true });

  // Ensure pluginDir has lib and node_modules for external Host deps (link: pnpm semantics)
  if (!fs.existsSync(path.join(pluginDir, 'node_modules'))) {
    fs.symlinkSync(path.join(pluginRoot, 'node_modules'), path.join(pluginDir, 'node_modules'), 'dir');
  }

  const fixturesRoot = path.resolve(String(args['fixtures-dir'] || '/tmp/kb-e2e-fixtures-shared'));
  const graphVault = path.join(fixturesRoot, 'graph10k');
  await ensureGraph10kFixture(graphVault);
  const dir20kVault = args['dir20k'] ? path.resolve(String(args['dir20k'])) : null;

  const dshHome = await fsp.mkdtemp(path.join(os.tmpdir(), `kb-dsh-e2e-${label}-`));
  const profile = 'kb-perf-e2e';
  const serverLogPath = path.join(evidenceDir, `dsh-server-${label}.log`);

  console.log(`[${label}] creating isolated profile at ${dshHome}`);
  await runCmd(DSH_BIN, ['--profile', profile, '--from-default-profile', 'web', '--dump-config'], { DSH_HOME: dshHome });
  await runCmd(DSH_BIN, ['plugin', '--profile', profile, 'add', pluginDir], { DSH_HOME: dshHome });
  const dump = await runCmd(DSH_BIN, ['--profile', profile, '--dump-config'], { DSH_HOME: dshHome });
  const pluginDumpOk = dump.out.includes('dsh-knowledge-notes-plugin');

  const { chromium } = loadPlaywright();
  let srv = null;
  let browser = null;
  const result = {
    label,
    generatedAt: new Date().toISOString(),
    pluginDir,
    pluginDumpOk,
    platform: { os: process.platform, arch: process.arch, node: process.version, cpus: os.cpus()[0]?.model, totalMemGB: +(os.totalmem() / 1024 ** 3).toFixed(1) },
    viewport: { width: 1440, height: 900 },
    method: {
      graphCold: 'After fresh page load on WL-GRAPH-10K vault with panel open and directory tree rendered (.kb-root .kb-sidebar [role="treeitem"] > 0; for baseline 0.4.0 this also implies loadData graph.get finished), click aria-label="知识图谱" ribbon button via DOM click. firstInteractiveMs: canvas exists with size, graph status shows >0 visible nodes, graph.get completed (does not block on background graph.layout prelayout), no longtask for >=80ms and trailing 150ms rAF max frame gap <=40ms. settledMs (final convergence): additionally requires graph.layout completed, graph APIs quiet >=100ms and no longtask for >=150ms (bounded 35s). Baseline 0.4.0 has no graph.layout so both timestamps are identical on baseline. Also record graphLayoutEndMs and longTaskTotalMs.',
      graphReopen: 'Click aria-label="关闭图谱" then click 知识图谱 again; settledMs when graph.get/graph.layout done, >=200ms no longtask and rAF smooth.',
      directory: 'After page.reload on WL-DIR-20K vault and dismissing onboarding dialogs, click sidebar aria-label="笔记" button and record time until first [role="treeitem"] appears in DOM.',
      chrome: null,
      dshVersion: null,
    },
    measurements: {},
    consoleErrors: [],
  };

  try {
    result.measurements.dshVersion = (await runCmd(DSH_BIN, ['-V'], {})).out.trim();
    browser = await chromium.launch(fs.existsSync(CHROME_BIN) ? { headless: true, executablePath: CHROME_BIN } : { headless: true });
    result.measurements.chromeVersion = browser.version();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(initInstrumentation);
    let page = null;
    const newPage = async () => {
      if (page) { await page.close().catch(() => {}); page = null; }
      page = await context.newPage();
      page.on('pageerror', (e) => result.consoleErrors.push(String(e)));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const txt = m.text().slice(0, 300);
        if (/remote\.mux|ERR_CONNECTION_REFUSED/.test(txt)) return;
        result.consoleErrors.push(txt);
      });
      return page;
    };
    const restartFreshServer = async () => {
      if (page) { await page.close().catch(() => {}); page = null; }
      await stopWebServer(srv);
      srv = null;
      await new Promise((r) => setTimeout(r, 200));
      srv = await startWebServer(dshHome, profile, serverLogPath);
      await newPage();
      await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1000);
      await dismissDialogs(page);
      return page;
    };

    // Register vaults once on an initial server (persisted in DSH_HOME storage across restarts)
    await newPage();
    srv = await startWebServer(dshHome, profile, serverLogPath);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    await dismissDialogs(page);
    let dirVid = null;
    if (dir20kVault) {
      const added = await api(page, 'vault.add', { rootPath: dir20kVault, name: 'dir20k' });
      dirVid = added.body?.result?.id ?? (await api(page, 'vault.list')).body.result.vaults.find((v) => v.rootPath === dir20kVault)?.id;
    }
    const addedG = await api(page, 'vault.add', { rootPath: graphVault, name: 'graph10k' });
    const gid = addedG.body?.result?.id ?? (await api(page, 'vault.list')).body.result.vaults.find((v) => v.rootPath === graphVault)?.id;

    // 1. Directory cold runs: each on a brand-new server process (Host index cold) + brand-new page
    if (dir20kVault) {
      const dirSamples = [];
      const dirRaw = [];
      let warmReloadSamples = [];
      for (let i = 0; i < 3; i++) {
        await restartFreshServer();
        await api(page, 'vault.select', {}, dirVid);
        await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(800);
        await dismissDialogs(page);
        const r = await measureDirectoryLoad(page, { reload: false });
        console.log(`[${label}] dir20k cold run ${i + 1}:`, JSON.stringify(r));
        dirRaw.push(r);
        if (i === 0) {
          await page.screenshot({ path: path.join(evidenceDir, `${label}-dir20k-panel.png`) });
          for (let k = 0; k < 2; k++) {
            const wr = await measureDirectoryLoad(page, { reload: true });
            if (wr.treeVisibleMs !== null && wr.treeVisibleMs !== undefined) warmReloadSamples.push(wr.treeVisibleMs);
          }
        }
        if (r.treeVisibleMs !== null && r.treeVisibleMs !== undefined) dirSamples.push(r.treeVisibleMs);
      }
      result.measurements.directory = {
        coldIndexSamplesMs: dirSamples.map((n) => +n.toFixed(1)),
        p50Ms: +median(dirSamples).toFixed(1),
        warmHostIndexReloadSamplesMs: warmReloadSamples.map((n) => +n.toFixed(1)),
        raw: dirRaw,
      };
    }

    // 2. Graph workload WL-GRAPH-10K: cold index + cold layout cache per run (fresh server + cleared .foam/cache)
    await fsp.rm(path.join(graphVault, '.foam', 'cache'), { recursive: true, force: true });
    const coldSamples = [];
    const coldInteractiveSamples = [];
    const coldDetails = [];
    const panelToTreeSamples = [];
    const coldRuns = Math.max(1, Number(args['cold-runs'] || 3));
    for (let r = 0; r < coldRuns; r++) {
      await fsp.rm(path.join(graphVault, '.foam', 'cache'), { recursive: true, force: true });
      await restartFreshServer();
      await api(page, 'vault.select', {}, gid);
      await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(800);
      await dismissDialogs(page);
      await page.locator('button[aria-label="笔记"]').first().waitFor({ state: 'visible', timeout: 20000 });

      const panelOpenMs = await page.evaluate(() => new Promise((resolve) => {
        const start = performance.now();
        const finish = (val) => resolve(val);
        const btn = document.querySelector('button[aria-label="笔记"]');
        if (!btn) { finish(-1); return; }
        let raf = 0;
        const tick = () => {
          if (document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]').length > 0) { finish(performance.now() - start); return; }
          if (performance.now() - start > 60000) { finish(-2); return; }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        btn.click();
      }));
      panelToTreeSamples.push(panelOpenMs);
      await page.locator('button[aria-label="知识图谱"]').first().waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForFunction(() => {
        const b = document.querySelector('button[aria-label="知识图谱"]');
        return b && !b.disabled;
      }, { timeout: 30000 });
      await page.waitForTimeout(200);

      const cold = await measureGraphOpen(page, 'cold');
      cold.panelToTreeMs = panelOpenMs;
      console.log(`[${label}] graph cold run ${r + 1}: panelToTreeMs=${panelOpenMs?.toFixed(0)} firstInteractiveMs=${cold.firstInteractiveMs?.toFixed(1)} settledMs=${cold.settledMs?.toFixed(1)} longTaskTotalMs=${cold.longTaskTotalMs?.toFixed(0)}`);
      coldDetails.push(cold);
      if (cold.settledMs) coldSamples.push(cold.settledMs);
      if (cold.firstInteractiveMs) coldInteractiveSamples.push(cold.firstInteractiveMs);
      if (r === 0) await page.screenshot({ path: path.join(evidenceDir, `${label}-graph10k-cold.png`) });

      const closeBtn = page.locator('button[aria-label="关闭图谱"]');
      if (await closeBtn.count()) {
        await closeBtn.first().click({ force: true }).catch(() => {});
        await page.waitForTimeout(300);
      }

      if (r === 0) {
        const reopenSamples = [];
        const reopenDetails = [];
        for (let k = 0; k < 3; k++) {
          await page.locator('button[aria-label="知识图谱"]').first().waitFor({ state: 'visible', timeout: 15000 });
          const rr = await measureReopenGraph(page);
          console.log(`[${label}] graph reopen run ${k + 1}: settledMs=${rr.settledMs?.toFixed(1)} longTaskTotalMs=${rr.longTaskTotalMs?.toFixed(0)}`);
          reopenDetails.push(rr);
          if (rr.settledMs) reopenSamples.push(rr.settledMs);
          const cb = page.locator('button[aria-label="关闭图谱"]');
          if (await cb.count()) {
            await cb.first().click({ force: true }).catch(() => {});
            await page.waitForTimeout(300);
          }
        }
        result.measurements.graphReopenCacheHit = { samplesMs: reopenSamples.map((n) => +n.toFixed(1)), p50Ms: +median(reopenSamples).toFixed(1), details: reopenDetails };
      }
    }

    result.measurements.graphColdUncached = {
      samplesMs: coldSamples.map((n) => +n.toFixed(1)),
      settledP50Ms: +median(coldSamples).toFixed(1),
      p50Ms: +median(coldSamples).toFixed(1),
      firstInteractiveSamplesMs: coldInteractiveSamples.map((n) => +n.toFixed(1)),
      firstInteractiveP50Ms: +median(coldInteractiveSamples).toFixed(1),
      panelToTreeSamplesMs: panelToTreeSamples.map((n) => +Number(n).toFixed(1)),
      details: coldDetails,
    };

    if (srv) result.serverWarnings = srv.getOutput().split('\n').filter((l) => /warn|error|fail|did not activate/i.test(l)).slice(0, 20);
  } finally {
    if (browser) await browser.close().catch(() => {});
    await stopWebServer(srv);
  }

  await fsp.writeFile(outPath, JSON.stringify(result, null, 2));
  console.log(`[${label}] wrote ${outPath}`);
  console.log(JSON.stringify({
    dir20kTreeP50Ms: result.measurements.directory?.p50Ms ?? null,
    graphColdSettledP50Ms: result.measurements.graphColdUncached?.p50Ms ?? null,
    graphReopenP50Ms: result.measurements.graphReopenCacheHit?.p50Ms ?? null,
    consoleErrorCount: result.consoleErrors.length,
  }, null, 2));

  // Keep isolated dsh home path for debugging reference in JSON (directory left under /tmp only)
  console.log(`DSH_HOME=${dshHome}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
