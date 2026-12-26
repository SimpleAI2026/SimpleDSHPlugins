import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { idSchema } from '../../../shared/contracts/index.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, withIdempotency } from '../../db/transaction.ts';
import { DomainError } from '../issue/rules.ts';

export const squadInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  leaderAgentId: idSchema,
  memberIds: z.array(idSchema).min(1).max(64),
}).strict();

export const squadUpdateSchema = squadInputSchema.partial().strict();

export type SquadInput = z.infer<typeof squadInputSchema>;

export interface SquadMemberView {
  id: string;
  name: string;
  archivedAt: string | null;
  runtimeStatus: 'online' | 'offline' | 'unavailable' | null;
  leader: boolean;
}

export interface SquadView {
  id: string;
  workspaceId: string;
  name: string;
  leaderAgentId: string;
  memberIds: string[];
  members: SquadMemberView[];
  archivedAt: string | null;
  leaderAvailable: boolean;
  leaderUnavailableReason: 'agent_unavailable' | 'runtime_unavailable' | null;
}

export class SquadService {
  private readonly host: HostDatabase;

  constructor(host: HostDatabase) {
    this.host = host;
  }

  private row(id: string) {
    return this.host.db.prepare('SELECT * FROM squads WHERE id=?').get(id) as Record<string, unknown> | undefined;
  }

  private view(id: string): SquadView {
    const row = this.row(id);
    if (!row) throw new DomainError('squad_not_found', 'Squad not found');
    const members = this.host.db.prepare(`SELECT a.id,a.name,a.archived_at,r.status AS runtime_status
      FROM squad_members sm JOIN agents a ON a.id=sm.agent_id LEFT JOIN runtimes r ON r.id=a.runtime_id
      WHERE sm.squad_id=? ORDER BY a.name,a.id`).all(id) as Array<{ id: string; name: string; archived_at: string | null; runtime_status: SquadMemberView['runtimeStatus'] }>;
    const leader = members.find((member) => member.id === row.leader_agent_id);
    const leaderAvailable = !row.archived_at && leader?.archived_at === null && leader.runtime_status === 'online';
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      name: String(row.name),
      leaderAgentId: String(row.leader_agent_id),
      memberIds: members.map((member) => member.id),
      members: members.map((member) => ({
        id: member.id,
        name: member.name,
        archivedAt: member.archived_at,
        runtimeStatus: member.runtime_status,
        leader: member.id === row.leader_agent_id,
      })),
      archivedAt: row.archived_at ? String(row.archived_at) : null,
      leaderAvailable,
      leaderUnavailableReason: leader?.archived_at !== null || !leader ? 'agent_unavailable' : leader.runtime_status !== 'online' ? 'runtime_unavailable' : null,
    };
  }

  list(workspaceId: string, includeArchived = false): SquadView[] {
    const rows = this.host.db.prepare(`SELECT id FROM squads WHERE workspace_id=? ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY name,id`)
      .all(workspaceId) as Array<{ id: string }>;
    return rows.map((row) => this.view(row.id));
  }

  get(workspaceId: string, id: string): SquadView {
    const row = this.row(id);
    if (!row || row.workspace_id !== workspaceId) throw new DomainError('squad_not_found', 'Squad not found');
    return this.view(id);
  }

  private normalized(workspaceId: string, input: Pick<SquadInput, 'leaderAgentId' | 'memberIds'>) {
    const memberIds = [...new Set([input.leaderAgentId, ...input.memberIds])];
    const agents = this.host.db.prepare(`SELECT id FROM agents WHERE workspace_id=? AND archived_at IS NULL AND id IN (${memberIds.map(() => '?').join(',')})`)
      .all(workspaceId, ...memberIds) as Array<{ id: string }>;
    if (agents.length !== memberIds.length) throw new DomainError('squad_member_unavailable', 'Every Squad member and its leader must be an active Agent in this workspace');
    return { memberIds };
  }

  private ensureUniqueName(workspaceId: string, name: string, excludeId?: string) {
    const duplicate = this.host.db.prepare(`SELECT id FROM squads WHERE workspace_id=? AND lower(name)=lower(?) AND archived_at IS NULL ${excludeId ? 'AND id<>?' : ''}`)
      .get(...(excludeId ? [workspaceId, name, excludeId] : [workspaceId, name]));
    if (duplicate) throw new DomainError('squad_name_exists', 'An active Squad with this name already exists');
  }

  async create(workspaceId: string, value: SquadInput & { requestId: string }) {
    const { requestId, ...raw } = value;
    const input = squadInputSchema.parse(raw);
    const normalized = this.normalized(workspaceId, input);
    const result = await this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'squad.create' }, () => {
      this.ensureUniqueName(workspaceId, input.name);
      const id = randomUUID();
      const now = new Date().toISOString();
      db.prepare('INSERT INTO squads (id,workspace_id,name,leader_agent_id,created_at,updated_at) VALUES (?,?,?,?,?,?)')
        .run(id, workspaceId, input.name, input.leaderAgentId, now, now);
      const insert = db.prepare('INSERT INTO squad_members (squad_id,agent_id,created_at) VALUES (?,?,?)');
      for (const agentId of normalized.memberIds) insert.run(id, agentId, now);
      appendOutbox(db, { workspaceId, type: 'squad.created', entityId: id, occurredAt: now, payload: { name: input.name, leaderAgentId: input.leaderAgentId, memberIds: normalized.memberIds } });
      return { id };
    }));
    return this.get(workspaceId, result.id);
  }

  async update(workspaceId: string, id: string, value: Partial<SquadInput> & { requestId: string }) {
    const current = this.get(workspaceId, id);
    if (current.archivedAt) throw new DomainError('squad_archived', 'Archived Squads cannot be edited');
    const { requestId, ...raw } = value;
    const input = squadUpdateSchema.parse(raw);
    const name = input.name ?? current.name;
    const leaderAgentId = input.leaderAgentId ?? current.leaderAgentId;
    const memberIds = input.memberIds ?? current.memberIds;
    this.ensureUniqueName(workspaceId, name, id);
    const normalized = this.normalized(workspaceId, { leaderAgentId, memberIds });
    await this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'squad.update' }, () => {
      const now = new Date().toISOString();
      db.prepare('UPDATE squads SET name=?,leader_agent_id=?,updated_at=? WHERE id=? AND workspace_id=? AND archived_at IS NULL')
        .run(name, leaderAgentId, now, id, workspaceId);
      db.prepare('DELETE FROM squad_members WHERE squad_id=?').run(id);
      const insert = db.prepare('INSERT INTO squad_members (squad_id,agent_id,created_at) VALUES (?,?,?)');
      for (const agentId of normalized.memberIds) insert.run(id, agentId, now);
      appendOutbox(db, { workspaceId, type: 'squad.updated', entityId: id, occurredAt: now, payload: { name, leaderAgentId, memberIds: normalized.memberIds } });
      return { id };
    }));
    return this.get(workspaceId, id);
  }

  async archive(workspaceId: string, id: string) {
    const current = this.get(workspaceId, id);
    if (current.archivedAt) return { squad: current, unchanged: true };
    await this.host.write((db) => {
      const now = new Date().toISOString();
      db.prepare('UPDATE squads SET archived_at=?,updated_at=? WHERE id=? AND workspace_id=? AND archived_at IS NULL').run(now, now, id, workspaceId);
      appendOutbox(db, { workspaceId, type: 'squad.archived', entityId: id, occurredAt: now, payload: { name: current.name } });
    });
    return { squad: this.get(workspaceId, id), unchanged: false };
  }
}
