import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import type { ProviderId } from '../../../shared/runtime-protocol/index.ts';
import { filterClaudeArgs } from '../../agent/providers/claude-protocol.ts';
import { filterCodexArgs } from '../../agent/providers/codex.ts';
import { filterAntigravityArgs } from '../../agent/providers/antigravity.ts';
import { filterProviderArgs } from '../../agent/providers/models.ts';
import type { ModelDescriptor } from '../../../shared/runtime-protocol/index.ts';
import { HostDatabase, withIdempotency } from '../../db/transaction.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { DomainError } from '../issue/rules.ts';
import type { SecretStore } from '../../secrets.ts';

export type AgentWorkdirMode = 'auto' | 'worktree' | 'in_place';
const workdirModeSchema = z.enum(['auto', 'worktree', 'in_place']);

/** `workdir_mode` cannot hold `auto` (CHECK constraint), so `auto` is a flag over a `worktree` placeholder. */
function workdirColumns(mode: AgentWorkdirMode): [string, number] {
  return mode === 'auto' ? ['worktree', 1] : [mode, 0];
}

export const agentInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(4096).nullable().optional(),
  instructions: z.string().max(65536).default(''),
  runtimeId: z.string().uuid().nullable().optional(),
  model: z.string().max(512).nullable().optional(),
  reasoningEffort: z.string().trim().max(128).nullable().optional(),
  customArgs: z.array(z.string().max(4096)).max(64).default([]),
  maxConcurrentTasks: z.number().int().min(1).max(32).default(2),
  workdirMode: workdirModeSchema.default('auto'),
  workdirPath: z.string().max(4096).nullable().optional(),
  permissionMode: z.enum(['default', 'isolated-autonomous']).default('default'),
}).strict();

export const agentUpdateSchema = z.object({
  ...agentInputSchema.shape,
  instructions: z.string().max(65536),
  customArgs: z.array(z.string().max(4096)).max(64),
  maxConcurrentTasks: z.number().int().min(1).max(32),
  workdirMode: workdirModeSchema,
  permissionMode: z.enum(['default', 'isolated-autonomous']),
}).partial().strict();

export type AgentInput = z.infer<typeof agentInputSchema>;

export interface AgentView {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  instructions: string;
  runtimeId: string | null;
  model: string | null;
  reasoningEffort?: string | null;
  customArgs: string[];
  maxConcurrentTasks: number;
  workdirMode: AgentWorkdirMode;
  workdirPath: string | null;
  permissionMode: 'default' | 'isolated-autonomous';
  archivedAt: string | null;
  runtimeStatus: 'online' | 'offline' | 'unavailable' | null;
  workload: 'idle' | 'queued' | 'working';
  queuedRuns: number;
  activeRuns: number;
  environment: { configured: boolean; keys: string[]; persistent: boolean };
}

interface AgentServiceOptions {
  secrets: SecretStore;
  defaultConcurrency?: number;
  cancelRuns?: (workspaceId: string, agentId: string) => Promise<number>;
}

export class AgentService {
  private readonly host: HostDatabase;
  private readonly options: AgentServiceOptions;

  constructor(host: HostDatabase, options: AgentServiceOptions) {
    this.host = host;
    this.options = options;
  }

  private runtime(workspaceId: string, runtimeId: string | null | undefined) {
    if (!runtimeId) return null;
    const row = this.host.db.prepare('SELECT id,provider,status,capabilities_json FROM runtimes WHERE id=? AND workspace_id=?')
      .get(runtimeId, workspaceId) as { id: string; provider: ProviderId; status: string; capabilities_json: string } | undefined;
    if (!row) throw new DomainError('runtime_not_found', 'Runtime not found in this workspace');
    return row;
  }

  private normalized(input: Partial<AgentInput>, current?: AgentView, workspaceId = current?.workspaceId ?? '') {
    const runtimeId = input.runtimeId !== undefined ? input.runtimeId : current?.runtimeId ?? null;
    const runtimeChanged = Boolean(current && current.runtimeId !== runtimeId);
    const runtime = this.runtime(workspaceId, runtimeId);
    let model = input.model !== undefined ? input.model : current?.model ?? null;
    if (runtimeChanged && input.model === undefined) model = null;
    model = model?.trim() || null;
    if ((model || input.reasoningEffort) && !runtime) throw new DomainError('runtime_required', 'Select a Runtime before choosing a model');
    let catalogItems: ModelDescriptor[] = [];
    if (runtime) {
      const stored = JSON.parse(runtime.capabilities_json) as { models?: unknown; modelCatalogState?: { items?: ModelDescriptor[] } };
      if (Array.isArray(stored.modelCatalogState?.items)) catalogItems = stored.modelCatalogState.items;
      else if (Array.isArray(stored.models)) catalogItems = stored.models.filter((item): item is string => typeof item === 'string').map((id) => ({ id, label: id, isDefault: false, efforts: [] }));
    }
    if (model && catalogItems.length > 0 && !catalogItems.some((item) => item.id === model)) {
      throw new DomainError('model_unavailable', `Model ${model} is not in the detected Runtime catalog`);
    }
    let reasoningEffort = input.reasoningEffort !== undefined ? input.reasoningEffort : current?.reasoningEffort ?? null;
    if ((runtimeChanged || input.model !== undefined) && input.reasoningEffort === undefined) reasoningEffort = null;
    if (!model || !reasoningEffort) reasoningEffort = null;
    if (reasoningEffort && model) {
      const descriptor = catalogItems.find((item) => item.id === model);
      if (descriptor && !descriptor.efforts.some((effort) => effort.id === reasoningEffort)) {
        throw new DomainError('reasoning_effort_unavailable', `Reasoning effort ${reasoningEffort} is not supported by model ${model}`);
      }
    }
    const workdirPath = input.workdirPath !== undefined ? input.workdirPath : current?.workdirPath ?? null;
    if (workdirPath && !path.isAbsolute(workdirPath)) throw new DomainError('invalid_workdir', 'Agent workdirPath must be absolute');
    return { runtimeId, runtime, model, reasoningEffort, workdirPath };
  }

  private filterArgs(provider: ProviderId | undefined, args: readonly string[]) {
    if (provider === 'claude') return filterClaudeArgs(args);
    if (provider === 'codex') return filterCodexArgs(args);
    if (provider === 'antigravity') return filterAntigravityArgs(args);
    if (provider === 'kimi' || provider === 'dsh') return filterProviderArgs(provider, args);
    return { args: [...args], blocked: [] };
  }

  private row(id: string) {
    return this.host.db.prepare('SELECT * FROM agents WHERE id=?').get(id) as Record<string, unknown> | undefined;
  }

  private async view(id: string): Promise<AgentView> {
    const row = this.row(id);
    if (!row) throw new DomainError('agent_not_found', 'Agent not found');
    const counts = this.host.db.prepare(`SELECT
      sum(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued,
      sum(CASE WHEN status IN ('dispatched','running') THEN 1 ELSE 0 END) AS active
      FROM runs WHERE workspace_id=? AND agent_id=?`).get(String(row.workspace_id), id) as { queued: number | null; active: number | null };
    const activeRuns = counts.active ?? 0;
    const queuedRuns = counts.queued ?? 0;
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      name: String(row.name),
      description: row.description === null ? null : String(row.description),
      instructions: String(row.instructions),
      runtimeId: row.runtime_id ? String(row.runtime_id) : null,
      model: row.model ? String(row.model) : null,
      reasoningEffort: row.reasoning_effort ? String(row.reasoning_effort) : null,
      customArgs: JSON.parse(String(row.custom_args_json)) as string[],
      maxConcurrentTasks: Number(row.max_concurrent_tasks),
      workdirMode: row.workdir_auto ? 'auto' : row.workdir_mode as 'worktree' | 'in_place',
      workdirPath: row.workdir_path ? String(row.workdir_path) : null,
      permissionMode: row.permission_mode as 'default' | 'isolated-autonomous',
      archivedAt: row.archived_at ? String(row.archived_at) : null,
      runtimeStatus: row.runtime_id
        ? (this.host.db.prepare('SELECT status FROM runtimes WHERE id=?').get(String(row.runtime_id)) as { status: AgentView['runtimeStatus'] } | undefined)?.status ?? 'unavailable'
        : null,
      workload: activeRuns > 0 ? 'working' : queuedRuns > 0 ? 'queued' : 'idle',
      queuedRuns,
      activeRuns,
      environment: await this.options.secrets.describeAgentEnv(id),
    };
  }

  async list(workspaceId: string, includeArchived = false): Promise<AgentView[]> {
    const rows = this.host.db.prepare(`SELECT id FROM agents WHERE workspace_id=? ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY name,id`)
      .all(workspaceId) as Array<{ id: string }>;
    return Promise.all(rows.map((row) => this.view(row.id)));
  }

  get(workspaceId: string, id: string): Promise<AgentView> {
    const row = this.row(id);
    if (!row || row.workspace_id !== workspaceId) throw new DomainError('agent_not_found', 'Agent not found');
    return this.view(id);
  }

  private ownerId(workspaceId: string): string {
    const owner = this.host.db.prepare(`SELECT id FROM members WHERE workspace_id=? AND role='owner'`).get(workspaceId) as { id: string } | undefined;
    if (!owner) throw new DomainError('member_not_found', 'Local owner not found');
    return owner.id;
  }

  async create(workspaceId: string, value: AgentInput & { requestId: string }) {
    const { requestId, ...valueWithoutRequestId } = value;
    const input = agentInputSchema.parse(valueWithoutRequestId);
    if (valueWithoutRequestId.maxConcurrentTasks === undefined) input.maxConcurrentTasks = this.options.defaultConcurrency ?? 2;
    const normalized = this.normalized(input, undefined, workspaceId);
    const filtered = this.filterArgs(normalized.runtime?.provider, input.customArgs);
    const now = new Date().toISOString();
    const result = await this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'agent.create' }, () => {
      const id = randomUUID();
      const duplicate = db.prepare('SELECT id FROM agents WHERE workspace_id=? AND lower(name)=lower(?) AND archived_at IS NULL').get(workspaceId, input.name);
      if (duplicate) throw new DomainError('agent_name_exists', 'An active Agent with this name already exists');
      db.prepare(`INSERT INTO agents (
        id,workspace_id,owner_member_id,name,description,instructions,runtime_id,model,reasoning_effort,custom_args_json,
        max_concurrent_tasks,workdir_mode,workdir_auto,workdir_path,permission_mode,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        id, workspaceId, this.ownerId(workspaceId),
        input.name, input.description ?? null, input.instructions, normalized.runtimeId, normalized.model, normalized.reasoningEffort, JSON.stringify(filtered.args),
        input.maxConcurrentTasks, ...workdirColumns(input.workdirMode), normalized.workdirPath, input.permissionMode, now, now,
      );
      appendOutbox(db, { workspaceId, type: 'agent.created', entityId: id, occurredAt: now, payload: { name: input.name, runtimeId: normalized.runtimeId, blockedArgs: filtered.blocked } });
      return { id };
    }));
    return { agent: await this.get(workspaceId, result.id), blockedArgs: filtered.blocked };
  }

  async update(workspaceId: string, id: string, value: Partial<AgentInput> & { requestId: string }) {
    const current = await this.get(workspaceId, id);
    if (current.archivedAt) throw new DomainError('agent_archived', 'Archived Agents cannot be edited');
    const { requestId, ...valueWithoutRequestId } = value;
    const input = agentUpdateSchema.parse(valueWithoutRequestId);
    const normalized = this.normalized(input, current);
    const customArgs = input.customArgs ?? current.customArgs;
    const filtered = this.filterArgs(normalized.runtime?.provider, customArgs);
    const name = input.name ?? current.name;
    await this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'agent.update' }, () => {
      const duplicate = db.prepare('SELECT id FROM agents WHERE workspace_id=? AND lower(name)=lower(?) AND archived_at IS NULL AND id<>?').get(workspaceId, name, id);
      if (duplicate) throw new DomainError('agent_name_exists', 'An active Agent with this name already exists');
      const now = new Date().toISOString();
      db.prepare(`UPDATE agents SET name=?,description=?,instructions=?,runtime_id=?,model=?,reasoning_effort=?,custom_args_json=?,max_concurrent_tasks=?,
        workdir_mode=?,workdir_auto=?,workdir_path=?,permission_mode=?,updated_at=? WHERE id=? AND workspace_id=? AND archived_at IS NULL`).run(
        name,
        input.description !== undefined ? input.description : current.description,
        input.instructions ?? current.instructions,
        normalized.runtimeId,
        normalized.model,
        normalized.reasoningEffort,
        JSON.stringify(filtered.args),
        input.maxConcurrentTasks ?? current.maxConcurrentTasks,
        ...workdirColumns(input.workdirMode ?? current.workdirMode),
        normalized.workdirPath,
        input.permissionMode ?? current.permissionMode,
        now, id, workspaceId,
      );
      appendOutbox(db, { workspaceId, type: 'agent.updated', entityId: id, occurredAt: now, payload: { runtimeId: normalized.runtimeId, model: normalized.model, blockedArgs: filtered.blocked } });
      return { id };
    }));
    return { agent: await this.get(workspaceId, id), blockedArgs: filtered.blocked };
  }

  async copy(workspaceId: string, id: string, name: string, requestId: string) {
    const source = await this.get(workspaceId, id);
    return this.create(workspaceId, {
      name,
      description: source.description,
      instructions: source.instructions,
      runtimeId: source.runtimeId,
      model: source.model,
      reasoningEffort: source.reasoningEffort ?? null,
      customArgs: source.customArgs,
      maxConcurrentTasks: source.maxConcurrentTasks,
      workdirMode: source.workdirMode,
      workdirPath: source.workdirPath,
      permissionMode: source.permissionMode,
      requestId,
    });
  }

  async setEnvironment(workspaceId: string, id: string, input: { values: Record<string, string>; persist: boolean; deleteKeys?: string[] }) {
    await this.get(workspaceId, id);
    const summary = await this.options.secrets.saveAgentEnv(id, input.values, { persist: input.persist, deleteKeys: input.deleteKeys });
    await this.host.write((db) => {
      const now = new Date().toISOString();
      db.prepare('UPDATE agents SET env_credential_key=?,updated_at=? WHERE id=? AND workspace_id=?')
        .run(summary.configured ? 'configured' : null, now, id, workspaceId);
      appendOutbox(db, { workspaceId, type: 'agent.environment', entityId: id, occurredAt: now, payload: { configured: summary.configured, persistent: summary.persistent, keys: summary.keys } });
    });
    return summary;
  }

  async archive(workspaceId: string, id: string) {
    const agent = await this.get(workspaceId, id);
    if (agent.archivedAt) return { agent, cancelledRuns: 0, unchanged: true };
    const active = this.host.db.prepare(`SELECT count(*) AS count FROM runs WHERE workspace_id=? AND agent_id=? AND status IN ('queued','dispatched','running')`)
      .get(workspaceId, id) as { count: number };
    if (active.count > 0 && !this.options.cancelRuns) throw new DomainError('run_cancellation_pending', 'Active Runs must stop before archiving');
    const cancelledRuns = await this.options.cancelRuns?.(workspaceId, id) ?? 0;
    await this.host.write((db) => {
      const now = new Date().toISOString();
      db.prepare('UPDATE agents SET archived_at=?,updated_at=? WHERE id=? AND workspace_id=? AND archived_at IS NULL').run(now, now, id, workspaceId);
      appendOutbox(db, { workspaceId, type: 'agent.archived', entityId: id, occurredAt: now, payload: { cancelledRuns } });
    });
    return { agent: await this.get(workspaceId, id), cancelledRuns, unchanged: false };
  }

  async restore(workspaceId: string, id: string) {
    const agent = await this.get(workspaceId, id);
    if (!agent.archivedAt) return { agent, unchanged: true };
    const duplicate = this.host.db.prepare('SELECT id FROM agents WHERE workspace_id=? AND lower(name)=lower(?) AND archived_at IS NULL AND id<>?')
      .get(workspaceId, agent.name, id);
    if (duplicate) throw new DomainError('agent_name_exists', 'An active Agent with this name already exists');
    const runtime = this.runtime(workspaceId, agent.runtimeId);
    if (agent.runtimeId && (!runtime || runtime.status !== 'online')) throw new DomainError('runtime_unavailable', 'Restore requires an online Runtime');
    await this.host.write((db) => {
      const now = new Date().toISOString();
      db.prepare('UPDATE agents SET archived_at=NULL,updated_at=? WHERE id=? AND workspace_id=? AND archived_at IS NOT NULL').run(now, id, workspaceId);
      appendOutbox(db, { workspaceId, type: 'agent.restored', entityId: id, occurredAt: now, payload: { name: agent.name, runtimeId: agent.runtimeId } });
    });
    return { agent: await this.get(workspaceId, id), unchanged: false };
  }
}
