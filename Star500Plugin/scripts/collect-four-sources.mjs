import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..', '..');
const SNAPSHOT_DATE = '2026-12-27';
const AA_SHOT_DIR = join(repoRoot, 'docs', 'model-leaderboards', 'snapshots', `aa-${SNAPSHOT_DATE}`);
const OUT_JSON = join(repoRoot, 'docs', 'model-leaderboards', 'snapshots', `four-sources-${SNAPSHOT_DATE}.json`);

function findChromium() {
  const candidates = [
    '/Users/linkxzhou/Library/Caches/ms-playwright/chromium-1223/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Users/linkxzhou/Library/Caches/ms-playwright/chromium-1140/chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error('No Chromium executable found on Mac');
}

function parseNumber(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s || s === '--' || s === '-' || s.toLowerCase() === 'n/a') return null;
  const cleaned = s.replace(/[$,%\s,]/g, '');
  const m = cleaned.match(/^-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function parseContextTokens(raw) {
  if (raw == null) return null;
  const s = String(raw).trim().toLowerCase().replace(/,/g, '');
  const m = s.match(/([\d.]+)\s*([mk])?/);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  if (m[2] === 'm') return Math.round(val * 1_000_000);
  if (m[2] === 'k') return Math.round(val * 1_000);
  return Math.round(val);
}

async function scrapeArtificialAnalysis() {
  const pw = require('/Volumes/my/github/SimpleDSHPlugins/MulticaPlugin/node_modules/playwright');
  await mkdir(AA_SHOT_DIR, { recursive: true });
  const browser = await pw.chromium.launch({
    executablePath: findChromium(),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const screenshots = [];
  let models = [];
  const rscBySlug = new Map();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'en-US' });
    const page = await context.newPage();

    // 1. /leaderboards/models
    await page.goto('https://artificialanalysis.ai/leaderboards/models', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('table tbody tr', { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(2500);

    await page.screenshot({ path: join(AA_SHOT_DIR, 'aa-leaderboards-models-top.png'), fullPage: false });
    screenshots.push('docs/model-leaderboards/snapshots/aa-2026-12-27/aa-leaderboards-models-top.png');

    await page.evaluate(() => window.scrollTo(0, 700));
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(AA_SHOT_DIR, 'aa-leaderboards-models-table.png'), fullPage: false });
    screenshots.push('docs/model-leaderboards/snapshots/aa-2026-12-27/aa-leaderboards-models-table.png');

    const tableData = await page.evaluate(() => {
      const tables = Array.from(document.querySelectorAll('table'));
      let best = [];
      for (const table of tables) {
        const rows = Array.from(table.querySelectorAll('tbody tr')).map(tr => {
          const cells = Array.from(tr.querySelectorAll('td')).map(td => td.innerText.replace(/\s+/g, ' ').trim());
          const links = Array.from(tr.querySelectorAll('a')).map(a => ({ text: a.innerText.trim(), href: a.getAttribute('href') || '' }));
          const imgs = Array.from(tr.querySelectorAll('img')).map(img => img.getAttribute('alt') || '');
          return { cells, links, imgs };
        });
        if (rows.length > best.length) best = rows;
      }
      return best;
    });

    // 2. /models for screenshot + extracting RSC structured model metadata (open weights, speed, coding, agentic, releaseDate)
    await page.goto('https://artificialanalysis.ai/models', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: join(AA_SHOT_DIR, 'aa-models-overview.png'), fullPage: false });
    screenshots.push('docs/model-leaderboards/snapshots/aa-2026-12-27/aa-models-overview.png');

    const rscModels = await page.evaluate(() => {
      const scripts = Array.from(document.querySelectorAll('script')).map(s => s.textContent || '');
      const joined = scripts.join('\n').replace(/\\"/g, '"');
      const found = [];
      // Match JSON-like model objects containing slug and intelligence_index / coding_index / agentic_index / is_open_weights / output_tokens_per_second
      const slugRe = /"slug":"([a-z0-9-]+)"/g;
      let m;
      const seen = new Set();
      while ((m = slugRe.exec(joined)) !== null) {
        const slug = m[1];
        if (seen.has(slug)) continue;
        const win = joined.slice(Math.max(0, m.index - 200), Math.min(joined.length, m.index + 1600));
        if (!win.includes('intelligence') && !win.includes('open_weights') && !win.includes('tokens_per_second')) continue;
        seen.add(slug);
        const pickNum = (keys) => {
          for (const k of keys) {
            const re = new RegExp('"' + k + '":(-?\\d+(?:\\.\\d+)?)');
            const hit = win.match(re);
            if (hit) return Number(hit[1]);
          }
          return null;
        };
        const pickBool = (keys) => {
          for (const k of keys) {
            const re = new RegExp('"' + k + '":(true|false)');
            const hit = win.match(re);
            if (hit) return hit[1] === 'true';
          }
          return null;
        };
        const pickStr = (keys) => {
          for (const k of keys) {
            const re = new RegExp('"' + k + '":"([^"]+)"');
            const hit = win.match(re);
            if (hit) return hit[1];
          }
          return null;
        };
        found.push({
          slug,
          name: pickStr(['name', 'model_name']),
          openWeights: pickBool(['is_open_weights', 'open_weights', 'isOpenWeights', 'openWeights']),
          releaseDate: pickStr(['release_date', 'releaseDate', 'released_at']),
          codingIndex: pickNum(['coding_index', 'codingIndex', 'frontiercode', 'terminalbench_hard', 'engineering_index']),
          agenticIndex: pickNum(['agentic_index', 'agenticIndex', 'aa_briefcase', 'automationbench']),
          outputSpeedTokensPerSec: pickNum(['median_output_tokens_per_second', 'output_tokens_per_second', 'tokens_per_second']),
        });
      }
      return found;
    });

    for (const item of rscModels) {
      rscBySlug.set(item.slug, item);
    }

    for (const row of tableData) {
      const c = row.cells;
      if (c.length < 6) continue;
      const modelLink = row.links.find(l => l.href.startsWith('/models/') && !l.href.endsWith('/providers'));
      const rawName = (c[0] || '').replace(/\s+/g, ' ').trim();
      if (!rawName || rawName === 'Model') continue;
      const slug = modelLink ? modelLink.href.replace(/^\/models\//, '').replace(/\/.*$/, '') : '';
      const rsc = rscBySlug.get(slug) || {};
      const vendorHint = row.imgs.find(Boolean) || '';
      models.push({
        model: rawName,
        slug,
        vendorHint,
        intelligenceIndex: parseNumber(c[1]),
        costPerTaskUsd: parseNumber(c[2]),
        timePerTaskMin: parseNumber(c[3]),
        ttftSec: parseNumber(c[4]),
        contextWindow: parseContextTokens(c[5]),
        openWeights: typeof rsc.openWeights === 'boolean' ? rsc.openWeights : null,
        releaseDate: rsc.releaseDate || null,
        codingIndex: rsc.codingIndex ?? null,
        agenticIndex: rsc.agenticIndex ?? null,
        outputSpeedTokensPerSec: rsc.outputSpeedTokensPerSec ?? null,
        sourceUrl: modelLink ? 'https://artificialanalysis.ai' + modelLink.href : 'https://artificialanalysis.ai/leaderboards/models',
      });
    }
  } finally {
    await browser.close();
  }
  return {
    source: 'Artificial Analysis',
    url: 'https://artificialanalysis.ai/leaderboards/models',
    updatedAt: SNAPSHOT_DATE,
    method: 'playwright-render+screenshot+dom-extract',
    screenshots,
    rscMatchedCount: rscBySlug.size,
    count: models.length,
    models,
  };
}

async function fetchOpenRouterModels() {
  const res = await fetch('https://openrouter.ai/api/v1/models', {
    headers: { 'User-Agent': 'Star500Plugin-Local-Collector/1.0' },
  });
  if (!res.ok) throw new Error('OpenRouter /api/v1/models HTTP ' + res.status);
  const json = await res.json();
  const list = Array.isArray(json?.data) ? json.data : [];
  return list.map(m => {
    const promptUsdPerM = m.pricing?.prompt != null ? Number(m.pricing.prompt) * 1_000_000 : null;
    const completionUsdPerM = m.pricing?.completion != null ? Number(m.pricing.completion) * 1_000_000 : null;
    const blendedUsdPerM = (Number.isFinite(promptUsdPerM) && Number.isFinite(completionUsdPerM))
      ? Number(((promptUsdPerM * 3 + completionUsdPerM) / 4).toFixed(4))
      : null;
    return {
      id: m.id,
      name: m.name,
      created: typeof m.created === 'number' ? m.created : null,
      releaseDate: typeof m.created === 'number' ? new Date(m.created * 1000).toISOString().slice(0, 10) : null,
      contextWindow: typeof m.context_length === 'number' ? m.context_length : null,
      promptUsdPerM: Number.isFinite(promptUsdPerM) ? Number(promptUsdPerM.toFixed(4)) : null,
      completionUsdPerM: Number.isFinite(completionUsdPerM) ? Number(completionUsdPerM.toFixed(4)) : null,
      blendedUsdPerM,
    };
  });
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).filter(r => r.length >= headers.length).map(r => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const aa = await scrapeArtificialAnalysis();
console.log('AA scraped models:', aa.count, 'RSC matched:', aa.rscMatchedCount);
console.log('AA sample top 5:', JSON.stringify(aa.models.slice(0, 5), null, 2));
console.log('AA with openWeights:', aa.models.filter(m => m.openWeights !== null).length,
  'coding:', aa.models.filter(m => m.codingIndex !== null).length,
  'agentic:', aa.models.filter(m => m.agenticIndex !== null).length,
  'speed:', aa.models.filter(m => m.outputSpeedTokensPerSec !== null).length,
  'releaseDate:', aa.models.filter(m => m.releaseDate !== null).length);

const orCatalog = await fetchOpenRouterModels();
const csvText = await readFile(join(repoRoot, 'docs', 'model-leaderboards', 'model-leaderboards-2026-12-27.csv'), 'utf8');
const csvRows = parseCsv(csvText);
const lmarenaRows = csvRows.filter(r => r.source === 'LMArena');
const openrouterRankRows = csvRows.filter(r => r.source === 'OpenRouter');
const githubRows = csvRows.filter(r => r.source === 'GitHub 快照');

const out = {
  snapshotDate: SNAPSHOT_DATE,
  capturedAt: new Date().toISOString(),
  distributionMode: 'local-personal-only',
  artificialAnalysisIncluded: aa.count > 0,
  artificialAnalysis: aa,
  openRouterCatalogCount: orCatalog.length,
  openRouterCatalog: orCatalog,
  lmarenaRows,
  openrouterRankRows,
  githubRows,
};

await mkdir(dirname(OUT_JSON), { recursive: true });
await writeFile(OUT_JSON, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log('Saved raw 4-source snapshot to:', OUT_JSON);
