import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { sha1Hex } from './util.mjs';
import { readZipArchive } from './zip-reader.mjs';
import { readWebpDimensions } from './webp.mjs';

export const THUMBNAIL_MAX_SIDE = 280;
export const THUMBNAIL_MAX_BYTES = 20 * 1024;
export const THUMBNAIL_QUALITY = 50;
export const THUMBNAIL_SETTINGS_VERSION = 2;
export const THUMBNAIL_DIRECTORY = 'thumbnails';

const execFileAsync = promisify(execFile);
const scriptDir = dirname(fileURLToPath(import.meta.url));
const encoderScript = resolve(scriptDir, '..', 'encode-thumbnails.py');
const REMOTE_CACHE_DIR = 'inspiration-images';
const REMOTE_CACHE_VERSION = 'v1';
const FETCH_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
  accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
};
const IMAGE_REPO_ALIASES = new Map([
  ['evolinkai/awesome-gpt-image-2-api-and-prompts', 'awesome-gpt-image-2-API-Prompts'],
]);

function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function thumbnailPathForCase(caseId) {
  return `${THUMBNAIL_DIRECTORY}/${sha1Hex(caseId)}.webp`;
}

function safeWebpPath(value) {
  if (typeof value !== 'string' || !value || value.length > 300) return false;
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0') || !/\.webp$/i.test(value)) return false;
  return value.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..');
}

function validThumbnailBytes(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0 || bytes.length > THUMBNAIL_MAX_BYTES) return undefined;
  const dimensions = readWebpDimensions(bytes);
  if (!dimensions || Math.max(dimensions.width, dimensions.height) > THUMBNAIL_MAX_SIDE) return undefined;
  return dimensions;
}

function repoKeyFromRepository(repository) {
  try {
    const url = new URL(repository);
    if (url.hostname.toLowerCase() !== 'github.com') return undefined;
    const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length < 2) return undefined;
    return `${parts[0].toLowerCase()}/${parts[1].replace(/\.git$/i, '').toLowerCase()}`;
  } catch {
    return undefined;
  }
}

export function buildLocalRepoMap(sources) {
  const map = new Map();
  for (const source of sources) {
    if (!source?.included || !source.repository || !source.id) continue;
    const key = repoKeyFromRepository(source.repository);
    if (key) map.set(key, source.id);
  }
  for (const [key, id] of IMAGE_REPO_ALIASES) {
    if (!map.has(key) && sources.some((source) => source?.included && source.id === id)) map.set(key, id);
  }
  return map;
}

function safeDecodedSegment(value) {
  try {
    const decoded = decodeURIComponent(value);
    if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) return undefined;
    return decoded;
  } catch {
    return undefined;
  }
}

function localFileForParts(owner, repo, pathParts, repoMap, repoRoot) {
  const localDir = repoMap.get(`${owner.toLowerCase()}/${repo.toLowerCase()}`);
  if (!localDir) return undefined;
  const base = resolve(repoRoot, 'thirdparty', localDir);
  const file = resolve(base, ...pathParts);
  if (file !== base && !file.startsWith(`${base}${sep}`)) return undefined;
  if (!existsSync(file)) return undefined;
  try {
    if (!statSync(file).isFile()) return undefined;
  } catch {
    return undefined;
  }
  return file;
}

export function localFileForImageUrl(imageUrl, repoMap, repoRoot) {
  let url;
  try { url = new URL(imageUrl); } catch { return undefined; }
  const host = url.hostname.toLowerCase();
  const rawParts = url.pathname.split('/').filter(Boolean);
  if (rawParts.length === 0) return undefined;
  let owner;
  let repo;
  let pathParts;
  if (host === 'raw.githubusercontent.com') {
    if (rawParts.length < 4) return undefined;
    owner = rawParts[0];
    repo = rawParts[1];
    if (rawParts[2] === 'refs' && (rawParts[3] === 'heads' || rawParts[3] === 'tags')) {
      if (rawParts.length < 6) return undefined;
      pathParts = rawParts.slice(5);
    } else {
      pathParts = rawParts.slice(3);
    }
  } else if (host === 'github.com') {
    if (rawParts.length < 5 || rawParts[2] !== 'blob') return undefined;
    owner = rawParts[0];
    repo = rawParts[1];
    pathParts = rawParts.slice(4);
  } else if (host === 'cdn.jsdelivr.net') {
    const match = url.pathname.match(/^\/gh\/([^/]+)\/([^/@]+)@[^/]+\/(.+)$/);
    if (!match) return undefined;
    owner = match[1];
    repo = match[2];
    pathParts = match[3].split('/');
  } else {
    return undefined;
  }
  if (!owner || !repo || !pathParts || pathParts.length === 0) return undefined;
  const decodedParts = [];
  for (const part of pathParts) {
    const decoded = safeDecodedSegment(part);
    if (!decoded) return undefined;
    decodedParts.push(decoded);
  }
  return localFileForParts(owner, repo, decodedParts, repoMap, repoRoot);
}

function decodeCamoTarget(imageUrl) {
  try {
    const url = new URL(imageUrl);
    if (url.hostname.toLowerCase() !== 'camo.githubusercontent.com') return undefined;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return undefined;
    const target = Buffer.from(parts[1], 'hex').toString('utf8');
    if (!/^https?:\/\//i.test(target)) return undefined;
    return target;
  } catch {
    return undefined;
  }
}

function applyProxyTemplate(template, target) {
  if (!template) return undefined;
  if (template.includes('{url}')) return template.replaceAll('{url}', encodeURIComponent(target));
  return `${template}${template.includes('?') ? '&' : '?'}url=${encodeURIComponent(target)}`;
}

async function fetchImageBytes(url) {
  const response = await fetch(url, {
    headers: FETCH_HEADERS,
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.startsWith('text/') || contentType.startsWith('application/json')) {
    throw new Error(`unexpected content type ${contentType || 'unknown'}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw new Error('empty response');
  return bytes;
}

function isTransientFetchError(error) {
  const status = error && typeof error === 'object' ? error.status : undefined;
  return typeof status !== 'number' || status >= 500 || status === 429;
}

async function fetchWithRetry(url) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await fetchImageBytes(url);
    } catch (error) {
      lastError = error;
      if (attempt === 0 && isTransientFetchError(error)) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 750));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function remoteCachePaths(pluginRoot, imageUrl) {
  const key = `${REMOTE_CACHE_VERSION}-${sha256Hex(imageUrl)}`;
  const dir = join(pluginRoot, '.cache', REMOTE_CACHE_DIR);
  return {
    dir,
    bytes: join(dir, `${key}.bin`),
    meta: join(dir, `${key}.json`),
  };
}

async function downloadRemoteImage(imageUrl, { pluginRoot, proxyTemplate, refresh }) {
  const cache = remoteCachePaths(pluginRoot, imageUrl);
  if (!refresh && existsSync(cache.bytes)) {
    try {
      const bytes = await readFile(cache.bytes);
      if (bytes.length > 0) {
        let meta = {};
        try { meta = JSON.parse(await readFile(cache.meta, 'utf8')); } catch { /* use defaults */ }
        return { ok: true, path: cache.bytes, sourceType: meta.sourceType === 'proxy' ? 'proxy' : 'remote' };
      }
    } catch {
      /* fall through to a fresh download */
    }
  }
  const directTarget = decodeCamoTarget(imageUrl) || imageUrl;
  const attempts = [{ sourceType: 'remote', url: directTarget }];
  if (proxyTemplate) attempts.push({ sourceType: 'proxy', url: applyProxyTemplate(proxyTemplate, directTarget) });
  const errors = [];
  for (const attempt of attempts) {
    try {
      const bytes = await fetchWithRetry(attempt.url);
      await mkdir(cache.dir, { recursive: true });
      await writeFile(cache.bytes, bytes);
      await writeFile(cache.meta, `${JSON.stringify({ sourceType: attempt.sourceType, url: imageUrl }, null, 2)}\n`);
      return { ok: true, path: cache.bytes, sourceType: attempt.sourceType };
    } catch (error) {
      errors.push(`${attempt.sourceType}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return {
    ok: false,
    error: `${errors.join('; ')}${proxyTemplate ? '' : '; no build-time image proxy configured'}`,
  };
}

function caseKey(libraryId, caseId) {
  return `${libraryId}\u0000${caseId}`;
}

async function loadPreviousThumbnails(libraryData, packagesRoot) {
  const result = new Map();
  if (!existsSync(packagesRoot)) return result;
  for (const { library } of libraryData) {
    const file = join(packagesRoot, `${library.id}.zip`);
    if (!existsSync(file)) continue;
    let archive;
    try {
      archive = readZipArchive(await readFile(file));
    } catch {
      continue;
    }
    for (const name of archive.names) {
      if (!/^cases\/.*\.json$/i.test(name)) continue;
      let parsed;
      try {
        parsed = JSON.parse(archive.read(name).toString('utf8'));
      } catch {
        continue;
      }
      if (!parsed || parsed.libraryId !== library.id || !Array.isArray(parsed.cases)) continue;
      for (const item of parsed.cases) {
        if (!item || typeof item.id !== 'string' || typeof item.image !== 'string') continue;
        if (!safeWebpPath(item.thumbnail) || !archive.entries.has(item.thumbnail)) continue;
        let bytes;
        try { bytes = archive.read(item.thumbnail); } catch { continue; }
        const dimensions = validThumbnailBytes(bytes);
        if (!dimensions) continue;
        result.set(caseKey(library.id, item.id), {
          image: item.image,
          thumbnail: item.thumbnail,
          bytes,
          width: dimensions.width,
          height: dimensions.height,
        });
      }
    }
  }
  return result;
}

async function loadPreviousReport(reportPath) {
  const empty = { items: new Map(), failures: new Map(), tools: null, settings: null };
  if (!existsSync(reportPath)) return empty;
  let report;
  try {
    report = JSON.parse(await readFile(reportPath, 'utf8'));
  } catch {
    return empty;
  }
  for (const item of Array.isArray(report?.thumbnailItems) ? report.thumbnailItems : []) {
    if (!item || typeof item.libraryId !== 'string' || typeof item.caseId !== 'string') continue;
    empty.items.set(caseKey(item.libraryId, item.caseId), item);
  }
  for (const item of Array.isArray(report?.thumbnailFailures) ? report.thumbnailFailures : []) {
    if (!item || typeof item.libraryId !== 'string' || typeof item.caseId !== 'string') continue;
    empty.failures.set(caseKey(item.libraryId, item.caseId), item);
  }
  if (report?.thumbnailTools && typeof report.thumbnailTools === 'object') empty.tools = report.thumbnailTools;
  if (report?.thumbnailSettings && typeof report.thumbnailSettings === 'object') empty.settings = report.thumbnailSettings;
  return empty;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      results[current] = await fn(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

async function runEncoder(jobs, { tempDir, workers = 8 }) {
  if (jobs.length === 0) return { results: [], tools: null };
  const manifestPath = join(tempDir, 'jobs.json');
  const resultPath = join(tempDir, 'results.json');
  const outputDir = join(tempDir, 'out');
  await mkdir(outputDir, { recursive: true });
  const manifest = {
    maxSide: THUMBNAIL_MAX_SIDE,
    maxBytes: THUMBNAIL_MAX_BYTES,
    quality: THUMBNAIL_QUALITY,
    jobs: jobs.map((job) => ({ id: job.id, source: job.source, output: `${job.id}.webp` })),
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const python = process.env.INSPIRATION_PYTHON || 'python3';
  try {
    await execFileAsync(python, [
      encoderScript,
      '--manifest', manifestPath,
      '--result', resultPath,
      '--output-dir', outputDir,
      '--workers', String(workers),
    ], { maxBuffer: 8 * 1024 * 1024, timeout: 600000 });
  } catch (error) {
    const stderr = error && typeof error === 'object' && 'stderr' in error ? String(error.stderr) : '';
    throw new Error(`thumbnail encoder failed: ${error instanceof Error ? error.message : String(error)}${stderr ? `\n${stderr}` : ''}`);
  }
  let payload;
  try {
    payload = JSON.parse(await readFile(resultPath, 'utf8'));
  } catch {
    throw new Error('thumbnail encoder did not produce a valid result JSON');
  }
  return { results: Array.isArray(payload.results) ? payload.results : [], tools: payload.tools ?? null, outputDir };
}

function emptySummary() {
  return {
    available: 0,
    missing: 0,
    bytes: 0,
    maxBytes: 0,
    maxDimension: 0,
    reused: 0,
    sourceTypes: { local: 0, remote: 0, proxy: 0, 'video-frame': 0, reused: 0 },
  };
}

function addSummary(summary, outcome) {
  if (outcome.kind === 'success') {
    summary.available += 1;
    summary.bytes += outcome.bytes.length;
    summary.maxBytes = Math.max(summary.maxBytes, outcome.bytes.length);
    summary.maxDimension = Math.max(summary.maxDimension, outcome.width, outcome.height);
    if (outcome.reused) summary.reused += 1;
    if (Object.prototype.hasOwnProperty.call(summary.sourceTypes, outcome.sourceType)) summary.sourceTypes[outcome.sourceType] += 1;
  } else {
    summary.missing += 1;
  }
}

export async function attachThumbnails({
  pluginRoot,
  repoRoot,
  sources,
  libraryData,
  packagesRoot,
  reportPath,
  proxyTemplate,
  refresh = false,
  dryRun = false,
}) {
  const previousReport = dryRun || !refresh
    ? await loadPreviousReport(reportPath)
    : { items: new Map(), failures: new Map(), tools: null, settings: null };
  const settings = {
    version: THUMBNAIL_SETTINGS_VERSION,
    maxSide: THUMBNAIL_MAX_SIDE,
    maxBytes: THUMBNAIL_MAX_BYTES,
    quality: THUMBNAIL_QUALITY,
  };
  const settingsMatch = previousReport.settings?.version === settings.version
    && previousReport.settings?.maxSide === settings.maxSide
    && previousReport.settings?.maxBytes === settings.maxBytes
    && previousReport.settings?.quality === settings.quality;
  const previous = !refresh && settingsMatch ? await loadPreviousThumbnails(libraryData, packagesRoot) : new Map();
  const outcomes = new Map();
  const needs = [];

  for (const { library, cases } of libraryData) {
    for (const caseItem of cases) {
      const key = caseKey(library.id, caseItem.id);
      const previousThumb = previous.get(key);
      if (!refresh && previousThumb && previousThumb.image === caseItem.image) {
        const oldMeta = previousReport.items.get(key);
        const acquiredFrom = oldMeta?.sourceType === 'reused'
          ? oldMeta?.acquiredFrom
          : oldMeta?.sourceType;
        outcomes.set(key, {
          kind: 'success',
          bytes: previousThumb.bytes,
          path: thumbnailPathForCase(caseItem.id),
          width: previousThumb.width,
          height: previousThumb.height,
          sourceType: acquiredFrom ?? 'reused',
          reused: true,
          ...(oldMeta?.sourceHash ? { sourceHash: oldMeta.sourceHash } : {}),
        });
        continue;
      }
      if (dryRun) {
        const oldFailure = previousReport.failures.get(key);
        outcomes.set(key, {
          kind: 'missing',
          error: oldFailure?.error ?? 'dry-run: thumbnail is absent from the committed package',
        });
        continue;
      }
      needs.push({ libraryId: library.id, caseItem });
    }
  }

  let tools = previousReport.tools;
  if (needs.length > 0) {
    const repoMap = buildLocalRepoMap(sources);
    const byUrl = new Map();
    for (const need of needs) {
      const { libraryId, caseItem } = need;
      const list = byUrl.get(caseItem.image) ?? [];
      list.push({ libraryId, caseItem });
      byUrl.set(caseItem.image, list);
    }
    const groups = [...byUrl.entries()];
    const probes = await mapLimit(groups, 8, async ([imageUrl, group]) => {
      const local = localFileForImageUrl(imageUrl, repoMap, repoRoot);
      if (local) return { imageUrl, group, ok: true, sourcePath: local, sourceType: 'local' };
      const remote = await downloadRemoteImage(imageUrl, { pluginRoot, proxyTemplate, refresh });
      if (!remote.ok) return { imageUrl, group, ok: false, error: remote.error };
      return { imageUrl, group, ok: true, sourcePath: remote.path, sourceType: remote.sourceType };
    });
    const tempDir = await mkdtemp(join(tmpdir(), 'mc-inspiration-thumbnails-'));
    try {
      const jobs = [];
      for (const probe of probes) {
        if (!probe.ok) {
          for (const { libraryId, caseItem } of probe.group) {
            outcomes.set(caseKey(libraryId, caseItem.id), { kind: 'missing', error: probe.error });
          }
          continue;
        }
        const job = {
          id: sha1Hex(probe.imageUrl),
          source: probe.sourcePath,
          imageUrl: probe.imageUrl,
          group: probe.group,
          sourceType: probe.sourceType,
        };
        jobs.push(job);
      }
      if (jobs.length > 0) {
        const encoded = await runEncoder(jobs, { tempDir });
        if (encoded.tools) tools = encoded.tools;
        const resultById = new Map(encoded.results.map((result) => [result.id, result]));
        for (const job of jobs) {
          const result = resultById.get(job.id);
          const failGroup = (error) => {
            for (const { libraryId, caseItem } of job.group) {
              outcomes.set(caseKey(libraryId, caseItem.id), { kind: 'missing', error });
            }
          };
          if (!result) {
            failGroup('thumbnail encoder returned no result');
            continue;
          }
          if (result.status === 'error') {
            throw new Error(`thumbnail generation failed for ${job.imageUrl}: ${result.error ?? 'unknown error'}`);
          }
          if (result.status !== 'ok') {
            failGroup(result.error || 'thumbnail source unavailable');
            continue;
          }
          let bytes;
          try {
            bytes = await readFile(join(encoded.outputDir, `${job.id}.webp`));
          } catch {
            throw new Error(`thumbnail output missing for ${job.imageUrl}`);
          }
          const dimensions = validThumbnailBytes(bytes);
          if (!dimensions) throw new Error(`thumbnail output exceeds constraints for ${job.imageUrl}`);
          const effectiveSourceType = result.frame ? 'video-frame' : job.sourceType;
          for (const { libraryId, caseItem } of job.group) {
            outcomes.set(caseKey(libraryId, caseItem.id), {
              kind: 'success',
              bytes,
              path: thumbnailPathForCase(caseItem.id),
              width: dimensions.width,
              height: dimensions.height,
              sourceType: effectiveSourceType,
              ...(result.sourceHash ? { sourceHash: result.sourceHash } : {}),
            });
          }
        }
      }
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  }

  const files = new Map();
  const items = [];
  const failures = [];
  const librarySummaries = new Map();
  const sourceSummaries = new Map();
  for (const { library, cases } of libraryData) {
    const librarySummary = emptySummary();
    const libraryFiles = new Map();
    for (const caseItem of cases) {
      const key = caseKey(library.id, caseItem.id);
      let outcome = outcomes.get(key);
      if (!outcome) {
        // Every case should have an outcome; preserve the case without a thumbnail if one is missing.
        outcome = { kind: 'missing', error: 'no thumbnail result' };
      }
      const sourceSummary = sourceSummaries.get(caseItem.sourceId) ?? emptySummary();
      sourceSummaries.set(caseItem.sourceId, sourceSummary);
      if (outcome.kind === 'success') {
        caseItem.thumbnail = outcome.path;
        libraryFiles.set(caseItem.id, outcome.bytes);
        addSummary(librarySummary, outcome);
        addSummary(sourceSummary, outcome);
        items.push({
          libraryId: library.id,
          caseId: caseItem.id,
          sourceId: caseItem.sourceId,
          image: caseItem.image,
          thumbnail: outcome.path,
          bytes: outcome.bytes.length,
          width: outcome.width,
          height: outcome.height,
          sourceType: outcome.sourceType,
          ...(outcome.reused ? { reused: true } : {}),
          ...(outcome.sourceHash ? { sourceHash: outcome.sourceHash } : {}),
        });
      } else {
        addSummary(librarySummary, outcome);
        addSummary(sourceSummary, outcome);
        failures.push({
          libraryId: library.id,
          caseId: caseItem.id,
          sourceId: caseItem.sourceId,
          image: caseItem.image,
          status: 'missing',
          error: outcome.error ?? 'thumbnail unavailable',
        });
      }
    }
    files.set(library.id, libraryFiles);
    librarySummaries.set(library.id, librarySummary);
  }

  const totals = emptySummary();
  for (const summary of librarySummaries.values()) {
    totals.available += summary.available;
    totals.missing += summary.missing;
    totals.bytes += summary.bytes;
    totals.maxBytes = Math.max(totals.maxBytes, summary.maxBytes);
    totals.maxDimension = Math.max(totals.maxDimension, summary.maxDimension);
    totals.reused += summary.reused;
    for (const [key, count] of Object.entries(summary.sourceTypes)) totals.sourceTypes[key] += count;
  }
  return { files, items, failures, tools, settings, totals, libraries: librarySummaries, sources: sourceSummaries };
}
