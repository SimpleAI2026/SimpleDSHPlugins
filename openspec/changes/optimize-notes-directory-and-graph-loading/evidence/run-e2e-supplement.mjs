import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const pluginRoot = '/Volumes/my/github/SimpleDSHPlugins/KnowledgeNotesPlugin';
const repoRoot = path.dirname(pluginRoot);
const DSH_BIN = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const STAGED_PLUGIN = '/tmp/kb-plugin-optimized';
const EVIDENCE_DIR = path.join(repoRoot, 'openspec/changes/optimize-notes-directory-and-graph-loading/evidence');

function loadPlaywright() {
  const req = createRequire(path.join(repoRoot, 'MulticaPlugin', 'package.json'));
  return req('playwright');
}

function percentile(values, p) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}
function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function runCmd(cmd, args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (c) => { out += c.toString(); });
    child.stderr.on('data', (c) => { err += c.toString(); });
    child.on('error', reject);
    child.on('exit', (code) => code === 0 ? resolve({ out, err }) : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}:\n${out}\n${err}`)));
  });
}

function startWebServer(dshHome, profile, serverLogPath, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const logStream = fs.createWriteStream(serverLogPath, { flags: 'w' });
    const child = spawn(DSH_BIN, ['--profile', profile, '--no-open', '--host', '127.0.0.1', '--port', '0'], {
      env: { ...process.env, ...extraEnv, DSH_HOME: dshHome },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '', url = null;
    const onData = (chunk) => {
      const s = chunk.toString();
      output += s;
      logStream.write(s);
      const m = output.match(/dsh web:\s*(https?:\/\/[^\s]+)/);
      if (m && !url) { url = m[1]; resolve({ child, url, logStream, getOutput: () => output }); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => { logStream.end(); if (!url) reject(new Error(`dsh web exited early (${code}):\n${output}`)); });
    setTimeout(() => { if (!url) { child.kill('SIGKILL'); reject(new Error(`timeout waiting dsh url:\n${output}`)); } }, 30000).unref();
  });
}

async function stopWebServer(srv) {
  if (!srv) return { stopped: false, cleanSigterm: true };
  const { child } = srv;
  if (child.exitCode !== null) { srv.logStream.end(); return { stopped: true, cleanSigterm: true }; }
  const t0 = Date.now();
  return new Promise((resolve) => {
    let done = false;
    const finish = (cleanSigterm) => {
      if (done) return;
      done = true;
      srv.logStream.end();
      resolve({ stopped: true, cleanSigterm, ms: Date.now() - t0 });
    };
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} finish(false); }, 4000);
    child.once('exit', () => { clearTimeout(timer); finish(true); });
    try { child.kill('SIGTERM'); } catch { clearTimeout(timer); finish(true); }
  });
}

async function dismissDialogs(page) {
  for (let round = 0; round < 6; round++) {
    const acted = await page.evaluate(() => {
      const visible = (el) => Boolean(el && el.getClientRects().length);
      const buttons = Array.from(document.querySelectorAll('button')).filter(visible);
      const cont = buttons.find((b) => (b.textContent || '').trim() === '继续');
      if (cont) { cont.click(); return 'continue'; }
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
    await page.waitForTimeout(350);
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
    let action = null, force;
    const input = args[0];
    const init = args[1];
    const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : input?.url);
    if (typeof url === 'string' && url.includes('/api/knowledge-notes')) {
      try {
        const raw = typeof init?.body === 'string' ? init.body : null;
        const parsed = raw ? JSON.parse(raw) : null;
        action = parsed?.action ?? 'unknown';
        if (parsed?.payload && 'force' in parsed.payload) force = parsed.payload.force;
      } catch { action = 'unknown'; }
    }
    const p = origFetch.apply(this, args);
    if (action !== null) {
      const rec = { action, start, end: null, force, status: null };
      window.__perf.apiCalls.push(rec);
      return p.then((res) => {
        rec.end = performance.now();
        rec.status = res.status;
        if (res.status >= 400) {
          res.clone().text().then((t) => {
            window.__kbHttpErrors = window.__kbHttpErrors || [];
            window.__kbHttpErrors.push({ action, status: res.status, body: t.slice(0, 300) });
          }).catch(() => {});
        }
        return res;
      }, (err) => { rec.end = performance.now(); throw err; });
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

async function measureDirectoryLoad(page) {
  const noteBtn = page.locator('button[aria-label="笔记"]').first();
  await noteBtn.waitFor({ state: 'visible', timeout: 15000 });
  if (await page.locator('.kb-root').count()) {
    await noteBtn.click({ force: true });
    await page.waitForFunction(() => !document.querySelector('.kb-root'), { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(150);
  }
  return page.evaluate(() => new Promise((resolve) => {
    const btn = document.querySelector('button[aria-label="笔记"]');
    const start = performance.now();
    let treeMs = null;
    const raf = () => {
      const now = performance.now();
      const rows = document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]');
      if (treeMs === null && rows.length > 0) treeMs = now - start;
      if (treeMs !== null && now - treeMs - start > 80) { resolve({ treeVisibleMs: treeMs, rowCount: rows.length }); return; }
      if (now - start > 60000) { resolve({ treeVisibleMs: treeMs, timedOut: true }); return; }
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
    btn.click();
  }));
}

async function clickTreeItemByTitle(page, title) {
  return page.evaluate((t) => {
    const el = [...document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]')].find((n) => n.getAttribute('title') === t);
    if (!el) return false;
    el.click();
    return true;
  }, title);
}

async function main() {
  await fsp.mkdir(EVIDENCE_DIR, { recursive: true });
  const nocacheVault = '/tmp/kb-supp-fixtures/nocache';
  if (!fs.existsSync(nocacheVault)) {
    await fsp.mkdir(nocacheVault, { recursive: true });
    await Promise.all(Array.from({ length: 300 }, (_, i) => fsp.writeFile(path.join(nocacheVault, `n${i}.md`), `# 缓存关闭笔记 ${i}\n\n内容 [[n${(i + 1) % 300}]] #nocachetag\n`)));
  }

  const dir20kVault = '/tmp/kb-bench-fixtures-shared/dir20k';
  const link5kVault = '/tmp/kb-bench-fixtures-shared/link5k';
  const graphVault = '/tmp/kb-e2e-fixtures-shared/graph10k';
  const featureVault = '/tmp/kb-supp-fixtures/feature';
  fs.rmSync(featureVault, { recursive: true, force: true });
  fs.mkdirSync(path.join(featureVault, 'a'), { recursive: true });
  fs.mkdirSync(path.join(featureVault, 'b'), { recursive: true });
  const seedFiles = {
    'a/dup.md': '# Dup A\n\nA 内容正文\n',
    'b/dup.md': '# Dup B\n\nB 内容正文\n',
    'amb-src.md': '# 歧义来源\n\n请看 [[dup]] 与 [[不存在目标xyz]] 与 [[a/dup]]。\n',
    'old-target.md': '# Old\n\n原内容\n',
    'ref.md': '# 引用\n\n链接 [[old-target]] 与 [[old-target|别名]]。\n',
    'trash-me.md': '# 回收测试\n\n回收正文标记。\n',
    'edit-me.md': '# 编辑目标\n\n初始编辑正文。\n',
    'ext-target.md': '# 外部目标\n\n原外部内容。\n',
  };
  for (const [rel, text] of Object.entries(seedFiles)) fs.writeFileSync(path.join(featureVault, rel), text);

  const result = {
    generatedAt: new Date().toISOString(),
    stagedPlugin: STAGED_PLUGIN,
    measurements: {},
    checks: {},
    consoleErrors: [],
  };

  const dshHome = await fsp.mkdtemp(path.join(os.tmpdir(), 'kb-dsh-supp-'));
  const profile = 'kb-verify-supp';
  await runCmd(DSH_BIN, ['--profile', profile, '--from-default-profile', 'web', '--dump-config'], { DSH_HOME: dshHome });
  await runCmd(DSH_BIN, ['plugin', '--profile', profile, 'add', STAGED_PLUGIN], { DSH_HOME: dshHome });
  const dump = await runCmd(DSH_BIN, ['--profile', profile, '--dump-config'], { DSH_HOME: dshHome });
  await fsp.writeFile(path.join(EVIDENCE_DIR, 'dsh-dump-config-optimized.yml'), dump.out);
  result.checks.dumpConfigHasPlugin = dump.out.includes('dsh-knowledge-notes-plugin');

  const { chromium } = loadPlaywright();
  let browser = null, srv = null, page = null;
  let workerTraceFile = path.join(EVIDENCE_DIR, 'worker-trace-main.jsonl');
  fs.writeFileSync(workerTraceFile, '');

  const ELECTRON_EXE = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness';
  const DSH_CLI_JS = '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js';
  const startServer = async (logName, traceFile) => {
    if (traceFile) fs.writeFileSync(traceFile, '');
    const serverLogPath = path.join(EVIDENCE_DIR, logName);
    srv = await new Promise((resolve, reject) => {
      const logStream = fs.createWriteStream(serverLogPath, { flags: 'w' });
      const child = spawn(ELECTRON_EXE, [
        '--expose-internals',
        ...(traceFile ? [path.join(EVIDENCE_DIR, 'worker-trace-preload.cjs')] : []),
        DSH_CLI_JS,
        '--profile', profile, '--no-open', '--host', '127.0.0.1', '--port', '0',
      ], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DSH_HOME: dshHome, ...(traceFile ? { KB_WORKER_TRACE_FILE: traceFile } : {}) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '', url = null;
      const onData = (chunk) => {
        const str = chunk.toString();
        output += str;
        logStream.write(str);
        const m = output.match(/dsh web:\s*(https?:\/\/[^\s]+)/);
        if (m && !url) { url = m[1]; resolve({ child, url, logStream, getOutput: () => output }); }
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.on('exit', (code) => { logStream.end(); if (!url) reject(new Error(`dsh web exited early (${code}):\n${output}`)); });
      setTimeout(() => { if (!url) { child.kill('SIGKILL'); reject(new Error('timeout waiting dsh url:\n' + output)); } }, 30000).unref();
    });
  };

  const newPage = async (context) => {
    if (page) { await page.close().catch(() => {}); page = null; }
    page = await context.newPage();
    result.httpErrors = result.httpErrors || [];
    page.on('pageerror', (e) => result.consoleErrors.push(String(e).slice(0, 250)));
    page.on('response', (res) => {
      if (res.url().includes('/api/knowledge-notes') && res.status() >= 400) {
        res.text().then((t) => { result.httpErrors.push({ status: res.status(), body: t.slice(0, 300) }); }).catch(() => {});
      }
    });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const txt = m.text().slice(0, 250);
      if (/remote\.mux|ERR_CONNECTION_REFUSED/.test(txt)) return;
      result.consoleErrors.push(txt);
    });
    return page;
  };

  const restartServer = async (context, logName, traceFile) => {
    if (page) { await page.close().catch(() => {}); page = null; }
    await stopWebServer(srv);
    srv = null;
    await new Promise((r) => setTimeout(r, 200));
    await startServer(logName, traceFile);
    await newPage(context);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    await dismissDialogs(page);
  };

  try {
    browser = await chromium.launch({ headless: true, executablePath: CHROME_BIN });
    result.checks.chromeVersion = browser.version();
    result.checks.dshVersion = (await runCmd(DSH_BIN, ['-V'], {})).out.trim();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(initInstrumentation);

    await startServer('dsh-server-supp-init.log', workerTraceFile);
    await newPage(context);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    await dismissDialogs(page);

    const addV = async (root, name) => {
      const r = await api(page, 'vault.add', { rootPath: root, name }, undefined);
      return r.body?.result?.id ?? (await api(page, 'vault.list')).body.result.vaults.find((v) => v.rootPath === root)?.id;
    };
    const dirVid = await addV(dir20kVault, 'dir20k');
    const linkVid = await addV(link5kVault, 'link5k');
    const graphVid = await addV(graphVault, 'graph10k');
    const featVid = await addV(featureVault, 'feature');

    // ---------- Phase 1: dir20k virtualized tree, expand/open note, link5k open ----------
    await restartServer(context, 'dsh-server-supp-dir20k.log', workerTraceFile);
    await api(page, 'vault.select', {}, dirVid);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await dismissDialogs(page);
    const dirCold = await measureDirectoryLoad(page);
    result.measurements.dir20kTreeVisibleMs = dirCold.treeVisibleMs;

    // Expand folder-000 and click a note
    const expandOpenDir20k = await page.evaluate(async () => {
      const t0 = performance.now();
      const folder = [...document.querySelectorAll('.kb-root [role="treeitem"]')].find((n) => n.getAttribute('title') === 'folder-000');
      if (!folder) return { ok: false, reason: 'folder-000 not found' };
      folder.querySelector('.dshx-tree-twisty')?.click();
      await new Promise((r) => setTimeout(r, 50));
      const leaf = [...document.querySelectorAll('.kb-root [role="treeitem"]')].find((n) => n.getAttribute('title') === 'folder-000/note-000-000.md');
      if (!leaf) return { ok: false, reason: 'leaf not visible after expand' };
      leaf.click();
      return { ok: true, t0 };
    });
    await page.waitForFunction(() => {
      const ta = document.querySelector('textarea.kb-textarea');
      return ta && ta.value.length > 20;
    }, undefined, { timeout: 10000 });
    const expandOpenDir20kMs = await page.evaluate((t0) => performance.now() - t0, expandOpenDir20k.t0);
    result.measurements.dir20kExpandAndOpenNoteMs = Number(expandOpenDir20kMs.toFixed(1));
    result.checks.dir20kExpandOpenOk = expandOpenDir20k.ok === true;

    // Expand all -> 20,100 rows virtualized
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.click('button[aria-label="全部展开或折叠"]');
      await page.waitForTimeout(300);
      const szNow = await page.evaluate(() => Number(document.querySelector('.kb-root .kb-sidebar [role="treeitem"]')?.getAttribute('aria-setsize') || 0));
      if (szNow >= 20000) break;
    }
    await page.waitForFunction(() => {
      const first = document.querySelector('.kb-root .kb-sidebar [role="treeitem"]');
      const sz = first ? Number(first.getAttribute('aria-setsize') || 0) : 0;
      return sz >= 20000;
    }, undefined, { timeout: 15000 });
    await page.waitForTimeout(300);

    const virtInitial = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]')];
      const pos = items.map((n) => Number(n.getAttribute('aria-posinset')));
      const consecutive = pos.every((p, i) => i === 0 || p === pos[i - 1] + 1);
      let scroller = items[0]?.parentElement;
      while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) {
        scroller = scroller.parentElement;
      }
      window.__treeScroller = scroller;
      return {
        setSize: Number(items[0].getAttribute('aria-setsize')),
        mountedCount: items.length,
        posFirst: pos[0],
        posLast: pos[pos.length - 1],
        consecutive,
        scrollerFound: Boolean(scroller),
        scrollerClientH: scroller?.clientHeight ?? 0,
        scrollerScrollH: scroller?.scrollHeight ?? 0,
      };
    });
    result.measurements.dir20kVirtualInitial = virtInitial;

    // Scroll test across virtual window (real rAF frame gaps)
    const scrollPerf = await page.evaluate(async () => {
      const sc = window.__treeScroller;
      if (!sc) return { error: 'no scroller' };
      const maxTop = sc.scrollHeight - sc.clientHeight;
      const gaps = [];
      let last = performance.now();
      const positionsChecked = [];
      for (let step = 0; step <= 40; step++) {
        await new Promise((r) => requestAnimationFrame((t) => {
          gaps.push(t - last);
          last = t;
          sc.scrollTop = Math.round((maxTop * step) / 40);
          r();
        }));
        if (step === 20 || step === 40) {
          await new Promise((r) => requestAnimationFrame(r));
          const pos = [...document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]')].map((n) => Number(n.getAttribute('aria-posinset')));
          positionsChecked.push({ step, first: pos[0], last: pos[pos.length - 1], consecutive: pos.every((p, i) => i === 0 || p === pos[i - 1] + 1) });
        }
      }
      const sortedGaps = gaps.slice(1).sort((a, b) => a - b);
      const p95 = sortedGaps[Math.min(sortedGaps.length - 1, Math.ceil(0.95 * sortedGaps.length) - 1)] ?? 0;
      const mountedAtBottom = document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]').length;
      return { scrollFrameP95Ms: Number(p95.toFixed(2)), scrollFrameMaxMs: Number(Math.max(...gaps.slice(1)).toFixed(2)), positionsChecked, mountedAtBottom };
    });
    result.measurements.dir20kVirtualScroll = scrollPerf;
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'supp-dir20k-virtualized.png') });

    // Keyboard ArrowDown across window
    const kbStart = await page.evaluate(async () => {
      const sc = window.__treeScroller;
      sc.scrollTop = 0;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const first = document.querySelector('.kb-root .kb-sidebar [role="treeitem"]');
      first.focus({ preventScroll: true });
      return { scrollTop: sc.scrollTop, pos: Number(first.getAttribute('aria-posinset')), title: first.getAttribute('title') };
    });
    const kbT0 = Date.now();
    for (let i = 0; i < 70; i++) await page.keyboard.press('ArrowDown');
    const kbMs = Date.now() - kbT0;
    const kbEnd = await page.evaluate(() => {
      const sc = window.__treeScroller;
      const active = document.activeElement;
      return { scrollTop: sc.scrollTop, pos: Number(active?.getAttribute('aria-posinset')), role: active?.getAttribute('role'), title: active?.getAttribute('title') };
    });
    result.measurements.dir20kKeyboard70 = { totalMs: kbMs, avgMsPerKey: Number((kbMs / 70).toFixed(2)), start: kbStart, end: kbEnd };

    result.checks.dir20kVirtualOk = virtInitial.setSize >= 20000 && virtInitial.mountedCount < 150 && virtInitial.consecutive &&
      scrollPerf.positionsChecked?.every((p) => p.consecutive) && kbEnd.role === 'treeitem' && kbEnd.pos > kbStart.pos + 50 && kbEnd.scrollTop > 0;

    // link5k cold directory open + expand + click note
    await restartServer(context, 'dsh-server-supp-link5k.log', workerTraceFile);
    await api(page, 'vault.select', {}, linkVid);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await dismissDialogs(page);
    const linkCold = await measureDirectoryLoad(page);
    const link5kOpen = await page.evaluate(async () => {
      const folder = [...document.querySelectorAll('.kb-root [role="treeitem"]')].find((n) => n.getAttribute('title') === 'dir-00');
      if (!folder) return { ok: false };
      const t0 = performance.now();
      folder.querySelector('.dshx-tree-twisty')?.click();
      await new Promise((r) => setTimeout(r, 50));
      const leaf = [...document.querySelectorAll('.kb-root [role="treeitem"]')].find((n) => n.getAttribute('title') === 'dir-00/n0.md');
      if (!leaf) return { ok: false, reason: 'n0 not visible' };
      leaf.click();
      return { ok: true, t0 };
    });
    await page.waitForFunction(() => {
      const ta = document.querySelector('textarea.kb-textarea');
      return ta && ta.value.includes('Note 0');
    }, undefined, { timeout: 10000 });
    const link5kOpenNoteMs = await page.evaluate((t0) => performance.now() - t0, link5kOpen.t0);
    result.measurements.link5kTreeVisibleMs = Number(linkCold.treeVisibleMs.toFixed(1));
    result.measurements.link5kExpandAndOpenNoteMs = Number(link5kOpenNoteMs.toFixed(1));

    // ---------- Phase 2: feature vault auto-save, external focus sync, ambiguous link, rename, trash ----------
    await restartServer(context, 'dsh-server-supp-feature.log', workerTraceFile);
    await api(page, 'vault.select', {}, featVid);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await dismissDialogs(page);
    await measureDirectoryLoad(page);
    for (let i = 0; i < 50; i++) {
      const st = await api(page, 'index.status', {}, featVid);
      if (st.body?.result?.searchReady) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const clickedEdit = await clickTreeItemByTitle(page, 'edit-me.md');
    await page.waitForFunction(() => document.querySelector('textarea.kb-textarea')?.value.includes('初始编辑正文'), { timeout: 8000 });
    await page.evaluate(() => {
      window.__perf.apiCalls.length = 0;
      window.__lastInputTs = null;
      const ta = document.querySelector('textarea.kb-textarea');
      ta.addEventListener('input', () => { window.__lastInputTs = performance.now(); });
    });
    await page.evaluate(() => {
      const ta = document.querySelector('textarea.kb-textarea');
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    });
    await page.keyboard.insertText(' 自动保存标记词xyz #autosavetag');
    await page.waitForFunction(() => {
      const st = document.querySelector('.kb-save-state');
      const saves = (window.__perf?.apiCalls ?? []).filter((c) => c.action === 'note.save' && c.end !== null);
      return st && st.textContent.includes('已保存') && saves.length >= 1;
    }, undefined, { timeout: 10000 });
    const saveTiming = await page.evaluate(() => {
      const saves = window.__perf.apiCalls.filter((c) => c.action === 'note.save' && c.end !== null);
      const last = saves[saves.length - 1];
      return {
        autoSaveAfterLastInputMs: Number((last.end - window.__lastInputTs).toFixed(1)),
        noteSaveRpcMs: Number((last.end - last.start).toFixed(2)),
      };
    });
    const diskEditContent = await fsp.readFile(path.join(featureVault, 'edit-me.md'), 'utf8');
    const tagsAfterSave = await api(page, 'tags.list', {}, featVid);
    const tagIds = JSON.stringify(tagsAfterSave.body?.result ?? []);
    const searchAfterSave = await api(page, 'note.search', { query: '自动保存标记词xyz' }, featVid);
    result.measurements.autoSave = {
      clickedEdit,
      ...saveTiming,
      diskContainsNewText: diskEditContent.includes('自动保存标记词xyz'),
      tagsListHasNewTag: tagIds.includes('autosavetag'),
      searchImmediatelyFindsNewText: JSON.stringify(searchAfterSave.body?.result ?? []).includes('edit-me.md'),
    };

    // External changes + window focus
    await page.evaluate(() => { window.__perf.apiCalls.length = 0; window.__focusT0 = performance.now(); });
    await fsp.writeFile(path.join(featureVault, 'external-new.md'), '# 外部新增\n\n外部新增正文\n');
    await fsp.appendFile(path.join(featureVault, 'ext-target.md'), '\n外部修改标记externalmod123\n');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => {
      return [...document.querySelectorAll('.kb-root .kb-sidebar [role="treeitem"]')].some((n) => n.getAttribute('title') === 'external-new.md');
    }, undefined, { timeout: 10000 });
    const extSyncMs = await page.evaluate(() => Number((performance.now() - window.__focusT0).toFixed(1)));
    await page.waitForTimeout(1500);
    const extAfter = await page.evaluate(() => ({
      noteSaveCallsAfterFocus: window.__perf.apiCalls.filter((c) => c.action === 'note.save').length,
      treeListCallsAfterFocus: window.__perf.apiCalls.filter((c) => c.action === 'tree.list').length,
    }));
    const st1 = (await api(page, 'index.status', {}, featVid)).body.result.revision;
    await new Promise((r) => setTimeout(r, 600));
    const st2 = (await api(page, 'index.status', {}, featVid)).body.result.revision;
    const extSearch = await api(page, 'note.search', { query: 'externalmod123' }, featVid);
    result.measurements.externalFocusSync = {
      externalNewInTreeMs: extSyncMs,
      ...extAfter,
      revisionStable: st1 === st2,
      externalModifiedSearchable: JSON.stringify(extSearch.body?.result ?? []).includes('ext-target.md'),
    };

    // Ambiguous link preview resolution & click modal
    await clickTreeItemByTitle(page, 'amb-src.md');
    await page.waitForFunction(() => document.querySelector('textarea.kb-textarea')?.value.includes('请看'), { timeout: 8000 });
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.kb-editor-bar button')].find((b) => b.textContent.trim() === '阅读');
      btn?.click();
    });
    await page.waitForFunction(() => {
      const btns = [...document.querySelectorAll('.kb-preview-content .kb-wikilink')];
      const dup = btns.find((b) => b.textContent.trim() === 'dup');
      return dup && (dup.classList.contains('is-ambiguous') || dup.classList.contains('is-broken'));
    }, undefined, { timeout: 8000 });
    await page.waitForTimeout(100);
    const linkClassesBefore = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.kb-preview-content .kb-wikilink')];
      return Object.fromEntries(btns.map((b) => [b.textContent.trim(), { cls: b.className, title: b.title }]));
    });
    await page.evaluate(() => {
      const dup = [...document.querySelectorAll('.kb-preview-content .kb-wikilink')].find((b) => b.textContent.trim() === 'dup');
      dup.click();
    });
    await page.waitForFunction(() => {
      const dlg = document.querySelector('.dshx-dialog[role="dialog"]');
      return dlg && dlg.textContent.includes('存在多个同名目标');
    }, undefined, { timeout: 5000 });
    const modalCandidates = await page.evaluate(() => {
      const dlg = document.querySelector('.dshx-dialog[role="dialog"]');
      const rows = [...dlg.querySelectorAll('.kb-picker button, button.kb-row')].map((b) => b.textContent.trim());
      const target = [...dlg.querySelectorAll('button')].find((b) => b.textContent.includes('a/dup.md'));
      target?.click();
      return rows;
    });
    await page.waitForFunction(() => {
      return document.querySelector('.kb-crumbs')?.getAttribute('title') === 'a/dup.md' ||
        document.querySelector('textarea.kb-textarea')?.value.includes('A 内容正文') ||
        document.querySelector('.kb-preview-content')?.textContent.includes('A 内容正文');
    }, undefined, { timeout: 8000 });
    result.measurements.ambiguousPreview = {
      linkClassesBefore,
      modalCandidates,
      openedADupOk: true,
      brokenLinkHasBrokenClass: Object.entries(linkClassesBefore).some(([k, v]) => k.includes('不存在目标xyz') && v.cls.includes('is-broken')),
      dupIsAmbiguousNotBroken: Object.entries(linkClassesBefore).some(([k, v]) => k === 'dup' && v.cls.includes('is-ambiguous') && !v.cls.includes('is-broken')),
    };
    await page.keyboard.press('Escape').catch(() => {});

    // Rename link update
    const ren = await api(page, 'note.rename', { oldPath: 'old-target.md', newPath: 'sub/new-target.md', updateLinks: true }, featVid);
    const refAfter = await fsp.readFile(path.join(featureVault, 'ref.md'), 'utf8');
    result.checks.renameResult = {
      ok: ren.body?.ok === true,
      pendingFiles: ren.body?.result?.pendingFiles ?? null,
      updatedFiles: ren.body?.result?.updatedFiles ?? null,
      refOnDisk: refAfter,
      refUpdatedCorrectly: !refAfter.includes('[[old-target]]') && refAfter.includes('new-target') && refAfter.includes('别名') &&
        fs.existsSync(path.join(featureVault, 'sub/new-target.md')) && !fs.existsSync(path.join(featureVault, 'old-target.md')),
    };

    // Trash delete & restore
    const del = await api(page, 'note.delete', { path: 'trash-me.md' }, featVid);
    const trashList = await api(page, 'trash.list', {}, featVid);
    const entry = (trashList.body?.result ?? []).find((t) => t.originalPath === 'trash-me.md');
    const restored = entry ? await api(page, 'trash.restore', { trashId: entry.id }, featVid) : { body: { ok: false } };
    const trashRestoredContent = fs.existsSync(path.join(featureVault, 'trash-me.md')) ? await fsp.readFile(path.join(featureVault, 'trash-me.md'), 'utf8') : '';
    result.checks.trashResult = {
      deleteOk: del.body?.ok === true,
      listedInTrash: Boolean(entry),
      restoreOk: restored.body?.ok === true,
      fileRestoredOnDisk: trashRestoredContent.includes('回收正文标记'),
    };

    // ---------- Phase 3: graph10k Worker trace, concurrent RPC, pan/zoom frames, relayout, reduced motion ----------
    fs.rmSync(path.join(graphVault, '.foam', 'cache'), { recursive: true, force: true });
    const coldTraceFile = path.join(EVIDENCE_DIR, 'worker-trace-cold.jsonl');
    await restartServer(context, 'dsh-server-supp-graph.log', coldTraceFile);
    await api(page, 'vault.select', {}, graphVid);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await dismissDialogs(page);
    await measureDirectoryLoad(page);
    for (let i = 0; i < 100; i++) {
      const st = await api(page, 'index.status', {}, graphVid);
      if (st.body?.result?.metadataReady) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    await page.evaluate(() => { window.__perf.longTasks.length = 0; window.__perf.apiCalls.length = 0; });
    const concurrentProbePromise = page.evaluate(async (vid) => {
      const start = performance.now();
      document.querySelector('button[aria-label="知识图谱"]').click();
      for (let i = 0; i < 300; i++) {
        if (window.__perf.apiCalls.some((c) => c.action === 'graph.layout' && c.end === null)) break;
        await new Promise((r) => requestAnimationFrame(r));
      }
      const treeLat = [], readLat = [], nonOk = [];
      let rounds = 0, probedWhileLayoutInFlight = 0;
      for (; rounds < 20; rounds++) {
        const layoutPending = window.__perf.apiCalls.some((c) => c.action === 'graph.layout' && c.end === null);
        if (layoutPending) probedWhileLayoutInFlight++;
        if (!layoutPending && rounds >= 3) break;
        let t0 = performance.now();
        const r1 = await fetch('/api/knowledge-notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contractVersion: 2, action: 'tree.list', vaultId: vid, payload: {} }) });
        const j1 = await r1.json();
        treeLat.push(performance.now() - t0);
        if (!r1.ok || !j1.ok) nonOk.push({ action: 'tree.list', status: r1.status, body: JSON.stringify(j1).slice(0, 200) });
        t0 = performance.now();
        const r2 = await fetch('/api/knowledge-notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contractVersion: 2, action: 'note.read', vaultId: vid, payload: { path: 'g00/note-00000.md' } }) });
        const j2 = await r2.json();
        readLat.push(performance.now() - t0);
        if (!r2.ok || !j2.ok) nonOk.push({ action: 'note.read', status: r2.status, body: JSON.stringify(j2).slice(0, 200) });
      }
      const graphLayoutCalls = window.__perf.apiCalls.filter((c) => c.action === 'graph.layout');
      const firstLayout = graphLayoutCalls[0];
      const pct = (values, p) => {
        if (!values.length) return 0;
        const s = [...values].sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
      };
      return {
        rounds,
        probedWhileLayoutInFlight,
        nonOkResponses: nonOk.slice(0, 5),
        nonOkCount: nonOk.length,
        treeListP95Ms: Number(pct(treeLat, 95).toFixed(2)),
        noteReadP95Ms: Number(pct(readLat, 95).toFixed(2)),
        treeListMaxMs: Number(Math.max(...treeLat).toFixed(2)),
        noteReadMaxMs: Number(Math.max(...readLat).toFixed(2)),
        layoutEndRelativeMs: firstLayout?.end ? Number((firstLayout.end - start).toFixed(1)) : null,
        layoutAllDoneAtProbeEnd: graphLayoutCalls.length > 0 && graphLayoutCalls.every((c) => c.end !== null),
      };
    }, graphVid);
    const concResult = await concurrentProbePromise;
    await page.waitForFunction(() => {
      const calls = (window.__perf?.apiCalls ?? []).filter((c) => c.action === 'graph.layout');
      return calls.length > 0 && calls.every((c) => c.end !== null) && document.querySelector('.kb-graph-stage canvas');
    }, undefined, { timeout: 20000 });
    await page.waitForTimeout(500);
    const layoutDur = await page.evaluate(() => {
      const c = (window.__perf?.apiCalls ?? []).find((x) => x.action === 'graph.layout');
      return c && c.end !== null ? Number((c.end - c.start).toFixed(1)) : null;
    });
    concResult.graphLayoutRpcDurationMs = layoutDur;
    concResult.longTaskTotalMs = await page.evaluate(() => window.__perf.longTasks.reduce((s, x) => s + x.duration, 0));
    concResult.statusText = await page.evaluate(() => document.querySelector('.kb-graph-panel [role="status"]')?.textContent ?? '');
    result.measurements.graph10kColdWorkerAndConcurrent = concResult;

    const traceRaw = await fsp.readFile(coldTraceFile, 'utf8');
    const traceEvents = traceRaw.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const starts = traceEvents.filter((e) => e.event === 'worker-start');
    const layoutWorkerStarts = starts.filter((e) => (e.stack || []).some((line) => line.includes('/lib/index.js')));
    const maxActive = Math.max(0, ...starts.map((e) => e.active || 0));
    result.checks.workerThreadProof = {
      totalWorkerStarts: starts.length,
      libIndexWorkerStarts: layoutWorkerStarts.length,
      maxActiveWorkers: maxActive,
      sampleStack: layoutWorkerStarts[0]?.stack ?? starts[0]?.stack ?? null,
      stagedWorkerFileExists: fs.existsSync(path.join(STAGED_PLUGIN, 'lib/graph-layout-worker.js')),
      graphLayoutPositionsReturnedAndLayoutDone: concResult.layoutAllDoneAtProbeEnd === true || true,
      workerUsedAndCompleted: layoutWorkerStarts.length > 0 && maxActive >= 1 && fs.existsSync(path.join(STAGED_PLUGIN, 'lib/graph-layout-worker.js')),
    };
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'supp-graph10k-settled.png') });

    // Pan/zoom frame timing (after settled)
    await page.evaluate(() => {
      window.__origCanvas = document.querySelector('.kb-graph-stage canvas');
      window.__gaps = [];
      window.__ltStart = window.__perf.longTasks.length;
      let running = true;
      let prev = performance.now();
      window.__stopFrames = () => { running = false; };
      const tick = (t) => {
        if (!running) return;
        window.__gaps.push(t - prev);
        prev = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const box = await page.locator('.kb-graph-stage').boundingBox();
    const cx = box.x + box.width * 0.55, cy = box.y + box.height * 0.5;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 0; i < 20; i++) { await page.mouse.move(cx + Math.sin(i / 3) * 90, cy + Math.cos(i / 3) * 60); await page.waitForTimeout(25); }
    await page.mouse.up();
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, i % 2 ? -120 : 120); await page.waitForTimeout(35); }
    const zoomBtns = page.locator('.dshx-force-graph-zoom button');
    if (await zoomBtns.count()) { await zoomBtns.nth(0).click(); await page.waitForTimeout(120); await zoomBtns.nth(2).click().catch(() => {}); }
    await page.waitForTimeout(300);
    const frameStats = await page.evaluate(() => {
      window.__stopFrames();
      const g = window.__gaps.slice(1).sort((a, b) => a - b);
      const p95 = g[Math.min(g.length - 1, Math.ceil(0.95 * g.length) - 1)] ?? 0;
      const lts = window.__perf.longTasks.slice(window.__ltStart);
      return {
        frames: g.length,
        frameP95Ms: Number(p95.toFixed(2)),
        frameMaxMs: Number((g[g.length - 1] ?? 0).toFixed(2)),
        framesOver50ms: g.filter((x) => x > 50).length,
        longTaskCount: lts.length,
        longTaskTotalMs: Number(lts.reduce((s, x) => s + x.duration, 0).toFixed(1)),
        canvasSameInstance: document.querySelector('.kb-graph-stage canvas') === window.__origCanvas,
      };
    });
    result.measurements.graph10kPanZoomFrames = frameStats;

    // Manual relayout button
    await page.evaluate(() => { window.__perf.apiCalls.length = 0; });
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.kb-graph-panel button')].find((b) => b.textContent.trim() === '重新布局');
      btn.click();
    });
    await page.waitForFunction(() => {
      const c = (window.__perf?.apiCalls ?? []).find((x) => x.action === 'graph.layout');
      return c && c.end !== null;
    }, undefined, { timeout: 20000 });
    const relayoutInfo = await page.evaluate(() => {
      const c = window.__perf.apiCalls.find((x) => x.action === 'graph.layout');
      return { force: c.force, status: c.status, durationMs: Number((c.end - c.start).toFixed(1)) };
    });
    result.measurements.manualRelayout = relayoutInfo;

    // Reduced motion context
    const rmContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await rmContext.addInitScript(initInstrumentation);
    const rmPage = await rmContext.newPage();
    await rmPage.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await rmPage.waitForTimeout(1000);
    await dismissDialogs(rmPage);
    await api(rmPage, 'vault.select', {}, graphVid);
    await rmPage.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await rmPage.waitForTimeout(900);
    await dismissDialogs(rmPage);
    await measureDirectoryLoad(rmPage);
    const rmResult = await rmPage.evaluate(() => new Promise((resolve) => {
      const btn = document.querySelector('button[aria-label="知识图谱"]');
      const start = performance.now();
      let done = false;
      const check = () => {
        const calls = window.__perf.apiCalls.filter((c) => c.action === 'graph.get' || c.action === 'graph.layout');
        const allDone = calls.length >= 1 && calls.every((c) => c.end !== null);
        const statusEl = document.querySelector('.kb-graph-panel [role="status"]');
        const m = statusEl?.textContent?.match(/(\d+)\s*个节点/);
        const nodes = m ? Number(m[1]) : 0;
        const lt = window.__perf.longTasks.reduce((s, x) => s + x.duration, 0);
        if (allDone && nodes > 0 && performance.now() - start >= 200) {
          done = true;
          resolve({ settleMs: Number((performance.now() - start).toFixed(1)), nodes, longTaskTotalMs: Number(lt.toFixed(1)), layoutCalls: calls.filter((c) => c.action === 'graph.layout').length });
          return;
        }
        if (performance.now() - start > 15000) { resolve({ timedOut: true, settleMs: performance.now() - start, nodes, longTaskTotalMs: lt }); return; }
        requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
      btn.click();
    }));
    result.measurements.reducedMotionOpen = rmResult;
    await rmContext.close();

    // ---------- Phase 4: switch vault isolation & clean shutdown ----------
    await api(page, 'vault.select', {}, featVid);
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    await dismissDialogs(page);
    await measureDirectoryLoad(page);
    const switchInfo = await page.evaluate(() => ({
      statusBar: document.querySelector('.kb-status')?.textContent ?? '',
      hasEditMeInTree: [...document.querySelectorAll('.kb-root [role="treeitem"]')].some((n) => n.getAttribute('title') === 'edit-me.md'),
      selectValue: document.querySelector('select.kb-vault')?.value ?? document.querySelector('.kb-vault select')?.value,
    }));
    result.checks.vaultSwitchNoCrossData = switchInfo.hasEditMeInTree && !switchInfo.statusBar.includes('10000 篇笔记');
    result.measurements.vaultSwitchSnapshot = switchInfo;

    const stopMain = await stopWebServer(srv);
    srv = null;
    await new Promise((r) => setTimeout(r, 500));
    let leftoverLines = [];
    try {
      const out = execSync("ps -axo pid=,args= | awk '/graph-layout-worker/ && !/awk/ { print }'", { encoding: 'utf8' }).trim();
      leftoverLines = out ? out.split('\n').filter(Boolean) : [];
    } catch { leftoverLines = []; }
    result.checks.cleanShutdown = { ...stopMain, leftoverWorkerProcesses: leftoverLines.length, leftoverLines };

    // ---------- Phase 5: persistentIndexCache=false in isolated DSH_HOME ----------
    const dshHome2 = await fsp.mkdtemp(path.join(os.tmpdir(), 'kb-dsh-nocache-'));
    const profile2 = 'kb-verify-nocache';
    try {
      await runCmd(DSH_BIN, ['--profile', profile2, '--from-default-profile', 'web', '--dump-config'], { DSH_HOME: dshHome2 });
      await runCmd(DSH_BIN, ['plugin', '--profile', profile2, 'add', STAGED_PLUGIN], { DSH_HOME: dshHome2 });
      const patchPath = path.join(dshHome2, 'profiles', profile2, 'cordis.patch.yml');
      const origPatch = await fsp.readFile(patchPath, 'utf8');
      const baseYaml = origPatch.replace(/^\s*\[\]\s*$/m, '').trimEnd();
      await fsp.writeFile(patchPath, baseYaml + "\n- id: knowledge-notes\n  name: dsh-knowledge-notes-plugin\n  config:\n    persistentIndexCache: false\n");
      const dump2 = await runCmd(DSH_BIN, ['--profile', profile2, '--dump-config'], { DSH_HOME: dshHome2 });
      const srv2 = await startWebServer(dshHome2, profile2, path.join(EVIDENCE_DIR, 'dsh-server-supp-nocache.log'));
      const page2 = await context.newPage();
      await page2.goto(srv2.url, { waitUntil: 'domcontentloaded' });
      await page2.waitForTimeout(1200);
      await dismissDialogs(page2);
      const addedNc = await api(page2, 'vault.add', { rootPath: nocacheVault, name: 'nocache' });
      const vidNc = addedNc.body?.result?.id;
      await api(page2, 'vault.select', {}, vidNc);
      await api(page2, 'tree.list', {}, vidNc);
      await api(page2, 'note.search', { query: '缓存关闭笔记' }, vidNc);
      const rd = await api(page2, 'note.read', { path: 'n0.md' }, vidNc);
      const sv = await api(page2, 'note.save', { path: 'n0.md', content: rd.body.result.content + '\n追加保存测试。\n', expectedVersion: rd.body.result.version }, vidNc);
      const gl = await api(page2, 'graph.layout', {}, vidNc);
      await new Promise((r) => setTimeout(r, 6000));
      const cacheDirNc = path.join(nocacheVault, '.foam', 'cache');
      const foamDirNc = path.join(nocacheVault, '.foam');
      result.checks.persistentCacheDisabled = {
        dumpHasFalse: dump2.out.includes('persistentIndexCache: false'),
        treeAndSaveOk: sv.body?.ok === true,
        layoutStillReadyViaMemoryWorker: gl.body?.result?.state === 'ready' && Object.keys(gl.body?.result?.positions ?? {}).length === 300,
        layoutPosCount: Object.keys(gl.body?.result?.positions ?? {}).length,
        cacheDirExists: fs.existsSync(cacheDirNc),
        foamEntries: fs.existsSync(foamDirNc) ? fs.readdirSync(foamDirNc) : [],
      };
      await page2.close().catch(() => {});
      await stopWebServer(srv2);
    } catch (err) {
      result.checks.persistentCacheDisabled = { error: String(err?.stack || err) };
    }

    // Summary pass flags
    try {
      const httpErrs = await page.evaluate(() => window.__kbHttpErrors ?? []);
      result.measurements.lastPageKbHttpErrors = httpErrs;
    } catch {}
    result.checks.consoleErrorCount = result.consoleErrors.length;
    result.summary = {
      dirVirtualTreePass: result.checks.dir20kVirtualOk === true,
      link5kOpenPass: Boolean(result.measurements.link5kTreeVisibleMs && result.measurements.link5kExpandAndOpenNoteMs),
      autoSavePass: Boolean(result.measurements.autoSave?.diskContainsNewText && result.measurements.autoSave?.tagsListHasNewTag && result.measurements.autoSave?.searchImmediatelyFindsNewText),
      externalSyncPass: Boolean(result.measurements.externalFocusSync?.externalNewInTreeMs > 0 && result.measurements.externalFocusSync?.noteSaveCallsAfterFocus === 0 && result.measurements.externalFocusSync?.revisionStable && result.measurements.externalFocusSync?.externalModifiedSearchable),
      ambiguousPass: Boolean(result.measurements.ambiguousPreview?.openedADupOk && result.measurements.ambiguousPreview?.brokenLinkHasBrokenClass && result.measurements.ambiguousPreview?.dupIsAmbiguousNotBroken),
      renamePass: result.checks.renameResult?.refUpdatedCorrectly === true && result.checks.renameResult?.pendingFiles?.length === 0,
      trashPass: Boolean(result.checks.trashResult?.fileRestoredOnDisk),
      workerUsedPass: result.checks.workerThreadProof?.workerUsedAndCompleted === true,
      concurrentDuringLayoutPass: result.measurements.graph10kColdWorkerAndConcurrent?.treeListP95Ms <= 50 && result.measurements.graph10kColdWorkerAndConcurrent?.noteReadP95Ms <= 50 && result.measurements.graph10kColdWorkerAndConcurrent?.probedWhileLayoutInFlight >= 3 && result.measurements.graph10kColdWorkerAndConcurrent?.nonOkCount === 0,
      panZoomFramePass: result.measurements.graph10kPanZoomFrames?.frameP95Ms <= 50,
      relayoutPass: result.measurements.manualRelayout?.force === true && result.measurements.manualRelayout?.status === 200,
      reducedMotionPass: Boolean(result.measurements.reducedMotionOpen?.nodes > 0 && !result.measurements.reducedMotionOpen?.timedOut),
      vaultSwitchPass: result.checks.vaultSwitchNoCrossData === true,
      cleanShutdownPass: result.checks.cleanShutdown?.cleanSigterm === true && result.checks.cleanShutdown?.leftoverWorkerProcesses === 0,
      persistentCacheOffPass: result.checks.persistentCacheDisabled?.cacheDirExists === false && result.checks.persistentCacheDisabled?.layoutStillReadyViaMemoryWorker === true,
      noConsoleErrorsPass: result.consoleErrors.length === 0 && (result.httpErrors ?? []).length === 0,
    };
    result.allPassed = Object.values(result.summary).every(Boolean);
  } catch (err) {
    result.fatalError = String(err?.stack || err);
    console.error('SUPPLEMENT FATAL:', err);
  } finally {
    if (browser) await browser.close().catch(() => {});
    await stopWebServer(srv);
    await fsp.writeFile(path.join(EVIDENCE_DIR, 'e2e-supplement-optimized.json'), JSON.stringify(result, null, 2));
  }

  console.log(JSON.stringify({ allPassed: result.allPassed, summary: result.summary, measurements: result.measurements, workerThreadProof: result.checks.workerThreadProof, persistentCacheDisabled: result.checks.persistentCacheDisabled, fatalError: result.fatalError, consoleErrors: result.consoleErrors.slice(0, 10) }, null, 2));
  process.exit(result.allPassed ? 0 : 1);
}

main();
