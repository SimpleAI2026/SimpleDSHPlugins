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
import { attachThumbnails } from './inspiration/lib/thumbnails.mjs';
import { buildZip } from './inspiration/lib/zip-writer.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(scriptDir, '..');
const repoRoot = resolve(pluginRoot, '..');
const packagesRoot = join(pluginRoot, 'assets', 'inspiration');
const registryPath = join(scriptDir, 'inspiration', 'sources.json');
const reportPath = join(scriptDir, 'inspiration', 'build-report.json');
const dryRun = process.argv.includes('--dry-run');
const refreshThumbnails = process.argv.includes('--refresh-thumbnails');
const proxyTemplate = process.env.INSPIRATION_IMAGE_PROXY?.trim() || '';

const LIBRARIES = [
  { id: 'gpt-images', name: 'GPT Images', description: 'GPT Image 2 / 2.5 / 2.6 案例库' },
  { id: 'nano-banana', name: 'Nano Banana', description: 'Nano Banana / Nano Banana Pro 案例库' },
  { id: 'styles', name: '风格图鉴', description: '手绘风格、排版图型与单色配方' },
  { id: 'seedance', name: 'Seedance', description: 'Seedance 2 / 2.5 等 Seedance 系列视频案例库' },
  { id: 'ad-video', name: '广告视频', description: '广告与营销视频提示词案例库' },
  { id: 'other-videos', name: '其他视频', description: 'Grok Imagine、Hailuo / 海螺、Wan 等视频模型案例库' },
];
const VIDEO_LIBRARIES = new Set(['seedance', 'ad-video', 'other-videos']);
const LIBRARY_IDS = new Set(LIBRARIES.map((library) => library.id));
const MIN_CASE_COUNTS = {
  'gpt-images': 1300,
  'nano-banana': 600,
  styles: 620,
  seedance: 279,
  'ad-video': 52,
  'other-videos': 427,
};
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

function validateSourceRouting(source) {
  const hasLibrary = typeof source.library === 'string' && source.library.length > 0;
  const hasRoutes = Array.isArray(source.libraryRoutes) && source.libraryRoutes.length > 0;
  if (hasLibrary === hasRoutes) {
    throw new Error(`included source must declare exactly one of library or libraryRoutes: ${source.id}`);
  }
  if (hasLibrary) {
    if (!LIBRARY_IDS.has(source.library)) throw new Error(`unknown library ${source.library}: ${source.id}`);
    return [source.library];
  }
  const targets = [];
  const routedModels = new Set();
  for (const route of source.libraryRoutes) {
    if (!route || typeof route.library !== 'string' || !LIBRARY_IDS.has(route.library)) {
      throw new Error(`invalid library route ${route?.library ?? '?'}: ${source.id}`);
    }
    if (!Array.isArray(route.models) || route.models.length === 0 || route.models.some((model) => typeof model !== 'string' || !model.trim())) {
      throw new Error(`invalid routed models for ${source.id}: ${route.library}`);
    }
    for (const model of route.models) {
      if (routedModels.has(model)) throw new Error(`duplicate library route for model ${model}: ${source.id}`);
      routedModels.add(model);
    }
    targets.push(route.library);
  }
  return [...new Set(targets)];
}

function sortedSourcesForLibrary(sources, libraryId, sourceLibraries) {
  return sources
    .filter((source) => source.included && sourceLibraries.get(source.id)?.includes(libraryId))
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
}

function caseListJson(libraryId, cases) {
  return { caseSchemaVersion: CASE_SCHEMA_VERSION, libraryId, cases };
}

function validateCase(caseItem, libraryId) {
  if (!LIBRARY_IDS.has(libraryId)) throw new Error(`invalid case ${caseItem.id ?? '?'}: unknown library ${libraryId}`);
  if (Object.prototype.hasOwnProperty.call(caseItem, 'libraryId')) throw new Error(`invalid case ${caseItem.id ?? '?'}: internal libraryId field`);
  const required = ['id', 'name', 'type', 'prompt', 'description', 'source', 'sourceId', 'image', 'category'];
  for (const key of required) {
    if (typeof caseItem[key] !== 'string' || !caseItem[key].trim()) throw new Error(`invalid case ${caseItem.id ?? '?'}: missing ${key}`);
  }
  if (caseItem.type !== 'image' && caseItem.type !== 'video') throw new Error(`invalid case ${caseItem.id}: type`);
  if (VIDEO_LIBRARIES.has(libraryId) && caseItem.type !== 'video') throw new Error(`invalid case ${caseItem.id}: video library requires type video`);
  if (!VIDEO_LIBRARIES.has(libraryId) && caseItem.type !== 'image') throw new Error(`invalid case ${caseItem.id}: image library requires type image`);
  if (libraryId !== 'styles' && !MODEL_CATEGORIES.includes(caseItem.category)) throw new Error(`invalid case ${caseItem.id}: category ${caseItem.category}`);
  if (!/^https?:\/\//i.test(caseItem.image)) throw new Error(`invalid case ${caseItem.id}: image must be a URL in this build`);
}

function dedupeSources(sources, allResults, caseLibraries) {
  const entriesByLibrary = new Map(LIBRARIES.map((library) => [library.id, []]));
  for (const source of [...sources].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))) {
    const result = allResults.get(source.id);
    if (!result) continue;
    for (const caseItem of result.cases) {
      const libraryId = caseLibraries.get(caseItem);
      if (!libraryId || !entriesByLibrary.has(libraryId)) throw new Error(`case has no valid library: ${caseItem.id}`);
      entriesByLibrary.get(libraryId).push({ source, caseItem });
    }
  }
  const libraryStats = new Map();
  for (const library of LIBRARIES) {
    const libraryId = library.id;
    const seen = new Map();
    const cases = [];
    const keptBySource = new Map();
    for (const { source, caseItem } of entriesByLibrary.get(libraryId) ?? []) {
      const result = allResults.get(source.id);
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
    libraryStats.set(libraryId, { cases, keptBySource });
  }
  return libraryStats;
}

async function main() {
  const registry = await readJson(registryPath);
  if (!Array.isArray(registry.sources) || registry.sources.length !== 34) {
    throw new Error('source registry must contain 34 candidates');
  }
  const included = registry.sources.filter((source) => source.included);
  const sourceLibraries = new Map();
  for (const source of included) {
    for (const key of ['id', 'name', 'repository', 'commit', 'license', 'attribution']) {
      if (!source[key]) throw new Error(`included source missing ${key}: ${source.id}`);
    }
    sourceLibraries.set(source.id, validateSourceRouting(source));
  }
  const allResults = new Map();
  const caseLibraries = new WeakMap();
  for (const source of included) {
    const result = await extractSource(source, { root: repoRoot, repoDir: source.id });
    result.duplicateDrop = 0;
    const targetLibraries = sourceLibraries.get(source.id) ?? [];
    result.cases = result.cases.map((candidate) => {
      const { libraryId, ...caseItem } = candidate;
      const targetLibrary = libraryId ?? source.library;
      if (!targetLibrary || !targetLibraries.includes(targetLibrary)) {
        throw new Error(`${source.id}: case ${caseItem.id ?? '?'} has invalid target library ${targetLibrary ?? '?'}`);
      }
      caseLibraries.set(caseItem, targetLibrary);
      return caseItem;
    });
    allResults.set(source.id, result);
    console.log(`${source.id}: raw=${result.rawCount} keptBeforeDedup=${result.cases.length} dropped=${JSON.stringify(result.dropped)}`);
  }
  const deduped = dedupeSources(included, allResults, caseLibraries);
  const libraryData = [];
  for (const library of LIBRARIES) {
    const { cases, keptBySource } = deduped.get(library.id) ?? { cases: [], keptBySource: new Map() };
    const sources = sortedSourcesForLibrary(registry.sources, library.id, sourceLibraries)
      .filter((source) => (keptBySource.get(source.id) ?? 0) > 0);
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
  const sourceLibraryCounts = new Map();
  for (const { library, keptBySource } of libraryData) {
    for (const [sourceId, count] of keptBySource) {
      const counts = sourceLibraryCounts.get(sourceId) ?? {};
      counts[library.id] = count;
      sourceLibraryCounts.set(sourceId, counts);
    }
  }
  const thumbnails = await attachThumbnails({
    pluginRoot,
    repoRoot,
    sources: registry.sources,
    libraryData,
    packagesRoot,
    reportPath,
    proxyTemplate,
    refresh: refreshThumbnails,
    dryRun,
  });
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
    const libraryThumbnailFiles = thumbnails.files.get(library.id) ?? new Map();
    for (const caseItem of cases) {
      if (!caseItem.thumbnail) continue;
      const bytes = libraryThumbnailFiles.get(caseItem.id);
      if (!bytes) throw new Error(`missing thumbnail bytes for ${caseItem.id}`);
      entries.push({ name: caseItem.thumbnail, data: bytes, compress: 'store' });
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
    totals: {
      cases: index.total,
      assetsBytes: assetsSize,
      packages: packages.length,
      thumbnails: thumbnails.totals,
    },
    thumbnailTools: thumbnails.tools,
    thumbnailSettings: thumbnails.settings,
    thumbnailItems: thumbnails.items,
    thumbnailFailures: thumbnails.failures,
    libraries: packages.map((pkg) => ({
      id: pkg.manifest.id,
      caseCount: pkg.caseCount,
      caseFiles: pkg.manifest.caseFiles.length,
      package: pkg.name,
      packageBytes: pkg.bytes.length,
      sources: pkg.manifest.sources.map((source) => source.id),
      thumbnail: thumbnails.libraries.get(pkg.manifest.id),
    })),
    candidates: registry.sources.map((source) => {
      if (!source.included) return { id: source.id, included: false, reason: source.reason };
      const result = allResults.get(source.id);
      const libraries = sourceLibraries.get(source.id) ?? [];
      const counts = sourceLibraryCounts.get(source.id) ?? {};
      return {
        id: source.id,
        included: true,
        library: source.library ?? null,
        libraries,
        libraryCounts: Object.fromEntries(libraries.map((libraryId) => [libraryId, counts[libraryId] ?? 0])),
        rawCount: result.rawCount,
        keptBeforeDedup: result.cases.length,
        kept: result.kept ?? 0,
        dropped: result.dropped,
        duplicateDrop: result.duplicateDrop,
        imageMode: { url: result.imageUrl ?? 0, local: 0 },
        thumbnail: thumbnails.sources.get(source.id) ?? null,
      };
    }),
  };
  console.log(JSON.stringify({
    totals: report.totals,
    libraries: report.libraries.map(({ id, caseCount, package: packageName, packageBytes, thumbnail }) => ({ id, caseCount, package: packageName, packageBytes, thumbnail })),
    thumbnailFailureCount: report.thumbnailFailures.length,
    thumbnailFailures: report.thumbnailFailures.slice(0, 20),
  }, null, 2));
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
