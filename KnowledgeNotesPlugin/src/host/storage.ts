import type { UserPreferences, VaultRecord } from '../shared/contracts.ts';
import { KbError } from './errors.ts';

export const STORAGE_SCHEMA_VERSION = 1;
export const STORAGE_DOMAIN_NAME = 'dsh-knowledge-notes-plugin';

export interface PersistedState {
  schemaVersion: number;
  vaults: VaultRecord[];
  preferences: UserPreferences;
}

export interface StorageDomainHandle {
  get?(key: string): Promise<unknown> | unknown;
  set?(key: string, value: unknown): Promise<void> | void;
  close?(): Promise<void> | void;
}

export interface StorageDomainService {
  open?(name: string, options?: { version?: number }): Promise<StorageDomainHandle> | StorageDomainHandle;
}

function defaultState(): PersistedState {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    vaults: [],
    preferences: {
      activeVaultId: null,
      lastOpenedNoteByVault: {},
      previewMode: 'split',
    },
  };
}

function validateState(raw: unknown): PersistedState {
  if (!raw || typeof raw !== 'object') return defaultState();
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== STORAGE_SCHEMA_VERSION) {
    throw new KbError('STORAGE_UNAVAILABLE', `Unsupported storage schema version: ${String(obj.schemaVersion)}`);
  }
  const vaults: VaultRecord[] = Array.isArray(obj.vaults)
    ? obj.vaults.filter((v): v is VaultRecord =>
        Boolean(v && typeof v === 'object' && typeof (v as VaultRecord).id === 'string' && typeof (v as VaultRecord).rootPath === 'string'))
    : [];
  const rawPrefs = (obj.preferences && typeof obj.preferences === 'object') ? (obj.preferences as Record<string, unknown>) : {};
  const previewMode = rawPrefs.previewMode === 'edit' || rawPrefs.previewMode === 'preview' ? rawPrefs.previewMode : 'split';
  const lastOpened: Record<string, string> = {};
  if (rawPrefs.lastOpenedNoteByVault && typeof rawPrefs.lastOpenedNoteByVault === 'object') {
    for (const [k, v] of Object.entries(rawPrefs.lastOpenedNoteByVault as Record<string, unknown>)) {
      if (typeof v === 'string') lastOpened[k] = v;
    }
  }
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    vaults,
    preferences: {
      activeVaultId: typeof rawPrefs.activeVaultId === 'string' ? rawPrefs.activeVaultId : null,
      lastOpenedNoteByVault: lastOpened,
      previewMode,
    },
  };
}

export class VaultStore {
  private handle: StorageDomainHandle | null = null;
  private state: PersistedState = defaultState();
  private closed = false;
  private available = true;
  private unavailableReason: string | null = null;
  private readonly service?: StorageDomainService;
  private readonly memoryFallback: boolean;
  private initialized = false;

  constructor(options: { service?: StorageDomainService; memoryFallback?: boolean } = {}) {
    this.service = options.service;
    this.memoryFallback = options.memoryFallback ?? true;
  }

  async open(): Promise<void> {
    if (this.closed) {
      throw new KbError('STORAGE_UNAVAILABLE', 'Storage domain is closed');
    }
    if (this.initialized) return;
    if (this.service && typeof this.service.open === 'function') {
      try {
        this.handle = await this.service.open(STORAGE_DOMAIN_NAME, { version: STORAGE_SCHEMA_VERSION });
        const raw = this.handle?.get ? await this.handle.get('state') : undefined;
        this.state = validateState(raw);
        this.available = true;
        this.unavailableReason = null;
      } catch (cause) {
        this.available = false;
        this.unavailableReason = cause instanceof Error ? cause.message : String(cause);
        throw new KbError('STORAGE_UNAVAILABLE', `Failed to open storage domain: ${this.unavailableReason}`);
      }
    } else if (!this.memoryFallback) {
      this.available = false;
      this.unavailableReason = 'DSH storageDomain service is unavailable';
      throw new KbError('STORAGE_UNAVAILABLE', this.unavailableReason);
    }
    this.initialized = true;
  }

  private assertOpen(): void {
    if (this.closed || !this.available) {
      throw new KbError('STORAGE_UNAVAILABLE', this.unavailableReason ?? 'Storage domain is unavailable or closed');
    }
  }

  getState(): PersistedState {
    this.assertOpen();
    return structuredClone(this.state);
  }

  async saveState(next: PersistedState): Promise<void> {
    this.assertOpen();
    const validated = validateState(next);
    if (this.handle && typeof this.handle.set === 'function') {
      try {
        await this.handle.set('state', validated);
      } catch (cause) {
        throw new KbError('STORAGE_UNAVAILABLE', cause instanceof Error ? cause.message : 'Failed to write storage domain');
      }
    }
    this.state = validated;
  }

  async close(): Promise<void> {
    this.closed = true;
    const h = this.handle;
    this.handle = null;
    if (h && typeof h.close === 'function') {
      await h.close();
    }
  }
}
