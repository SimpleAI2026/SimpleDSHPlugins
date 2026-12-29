import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type {
  BacklinkItem,
  GraphLayoutData,
  GraphData,
  NoteDocument,
  RenameResult,
  SearchHit,
  TrashManifest,
  TreeNode,
  UserPreferences,
  VaultOverview,
  VaultStatus,
} from '../shared/contracts.ts';
import type { KnowledgeNotesConfig } from './config.ts';
import { KbError } from './errors.ts';
import { VaultIndex, rewriteOwnRelativeLinks, type IndexedNoteMeta } from './foam-kernel.ts';
import { VaultStore } from './storage.ts';
import { computeSnapshotConfigHash, loadIndexSnapshot, saveIndexSnapshot } from './index-snapshot.ts';
import { LayoutManager, type PositionsRecord } from './layout-manager.ts';
import { VaultFs, mapWithConcurrency, sameFileSig, type DshFsLike, type FileSig, validateVaultRelativePath } from './vault-fs.ts';

function metaSummaryOf(meta: IndexedNoteMeta | undefined): { title: string; tags: string[]; headings: NoteDocument['headings']; links: NoteDocument['links'] } | undefined {
  if (!meta) return undefined;
  return { title: meta.title, tags: [...meta.tags], headings: meta.headings, links: meta.links };
}

/** 宿主 directoryPicker 服务中本插件用到的部分。 */
export interface DirectoryPickerLike {
  capability(): { kind: string; pick?(signal: AbortSignal): Promise<string | null> };
}

export class KnowledgeService {
  readonly config: KnowledgeNotesConfig;
  private readonly store: VaultStore;
  private readonly getFs: () => DshFsLike | undefined;
  private readonly getDirectoryPicker: () => DirectoryPickerLike | undefined;
  private readonly indexes = new Map<string, VaultIndex>();
  private readonly writeQueues = new Map<string, Promise<unknown>>();
  private readonly layoutManager: LayoutManager;

  constructor(options: {
    config: KnowledgeNotesConfig;
    store: VaultStore;
    getFs?: () => DshFsLike | undefined;
    getDirectoryPicker?: () => DirectoryPickerLike | undefined;
  }) {
    this.config = options.config;
    this.store = options.store;
    this.getFs = options.getFs ?? (() => undefined);
    this.getDirectoryPicker = options.getDirectoryPicker ?? (() => undefined);
    this.layoutManager = new LayoutManager({
      prelayoutEnabled: this.config.graphPrelayoutEnabled,
      persistentIndexCache: this.config.persistentIndexCache,
      timeoutMs: this.config.graphPrelayoutTimeoutMs,
    });
  }

  /** 访问知识库状态前必须等待。 */
  async ready(): Promise<void> {
    await this.store.open();
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.indexes.values()].map(async (idx) => {
      await Promise.race([idx.flushSnapshot().catch(() => {}), new Promise<void>((r) => setTimeout(r, 1500))]);
      idx.dispose();
    }));
    await this.layoutManager.dispose();
    this.indexes.clear();
    await this.store.close();
  }

  private enqueueWrite<T>(key: string, task: () => Promise<T>): Promise<T> {
    const prev = this.writeQueues.get(key) ?? Promise.resolve();
    const next = prev.then(task, task);
    this.writeQueues.set(
      key,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }

  private getVaultIndex(vaultId: string): VaultIndex {
    const state = this.store.peekState();
    const record = state.vaults.find((v) => v.id === vaultId);
    if (!record) {
      throw new KbError('VAULT_NOT_FOUND', `Vault not found: ${vaultId}`);
    }
    let idx = this.indexes.get(vaultId);
    if (!idx) {
      const vaultFs = new VaultFs({
        rootPath: record.rootPath,
        dshFs: this.getFs(),
        ignoreGlobs: this.config.ignoreGlobs,
        maxNoteBytes: this.config.maxNoteBytes,
      });
      const configHash = computeSnapshotConfigHash({ ignoreGlobs: this.config.ignoreGlobs, maxNoteBytes: this.config.maxNoteBytes });
      const rootForCache = record.rootPath;
      const created = new VaultIndex(vaultId, vaultFs, {
        persistentIndexCache: this.config.persistentIndexCache,
        configHash,
        loadSnapshot: this.config.persistentIndexCache
          ? (signal) => loadIndexSnapshot({ vaultRoot: rootForCache, configHash, maxNoteBytes: this.config.maxNoteBytes, enabled: true, ...(signal ? { signal } : {}) })
          : undefined,
        saveSnapshot: this.config.persistentIndexCache
          ? (snapshot) => saveIndexSnapshot({ vaultRoot: rootForCache, configHash, notes: snapshot.notes, enabled: true })
          : undefined,
      });
      created.setExternalDirtyCallback(() => {
        void created.reconcileFromDisk().catch(() => {});
      });
      this.indexes.set(vaultId, created);
      idx = created;
    }
    return idx;
  }

  async pickDirectory(signal: AbortSignal): Promise<{ supported: boolean; path: string | null }> {
    const capability = this.getDirectoryPicker()?.capability();
    // browse 型需要应用内目录浏览界面，本插件改走手动输入路径。
    if (capability?.kind !== 'native' || !capability.pick) {
      return { supported: false, path: null };
    }
    const picked = await capability.pick(signal);
    return { supported: true, path: typeof picked === 'string' && picked.trim() ? picked.trim() : null };
  }

  async listVaults(): Promise<{ vaults: VaultStatus[]; preferences: UserPreferences; pollIntervalMs: number }> {
    const state = this.store.peekState();
    const vaults: VaultStatus[] = [];
    for (const rec of state.vaults) {
      const idx = this.getVaultIndex(rec.id);
      let available = true;
      let unavailableReason: string | undefined;
      try {
        await idx.vaultFs.ensureAvailable();
      } catch (err) {
        available = false;
        unavailableReason = err instanceof Error ? err.message : 'Vault directory unavailable';
      }
      vaults.push({
        ...rec,
        available,
        unavailableReason,
        revision: idx.revision,
        indexed: idx.isIndexed(),
      });
    }
    return { vaults, preferences: state.preferences, pollIntervalMs: this.config.pollIntervalMs };
  }

  async addVault(rootPath: string, name?: string): Promise<VaultStatus> {
    if (typeof rootPath !== 'string' || rootPath.trim().length === 0) {
      throw new KbError('INVALID_INPUT', 'Vault path is required');
    }
    const resolvedRoot = path.resolve(rootPath.trim());
    const tempFs = new VaultFs({
      rootPath: resolvedRoot,
      dshFs: this.getFs(),
      ignoreGlobs: this.config.ignoreGlobs,
      maxNoteBytes: this.config.maxNoteBytes,
    });
    const canonical = await tempFs.ensureAvailable();

    const state = this.store.getState();
    const existing = state.vaults.find((v) => path.resolve(v.rootPath) === canonical);
    if (existing) {
      throw new KbError('NAME_CONFLICT', 'This directory is already registered as a vault', { vaultId: existing.id });
    }

    const record = {
      id: `vault-${randomUUID().slice(0, 8)}`,
      name: (name && name.trim()) || path.basename(canonical) || 'Vault',
      rootPath: canonical,
      addedAt: new Date().toISOString(),
    };
    state.vaults.push(record);
    if (!state.preferences.activeVaultId) {
      state.preferences.activeVaultId = record.id;
    }
    await this.store.saveState(state);
    const idx = this.getVaultIndex(record.id);
    return {
      ...record,
      available: true,
      revision: idx.revision,
      indexed: idx.isIndexed(),
    };
  }

  async removeVault(vaultId: string): Promise<{ removed: boolean }> {
    const state = this.store.getState();
    const before = state.vaults.length;
    state.vaults = state.vaults.filter((v) => v.id !== vaultId);
    if (state.vaults.length === before) {
      throw new KbError('VAULT_NOT_FOUND', `Vault not found: ${vaultId}`);
    }
    if (state.preferences.activeVaultId === vaultId) {
      state.preferences.activeVaultId = state.vaults[0]?.id ?? null;
    }
    delete state.preferences.lastOpenedNoteByVault[vaultId];
    delete state.preferences.bookmarksByVault?.[vaultId];
    await this.store.saveState(state);
    const idx = this.indexes.get(vaultId);
    if (idx) {
      idx.dispose();
      this.indexes.delete(vaultId);
    }
    return { removed: true };
  }

  async selectVault(vaultId: string): Promise<{ activeVaultId: string; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const state = this.store.getState();
    state.preferences.activeVaultId = vaultId;
    await this.store.saveState(state);
    return { activeVaultId: vaultId, revision: idx.revision };
  }

  async setPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
    const state = this.store.getState();
    if (patch.activeVaultId !== undefined) state.preferences.activeVaultId = patch.activeVaultId;
    if (patch.previewMode === 'split' || patch.previewMode === 'edit' || patch.previewMode === 'preview') {
      state.preferences.previewMode = patch.previewMode;
    }
    if (patch.lastOpenedNoteByVault) {
      state.preferences.lastOpenedNoteByVault = {
        ...state.preferences.lastOpenedNoteByVault,
        ...patch.lastOpenedNoteByVault,
      };
    }
    if (patch.bookmarksByVault && typeof patch.bookmarksByVault === 'object') {
      const next = { ...state.preferences.bookmarksByVault };
      for (const [vaultId, paths] of Object.entries(patch.bookmarksByVault)) {
        if (!Array.isArray(paths)) continue;
        next[vaultId] = [...new Set(paths.filter((p): p is string => typeof p === 'string'))].slice(0, 500);
      }
      state.preferences.bookmarksByVault = next;
    }
    await this.store.saveState(state);
    return state.preferences;
  }

  async getTree(vaultId: string, signal?: AbortSignal, options?: { fullMetadata?: boolean }): Promise<{ tree: TreeNode[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    if (options?.fullMetadata) {
      await idx.ensureMetadata(signal);
    } else {
      await idx.ensureTree(signal);
      idx.startPipeline();
    }
    return { tree: idx.getTree(), revision: idx.revision };
  }

  async graph(vaultId: string, signal?: AbortSignal): Promise<{ graph: GraphData; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { graph: idx.getGraph(), revision: idx.revision };
  }

  async createFolder(vaultId: string, relPath: string): Promise<{ path: string; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      await idx.vaultFs.createFolder(cleanRel);
      const folders = idx.getFolders();
      if (!folders.includes(cleanRel)) folders.push(cleanRel);
      const res = await idx.applyLocalFolders(folders);
      return { path: cleanRel, revision: res.revision };
    });
  }

  /** 笔记改名或删除后同步收藏与上次打开记录。 */
  private async repointNote(vaultId: string, oldPath: string, newPath: string | null): Promise<void> {
    const state = this.store.getState();
    const { preferences } = state;
    const bookmarks = preferences.bookmarksByVault?.[vaultId];
    if (bookmarks?.includes(oldPath)) {
      preferences.bookmarksByVault![vaultId] = bookmarks.flatMap((p) => (p !== oldPath ? [p] : newPath ? [newPath] : []));
    }
    if (preferences.lastOpenedNoteByVault[vaultId] === oldPath) {
      if (newPath) preferences.lastOpenedNoteByVault[vaultId] = newPath;
      else delete preferences.lastOpenedNoteByVault[vaultId];
    }
    // 文件操作已经完成；偏好写入失败不应让它看起来失败。
    await this.store.saveState(state).catch(() => {});
  }

  async refreshIndex(vaultId: string, signal?: AbortSignal): Promise<{ revision: number; noteCount: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.reconcileFromDisk(signal);
    return { revision: idx.revision, noteCount: idx.getStatus().noteCount };
  }

  async readNote(vaultId: string, relPath: string, signal?: AbortSignal): Promise<{ note: NoteDocument; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = await idx.vaultFs.canonicalExistingRelPath(relPath);
    await idx.ensureTree(signal);
    const read = await idx.vaultFs.readNote(cleanRel, signal);
    const meta = idx.getMetaForFreshRead(cleanRel, read.content);
    const state = this.store.getState();
    if (state.preferences.lastOpenedNoteByVault[vaultId] !== cleanRel) {
      state.preferences.lastOpenedNoteByVault[vaultId] = cleanRel;
      await this.store.saveState(state).catch(() => {});
    }

    return {
      revision: idx.revision,
      note: {
        vaultId,
        path: cleanRel,
        title: meta?.title ?? path.posix.basename(cleanRel, '.md'),
        content: read.content,
        version: read.version,
        sizeBytes: read.sizeBytes,
        tags: meta?.tags ?? [],
        headings: meta?.headings ?? [],
        links: meta?.links ?? [],
        readOnly: false,
        frontmatterWarning: meta?.frontmatterWarning,
      },
    };
  }

  async createNote(
    vaultId: string,
    relPath: string,
    content = '',
  ): Promise<{ path: string; version: string; revision: number; meta?: ReturnType<typeof metaSummaryOf> }> {
    const idx = this.getVaultIndex(vaultId);
    let cleanRel = validateVaultRelativePath(relPath);
    if (!cleanRel.toLowerCase().endsWith('.md')) cleanRel = `${cleanRel}.md`;

    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const created = await idx.vaultFs.createNote(cleanRel, content);
      const sig = await idx.vaultFs.statFileSig(cleanRel);
      const overrides = new Map<string, { content: string; sig?: FileSig }>([[cleanRel, { content, ...(sig ? { sig } : {}) }]]);
      const res = await idx.applyLocalPaths({ upsertPaths: [cleanRel], contentOverrides: overrides });
      const meta = metaSummaryOf(res.meta);
      return { path: cleanRel, version: created.version, revision: res.revision, ...(meta ? { meta } : {}) };
    });
  }

  async saveNote(
    vaultId: string,
    relPath: string,
    content: string,
    expectedVersion: string,
  ): Promise<{ path: string; version: string; revision: number; meta?: ReturnType<typeof metaSummaryOf> }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);

    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const canonicalRel = await idx.vaultFs.canonicalExistingRelPath(cleanRel, { forWrite: true });
      const saved = await idx.vaultFs.replaceNoteIfVersion(canonicalRel, content, expectedVersion);
      const sig = await idx.vaultFs.statFileSig(canonicalRel);
      const overrides = new Map<string, { content: string; sig?: FileSig }>([[canonicalRel, { content, ...(sig ? { sig } : {}) }]]);
      const res = await idx.applyLocalPaths({ upsertPaths: [canonicalRel], contentOverrides: overrides });
      const meta = metaSummaryOf(res.meta);
      return { path: canonicalRel, version: saved.version, revision: res.revision, ...(meta ? { meta } : {}) };
    });
  }

  async renameOrMoveNote(
    vaultId: string,
    oldRelPath: string,
    newRelPath: string,
    updateLinks = true,
  ): Promise<{ result: RenameResult; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanOld = validateVaultRelativePath(oldRelPath);
    let cleanNew = validateVaultRelativePath(newRelPath);
    if (!cleanNew.toLowerCase().endsWith('.md')) cleanNew = `${cleanNew}.md`;

    return this.enqueueWrite(`${vaultId}:${cleanOld}`, async () => {
      const diskOld = await idx.vaultFs.canonicalExistingRelPath(cleanOld, { forWrite: true });
      await idx.ensureMetadata();
      await idx.ensureTree();

      // 只对候选引用方做磁盘签名差异检查，不重扫全库。
      const candidates = [...new Set([...idx.getCandidateSourcePaths(diskOld), diskOld])];
      const stalePaths: string[] = [];
      await mapWithConcurrency(candidates, 32, async (p) => {
        const sig = await idx.vaultFs.statFileSig(p);
        if (!sig || !sameFileSig(sig, idx.getFileSig(p))) stalePaths.push(p);
      });
      if (stalePaths.length > 0) {
        await idx.applyLocalPaths({ upsertPaths: stalePaths });
      }

      const { editsByFile, skippedAmbiguous } = updateLinks
        ? idx.planRenameEdits(diskOld, cleanNew)
        : { editsByFile: new Map<string, { newContent: string; kind: 'wikilink' | 'markdown' | 'both'; editCount: number }>(), skippedAmbiguous: 0 };
      const ownEdit = editsByFile.get(diskOld);
      editsByFile.delete(diskOld);

      const expectedVersions = new Map<string, string>();
      await mapWithConcurrency([...editsByFile.keys()], 16, async (sourcePath) => {
        try {
          const read = await idx.vaultFs.readNote(sourcePath);
          expectedVersions.set(sourcePath, read.version);
        } catch {}
      });

      await idx.vaultFs.movePath(diskOld, cleanNew);

      const updatedFiles: string[] = [];
      const pendingFiles: Array<{ path: string; reason: string }> = [];
      for (const [sourcePath, edit] of editsByFile.entries()) {
        const expected = expectedVersions.get(sourcePath);
        if (!expected) {
          pendingFiles.push({ path: sourcePath, reason: 'Could not read baseline version before rename' });
          continue;
        }
        try {
          await idx.vaultFs.replaceNoteIfVersion(sourcePath, edit.newContent, expected);
          updatedFiles.push(sourcePath);
        } catch (err) {
          pendingFiles.push({
            path: sourcePath,
            reason: err instanceof Error ? err.message : 'Failed to update link',
          });
        }
      }

      let movedFinalContent: string | undefined;
      if (updateLinks) {
        try {
          const moved = await idx.vaultFs.readNote(cleanNew);
          const content = rewriteOwnRelativeLinks(ownEdit?.newContent ?? moved.content, diskOld, cleanNew);
          movedFinalContent = content;
          if (content !== moved.content) {
            await idx.vaultFs.replaceNoteIfVersion(cleanNew, content, moved.version);
            updatedFiles.push(cleanNew);
          }
        } catch (err) {
          pendingFiles.push({ path: cleanNew, reason: err instanceof Error ? err.message : 'Failed to update link' });
        }
      }

      await this.repointNote(vaultId, diskOld, cleanNew);
      if (diskOld !== cleanOld) await this.repointNote(vaultId, cleanOld, null);

      const overrides = new Map<string, { content: string }>();
      for (const [sourcePath, edit] of editsByFile) {
        if (updatedFiles.includes(sourcePath)) overrides.set(sourcePath, { content: edit.newContent });
      }
      if (movedFinalContent !== undefined) overrides.set(cleanNew, { content: movedFinalContent });

      const applied = await idx.applyLocalPaths({
        upsertPaths: [cleanNew, ...updatedFiles.filter((p) => p !== cleanNew)],
        deletePaths: [...new Set([diskOld, cleanOld])],
        contentOverrides: overrides,
      });

      return {
        revision: applied.revision,
        result: {
          oldPath: cleanOld,
          newPath: cleanNew,
          updatedFiles,
          pendingFiles,
          skippedAmbiguous,
        },
      };
    });
  }

  async deleteNote(vaultId: string, relPath: string): Promise<{ manifest: TrashManifest; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const canonicalRel = await idx.vaultFs.canonicalExistingRelPath(cleanRel, { forWrite: true });
      const manifest = await idx.vaultFs.moveToTrash(canonicalRel);
      await this.repointNote(vaultId, canonicalRel, null);
      if (canonicalRel !== cleanRel) await this.repointNote(vaultId, cleanRel, null);
      let revision = idx.revision;
      if (canonicalRel.toLowerCase().endsWith('.md')) {
        revision = (await idx.applyLocalPaths({ deletePaths: [...new Set([canonicalRel, cleanRel])] })).revision;
      } else {
        await idx.reconcileFromDisk();
        revision = idx.revision;
      }
      return { manifest, revision };
    });
  }

  async listTrash(vaultId: string): Promise<{ items: TrashManifest[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const items = await idx.vaultFs.listTrash();
    return { items, revision: idx.revision };
  }

  async restoreTrash(vaultId: string, trashId: string, targetPath?: string): Promise<{ restoredPath: string; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const res = await idx.vaultFs.restoreFromTrash(trashId, targetPath);
    if (res.restoredPath.toLowerCase().endsWith('.md')) {
      await idx.applyLocalPaths({ upsertPaths: [res.restoredPath] });
    } else {
      await idx.reconcileFromDisk();
    }
    return { restoredPath: res.restoredPath, revision: idx.revision };
  }

  async search(vaultId: string, query: string, tags?: string[], limit = 30, signal?: AbortSignal): Promise<{ hits: SearchHit[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    if (query.trim()) await idx.ensureSearch(signal);
    else await idx.ensureMetadata(signal);
    return { hits: idx.searchFullText(query, tags, limit), revision: idx.revision };
  }

  async quickOpen(vaultId: string, query: string, limit = 20, signal?: AbortSignal, forCompletion = false): Promise<{ hits: Array<SearchHit & { insertText?: string }>; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { hits: idx.quickOpen(query, limit, forCompletion), revision: idx.revision };
  }

  async backlinks(vaultId: string, relPath: string, signal?: AbortSignal): Promise<{ items: BacklinkItem[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureMetadata(signal);
    return { items: idx.getBacklinks(cleanRel), revision: idx.revision };
  }

  async overview(vaultId: string, signal?: AbortSignal): Promise<{ overview: VaultOverview; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { overview: idx.getOverview(), revision: idx.revision };
  }

  async indexStatus(vaultId: string) {
    const idx = this.getVaultIndex(vaultId);
    idx.startPipeline();
    return idx.getStatus();
  }

  async statNote(vaultId: string, relPath: string, signal?: AbortSignal): Promise<{ path: string; version: string; sizeBytes: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = await idx.vaultFs.canonicalExistingRelPath(relPath);
    const read = await idx.vaultFs.readNote(cleanRel, signal);
    return { path: cleanRel, version: read.version, sizeBytes: read.sizeBytes };
  }

  async listTags(vaultId: string, signal?: AbortSignal): Promise<{ tags: ReturnType<VaultIndex['getTagTree']>; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    return { tags: idx.getTagTree(), revision: idx.revision };
  }

  async localGraph(vaultId: string, relPath: string, depth = 1, signal?: AbortSignal) {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureMetadata(signal);
    return idx.getLocalGraph(cleanRel, depth);
  }

  async resolveLinkTargets(vaultId: string, targets: string[], signal?: AbortSignal) {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    const unique = [...new Set(targets.filter((t): t is string => typeof t === 'string' && t.trim().length > 0))].slice(0, 200);
    return idx.resolveTargets(unique);
  }

  async graphLayout(vaultId: string, force = false, signal?: AbortSignal): Promise<GraphLayoutData> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureMetadata(signal);
    const graph = idx.getGraph();
    const vaultRoot = await idx.vaultFs.getCanonicalRoot();
    const res = await this.layoutManager.getLayout({
      graph,
      vaultRoot,
      force,
      ...(signal ? { signal } : {}),
      timeoutMs: this.config.graphPrelayoutTimeoutMs,
    });
    return {
      layoutKey: res.layoutKey,
      state: res.state,
      positions: res.positions as Record<string, [number, number]>,
      graphRevision: idx.revision,
    };
  }

  async readAsset(vaultId: string, relPath: string): Promise<{ base64: string; mimeType: string; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const { bytes, mimeType } = await idx.vaultFs.readAssetBytes(relPath);
    return {
      base64: Buffer.from(bytes).toString('base64'),
      mimeType,
      revision: idx.revision,
    };
  }
}
