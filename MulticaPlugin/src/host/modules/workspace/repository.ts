import type { DatabaseSync } from 'node:sqlite';
import type { Workspace } from '../../../shared/contracts/index.ts';

export interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  issue_prefix: string;
  created_at: string;
  updated_at: string;
}

export function mapWorkspace(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    issuePrefix: row.issue_prefix,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WorkspaceRepository {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(): Workspace[] {
    const rows = this.db.prepare('SELECT * FROM workspaces ORDER BY created_at ASC, id ASC').all() as unknown as WorkspaceRow[];
    return rows.map(mapWorkspace);
  }

  get(id: string): Workspace | null {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE id=?').get(id) as unknown as WorkspaceRow | undefined;
    return row ? mapWorkspace(row) : null;
  }

  bySlug(slug: string): Workspace | null {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE slug=?').get(slug) as unknown as WorkspaceRow | undefined;
    return row ? mapWorkspace(row) : null;
  }

  currentId(clientId = 'default'): string | null {
    const row = this.db.prepare(`SELECT value_json FROM ui_preferences WHERE workspace_id=? AND client_id=? AND key='current_workspace'`).get(
      this.list()[0]?.id ?? '', clientId,
    ) as { value_json: string } | undefined;
    if (!row) return null;
    const id = JSON.parse(row.value_json) as string;
    return this.get(id)?.id ?? null;
  }
}
