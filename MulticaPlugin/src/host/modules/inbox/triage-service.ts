import { HostDatabase, RevisionConflictError, withAsyncIdempotency } from '../../db/transaction.ts';
import type { IssueStatus } from '../../../shared/domain/index.ts';
import { DomainError } from '../issue/rules.ts';
import type { IssueService } from '../issue/service.ts';
import type { InboxService } from './service.ts';

interface JointUndoPayload {
  issueId: string;
  previousStatus: IssueStatus;
  revisionAfterDone: number;
}

export class InboxTriageService {
  private readonly host: HostDatabase;
  private readonly inbox: InboxService;
  private readonly issues: IssueService;

  constructor(host: HostDatabase, inbox: InboxService, issues: IssueService) {
    this.host = host;
    this.inbox = inbox;
    this.issues = issues;
  }

  async doneArchive(workspaceId: string, memberId: string, issueId: string, requestId: string) {
    return this.host.write((db) => withAsyncIdempotency(db, { workspaceId, requestId, action: 'inbox.done_archive' }, async () => {
      const issue = this.issues.get(workspaceId, issueId);
      if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
      const notification = db.prepare('SELECT count(*) AS count FROM inbox_items WHERE workspace_id=? AND recipient_id=? AND issue_id=? AND archived=0')
        .get(workspaceId, memberId, issueId) as { count: number };
      if (notification.count === 0) throw new DomainError('notification_not_found', 'Active notification not found');
      const previousStatus = issue.status;
      const updated = await this.issues.update(workspaceId, issueId, {
        expectedRevision: issue.revision,
        status: 'done',
        suppressDispatch: true,
        requestId,
      });
      const archived = await this.inbox.archive(workspaceId, memberId, { issueId, archived: true });
      if (!archived.undoId) throw new DomainError('undo_unavailable', 'Unable to create a joint undo record');
      const undo = db.prepare('SELECT payload_json FROM undo_actions WHERE id=? AND workspace_id=? AND member_id=?').get(archived.undoId, workspaceId, memberId) as { payload_json: string } | undefined;
      if (!undo) throw new DomainError('undo_unavailable', 'Unable to create a joint undo record');
      const payload: JointUndoPayload = { issueId, previousStatus, revisionAfterDone: updated.issue.revision };
      db.prepare(`UPDATE undo_actions SET kind='issue_done_archive',payload_json=? WHERE id=? AND workspace_id=? AND member_id=?`)
        .run(JSON.stringify({ ...JSON.parse(undo.payload_json), ...payload }), archived.undoId, workspaceId, memberId);
      return { issue: updated.issue, changed: archived.changed, undoId: archived.undoId };
    }));
  }

  async undo(workspaceId: string, memberId: string, id: string, requestId: string) {
    const replay = this.host.db.prepare(`SELECT response_json FROM idempotency_keys WHERE workspace_id=? AND request_id=? AND action='inbox.undo'`).get(workspaceId, requestId) as { response_json: string } | undefined;
    if (replay) return JSON.parse(replay.response_json);
    const existing = this.host.db.prepare('SELECT kind FROM undo_actions WHERE workspace_id=? AND member_id=? AND id=?').get(workspaceId, memberId, id) as { kind: string } | undefined;
    if (existing?.kind !== 'issue_done_archive') return this.inbox.undo(workspaceId, memberId, id);
    return this.host.write((db) => withAsyncIdempotency(db, { workspaceId, requestId, action: 'inbox.undo' }, async () => {
      const row = db.prepare('SELECT * FROM undo_actions WHERE workspace_id=? AND member_id=? AND id=?').get(workspaceId, memberId, id) as { payload_json: string; expires_at: string };
      if (Date.parse(row.expires_at) <= Date.now()) return this.inbox.undo(workspaceId, memberId, id);
      const payload = JSON.parse(row.payload_json) as JointUndoPayload;
      const issue = this.issues.get(workspaceId, payload.issueId);
      if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
      if (issue.revision !== payload.revisionAfterDone) throw new RevisionConflictError(issue.id, payload.revisionAfterDone, issue.revision);
      const restored = await this.issues.update(workspaceId, issue.id, {
        expectedRevision: payload.revisionAfterDone,
        status: payload.previousStatus,
        suppressDispatch: true,
        requestId,
      });
      await this.inbox.undo(workspaceId, memberId, id);
      return { undone: true as const, issue: restored.issue };
    }));
  }
}
