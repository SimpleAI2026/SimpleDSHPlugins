#!/usr/bin/env node
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSource } from './inspiration/lib/adapters.mjs';
import { MODEL_CATEGORIES } from './inspiration/lib/categories.mjs';
import {
  CASE_SCHEMA_VERSION,
  MAX_INSPIRATION_BYTES,
  PACKAGE_FORMAT_VERSION,
  normalizePrompt,
  readJson,
  safeHttpUrl,
} from './inspiration/lib/util.mjs';
import { buildZip } from './inspiration/lib/zip-writer.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(scriptDir, '..');
const repoRoot = resolve(pluginRoot, '..');
const packagesRoot = join(pluginRoot, 'assets', 'inspiration');
const registryPath = join(scriptDir, 'inspiration', 'sources.json');
const reportPath = join(scriptDir, 'inspiration', 'build-report.json');
const dryRun = process.argv.includes('--dry-run');

const LIBRARIES = [
  { id: 'gpt-images', name: 'GPT Images', description: 'GPT Image 2 / 2.5 / 2.6 案例库' },
  { id: 'nano-banana', name: 'Nano Banana', description: 'Nano Banana / Nano Banana Pro 案例库' },
  { id: 'styles', name: '风格图鉴', description: '手绘风格、排版图型与单色配方' },
];
const MIN_CASE_COUNTS = { 'gpt-images': 1300, 'nano-banana': 600, styles: 620 };
const MAX_CASES_PER_FILE = 400;

function publicSource(source) {
  return {
    id: source.id,
    name: source.name,
    repository: source.repository,
    commit: source.commit,
    license: source.license,
    licenseNote: source.licenseNote,
    attribution: source.attribution,
  };
}

function sortedSourcesForLibrary(sources, libraryId) {
  return sources.filter((source) => source.included && source.library === libraryId).sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
}

function caseListJson(libraryId, cases) {
  return { caseSchemaVersion: CASE_SCHEMA_VERSION, libraryId, cases };
}

function validateCase(caseItem, libraryId) {
  const required = ['id', 'name', 'type', 'prompt', 'description', 'source', 'sourceId', 'image', 'category'];
  for (const key of required) {
    if (typeof caseItem[key] !== 'string' || !caseItem[key].trim()) throw new Error(`invalid case ${caseItem.id ?? '?'}: missing ${key}`);
  }
  if (caseItem.type !== 'image' && caseItem.type !== 'video') throw new Error(`invalid case ${caseItem.id}: type`);
  if (libraryId !== 'styles' && !MODEL_CATEGORIES.includes(caseItem.category)) throw new Error(`invalid case ${caseItem.id}: category ${caseItem.category}`);
  if (!/^https?:\/\//i.test(caseItem.image)) throw new Error(`invalid case ${caseItem.id}: image must be a URL in this build`);
}

function dedupeSources(sources, allResults) {
  const grouped = new Map();
  for (const source of sources) {
    if (!grouped.has(source.library)) grouped.set(source.library, []);
    grouped.get(source.library).push(source);
  }
  const libraryStats = new Map();
  for (const [libraryId, librarySources] of grouped) {
    const seen = new Map();
    const cases = [];
    const keptBySource = new Map();
    for (const source of librarySources.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))) {
      const result = allResults.get(source.id);
      if (!result) continue;
      for (const caseItem of result.cases) {
        validateCase(caseItem, libraryId);
        const key = `${caseItem.type}\u0000${normalizePrompt(caseItem.prompt)}`;
        const existing = seen.get(key);
        if (existing) {
          if (existing.sourceId === caseItem.sourceId) {
            // Different native IDs from the same publisher can legitimately share a
            // prompt (for example a re-title or re-export). Keep both so existing
            // favorites and stable IDs continue to resolve.
            cases.push(caseItem);
            keptBySource.set(caseItem.sourceId, (keptBySource.get(caseItem.sourceId) ?? 0) + 1);
            continue;
          }
          if (existing.sourceId !== caseItem.sourceId) {
            const attribution = {
              source: caseItem.source,
              sourceId: caseItem.sourceId,
              ...(caseItem.sourceUrl ? { sourceUrl: caseItem.sourceUrl } : {}),
              ...(caseItem.author ? { author: caseItem.author } : {}),
            };
            const list = existing.additionalAttributions ?? [];
            if (!list.some((item) => item.sourceId === attribution.sourceId && item.sourceUrl === attribution.sourceUrl)) {
              existing.additionalAttributions = [...list, attribution];
            }
          }
          result.duplicateDrop = (result.duplicateDrop ?? 0) + 1;
          continue;
        }
        seen.set(key, caseItem);
        cases.push(caseItem);
        keptBySource.set(caseItem.sourceId, (keptBySource.get(caseItem.sourceId) ?? 0) + 1);
      }
    }
    libraryStats.set(libraryId, { cases, keptBySource });
  }
  return libraryStats;
}

async function main() {
  const registry = await readJson(registryPath);
  if (!Array.isArray(registry.sources) || registry.sources.length !== 13) {
    throw new Error('source registry must contain 13 candidates');
  }
  const included = registry.sources.filter((source) => source.included);
  for (const source of included) {
    for (const key of ['id', 'name', 'repository', 'commit', 'license', 'attribution']) {
      if (!source[key]) throw new Error(`included source missing ${key}: ${source.id}`);
    }
  }
  const allResults = new Map();
  for (const source of included) {
    const result = await extractSource(source, { root: repoRoot, repoDir: source.id });
    result.duplicateDrop = 0;
    allResults.set(source.id, result);
    console.log(`${source.id}: raw=${result.rawCount} keptBeforeDedup=${result.cases.length} dropped=${JSON.stringify(result.dropped)}`);
  }
  const deduped = dedupeSources(included, allResults);
  const libraryData = [];
  for (const library of LIBRARIES) {
    const { cases, keptBySource } = deduped.get(library.id) ?? { cases: [], keptBySource: new Map() };
    const sources = sortedSourcesForLibrary(registry.sources, library.id);
    if (cases.length < MIN_CASE_COUNTS[library.id]) {
      throw new Error(`${library.id}: only ${cases.length} cases, expected at least ${MIN_CASE_COUNTS[library.id]}`);
    }
    const ids = new Set();
    for (const caseItem of cases) {
      if (ids.has(caseItem.id)) throw new Error(`duplicate case id: ${caseItem.id}`);
      ids.add(caseItem.id);
      const srcResult = allResults.get(caseItem.sourceId);
      if (!srcResult) throw new Error(`case from unknown/disabled source: ${caseItem.sourceId}`);
      srcResult.kept = (srcResult.kept ?? 0) + 1;
      srcResult.imageUrl = (srcResult.imageUrl ?? 0) + 1;
    }
    libraryData.push({ library, sources, cases, keptBySource });
  }
  const index = {
    formatVersion: PACKAGE_FORMAT_VERSION,
    libraries: [],
    total: 0,
  };
  const packages = [];
  for (const { library, sources, cases } of libraryData) {
    const sourceMeta = sources.map(publicSource);
    const caseFiles = [];
    for (let indexOffset = 0; indexOffset < cases.length; indexOffset += MAX_CASES_PER_FILE) {
      caseFiles.push(`cases/${String(caseFiles.length).padStart(3, '0')}.json`);
    }
    const manifest = {
      formatVersion: PACKAGE_FORMAT_VERSION,
      caseSchemaVersion: CASE_SCHEMA_VERSION,
      id: library.id,
      name: library.name,
      description: library.description,
      caseFiles,
      caseCount: cases.length,
      sources: sourceMeta,
    };
    const entries = [{ name: 'manifest.json', data: JSON.stringify(manifest), compress: 'deflate' }];
    for (let fileIndex = 0; fileIndex < caseFiles.length; fileIndex += 1) {
      const slice = cases.slice(fileIndex * MAX_CASES_PER_FILE, (fileIndex + 1) * MAX_CASES_PER_FILE);
      entries.push({ name: caseFiles[fileIndex], data: JSON.stringify(caseListJson(library.id, slice)), compress: 'deflate' });
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    const zip = buildZip(entries);
    const packageName = `${library.id}.zip`;
    packages.push({ name: packageName, bytes: zip, caseCount: cases.length, manifest });
    index.libraries.push({
      id: library.id,
      name: library.name,
      description: library.description,
      caseCount: cases.length,
      package: packageName,
      sources: sourceMeta,
    });
    index.total += cases.length;
  }
  const indexBytes = Buffer.from(`${JSON.stringify(index, null, 2)}\n`, 'utf8');
  const assetsSize = packages.reduce((sum, pkg) => sum + pkg.bytes.length, 0) + indexBytes.length;
  if (assetsSize > MAX_INSPIRATION_BYTES) {
    throw new Error(`inspiration assets ${assetsSize} exceed ${MAX_INSPIRATION_BYTES} bytes`);
  }
  const report = {
    formatVersion: PACKAGE_FORMAT_VERSION,
    caseSchemaVersion: CASE_SCHEMA_VERSION,
    totals: { cases: index.total, assetsBytes: assetsSize, packages: packages.length },
    libraries: packages.map((pkg) => ({
      id: pkg.manifest.id,
      caseCount: pkg.caseCount,
      caseFiles: pkg.manifest.caseFiles.length,
      package: pkg.name,
      packageBytes: pkg.bytes.length,
      sources: pkg.manifest.sources.map((source) => source.id),
    })),
    candidates: registry.sources.map((source) => {
      if (!source.included) return { id: source.id, included: false, reason: source.reason };
      const result = allResults.get(source.id);
      return {
        id: source.id,
        included: true,
        library: source.library,
        rawCount: result.rawCount,
        keptBeforeDedup: result.cases.length,
        kept: result.kept ?? 0,
        dropped: result.dropped,
        duplicateDrop: result.duplicateDrop,
        imageMode: { url: result.imageUrl ?? 0, local: 0 },
      };
    }),
  };
  console.log(JSON.stringify(report, null, 2));
  if (dryRun) {
    console.log(`dry run: would write ${index.total} cases in ${packages.length} packages, ${assetsSize} bytes`);
    return;
  }
  await rm(packagesRoot, { recursive: true, force: true });
  await mkdir(packagesRoot, { recursive: true });
  await writeFile(join(packagesRoot, 'index.json'), indexBytes);
  for (const pkg of packages) await writeFile(join(packagesRoot, pkg.name), pkg.bytes);
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${packages.length} case packages, ${index.total} cases, ${assetsSize} bytes to assets/inspiration`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exitCode = 1;
});
