import { randomUUID } from 'node:crypto';
import type { IssueStatus } from '../../../shared/domain/index.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { RevisionConflictError, type HostDatabase } from '../../db/transaction.ts';
import type { IssueService } from '../issue/service.ts';
import type { RunRepository } from './repository.ts';

export interface IssueStatusDeps {
  host: HostDatabase;
  issues: IssueService;
  repository: () => RunRepository;
}

/** Moves the owning Issue along with its Runs. Must be called inside the caller's write transaction. */
export function updateIssueStatus(deps: IssueStatusDeps, workspaceId: string, issueId: string, target: IssueStatus, runId: string, actorId: string, now: string): void {
  const issue = deps.issues.repository().byId(workspaceId, issueId);
  if (!issue) return;
  if (target === 'in_progress') {
    if (issue.status !== 'todo' && issue.status !== 'backlog') return;
  } else {
    if (issue.status !== 'in_progress') return;
    if (deps.repository().activeForIssue(workspaceId, issueId, runId).length > 0) return;
  }
  const next = issue.revision + 1;
  const result = deps.host.db.prepare('UPDATE issues SET status=?,revision=?,updated_at=? WHERE id=? AND revision=?')
    .run(target, next, now, issueId, issue.revision);
  if (result.changes !== 1) throw new RevisionConflictError(issueId, issue.revision, null);
  deps.host.db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
    VALUES (?,?,?,'agent',?,'issue.status_changed',?,?)`).run(randomUUID(), workspaceId, issueId, actorId, JSON.stringify({ status: target, runId }), now);
  appendOutbox(deps.host.db, { workspaceId, type: 'issue.updated', entityId: issueId, entityVersion: next, occurredAt: now, payload: { status: target, runId } });
}

/** A change request sends an Issue waiting for review back to work. Must be called inside a write transaction. */
export function reopenFromReview(deps: IssueStatusDeps, workspaceId: string, issueId: string, runId: string, memberId: string | null, now: string): void {
  const issue = deps.issues.repository().byId(workspaceId, issueId);
  if (!issue || issue.status !== 'in_review') return;
  const next = issue.revision + 1;
  const result = deps.host.db.prepare(`UPDATE issues SET status='in_progress',revision=?,updated_at=? WHERE id=? AND revision=?`).run(next, now, issue.id, issue.revision);
  if (result.changes !== 1) throw new RevisionConflictError(issueId, issue.revision, null);
  deps.host.db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
    VALUES (?,?,?,'member',?,'issue.status_changed',?,?)`).run(randomUUID(), workspaceId, issueId, memberId, JSON.stringify({ status: 'in_progress', runId }), now);
  appendOutbox(deps.host.db, { workspaceId, type: 'issue.updated', entityId: issueId, entityVersion: next, occurredAt: now, payload: { status: 'in_progress', runId } });
}
