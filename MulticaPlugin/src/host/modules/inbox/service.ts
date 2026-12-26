import { randomUUID } from 'node:crypto';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase } from '../../db/transaction.ts';
import { DomainError } from '../issue/rules.ts';
import { InboxRepository, type InboxListFilter } from './repository.ts';
import { isImportantNotification, preferenceEnabled, type NotificationPreferenceKind } from './rules.ts';

interface NotificationInput {
  workspaceId: string;
  issueId: string;
  type: string;
  severity: 'action_required' | 'attention' | 'info';
  actorType: 'member' | 'agent' | 'system';
  actorId?: string | null;
  recipientIds?: string[];
  preference: NotificationPreferenceKind;
  title: string;
  body?: string | null;
  commentId?: string | null;
  details?: Record<string, unknown>;
  excludeRecipientIds?: string[];
}

interface UndoRecord {
  id: string;
  read: number;
  archived: number;
}

export class InboxService {
  private readonly host: HostDatabase;
  constructor(host: HostDatabase) {
    this.host = host;
  }

  repository(): InboxRepository {
    return new InboxRepository(this.host.db);
  }

  list(workspaceId: string, memberId: string, filter: InboxListFilter) {
    return this.repository().list(workspaceId, memberId, filter);
  }

  count(workspaceId: string, memberId: string) {
    return { unread: this.repository().unreadCount(workspaceId, memberId) };
  }

  private subscribers(workspaceId: string, issueId: string): string[] {
    const rows = this.host.db.prepare(`SELECT member_id FROM subscriptions WHERE workspace_id=? AND issue_id=?
      UNION SELECT assignee_id FROM issues WHERE workspace_id=? AND id=? AND assignee_type='member'`).all(workspaceId, issueId, workspaceId, issueId) as unknown as Array<{ member_id: string | null }>;
    return [...new Set(rows.map((row) => row.member_id).filter((id): id is string => Boolean(id)))];
  }

  private deliver(input: NotificationInput): number {
    const issue = this.host.db.prepare('SELECT id,title FROM issues WHERE id=? AND workspace_id=?').get(input.issueId, input.workspaceId);
    if (!issue) return 0;
    if (input.details?.runId) {
      const duplicate = this.host.db.prepare(`SELECT id FROM inbox_items WHERE workspace_id=? AND type='task_failed' AND json_extract(details_json,'$.runId')=?`)
        .get(input.workspaceId, String(input.details.runId));
      if (duplicate) return 0;
    }
    const recipients = input.recipientIds ?? this.subscribers(input.workspaceId, input.issueId);
    let delivered = 0;
    for (const recipientId of new Set(recipients)) {
      if (input.excludeRecipientIds?.includes(recipientId)) continue;
      if (input.actorType === 'member' && input.actorId === recipientId) continue;
      const preference = this.host.db.prepare(`SELECT enabled FROM notification_preferences WHERE workspace_id=? AND member_id=? AND kind=?`)
        .get(input.workspaceId, recipientId, input.preference) as { enabled: number } | undefined;
      if (!preferenceEnabled(preference?.enabled, input.preference)) continue;
      const now = new Date().toISOString();
      const snooze = this.host.db.prepare(`SELECT snoozed_until FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?`)
        .get(input.workspaceId, recipientId, input.issueId);
      if (snooze && isImportantNotification(input.type)) {
        this.host.db.prepare('DELETE FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?').run(input.workspaceId, recipientId, input.issueId);
        appendOutbox(this.host.db, { workspaceId: input.workspaceId, type: 'inbox.snooze_ended', entityId: input.issueId, occurredAt: now, payload: { memberId: recipientId, reason: input.type } });
      } else if (snooze) {
        this.host.db.prepare(`UPDATE inbox_snoozes SET updates=updates+1 WHERE workspace_id=? AND member_id=? AND issue_id=?`).run(input.workspaceId, recipientId, input.issueId);
      }
      const id = randomUUID();
      this.host.db.prepare(`INSERT INTO inbox_items (
        id,workspace_id,recipient_type,recipient_id,actor_type,actor_id,type,severity,issue_id,comment_id,title,body,read,archived,details_json,created_at,updated_at
      ) VALUES (?, ?, 'member', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`).run(
        id, input.workspaceId, recipientId, input.actorType, input.actorId ?? null, input.type, input.severity,
        input.issueId, input.commentId ?? null, input.title, input.body ?? null, JSON.stringify(input.details ?? {}), now, now,
      );
      appendOutbox(this.host.db, { workspaceId: input.workspaceId, type: 'inbox.created', entityId: input.issueId, occurredAt: now, payload: { notificationId: id, memberId: recipientId, type: input.type } });
      delivered += 1;
    }
    return delivered;
  }

  notifyAssignment(input: { workspaceId: string; issueId: string; memberId: string; actorId?: string | null; title: string }) {
    return this.deliver({ ...input, type: 'issue_assigned', severity: 'attention', actorType: 'member', preference: 'assignments', body: 'Assigned to you' });
  }

  notifyComment(input: { workspaceId: string; issueId: string; actorType: 'member' | 'agent'; actorId: string; title: string; body: string; commentId: string; excludeRecipientIds?: string[] }) {
    return this.deliver({ ...input, type: 'new_comment', severity: 'info', preference: 'comments' });
  }

  notifyMention(input: { workspaceId: string; issueId: string; memberId: string; actorType: 'member' | 'agent'; actorId: string; title: string; body: string; commentId: string }) {
    return this.deliver({ ...input, recipientIds: [input.memberId], type: 'mentioned', severity: 'action_required', preference: 'mentions' });
  }

  notifyStatus(input: { workspaceId: string; issueId: string; actorId: string; title: string; status: string }) {
    return this.deliver({ ...input, type: 'status_changed', severity: 'info', actorType: 'member', preference: 'status_changes', body: `Status: ${input.status}`, details: { status: input.status } });
  }

  notifyProperty(input: { workspaceId: string; issueId: string; actorId: string; title: string; property: string }) {
    return this.deliver({ ...input, type: 'priority_changed', severity: 'info', actorType: 'member', preference: 'properties', body: `${input.property} changed`, details: { property: input.property } });
  }

  notifyBlockersDone(input: { workspaceId: string; issueId: string; memberId: string; title: string }) {
    return this.deliver({ ...input, recipientIds: [input.memberId], type: 'blockers_done', severity: 'attention', actorType: 'system', preference: 'blockers_done', body: 'Waiting tasks ended' });
  }

  notifyRunFailure(input: { workspaceId: string; issueId: string; runId: string; agentId: string; title: string; error: string }) {
    return this.deliver({ ...input, type: 'task_failed', severity: 'action_required', actorType: 'agent', actorId: input.agentId, preference: 'agent_failures', body: input.error, details: { runId: input.runId, agentId: input.agentId } });
  }

  async mark(workspaceId: string, memberId: string, input: { id?: string; issueId?: string; read: boolean }) {
    if (!input.id && !input.issueId) throw new DomainError('notification_required', 'Notification id or issueId is required');
    return this.host.write((db) => {
      const result = input.issueId
        ? db.prepare('UPDATE inbox_items SET read=?,updated_at=? WHERE workspace_id=? AND recipient_id=? AND issue_id=? AND read<>?').run(input.read ? 1 : 0, new Date().toISOString(), workspaceId, memberId, input.issueId, input.read ? 1 : 0)
        : db.prepare('UPDATE inbox_items SET read=?,updated_at=? WHERE workspace_id=? AND recipient_id=? AND id=? AND read<>?').run(input.read ? 1 : 0, new Date().toISOString(), workspaceId, memberId, input.id ?? '', input.read ? 1 : 0);
      appendOutbox(db, { workspaceId, type: 'inbox.read', entityId: input.issueId ?? input.id, payload: { memberId, read: input.read, changed: result.changes } });
      return { changed: result.changes };
    });
  }

  private saveUndo(db: HostDatabase['db'], workspaceId: string, memberId: string, kind: string, payload: unknown): string {
    const id = randomUUID();
    const now = new Date();
    db.prepare('INSERT INTO undo_actions (id,workspace_id,member_id,kind,payload_json,expires_at,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, workspaceId, memberId, kind, JSON.stringify(payload), new Date(now.getTime() + 10000).toISOString(), now.toISOString());
    return id;
  }

  private async archiveIssues(workspaceId: string, memberId: string, issueIds: string[], archived: boolean) {
    return this.host.write((db) => {
      const unique = [...new Set(issueIds)];
      if (!unique.length) return { changed: 0, undoId: null };
      const placeholders = unique.map(() => '?').join(',');
      const items = db.prepare(`SELECT id,read,archived FROM inbox_items WHERE workspace_id=? AND recipient_id=? AND archived<>? AND issue_id IN (${placeholders})`).all(workspaceId, memberId, archived ? 1 : 0, ...unique) as unknown as UndoRecord[];
      const snoozes = db.prepare(`SELECT issue_id,snoozed_until,snoozed_at,updates,standalone FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id IN (${placeholders})`).all(workspaceId, memberId, ...unique);
      const changedAt = new Date().toISOString();
      const result = db.prepare(`UPDATE inbox_items SET archived=?,updated_at=? WHERE workspace_id=? AND recipient_id=? AND archived<>? AND issue_id IN (${placeholders})`)
        .run(archived ? 1 : 0, changedAt, workspaceId, memberId, archived ? 1 : 0, ...unique);
      if (archived) db.prepare(`DELETE FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id IN (${placeholders})`).run(workspaceId, memberId, ...unique);
      const undoId = archived && (items.length > 0 || snoozes.length > 0)
        ? this.saveUndo(db, workspaceId, memberId, 'archive', { items, snoozes })
        : null;
      for (const issueId of unique) appendOutbox(db, { workspaceId, type: archived ? 'inbox.archived' : 'inbox.restored', entityId: issueId, payload: { memberId, changed: result.changes } });
      return { changed: result.changes, undoId };
    });
  }

  archive(workspaceId: string, memberId: string, input: { id?: string; issueId?: string; archived: boolean }) {
    let issueId = input.issueId;
    if (!issueId && input.id) {
      const row = this.host.db.prepare('SELECT issue_id FROM inbox_items WHERE workspace_id=? AND recipient_id=? AND id=?').get(workspaceId, memberId, input.id) as { issue_id: string | null } | undefined;
      if (!row?.issue_id) throw new DomainError('notification_not_found', 'Notification issue not found');
      issueId = row.issue_id;
    }
    if (!issueId) throw new DomainError('notification_required', 'Notification id or issueId is required');
    return this.archiveIssues(workspaceId, memberId, [issueId], input.archived);
  }

  async unsubscribeArchive(workspaceId: string, memberId: string, issueId: string) {
    await this.host.write((db) => db.prepare('DELETE FROM subscriptions WHERE workspace_id=? AND issue_id=? AND member_id=?').run(workspaceId, issueId, memberId));
    const result = await this.archiveIssues(workspaceId, memberId, [issueId], true);
    appendOutbox(this.host.db, { workspaceId, type: 'issue.unsubscribed', entityId: issueId, payload: { memberId } });
    return result;
  }

  async snooze(workspaceId: string, memberId: string, issueId: string, until: string) {
    if (!this.issuesExist(workspaceId, issueId)) throw new DomainError('issue_not_found', 'Issue not found');
    if (Date.parse(until) <= Date.now()) throw new DomainError('invalid_snooze', 'Snooze time must be in the future');
    return this.host.write((db) => {
      const previous = db.prepare(`SELECT issue_id,snoozed_until,snoozed_at,updates,standalone FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?`).get(workspaceId, memberId, issueId);
      const count = db.prepare('SELECT count(*) AS count FROM inbox_items WHERE workspace_id=? AND recipient_id=? AND issue_id=?').get(workspaceId, memberId, issueId) as { count: number };
      const now = new Date().toISOString();
      db.prepare(`INSERT INTO inbox_snoozes (workspace_id,member_id,issue_id,snoozed_until,snoozed_at,updates,standalone) VALUES (?,?,?,?,?,0,?)
        ON CONFLICT(member_id,issue_id) DO UPDATE SET snoozed_until=excluded.snoozed_until,snoozed_at=excluded.snoozed_at,updates=0`)
        .run(workspaceId, memberId, issueId, until, now, count.count === 0 ? 1 : 0);
      let standaloneNotificationId: string | null = null;
      if (count.count === 0) {
        const issue = db.prepare('SELECT title FROM issues WHERE id=? AND workspace_id=?').get(issueId, workspaceId) as { title: string };
        standaloneNotificationId = randomUUID();
        db.prepare(`INSERT INTO inbox_items (id,workspace_id,recipient_type,recipient_id,actor_type,actor_id,type,severity,issue_id,title,read,archived,details_json,created_at,updated_at)
          VALUES (?,?,'member',?,'system',NULL,'issue_snoozed','info',?,?,1,0,?,?,?)`)
          .run(standaloneNotificationId, workspaceId, memberId, issueId, issue.title, JSON.stringify({ standalone: true }), now, now);
      }
      const undoId = this.saveUndo(db, workspaceId, memberId, 'snooze', { issueId, previous, standaloneNotificationId });
      appendOutbox(db, { workspaceId, type: 'inbox.snoozed', entityId: issueId, occurredAt: now, payload: { memberId, until } });
      return { snoozed: true, issueId, until, undoId };
    });
  }

  async unsnooze(workspaceId: string, memberId: string, issueId: string) {
    return this.host.write((db) => {
      const existing = db.prepare('SELECT standalone FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?').get(workspaceId, memberId, issueId) as { standalone: number } | undefined;
      const result = db.prepare('DELETE FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?').run(workspaceId, memberId, issueId);
      if (result.changes) {
        if (existing?.standalone === 1) db.prepare(`DELETE FROM inbox_items WHERE workspace_id=? AND recipient_id=? AND issue_id=? AND type='issue_snoozed'`).run(workspaceId, memberId, issueId);
        else db.prepare('UPDATE inbox_items SET read=0,updated_at=? WHERE workspace_id=? AND recipient_id=? AND issue_id=?').run(new Date().toISOString(), workspaceId, memberId, issueId);
        appendOutbox(db, { workspaceId, type: 'inbox.snooze_ended', entityId: issueId, payload: { memberId, reason: 'manual' } });
      }
      return { changed: result.changes };
    });
  }

  async recoverDue(now = new Date().toISOString()) {
    return this.host.write((db) => {
      const rows = db.prepare('SELECT workspace_id,member_id,issue_id FROM inbox_snoozes WHERE snoozed_until<=?').all(now) as unknown as Array<{ workspace_id: string; member_id: string; issue_id: string }>;
      for (const row of rows) {
        db.prepare('DELETE FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?').run(row.workspace_id, row.member_id, row.issue_id);
        db.prepare('UPDATE inbox_items SET read=0,updated_at=? WHERE workspace_id=? AND recipient_id=? AND issue_id=?').run(now, row.workspace_id, row.member_id, row.issue_id);
        appendOutbox(db, { workspaceId: row.workspace_id, type: 'inbox.snooze_ended', entityId: row.issue_id, occurredAt: now, payload: { memberId: row.member_id, reason: 'expired' } });
      }
      return { recovered: rows.length };
    });
  }

  async bulk(workspaceId: string, memberId: string, input: { action: 'read_all' | 'archive_read' | 'archive_completed' | 'archive_all'; confirm?: boolean }) {
    if (input.action === 'archive_all' && input.confirm !== true) throw new DomainError('confirmation_required', 'Archive all requires confirmation');
    if (input.action === 'read_all') {
      return this.host.write((db) => {
        const items = db.prepare(`SELECT n.id,n.read,n.archived FROM inbox_items n LEFT JOIN inbox_snoozes s ON s.issue_id=n.issue_id AND s.member_id=n.recipient_id
          WHERE n.workspace_id=? AND n.recipient_id=? AND n.archived=0 AND n.read=0 AND s.issue_id IS NULL`).all(workspaceId, memberId) as unknown as UndoRecord[];
        const result = db.prepare(`UPDATE inbox_items SET read=1,updated_at=? WHERE workspace_id=? AND recipient_id=? AND archived=0 AND read=0
          AND issue_id NOT IN (SELECT issue_id FROM inbox_snoozes WHERE member_id=?)`).run(new Date().toISOString(), workspaceId, memberId, memberId);
        const undoId = result.changes ? this.saveUndo(db, workspaceId, memberId, 'read', { items }) : null;
        appendOutbox(db, { workspaceId, type: 'inbox.read_all', entityId: null, payload: { memberId, changed: result.changes } });
        return { changed: result.changes, undoId };
      });
    }
    let ids: string[] = [];
    if (input.action === 'archive_all') {
      const rows = this.host.db.prepare(`SELECT DISTINCT n.issue_id AS id FROM inbox_items n LEFT JOIN inbox_snoozes s ON s.issue_id=n.issue_id AND s.member_id=n.recipient_id
        WHERE n.workspace_id=? AND n.recipient_id=? AND n.archived=0 AND s.issue_id IS NULL`).all(workspaceId, memberId) as unknown as Array<{ id: string | null }>;
      ids = rows.map((row) => row.id).filter((id): id is string => Boolean(id));
    } else if (input.action === 'archive_completed') {
      const rows = this.host.db.prepare(`SELECT DISTINCT n.issue_id AS id FROM inbox_items n JOIN issues i ON i.id=n.issue_id
        WHERE n.workspace_id=? AND n.recipient_id=? AND i.status IN ('done','cancelled')`).all(workspaceId, memberId) as unknown as Array<{ id: string | null }>;
      ids = rows.map((row) => row.id).filter((id): id is string => Boolean(id));
    } else {
      const rows = this.host.db.prepare(`SELECT n.issue_id AS id,n.read,n.created_at FROM inbox_items n LEFT JOIN inbox_snoozes s ON s.issue_id=n.issue_id AND s.member_id=n.recipient_id
        WHERE n.workspace_id=? AND n.recipient_id=? AND n.archived=0 AND s.issue_id IS NULL ORDER BY n.created_at DESC`).all(workspaceId, memberId) as unknown as Array<{ id: string | null; read: number }>;
      const seen = new Set<string>();
      for (const row of rows) {
        if (!row.id || seen.has(row.id)) continue;
        seen.add(row.id);
        if (row.read === 1) ids.push(row.id);
      }
    }
    return this.archiveIssues(workspaceId, memberId, ids, true);
  }

  async undo(workspaceId: string, memberId: string, id: string) {
    return this.host.write((db) => {
      const row = db.prepare('SELECT * FROM undo_actions WHERE workspace_id=? AND member_id=? AND id=?').get(workspaceId, memberId, id) as { kind: string; payload_json: string; expires_at: string } | undefined;
      if (!row) throw new DomainError('undo_not_found', 'Undo record not found');
      if (Date.parse(row.expires_at) <= Date.now()) throw new DomainError('undo_expired', 'Undo window has expired');
      const payload = JSON.parse(row.payload_json) as { items?: UndoRecord[]; snoozes?: Array<{ issue_id: string; snoozed_until: string; snoozed_at: string; updates: number; standalone: number }>; issueId?: string; previous?: unknown; standaloneNotificationId?: string | null };
      const undoIssueId = payload.issueId;
      if (row.kind === 'snooze' && !undoIssueId) throw new DomainError('invalid_undo', 'Snooze undo record is missing issueId');
      for (const item of payload.items ?? []) db.prepare('UPDATE inbox_items SET read=?,archived=? WHERE id=? AND workspace_id=? AND recipient_id=?').run(item.read, item.archived, item.id, workspaceId, memberId);
      if (row.kind === 'snooze') {
        if (payload.previous) db.prepare(`INSERT INTO inbox_snoozes (workspace_id,member_id,issue_id,snoozed_until,snoozed_at,updates,standalone)
          VALUES (?,?,?,?,?,?,?) ON CONFLICT(member_id,issue_id) DO UPDATE SET snoozed_until=excluded.snoozed_until,snoozed_at=excluded.snoozed_at,updates=excluded.updates,standalone=excluded.standalone`)
          .run(workspaceId, memberId, undoIssueId!, (payload.previous as { snoozed_until: string }).snoozed_until, (payload.previous as { snoozed_at: string }).snoozed_at, (payload.previous as { updates: number }).updates, (payload.previous as { standalone: number }).standalone);
        else {
          db.prepare('DELETE FROM inbox_snoozes WHERE workspace_id=? AND member_id=? AND issue_id=?').run(workspaceId, memberId, undoIssueId!);
          if (payload.standaloneNotificationId) db.prepare('DELETE FROM inbox_items WHERE id=? AND workspace_id=? AND recipient_id=?').run(payload.standaloneNotificationId, workspaceId, memberId);
        }
      } else {
        for (const snooze of payload.snoozes ?? []) db.prepare(`INSERT INTO inbox_snoozes (workspace_id,member_id,issue_id,snoozed_until,snoozed_at,updates,standalone) VALUES (?,?,?,?,?,?,?)
          ON CONFLICT(member_id,issue_id) DO UPDATE SET snoozed_until=excluded.snoozed_until,snoozed_at=excluded.snoozed_at,updates=excluded.updates,standalone=excluded.standalone`)
          .run(workspaceId, memberId, snooze.issue_id, snooze.snoozed_until, snooze.snoozed_at, snooze.updates, snooze.standalone);
      }
      db.prepare('DELETE FROM undo_actions WHERE id=?').run(id);
      appendOutbox(db, { workspaceId, type: 'inbox.undo', entityId: payload.issueId ?? null, payload: { memberId, kind: row.kind } });
      return { undone: true };
    });
  }

  preferences(workspaceId: string, memberId: string) {
    const rows = this.host.db.prepare('SELECT kind,enabled FROM notification_preferences WHERE workspace_id=? AND member_id=?').all(workspaceId, memberId) as unknown as Array<{ kind: string; enabled: number }>;
    const byKind = new Map(rows.map((row) => [row.kind, row.enabled === 1]));
    return Object.entries({ ...preferenceDefaults() }).map(([kind, enabled]) => ({ kind, enabled: byKind.get(kind) ?? enabled }));
  }

  async setPreference(workspaceId: string, memberId: string, kind: NotificationPreferenceKind, enabled: boolean) {
    await this.host.write((db) => {
      db.prepare(`INSERT INTO notification_preferences (workspace_id,member_id,kind,enabled) VALUES (?,?,?,?)
        ON CONFLICT(member_id,kind) DO UPDATE SET enabled=excluded.enabled`).run(workspaceId, memberId, kind, enabled ? 1 : 0);
      appendOutbox(db, { workspaceId, type: 'inbox.preference', entityId: null, payload: { memberId, kind, enabled } });
    });
    return { kind, enabled };
  }

  private agentAuthorize(workspaceId: string, runId: string, agentId: string, memberId: string) {
    const row = this.host.db.prepare(`SELECT id FROM runs WHERE id=? AND workspace_id=? AND agent_id=? AND trigger_member_id=? AND status IN ('dispatched','running')`)
      .get(runId, workspaceId, agentId, memberId);
    if (!row) throw new DomainError('forbidden', 'Run has no verified attribution for this member');
  }

  agentList(workspaceId: string, runId: string, agentId: string, memberId: string, filter: InboxListFilter) {
    this.agentAuthorize(workspaceId, runId, agentId, memberId);
    return this.list(workspaceId, memberId, filter);
  }

  async agentMark(workspaceId: string, runId: string, agentId: string, memberId: string, input: { id?: string; issueId?: string; read: boolean }) {
    this.agentAuthorize(workspaceId, runId, agentId, memberId);
    const result = await this.mark(workspaceId, memberId, input);
    await this.host.write((db) => {
      db.prepare(`INSERT INTO agent_audit (id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(randomUUID(), workspaceId, runId, agentId, memberId, 'inbox.read', input.id ?? input.issueId ?? null, JSON.stringify(result), new Date().toISOString());
    });
    return result;
  }

  private issuesExist(workspaceId: string, issueId: string): boolean {
    return Boolean(this.host.db.prepare('SELECT id FROM issues WHERE workspace_id=? AND id=?').get(workspaceId, issueId));
  }
}

function preferenceDefaults(): Record<NotificationPreferenceKind, boolean> {
  return {
    comments: true,
    mentions: true,
    assignments: true,
    status_changes: false,
    properties: true,
    agent_failures: true,
    blockers_done: true,
  };
}
