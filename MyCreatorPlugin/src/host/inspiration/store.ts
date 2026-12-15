import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { readZipArchive, type ZipArchive } from './zip.ts';
import {
  isHttpUrl,
  isSafePackageImagePath,
  publicIndex,
  validateCaseFile,
  validateIndex,
  validateManifest,
  type InspirationCase,
  type InspirationCatalogResponse,
  type InspirationIndex,
  type InspirationLibraryResponse,
  type InspirationLibrarySummary,
} from './schema.ts';

interface LoadedLibrary {
  response: InspirationLibraryResponse;
  archive: ZipArchive;
  casesById: Map<string, InspirationCase>;
}

export interface InspirationStore {
  catalog(): Promise<InspirationCatalogResponse>;
  library(libraryId: string): Promise<InspirationLibraryResponse>;
  localImage(libraryId: string, caseId: string): Promise<Buffer>;
  localThumbnail(libraryId: string, caseId: string): Promise<Buffer>;
}

function fail(message: string, code = 'inspiration-package-invalid'): never {
  throw Object.assign(new Error(message), { code });
}

function safePackageName(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]*\.zip$/i.test(value) && !value.includes('..');
}

export function createInspirationStore(packageRoot: string): InspirationStore {
  const assetsDir = resolve(packageRoot, 'assets', 'inspiration');
  let indexPromise: Promise<InspirationIndex> | null = null;
  const indexCache: { value?: InspirationIndex } = {};
  const libraries = new Map<string, Promise<LoadedLibrary>>();

  async function loadIndex(): Promise<InspirationIndex> {
    if (indexCache.value) return indexCache.value;
    if (indexPromise) return indexPromise;
    indexPromise = (async () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await readFile(join(assetsDir, 'index.json'), 'utf8'));
      } catch {
        fail('灵感库索引缺失或不可读', 'inspiration-index-unavailable');
      }
      const index = validateIndex(parsed);
      const seen = new Set<string>();
      for (const library of index.libraries) {
        if (seen.has(library.id)) fail(`重复的案例库: ${library.id}`);
        seen.add(library.id);
        if (!safePackageName(library.package)) fail(`非法案例库包名: ${library.package}`);
      }
      indexCache.value = index;
      return index;
    })().catch((error) => {
      indexPromise = null;
      throw error;
    });
    return indexPromise;
  }

  function findSummary(index: InspirationIndex, libraryId: string): InspirationLibrarySummary {
    const summary = index.libraries.find((library) => library.id === libraryId);
    if (!summary) fail(`未知案例库: ${libraryId}`, 'inspiration-library-not-found');
    return summary;
  }

  async function loadLibrary(libraryId: string): Promise<LoadedLibrary> {
    const cached = libraries.get(libraryId);
    if (cached) return cached;
    const promise = (async () => {
      const index = await loadIndex();
      const summary = findSummary(index, libraryId);
      let zipBuffer: Buffer;
      try {
        zipBuffer = await readFile(join(assetsDir, summary.package));
      } catch {
        fail(`案例库包缺失: ${libraryId}`, 'inspiration-package-missing');
      }
      let archive: ZipArchive;
      try {
        archive = readZipArchive(zipBuffer);
      } catch (error) {
        throw Object.assign(new Error(`案例库包损坏: ${libraryId}: ${error instanceof Error ? error.message : String(error)}`), {
          code: 'inspiration-package-invalid',
        });
      }
      let manifest;
      try {
        manifest = validateManifest(JSON.parse(archive.read('manifest.json').toString('utf8')));
      } catch (error) {
        if ((error as any)?.code === 'inspiration-package-invalid') throw error;
        fail(`manifest 无法解析: ${libraryId}`);
      }
      if (manifest.id !== libraryId) fail(`manifest.libraryId 不匹配: ${libraryId}`);
      if (manifest.caseCount !== summary.caseCount) fail(`案例数量不一致: ${libraryId}`);
      if (manifest.name !== summary.name || manifest.description !== summary.description) fail(`案例库名称或描述不一致: ${libraryId}`);
      if (JSON.stringify(manifest.sources) !== JSON.stringify(summary.sources)) fail(`来源元数据不一致: ${libraryId}`);
      const seenFiles = new Set<string>();
      const cases: InspirationCase[] = [];
      const seenIds = new Set<string>();
      for (const caseFile of manifest.caseFiles) {
        if (!caseFile || caseFile.startsWith('/') || caseFile.split('/').some((part) => part === '..' || part === '.' || part === '')) fail(`非法案例文件名: ${caseFile}`);
        if (seenFiles.has(caseFile)) fail(`重复案例文件: ${caseFile}`);
        seenFiles.add(caseFile);
        let parsedCases: InspirationCase[];
        try {
          parsedCases = validateCaseFile(JSON.parse(archive.read(caseFile).toString('utf8')), libraryId);
        } catch (error) {
          if ((error as any)?.code === 'inspiration-package-invalid') throw error;
          fail(`案例 JSON 无法解析: ${caseFile}`);
        }
        for (const item of parsedCases) {
          if (seenIds.has(item.id)) fail(`重复案例: ${item.id}`);
          seenIds.add(item.id);
          const source = manifest.sources.find((entry) => entry.id === item.sourceId);
          if (!source) fail(`案例来源不在 manifest 中: ${item.sourceId}`);
          if (source.name !== item.source) fail(`案例来源名称不一致: ${item.id}`);
          if (!isHttpUrl(item.image)) {
            if (!isSafePackageImagePath(item.image) || !archive.entries.has(item.image)) fail(`案例图片不在包中: ${item.id}`);
          }
          if (item.thumbnail && (!isSafePackageImagePath(item.thumbnail) || !archive.entries.has(item.thumbnail))) {
            fail(`案例缩略图不在包中: ${item.id}`);
          }
          cases.push(item);
        }
      }
      if (cases.length !== manifest.caseCount) fail(`实际案例数量不一致: ${libraryId}`);
      const response: InspirationLibraryResponse = {
        schemaVersion: 2,
        id: manifest.id,
        name: manifest.name,
        description: manifest.description,
        caseCount: manifest.caseCount,
        sources: manifest.sources,
        cases,
      };
      return { response, archive, casesById: new Map(cases.map((item) => [item.id, item])) };
    })().catch((error) => {
      libraries.delete(libraryId);
      throw error;
    });
    libraries.set(libraryId, promise);
    return promise;
  }

  return {
    async catalog() {
      return publicIndex(await loadIndex());
    },
    async library(libraryId) {
      return (await loadLibrary(libraryId)).response;
    },
    async localImage(libraryId, caseId) {
      const loaded = await loadLibrary(libraryId);
      const item = loaded.casesById.get(caseId);
      if (!item) fail(`未知案例: ${caseId}`, 'inspiration-case-not-found');
      if (isHttpUrl(item.image)) fail(`该案例使用远程图片: ${caseId}`, 'inspiration-image-not-local');
      return loaded.archive.read(item.image);
    },
    async localThumbnail(libraryId, caseId) {
      const loaded = await loadLibrary(libraryId);
      const item = loaded.casesById.get(caseId);
      if (!item) fail(`未知案例: ${caseId}`, 'inspiration-case-not-found');
      if (!item.thumbnail) fail(`该案例没有本地缩略图: ${caseId}`, 'inspiration-thumbnail-not-found');
      return loaded.archive.read(item.thumbnail);
    },
  };
}
