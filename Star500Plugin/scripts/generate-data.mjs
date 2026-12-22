#!/usr/bin/env node
// 从 ../../docs/dsh-star-top500-<日期>.csv 生成 src/data/curated.json。
// 规则：只保留 GitHub Stars 严格大于 500 的行，按 Stars排名 升序；「功能」取「简介」原文。
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const docsDir = resolve(root, '..', 'docs');
const purposeCatalog = JSON.parse(await readFile(join(root, 'src/data/purposes.json'), 'utf8'));

export const MIN_STARS = 500;

// CSV 文件修改时间：docs/dsh-star-top500-2026-12-14.csv 为 2026-12-14 10:19:07，docs/dsh-star-top500-2026-12-21.csv 为 2026-12-21 17:03:06（Asia/Shanghai）。
// 固定写在这里，避免文件被复制后 mtime 变化导致生成结果不稳定。
export const UPDATED_AT = {
  'docs/dsh-star-top500-2026-12-14.csv': '2026-12-14 10:19',
  'docs/dsh-star-top500-2026-12-21.csv': '2026-12-21 17:03',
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

/** RFC 4180 CSV 解析：支持 BOM、CRLF、引号内逗号/换行与双引号转义。 */
export function parseCsv(text) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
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
  if (files.length === 0) throw new Error(`No docs/dsh-star-top500-<date>.csv found in ${docsDir}`);
  return files[files.length - 1];
}

export async function generate() {
  const source = await findSourceCsv();
  const text = await readFile(join(docsDir, source), 'utf8');
  return buildCurated(csvToRecords(text), `docs/${source}`);
}

export function serialize(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const data = await generate();
    const out = join(root, 'src/data/curated.json');
    const next = serialize(data);
    if (process.argv.includes('--check')) {
      const current = await readFile(out, 'utf8').catch(() => '');
      if (current.replace(/\r\n/g, '\n') !== next) {
        throw new Error('src/data/curated.json is missing or out of date. Run npm run data.');
      }
      console.log(`curated.json matches ${data.source}: ${data.count} plugins (${data.rule}).`);
    } else {
      await writeFile(out, next, 'utf8');
      console.log(`Wrote src/data/curated.json: ${data.count} plugins (${data.rule}) from ${data.source}.`);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
