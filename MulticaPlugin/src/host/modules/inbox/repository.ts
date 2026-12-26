import type { DatabaseSync } from 'node:sqlite';

export interface InboxListFilter {
  view: 'inbox' | 'snoozed' | 'archived';
  types?: string[];
  actorId?: string;
  since?: string;
  status?: string;
  priority?: string;
  limit: number;
  cursor: number;
}

export interface InboxItemView {
  id: string;
  issueId: string | null;
  identifier: string | null;
  title: string;
  body: string | null;
  details: Record<string, unknown>;
  type: string;
  severity: string;
  actorType: string | null;
  actorId: string | null;
  read: boolean;
  archived: boolean;
  issueStatus: string | null;
  issuePriority: string | null;
  commentId: string | null;
  createdAt: string;
  updateCount: number;
  unreadCount: number;
  snoozedUntil: string | null;
  updates: number;
}

interface InboxRow {
  id: string;
  issue_id: string | null;
  issue_identifier: string | null;
  title: string;
  body: string | null;
  details_json: string;
  type: string;
  severity: string;
  actor_type: string | null;
  actor_id: string | null;
  read: number;
  archived: number;
  issue_status: string | null;
  issue_priority: string | null;
  comment_id: string | null;
  created_at: string;
  update_count: number;
  unread_count: number;
  snoozed_until: string | null;
  snooze_updates: number | null;
}

function mapRow(row: InboxRow): InboxItemView {
  return {
    id: row.id,
    issueId: row.issue_id,
    identifier: row.issue_identifier,
    title: row.title,
    body: row.body,
    details: JSON.parse(row.details_json) as Record<string, unknown>,
    type: row.type,
    severity: row.severity,
    actorType: row.actor_type,
    actorId: row.actor_id,
    read: row.read === 1,
    archived: row.archived === 1,
    issueStatus: row.issue_status,
    issuePriority: row.issue_priority,
    commentId: row.comment_id,
    createdAt: row.created_at,
    updateCount: row.update_count,
    unreadCount: row.unread_count,
    snoozedUntil: row.snoozed_until,
    updates: row.snooze_updates ?? 0,
  };
}

export class InboxRepository {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  list(workspaceId: string, memberId: string, filter: InboxListFilter) {
    const where = ['n.workspace_id=?', 'n.recipient_id=?'];
    const values: Array<string | number> = [workspaceId, memberId];
    if (filter.view === 'archived') where.push('n.archived=1');
    else {
      where.push('n.archived=0');
      if (filter.view === 'snoozed') where.push('s.snoozed_until IS NOT NULL');
      else where.push('s.snoozed_until IS NULL');
    }
    if (filter.types?.length) {
      where.push(`n.type IN (${filter.types.map(() => '?').join(',')})`);
      values.push(...filter.types);
    }
    if (filter.actorId) {
      where.push('n.actor_id=?');
      values.push(filter.actorId);
    }
    if (filter.since) {
      where.push('n.created_at>=?');
      values.push(filter.since);
    }
    if (filter.status) {
      where.push('i.status=?');
      values.push(filter.status);
    }
    if (filter.priority) {
      where.push('i.priority=?');
      values.push(filter.priority);
    }
    const join = `FROM inbox_items n
      LEFT JOIN issues i ON i.id=n.issue_id
      LEFT JOIN inbox_snoozes s ON s.issue_id=n.issue_id AND s.member_id=n.recipient_id`;
    const totalRow = this.db.prepare(`SELECT count(DISTINCT COALESCE(n.issue_id,n.id)) AS count ${join} WHERE ${where.join(' AND ')}`).get(...values) as { count: number };
    const rows = this.db.prepare(`SELECT * FROM (
      SELECT n.id,n.issue_id,i.identifier AS issue_identifier,n.title,n.body,n.details_json,n.type,n.severity,n.actor_type,n.actor_id,n.read,n.archived,
        i.status AS issue_status,i.priority AS issue_priority,n.comment_id,n.created_at,
        count(*) OVER (PARTITION BY n.recipient_id,COALESCE(n.issue_id,n.id)) AS update_count,
        sum(CASE WHEN n.read=0 THEN 1 ELSE 0 END) OVER (PARTITION BY n.recipient_id,COALESCE(n.issue_id,n.id)) AS unread_count,
        s.snoozed_until,s.updates AS snooze_updates,
        row_number() OVER (PARTITION BY n.recipient_id,COALESCE(n.issue_id,n.id) ORDER BY n.created_at DESC,n.id DESC) AS row_number
      ${join} WHERE ${where.join(' AND ')}
    ) WHERE row_number=1 ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`).all(...values, filter.limit, filter.cursor) as unknown as InboxRow[];
    return {
      items: rows.map(mapRow),
      total: totalRow.count,
      nextCursor: filter.cursor + rows.length < totalRow.count ? filter.cursor + rows.length : null,
    };
  }

  unreadCount(workspaceId: string, memberId: string): number {
    const row = this.db.prepare(`SELECT count(*) AS count FROM inbox_items n
      LEFT JOIN inbox_snoozes s ON s.issue_id=n.issue_id AND s.member_id=n.recipient_id
      WHERE n.workspace_id=? AND n.recipient_id=? AND n.read=0 AND n.archived=0 AND s.issue_id IS NULL`).get(workspaceId, memberId) as { count: number };
    return row.count;
  }

  get(workspaceId: string, memberId: string, id: string): InboxItemView | null {
    const row = this.db.prepare(`SELECT n.id,n.issue_id,i.identifier AS issue_identifier,n.title,n.body,n.details_json,n.type,n.severity,n.actor_type,n.actor_id,n.read,n.archived,
      i.status AS issue_status,i.priority AS issue_priority,n.comment_id,n.created_at,1 AS update_count,CASE WHEN n.read=0 THEN 1 ELSE 0 END AS unread_count,
      s.snoozed_until,s.updates AS snooze_updates
      FROM inbox_items n LEFT JOIN issues i ON i.id=n.issue_id LEFT JOIN inbox_snoozes s ON s.issue_id=n.issue_id AND s.member_id=n.recipient_id
      WHERE n.workspace_id=? AND n.recipient_id=? AND n.id=?`).get(workspaceId, memberId, id) as unknown as InboxRow | undefined;
    return row ? mapRow(row) : null;
  }
}
