import rawAwesome from './data/awesome-gpt-image-2.json';
import rawHandraw from './data/handraw-style.json';

export type InspirationMediaType = 'image' | 'video';

export interface InspirationCase {
  id: string;
  title: string;
  image: string;
  imageAlt: string;
  prompt: string;
  promptPreview: string;
  category: string;
  styles: string[];
  scenes: string[];
  featured: boolean;
  mediaType: InspirationMediaType;
  sourceLabel?: string;
  sourceUrl?: string;
  githubUrl?: string;
}

export interface InspirationSource {
  id: string;
  label: string;
  repository: string;
  version: string;
  updatedAt?: string;
  imageRevision?: string;
  license: string;
  attribution: string;
  categories: string[];
  styles: string[];
  scenes: string[];
  cases: InspirationCase[];
}

export interface InspirationSnapshot {
  plugin: string;
  version: string;
  repository: string;
  license: string;
}

export interface InspirationCatalog {
  schemaVersion: 1;
  snapshot: InspirationSnapshot;
  sources: InspirationSource[];
  total: number;
}

const MAX_CASES = 2000;
const MAX_PROMPT_LENGTH = 8000;
const SAFE_IMAGE_PATH = /^\/images\/[a-zA-Z0-9][a-zA-Z0-9._/-]*\.(?:png|jpe?g|webp)$/i;

const SOURCE_META = {
  'awesome-gpt-image-2': {
    label: 'GPT Image 2 案例库',
    repository: 'https://github.com/freestylefly/awesome-gpt-image-2',
    version: 'c7d293963b21c60bf338003915438cc5c39dd3ca',
    updatedAt: '2026-08-28T10:24:55Z',
    imageRevision: undefined as string | undefined,
    license: 'Apache-2.0（经 dsh-image-gen 快照）；上游案例版权归原作者',
    attribution: 'dsh-image-gen / awesome-gpt-image-2',
  },
  'handraw-style': {
    label: '手绘风格图鉴',
    repository: 'https://github.com/yang0/handraw-style',
    version: '50998b094866e22007001161bca12c892a3796b1',
    updatedAt: '2026-09-27T14:24:28+08:00',
    imageRevision: '3',
    license: 'Apache-2.0（经 dsh-image-gen 快照）；上游案例版权归原作者',
    attribution: 'dsh-image-gen / handraw-style',
  },
} as const;

const SNAPSHOT_META: InspirationSnapshot = {
  plugin: 'dsh-image-gen',
  version: '0.13.0',
  repository: 'https://github.com/shanliuling/dsh-image-gen',
  license: 'Apache-2.0',
};

function record(value: unknown): Record<string, any> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, any> : undefined;
}

function text(value: unknown, max = 400): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function optionalText(value: unknown, max = 400): string | undefined {
  const out = text(value, max);
  return out.length > 0 ? out : undefined;
}

function strings(value: unknown, maxItems = 80, maxLength = 120): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const normalized = text(item, maxLength);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= maxItems) break;
  }
  return out;
}

function safeImagePath(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const path = value.trim();
  if (!SAFE_IMAGE_PATH.test(path) || path.includes('..')) return undefined;
  return path;
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2000) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function mediaTypeOf(entry: Record<string, any>): InspirationMediaType {
  return entry.mediaType === 'video' || entry.type === 'video' ? 'video' : 'image';
}

function parseCase(entry: Record<string, any>): InspirationCase | undefined {
  const id = typeof entry.id === 'string' || typeof entry.id === 'number'
    ? String(entry.id).trim().slice(0, 120)
    : '';
  const title = text(entry.title, 240);
  const prompt = text(entry.prompt, MAX_PROMPT_LENGTH);
  const image = safeImagePath(entry.image);
  if (!id || !title || !prompt || !image) return undefined;
  const promptPreview = text(entry.promptPreview, 600) || prompt.slice(0, 280);
  return {
    id,
    title,
    image,
    imageAlt: text(entry.imageAlt, 320) || title,
    prompt,
    promptPreview,
    category: text(entry.category, 120) || 'Other Use Cases',
    styles: strings(entry.styles),
    scenes: strings(entry.scenes),
    featured: entry.featured === true,
    mediaType: mediaTypeOf(entry),
    ...(optionalText(entry.sourceLabel, 240) ? { sourceLabel: optionalText(entry.sourceLabel, 240) } : {}),
    ...(safeHttpUrl(entry.sourceUrl) ? { sourceUrl: safeHttpUrl(entry.sourceUrl) } : {}),
    ...(safeHttpUrl(entry.githubUrl) ? { githubUrl: safeHttpUrl(entry.githubUrl) } : {}),
  };
}


function parseSource(raw: unknown, sourceId: 'awesome-gpt-image-2' | 'handraw-style'): InspirationSource | undefined {
  const doc = record(raw);
  const casesRaw = Array.isArray(doc?.cases) ? doc.cases : [];
  const meta = SOURCE_META[sourceId];
  const seen = new Set<string>();
  const cases: InspirationCase[] = [];
  for (const candidate of casesRaw.slice(0, MAX_CASES)) {
    const entry = record(candidate);
    if (!entry) continue;
    const parsed = parseCase(entry);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    cases.push(parsed);
  }
  if (cases.length === 0) return undefined;
  return {
    id: sourceId,
    label: meta.label,
    repository: safeHttpUrl(doc?.repository) ?? meta.repository,
    version: meta.version,
    ...(meta.updatedAt ? { updatedAt: meta.updatedAt } : {}),
    ...(meta.imageRevision ? { imageRevision: meta.imageRevision } : {}),
    license: meta.license,
    attribution: meta.attribution,
    categories: strings(doc?.categories),
    styles: strings(doc?.styles),
    scenes: strings(doc?.scenes),
    cases,
  };
}

const SOURCES: InspirationSource[] = [
  parseSource(rawAwesome, 'awesome-gpt-image-2'),
  parseSource(rawHandraw, 'handraw-style'),
].filter((source): source is InspirationSource => source !== undefined);

export const INSPIRATION_CATALOG: InspirationCatalog = {
  schemaVersion: 1,
  snapshot: SNAPSHOT_META,
  sources: SOURCES,
  total: SOURCES.reduce((sum, source) => sum + source.cases.length, 0),
};

const CASE_INDEX = new Map<string, InspirationCase>();
for (const source of INSPIRATION_CATALOG.sources) {
  for (const item of source.cases) CASE_INDEX.set(`${source.id}:${item.id}`, item);
}

export function publicInspirationCatalog(): InspirationCatalog {
  return INSPIRATION_CATALOG;
}

export function findInspirationCase(sourceId: string, caseId: string): InspirationCase | undefined {
  return CASE_INDEX.get(`${sourceId}:${caseId}`);
}
