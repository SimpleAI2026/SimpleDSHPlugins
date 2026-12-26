import { randomUUID } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, withIdempotency } from '../../db/transaction.ts';
import { DomainError } from './rules.ts';

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  localRoot: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Label {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  createdAt: string;
}

export class CatalogService {
  private readonly host: HostDatabase;
  constructor(host: HostDatabase) {
    this.host = host;
  }

  private assertWorkspace(workspaceId: string): void {
    if (!this.host.db.prepare('SELECT id FROM workspaces WHERE id=?').get(workspaceId)) {
      throw new DomainError('workspace_not_found', 'Workspace not found');
    }
  }

  listProjects(workspaceId: string) {
    this.assertWorkspace(workspaceId);
    return this.host.db.prepare('SELECT id,workspace_id AS workspaceId,name,description,local_root AS localRoot,archived_at AS archivedAt,created_at AS createdAt,updated_at AS updatedAt FROM projects WHERE workspace_id=? ORDER BY name').all(workspaceId) as unknown as Project[];
  }

  async createProject(input: { workspaceId: string; name: string; description?: string | null; localRoot?: string; requestId: string }) {
    const name = input.name.trim();
    if (!name) throw new DomainError('invalid_project', 'Project name is required');
    this.assertWorkspace(input.workspaceId);
    let localRoot: string | null = null;
    if (input.localRoot?.trim()) {
      localRoot = path.resolve(input.localRoot.trim());
      if (!statSync(realpathSync(localRoot), { throwIfNoEntry: true }).isDirectory()) throw new DomainError('invalid_project_root', 'Project root must be a directory');
    }
    return this.host.write((db) => withIdempotency(db, { workspaceId: input.workspaceId, requestId: input.requestId, action: 'project.create' }, () => {
      const now = new Date().toISOString();
      const id = randomUUID();
      try {
        db.prepare('INSERT INTO projects (id,workspace_id,name,description,local_root,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
          .run(id, input.workspaceId, name, input.description ?? null, localRoot, now, now);
      } catch (cause) {
        if (String(cause).includes('UNIQUE')) throw new DomainError('project_exists', 'Project name already exists');
        throw cause;
      }
      appendOutbox(db, { workspaceId: input.workspaceId, type: 'project.created', entityId: id, occurredAt: now });
      return this.listProjects(input.workspaceId).find((project) => project.id === id)!;
    }));
  }

  listLabels(workspaceId: string) {
    this.assertWorkspace(workspaceId);
    return this.host.db.prepare('SELECT id,workspace_id AS workspaceId,name,color,created_at AS createdAt FROM labels WHERE workspace_id=? ORDER BY name').all(workspaceId) as unknown as Label[];
  }

  async createLabel(input: { workspaceId: string; name: string; color: string; requestId: string }) {
    const name = input.name.trim();
    if (!name || !/^#[0-9a-fA-F]{6}$/.test(input.color)) throw new DomainError('invalid_label', 'Label name and #RRGGBB color are required');
    this.assertWorkspace(input.workspaceId);
    return this.host.write((db) => withIdempotency(db, { workspaceId: input.workspaceId, requestId: input.requestId, action: 'label.create' }, () => {
      const id = randomUUID();
      const now = new Date().toISOString();
      try {
        db.prepare('INSERT INTO labels (id,workspace_id,name,color,created_at) VALUES (?,?,?,?,?)').run(id, input.workspaceId, name, input.color, now);
      } catch (cause) {
        if (String(cause).includes('UNIQUE')) throw new DomainError('label_exists', 'Label name already exists');
        throw cause;
      }
      appendOutbox(db, { workspaceId: input.workspaceId, type: 'label.created', entityId: id, occurredAt: now });
      return this.listLabels(input.workspaceId).find((label) => label.id === id)!;
    }));
  }
}
