import { accessSync, constants, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { modelDescriptorSchema, providerIdSchema, type ModelCatalogResult, type ModelCatalogStatus, type ModelDescriptor, type ProviderCapabilities, type ProviderId } from '../../../shared/runtime-protocol/index.ts';
import type { HostDatabase } from '../../db/transaction.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { runCommand } from '../command.ts';
import type { ProviderAdapter } from './types.ts';
import { discoverBuiltInModels } from './models.ts';
import { findDshExecutableOnDisk } from './dsh-profile.ts';

const DISABLED_CAPABILITIES: ProviderCapabilities = {
  structuredEvents: false,
  resume: false,
  steering: false,
  modelCatalog: false,
  interrupt: false,
};

export interface ProviderProbeResult {
  provider: ProviderId;
  status: 'online' | 'offline' | 'unavailable';
  executablePath: string | null;
  version: string | null;
  capabilities: ProviderCapabilities;
  models: string[];
  error: string | null;
  profileVerdict?: string;
}

interface RegistryOptions {
  providerPaths?: Partial<Record<ProviderId, string>>;
  enabledProviders?: ProviderId[];
  environment?: NodeJS.ProcessEnv;
  machineId?: string;
  machineName?: string;
  run?: typeof runCommand;
}

export class ProviderRegistry {
  private readonly adapters = new Map<ProviderId, ProviderAdapter>();
  private readonly options: RegistryOptions;
  readonly enabledProviders: ProviderId[];
  readonly machineId: string;
  readonly machineName: string;

  constructor(options: RegistryOptions = {}) {
    this.options = options;
    this.enabledProviders = options.enabledProviders ?? ['claude', 'codex', 'antigravity', 'kimi', 'dsh'];
    this.machineId = options.machineId ?? createHash('sha256').update(`${hostname()}|${process.platform}|${process.arch}`).digest('hex').slice(0, 32);
    this.machineName = options.machineName ?? 'Local';
  }

  register(adapter: ProviderAdapter): void { this.adapters.set(adapter.id, adapter); }
  adapter(provider: ProviderId): ProviderAdapter {
    const adapter = this.adapters.get(provider);
    if (!adapter) throw new Error(`No adapter registered for ${provider}`);
    return adapter;
  }
  tryAdapter(provider: ProviderId): ProviderAdapter | undefined { return this.adapters.get(provider); }
  baseEnvironment(): NodeJS.ProcessEnv | undefined { return this.options.environment; }

  executable(provider: ProviderId): string | null {
    const override = this.options.providerPaths?.[provider];
    if (override !== undefined) {
      if (!path.isAbsolute(override)) return null;
      return this.executableFile(override) ? realpathSync(override) : null;
    }
    const command = provider === 'antigravity' ? 'agy' : provider === 'dsh' ? 'dsh' : provider;
    const environment = this.options.environment ?? process.env;
    const extensions = process.platform === 'win32' ? (environment.PATHEXT ?? '.EXE;.CMD;.BAT').split(';').filter(Boolean) : [''];
    for (const directory of (environment.PATH ?? '').split(path.delimiter).filter(Boolean)) {
      for (const extension of extensions) {
        const candidate = path.join(directory, `${command}${extension}`);
        if (this.executableFile(candidate)) return realpathSync(candidate);
      }
    }
    if (provider === 'dsh') {
      const fallback = findDshExecutableOnDisk({ env: environment });
      if (fallback) return realpathSync(fallback);
    }
    return null;
  }

  private executableFile(candidate: string): boolean {
    try {
      if (!statSync(candidate).isFile()) return false;
      accessSync(candidate, process.platform === 'win32' ? constants.F_OK : constants.X_OK);
      return true;
    } catch { return false; }
  }

  async probe(provider: ProviderId): Promise<ProviderProbeResult> {
    const executablePath = this.executable(provider);
    if (!executablePath) return { provider, status: 'unavailable', executablePath: null, version: null, capabilities: DISABLED_CAPABILITIES, models: [], error: `${provider} CLI was not found` };
    try {
      const adapter = this.adapters.get(provider);
      if (adapter?.probe) {
        const details = await adapter.probe(executablePath, { baseEnv: this.options.environment });
        return { provider, ...details, executablePath, status: details.status ?? 'online', error: details.modelError ?? null };
      }
      if (provider === 'kimi' || provider === 'dsh') {
        return { provider, status: 'unavailable', executablePath, version: null, capabilities: DISABLED_CAPABILITIES, models: [], error: `${provider} adapter is not registered` };
      }
      const run = this.options.run ?? runCommand;
      const version = await run({ executable: executablePath, args: ['--version'], baseEnv: this.options.environment });
      if (version.code !== 0 || version.timedOut) throw new Error(version.stderr.trim() || `Version probe exited ${version.code ?? 'unknown'}`);
      const help = await run({ executable: executablePath, args: ['--help'], baseEnv: this.options.environment });
      if (help.code !== 0 || help.timedOut) throw new Error(help.stderr.trim() || `Help probe exited ${help.code ?? 'unknown'}`);
      const text = `${help.stdout}\n${help.stderr}`;
      const structuredEvents = provider === 'codex' ? text.includes('app-server') : text.includes('stream-json');
      const catalog = await discoverBuiltInModels(provider, executablePath, { run, baseEnv: this.options.environment });
      const models = catalog.items.map((item) => item.id);
      const capabilities: ProviderCapabilities = {
        structuredEvents,
        resume: provider === 'codex' ? structuredEvents : provider === 'claude' ? text.includes('--resume') : text.includes('--conversation'),
        steering: provider === 'antigravity' ? text.includes('--steer') : structuredEvents,
        modelCatalog: catalog.status === 'ready',
        interrupt: provider === 'antigravity' ? text.includes('--interrupt') : structuredEvents,
      };
      return { provider, status: 'online', executablePath, version: version.stdout.trim().split(/\r?\n/)[0] ?? 'unknown', capabilities, models, error: catalog.status === 'ready' ? null : catalog.error ?? null };
    } catch (cause) {
      return { provider, status: 'offline', executablePath, version: null, capabilities: DISABLED_CAPABILITIES, models: [], error: cause instanceof Error ? cause.message : String(cause) };
    }
  }
}

interface ModelCatalogState {
  items: ModelDescriptor[];
  status: ModelCatalogStatus;
  updatedAt: string | null;
  checkedAt: string | null;
  error: string | null;
}

function readCatalogState(raw: string): ModelCatalogState {
  const stored = JSON.parse(raw) as Record<string, unknown>;
  const state = stored.modelCatalogState as Partial<ModelCatalogState> | undefined;
  if (state && Array.isArray(state.items)) {
    const items = state.items.flatMap((value) => { const parsed = modelDescriptorSchema.safeParse(value); return parsed.success ? [parsed.data] : []; });
    return {
      items,
      status: state.status === 'ready' || state.status === 'empty' || state.status === 'error' || state.status === 'unavailable' ? state.status : 'unavailable',
      updatedAt: typeof state.updatedAt === 'string' ? state.updatedAt : null,
      checkedAt: typeof state.checkedAt === 'string' ? state.checkedAt : null,
      error: typeof state.error === 'string' ? state.error : null,
    };
  }
  const legacy = Array.isArray(stored.models) ? stored.models.filter((item): item is string => typeof item === 'string') : [];
  return {
    items: legacy.map((id) => ({ id, label: id, isDefault: false, efforts: [] })),
    status: 'unavailable',
    updatedAt: null,
    checkedAt: null,
    error: legacy.length ? null : (typeof stored.modelError === 'string' ? stored.modelError : null),
  };
}

export interface RuntimeView {
  id: string;
  workspaceId: string;
  machineId: string;
  machineName: string;
  provider: ProviderId;
  executablePath: string | null;
  cliVersion: string | null;
  status: 'online' | 'offline' | 'unavailable';
  capabilities: ProviderCapabilities;
  models: string[];
  modelError: string | null;
  modelCatalogItems?: ModelDescriptor[];
  modelCatalogStatus?: ModelCatalogStatus;
  modelCatalogUpdatedAt?: string | null;
  modelCatalogCheckedAt?: string | null;
  queuedRuns: number;
  activeRuns: number;
  workload: 'idle' | 'queued' | 'working';
}

export class RuntimeService {
  private readonly host: HostDatabase;
  private readonly registry: ProviderRegistry;
  private readonly defaultConcurrency: number;

  constructor(host: HostDatabase, registry: ProviderRegistry, options: { defaultConcurrency?: number } = {}) {
    this.host = host;
    this.registry = registry;
    this.defaultConcurrency = options.defaultConcurrency ?? 3;
  }

  list(workspaceId: string): RuntimeView[] {
    const rows = this.host.db.prepare('SELECT * FROM runtimes WHERE workspace_id=? ORDER BY provider,id').all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((row) => {
      const stored = JSON.parse(String(row.capabilities_json)) as ProviderCapabilities & { models?: string[]; modelError?: string };
      const catalog = readCatalogState(String(row.capabilities_json));
      const counts = this.host.db.prepare(`SELECT
        sum(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued,
        sum(CASE WHEN status IN ('dispatched','running') THEN 1 ELSE 0 END) AS active
        FROM runs WHERE workspace_id=? AND runtime_id=?`).get(workspaceId, String(row.id)) as { queued: number | null; active: number | null };
      const queuedRuns = counts.queued ?? 0;
      const activeRuns = counts.active ?? 0;
      return {
        id: String(row.id), workspaceId: String(row.workspace_id), machineId: String(row.machine_id), machineName: String(row.machine_name),
        provider: row.provider as ProviderId, executablePath: row.executable_path ? String(row.executable_path) : null, cliVersion: row.cli_version ? String(row.cli_version) : null,
        status: row.status as RuntimeView['status'],
        capabilities: { structuredEvents: stored.structuredEvents === true, resume: stored.resume === true, steering: stored.steering === true, modelCatalog: stored.modelCatalog === true, interrupt: stored.interrupt === true },
        models: Array.isArray(stored.models) ? stored.models.filter((item): item is string => typeof item === 'string') : [],
        modelError: typeof stored.modelError === 'string' ? stored.modelError : null,
        modelCatalogItems: catalog.items,
        modelCatalogStatus: catalog.status,
        modelCatalogUpdatedAt: catalog.updatedAt,
        modelCatalogCheckedAt: catalog.checkedAt,
        queuedRuns, activeRuns, workload: activeRuns > 0 ? 'working' : queuedRuns > 0 ? 'queued' : 'idle',
      };
    });
  }

  private async applyProbe(workspaceId: string, probe: ProviderProbeResult): Promise<void> {
    const now = new Date().toISOString();
    await this.host.write((db) => {
      const existing = db.prepare('SELECT id,capabilities_json FROM runtimes WHERE workspace_id=? AND machine_id=? AND provider=?')
        .get(workspaceId, this.registry.machineId, probe.provider) as { id: string; capabilities_json: string } | undefined;
      const previous = existing ? readCatalogState(existing.capabilities_json) : null;
      const items = probe.models.map((id) => ({ id, label: id, isDefault: false, efforts: [] }));
      const catalog: ModelCatalogState = {
        items: items.length ? items : previous?.items ?? [],
        status: items.length ? 'ready' : 'unavailable',
        updatedAt: items.length ? now : previous?.updatedAt ?? null,
        checkedAt: now,
        error: items.length ? null : probe.error,
      };
      const capabilities = JSON.stringify({ ...probe.capabilities, models: probe.models.length ? probe.models : previous?.items.map((item) => item.id) ?? [], modelError: probe.error, modelCatalogState: catalog });
      if (existing) db.prepare('UPDATE runtimes SET executable_path=?,cli_version=?,status=?,capabilities_json=?,last_seen_at=?,updated_at=? WHERE id=?')
        .run(probe.executablePath, probe.version, probe.status, capabilities, probe.status === 'online' ? now : null, now, existing.id);
      else db.prepare(`INSERT INTO runtimes (
        id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,max_concurrent_tasks,last_seen_at,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(crypto.randomUUID(), workspaceId, this.registry.machineId, this.registry.machineName, probe.provider, probe.executablePath, probe.version, probe.status, capabilities, this.defaultConcurrency, probe.status === 'online' ? now : null, now, now);
      const id = existing?.id ?? (db.prepare('SELECT id FROM runtimes WHERE workspace_id=? AND machine_id=? AND provider=?').get(workspaceId, this.registry.machineId, probe.provider) as { id: string } | undefined)?.id;
      if (id) appendOutbox(db, { workspaceId, type: 'runtime.updated', entityId: id, occurredAt: now, payload: { provider: probe.provider, status: probe.status, version: probe.version } });
    });
  }

  async scan(workspaceId: string): Promise<ProviderProbeResult[]> {
    const providers = this.registry.enabledProviders.map((provider) => providerIdSchema.parse(provider));
    return Promise.all(providers.map(async (provider) => {
      const probe = await this.registry.probe(provider);
      await this.applyProbe(workspaceId, probe);
      return probe;
    }));
  }

  async installProfile(workspaceId: string, runtimeId: string, input: { bundle?: string; confirm: boolean }): Promise<{ install: { attempted: boolean; installed: boolean; status: string; reason: string }; runtime: RuntimeView; probe: ProviderProbeResult }> {
    const row = this.host.db.prepare('SELECT id,provider,executable_path FROM runtimes WHERE id=? AND workspace_id=?').get(runtimeId, workspaceId) as { id: string; provider: ProviderId; executable_path: string | null } | undefined;
    if (!row) throw new Error('Runtime not found');
    if (row.provider !== 'dsh') throw new Error('Profile bundle installation is only available for DeepSeek runtimes');
    const adapter = this.registry.tryAdapter('dsh');
    if (!adapter || !('installProfile' in adapter) || typeof adapter.installProfile !== 'function') {
      throw new Error('DeepSeek adapter is not registered');
    }
    const executable = row.executable_path ?? this.registry.executable('dsh');
    if (!executable) throw new Error('dsh CLI was not found');
    const outcome = await adapter.installProfile({
      executablePath: executable,
      bundle: input.bundle,
      confirm: input.confirm === true,
      baseEnv: this.registry.baseEnvironment(),
    });
    const details = outcome.probe;
    const probe: ProviderProbeResult = {
      provider: 'dsh',
      ...details,
      executablePath: executable,
      status: details.status ?? 'online',
      error: details.modelError ?? null,
    };
    await this.applyProbe(workspaceId, probe);
    const runtime = this.list(workspaceId).find((entry) => entry.id === row.id)!;
    return { install: outcome.install, runtime, probe };
  }

  async models(workspaceId: string, runtimeId: string): Promise<RuntimeView> {
    const row = this.host.db.prepare('SELECT id,provider,executable_path FROM runtimes WHERE id=? AND workspace_id=?').get(runtimeId, workspaceId) as { id: string; provider: ProviderId; executable_path: string | null } | undefined;
    if (!row) throw new Error('Runtime not found');
    const adapter = this.registry.tryAdapter(row.provider);
    const controller = new AbortController();
    let result: ModelCatalogResult;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const work = async (): Promise<ModelCatalogResult> => {
        if (adapter?.models) return adapter.models({ executablePath: row.executable_path ?? undefined, baseEnv: this.registry.baseEnvironment(), signal: controller.signal });
        if (row.provider === 'claude' || row.provider === 'codex' || row.provider === 'antigravity') {
          const executable = row.executable_path ?? this.registry.executable(row.provider);
          if (!executable) return { status: 'unavailable', items: [], error: 'Runtime executable is not available' };
          return discoverBuiltInModels(row.provider, executable, { baseEnv: this.registry.baseEnvironment(), timeoutMs: 25000 });
        }
        return { status: 'unavailable', items: [], error: 'This runtime does not provide model discovery' };
      };
      result = await Promise.race([
        work(),
        new Promise<ModelCatalogResult>((resolve) => {
          timer = setTimeout(() => {
            controller.abort(new Error('Model discovery timed out'));
            resolve({ status: 'error', items: [], error: 'Model discovery timed out' });
          }, 25000);
          timer.unref?.();
        }),
      ]);
    } catch (cause) {
      result = { status: 'error', items: [], error: (cause instanceof Error ? cause.message : String(cause)).slice(0, 2000) };
    } finally {
      if (timer) clearTimeout(timer);
    }
    const now = new Date().toISOString();
    await this.host.write((db) => {
      const current = db.prepare('SELECT capabilities_json FROM runtimes WHERE id=? AND workspace_id=?').get(row.id, workspaceId) as { capabilities_json: string } | undefined;
      if (!current) throw new Error('Runtime not found');
      const stored = JSON.parse(current.capabilities_json) as Record<string, unknown>;
      const previous = readCatalogState(current.capabilities_json);
      const nextState: ModelCatalogState = result.status === 'ready' || result.status === 'empty'
        ? { items: result.items, status: result.status, updatedAt: now, checkedAt: now, error: result.error ?? null }
        : { ...previous, status: result.status, checkedAt: now, error: result.error ?? null };
      stored.models = result.status === 'ready' ? result.items.map((item) => item.id) : Array.isArray(stored.models) ? stored.models : [];
      stored.modelError = result.error ?? null;
      stored.modelCatalogState = nextState;
      db.prepare('UPDATE runtimes SET capabilities_json=?,updated_at=? WHERE id=? AND workspace_id=?').run(JSON.stringify(stored), now, row.id, workspaceId);
      appendOutbox(db, { workspaceId, type: 'runtime.updated', entityId: row.id, occurredAt: now, payload: { provider: row.provider, modelCatalogStatus: nextState.status } });
    });
    return this.list(workspaceId).find((runtime) => runtime.id === runtimeId)!;
  }
}
