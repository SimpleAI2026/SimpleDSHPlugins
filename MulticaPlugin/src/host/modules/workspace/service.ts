import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Workspace } from '../../../shared/contracts/index.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, withIdempotency, withTransaction } from '../../db/transaction.ts';
import { WorkspaceRepository } from './repository.ts';
import { DomainError } from '../issue/rules.ts';

export interface LocalMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: 'owner';
  name: string;
}

export function slugifyWorkspace(name: string): string {
  const slug = name.toLowerCase().normalize('NFKD').replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '');
  return slug || 'workspace';
}

const NOTIFICATION_DEFAULTS = [
  ['comments', 1], ['mentions', 1], ['assignments', 1], ['status_changes', 0], ['properties', 1], ['agent_failures', 1],
] as const;

function seedWorkspace(db: DatabaseSync, workspaceId: string, now: string): void {
  const memberId = randomUUID();
  db.prepare('INSERT INTO workspace_counters (workspace_id,next_issue_number) VALUES (?,1)').run(workspaceId);
  db.prepare(`INSERT INTO members (id,workspace_id,user_id,role,name,created_at)
    VALUES (?,?,?,?,?,?)`).run(memberId, workspaceId, 'local-owner', 'owner', 'Local User', now);
  const preferences = db.prepare(`INSERT INTO notification_preferences (workspace_id,member_id,kind,enabled)
    VALUES (?,?,?,?)`);
  for (const [kind, enabled] of NOTIFICATION_DEFAULTS) preferences.run(workspaceId, memberId, kind, enabled);
}

export class WorkspaceService {
  private readonly host: HostDatabase;
  private readonly defaultName: string;
  private readonly issuePrefix: string;

  constructor(host: HostDatabase, options: { defaultName: string; issuePrefix: string }) {
    this.host = host;
    this.defaultName = options.defaultName;
    this.issuePrefix = options.issuePrefix;
  }

  repository(): WorkspaceRepository {
    return new WorkspaceRepository(this.host.db);
  }

  initialize(): Workspace {
    const existing = this.repository().list();
    if (existing.length > 0) {
      const first = existing[0]!;
      if (this.defaultName !== 'default' || first.name !== 'Multica' || first.slug !== 'multica' || first.createdAt !== first.updatedAt) return first;
      return withTransaction(this.host.db, () => {
        const now = new Date().toISOString();
        this.host.db.prepare('UPDATE workspaces SET name=?, updated_at=? WHERE id=?').run('default', now, first.id);
        appendOutbox(this.host.db, { workspaceId: first.id, type: 'workspace.updated', entityId: first.id, occurredAt: now });
        return this.repository().get(first.id)!;
      });
    }
    return withTransaction(this.host.db, () => {
      const now = new Date().toISOString();
      const id = randomUUID();
      this.host.db.prepare(`INSERT INTO workspaces (id,name,slug,description,issue_prefix,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?)`).run(id, this.defaultName, 'multica', null, this.issuePrefix, now, now);
      seedWorkspace(this.host.db, id, now);
      appendOutbox(this.host.db, { workspaceId: id, type: 'workspace.created', entityId: id, occurredAt: now });
      return this.repository().get(id)!;
    });
  }

  list(clientId = 'default') {
    const repository = this.repository();
    const workspaces = repository.list();
    if (workspaces.length === 0) return { workspaces, currentWorkspaceId: null, member: null };
    const currentWorkspaceId = repository.currentId(clientId) ?? workspaces[0]!.id;
    return { workspaces, currentWorkspaceId, member: this.localMember(currentWorkspaceId) };
  }

  current(clientId = 'default'): Workspace {
    const listed = this.list(clientId);
    if (!listed.currentWorkspaceId) return this.initialize();
    return this.repository().get(listed.currentWorkspaceId) ?? this.initialize();
  }

  localMember(workspaceId: string): LocalMember | null {
    const row = this.host.db.prepare(`SELECT id,workspace_id,user_id,role,name FROM members WHERE workspace_id=? AND role='owner' ORDER BY created_at ASC LIMIT 1`).get(workspaceId) as {
      id: string;
      workspace_id: string;
      user_id: string;
      role: 'owner';
      name: string;
    } | undefined;
    return row ? { id: row.id, workspaceId: row.workspace_id, userId: row.user_id, role: row.role, name: row.name } : null;
  }

  async create(input: {
    name: string;
    slug?: string;
    description?: string | null;
    issuePrefix?: string;
    requestId: string;
    idempotencyWorkspaceId: string;
  }): Promise<Workspace> {
    const name = input.name.trim();
    if (!name) throw new Error('Workspace name is required');
    const issuePrefix = input.issuePrefix?.trim() || this.issuePrefix;
    if (!/^[A-Z][A-Z0-9]*$/.test(issuePrefix)) throw new Error('Issue prefix must contain uppercase letters or digits');
    return this.host.write((db) => withIdempotency(db, {
      workspaceId: input.idempotencyWorkspaceId,
      requestId: input.requestId,
      action: 'workspace.create',
    }, () => {
      const slug = slugifyWorkspace(input.slug?.trim() || name);
      if (this.repository().bySlug(slug)) throw new DomainError('workspace_slug_conflict', `Workspace slug already exists: ${slug}`, false, slug);
      const latest = this.repository().list().at(-1);
      const now = new Date(Math.max(Date.now(), latest ? Date.parse(latest.createdAt) + 1 : Date.now())).toISOString();
      const id = randomUUID();
      db.prepare(`INSERT INTO workspaces (id,name,slug,description,issue_prefix,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?)`).run(id, name, slug, input.description ?? null, issuePrefix, now, now);
      seedWorkspace(db, id, now);
      appendOutbox(db, { workspaceId: id, type: 'workspace.created', entityId: id, occurredAt: now });
      return this.repository().get(id)!;
    }));
  }

  async rename(workspaceId: string, name: string, requestId: string): Promise<Workspace> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Workspace name is required');
    return this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'workspace.rename' }, () => {
      const current = this.repository().get(workspaceId);
      if (!current) throw new Error('Workspace not found');
      const now = new Date().toISOString();
      db.prepare('UPDATE workspaces SET name=?, updated_at=? WHERE id=?').run(trimmed, now, workspaceId);
      appendOutbox(db, { workspaceId, type: 'workspace.updated', entityId: workspaceId, occurredAt: now });
      return this.repository().get(workspaceId)!;
    }));
  }

  async switch(workspaceId: string, clientId = 'default'): Promise<Workspace> {
    const workspace = this.repository().get(workspaceId);
    if (!workspace) throw new Error('Workspace not found');
    const storageWorkspaceId = this.repository().list()[0]!.id;
    await this.host.write((db) => {
      db.prepare(`INSERT INTO ui_preferences (workspace_id,client_id,key,value_json,updated_at) VALUES (?,?,'current_workspace',?,?)
        ON CONFLICT(workspace_id,client_id,key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at`)
        .run(storageWorkspaceId, clientId, JSON.stringify(workspaceId), new Date().toISOString());
    });
    return workspace;
  }
}
