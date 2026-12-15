export type InspirationMediaType = 'image' | 'video';

export interface InspirationSourceMeta {
  id: string;
  name: string;
  repository: string;
  commit: string;
  license: string;
  licenseNote?: string;
  attribution: string;
}

export interface InspirationCase {
  id: string;
  name: string;
  type: InspirationMediaType;
  prompt: string;
  description: string;
  source: string;
  sourceId: string;
  image: string;
  thumbnail?: string;
  category: string;
  sourceCategory?: string;
  sourceUrl?: string;
  author?: string;
  imageAlt?: string;
  tags?: string[];
  featured?: boolean;
  additionalAttributions?: Array<{
    source: string;
    sourceId: string;
    sourceUrl?: string;
    author?: string;
  }>;
}

export interface InspirationLibrarySummary {
  id: string;
  name: string;
  description: string;
  caseCount: number;
  package: string;
  sources: InspirationSourceMeta[];
}

export interface InspirationIndex {
  formatVersion: number;
  libraries: InspirationLibrarySummary[];
  total: number;
}

export interface InspirationManifest {
  formatVersion: number;
  caseSchemaVersion: number;
  id: string;
  name: string;
  description: string;
  caseFiles: string[];
  caseCount: number;
  sources: InspirationSourceMeta[];
}

export interface InspirationCaseFile {
  caseSchemaVersion: number;
  libraryId: string;
  cases: InspirationCase[];
}

export interface InspirationCatalogResponse {
  schemaVersion: 2;
  libraries: InspirationLibrarySummary[];
  total: number;
}

export interface InspirationLibraryResponse {
  schemaVersion: 2;
  id: string;
  name: string;
  description: string;
  caseCount: number;
  sources: InspirationSourceMeta[];
  cases: InspirationCase[];
}

function invalid(message: string): never {
  throw Object.assign(new Error(message), { code: 'inspiration-package-invalid' });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, label: string, max = 100000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) invalid(`invalid ${label}`);
  return value.trim();
}

function optionalString(value: unknown, label: string, max = 2000): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') invalid(`invalid ${label}`);
  const out = value.trim();
  if (!out) return undefined;
  if (out.length > max) invalid(`invalid ${label}`);
  return out;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafePackageImagePath(value: string): boolean {
  if (!value || value.length > 300 || value.includes('\\') || value.includes('\0')) return false;
  if (value.startsWith('/') || !/\.webp$/i.test(value)) return false;
  const parts = value.split('/');
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..');
}

export function isSafeImageValue(value: string): boolean {
  return isHttpUrl(value) || isSafePackageImagePath(value);
}

function validateSource(value: unknown): InspirationSourceMeta {
  if (!isObject(value)) invalid('invalid source metadata');
  return {
    id: requiredString(value.id, 'source.id', 120),
    name: requiredString(value.name, 'source.name', 240),
    repository: requiredString(value.repository, 'source.repository', 2000),
    commit: requiredString(value.commit, 'source.commit', 120),
    license: requiredString(value.license, 'source.license', 240),
    ...(optionalString(value.licenseNote, 'source.licenseNote', 1000) ? { licenseNote: optionalString(value.licenseNote, 'source.licenseNote', 1000) } : {}),
    attribution: requiredString(value.attribution, 'source.attribution', 500),
  };
}

export function validateIndex(value: unknown): InspirationIndex {
  if (!isObject(value)) invalid('invalid inspiration index');
  if (value.formatVersion !== 1) invalid('unsupported inspiration index version');
  if (!Array.isArray(value.libraries) || value.libraries.length === 0) invalid('inspiration index has no libraries');
  const libraries = value.libraries.map((library): InspirationLibrarySummary => {
    if (!isObject(library)) invalid('invalid library summary');
    if (!Array.isArray(library.sources)) invalid('library sources are required');
    return {
      id: requiredString(library.id, 'library.id', 120),
      name: requiredString(library.name, 'library.name', 240),
      description: requiredString(library.description, 'library.description', 1000),
      caseCount: typeof library.caseCount === 'number' ? library.caseCount : invalid('invalid library caseCount'),
      package: requiredString(library.package, 'library.package', 240),
      sources: library.sources.map(validateSource),
    };
  });
  const total = libraries.reduce((sum, library) => sum + library.caseCount, 0);
  if (value.total !== total) invalid('inspiration index total mismatch');
  return { formatVersion: 1, libraries, total };
}

export function validateManifest(value: unknown): InspirationManifest {
  if (!isObject(value)) invalid('invalid inspiration manifest');
  if (value.formatVersion !== 1 || value.caseSchemaVersion !== 1) invalid('unsupported inspiration package version');
  if (!Array.isArray(value.caseFiles) || value.caseFiles.length === 0) invalid('manifest caseFiles are required');
  if (!Array.isArray(value.sources) || value.sources.length === 0) invalid('manifest sources are required');
  return {
    formatVersion: 1,
    caseSchemaVersion: 1,
    id: requiredString(value.id, 'manifest.id', 120),
    name: requiredString(value.name, 'manifest.name', 240),
    description: requiredString(value.description, 'manifest.description', 1000),
    caseFiles: value.caseFiles.map((name) => requiredString(name, 'manifest.caseFile', 240)),
    caseCount: typeof value.caseCount === 'number' ? value.caseCount : invalid('invalid manifest caseCount'),
    sources: value.sources.map(validateSource),
  };
}

export function validateCase(value: unknown): InspirationCase {
  if (!isObject(value)) invalid('invalid case');
  const type = value.type;
  if (type !== 'image' && type !== 'video') invalid('invalid case type');
  const image = requiredString(value.image, 'case.image', 2000);
  if (!isSafeImageValue(image)) invalid('unsafe case image address');
  const thumbnail = optionalString(value.thumbnail, 'case.thumbnail', 300);
  if (thumbnail !== undefined && !isSafePackageImagePath(thumbnail)) invalid('unsafe case thumbnail address');
  const sourceId = requiredString(value.sourceId, 'case.sourceId', 120);
  const id = requiredString(value.id, 'case.id', 240);
  if (!id.startsWith(`${sourceId}::`)) invalid('case id must be namespaced by sourceId');
  const description = requiredString(value.description, 'case.description', 4000);
  const tags = value.tags;
  if (tags !== undefined && (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string'))) invalid('invalid case tags');
  return {
    id,
    name: requiredString(value.name, 'case.name', 400),
    type,
    prompt: requiredString(value.prompt, 'case.prompt', 64000),
    description,
    source: requiredString(value.source, 'case.source', 240),
    sourceId,
    image,
    ...(thumbnail ? { thumbnail } : {}),
    category: requiredString(value.category, 'case.category', 240),
    ...(optionalString(value.sourceCategory, 'case.sourceCategory', 400) ? { sourceCategory: optionalString(value.sourceCategory, 'case.sourceCategory', 400) } : {}),
    ...(optionalString(value.sourceUrl, 'case.sourceUrl', 2000) ? { sourceUrl: optionalString(value.sourceUrl, 'case.sourceUrl', 2000) } : {}),
    ...(optionalString(value.author, 'case.author', 300) ? { author: optionalString(value.author, 'case.author', 300) } : {}),
    ...(optionalString(value.imageAlt, 'case.imageAlt', 500) ? { imageAlt: optionalString(value.imageAlt, 'case.imageAlt', 500) } : {}),
    ...(Array.isArray(tags) ? { tags: tags.filter((tag): tag is string => typeof tag === 'string').slice(0, 100) } : {}),
    ...(value.featured === true ? { featured: true } : {}),
    ...(Array.isArray(value.additionalAttributions) ? {
      additionalAttributions: value.additionalAttributions
        .filter((item): item is Record<string, unknown> => isObject(item))
        .map((item) => ({
          source: requiredString(item.source, 'attribution.source', 240),
          sourceId: requiredString(item.sourceId, 'attribution.sourceId', 120),
          ...(optionalString(item.sourceUrl, 'attribution.sourceUrl', 2000) ? { sourceUrl: optionalString(item.sourceUrl, 'attribution.sourceUrl', 2000) } : {}),
          ...(optionalString(item.author, 'attribution.author', 300) ? { author: optionalString(item.author, 'attribution.author', 300) } : {}),
        }))
        .slice(0, 50),
    } : {}),
  };
}

export function validateCaseFile(value: unknown, libraryId: string): InspirationCase[] {
  if (!isObject(value)) invalid('invalid case file');
  if (value.caseSchemaVersion !== 1) invalid('unsupported case schema version');
  if (value.libraryId !== libraryId) invalid('case libraryId mismatch');
  if (!Array.isArray(value.cases)) invalid('case file has no cases array');
  return value.cases.map(validateCase);
}

export function publicIndex(index: InspirationIndex): InspirationCatalogResponse {
  return { schemaVersion: 2, libraries: index.libraries, total: index.total };
}
