import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  COMPOSITE_ALIASES_FILE,
  COMPOSITE_RAW_SOURCE,
  buildCompositeModelLeaderboardsSnapshot,
  extractEffortTier,
  normalizeSeries,
} from '../scripts/composite-leaderboards.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

test('packaged model-leaderboards.json is schemaVersion 2 with 4 sources and 6 AA-style boards', async () => {
  const snap = JSON.parse(await readFile(join(root, 'src/data/model-leaderboards.json'), 'utf8'));
  assert.equal(snap.schemaVersion, 2);
  assert.equal(snap.distributionMode, 'local-personal-only');
  assert.equal(snap.artificialAnalysisIncluded, true);
  assert.equal(snap.sources.length, 4);
  assert.deepEqual(
    snap.sources.map((s) => s.id),
    ['aa', 'lmarena', 'openrouter', 'github'],
  );
  // Must not include Hugging Face sources
  for (const s of snap.sources) {
    assert.ok(!s.name.includes('Hugging Face'), 'Hugging Face must not appear in sources');
  }
  assert.deepEqual(
    snap.boards.map((b) => b.id),
    ['intelligence', 'coding', 'agentic', 'cost', 'speed', 'context'],
  );
  const intel = snap.boards.find((b) => b.id === 'intelligence');
  assert.ok(intel.mainCount >= 30, 'intelligence main board should have at least 30 models');
  // Every main board entry in capability boards must have >= 2 sources or hit AA
  for (const b of snap.boards.filter((x) => x.capabilityBoard)) {
    for (const e of b.entries.filter((x) => !x.lowCoverage)) {
      assert.ok(
        e.coverageCount >= 2 || Boolean(e.sourcesDetail.aa),
        `${b.id} main entry ${e.model} must satisfy coverage threshold`,
      );
    }
  }
});

test('extractEffortTier isolates reasoning tiers without misclassifying Qwen4 Max or MiniMax', () => {
  assert.equal(extractEffortTier('GPT-6.3 Astra (Max)'), 'max');
  assert.equal(extractEffortTier('GPT-6.3 Astra (Low)'), 'low');
  assert.equal(extractEffortTier('Gemini 4 Neon Xhigh'), 'xhigh');
  assert.equal(extractEffortTier('Nemotron 3 Nano (non-reasoning)'), 'non-reasoning');
  assert.equal(extractEffortTier('Qwen4 Max'), 'default');
  assert.equal(extractEffortTier('MiniMax-M4 Max'), 'max');
});

test('normalizeSeries maps higher-is-better and lower-is-better onto 0..100 cleanly', () => {
  const m = new Map([['a', 10], ['b', 50], ['c', 100]]);
  const hi = normalizeSeries(m);
  assert.ok(hi.get('c') > hi.get('b') && hi.get('b') > hi.get('a'));
  assert.ok(hi.get('a') >= 0 && hi.get('c') <= 100);

  const cost = new Map([['cheap', 0.1], ['mid', 2.0], ['exp', 20.0], ['free', 0]]);
  const lo = normalizeSeries(cost, { log: true, lowerIsBetter: true, eps: 0.01 });
  assert.equal(lo.get('free'), 100);
  assert.ok(lo.get('cheap') > lo.get('mid') && lo.get('mid') > lo.get('exp'));
});

test('missing source weight renormalization and low-coverage gating work deterministically', async () => {
  const aliases = JSON.parse(await readFile(join(root, COMPOSITE_ALIASES_FILE), 'utf8'));
  const synthetic = {
    snapshotDate: '2026-12-27',
    capturedAt: '2026-12-27T12:00:00.000Z',
    distributionMode: 'local-personal-only',
    artificialAnalysisIncluded: true,
    artificialAnalysis: {
      updatedAt: '2026-12-27',
      models: [
        { model: 'Alpha Pro Max', slug: 'alpha-pro', vendorHint: 'OpenAI', intelligenceIndex: 60, costPerTaskUsd: 5.0, timePerTaskMin: 12, ttftSec: 20, contextWindow: 1000000, openWeights: false, releaseDate: '2026-12-10' },
        { model: 'Beta Open', slug: 'beta-open', vendorHint: 'DeepSeek', intelligenceIndex: 45, costPerTaskUsd: 1.0, timePerTaskMin: 8, ttftSec: 10, contextWindow: 256000, openWeights: true, releaseDate: '2026-11-20' },
      ],
    },
    openRouterCatalog: [],
    lmarenaRows: [
      { source: 'LMArena', board_id: 'arena-text', model: 'Alpha Pro (Max)', organization: 'openai', value: '1600' },
    ],
    openrouterRankRows: [
      { source: 'OpenRouter', board_id: 'or-text-week', model: 'Alpha Pro (Max)', organization: 'openai', value: '900000000' },
      { source: 'OpenRouter', board_id: 'or-text-week', model: 'Solo Noise Model', organization: 'other', value: '500000000' },
    ],
    githubRows: [],
  };
  const snap = buildCompositeModelLeaderboardsSnapshot(synthetic, aliases);
  const intel = snap.boards.find((b) => b.id === 'intelligence');
  const alpha = intel.entries.find((e) => e.model === 'Alpha Pro Max');
  assert.equal(alpha.coverageCount, 3);
  assert.equal(alpha.lowCoverage, false);
  // Missing github (0.15) -> remaining 0.45 + 0.30 + 0.10 = 0.85 -> sum of effectiveWeight == 1
  const effSum = Object.values(alpha.sourcesDetail).reduce((acc, s) => acc + s.effectiveWeight, 0);
  assert.ok(Math.abs(effSum - 1) < 0.01, `renormalized weights must sum to 1, got ${effSum}`);

  const solo = intel.entries.find((e) => e.model === 'Solo Noise Model');
  assert.equal(solo.coverageCount, 1);
  assert.equal(solo.lowCoverage, true, 'single non-AA source must be marked lowCoverage');
});

test('public-three-source mode excludes Artificial Analysis cleanly', async () => {
  const raw = JSON.parse(await readFile(join(root, '..', COMPOSITE_RAW_SOURCE), 'utf8'));
  const aliases = JSON.parse(await readFile(join(root, COMPOSITE_ALIASES_FILE), 'utf8'));
  const pub = buildCompositeModelLeaderboardsSnapshot(raw, aliases, {
    distributionMode: 'public-three-source',
    includeArtificialAnalysis: false,
  });
  assert.equal(pub.artificialAnalysisIncluded, false);
  assert.equal(pub.sources.find((s) => s.id === 'aa').status, 'excluded');
  assert.ok(pub.artificialAnalysisNotice.includes('3 源'));
});

test('cost board does not mix AA costPerTaskUsd with OpenRouter $/M or rank missing/zero costs', async () => {
  const snap = JSON.parse(await readFile(join(root, 'src/data/model-leaderboards.json'), 'utf8'));
  const cost = snap.boards.find((b) => b.id === 'cost');
  const main = cost.entries.filter((e) => !e.lowCoverage);
  assert.ok(main.length >= 30, 'cost main board should have at least 30 AA-priced models');
  let prev = -1;
  for (const e of main) {
    assert.ok(typeof e.costPerTaskUsd === 'number' && e.costPerTaskUsd >= 0, `${e.model} must have non-negative AA costPerTaskUsd`);
    assert.equal(e.displayValue, e.costPerTaskUsd, `${e.model} displayValue must equal AA costPerTaskUsd`);
    assert.ok(e.costPerTaskUsd >= prev, `cost main board must be sorted ascending: ${e.model}`);
    prev = e.costPerTaskUsd;
  }
  for (const freeName of ['North Mini Code', 'Command A+']) {
    const entry = main.find((e) => e.model === freeName);
    assert.ok(entry, `${freeName} with AA cost 0 must be in cost main board`);
    assert.equal(entry.costPerTaskUsd, 0);
    assert.equal(entry.sourcesDetail.aa.normalizedScore, 100);
  }
  const orOnly = cost.entries.filter((e) => e.lowCoverage);
  for (const e of orOnly) {
    assert.equal(e.costPerTaskUsd, null, `OpenRouter-only ${e.model} must have null costPerTaskUsd`);
    assert.equal(e.displayValue, null, `OpenRouter-only ${e.model} must not put $/M into displayValue`);
  }
});

test('speed board sorts strictly ascending by timePerTaskMin and no model has path-like or asterisk name', async () => {
  const snap = JSON.parse(await readFile(join(root, 'src/data/model-leaderboards.json'), 'utf8'));
  const speed = snap.boards.find((b) => b.id === 'speed');
  let prev = 0;
  for (const e of speed.entries) {
    assert.ok(typeof e.timePerTaskMin === 'number' && e.timePerTaskMin > 0, `${e.model} must have positive timePerTaskMin`);
    assert.ok(e.timePerTaskMin >= prev, `speed board must be sorted ascending by timePerTaskMin`);
    assert.equal(e.sourcesDetail.openrouter, undefined, `speed board must not attribute AA TTFT to OpenRouter (${e.model})`);
    assert.ok(e.sourcesDetail.aa_time?.sourceName.includes('Artificial Analysis'), 'aa_time must be attributed to Artificial Analysis');
    if (e.ttftSec != null) {
      assert.ok(e.sourcesDetail.aa_ttft?.sourceName.includes('Artificial Analysis'), 'aa_ttft must be attributed to Artificial Analysis');
    }
    prev = e.timePerTaskMin;
  }
  for (const b of snap.boards) {
    for (const e of b.entries) {
      assert.ok(!e.model.includes('/'), `model name must not be path-like: ${e.model}`);
      assert.ok(!/\*\s*$/.test(e.model), `model name must not end with asterisk: ${e.model}`);
    }
  }
});

test('invalid raw snapshot throws instead of silently producing broken data', () => {
  assert.throws(() => buildCompositeModelLeaderboardsSnapshot(null, { aliases: {} }));
});
