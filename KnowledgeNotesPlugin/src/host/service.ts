import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type {
  BacklinkItem,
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
import { VaultIndex } from './foam-kernel.ts';
import { VaultStore } from './storage.ts';
import { VaultFs, type DshFsLike, validateVaultRelativePath } from './vault-fs.ts';

export interface DirectoryPickerLike {
  capability?(): { available?: boolean } | boolean;
  pickDirectory?(): Promise<string | null | undefined>;
}

export class KnowledgeService {
  readonly config: KnowledgeNotesConfig;
  private readonly store: VaultStore;
  private readonly dshFs?: DshFsLike;
  private readonly directoryPicker?: DirectoryPickerLike;
  private readonly indexes = new Map<string, VaultIndex>();
  private readonly writeQueues = new Map<string, Promise<unknown>>();

  constructor(options: {
    config: KnowledgeNotesConfig;
    store: VaultStore;
    dshFs?: DshFsLike;
    directoryPicker?: DirectoryPickerLike;
  }) {
    this.config = options.config;
    this.store = options.store;
    this.dshFs = options.dshFs;
    this.directoryPicker = options.directoryPicker;
  }

  async init(): Promise<void> {
    await this.store.open();
  }

  async dispose(): Promise<void> {
    for (const idx of this.indexes.values()) {
      idx.dispose();
    }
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
    const state = this.store.getState();
    const record = state.vaults.find((v) => v.id === vaultId);
    if (!record) {
      throw new KbError('VAULT_NOT_FOUND', `Vault not found: ${vaultId}`);
    }
    let idx = this.indexes.get(vaultId);
    if (!idx) {
      const vaultFs = new VaultFs({
        rootPath: record.rootPath,
        dshFs: this.dshFs,
        ignoreGlobs: this.config.ignoreGlobs,
        maxNoteBytes: this.config.maxNoteBytes,
      });
      idx = new VaultIndex(vaultId, vaultFs);
      this.indexes.set(vaultId, idx);
    }
    return idx;
  }

  async pickDirectory(): Promise<{ supported: boolean; path: string | null }> {
    if (!this.directoryPicker || typeof this.directoryPicker.pickDirectory !== 'function') {
      return { supported: false, path: null };
    }
    const picked = await this.directoryPicker.pickDirectory();
    return { supported: true, path: typeof picked === 'string' && picked.trim() ? picked.trim() : null };
  }

  async listVaults(): Promise<{ vaults: VaultStatus[]; preferences: UserPreferences }> {
    const state = this.store.getState();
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
    return { vaults, preferences: state.preferences };
  }

  async addVault(rootPath: string, name?: string): Promise<VaultStatus> {
    if (typeof rootPath !== 'string' || rootPath.trim().length === 0) {
      throw new KbError('INVALID_INPUT', 'Vault path is required');
    }
    const resolvedRoot = path.resolve(rootPath.trim());
    const tempFs = new VaultFs({
      rootPath: resolvedRoot,
      dshFs: this.dshFs,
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
    await this.store.saveState(state);
    return state.preferences;
  }

  async getTree(vaultId: string, signal?: AbortSignal): Promise<{ tree: TreeNode[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { tree: idx.getTree(), revision: idx.revision };
  }

  async refreshIndex(vaultId: string, signal?: AbortSignal): Promise<{ revision: number; noteCount: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.rebuild(signal);
    return { revision: idx.revision, noteCount: idx.getOverview().noteCount };
  }

  async readNote(vaultId: string, relPath: string, signal?: AbortSignal): Promise<{ note: NoteDocument; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureIndexed(signal);
    const read = await idx.vaultFs.readNote(cleanRel, signal);
    const meta = idx.getNoteMeta(cleanRel);
    const state = this.store.getState();
    state.preferences.lastOpenedNoteByVault[vaultId] = cleanRel;
    await this.store.saveState(state).catch(() => {});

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

  async createNote(vaultId: string, relPath: string, content = ''): Promise<{ path: string; version: string; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    let cleanRel = validateVaultRelativePath(relPath);
    if (!cleanRel.toLowerCase().endsWith('.md')) cleanRel = `${cleanRel}.md`;

    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const created = await idx.vaultFs.createNote(cleanRel, content);
      await idx.rebuild();
      return { path: cleanRel, version: created.version, revision: idx.revision };
    });
  }

  async saveNote(
    vaultId: string,
    relPath: string,
    content: string,
    expectedVersion: string,
  ): Promise<{ path: string; version: string; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);

    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const saved = await idx.vaultFs.replaceNoteIfVersion(cleanRel, content, expectedVersion);
      await idx.rebuild();
      return { path: cleanRel, version: saved.version, revision: idx.revision };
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

    await idx.ensureIndexed();
    const { editsByFile, skippedAmbiguous } = updateLinks
      ? idx.planRenameEdits(cleanOld, cleanNew)
      : { editsByFile: new Map(), skippedAmbiguous: 0 };

    // Capture expected versions for all files to update BEFORE moving
    const expectedVersions = new Map<string, string>();
    for (const sourcePath of editsByFile.keys()) {
      try {
        const read = await idx.vaultFs.readNote(sourcePath);
        expectedVersions.set(sourcePath, read.version);
      } catch {
        // Will be reported as pending if unreadable
      }
    }

    // 1. Move the note file itself
    await idx.vaultFs.movePath(cleanOld, cleanNew);

    // 2. Apply planned link edits one by one with CAS version guard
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

    await idx.rebuild();
    return {
      revision: idx.revision,
      result: {
        oldPath: cleanOld,
        newPath: cleanNew,
        updatedFiles,
        pendingFiles,
        skippedAmbiguous,
      },
    };
  }

  async deleteNote(vaultId: string, relPath: string): Promise<{ manifest: TrashManifest; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    return this.enqueueWrite(`${vaultId}:${cleanRel}`, async () => {
      const manifest = await idx.vaultFs.moveToTrash(cleanRel);
      await idx.rebuild();
      return { manifest, revision: idx.revision };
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
    await idx.rebuild();
    return { restoredPath: res.restoredPath, revision: idx.revision };
  }

  async search(vaultId: string, query: string, tags?: string[], limit = 30, signal?: AbortSignal): Promise<{ hits: SearchHit[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { hits: idx.searchFullText(query, tags, limit), revision: idx.revision };
  }

  async quickOpen(vaultId: string, query: string, limit = 20, signal?: AbortSignal): Promise<{ hits: SearchHit[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { hits: idx.quickOpen(query, limit), revision: idx.revision };
  }

  async backlinks(vaultId: string, relPath: string, signal?: AbortSignal): Promise<{ items: BacklinkItem[]; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    const cleanRel = validateVaultRelativePath(relPath);
    await idx.ensureIndexed(signal);
    return { items: idx.getBacklinks(cleanRel), revision: idx.revision };
  }

  async overview(vaultId: string, signal?: AbortSignal): Promise<{ overview: VaultOverview; revision: number }> {
    const idx = this.getVaultIndex(vaultId);
    await idx.ensureIndexed(signal);
    return { overview: idx.getOverview(), revision: idx.revision };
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
