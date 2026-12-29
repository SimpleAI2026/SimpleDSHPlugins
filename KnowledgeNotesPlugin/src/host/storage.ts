import { defineDomain, type Domain, type DomainFacility } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import type { UserPreferences, VaultRecord } from '../shared/contracts.ts';
import { KbError } from './errors.ts';

export const STORAGE_SCHEMA_VERSION = 1;
/** 宿主要求领域名匹配 ^[a-z][a-z0-9_]*$。 */
export const STORAGE_DOMAIN_NAME = 'knowledge_notes';

export interface PersistedState {
  schemaVersion: number;
  vaults: VaultRecord[];
  preferences: UserPreferences;
}

function defaultState(): PersistedState {
  return {
    schemaVersion: STORAGE_SCHEMA_VERSION,
    vaults: [],
    preferences: { activeVaultId: null, lastOpenedNoteByVault: {}, previewMode: 'split' },
  };
}

const stateSchema = z.object({
  schemaVersion: z.literal(STORAGE_SCHEMA_VERSION),
  vaults: z.array(z.object({ id: z.string(), name: z.string(), rootPath: z.string(), addedAt: z.string() })),
  preferences: z.object({
    activeVaultId: z.string().nullable(),
    lastOpenedNoteByVault: z.record(z.string(), z.string()),
    previewMode: z.enum(['split', 'edit', 'preview']),
    bookmarksByVault: z.record(z.string(), z.array(z.string())).optional(),
  }),
});

const domainSpec = defineDomain({
  name: STORAGE_DOMAIN_NAME,
  version: STORAGE_SCHEMA_VERSION,
  tables: {},
  global: { schema: stateSchema, initial: defaultState() },
});

export class VaultStore {
  private domain: Domain<typeof domainSpec> | null = null;
  private opening: Promise<void> | null = null;
  private state: PersistedState = defaultState();
  private closed = false;
  private readonly facility: DomainFacility;

  constructor(facility: DomainFacility) {
    this.facility = facility;
  }

  /** 打开一次并复用；失败后下一次调用会重试。 */
  open(): Promise<void> {
    if (this.closed) return Promise.reject(new KbError('STORAGE_UNAVAILABLE', 'Storage domain is closed'));
    this.opening ??= this.facility.open(domainSpec).then(
      (domain) => {
        this.domain = domain;
        this.state = structuredClone(domain.global.get());
      },
      (cause: unknown) => {
        this.opening = null;
        throw new KbError('STORAGE_UNAVAILABLE', `无法打开本地存储：${cause instanceof Error ? cause.message : String(cause)}`);
      },
    );
    return this.opening;
  }

  private requireDomain(): Domain<typeof domainSpec> {
    if (this.closed || !this.domain) {
      throw new KbError('STORAGE_UNAVAILABLE', 'Storage domain is unavailable or closed');
    }
    return this.domain;
  }

  getState(): PersistedState {
    this.requireDomain();
    return structuredClone(this.state);
  }

  peekState(): Readonly<PersistedState> {
    this.requireDomain();
    return this.state;
  }

  async saveState(next: PersistedState): Promise<void> {
    const domain = this.requireDomain();
    const value = structuredClone(next);
    // 先更新内存再落盘：紧随其后的读改写能看到本次修改。
    this.state = value;
    try {
      await domain.global.set(value);
    } catch (cause) {
      if (this.state === value) this.state = structuredClone(domain.global.get());
      throw new KbError('STORAGE_UNAVAILABLE', `写入本地存储失败：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.opening?.catch(() => {});
    const domain = this.domain;
    this.domain = null;
    await domain?.close();
  }
}
