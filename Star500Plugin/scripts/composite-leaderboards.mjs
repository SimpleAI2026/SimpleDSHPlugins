import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const COMPOSITE_RAW_SOURCE = 'docs/model-leaderboards/snapshots/four-sources-2026-12-27.json';
export const COMPOSITE_ALIASES_FILE = 'scripts/model-aliases.json';
export const COMPOSITE_SNAPSHOT_DATE = '2026-12-27';

export const COMPOSITE_BOARD_DEFS = [
  {
    id: 'intelligence',
    title: '综合智能',
    subtitle: 'Intelligence',
    description: '对标 Artificial Analysis Intelligence Index，由四家来源综合加权计算。',
    direction: '越高越好',
    metricLabel: '综合智能分',
    unit: '分',
    capabilityBoard: true,
    weights: { aa: 0.45, lmarena: 0.30, github: 0.15, openrouter: 0.10 },
  },
  {
    id: 'coding',
    title: '编码与工程',
    subtitle: 'Coding & Engineering',
    description: '对标 AA Engineering / FrontierCode 与 LMArena Coding/WebDev、OpenRouter 编程任务综合加权。',
    direction: '越高越好',
    metricLabel: '综合编码分',
    unit: '分',
    capabilityBoard: true,
    weights: { aa: 0.45, lmarena: 0.30, openrouter: 0.15, github: 0.10 },
  },
  {
    id: 'agentic',
    title: '智能体',
    subtitle: 'Agentic',
    description: '对标 AA Agentic 评测、LMArena Agent 与 GitHub Agent 快照综合加权。',
    direction: '越高越好',
    metricLabel: '综合智能体分',
    unit: '分',
    capabilityBoard: true,
    weights: { aa: 0.45, lmarena: 0.30, github: 0.15, openrouter: 0.10 },
  },
  {
    id: 'cost',
    title: '成本与性价比',
    subtitle: 'Cost & Value',
    description: '按 Artificial Analysis 单任务成本（USD）升序排列（越低越好），缺失单任务成本不进入主榜；综合成本效率分结合 OpenRouter 混合单价（USD/M tokens）分别归一化后加权。',
    direction: '越低越好',
    metricLabel: '单任务成本',
    unit: 'USD',
    capabilityBoard: false,
    weights: { aa: 0.50, openrouter: 0.50 },
  },
  {
    id: 'speed',
    title: '速度与延迟',
    subtitle: 'Speed & Latency',
    description: '按 Artificial Analysis 任务耗时（min）升序排列（越低越好）；综合速度分仅使用 Artificial Analysis 任务耗时（60%）与首字延迟 TTFT（40%）加权（当前 OpenRouter 快照无延迟字段，缺测不按 0 计入）。',
    direction: '越低越好',
    metricLabel: '任务耗时',
    unit: '分钟',
    capabilityBoard: false,
    weights: { aa_time: 0.60, aa_ttft: 0.40 },
  },
  {
    id: 'context',
    title: '上下文与特性',
    subtitle: 'Context Window & Openness',
    description: '采用 AA 与 OpenRouter 交叉核验后的客观上下文窗口规格与开闭源属性，不做主观加权打分。',
    direction: '越高越好',
    metricLabel: '上下文窗口',
    unit: 'tokens',
    capabilityBoard: false,
    weights: { aa: 0.50, openrouter: 0.50 },
  },
];

const SOURCE_LABELS = {
  aa: 'Artificial Analysis',
  aa_time: 'Artificial Analysis（任务耗时）',
  aa_ttft: 'Artificial Analysis（首字延迟 TTFT）',
  lmarena: 'LMArena',
  openrouter: 'OpenRouter',
  github: 'GitHub 快照',
};

const EFFORT_PATTERNS = [
  { tier: 'non-reasoning', re: /\bnon[-\s]?reasoning\b/i },
  { tier: 'xhigh', re: /\bxhigh\b|\(xhigh\)/i },
  { tier: 'max', re: /\bmax\b|\(max\)/i },
  { tier: 'high', re: /\bhigh\b|\(high\)/i },
  { tier: 'medium', re: /\bmedium\b|\(medium\)/i },
  { tier: 'low', re: /\blow\b|\(low\)/i },
  { tier: 'minimal', re: /\bminimal\b|\(minimal\)/i },
];

export function extractEffortTier(rawName) {
  const s = String(rawName || '');
  // Don't treat "Qwen4 Max" or "MiniMax" as effort tier "max" when it's part of model family name
  const cleaned = s.replace(/\bminimax\b/gi, 'm_m').replace(/\bqwen\s*\d+(?:\.\d+)?\s*max\b/gi, 'qwen_m');
  for (const { tier, re } of EFFORT_PATTERNS) {
    if (re.test(cleaned)) return tier;
  }
  return 'default';
}

export function inferVendor(rawName, vendorHint = '') {
  const VENDOR_CANONICAL = {
    google: 'Google',
    mistralai: 'Mistral',
    tencent: 'Tencent',
    'z-ai': 'Z.AI',
    'z.ai': 'Z.AI',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    meta: 'Meta',
    nvidia: 'NVIDIA',
    qwen: 'Alibaba',
    subquadratic: 'Subquadratic',
  };
  const hint = String(vendorHint || '').trim();
  if (hint && hint !== 'Unknown') {
    return VENDOR_CANONICAL[hint.toLowerCase()] || hint;
  }
  const s = String(rawName || '').toLowerCase();
  if (s.includes('claude') || s.startsWith('anthropic/')) return 'Anthropic';
  if (s.includes('gpt') || s.startsWith('openai/') || /^o[134]\b/.test(s)) return 'OpenAI';
  if (s.includes('gemini') || s.includes('gemma') || s.startsWith('google/')) return 'Google';
  if (s.includes('deepseek')) return 'DeepSeek';
  if (s.includes('qwen')) return 'Alibaba Qwen';
  if (s.includes('kimi') || s.includes('moonshot')) return 'Moonshot AI';
  if (s.includes('minimax')) return 'MiniMax';
  if (s.includes('glm') || s.includes('zhipu')) return 'Zhipu AI';
  if (s.includes('grok') || s.startsWith('x-ai/')) return 'xAI';
  if (s.includes('mistral') || s.includes('mixtral')) return 'Mistral';
  if (s.includes('llama') || s.startsWith('meta')) return 'Meta';
  if (s.includes('step')) return 'StepFun';
  if (s.includes('tencent') || s.includes('hy4') || s.includes('hunyuan')) return 'Tencent';
  if (s.includes('amazon') || s.includes('nova')) return 'Amazon';
  if (s.includes('muse')) return 'Muse';
  if (s.includes('ling')) return 'InclusionAI';
  if (s.includes('nemotron') || s.includes('nvidia')) return 'NVIDIA';
  if (s.includes('command') || s.includes('aya') || s.includes('cohere')) return 'Cohere';
  if (s.includes('phi') || s.includes('microsoft')) return 'Microsoft';
  if (s.includes('subq')) return 'SubQ';
  if (s.includes('ernie') || s.includes('baidu')) return 'Baidu';
  if (s.includes('granite') || s.includes('ibm')) return 'IBM';
  if (s.includes('solar') || s.includes('upstage')) return 'Upstage';
  return 'Other';
}

export function inferOpenWeights(rawName, explicitVal, aliasConfig) {
  if (typeof explicitVal === 'boolean') return explicitVal;
  if (explicitVal === 'true' || explicitVal === '开放权重' || explicitVal === 'open') return true;
  if (explicitVal === 'false' || explicitVal === '闭源' || explicitVal === 'proprietary') return false;
  const s = String(rawName || '').toLowerCase();
  for (const kw of aliasConfig.proprietaryFamilies || []) {
    if (s.includes(kw)) return false;
  }
  for (const kw of aliasConfig.openWeightsFamilies || []) {
    if (s.includes(kw)) return true;
  }
  return false;
}

export function normalizeModelKey(rawName, slugHint = '', aliasConfig = { aliases: {} }) {
  const effortTier = extractEffortTier(rawName);
  let base = String(slugHint || rawName || '')
    .toLowerCase()
    .replace(/^[a-z0-9_-]+\//, '') // remove provider prefix like openai/
    .replace(/,\s*default fallback/gi, '')
    .replace(/:free|:beta|:extended/gi, '')
    .replace(/\((?:max|xhigh|high|medium|low|minimal|non-reasoning|thinking|daybreak blue[^)]*)\)/gi, '')
    .replace(/\b(?:default fallback|xhigh|minimal|non-reasoning)\b/gi, '')
    .replace(/\b(1017|1214|0905|2025\d{4}|2026\d{4})\b/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  // Strip trailing effort token from non-qwen-max names
  if (effortTier !== 'default' && !base.startsWith('qwen4-max') && !base.startsWith('minimax')) {
    base = base.replace(new RegExp('-' + effortTier + '$'), '');
  }
  const lookup = `${base}|${effortTier}`;
  if (aliasConfig.aliases && aliasConfig.aliases[lookup]) {
    return { canonicalId: aliasConfig.aliases[lookup], baseSlug: base, effortTier };
  }
  return { canonicalId: `${base}@${effortTier}`, baseSlug: base, effortTier };
}

function cleanDisplayName(rawName) {
  return String(rawName || '')
    .replace(/,\s*Default Fallback/gi, '')
    .replace(/\s*\*+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPathLikeDisplayName(name) {
  return typeof name === 'string' && (name.includes('/') || /\*\s*$/.test(name));
}

function stripCatalogVendorPrefix(name) {
  return cleanDisplayName(String(name || '').replace(/^[^:]+:\s*/, ''));
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function normalizeSeries(valuesMap, { log = false, lowerIsBetter = false, eps = 0.01 } = {}) {
  const entries = [...valuesMap.entries()].filter(([, v]) => typeof v === 'number' && Number.isFinite(v));
  if (entries.length === 0) return new Map();
  const transformed = entries.map(([id, v]) => {
    const tv = log ? Math.log10(Math.max(0, v) + eps) : v;
    return [id, tv, v];
  });
  const sorted = transformed.map(([, tv]) => tv).sort((a, b) => a - b);
  const p5 = percentile(sorted, 0.05);
  const p95 = percentile(sorted, 0.95);
  const span = p95 - p5;
  const out = new Map();
  for (const [id, tv, orig] of transformed) {
    if (lowerIsBetter && orig === 0) {
      out.set(id, 100);
      continue;
    }
    if (span <= 1e-12) {
      out.set(id, 50);
      continue;
    }
    const raw = lowerIsBetter
      ? ((p95 - tv) / span) * 100
      : ((tv - p5) / span) * 100;
    out.set(id, Number(Math.max(0, Math.min(100, raw)).toFixed(2)));
  }
  return out;
}

function isNewRelease(releaseDate, snapshotDate = COMPOSITE_SNAPSHOT_DATE) {
  if (!releaseDate) return false;
  const d = Date.parse(releaseDate);
  const ref = Date.parse(snapshotDate);
  if (!Number.isFinite(d) || !Number.isFinite(ref)) return false;
  const diffDays = (ref - d) / (1000 * 60 * 60 * 24);
  return diffDays >= -7 && diffDays <= 90;
}

function parseNumeric(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (!raw) return null;
  const s = String(raw).replace(/[,$\s%]/g, '');
  const m = s.match(/^-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

export function buildCompositeModelLeaderboardsSnapshot(rawData, aliasConfig, options = {}) {
  if (!rawData || typeof rawData !== 'object') {
    throw new Error('Composite raw snapshot must be an object');
  }
  const snapshotDate = options.snapshotDate || rawData.snapshotDate || COMPOSITE_SNAPSHOT_DATE;
  const distributionMode = options.distributionMode || rawData.distributionMode || 'local-personal-only';
  const includeAA = options.includeArtificialAnalysis ?? (distributionMode !== 'public-three-source' && Boolean(rawData.artificialAnalysisIncluded));

  const aaModels = includeAA ? (rawData.artificialAnalysis?.models || []) : [];
  const orCatalog = rawData.openRouterCatalog || [];
  const lmarenaRows = rawData.lmarenaRows || [];
  const orRankRows = rawData.openrouterRankRows || [];
  const githubRows = rawData.githubRows || [];

  // Master entity registry keyed by canonicalId (plus secondary index by baseSlug for default-tier matching)
  const entities = new Map();
  const baseToCanonical = new Map();

  function getOrCreateEntity(rawName, slugHint, vendorHint, extra = {}) {
    let { canonicalId, baseSlug, effortTier } = normalizeModelKey(rawName, slugHint, aliasConfig);
    // If incoming source has default tier and we already have a flagship AA entity with the same baseSlug, link them for cross-source signals
    if (effortTier === 'default' && !entities.has(canonicalId) && baseToCanonical.has(baseSlug)) {
      canonicalId = baseToCanonical.get(baseSlug);
    }
    if (!entities.has(canonicalId)) {
      const vendor = inferVendor(rawName, vendorHint);
      entities.set(canonicalId, {
        canonicalId,
        baseSlug,
        model: (aliasConfig.displayNames && aliasConfig.displayNames[canonicalId]) || cleanDisplayName(rawName),
        vendor,
        effortTier,
        openWeights: inferOpenWeights(rawName, extra.openWeights, aliasConfig),
        releaseDate: extra.releaseDate || null,
        sourceUrls: {},
        // Per-board raw metrics by source
        aa: {},
        lmarena: {},
        openrouter: {},
        github: {},
      });
      if (!baseToCanonical.has(baseSlug)) {
        baseToCanonical.set(baseSlug, canonicalId);
      }
    }
    const ent = entities.get(canonicalId);
    if (typeof extra.openWeights === 'boolean') ent.openWeights = extra.openWeights;
    if (extra.releaseDate && (!ent.releaseDate || extra.releaseDate > ent.releaseDate)) {
      ent.releaseDate = extra.releaseDate;
    }
    if (ent.vendor === 'Other') {
      const v = inferVendor(rawName, vendorHint);
      if (v !== 'Other') ent.vendor = v;
    }
    return ent;
  }

  // 1. Ingest Artificial Analysis (first, so flagship effort-tier entities anchor baseSlug)
  for (const m of aaModels) {
    if (!m.model) continue;
    const ent = getOrCreateEntity(m.model, m.slug, m.vendorHint, {
      openWeights: m.openWeights,
      releaseDate: m.releaseDate,
    });
    if (m.sourceUrl) ent.sourceUrls.aa = m.sourceUrl;
    if (typeof m.intelligenceIndex === 'number') ent.aa.intelligence = m.intelligenceIndex;
    if (typeof m.codingIndex === 'number') ent.aa.coding = m.codingIndex * (m.codingIndex <= 1 ? 100 : 1);
    else if (typeof m.intelligenceIndex === 'number') ent.aa.codingProxy = m.intelligenceIndex;
    if (typeof m.agenticIndex === 'number') ent.aa.agentic = m.agenticIndex * (m.agenticIndex <= 1 ? 100 : 1);
    else if (typeof m.intelligenceIndex === 'number') ent.aa.agenticProxy = m.intelligenceIndex;
    if (typeof m.costPerTaskUsd === 'number' && m.costPerTaskUsd >= 0) ent.aa.costPerTaskUsd = m.costPerTaskUsd;
    if (typeof m.timePerTaskMin === 'number') ent.aa.timePerTaskMin = m.timePerTaskMin;
    if (typeof m.ttftSec === 'number') ent.aa.ttftSec = m.ttftSec;
    if (typeof m.contextWindow === 'number') ent.aa.contextWindow = m.contextWindow;
  }

  // 2. Ingest LMArena (from 2026-12-27 snapshot)
  for (const r of lmarenaRows) {
    const val = parseNumeric(r.value);
    if (!r.model || val == null) continue;
    const ent = getOrCreateEntity(r.model, '', r.organization, {
      openWeights: r.open_weights === 'true' ? true : r.open_weights === 'false' ? false : null,
    });
    if (r.source_url) ent.sourceUrls.lmarena = r.source_url;
    if (r.board_id === 'arena-text') {
      ent.lmarena.intelligence = Math.max(ent.lmarena.intelligence ?? -Infinity, val);
    } else if (r.board_id === 'arena-text-coding' || r.board_id === 'arena-webdev') {
      ent.lmarena.coding = ent.lmarena.coding != null ? Number(((ent.lmarena.coding + val) / 2).toFixed(2)) : val;
    } else if (r.board_id === 'arena-agent') {
      ent.lmarena.agentic = Math.max(ent.lmarena.agentic ?? -Infinity, val);
    }
  }

  // 3. Ingest OpenRouter rankings (usage/tokens & software implementation)
  for (const r of orRankRows) {
    const val = parseNumeric(r.value);
    if (!r.model || val == null) continue;
    const ent = getOrCreateEntity(r.model, '', r.organization);
    if (r.source_url) ent.sourceUrls.openrouter = r.source_url;
    if (r.board_id === 'or-text-week' || r.board_id === 'or-text-month' || r.board_id === 'or-text-day') {
      ent.openrouter.usageTokens = Math.max(ent.openrouter.usageTokens ?? 0, val);
    } else if (r.board_id === 'or-task-software-implementation' || r.board_id === 'or-task-programming') {
      ent.openrouter.codingUsage = Math.max(ent.openrouter.codingUsage ?? 0, val);
    } else if (r.board_id === 'or-task-data-evaluation' || r.board_id === 'or-text-trending') {
      ent.openrouter.agenticUsage = Math.max(ent.openrouter.agenticUsage ?? 0, val);
    }
  }

  // 4. Enrich from OpenRouter live /api/v1/models catalog (pricing, contextWindow, releaseDate)
  for (const m of orCatalog) {
    if (!m.id) continue;
    const { canonicalId, baseSlug } = normalizeModelKey(m.name || m.id, m.id, aliasConfig);
    const targetId = entities.has(canonicalId) ? canonicalId : baseToCanonical.get(baseSlug);
    if (!targetId) continue;
    const ent = entities.get(targetId);
    if (!ent.sourceUrls.openrouter) ent.sourceUrls.openrouter = 'https://openrouter.ai/models/' + m.id;
    if (m.releaseDate && (!ent.releaseDate || m.releaseDate > ent.releaseDate)) {
      ent.releaseDate = m.releaseDate;
    }
    const isVariant = /:(free|tee|batch|extended|beta)$/i.test(m.id);
    if (!aliasConfig.displayNames?.[targetId] && isPathLikeDisplayName(ent.model) && m.name && !isVariant) {
      const readable = stripCatalogVendorPrefix(m.name);
      if (readable && !isPathLikeDisplayName(readable)) ent.model = readable;
    }
    if (typeof m.blendedUsdPerM === 'number' && m.blendedUsdPerM > 0) {
      if (!isVariant || ent.openrouter.blendedUsdPerM == null) {
        ent.openrouter.blendedUsdPerM = m.blendedUsdPerM;
      }
    }
    if (typeof m.contextWindow === 'number' && m.contextWindow > 0) {
      ent.openrouter.contextWindow = Math.max(ent.openrouter.contextWindow ?? 0, m.contextWindow);
    }
  }

  // 5. Ingest GitHub snapshot (latest boards only, exclude historical 2026-12-20 compare board)
  for (const r of githubRows) {
    if (r.board_id === 'gh-arena-2026-12-20') continue;
    const val = parseNumeric(r.value);
    if (!r.model || val == null) continue;
    const ent = getOrCreateEntity(r.model, '', r.organization, {
      openWeights: r.board_id === 'gh-open' ? true : null,
    });
    if (r.source_url) ent.sourceUrls.github = r.source_url;
    if (!aliasConfig.displayNames?.[ent.canonicalId] && isPathLikeDisplayName(ent.model) && r.model) {
      const readable = cleanDisplayName(r.model);
      if (readable && !isPathLikeDisplayName(readable)) ent.model = readable;
    }
    if (r.board_id === 'gh-arena' || r.board_id === 'gh-open') {
      ent.github.intelligence = Math.max(ent.github.intelligence ?? -Infinity, val);
    } else if (r.board_id === 'gh-agent') {
      ent.github.agentic = Math.max(ent.github.agentic ?? -Infinity, val);
    }
  }

  // Build each of the 6 AA-style composite boards
  const boards = [];
  for (const def of COMPOSITE_BOARD_DEFS) {
    const rawMaps = { aa: new Map(), aa_time: new Map(), aa_ttft: new Map(), lmarena: new Map(), openrouter: new Map(), github: new Map() };
    const normMaps = { aa: new Map(), aa_time: new Map(), aa_ttft: new Map(), lmarena: new Map(), openrouter: new Map(), github: new Map() };

    if (def.id === 'intelligence') {
      for (const [id, ent] of entities) {
        if (ent.aa.intelligence != null) rawMaps.aa.set(id, ent.aa.intelligence);
        if (ent.lmarena.intelligence != null) rawMaps.lmarena.set(id, ent.lmarena.intelligence);
        if (ent.github.intelligence != null) rawMaps.github.set(id, ent.github.intelligence);
        if (ent.openrouter.usageTokens != null) rawMaps.openrouter.set(id, ent.openrouter.usageTokens);
      }
      normMaps.aa = normalizeSeries(rawMaps.aa);
      normMaps.lmarena = normalizeSeries(rawMaps.lmarena);
      normMaps.github = normalizeSeries(rawMaps.github);
      normMaps.openrouter = normalizeSeries(rawMaps.openrouter, { log: true, eps: 1 });
    } else if (def.id === 'coding') {
      for (const [id, ent] of entities) {
        const aaCoding = ent.aa.coding ?? ent.aa.codingProxy;
        if (aaCoding != null) rawMaps.aa.set(id, aaCoding);
        if (ent.lmarena.coding != null) rawMaps.lmarena.set(id, ent.lmarena.coding);
        if (ent.openrouter.codingUsage != null) rawMaps.openrouter.set(id, ent.openrouter.codingUsage);
        if (ent.github.intelligence != null) rawMaps.github.set(id, ent.github.intelligence);
      }
      normMaps.aa = normalizeSeries(rawMaps.aa);
      normMaps.lmarena = normalizeSeries(rawMaps.lmarena);
      normMaps.openrouter = normalizeSeries(rawMaps.openrouter, { log: true, eps: 1 });
      normMaps.github = normalizeSeries(rawMaps.github);
    } else if (def.id === 'agentic') {
      for (const [id, ent] of entities) {
        const aaAgentic = ent.aa.agentic ?? ent.aa.agenticProxy;
        if (aaAgentic != null) rawMaps.aa.set(id, aaAgentic);
        if (ent.lmarena.agentic != null) rawMaps.lmarena.set(id, ent.lmarena.agentic);
        if (ent.github.agentic != null) rawMaps.github.set(id, ent.github.agentic);
        if (ent.openrouter.agenticUsage != null) rawMaps.openrouter.set(id, ent.openrouter.agenticUsage);
      }
      normMaps.aa = normalizeSeries(rawMaps.aa);
      normMaps.lmarena = normalizeSeries(rawMaps.lmarena);
      normMaps.github = normalizeSeries(rawMaps.github);
      normMaps.openrouter = normalizeSeries(rawMaps.openrouter, { log: true, eps: 1 });
    } else if (def.id === 'cost') {
      for (const [id, ent] of entities) {
        if (ent.aa.costPerTaskUsd != null) rawMaps.aa.set(id, ent.aa.costPerTaskUsd);
        if (ent.openrouter.blendedUsdPerM != null) rawMaps.openrouter.set(id, ent.openrouter.blendedUsdPerM);
      }
      normMaps.aa = normalizeSeries(rawMaps.aa, { log: true, lowerIsBetter: true, eps: 0.01 });
      normMaps.openrouter = normalizeSeries(rawMaps.openrouter, { log: true, lowerIsBetter: true, eps: 0.01 });
    } else if (def.id === 'speed') {
      for (const [id, ent] of entities) {
        if (ent.aa.timePerTaskMin != null) rawMaps.aa_time.set(id, ent.aa.timePerTaskMin);
        if (ent.aa.ttftSec != null) rawMaps.aa_ttft.set(id, ent.aa.ttftSec);
      }
      normMaps.aa_time = normalizeSeries(rawMaps.aa_time, { log: true, lowerIsBetter: true, eps: 0.05 });
      normMaps.aa_ttft = normalizeSeries(rawMaps.aa_ttft, { log: true, lowerIsBetter: true, eps: 0.05 });
    } else if (def.id === 'context') {
      for (const [id, ent] of entities) {
        if (ent.aa.contextWindow != null) rawMaps.aa.set(id, ent.aa.contextWindow);
        if (ent.openrouter.contextWindow != null) rawMaps.openrouter.set(id, ent.openrouter.contextWindow);
      }
    }

    const entries = [];
    for (const [id, ent] of entities) {
      const hitSources = [];
      const sourcesDetail = {};
      let weightSum = 0;

      for (const srcKey of Object.keys(def.weights)) {
        const rawVal = rawMaps[srcKey]?.get(id);
        if (rawVal == null) continue;
        hitSources.push(srcKey);
        weightSum += def.weights[srcKey];
      }
      if (hitSources.length === 0) continue;

      let compositeScore = null;
      if (def.id === 'context') {
        const ctxVal = Math.max(rawMaps.aa.get(id) ?? 0, rawMaps.openrouter.get(id) ?? 0);
        compositeScore = ctxVal;
        for (const srcKey of hitSources) {
          sourcesDetail[srcKey] = {
            sourceName: SOURCE_LABELS[srcKey],
            rawValue: rawMaps[srcKey].get(id),
            normalizedScore: null,
            baseWeight: def.weights[srcKey],
            effectiveWeight: Number((def.weights[srcKey] / weightSum).toFixed(4)),
            url: ent.sourceUrls[srcKey] || (srcKey.startsWith('aa_') ? ent.sourceUrls.aa : null) || null,
          };
        }
      } else {
        let weighted = 0;
        for (const srcKey of hitSources) {
          const norm = normMaps[srcKey].get(id);
          const effW = def.weights[srcKey] / weightSum;
          weighted += effW * norm;
          sourcesDetail[srcKey] = {
            sourceName: SOURCE_LABELS[srcKey],
            rawValue: rawMaps[srcKey].get(id),
            normalizedScore: norm,
            baseWeight: def.weights[srcKey],
            effectiveWeight: Number(effW.toFixed(4)),
            url: ent.sourceUrls[srcKey] || null,
          };
        }
        compositeScore = Number(weighted.toFixed(2));
      }

      const hitsAA = hitSources.includes('aa');
      const costUsesOpenRouterPrimary = def.id === 'cost' && !includeAA;
      // Capability main board threshold: >= 2 sources OR hits AA (per approved OpenSpec)
      // Cost board (with AA included): only models with valid AA Cost per Task enter the main ranking;
      // models with only OpenRouter $/M stay in lowCoverage so two incompatible units are never mixed.
      const lowCoverage = def.capabilityBoard
        ? !(hitSources.length >= 2 || hitsAA)
        : def.id === 'cost'
          ? (costUsesOpenRouterPrimary ? ent.openrouter.blendedUsdPerM == null : ent.aa.costPerTaskUsd == null)
          : false;

      // Primary display metric value for cost/speed/context (never fallback $/task to $/M)
      const displayMetricValue =
        def.id === 'cost'
          ? (costUsesOpenRouterPrimary ? (ent.openrouter.blendedUsdPerM ?? null) : (ent.aa.costPerTaskUsd ?? null))
        : def.id === 'speed' ? (ent.aa.timePerTaskMin ?? null)
        : def.id === 'context' ? Math.max(ent.aa.contextWindow ?? 0, ent.openrouter.contextWindow ?? 0)
        : compositeScore;

      if (def.id === 'speed' && displayMetricValue == null) continue;

      entries.push({
        canonicalId: id,
        model: ent.model,
        vendor: ent.vendor,
        effortTier: ent.effortTier,
        openWeights: ent.openWeights,
        releaseDate: ent.releaseDate,
        isNew: isNewRelease(ent.releaseDate, snapshotDate),
        compositeScore,
        displayValue: displayMetricValue,
        coverageCount: def.id === 'speed' ? (hitSources.length > 0 ? 1 : 0) : hitSources.length,
        totalBoardSources: def.id === 'speed' ? 1 : Object.keys(def.weights).length,
        lowCoverage,
        intelligenceScore: ent.aa.intelligence ?? null,
        costPerTaskUsd: ent.aa.costPerTaskUsd ?? null,
        blendedUsdPerM: ent.openrouter.blendedUsdPerM ?? null,
        timePerTaskMin: ent.aa.timePerTaskMin ?? null,
        ttftSec: ent.aa.ttftSec ?? null,
        contextWindow: Math.max(ent.aa.contextWindow ?? 0, ent.openrouter.contextWindow ?? 0) || null,
        sourcesDetail,
      });
    }

    // Sort according to board direction
    entries.sort((a, b) => {
      if (a.lowCoverage !== b.lowCoverage) return a.lowCoverage ? 1 : -1;
      if (def.id === 'cost') {
        const av = a.lowCoverage ? (a.blendedUsdPerM ?? Infinity) : (a.displayValue ?? Infinity);
        const bv = b.lowCoverage ? (b.blendedUsdPerM ?? Infinity) : (b.displayValue ?? Infinity);
        if (av !== bv) return av - bv;
        return (b.compositeScore ?? 0) - (a.compositeScore ?? 0);
      }
      if (def.id === 'speed') {
        const av = a.displayValue ?? Infinity;
        const bv = b.displayValue ?? Infinity;
        if (av !== bv) return av - bv;
        return (b.compositeScore ?? 0) - (a.compositeScore ?? 0);
      }
      if (def.id === 'context') {
        const av = a.displayValue ?? 0;
        const bv = b.displayValue ?? 0;
        if (av !== bv) return bv - av;
        return (b.intelligenceScore ?? 0) - (a.intelligenceScore ?? 0);
      }
      if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
      return b.coverageCount - a.coverageCount;
    });

    // Assign ranks (main board ranked 1..N, lowCoverage ranked after)
    let rank = 1;
    for (const e of entries) {
      e.rank = rank++;
    }

    boards.push({
      id: def.id,
      title: def.title,
      subtitle: def.subtitle,
      description: def.description,
      direction: def.direction,
      metricLabel: def.id === 'cost' && !includeAA ? 'OpenRouter 混合单价' : def.metricLabel,
      unit: def.id === 'cost' && !includeAA ? 'USD/M' : def.unit,
      capabilityBoard: def.capabilityBoard,
      weights: def.weights,
      mainCount: entries.filter((e) => !e.lowCoverage).length,
      lowCoverageCount: entries.filter((e) => e.lowCoverage).length,
      entries,
    });
  }

  return {
    schemaVersion: 2,
    source: COMPOSITE_RAW_SOURCE,
    snapshotDate,
    capturedAt: rawData.capturedAt || `${snapshotDate}T00:00:00.000Z`,
    distributionMode,
    artificialAnalysisIncluded: includeAA,
    artificialAnalysisNotice: includeAA
      ? '本快照包含 Artificial Analysis 本地截图/页面采集数据（distributionMode: local-personal-only），仅限本机个人 DSH 使用，不得公开推送或上架插件市场。'
      : '当前为 3 源公开合规快照（未内嵌 Artificial Analysis 受限数据），综合分已按剩余有效来源重归一。',
    sources: [
      {
        id: 'aa',
        name: 'Artificial Analysis',
        url: 'https://artificialanalysis.ai/leaderboards/models',
        updatedAt: rawData.artificialAnalysis?.updatedAt || snapshotDate,
        license: '受限（仅限个人本地非商业使用，不可公开再分发）',
        status: includeAA && aaModels.length > 0 ? 'ok' : 'excluded',
        count: aaModels.length,
        screenshots: rawData.artificialAnalysis?.screenshots || [],
      },
      {
        id: 'lmarena',
        name: 'LMArena',
        url: 'https://lmarena.ai/leaderboard',
        updatedAt: snapshotDate,
        license: 'CC BY 4.0',
        status: lmarenaRows.length > 0 ? 'ok' : 'empty',
        count: lmarenaRows.length,
      },
      {
        id: 'openrouter',
        name: 'OpenRouter',
        url: 'https://openrouter.ai/rankings',
        updatedAt: snapshotDate,
        license: 'CC BY 4.0（需署名）',
        status: orRankRows.length + orCatalog.length > 0 ? 'ok' : 'empty',
        count: orRankRows.length + orCatalog.length,
      },
      {
        id: 'github',
        name: 'GitHub 快照',
        url: 'https://github.com/AmigaMeow/llm-leaderboard-data',
        updatedAt: '2026-12-26',
        license: 'MIT（上游数据受原条款约束）',
        status: githubRows.length > 0 ? 'ok' : 'empty',
        count: githubRows.length,
      },
    ],
    boards,
  };
}

export function renderCompositeDocs(snapshot) {
  const intel = snapshot.boards.find((b) => b.id === 'intelligence');
  const lines = [
    `# Star500 四源加权综合模型榜本地快照（${snapshot.snapshotDate}）`,
    '',
    `> **许可提示（${snapshot.distributionMode}）**：${snapshot.artificialAnalysisNotice}`,
    '',
    `- 采集时间：${snapshot.capturedAt}`,
    `- 四家来源：${snapshot.sources.map((s) => `${s.name}（${s.count} 条，${s.status}）`).join('、')}`,
    `- AA 截图留证：${(snapshot.sources[0]?.screenshots || []).join('、') || '无'}`,
    '',
    '## 综合智能榜（Intelligence）Top 25',
    '',
    '| 排名 | 模型 | 厂商 | 开闭源 | 综合分 | 来源覆盖 | AA Intelligence | 单任务成本 (USD) | 上下文 | 发布日期 |',
    '| --- | --- | --- | --- | ---: | :---: | ---: | ---: | ---: | --- |',
  ];
  for (const e of (intel?.entries || []).filter((x) => !x.lowCoverage).slice(0, 25)) {
    lines.push(
      `| ${e.rank} | ${e.model} | ${e.vendor} | ${e.openWeights ? '开放权重' : '闭源'} | ${e.compositeScore?.toFixed(1) ?? '--'} | ${e.coverageCount}/${e.totalBoardSources} | ${e.intelligenceScore ?? '--'} | ${e.costPerTaskUsd != null ? '$' + e.costPerTaskUsd : '--'} | ${e.contextWindow ? Math.round(e.contextWindow / 1000) + 'K' : '--'} | ${e.releaseDate || '--'} |`,
    );
  }
  const csvHeader = 'board_id,rank,canonical_id,model,vendor,effort_tier,open_weights,is_new,release_date,composite_score,display_value,coverage_count,low_coverage,cost_per_task_usd,time_per_task_min,ttft_sec,context_window';
  const csvRows = [csvHeader];
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  for (const b of snapshot.boards) {
    for (const e of b.entries) {
      csvRows.push([
        b.id, e.rank, e.canonicalId, e.model, e.vendor, e.effortTier, e.openWeights, e.isNew,
        e.releaseDate || '', e.compositeScore ?? '', e.displayValue ?? '', e.coverageCount, e.lowCoverage,
        e.costPerTaskUsd ?? '', e.timePerTaskMin ?? '', e.ttftSec ?? '', e.contextWindow ?? '',
      ].map(esc).join(','));
    }
  }
  return { markdown: lines.join('\n') + '\n', csv: csvRows.join('\n') + '\n' };
}
