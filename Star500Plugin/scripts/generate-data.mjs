#!/usr/bin/env node
import { COMPOSITE_ALIASES_FILE, COMPOSITE_RAW_SOURCE, buildCompositeModelLeaderboardsSnapshot } from './composite-leaderboards.mjs';
// 从仓库 docs/ 中的本地文件生成彼此独立的精选插件、Skill 仓库与 MCP 仓库快照。
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const docsDir = resolve(root, '..', 'docs', 'dsh-star-plugins');
const purposeCatalog = JSON.parse(await readFile(join(root, 'src/data/purposes.json'), 'utf8'));

export const MIN_STARS = 500;
const MIN_REPOSITORY_STARS = 1000;
const SKILL_SOURCE = 'docs/skill-market/skill-market-2026-12-22.csv';
// 取自数据说明记录的 GitHub 数据读取时间，不依赖构建时间或文件 mtime。
const SKILL_UPDATED_AT = '2026-12-22T20:59:00+08:00';
const MCP_SOURCE = 'docs/mcp-market/mcp-market-2026-12-23.md';
const MCP_UPDATED_AT = '2026-12-23T11:44:00+08:00';

// CSV 文件修改时间：docs/dsh-star-plugins/dsh-star-top500-2026-12-14.csv 为 2026-12-14 10:19:07，docs/dsh-star-plugins/dsh-star-top500-2026-12-21.csv 为 2026-12-21 17:03:06（Asia/Shanghai）。
// 固定写在这里，避免文件被复制后 mtime 变化导致生成结果不稳定。
export const UPDATED_AT = {
  'docs/dsh-star-plugins/dsh-star-top500-2026-12-14.csv': '2026-12-14 10:19',
  'docs/dsh-star-plugins/dsh-star-top500-2026-12-21.csv': '2026-12-21 17:03',
};

export const COLUMNS = {
  rank: 'Stars排名',
  name: '插件',
  id: '条目ID',
  description: '简介',
  category: '市场分类',
  stars: 'GitHub Stars',
  marketUrl: '市场页面',
  repoUrl: 'GitHub 仓库',
};

const SKILL_COLUMNS = {
  rank: '排名',
  name: '仓库',
  stars: 'GitHub Stars',
  description: 'Description',
  tags: 'Tags',
  skillCount: 'Skill 数量',
  repoUrl: 'GitHub 仓库',
};

// 顺序即 Markdown 表头顺序。
const MCP_COLUMNS = {
  rank: '排名',
  name: '仓库',
  stars: 'GitHub Stars',
  description: 'Description',
  tags: 'Tags',
  repoUrl: 'GitHub 仓库',
};

function csvError(source, record, reason) {
  return new Error(`${source}: record ${record}: ${reason}`);
}

/** 共用 CSV lexer。精选插件保留旧行为；Skill 入口启用严格引号和空记录检查。 */
export function parseCsv(text, { strict = false, source = 'CSV' } = {}) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let quoteClosed = false;
  const quoteError = (reason) => csvError(source, rows.length + 1, `column ${row.length + 1}: ${reason}`);
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
          quoteClosed = strict;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (quoteClosed && ch !== ',' && ch !== '\r' && ch !== '\n') {
      throw quoteError('unexpected character after closing quote');
    }
    if (ch === '"') {
      if (strict && field !== '') throw quoteError('unexpected quote inside an unquoted field');
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
      quoteClosed = false;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      quoteClosed = false;
    } else {
      field += ch;
    }
  }
  if (strict && quoted) throw quoteError('unclosed quote');
  if (field !== '' || row.length > 0 || quoteClosed) {
    row.push(field);
    rows.push(row);
  }
  return strict ? rows : rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

export function csvToRecords(text) {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new Error('CSV is empty');
  const header = rows[0].map((h) => h.trim());
  for (const col of Object.values(COLUMNS)) {
    if (!header.includes(col)) throw new Error(`CSV missing column: ${col}`);
  }
  return rows.slice(1).map((cells) => {
    const rec = {};
    header.forEach((h, i) => {
      rec[h] = (cells[i] ?? '').trim();
    });
    return rec;
  });
}

export function buildCurated(records, sourceFile, catalog = purposeCatalog) {
  const known = new Set();
  for (const { id, label } of catalog.purposes) {
    if (!/^[a-z]+(?:-[a-z]+)*$/.test(id) || typeof label !== 'string' || !label.trim() || known.has(id)) {
      throw new Error(`Invalid or duplicate purpose: ${id}`);
    }
    known.add(id);
  }
  const plugins = records
    .filter((r) => r[COLUMNS.stars] !== '' && Number(r[COLUMNS.stars]) > MIN_STARS)
    .map((r) => ({
      rank: Number(r[COLUMNS.rank]),
      name: r[COLUMNS.name],
      id: r[COLUMNS.id],
      // CSV 没有单独的「功能」字段：功能与描述都取「简介」原文，不编造功能。
      feature: r[COLUMNS.description],
      description: r[COLUMNS.description],
      category: r[COLUMNS.category],
      stars: Number(r[COLUMNS.stars]),
      marketUrl: r[COLUMNS.marketUrl],
      repoUrl: r[COLUMNS.repoUrl],
    }))
    .sort((a, b) => a.rank - b.rank);
  const selected = new Set(plugins.map(({ id }) => id));
  for (const id of Object.keys(catalog.byPlugin)) {
    if (!selected.has(id)) throw new Error(`Purpose mapping for unknown curated plugin: ${id}`);
  }
  for (const plugin of plugins) {
    const tags = Object.hasOwn(catalog.byPlugin, plugin.id) && catalog.byPlugin[plugin.id];
    if (!Array.isArray(tags) || tags.length === 0 || new Set(tags).size !== tags.length || tags.some((tag) => !known.has(tag))) {
      throw new Error(`Missing, unknown or duplicate purpose tags: ${plugin.id}`);
    }
    plugin.purposes = tags;
  }
  return {
    source: sourceFile,
    rule: `GitHub Stars > ${MIN_STARS}`,
    // 更新时间：CSV 与 curated.json 都没有记录快照时间，取 CSV 文件的修改时间（Asia/Shanghai，精确到分钟）。
    updatedAt: UPDATED_AT[sourceFile] ?? null,
    count: plugins.length,
    purposes: catalog.purposes,
    plugins,
  };
}

export async function findSourceCsv() {
  const files = (await readdir(docsDir)).filter((f) => /^dsh-star-top500-\d{4}-\d{2}-\d{2}\.csv$/.test(f)).sort();
  if (files.length === 0) throw new Error(`No docs/dsh-star-plugins/dsh-star-top500-<date>.csv found in ${docsDir}`);
  return files[files.length - 1];
}

export async function generate() {
  const source = await findSourceCsv();
  const text = await readFile(join(docsDir, source), 'utf8');
  return buildCurated(csvToRecords(text), `docs/dsh-star-plugins/${source}`);
}

/**
 * Skill 与 MCP 快照共用的仓库校验。records 为 { at, fields }：at 是来源中的记录号或行号，fields 是原始字段文本。
 * 先校验全部记录（包括榜单之外的仓库），再应用门槛；名次只供排序，不重新编号。
 */
function buildRepositorySnapshot({ source, updatedAt, columns, idPrefix, error }, records) {
  const ids = new Set();
  const rankPositions = new Map();
  const repositories = records.map(({ at, fields }) => {
    function integer(field, min) {
      const value = fields[field];
      const number = Number(value);
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min) {
        throw error(at, `${columns[field]}: expected a safe integer >= ${min}`);
      }
      return number;
    }

    const rank = integer('rank', 1);
    const { name, repoUrl } = fields;
    if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\/[A-Za-z0-9_.-]+$/.test(name) || /\/\.\.?$/.test(name)) {
      throw error(at, `${columns.name}: expected a valid GitHub owner/name`);
    }
    const id = `${idPrefix}:${name.toLowerCase()}`;
    const stars = integer('stars', 0);
    const skillCount = columns.skillCount ? { skillCount: integer('skillCount', 0) } : {};
    // 限定原始字符串，避免 URL 规范化吞掉显式端口、空查询、空片段等差异。
    if (repoUrl !== `https://github.com/${name}`) {
      throw error(at, `${columns.repoUrl}: expected the exact HTTPS GitHub repository root for ${name}`);
    }
    if (ids.has(id)) throw error(at, `duplicate ${columns.name}: ${name}`);
    if (rankPositions.has(rank)) throw error(at, `duplicate ${columns.rank}: ${rank}`);
    ids.add(id);
    rankPositions.set(rank, at);

    return {
      id,
      rank,
      name,
      description: fields.description,
      stars,
      tags: fields.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      ...skillCount,
      repoUrl,
    };
  });

  repositories.sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < repositories.length; i += 1) {
    const prev = repositories[i - 1];
    const repo = repositories[i];
    if (repo.stars > prev.stars || (repo.stars === prev.stars && repo.id < prev.id)) {
      throw error(rankPositions.get(repo.rank), `${columns.rank} #${repo.rank}: expected ${columns.stars} descending, then ${columns.name} ascending (case-insensitive)`);
    }
  }
  return { source, updatedAt, repositories: repositories.filter(({ stars }) => stars > MIN_REPOSITORY_STARS) };
}

function buildSkillSnapshot(text) {
  const [header, ...rows] = parseCsv(text, { strict: true, source: SKILL_SOURCE });
  const error = (record, reason) => csvError(SKILL_SOURCE, record, reason);
  if (!header) throw error(1, 'CSV is empty');
  const headerIndex = new Map();
  for (const [index, column] of header.entries()) {
    if (headerIndex.has(column)) throw error(1, `duplicate column ${JSON.stringify(column)}`);
    headerIndex.set(column, index);
  }
  const expected = Object.values(SKILL_COLUMNS);
  for (const column of expected) {
    if (!headerIndex.has(column)) throw error(1, `missing column ${column}`);
  }
  for (const column of header) {
    if (!expected.includes(column)) throw error(1, `unexpected column ${JSON.stringify(column)}`);
  }

  const records = rows.map((row, index) => {
    const at = index + 2;
    if (row.length !== expected.length) throw error(at, `expected ${expected.length} columns, found ${row.length}`);
    return { at, fields: Object.fromEntries(Object.entries(SKILL_COLUMNS).map(([field, column]) => [field, row[headerIndex.get(column)]])) };
  });
  return buildRepositorySnapshot({
    source: SKILL_SOURCE, updatedAt: SKILL_UPDATED_AT, columns: SKILL_COLUMNS, idPrefix: 'skill-repo', error,
  }, records);
}

/** 只解析来源文档中表头完全匹配的那张表；除 \| 转义和单元格填充空格外，文字保持原样。 */
function buildMcpSnapshot(text) {
  const error = (line, reason) => new Error(`${MCP_SOURCE}: line ${line}: ${reason}`);
  const fields = Object.keys(MCP_COLUMNS);
  const header = `| ${Object.values(MCP_COLUMNS).join(' | ')} |`;
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd());
  const start = lines.indexOf(header);
  if (start < 0) throw error(1, `missing table header ${header}`);
  const repeated = lines.indexOf(header, start + 1);
  if (repeated >= 0) throw error(repeated + 1, 'duplicate table header');
  if (!new RegExp(`^\\|(?: *:?-{3,}:? *\\|){${fields.length}}$`).test(lines[start + 1] ?? '')) {
    throw error(start + 2, 'expected the table separator row');
  }

  const blank = lines.indexOf('', start + 2);
  const end = blank < 0 ? lines.length : blank;
  if (end === start + 2) throw error(end, 'table has no rows');
  // 表格中间若混入空行，后面的行会脱离表格；报错而不是输出部分榜单。
  const stray = lines.findIndex((line, i) => i > end && line.startsWith('|'));
  if (stray >= 0) throw error(stray + 1, 'unexpected table row after the end of the table');

  const records = lines.slice(start + 2, end).map((line, index) => {
    const at = start + 3 + index;
    const cells = line.split(/(?<!\\)\|/);
    if (cells.length < 2 || cells[0] !== '' || cells.at(-1) !== '') throw error(at, 'table row must start and end with |');
    const values = cells.slice(1, -1).map((cell) => cell.trim().replaceAll('\\|', '|'));
    if (values.length !== fields.length) throw error(at, `expected ${fields.length} columns, found ${values.length}`);
    const row = Object.fromEntries(fields.map((field, i) => [field, values[i]]));
    // 只接受规范的千分位；其他写法留给整数校验报错。
    if (/^[1-9]\d{0,2}(?:,\d{3})+$/.test(row.stars)) row.stars = row.stars.replaceAll(',', '');
    return { at, fields: row };
  });
  return buildRepositorySnapshot({
    source: MCP_SOURCE, updatedAt: MCP_UPDATED_AT, columns: MCP_COLUMNS, idPrefix: 'mcp-repo', error,
  }, records);
}


export const MODEL_LEADERBOARDS_SOURCE = 'docs/model-leaderboards/model-leaderboards-2026-12-27.csv';
export const MODEL_HF_BENCHMARKS_SOURCE = 'docs/model-leaderboards/model-leaderboards-hf-benchmarks-2026-12-27.csv';
export const MODEL_SNAPSHOT_DATE = '2026-12-27';
// Artificial Analysis 免费 API 条款限制公开再分发；未获该来源分发授权时构建期排除该来源。
export const INCLUDE_ARTIFICIAL_ANALYSIS = false;
export const ARTIFICIAL_ANALYSIS_SOURCE = 'Artificial Analysis';
export const ARTIFICIAL_ANALYSIS_EXCLUDED_REASON = 'Artificial Analysis 数据未随此版本分发';

export const MODEL_SOURCES = [
  { name: 'Hugging Face 基准榜', defaultUrl: 'https://quantid-huggingface-official-benchmark-leaderboards.static.hf.space/b/index.html' },
  { name: 'Hugging Face 模型库', defaultUrl: 'https://huggingface.co/models' },
  { name: 'LMArena', defaultUrl: 'https://lmarena.ai/leaderboard' },
  { name: 'Artificial Analysis', defaultUrl: 'https://artificialanalysis.ai/leaderboards/models' },
  { name: 'OpenRouter', defaultUrl: 'https://openrouter.ai/rankings' },
  { name: 'GitHub 快照', defaultUrl: 'https://github.com/AmigaMeow/llm-leaderboard-data' },
];

const MODEL_MAIN_COLUMNS = [
  'source', 'board_id', 'board', 'domain', 'original_category', 'ranking_basis',
  'rank', 'model', 'organization', 'metric', 'value', 'unit', 'direction',
  'lower_bound', 'upper_bound', 'votes_or_count', 'license', 'open_weights',
  'source_date', 'fetched_at', 'source_url', 'extra',
];

const MODEL_HF_COLUMNS = [
  'domain', 'original_field', 'benchmark', 'leader', 'entries',
  'dataset', 'collected_details', 'fetched_at', 'source_url',
];

function validateCsvHeader(rows, expectedColumns, source) {
  if (rows.length === 0) throw csvError(source, 1, 'CSV is empty');
  const header = rows[0].map((h) => h.trim());
  const seen = new Set();
  for (const col of header) {
    if (seen.has(col)) throw csvError(source, 1, `duplicate column "${col}"`);
    seen.add(col);
  }
  for (const col of expectedColumns) {
    if (!seen.has(col)) throw csvError(source, 1, `missing column "${col}"`);
  }
  for (const col of header) {
    if (!expectedColumns.includes(col)) throw csvError(source, 1, `unexpected column "${col}"`);
  }
  return Object.fromEntries(header.map((col, idx) => [col, idx]));
}

function parseHttpsUrl(raw, source, record, field) {
  if (!raw || /[\r\n\s]/.test(raw)) throw csvError(source, record, `invalid ${field} URL "${raw}"`);
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw csvError(source, record, `invalid ${field} URL "${raw}"`);
  }
  if (url.protocol !== 'https:') throw csvError(source, record, `${field} must use https: "${raw}"`);
  return raw;
}

function parsePositiveIntStrict(raw, source, record, field) {
  if (!/^[1-9]\d*$/.test(raw)) throw csvError(source, record, `${field} must be a positive integer, got "${raw}"`);
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw csvError(source, record, `${field} exceeds safe integer range`);
  return n;
}

function parseNonNegIntStrict(raw, source, record, field) {
  if (!/^(?:0|[1-9]\d*)$/.test(raw)) throw csvError(source, record, `${field} must be a non-negative integer, got "${raw}"`);
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw csvError(source, record, `${field} exceeds safe integer range`);
  return n;
}

function parseFiniteNumberStrict(raw, source, record, field, required) {
  if (raw === '') {
    if (required) throw csvError(source, record, `${field} is required`);
    return null;
  }
  if (/[\r\n]/.test(raw) || raw.trim() !== raw) {
    throw csvError(source, record, `invalid ${field} number "${raw}"`);
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) throw csvError(source, record, `${field} must be a finite number, got "${raw}"`);
  return n;
}

function parseOptionalBoolStrict(raw, source, record, field, required = false) {
  if (raw === '') {
    if (required) throw csvError(source, record, `${field} is required`);
    return null;
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw csvError(source, record, `${field} must be "true" or "false", got "${raw}"`);
}

function parseOptionalJsonObject(raw, source, record, field) {
  if (raw === '') return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw csvError(source, record, `${field} must be valid JSON`);
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw csvError(source, record, `${field} must be a JSON object`);
  }
  return parsed;
}

export function buildModelLeaderboardsSnapshot(
  mainCsvText,
  hfBenchmarksCsvText,
  {
    source = MODEL_LEADERBOARDS_SOURCE,
    hfBenchmarksSource = MODEL_HF_BENCHMARKS_SOURCE,
    snapshotDate = MODEL_SNAPSHOT_DATE,
    includeArtificialAnalysis = INCLUDE_ARTIFICIAL_ANALYSIS,
  } = {},
) {
  const mainRows = parseCsv(mainCsvText, { strict: true, source });
  const col = validateCsvHeader(mainRows, MODEL_MAIN_COLUMNS, source);
  const expectedCols = MODEL_MAIN_COLUMNS.length;
  if (mainRows.length < 2) throw csvError(source, 1, 'CSV has no data rows');

  const boardsById = new Map();
  for (let i = 1; i < mainRows.length; i += 1) {
    const record = i + 1;
    const row = mainRows[i];
    if (row.length !== expectedCols) {
      throw csvError(source, record, `expected ${expectedCols} columns, found ${row.length}`);
    }
    const get = (name) => row[col[name]];
    const req = (name) => {
      const v = get(name).trim();
      if (!v) throw csvError(source, record, `${name} is required`);
      return v;
    };
    const opt = (name) => {
      const v = get(name).trim();
      return v === '' ? null : v;
    };

    const boardSource = req('source');
    const boardId = req('board_id');
    const boardName = req('board');
    const domain = req('domain');
    const rankingBasis = req('ranking_basis');
    const metric = req('metric');
    const unit = req('unit');
    const direction = req('direction');
    if (direction !== '越高越好' && direction !== '越低越好') {
      throw csvError(source, record, `direction must be "越高越好" or "越低越好", got "${direction}"`);
    }
    const sourceDate = opt('source_date');
    const fetchedAt = req('fetched_at');
    const sourceUrl = parseHttpsUrl(get('source_url'), source, record, 'source_url');

    const rank = parsePositiveIntStrict(get('rank'), source, record, 'rank');
    const model = req('model');
    const organization = opt('organization');
    const originalCategory = opt('original_category');
    const value = parseFiniteNumberStrict(get('value'), source, record, 'value', true);
    const lowerBound = parseFiniteNumberStrict(get('lower_bound'), source, record, 'lower_bound', false);
    const upperBound = parseFiniteNumberStrict(get('upper_bound'), source, record, 'upper_bound', false);
    const votesOrCount = parseFiniteNumberStrict(get('votes_or_count'), source, record, 'votes_or_count', false);
    const license = opt('license');
    const openWeights = parseOptionalBoolStrict(get('open_weights'), source, record, 'open_weights', false);
    const extra = parseOptionalJsonObject(get('extra'), source, record, 'extra');

    const existing = boardsById.get(boardId);
    if (!existing) {
      boardsById.set(boardId, {
        id: boardId,
        source: boardSource,
        name: boardName,
        domain,
        rankingBasis,
        metric,
        unit,
        direction,
        sourceDate,
        fetchedAt,
        sourceUrl,
        entries: [],
      });
    } else {
      const checks = [
        ['source', existing.source, boardSource],
        ['board', existing.name, boardName],
        ['domain', existing.domain, domain],
        ['ranking_basis', existing.rankingBasis, rankingBasis],
        ['metric', existing.metric, metric],
        ['unit', existing.unit, unit],
        ['direction', existing.direction, direction],
        ['source_date', existing.sourceDate, sourceDate],
        ['fetched_at', existing.fetchedAt, fetchedAt],
        ['source_url', existing.sourceUrl, sourceUrl],
      ];
      for (const [fieldName, prev, next] of checks) {
        if (prev !== next) {
          throw csvError(source, record, `board_id "${boardId}" inconsistent ${fieldName}: "${prev}" vs "${next}"`);
        }
      }
    }

    boardsById.get(boardId).entries.push({
      rank,
      model,
      organization,
      originalCategory,
      value,
      lowerBound,
      upperBound,
      votesOrCount,
      license,
      openWeights,
      extra,
    });
  }

  const hfRows = parseCsv(hfBenchmarksCsvText, { strict: true, source: hfBenchmarksSource });
  const hfCol = validateCsvHeader(hfRows, MODEL_HF_COLUMNS, hfBenchmarksSource);
  const hfExpectedCols = MODEL_HF_COLUMNS.length;
  const hfBenchmarks = [];
  for (let i = 1; i < hfRows.length; i += 1) {
    const record = i + 1;
    const row = hfRows[i];
    if (row.length !== hfExpectedCols) {
      throw csvError(hfBenchmarksSource, record, `expected ${hfExpectedCols} columns, found ${row.length}`);
    }
    const get = (name) => row[hfCol[name]];
    const req = (name) => {
      const v = get(name).trim();
      if (!v) throw csvError(hfBenchmarksSource, record, `${name} is required`);
      return v;
    };
    const opt = (name) => {
      const v = get(name).trim();
      return v === '' ? null : v;
    };
    hfBenchmarks.push({
      domain: req('domain'),
      originalField: req('original_field'),
      benchmark: req('benchmark'),
      leader: opt('leader'),
      entries: parseNonNegIntStrict(get('entries'), hfBenchmarksSource, record, 'entries'),
      dataset: opt('dataset'),
      collectedDetails: parseOptionalBoolStrict(get('collected_details'), hfBenchmarksSource, record, 'collected_details', true),
      fetchedAt: req('fetched_at'),
      sourceUrl: parseHttpsUrl(get('source_url'), hfBenchmarksSource, record, 'source_url'),
    });
  }

  const allBoards = [...boardsById.values()];
  const boards = includeArtificialAnalysis
    ? allBoards
    : allBoards.filter((b) => b.source !== ARTIFICIAL_ANALYSIS_SOURCE);

  const knownSourceNames = new Set(MODEL_SOURCES.map((s) => s.name));
  const extraSources = [...new Set(boards.map((b) => b.source))].filter((name) => !knownSourceNames.has(name));
  const orderedSources = [
    ...MODEL_SOURCES,
    ...extraSources.map((name) => ({ name, defaultUrl: boards.find((b) => b.source === name)?.sourceUrl ?? 'https://huggingface.co' })),
  ];

  const sources = orderedSources.map(({ name, defaultUrl }) => {
    if (!includeArtificialAnalysis && name === ARTIFICIAL_ANALYSIS_SOURCE) {
      return {
        name,
        status: 'excluded',
        reason: ARTIFICIAL_ANALYSIS_EXCLUDED_REASON,
        sourceUrl: defaultUrl,
        boardCount: 0,
        entryCount: 0,
      };
    }
    const matched = boards.filter((b) => b.source === name);
    const entryCount = matched.reduce((sum, b) => sum + b.entries.length, 0);
    return {
      name,
      status: matched.length > 0 ? 'ok' : 'empty',
      reason: matched.length > 0 ? null : '当前快照未包含该来源数据',
      sourceUrl: defaultUrl,
      boardCount: matched.length,
      entryCount,
    };
  });

  return {
    source,
    hfBenchmarksSource,
    snapshotDate,
    artificialAnalysisIncluded: includeArtificialAnalysis,
    sources,
    boards,
    hfBenchmarks,
  };
}

export function serialize(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const curated = await generate();
    const skills = buildSkillSnapshot(await readFile(join(root, '..', SKILL_SOURCE), 'utf8'));
    const mcp = buildMcpSnapshot(await readFile(join(root, '..', MCP_SOURCE), 'utf8'));
    const models = buildCompositeModelLeaderboardsSnapshot(
      JSON.parse(await readFile(join(root, '..', COMPOSITE_RAW_SOURCE), 'utf8')),
      JSON.parse(await readFile(join(root, COMPOSITE_ALIASES_FILE), 'utf8')),
    );
    const repositorySummary = ({ repositories }) => `${repositories.length} repositories (GitHub Stars > ${MIN_REPOSITORY_STARS})`;
    const snapshots = [
      { file: 'curated.json', data: curated, summary: `${curated.count} plugins (${curated.rule})` },
      { file: 'skill-repositories.json', data: skills, summary: repositorySummary(skills) },
      { file: 'mcp-repositories.json', data: mcp, summary: repositorySummary(mcp) },
      {
        file: 'model-leaderboards.json',
        data: models,
        summary: models.boards.reduce((n, b) => n + b.entries.length, 0) + ' composite entries across ' + models.boards.length + ' AA-style boards (mode=' + models.distributionMode + ')',
      },
    ];
    const check = process.argv.includes('--check');
    for (const { file, data, summary } of snapshots) {
      const out = `src/data/${file}`;
      const path = join(root, out);
      const next = serialize(data);
      const current = await readFile(path, 'utf8').catch((error) => {
        if (error.code === 'ENOENT') return '';
        throw error;
      });
      if (check) {
        if (current.replace(/\r\n/g, '\n') !== next) {
          throw new Error(`${out} is missing or out of date. Run npm run data.`);
        }
        console.log(`${file} matches ${data.source}: ${summary}.`);
      } else {
        if (current !== next) await writeFile(path, next, 'utf8');
        console.log(`${out}: ${summary} from ${data.source}.`);
      }
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
