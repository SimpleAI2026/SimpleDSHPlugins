import { watch, type FSWatcher } from 'node:fs';
import path from 'node:path';
import { URI, createMarkdownParser, type Resource } from 'foam-core';
import MiniSearch from 'minisearch';
import type {
  BacklinkItem,
  GraphData,
  NoteLinkRef,
  RenamePlanItem,
  SearchHit,
  TreeNode,
  VaultOverview,
} from '../shared/contracts.ts';
import { buildGraph, type GraphLinkInput, type GraphModelNode, type GraphNodeInput } from '../../../libs/graph/model.ts';
import { KbError } from './errors.ts';
import {
  WikilinkResolverIndex,
  compareCodeUnit,
  compareNames,
  getLinkSpan,
  scanContentSinglePass,
  setLinkSpan,
  stemOfRelPath,
  tokenizeForSearch,
} from './note-metadata.ts';
import {
  VaultFs,
  mapWithConcurrency,
  normalizeRelativeLink,
  sameFileSig,
  validateVaultRelativePath,
  type FileSig,
  type ScanFilesResult,
} from './vault-fs.ts';

export { tokenizeForSearch };

export interface RawWikilink {
  kind: 'wikilink';
  raw: string;
  target: string;
  alias?: string;
  heading?: string;
  line: number;
  pipePart: string;
  headPart: string;
  span?: { line0: number; startChar: number; endChar: number };
}

export interface RawMarkdownLink {
  kind: 'markdown';
  raw: string;
  target: string;
  alias?: string;
  heading?: string;
  line: number;
  normalizedPath?: string;
}

export type RawLink = RawWikilink | RawMarkdownLink;

export interface IndexedNoteMeta {
  relPath: string;
  uri: URI;
  title: string;
  titleLower: string;
  pathLower: string;
  content: string;
  lines: string[];
  tags: string[];
  headings: Array<{ level: number; text: string; line: number }>;
  links: NoteLinkRef[];
  frontmatterWarning?: string;
  rawLinks: RawLink[];
  sig?: FileSig;
}

interface ParsedNotePayload {
  relPath: string;
  uri: URI;
  content: string;
  lines: string[];
  title: string;
  headings: Array<{ level: number; text: string; line: number }>;
  tags: string[];
  rawLinks: RawLink[];
  sig?: FileSig;
  frontmatterWarning?: string;
}

interface SearchDoc {
  id: string;
  title: string;
  path: string;
  body: string;
  tags: string;
}

export interface SnapshotNoteRecord {
  relPath: string;
  content: string;
  title: string;
  headings: Array<{ level: number; text: string; line: number }>;
  tags: string[];
  rawLinks: RawLink[];
  lines: string[];
  sig: FileSig;
}

export interface VaultIndexOptions {
  persistentIndexCache?: boolean;
  configHash?: string;
  loadSnapshot?: (signal?: AbortSignal) => Promise<Map<string, SnapshotNoteRecord> | null>;
  saveSnapshot?: (snapshot: { notes: SnapshotNoteRecord[] }) => Promise<void>;
}

export type IndexStage = 'idle' | 'scanning' | 'tree' | 'metadata' | 'search' | 'ready';

export interface TagTreeNode {
  id: string;
  label: string;
  count: number;
  children?: TagTreeNode[];
}

export interface GraphLayoutNodeInfo {
  id: string;
  label: string;
}

export interface IndexStatusSnapshot {
  revision: number;
  stage: IndexStage;
  treeReady: boolean;
  metadataReady: boolean;
  searchReady: boolean;
  noteCount: number;
  linkCount: number;
  tagCount: number;
}

export interface LocalWriteResult {
  changed: boolean;
  revision: number;
}

const yieldEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));
const compareCodeUnitLocal = compareCodeUnit;
const localDepthValue = (depth: number): number => (Number.isFinite(depth) && Math.floor(depth) >= 2 ? 2 : 1);

function linksGraphSig(links: NoteLinkRef[]): string {
  const parts: string[] = [];
  for (const l of links) {
    if (l.ambiguousCandidates && l.ambiguousCandidates.length > 1) parts.push(`A\0${l.kind}\0${l.target}`);
    else if (l.resolvedPath) parts.push(`R\0${l.resolvedPath}`);
    else parts.push(`B\0${l.kind}\0${l.target}`);
  }
  return parts.join('\u0001');
}

function lookupKeysOfRawLink(link: RawLink): string[] {
  if (link.kind === 'wikilink') {
    const clean = link.target.replace(/\.md$/i, '');
    return clean.includes('/') ? [`wrel:${clean.toLowerCase()}`] : [`wstem:${clean.toLowerCase()}`];
  }
  return link.normalizedPath ? [`md:${link.normalizedPath}`] : [];
}

function lookupKeysForPath(relPath: string): string[] {
  const stem = stemOfRelPath(relPath);
  return [`wstem:${stem.toLowerCase()}`, `wrel:${relPath.toLowerCase()}`, `md:${relPath}`];
}

function toSearchDoc(meta: IndexedNoteMeta): SearchDoc {
  return { id: meta.relPath, title: meta.title, path: meta.relPath, body: meta.content, tags: meta.tags.join(' ') };
}

function createMiniSearch(): MiniSearch<SearchDoc> {
  return new MiniSearch<SearchDoc>({
    fields: ['title', 'path', 'body', 'tags'],
    storeFields: ['title', 'path'],
    tokenize: tokenizeForSearch,
    searchOptions: {
      combineWith: 'AND',
      boost: { title: 4, tags: 2, path: 1.5, body: 1 },
      prefix: true,
    },
  });
}

export function waitForShared(promise: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new KbError('CANCELLED', 'Index wait cancelled'));
  return new Promise<void>((resolve, reject) => {
    let done = false;
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new KbError('CANCELLED', 'Index wait cancelled'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      () => {
        if (done) return;
        done = true;
        cleanup();
        resolve();
      },
      (err) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      },
    );
  });
}

export function rewriteOwnRelativeLinks(content: string, oldRelPath: string, newRelPath: string): string {
  const oldDir = path.posix.dirname(oldRelPath);
  const newDir = path.posix.dirname(newRelPath);
  if (oldDir === newDir) return content;
  const from = newDir === '.' ? '' : newDir;
  let fence = '';
  return content
    .split(/(\r?\n)/)
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence) {
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = '';
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      return line
        .split(/(`[^`]*`)/)
        .map((part, index) =>
          index % 2
            ? part
            : part.replace(/(\]\(\s*<?)([^)\s>#]+)/g, (whole, head: string, target: string) => {
                if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/')) return whole;
                let resolved: string;
                try {
                  resolved = normalizeRelativeLink(oldRelPath, target);
                } catch {
                  return whole;
                }
                if (resolved === oldRelPath) resolved = newRelPath;
                let next = path.posix.relative(from, resolved);
                if (target.startsWith('./') && !next.startsWith('.')) next = `./${next}`;
                return `${head}${next}`;
              }),
        )
        .join('');
    })
    .join('');
}

export class VaultIndex {
  readonly vaultId: string;
  readonly vaultFs: VaultFs;
  revision = 0;

  private parser = createMarkdownParser([]);
  private miniSearch: MiniSearch<SearchDoc> | null = null;
  private notes = new Map<string, IndexedNoteMeta>();
  private resolver = new WikilinkResolverIndex();
  private abnormalByPath = new Map<string, string>();
  private treeNotePaths = new Set<string>();
  private folders: string[] = [];
  private foldersSet = new Set<string>();

  private inLinkSources = new Map<string, Set<string>>();
  private outResolvedPaths = new Map<string, Set<string>>();
  private resolvedOutCounts = new Map<string, number>();
  private linkCountTotal = 0;
  private sourcesByLookupKey = new Map<string, Set<string>>();
  private lookupKeysPerSource = new Map<string, Set<string>>();
  private backlinkItemCache = new Map<string, BacklinkItem[]>();
  private tagCounts = new Map<string, number>();

  private overviewCache: VaultOverview | null = null;
  private graphModelCache: GraphData | null = null;
  private graphNodeByIdCache = new Map<string, GraphModelNode>();
  private graphDirty = true;
  private tagTreeCache: TagTreeNode[] | null = null;
  private treeCache: TreeNode[] | null = null;
  private graphAdj = new Map<string, Set<string>>();
  private localGraphCache = new Map<string, GraphData>();
  private graphAdjDirty = false;
  private fileStatMap = new Map<string, FileSig>();
  private lastBodyReadAt = new Map<string, number>();

  private treeReadyFlag = false;
  private metadataReadyFlag = false;
  private searchReadyFlag = false;
  private stageValue: IndexStage = 'idle';

  private treePromise: Promise<void> | null = null;
  private metaPromise: Promise<void> | null = null;
  private searchPromise: Promise<void> | null = null;
  private searchBuildStarted = false;
  private searchPendingOps = new Map<string, SearchDoc | null>();
  private searchDocIds = new Set<string>();
  private searchBuildGeneration = 0;

  private queue: Promise<void> = Promise.resolve();
  private disposed = false;
  private buildAbort: AbortController | null = null;
  private options: VaultIndexOptions;

  private watcher: FSWatcher | null = null;
  private watchDirtyPaths = new Set<string>();
  private watchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private onExternalDirtyCallback: (() => void) | null = null;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotInFlight: Promise<void> | null = null;
  private snapshotDirty = false;

  constructor(vaultId: string, vaultFs: VaultFs, options: VaultIndexOptions = {}) {
    this.vaultId = vaultId;
    this.vaultFs = vaultFs;
    this.options = options;
  }

  isIndexed(): boolean {
    return this.metadataReadyFlag;
  }

  get metadataReady(): boolean {
    return this.metadataReadyFlag;
  }

  get treeReady(): boolean {
    return this.treeReadyFlag;
  }

  get searchReady(): boolean {
    return this.searchReadyFlag;
  }

  setExternalDirtyCallback(cb: (() => void) | null): void {
    this.onExternalDirtyCallback = cb;
  }

  cancelBuild(): void {
    this.buildAbort?.abort();
    this.buildAbort = null;
    this.searchBuildGeneration += 1;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelBuild();
    this.watchDirtyPaths.clear();
    if (this.watcher) {
      try { this.watcher.close(); } catch {}
      this.watcher = null;
    }
    if (this.watchDebounceTimer) { clearTimeout(this.watchDebounceTimer); this.watchDebounceTimer = null; }
    if (this.snapshotTimer) { clearTimeout(this.snapshotTimer); this.snapshotTimer = null; }
    this.notes.clear();
    this.lastBodyReadAt.clear();
    this.resolver = new WikilinkResolverIndex();
    this.inLinkSources.clear();
    this.outResolvedPaths.clear();
    this.resolvedOutCounts.clear();
    this.sourcesByLookupKey.clear();
    this.lookupKeysPerSource.clear();
    this.backlinkItemCache.clear();
    this.graphAdj.clear();
    this.miniSearch = null;
    this.searchDocIds.clear();
    this.overviewCache = null;
    this.graphModelCache = null;
    this.graphNodeByIdCache.clear();
    this.tagTreeCache = null;
    this.treeCache = null;
    this.localGraphCache.clear();
  }

  private enqueueTask<T>(task: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  private newAbortSignal(externalSignal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
    const controller = new AbortController();
    this.buildAbort = controller;
    const onExternal = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternal, { once: true });
    return {
      signal: controller.signal,
      cleanup: () => {
        externalSignal?.removeEventListener('abort', onExternal);
        if (this.buildAbort === controller) this.buildAbort = null;
      },
    };
  }

  private async readIndexedBody(relPath: string, signal?: AbortSignal) {
    const r = await this.vaultFs.readScannedNoteFast(relPath, signal);
    this.lastBodyReadAt.set(relPath, Date.now());
    return r;
  }

  private checkAborted(signal?: AbortSignal): void {
    if (this.disposed || signal?.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
  }

  startPipeline(): void {
    if (this.disposed) return;
    void this.ensureMetadata()
      .then(() => this.ensureSearch())
      .catch(() => {});
  }

  getStatus(): IndexStatusSnapshot {
    return {
      revision: this.revision,
      stage: this.stageValue,
      treeReady: this.treeReadyFlag,
      metadataReady: this.metadataReadyFlag,
      searchReady: this.searchReadyFlag,
      noteCount: this.metadataReadyFlag ? this.notes.size : this.treeNotePaths.size,
      linkCount: this.metadataReadyFlag ? this.linkCountTotal : 0,
      tagCount: this.metadataReadyFlag ? this.tagCounts.size : 0,
    };
  }

  ensureTree(signal?: AbortSignal): Promise<void> {
    if (this.treeReadyFlag) return signal?.aborted ? Promise.reject(new KbError('CANCELLED', 'Index wait cancelled')) : Promise.resolve();
    if (!this.treePromise) {
      this.stageValue = this.stageValue === 'idle' ? 'scanning' : this.stageValue;
      this.treePromise = this.enqueueTask(async () => {
        if (this.treeReadyFlag) return;
        const { signal: sig, cleanup } = this.newAbortSignal();
        try {
          const canonicalRoot = await this.vaultFs.ensureAvailable();
          this.startWatcher(canonicalRoot);
          this.checkAborted(sig);
          const scan = await this.vaultFs.scanFileSignatures(sig);
          this.checkAborted(sig);
          this.applyTreeScanCommit(scan, true);
        } finally {
          cleanup();
        }
      });
      this.treePromise.catch(() => { this.treePromise = null; if (!this.disposed) this.stageValue = 'idle'; });
      this.treePromise.catch(() => {});
    }
    return waitForShared(this.treePromise, signal);
  }

  ensureMetadata(signal?: AbortSignal): Promise<void> {
    if (this.metadataReadyFlag) return signal?.aborted ? Promise.reject(new KbError('CANCELLED', 'Index wait cancelled')) : Promise.resolve();
    if (!this.metaPromise) {
      this.metaPromise = Promise.resolve(this.ensureTree())
        .then(() => this.enqueueTask(async () => {
          if (this.metadataReadyFlag || this.disposed) return;
          const { signal: sig, cleanup } = this.newAbortSignal();
          try {
            await this.runMetadataPhaseInner(sig);
          } finally {
            cleanup();
          }
        }))
        .then(() => {
          this.startSearchPhaseBackground();
        });
      this.metaPromise.catch(() => { if (!this.disposed) this.metaPromise = null; });
      this.metaPromise.catch(() => {});
    }
    return waitForShared(this.metaPromise, signal);
  }

  ensureSearch(signal?: AbortSignal): Promise<void> {
    if (!this.searchPromise) {
      this.searchPromise = Promise.resolve(this.ensureMetadata()).then(() => this.startSearchPhaseBackground());
      this.searchPromise.catch(() => {});
    }
    return waitForShared(this.searchPromise, signal);
  }

  ensureIndexed(signal?: AbortSignal): Promise<void> {
    if (!this.fullIndexedPromise) {
      this.fullIndexedPromise = Promise.all([this.ensureMetadata(), this.ensureSearch()]).then(() => undefined);
      this.fullIndexedPromise.catch(() => {});
    }
    return waitForShared(this.fullIndexedPromise, signal);
  }
  private fullIndexedPromise: Promise<void> | null = null;

  /** 保留给直接调用 VaultIndex 的旧代码/测试：保证元数据与全文索引均已同步一致。 */
  rebuild(signal?: AbortSignal): Promise<void> {
    const run = this.enqueueTask(async () => {
      const { signal: sig, cleanup } = this.newAbortSignal(signal);
      try {
        if (this.disposed) throw new KbError('CANCELLED', 'Index build cancelled');
        if (!this.metadataReadyFlag) {
          await this.runFullColdBuildInner(sig);
        } else {
          await this.runReconcileInner(sig);
        }
      } finally {
        cleanup();
      }
    });
    run.catch(() => {});
    return run.then(() => this.ensureSearch(signal));
  }

  /** 面向 index.refresh / 轮询的快速对账：只等待元数据提交，不阻塞全文搜索构建。 */
  reconcileFromDisk(signal?: AbortSignal): Promise<void> {
    const run = this.enqueueTask(async () => {
      const { signal: sig, cleanup } = this.newAbortSignal(signal);
      try {
        if (this.disposed) throw new KbError('CANCELLED', 'Index build cancelled');
        if (!this.metadataReadyFlag) {
          await this.runFullColdBuildInner(sig);
          this.afterMetadataReadyScheduleSearch();
        } else {
          await this.runReconcileInner(sig);
        }
      } finally {
        cleanup();
      }
    });
    run.catch(() => {});
    return run;
  }

  private startSearchPhaseBackground(): Promise<void> {
    if (this.searchReadyFlag) return Promise.resolve();
    if (this.searchPromise && this.searchBuildStarted) return this.searchPromise;
    if (this.searchBuildStarted) {
      return this.searchPromise ?? Promise.resolve();
    }
    this.searchBuildStarted = true;
    this.stageValue = 'search';
    const generation = ++this.searchBuildGeneration;
    const docsSnapshot = [...this.notes.values()].map(toSearchDoc);
    const local = createMiniSearch();
    const parentAbort = this.buildAbort;

    const buildPromise = (async () => {
      const CHUNK = 200;
      for (let i = 0; i < docsSnapshot.length; i += CHUNK) {
        if (this.disposed || generation !== this.searchBuildGeneration || parentAbort?.signal.aborted) {
          throw new KbError('CANCELLED', 'Index build cancelled');
        }
        local.addAll(docsSnapshot.slice(i, i + CHUNK));
        await yieldEventLoop();
      }
      await this.enqueueTask(async () => {
        if (this.disposed || generation !== this.searchBuildGeneration) throw new KbError('CANCELLED', 'Index build cancelled');
        const localIds = new Set(docsSnapshot.map((d) => d.id));
        for (const [id, doc] of this.searchPendingOps) {
          if (doc) {
            if (localIds.has(id)) local.replace(doc);
            else { local.add(doc); localIds.add(id); }
          } else if (localIds.has(id)) {
            local.discard(id);
            localIds.delete(id);
          }
        }
        this.searchPendingOps.clear();
        this.miniSearch = local;
        this.searchDocIds = localIds;
        this.searchReadyFlag = true;
        this.stageValue = 'ready';
      });
    })();
    buildPromise.catch(() => {
      if (!this.disposed && generation === this.searchBuildGeneration) {
        this.searchBuildStarted = false;
        this.searchPromise = null;
      }
    });
    buildPromise.catch(() => {});
    this.searchPromise = buildPromise;
    return buildPromise;
  }

  private afterMetadataReadyScheduleSearch(): void {
    if (this.searchReadyFlag || this.searchBuildStarted) return;
    void this.startSearchPhaseBackground().catch(() => {});
  }

  private applyTreeScanCommit(scan: ScanFilesResult, isInitialPhase: boolean): void {
    this.folders = scan.folders;
    this.foldersSet = new Set(scan.folders);
    this.treeNotePaths = new Set(scan.notes.map((n) => n.relPath));
    this.abnormalByPath = new Map(scan.abnormal.map((a) => [a.path, a.reason]));
    if (!this.metadataReadyFlag) {
      for (const p of scan.notes) {
        this.fileStatMap.set(p.relPath, scan.sigMap.get(p.relPath)!);
      }
    }
    this.treeCache = null;
    this.treeReadyFlag = true;
    if (isInitialPhase) {
      if (this.revision === 0) this.revision = 1;
      if (!this.metadataReadyFlag) this.stageValue = 'tree';
    }
  }

  private async runFullColdBuildInner(signal: AbortSignal): Promise<void> {
    const rootReady = await this.vaultFs.ensureAvailable();
    this.startWatcher(rootReady);
    this.stageValue = 'scanning';
    const scan = await this.vaultFs.scanFileSignatures(signal);

    // Optional snapshot load (only used when caller provided loader and enabled)
    let snapshotEntries: Map<string, SnapshotNoteRecord> | null = null;
    if (this.options.persistentIndexCache && this.options.loadSnapshot) {
      try {
        snapshotEntries = await this.options.loadSnapshot(signal);
      } catch {
        snapshotEntries = null;
      }
      this.checkAborted(signal);
    }

    const parsedMap = new Map<string, ParsedNotePayload>();
    const abnormalMap = new Map<string, string>(scan.abnormal.map((a) => [a.path, a.reason]));
    const toReadFromDisk: Array<{ relPath: string }> = [];
    const rootUriPath = await this.vaultFs.getCanonicalRoot();

    for (const note of scan.notes) {
      const diskSig = scan.sigMap.get(note.relPath);
      const snap = snapshotEntries?.get(note.relPath);
      if (snap && diskSig && sameFileSig(snap.sig, diskSig) && snap.content !== undefined) {
        parsedMap.set(note.relPath, {
          relPath: note.relPath,
          uri: URI.file(path.join(rootUriPath, ...note.relPath.split('/'))),
          content: snap.content,
          lines: snap.lines,
          title: snap.title,
          headings: snap.headings,
          tags: snap.tags,
          rawLinks: snap.rawLinks as RawLink[],
          sig: snap.sig,
        });
      } else {
        toReadFromDisk.push({ relPath: note.relPath });
      }
    }

    const canonicalRoot = rootUriPath;
    await mapWithConcurrency(toReadFromDisk, 32, async (item) => {
      if (signal.aborted || this.disposed) throw new KbError('CANCELLED', 'Index build cancelled');
      try {
        const read = await this.readIndexedBody(item.relPath, signal);
        parsedMap.set(item.relPath, this.parseNotePayload(item.relPath, canonicalRoot, read.content, read.sig));
      } catch (err) {
        if (err instanceof KbError && err.code === 'CANCELLED') throw err;
        abnormalMap.set(item.relPath, err instanceof Error ? err.message : 'Unreadable file');
      }
    });

    this.checkAborted(signal);
    this.commitFullState(parsedMap, abnormalMap, scan, true);
  }

  private async runMetadataPhaseInner(signal: AbortSignal): Promise<void> {
    if (this.metadataReadyFlag) return;
    if (!this.treeReadyFlag) {
      const scan = await this.vaultFs.scanFileSignatures(signal);
      this.applyTreeScanCommit(scan, true);
    }
    const canonicalRoot = await this.vaultFs.getCanonicalRoot();
    this.startWatcher(canonicalRoot);
    const paths = [...this.treeNotePaths];

    let snapshotEntries: Map<string, SnapshotNoteRecord> | null = null;
    if (this.options.persistentIndexCache && this.options.loadSnapshot) {
      try {
        snapshotEntries = await this.options.loadSnapshot(signal);
      } catch {
        snapshotEntries = null;
      }
      this.checkAborted(signal);
    }

    const parsedMap = new Map<string, ParsedNotePayload>();
    const abnormalMap = new Map<string, string>();
    for (const [p, reason] of this.abnormalByPath) abnormalMap.set(p, reason);

    const toRead: string[] = [];
    for (const p of paths) {
      const diskSig = this.fileStatMap.get(p);
      const snap = snapshotEntries?.get(p);
      if (snap && diskSig && sameFileSig(snap.sig, diskSig)) {
        parsedMap.set(p, {
          relPath: p,
          uri: URI.file(path.join(canonicalRoot, ...p.split('/'))),
          content: snap.content,
          lines: snap.lines,
          title: snap.title,
          headings: snap.headings,
          tags: snap.tags,
          rawLinks: snap.rawLinks as RawLink[],
          sig: snap.sig,
        });
      } else {
        toRead.push(p);
      }
    }

    await mapWithConcurrency(toRead, 32, async (p) => {
      if (signal.aborted || this.disposed) throw new KbError('CANCELLED', 'Index build cancelled');
      try {
        const read = await this.readIndexedBody(p, signal);
        this.fileStatMap.set(p, read.sig);
        parsedMap.set(p, this.parseNotePayload(p, canonicalRoot, read.content, read.sig));
      } catch (err) {
        if (err instanceof KbError && err.code === 'CANCELLED') throw err;
        abnormalMap.set(p, err instanceof Error ? err.message : 'Unreadable file');
      }
    });

    this.checkAborted(signal);
    this.commitFullState(parsedMap, abnormalMap, null, false);
  }

  private commitFullState(
    parsedMap: Map<string, ParsedNotePayload>,
    abnormalMap: Map<string, string>,
    scan: ScanFilesResult | null,
    coldCombined: boolean,
  ): void {
    if (this.disposed) return;
    if (scan) {
      this.folders = scan.folders;
      this.foldersSet = new Set(scan.folders);
    }
    this.notes = new Map();
    this.resolver = new WikilinkResolverIndex();
    this.inLinkSources.clear();
    this.outResolvedPaths.clear();
    this.resolvedOutCounts.clear();
    this.sourcesByLookupKey.clear();
    this.lookupKeysPerSource.clear();
    this.backlinkItemCache.clear();
    this.tagCounts.clear();
    this.linkCountTotal = 0;

    const nextFileStats = scan ? new Map(scan.sigMap) : new Map(this.fileStatMap);
    for (const [p, payload] of parsedMap) {
      const meta = this.buildMetaFromPayload(payload, false);
      this.notes.set(p, meta);
      this.resolver.addPath(p);
      this.bumpTagCounts(meta.tags, 1);
      if (meta.sig) nextFileStats.set(p, meta.sig);
    }
    for (const meta of this.notes.values()) {
      this.resolveSourceLinksInPlace(meta);
    }

    this.abnormalByPath = abnormalMap;
    this.treeNotePaths = new Set(this.notes.keys());
    for (const p of nextFileStats.keys()) {
      if (!this.notes.has(p) && !abnormalMap.has(p)) nextFileStats.delete(p);
    }
    this.fileStatMap = nextFileStats;
    if (!this.searchReadyFlag) this.searchDocIds.clear();

    this.treeReadyFlag = true;
    this.metadataReadyFlag = true;
    this.overviewCache = null;
    this.tagTreeCache = null;
    this.graphModelCache = null;
    this.graphNodeByIdCache = new Map();
    this.graphDirty = true;
    this.treeCache = null;
    this.localGraphCache.clear();
    this.graphAdjDirty = true;

    this.revision = coldCombined && this.revision === 0 ? 1 : this.revision + 1;
    this.stageValue = this.searchReadyFlag ? 'ready' : 'metadata';
    this.scheduleSnapshotSave();
  }

  private parseNotePayload(relPath: string, canonicalRoot: string, content: string, sig?: FileSig): ParsedNotePayload {
    const uri = URI.file(path.join(canonicalRoot, relPath));
    const resource: Resource | null = this.parser.parse(uri, content);
    const scan = scanContentSinglePass(content, relPath);

    const tagSet = new Set<string>();
    if (resource?.tags) {
      for (const t of resource.tags) {
        const label = t.label.trim();
        if (label && !/^\d+$/.test(label)) tagSet.add(label);
      }
    }
    const tags = [...tagSet].sort(compareCodeUnit);

    const rawLinks: RawLink[] = [];
    if (resource?.links) {
      for (const link of resource.links) {
        if (link.type !== 'wikilink') continue;
        const rawText = link.rawText ?? '';
        const innerStart = rawText.startsWith('![[') ? 3 : rawText.startsWith('[[') ? 2 : 0;
        const innerEnd = rawText.endsWith(']]') ? rawText.length - 2 : rawText.length;
        const inner = rawText.slice(innerStart, innerEnd);
        const pipeIdx = inner.indexOf('|');
        const targetAndHeading = pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner;
        const hashIdx = targetAndHeading.indexOf('#');
        const rawTarget = hashIdx >= 0 ? targetAndHeading.slice(0, hashIdx) : targetAndHeading;
        const target = rawTarget.trim();
        if (!target) continue;

        let aliasRaw: string | undefined;
        if (pipeIdx >= 0) {
          const nextPipe = inner.indexOf('|', pipeIdx + 1);
          aliasRaw = nextPipe >= 0 ? inner.slice(pipeIdx + 1, nextPipe) : inner.slice(pipeIdx + 1);
        }
        let headingRaw: string | undefined;
        if (hashIdx >= 0) {
          const nextHash = targetAndHeading.indexOf('#', hashIdx + 1);
          headingRaw = nextHash >= 0 ? targetAndHeading.slice(hashIdx + 1, nextHash) : targetAndHeading.slice(hashIdx + 1);
        }
        const pipePart = pipeIdx >= 0 ? inner.slice(pipeIdx) : '';
        const headPart = hashIdx >= 0 ? targetAndHeading.slice(hashIdx) : '';

        const line0 = link.range?.start?.line ?? 0;
        const lineText = scan.lines[line0] ?? '';
        const approxChar = link.range?.start?.character ?? 0;
        let startChar = lineText.indexOf(rawText, Math.max(0, approxChar - 1));
        if (startChar < 0) startChar = lineText.indexOf(rawText, 0);
        if (startChar < 0) startChar = approxChar;
        const endChar = Math.min(lineText.length, startChar + rawText.length);

        rawLinks.push({
          kind: 'wikilink',
          raw: rawText,
          target,
          alias: aliasRaw?.trim() || undefined,
          heading: headingRaw?.trim() || undefined,
          line: line0 + 1,
          pipePart,
          headPart,
          span: { line0, startChar, endChar },
        });
      }
    }

    for (const mdLink of scan.markdownLinks) {
      rawLinks.push({
        kind: 'markdown',
        raw: mdLink.raw,
        target: mdLink.target,
        alias: mdLink.alias,
        heading: mdLink.heading,
        line: mdLink.line,
        normalizedPath: mdLink.normalizedPath,
      });
    }

    const title = scan.h1Text !== undefined ? scan.h1Text : (resource?.title && resource.title.trim().length > 0 ? resource.title.trim() : path.posix.basename(relPath, '.md'));
    return {
      relPath,
      uri,
      content,
      lines: scan.lines,
      title,
      headings: scan.headings,
      tags,
      rawLinks,
      sig,
    };
  }

  private buildMetaFromPayload(payload: ParsedNotePayload, computeNow = true): IndexedNoteMeta {
    const meta: IndexedNoteMeta = {
      relPath: payload.relPath,
      uri: payload.uri,
      title: payload.title,
      titleLower: payload.title.toLowerCase(),
      pathLower: payload.relPath.toLowerCase(),
      content: payload.content,
      lines: payload.lines,
      tags: payload.tags,
      headings: payload.headings,
      links: [],
      rawLinks: payload.rawLinks,
      ...(payload.frontmatterWarning !== undefined ? { frontmatterWarning: payload.frontmatterWarning } : {}),
      ...(payload.sig ? { sig: payload.sig } : {}),
    };
    if (computeNow) meta.links = this.computeLinksForMeta(meta);
    return meta;
  }

  private computeLinksForMeta(meta: IndexedNoteMeta): NoteLinkRef[] {
    const wikis: NoteLinkRef[] = [];
    const mds: NoteLinkRef[] = [];
    const spansToApply: Array<{ ref: NoteLinkRef; span: { line0: number; startChar: number; endChar: number } }> = [];

    // Preserve legacy order: all wikilinks in Foam order first, then markdown links in line order.
    for (const raw of meta.rawLinks) {
      if (raw.kind === 'wikilink') {
        const res = this.resolver.resolveTarget(raw.target);
        const ref: NoteLinkRef = {
          raw: raw.raw,
          kind: 'wikilink',
          target: raw.target,
          alias: raw.alias,
          heading: raw.heading,
          line: raw.line,
          resolvedPath: res.resolvedPath,
          ambiguousCandidates: res.ambiguousCandidates ? [...res.ambiguousCandidates] : undefined,
          broken: !res.resolvedPath && !res.ambiguousCandidates,
        };
        wikis.push(ref);
        const sp = (raw as RawWikilink & { span?: { line0: number; startChar: number; endChar: number } }).span;
        if (sp) spansToApply.push({ ref, span: sp });
      }
    }

    const lineSearchCursor = new Map<number, number>();
    for (const raw of meta.rawLinks) {
      if (raw.kind !== 'markdown') continue;
      const exists = raw.normalizedPath ? this.resolver.hasPath(raw.normalizedPath) : false;
      const ref: NoteLinkRef = {
        raw: raw.raw,
        kind: 'markdown',
        target: raw.target,
        alias: raw.alias,
        heading: raw.heading,
        line: raw.line,
        resolvedPath: exists ? raw.normalizedPath : undefined,
        broken: !exists,
      };
      mds.push(ref);

      const lineText = meta.lines[raw.line - 1] ?? '';
      const cursor = lineSearchCursor.get(raw.line) ?? 0;
      let idx = lineText.indexOf(raw.raw, cursor);
      if (idx < 0) idx = lineText.indexOf(raw.raw, 0);
      if (idx >= 0) {
        lineSearchCursor.set(raw.line, idx + raw.raw.length);
        spansToApply.push({ ref, span: { line0: raw.line - 1, startChar: idx, endChar: idx + raw.raw.length } });
      }
    }

    for (const { ref, span } of spansToApply) {
      setLinkSpan(ref, { line0: span.line0, startChar: span.startChar, endChar: span.endChar, hasEmbedPrefix: ref.raw.startsWith('!'), rawInner: '' });
    }

    return [...wikis, ...mds];
  }

  private lookupKeysForMeta(meta: IndexedNoteMeta): Set<string> {
    const keys = new Set<string>();
    for (const raw of meta.rawLinks) {
      for (const k of lookupKeysOfRawLink(raw)) keys.add(k);
    }
    return keys;
  }

  private clearSourceLinks(src: string, meta: IndexedNoteMeta): void {
    const oldOut = this.outResolvedPaths.get(src);
    if (oldOut) {
      for (const target of oldOut) {
        const set = this.inLinkSources.get(target);
        if (set) { set.delete(src); if (set.size === 0) this.inLinkSources.delete(target); }
      }
      this.outResolvedPaths.delete(src);
    }
    this.linkCountTotal -= this.resolvedOutCounts.get(src) ?? 0;
    this.resolvedOutCounts.delete(src);

    const keys = this.lookupKeysPerSource.get(src);
    if (keys) {
      for (const key of keys) {
        const set = this.sourcesByLookupKey.get(key);
        if (set) { set.delete(src); if (set.size === 0) this.sourcesByLookupKey.delete(key); }
      }
      this.lookupKeysPerSource.delete(src);
    }
  }

  private resolveSourceLinksInPlace(meta: IndexedNoteMeta): void {
    const src = meta.relPath;
    meta.links = this.computeLinksForMeta(meta);

    const outTargets = new Set<string>();
    let resolvedCount = 0;
    for (const l of meta.links) {
      if (l.resolvedPath) {
        resolvedCount++;
        outTargets.add(l.resolvedPath);
      }
    }
    this.linkCountTotal += resolvedCount;
    this.resolvedOutCounts.set(src, resolvedCount);
    if (outTargets.size) this.outResolvedPaths.set(src, outTargets);
    else this.outResolvedPaths.delete(src);
    for (const t of outTargets) {
      let set = this.inLinkSources.get(t);
      if (!set) { set = new Set(); this.inLinkSources.set(t, set); }
      set.add(src);
    }

    const keys = this.lookupKeysForMeta(meta);
    this.lookupKeysPerSource.set(src, keys);
    for (const k of keys) {
      let set = this.sourcesByLookupKey.get(k);
      if (!set) { set = new Set(); this.sourcesByLookupKey.set(k, set); }
      set.add(src);
    }

  }

  private bumpTagCounts(tags: readonly string[], delta: number): void {
    for (const tag of tags) {
      const next = (this.tagCounts.get(tag) ?? 0) + delta;
      if (next <= 0) this.tagCounts.delete(tag);
      else this.tagCounts.set(tag, next);
    }
  }

  private ensureGraphAdjacency(): void {
    if (!this.graphAdjDirty && !this.graphDirty) return;
    this.graphAdj.clear();
    const graph = this.getGraph();
    for (const e of graph.edges) {
      let s = this.graphAdj.get(e.source);
      if (!s) { s = new Set(); this.graphAdj.set(e.source, s); }
      s.add(e.target);
      let t = this.graphAdj.get(e.target);
      if (!t) { t = new Set(); this.graphAdj.set(e.target, t); }
      t.add(e.source);
    }
    this.graphAdjDirty = false;
    this.localGraphCache.clear();
  }

  /**
   * 同步提交增量变更（必须在 queue 任务内调用）。调用方需已完成磁盘读取与 parse。
   */
  private commitIncrementalInner(input: {
    upserts: Map<string, ParsedNotePayload>;
    deletes?: Set<string>;
    abnormalSet?: Map<string, string>;
    abnormalDelete?: Set<string>;
    folders?: string[];
    sigUpdates?: Map<string, FileSig>;
    sigDeletes?: Set<string>;
    bumpRevision: boolean;
  }): boolean {
    const deletes = new Set<string>();
    for (const p of input.deletes ?? []) deletes.add(p);
    for (const p of input.abnormalSet?.keys() ?? []) if (!input.upserts.has(p)) deletes.add(p);

    if (input.sigUpdates) for (const [k, sig] of input.sigUpdates) this.fileStatMap.set(k, sig);
    for (const k of input.sigDeletes ?? []) if (!input.upserts.has(k)) this.fileStatMap.delete(k);
    for (const k of input.sigDeletes ?? []) {
      if (!input.upserts.has(k) && this.abnormalByPath.has(k)) this.fileStatMap.set(k, input.sigUpdates?.get(k) ?? this.fileStatMap.get(k)!);
    }

    const affectedSources = new Set<string>();
    const pathSetChangedPaths = new Set<string>();
    for (const p of input.upserts.keys()) {
      if (!this.notes.has(p)) pathSetChangedPaths.add(p);
      affectedSources.add(p);
    }
    for (const p of input.deletes ?? []) {
      if (this.notes.has(p)) pathSetChangedPaths.add(p);
      affectedSources.add(p);
    }
    for (const p of pathSetChangedPaths) {
      for (const key of lookupKeysForPath(p)) {
        const sources = this.sourcesByLookupKey.get(key);
        if (sources) for (const s of sources) affectedSources.add(s);
      }
    }

    const dirtyBacklinkTargets = new Set<string>();
    const oldGraphSigs = new Map<string, string>();
    const oldMetaSnapshot = new Map<string, { title: string; tagsKey: string; content: string }>();
    for (const src of affectedSources) {
      const meta = this.notes.get(src);
      if (!meta) continue;
      oldGraphSigs.set(src, linksGraphSig(meta.links));
      oldMetaSnapshot.set(src, { title: meta.title, tagsKey: meta.tags.join(' '), content: meta.content });
      for (const t of this.outResolvedPaths.get(src) ?? []) dirtyBacklinkTargets.add(t);
      if (input.upserts.has(src)) this.bumpTagCounts(meta.tags, -1);
      this.clearSourceLinks(src, meta);
    }

    let publishedChanged = false;
    let graphInputsDirty = false;
    let treeChanged = false;
    const removedFromNotes = new Set<string>();

    for (const p of input.deletes ?? []) {
      const old = this.notes.get(p);
      if (old) {
        this.bumpTagCounts(old.tags, -1);
        this.notes.delete(p);
        removedFromNotes.add(p);
        this.treeNotePaths.delete(p);
        this.resolver.removePath(p);
        publishedChanged = true;
        graphInputsDirty = true;
        treeChanged = true;
      }
      this.fileStatMap.delete(p);
      this.abnormalByPath.delete(p);
    }

    for (const [p, payload] of input.upserts) {
      const prev = this.notes.get(p);
      const meta = this.buildMetaFromPayload(payload, false);
      this.notes.set(p, meta);
      this.resolver.addPath(p);
      if (this.abnormalByPath.delete(p)) treeChanged = true;
      if (!this.treeNotePaths.has(p)) treeChanged = true;
      this.treeNotePaths.add(p);
      this.bumpTagCounts(meta.tags, 1);
      if (meta.sig) this.fileStatMap.set(p, meta.sig);
      else if (payload.sig) this.fileStatMap.set(p, payload.sig);
      if (!prev || prev.content !== meta.content) publishedChanged = true;
      if (!prev) { graphInputsDirty = true; treeChanged = true; }
    }

    const preAbnormal = new Map(this.abnormalByPath);
    if (input.abnormalSet) {
      for (const [p, reason] of input.abnormalSet) {
        if (preAbnormal.get(p) !== reason || preAbnormal.has(p) === false) treeChanged = true;
        this.abnormalByPath.set(p, reason);
        if (this.treeNotePaths.delete(p)) treeChanged = true;
        const existing = this.notes.get(p);
        if (existing && !input.upserts.has(p)) {
          this.bumpTagCounts(existing.tags, -1);
          this.clearSourceLinks(p, existing);
          this.notes.delete(p);
          removedFromNotes.add(p);
          this.resolver.removePath(p);
          graphInputsDirty = true;
          publishedChanged = true;
          treeChanged = true;
        }
        if (preAbnormal.get(p) !== reason || preAbnormal.has(p) === false) publishedChanged = true;
      }
    }
    if (input.abnormalDelete) {
      for (const p of input.abnormalDelete) {
        if (this.abnormalByPath.delete(p)) { treeChanged = true; publishedChanged = true; }
      }
    }

    if (input.folders) {
      const nextSet = new Set(input.folders);
      if (nextSet.size !== this.foldersSet.size || input.folders.some((f) => !this.foldersSet.has(f))) {
        this.folders = [...input.folders];
        this.foldersSet = nextSet;
        treeChanged = true;
        publishedChanged = true;
      }
    }

    for (const src of affectedSources) {
      const meta = this.notes.get(src);
      if (!meta) continue;
      this.resolveSourceLinksInPlace(meta);
      for (const t of this.outResolvedPaths.get(src) ?? []) dirtyBacklinkTargets.add(t);
      const prevMeta = oldMetaSnapshot.get(src);
      const prevGraphSig = oldGraphSigs.get(src) ?? '';
      if (!prevMeta || prevMeta.title !== meta.title || prevMeta.tagsKey !== meta.tags.join(' ') || prevGraphSig !== linksGraphSig(meta.links)) {
        graphInputsDirty = true;
      }
    }

    for (const t of dirtyBacklinkTargets) this.backlinkItemCache.delete(t);
    if (treeChanged || pathSetChangedPaths.size > 0) this.treeCache = null;

    if (graphInputsDirty) {
      this.graphDirty = true;
      this.graphModelCache = null;
      this.graphNodeByIdCache = new Map();
      this.graphAdjDirty = true;
      this.localGraphCache.clear();
    }

    this.overviewCache = null;
    this.tagTreeCache = null;

    if (this.searchReadyFlag && this.miniSearch) {
      for (const p of removedFromNotes) {
        if (this.searchDocIds.has(p)) { this.miniSearch.discard(p); this.searchDocIds.delete(p); }
      }
      for (const [p] of input.upserts) {
        const meta = this.notes.get(p);
        if (!meta) continue;
        const doc = toSearchDoc(meta);
        if (this.searchDocIds.has(p)) this.miniSearch.replace(doc);
        else { this.miniSearch.add(doc); this.searchDocIds.add(p); }
      }
      this.searchPendingOps.clear();
    } else if (!this.searchReadyFlag) {
      for (const p of removedFromNotes) this.searchPendingOps.set(p, null);
      for (const [p] of input.upserts) {
        const meta = this.notes.get(p);
        if (meta) this.searchPendingOps.set(p, toSearchDoc(meta));
      }
    }

    if (publishedChanged) {
      if (input.bumpRevision) this.revision += 1;
      this.scheduleSnapshotSave();
      return true;
    }
    return false;
  }

  applyLocalPaths(changes: {
    upsertPaths?: string[];
    contentOverrides?: Map<string, { content: string; sig?: FileSig }>;
    deletePaths?: string[];
    abnormalSet?: Map<string, string>;
    folders?: string[];
  }, signal?: AbortSignal): Promise<{ revision: number; meta?: IndexedNoteMeta; metas?: Map<string, IndexedNoteMeta> }> {
    const upsertPaths = [...new Set(changes.upsertPaths ?? [])];
    const deletePaths = [...new Set(changes.deletePaths ?? [])];
    const run = this.enqueueTask(async () => {
      if (this.disposed) return { revision: this.revision };
      if (!this.metadataReadyFlag || !this.treeReadyFlag) {
        const { signal: sig, cleanup } = this.newAbortSignal(signal);
        try {
          await this.runFullColdBuildInner(sig);
        } finally {
          cleanup();
        }
        this.afterMetadataReadyScheduleSearch();
      }

      const canonicalRoot = await this.vaultFs.getCanonicalRoot();
      const upserts = new Map<string, ParsedNotePayload>();
      const abnormalSet = new Map<string, string>(changes.abnormalSet ?? []);
      const sigUpdates = new Map<string, FileSig>();

      await mapWithConcurrency(upsertPaths, 16, async (p) => {
        if (signal?.aborted) throw new KbError('CANCELLED', 'Index build cancelled');
        try {
          const override = changes.contentOverrides?.get(p);
          if (override) {
            const sig = override.sig ?? (await this.vaultFs.statFileSig(p));
            if (sig) {
              upserts.set(p, this.parseNotePayload(p, canonicalRoot, override.content, sig));
              sigUpdates.set(p, sig);
              abnormalSet.delete(p);
            }
            return;
          }
          const read = await this.readIndexedBody(p, signal);
          upserts.set(p, this.parseNotePayload(p, canonicalRoot, read.content, read.sig));
          sigUpdates.set(p, read.sig);
        } catch (err) {
          if (err instanceof KbError && err.code === 'CANCELLED') throw err;
          if (err instanceof KbError && err.code === 'NOT_FOUND') return;
          abnormalSet.set(p, err instanceof Error ? err.message : 'Unreadable file');
          const st = await this.vaultFs.statFileSig(p);
          if (st) sigUpdates.set(p, st);
        }
      });

      const deletesSet = new Set(deletePaths);
      for (const p of deletePaths) {
        if (!p.toLowerCase().endsWith('.md')) {
          const prefix = `${p}/`;
          for (const known of this.notes.keys()) if (known.startsWith(prefix)) deletesSet.add(known);
          for (const known of this.treeNotePaths) if (known.startsWith(prefix)) deletesSet.add(known);
        }
      }
      const finalDeletes = new Set<string>();
      for (const p of deletesSet) if (!upserts.has(p)) finalDeletes.add(p);

      this.commitIncrementalInner({
        upserts,
        deletes: finalDeletes,
        abnormalSet,
        folders: changes.folders,
        sigUpdates,
        bumpRevision: true,
      });

      const firstUpsert = upsertPaths[0] ? this.notes.get(upsertPaths[0]) : undefined;
      const metas = new Map<string, IndexedNoteMeta>();
      for (const p of upsertPaths) {
        const m = this.notes.get(p);
        if (m) metas.set(p, m);
      }
      return { revision: this.revision, ...(firstUpsert ? { meta: firstUpsert } : {}), metas };
    });
    run.catch(() => {});
    return run;
  }

  getFolders(): string[] {
    return [...this.foldersSet];
  }

  applyLocalFolders(folders: string[]): Promise<{ revision: number }> {
    const run = this.enqueueTask(async () => {
      if (this.disposed) return { revision: this.revision };
      if (!this.treeReadyFlag) {
        await this.runTreeOnlyInner();
      }
      const nextSet = new Set<string>();
      for (const f of folders) {
        nextSet.add(f);
        let parent = path.posix.dirname(f);
        while (parent && parent !== '.') { nextSet.add(parent); parent = path.posix.dirname(parent); }
      }
      const same = nextSet.size === this.foldersSet.size && [...nextSet].every((f) => this.foldersSet.has(f));
      if (!same) {
        this.folders = [...nextSet].sort(compareNames);
        this.foldersSet = nextSet;
        this.treeCache = null;
        if (this.metadataReadyFlag) this.revision += 1;
        else this.revision = Math.max(this.revision, 1);
      }
      return { revision: this.revision };
    });
    run.catch(() => {});
    return run;
  }

  private async runTreeOnlyInner(): Promise<void> {
    const { signal, cleanup } = this.newAbortSignal();
    try {
      const scan = await this.vaultFs.scanFileSignatures(signal);
      this.applyTreeScanCommit(scan, true);
    } finally {
      cleanup();
    }
  }

  private async runReconcileInner(signal: AbortSignal): Promise<void> {
    const canonicalRoot = await this.vaultFs.getCanonicalRoot();
    this.startWatcher(canonicalRoot);
    const scan = await this.vaultFs.scanFileSignatures(signal);
    this.checkAborted(signal);

    const upsertPaths: string[] = [];
    const deletePaths: string[] = [];
    const abnormalSet = new Map<string, string>();
    const sizeAbnormalPaths = new Set<string>();

    for (const ab of scan.abnormal) {
      sizeAbnormalPaths.add(ab.path);
      const prevReason = this.abnormalByPath.get(ab.path);
      if (!this.notes.has(ab.path) || prevReason !== ab.reason) abnormalSet.set(ab.path, ab.reason);
    }

    const nowMs = Date.now();
    const nextDirtyPaths = new Set(this.watchDirtyPaths);
    const deferredWatchCandidates: string[] = [];
    let forcedBudget = 32;
    for (const note of scan.notes) {
      const sig = scan.sigMap.get(note.relPath);
      const cachedSig = this.fileStatMap.get(note.relPath);
      const isNew = !this.notes.has(note.relPath) && !this.abnormalByPath.has(note.relPath);
      const sigDiff = !sameFileSig(sig, cachedSig);
      const prevReason = this.abnormalByPath.get(note.relPath);
      const wasEncodingAbnormal = prevReason !== undefined && !prevReason.startsWith('File exceeds maxNoteBytes');
      if (isNew || sigDiff || wasEncodingAbnormal) {
        upsertPaths.push(note.relPath);
        nextDirtyPaths.delete(note.relPath);
        continue;
      }
      const watchDirty = this.watchDirtyPaths.has(note.relPath) || this.hasWatchDirtyAncestor(note.relPath);
      if (watchDirty) {
        const lastRead = this.lastBodyReadAt.get(note.relPath) ?? 0;
        if (nowMs - lastRead > 2000 && forcedBudget > 0) {
          upsertPaths.push(note.relPath);
          nextDirtyPaths.delete(note.relPath);
          forcedBudget--;
        } else {
          deferredWatchCandidates.push(note.relPath);
        }
      }
    }
    void deferredWatchCandidates;

    for (const p of this.fileStatMap.keys()) {
      if (!scan.sigMap.has(p)) deletePaths.push(p);
    }

    this.watchDirtyPaths = nextDirtyPaths;

    const parsedMap = new Map<string, ParsedNotePayload>();
    const sigUpdates = new Map<string, FileSig>();
    await mapWithConcurrency(upsertPaths, 32, async (p) => {
      if (signal.aborted || this.disposed) throw new KbError('CANCELLED', 'Index build cancelled');
      if (sizeAbnormalPaths.has(p) && abnormalSet.has(p) && !this.notes.has(p)) {
        const sig = scan.sigMap.get(p);
        if (sig) sigUpdates.set(p, sig);
        return;
      }
      try {
        const read = await this.readIndexedBody(p, signal);
        parsedMap.set(p, this.parseNotePayload(p, canonicalRoot, read.content, read.sig));
        sigUpdates.set(p, read.sig);
      } catch (err) {
        if (err instanceof KbError && err.code === 'CANCELLED') throw err;
        abnormalSet.set(p, err instanceof Error ? err.message : 'Unreadable file');
        const sig = scan.sigMap.get(p);
        if (sig) sigUpdates.set(p, sig);
      }
    });

    const commitUpserts = new Map<string, ParsedNotePayload>();
    for (const [p, payload] of parsedMap) {
      const prev = this.notes.get(p);
      if (prev && prev.content === payload.content) {
        sigUpdates.set(p, payload.sig!);
        continue;
      }
      commitUpserts.set(p, payload);
    }

    for (const [p, reason] of [...abnormalSet.entries()]) {
      if (this.abnormalByPath.get(p) === reason && !this.notes.has(p)) abnormalSet.delete(p);
    }

    this.commitIncrementalInner({
      upserts: commitUpserts,
      deletes: new Set(deletePaths),
      abnormalSet,
      folders: scan.folders,
      sigUpdates,
      bumpRevision: true,
    });
  }

  private hasWatchDirtyAncestor(relPath: string): boolean {
    if (this.watchDirtyPaths.size === 0) return false;
    for (const dirty of this.watchDirtyPaths) {
      if (relPath.startsWith(`${dirty}/`)) return true;
    }
    return false;
  }

  private startWatcher(canonicalRoot: string): void {
    if (this.watcher || this.disposed) return;
    try {
      this.watcher = watch(canonicalRoot, { recursive: true }, (_event, filename) => {
        if (this.disposed) return;
        if (!filename || typeof filename !== 'string') {
          if (this.watchDebounceTimer) clearTimeout(this.watchDebounceTimer);
          this.watchDebounceTimer = setTimeout(() => { this.watchDebounceTimer = null; this.onExternalDirtyCallback?.(); }, 250);
          this.watchDebounceTimer.unref?.();
          this.onExternalDirtyCallback?.();
          return;
        }
        const norm = filename.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!norm || this.isWatchIgnored(norm)) return;
        this.watchDirtyPaths.add(norm);
        if (this.watchDebounceTimer) clearTimeout(this.watchDebounceTimer);
        this.watchDebounceTimer = setTimeout(() => {
          this.watchDebounceTimer = null;
          this.onExternalDirtyCallback?.();
        }, 250);
          this.watchDebounceTimer.unref?.();
      });
      this.watcher.unref();
      this.watcher.on('error', () => {
        try { this.watcher?.close(); } catch {}
        this.watcher = null;
      });
    } catch {
      this.watcher = null;
    }
  }

  private isWatchIgnored(rel: string): boolean {
    return this.vaultFs.isIgnored(rel) || rel.startsWith('.kb-tmp-') || rel.includes('/.kb-tmp-');
  }

  getNoteMeta(relPath: string): IndexedNoteMeta | undefined {
    return this.notes.get(relPath);
  }

  getMetaForFreshRead(relPath: string, readContent: string, readSig?: FileSig): IndexedNoteMeta {
    const cached = this.notes.get(relPath);
    if (this.metadataReadyFlag && cached && cached.content === readContent) {
      return cached;
    }
    const canonicalRoot = this.vaultFs.rootPath;
    const payload = this.parseNotePayload(relPath, canonicalRoot, readContent, readSig);
    // Resolve against current resolver if metadata ready, else against scanned path set
    if (this.metadataReadyFlag) {
      const meta = this.buildMetaFromPayload(payload);
      meta.links = this.computeLinksForMeta(meta);
      return meta;
    }
    // Unindexed vault: build temporary resolver from treeNotePaths for link resolution only
    const savedResolver = this.resolver;
    const tempResolver = new WikilinkResolverIndex(this.treeNotePaths);
    this.resolver = tempResolver;
    try {
      const meta = this.buildMetaFromPayload(payload);
      meta.links = this.computeLinksForMeta(meta);
      return meta;
    } finally {
      this.resolver = savedResolver;
    }
  }

  getTree(): TreeNode[] {
    if (this.treeCache) return this.treeCache;
    const rootChildren: TreeNode[] = [];
    const folderMap = new Map<string, TreeNode>();

    const ensureFolder = (folderPath: string): TreeNode => {
      const existing = folderMap.get(folderPath);
      if (existing) return existing;
      const node: TreeNode = { name: path.posix.basename(folderPath), path: folderPath, kind: 'folder', children: [] };
      folderMap.set(folderPath, node);
      const parent = path.posix.dirname(folderPath);
      if (parent === '.') rootChildren.push(node);
      else ensureFolder(parent).children!.push(node);
      return node;
    };

    const addLeaf = (relPath: string, kind: 'note' | 'abnormal', reason?: string) => {
      const leaf: TreeNode = { name: path.posix.basename(relPath), path: relPath, kind, reason };
      const parent = path.posix.dirname(relPath);
      if (parent === '.') rootChildren.push(leaf);
      else ensureFolder(parent).children!.push(leaf);
    };

    for (const folder of this.folders) ensureFolder(folder);
    for (const relPath of [...this.treeNotePaths].sort(compareCodeUnitLocal)) addLeaf(relPath, 'note');
    const abnormalSorted = [...this.abnormalByPath.entries()].sort((a, b) => compareCodeUnitLocal(a[0], b[0]));
    for (const [abPath, reason] of abnormalSorted) addLeaf(abPath, 'abnormal', reason);

    const sortTree = (nodes: TreeNode[]) => {
      nodes.sort((a, b) => {
        if (a.kind === 'folder' && b.kind !== 'folder') return -1;
        if (a.kind !== 'folder' && b.kind === 'folder') return 1;
        return compareNames(a.name, b.name);
      });
      for (const n of nodes) if (n.children) sortTree(n.children);
    };
    sortTree(rootChildren);
    this.treeCache = rootChildren;
    return rootChildren;
  }

  getGraph(): GraphData {
    if (!this.graphDirty && this.graphModelCache) return this.graphModelCache;
    const folderOf = (relPath: string) => (relPath.includes('/') ? relPath.slice(0, relPath.indexOf('/')) : '');
    const nodes: GraphNodeInput[] = [];
    const links: GraphLinkInput[] = [];
    for (const note of this.notes.values()) {
      nodes.push({ id: note.relPath, label: note.title, group: folderOf(note.relPath), tags: note.tags });
      for (const link of note.links) {
        if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) {
          links.push({ source: note.relPath, ambiguous: true });
          continue;
        }
        if (link.resolvedPath) {
          links.push({ source: note.relPath, target: link.resolvedPath });
          continue;
        }
        let createPath: string;
        try {
          createPath = link.kind === 'markdown'
            ? normalizeRelativeLink(note.relPath, link.target)
            : validateVaultRelativePath(/\.md$/i.test(link.target) ? link.target : `${link.target}.md`);
        } catch {
          continue;
        }
        links.push({
          source: note.relPath,
          placeholder: {
            id: `missing:${createPath.toLowerCase()}`,
            label: path.posix.basename(createPath, '.md'),
            group: folderOf(createPath),
            path: createPath,
          },
        });
      }
    }
    const data = buildGraph({ nodes, links });
    this.graphModelCache = data;
    this.graphNodeByIdCache = new Map(data.nodes.map((n) => [n.id, n]));
    this.graphDirty = false;
    this.graphAdjDirty = true;
    this.localGraphCache.clear();
    return data;
  }

  getLocalGraph(relPath: string, depth = 1): GraphData {
    this.ensureGraphAdjacency();
    const cleanDepth = localDepthValue(depth);
    const cacheKey = `${this.revision}\u0000${relPath}\u0000${cleanDepth}`;
    const hit = this.localGraphCache.get(cacheKey);
    if (hit) return hit;

    const graph = this.getGraph();
    const nodeById = this.graphNodeByIdCache;
    if (!nodeById.has(relPath)) {
      const empty = { nodes: [], edges: [] };
      this.localGraphCache.set(cacheKey, empty);
      return empty;
    }

    const seen = new Set<string>([relPath]);
    let frontier = [relPath];
    for (let level = 0; level < cleanDepth && frontier.length > 0; level++) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const neighbor of this.graphAdj.get(id) ?? []) {
          if (seen.has(neighbor)) continue;
          seen.add(neighbor);
          next.push(neighbor);
        }
      }
      frontier = next;
    }

    const nodes = [...seen].map((id) => nodeById.get(id)!).filter(Boolean).sort((a, b) => compareCodeUnit(a.id, b.id));
    const edges = graph.edges.filter((e) => seen.has(e.source) && seen.has(e.target));
    const data: GraphData = { nodes, edges };
    if (this.localGraphCache.size >= 64) {
      const firstKey = this.localGraphCache.keys().next().value;
      if (firstKey !== undefined) this.localGraphCache.delete(firstKey);
    }
    this.localGraphCache.set(cacheKey, data);
    return data;
  }

  getBacklinks(targetRelPath: string): BacklinkItem[] {
    const cached = this.backlinkItemCache.get(targetRelPath);
    if (cached) return cached;
    const sources = this.inLinkSources.get(targetRelPath);
    const items: BacklinkItem[] = [];
    if (sources) {
      for (const src of sources) {
        const note = this.notes.get(src);
        if (!note) continue;
        for (const link of note.links) {
          if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) continue;
          if (link.resolvedPath !== targetRelPath) continue;
          const lineText = note.lines[link.line - 1] ?? '';
          items.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            line: link.line,
            excerpt: lineText.trim().slice(0, 160),
            kind: link.kind,
          });
        }
      }
    }
    items.sort((a, b) => compareNames(a.sourcePath, b.sourcePath) || a.line - b.line);
    this.backlinkItemCache.set(targetRelPath, items);
    return items;
  }

  getOverview(): VaultOverview {
    if (this.overviewCache) return this.overviewCache;
    const orphanNotes: Array<{ path: string; title: string }> = [];
    const brokenLinks: VaultOverview['brokenLinks'] = [];
    for (const note of this.notes.values()) {
      if ((this.resolvedOutCounts.get(note.relPath) ?? 0) === 0 && (this.inLinkSources.get(note.relPath)?.size ?? 0) === 0) {
        orphanNotes.push({ path: note.relPath, title: note.title });
      }
      for (const link of note.links) {
        if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) continue;
        if (link.resolvedPath) continue;
        if (link.broken) {
          brokenLinks.push({
            sourcePath: note.relPath,
            sourceTitle: note.title,
            target: link.target,
            line: link.line,
            kind: link.kind,
          });
        }
      }
    }
    orphanNotes.sort((a, b) => compareNames(a.path, b.path));

    const tags = [...this.tagCounts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || compareNames(a.tag, b.tag));

    brokenLinks.sort((a, b) => compareNames(a.sourcePath, b.sourcePath) || a.line - b.line);
    const abnormalFiles = [...this.abnormalByPath.entries()]
      .map(([path, reason]) => ({ path, reason }))
      .sort((a, b) => compareNames(a.path, b.path));

    const overview: VaultOverview = {
      vaultId: this.vaultId,
      revision: this.revision,
      noteCount: this.notes.size,
      linkCount: this.linkCountTotal,
      tagCount: tags.length,
      tags,
      orphanNotes,
      brokenLinks,
      abnormalFiles,
    };
    this.overviewCache = overview;
    return overview;
  }

  getTagTree(): TagTreeNode[] {
    if (this.tagTreeCache) return this.tagTreeCache;
    const counts = new Map<string, number>();
    for (const note of this.notes.values()) {
      const own = new Set<string>();
      for (const tag of note.tags) {
        const parts = tag.split('/').filter(Boolean);
        for (let i = 1; i <= parts.length; i++) own.add(parts.slice(0, i).join('/'));
      }
      for (const tag of own) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const roots: TagTreeNode[] = [];
    const byId = new Map<string, TagTreeNode>();
    for (const id of [...counts.keys()].sort(compareNames)) {
      const node: TagTreeNode = { id, label: id.slice(id.lastIndexOf('/') + 1), count: counts.get(id)! };
      byId.set(id, node);
      const parentPath = id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '';
      const parent = byId.get(parentPath);
      if (parent) (parent.children ??= []).push(node);
      else roots.push(node);
    }
    this.tagTreeCache = roots;
    return roots;
  }

  quickOpen(query: string, limit = 20, forCompletion = false): Array<SearchHit & { insertText?: string }> {
    const cleanLimit = Math.max(1, limit);
    const trimmed = query.trim();
    const lower = trimmed.toLowerCase();
    const candidates: IndexedNoteMeta[] = [];
    for (const n of this.notes.values()) {
      if (!trimmed || n.titleLower.includes(lower) || n.pathLower.includes(lower)) candidates.push(n);
    }
    candidates.sort((a, b) => {
      const ap = lower && a.titleLower.startsWith(lower) ? 0 : 1;
      const bp = lower && b.titleLower.startsWith(lower) ? 0 : 1;
      return ap - bp || compareCodeUnit(a.relPath, b.relPath);
    });

    const out: Array<SearchHit & { insertText?: string }> = [];
    for (const n of candidates.slice(0, cleanLimit)) {
      const hit: SearchHit & { insertText?: string } = {
        path: n.relPath,
        title: n.title,
        score: trimmed ? (n.titleLower.startsWith(lower) ? 1 : 0.5) : 1,
        matchedInTitle: trimmed ? n.titleLower.includes(lower) : true,
        tags: n.tags,
      };
      if (forCompletion) {
        const stem = path.posix.basename(n.relPath).replace(/\.md$/i, '');
        hit.insertText = this.resolver.basenameLowerCount(stem.toLowerCase()) > 1
          ? n.relPath.replace(/\.md$/i, '')
          : stem;
      }
      out.push(hit);
    }
    return out;
  }

  resolveTargets(targets: string[]): Record<string, LinkResolutionResult> {
    const result: Record<string, LinkResolutionResult> = {};
    for (const t of targets) {
      if (typeof t !== 'string' || !t.trim()) continue;
      const r = this.resolver.resolveTarget(t);
      const item: LinkResolutionResult = {};
      if (r.resolvedPath !== undefined) item.resolvedPath = r.resolvedPath;
      if (r.ambiguousCandidates !== undefined) item.ambiguousCandidates = [...r.ambiguousCandidates];
      result[t] = item;
    }
    return result;
  }

  getCandidateSourcePaths(targetRelPath: string): string[] {
    const set = new Set<string>(this.inLinkSources.get(targetRelPath) ?? []);
    for (const key of lookupKeysForPath(targetRelPath)) {
      for (const src of this.sourcesByLookupKey.get(key) ?? []) set.add(src);
    }
    return [...set];
  }

  getFileSig(relPath: string): FileSig | undefined {
    return this.fileStatMap.get(relPath);
  }

  refreshSingleNoteFromDisk(relPath: string, content: string, sig: FileSig): void {
    const canonicalRoot = this.vaultFs.rootPath;
    const payload = this.parseNotePayload(relPath, canonicalRoot, content, sig);
    this.commitIncrementalInner({
      upserts: new Map([[relPath, payload]]),
      sigUpdates: new Map([[relPath, sig]]),
      bumpRevision: true,
    });
  }

  searchFullText(query: string, tagsFilter?: string[], limit = 30): SearchHit[] {
    const trimmed = query.trim();
    const requiredTags = (tagsFilter ?? []).map((t) => t.replace(/^#/, '').trim()).filter(Boolean);

    const matchesTags = (note: IndexedNoteMeta) =>
      requiredTags.every((t) => note.tags.some((tag) => tag === t || tag.startsWith(`${t}/`)));

    if (!trimmed) {
      return [...this.notes.values()]
        .filter(matchesTags)
        .sort((a, b) => compareNames(a.relPath, b.relPath))
        .slice(0, limit)
        .map((n) => ({ path: n.relPath, title: n.title, score: 1, matchedInTitle: true, tags: n.tags }));
    }

    const candidates = new Map<string, number>();
    if (this.miniSearch && this.searchReadyFlag) {
      for (const hit of this.miniSearch.search(trimmed)) {
        candidates.set(String(hit.id), hit.score);
      }
    }

    const terms = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    for (const note of this.notes.values()) {
      if (!matchesTags(note)) continue;
      const haystack = `${note.title}\n${note.relPath}\n${note.content}`.toLowerCase();
      if (terms.every((t) => haystack.includes(t)) && !candidates.has(note.relPath)) {
        candidates.set(note.relPath, 1);
      }
    }

    const hits: SearchHit[] = [];
    for (const [relPath, score] of candidates.entries()) {
      const note = this.notes.get(relPath);
      if (!note || !matchesTags(note)) continue;
      const lowerTitle = note.title.toLowerCase();
      const matchedInTitle = terms.every((t) => lowerTitle.includes(t));
      let line: number | undefined;
      let excerpt: string | undefined;
      for (let i = 0; i < note.lines.length; i++) {
        const lineText = note.lines[i]!;
        const lowerLine = lineText.toLowerCase();
        if (terms.some((t) => lowerLine.includes(t))) {
          line = i + 1;
          excerpt = lineText.trim().slice(0, 180);
          break;
        }
      }
      hits.push({ path: note.relPath, title: note.title, score, matchedInTitle, tags: note.tags, line, excerpt });
    }

    hits.sort((a, b) => {
      if (a.matchedInTitle !== b.matchedInTitle) return a.matchedInTitle ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return compareNames(a.path, b.path);
    });
    return hits.slice(0, limit);
  }

  planRenameEdits(oldRelPath: string, newRelPath: string): {
    editsByFile: Map<string, { newContent: string; kind: 'wikilink' | 'markdown' | 'both'; editCount: number }>;
    plan: RenamePlanItem[];
    skippedAmbiguous: number;
  } {
    const editsByFile = new Map<string, { newContent: string; kind: 'wikilink' | 'markdown' | 'both'; editCount: number }>();
    if (!this.notes.get(oldRelPath)) return { editsByFile, plan: [], skippedAmbiguous: 0 };

    const candidateSources = new Set<string>(this.getCandidateSourcePaths(oldRelPath));
    const newStem = path.posix.basename(newRelPath).replace(/\.md$/i, '');
    const newTargetIdent = this.computeFutureWikilinkIdentifier(oldRelPath, newRelPath, newStem);

    interface PendingEdit { line0: number; startChar: number; endChar: number; text: string; kind: 'wikilink' | 'markdown' }
    const editsBySource = new Map<string, PendingEdit[]>();
    const countsBySource = new Map<string, { wiki: number; md: number }>();
    let skippedAmbiguous = 0;

    for (const src of candidateSources) {
      const note = this.notes.get(src);
      if (!note) continue;

      for (const l of note.links) {
        if (l.kind === 'wikilink' && l.ambiguousCandidates && l.ambiguousCandidates.includes(oldRelPath)) {
          skippedAmbiguous++;
          continue;
        }
        if (src === oldRelPath || l.resolvedPath !== oldRelPath) continue;
        const span = getLinkSpan(l);
        const line0 = l.line - 1;
        const lineText = note.lines[line0] ?? '';
        let startChar = span?.startChar ?? lineText.indexOf(l.raw);
        let endChar = span?.endChar ?? startChar + l.raw.length;
        if (startChar < 0 || lineText.slice(startChar, endChar) !== l.raw) {
          startChar = lineText.indexOf(l.raw);
          endChar = startChar + l.raw.length;
        }
        if (startChar < 0) continue;
        const newText = l.kind === 'wikilink'
          ? this.formatWikilinkReplacement(l, newTargetIdent)
          : this.formatMarkdownReplacement(note.relPath, newRelPath, l);
        const list = editsBySource.get(src) ?? [];
        list.push({ line0, startChar, endChar, text: newText, kind: l.kind });
        editsBySource.set(src, list);
        const c = countsBySource.get(src) ?? { wiki: 0, md: 0 };
        if (l.kind === 'wikilink') c.wiki++; else c.md++;
        countsBySource.set(src, c);
      }
    }

    for (const [src, list] of editsBySource) {
      const note = this.notes.get(src);
      if (!note) continue;
      const lines = [...note.lines];
      const byLine = new Map<number, PendingEdit[]>();
      for (const e of list) {
        const arr = byLine.get(e.line0) ?? [];
        arr.push(e);
        byLine.set(e.line0, arr);
      }
      for (const [line0, arr] of byLine) {
        arr.sort((a, b) => b.startChar - a.startChar || b.endChar - a.endChar);
        let cur = lines[line0] ?? '';
        for (const e of arr) {
          if (e.startChar < 0 || e.endChar > cur.length) continue;
          cur = cur.slice(0, e.startChar) + e.text + cur.slice(e.endChar);
        }
        lines[line0] = cur;
      }
      const c = countsBySource.get(src)!;
      if (c.wiki === 0 && c.md === 0) continue;
      const kind = c.wiki > 0 && c.md > 0 ? 'both' : c.wiki > 0 ? 'wikilink' : 'markdown';
      editsByFile.set(src, { newContent: lines.join(note.content.includes('\r\n') ? '\r\n' : '\n'), kind, editCount: c.wiki + c.md });
    }

    const plan: RenamePlanItem[] = [...editsByFile.entries()]
      .map(([sourcePath, info]) => ({ sourcePath, editCount: info.editCount, kind: info.kind }))
      .sort((a, b) => compareNames(a.sourcePath, b.sourcePath));

    return { editsByFile, plan, skippedAmbiguous };
  }

  private computeFutureWikilinkIdentifier(oldRelPath: string, newRelPath: string, newStem: string): string {
    const stemCandidates = this.resolver.listStemLower(newStem.toLowerCase()).filter((p) => p !== oldRelPath && p !== newRelPath);
    const futureStemPaths = [...stemCandidates, newRelPath];
    if (futureStemPaths.length <= 1) return newStem;
    const newNoMd = newRelPath.replace(/\.md$/i, '');
    const tokens = newNoMd.split('/');
    for (let depth = 2; depth <= tokens.length; depth++) {
      const cand = tokens.slice(-depth).join('/');
      const candLower = cand.toLowerCase();
      const conflicts = futureStemPaths.some((other) => {
        if (other === newRelPath) return false;
        const otherNoMd = other.replace(/\.md$/i, '');
        return otherNoMd.toLowerCase() === candLower || otherNoMd.toLowerCase().endsWith(`/${candLower}`);
      });
      if (!conflicts) return cand;
    }
    return newNoMd;
  }

  private formatWikilinkReplacement(link: NoteLinkRef, newIdent: string): string {
    const raw = link.raw;
    const bang = raw.startsWith('!') ? '!' : '';
    const inner = raw.replace(/^!?\[\[/, '').replace(/\]\]$/, '');
    const pipeIdx = inner.indexOf('|');
    const pipePart = pipeIdx >= 0 ? inner.slice(pipeIdx) : '';
    const targetAndHeading = pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner;
    const hashIdx = targetAndHeading.indexOf('#');
    const headPart = hashIdx >= 0 ? targetAndHeading.slice(hashIdx) : '';
    return `${bang}[[${newIdent}${headPart}${pipePart}]]`;
  }

  private formatMarkdownReplacement(fromRelPath: string, newRelPath: string, link: NoteLinkRef): string {
    const fromDir = path.posix.dirname(fromRelPath);
    let nextRel = path.posix.relative(fromDir === '.' ? '' : fromDir, newRelPath);
    if (!nextRel.startsWith('.')) nextRel = `./${nextRel}`;
    const suffix = link.heading ? `#${link.heading}` : '';
    return `[${link.alias ?? path.posix.basename(newRelPath, '.md')}](${nextRel}${suffix})`;
  }

  /** 快照导出（供 .foam/cache 序列化） */
  exportSnapshotNotes(): SnapshotNoteRecord[] {
    const out: SnapshotNoteRecord[] = [];
    for (const meta of this.notes.values()) {
      const sig = meta.sig ?? this.fileStatMap.get(meta.relPath);
      if (!sig) continue;
      out.push({ relPath: meta.relPath, content: meta.content, title: meta.title, headings: meta.headings, tags: meta.tags, rawLinks: meta.rawLinks, lines: meta.lines, sig });
    }
    return out;
  }

  private scheduleSnapshotSave(): void {
    if (!this.options.persistentIndexCache || !this.options.saveSnapshot || this.disposed || !this.metadataReadyFlag) return;
    this.snapshotDirty = true;
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = setTimeout(() => {
      this.snapshotTimer = null;
      this.flushSnapshot().catch(() => {});
    }, 5000);
    this.snapshotTimer.unref?.();
  }

  async flushSnapshot(): Promise<void> {
    if (!this.options.persistentIndexCache || !this.options.saveSnapshot || this.disposed || !this.metadataReadyFlag) return;
    if (this.snapshotInFlight) { await this.snapshotInFlight.catch(() => {}); }
    if (!this.snapshotDirty || this.disposed) return;
    this.snapshotDirty = false;
    const data = this.exportSnapshotNotes();
    const p = this.options.saveSnapshot({ notes: data });
    this.snapshotInFlight = p;
    try {
      await p;
    } catch {
      // Cache writes are best-effort
    } finally {
      if (this.snapshotInFlight === p) this.snapshotInFlight = null;
    }
  }

  waitForIdleTimers(): Promise<void> {
    return this.snapshotInFlight ?? Promise.resolve();
  }
}

export interface LinkResolutionResult {
  resolvedPath?: string;
  ambiguousCandidates?: string[];
}

function headFromHeadingPart(headPart: string): string | undefined {
  if (!headPart.startsWith('#')) return undefined;
  const raw = headPart.slice(1).split('#')[0] ?? '';
  return raw.trim() || undefined;
}

