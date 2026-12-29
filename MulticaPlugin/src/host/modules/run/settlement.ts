import { randomUUID } from 'node:crypto';
import { isTerminalRunStatus } from '../../../shared/domain/index.ts';
import type { TokenUsage } from '../../../shared/runtime-protocol/index.ts';
import { appendOutbox } from '../../db/outbox.ts';
import type { CommentService } from '../issue/comment-service.ts';
import { DomainError } from '../issue/rules.ts';
import type { InboxService } from '../inbox/service.ts';
import { cancelFollowUps, retargetFollowUps } from './follow-up.ts';
import { updateIssueStatus, type IssueStatusDeps } from './issue-status.ts';
import type { RunView } from './repository.ts';
import { automaticRetryEligible } from './retry-policy.ts';

export interface RunSettlement {
  status: 'completed' | 'failed' | 'cancelled';
  output?: string;
  error?: string | null;
  failureReason?: string | null;
  sessionId?: string | null;
  continuity?: 'new' | 'resumed' | 'fresh-fallback';
  usage?: Record<string, TokenUsage>;
  effectiveModel?: string | null;
  effectiveReasoningEffort?: string | null;
  retryable?: boolean;
  automaticRetry?: boolean;
  processCleanupConfirmed?: boolean;
  /** Leave the Run alone unless it is still waiting to be claimed. */
  onlyIfQueued?: boolean;
}

export interface SettlementDeps extends IssueStatusDeps {
  comments: CommentService;
  inbox: InboxService;
  insertRetry: (original: RunView, now: string) => RunView;
}

/** Withdrawing a follow-up that never started leaves the delivery it followed waiting for review. */
function withdrawnAfterDelivery(deps: SettlementDeps, run: RunView): boolean {
  if (run.triggerType !== 'follow_up' || run.startedAt || !run.retryOf) return false;
  return deps.repository().get(run.workspaceId, run.retryOf)?.status === 'completed';
}

/** Settles a Run exactly once and applies its Issue, Inbox and retry side effects in one transaction. */
export async function settleRun(deps: SettlementDeps, workspaceId: string, id: string, result: RunSettlement) {
  const initial = deps.repository().get(workspaceId, id);
  if (!initial) throw new DomainError('run_not_found', 'Run not found');
  if (isTerminalRunStatus(initial.status)) return { run: initial, unchanged: true };
  const output = result.output ?? '';
  let status = result.status;
  let error = result.error ?? null;
  let failureReason = result.failureReason ?? null;
  if (status === 'completed' && !output.trim()) {
    status = 'failed';
    error = 'Agent exited without a final response';
    failureReason = 'empty_or_unparseable_output';
  }
  const shouldRetry = initial.triggerType === 'chat' ? false : automaticRetryEligible({
    status,
    retryable: result.retryable,
    automaticRetry: result.automaticRetry,
    failureReason,
    attempt: initial.attempt,
    processCleanupConfirmed: result.processCleanupConfirmed,
    workdirMode: initial.workdirMode,
  });
  const now = new Date().toISOString();
  const finalized = await deps.host.write((db) => {
    const current = deps.repository().get(workspaceId, id);
    if (!current || isTerminalRunStatus(current.status) || (result.onlyIfQueued && current.status !== 'queued')) return null;
    const next = current.revision + 1;
    const update = db.prepare(`UPDATE runs SET status=?,output=?,error=?,failure_reason=?,provider_session_id=COALESCE(?,provider_session_id),
      continuity=COALESCE(?,continuity),usage_json=?,process_cleanup_confirmed=COALESCE(?,process_cleanup_confirmed),
      effective_model=COALESCE(?,effective_model),effective_reasoning_effort=COALESCE(?,effective_reasoning_effort),
      revision=?,updated_at=?,completed_at=?,lease=NULL
      WHERE id=? AND workspace_id=? AND revision=? AND status NOT IN ('completed','failed','cancelled')`).run(
      status, output, error, failureReason, result.sessionId ?? null, result.continuity ?? null,
      JSON.stringify(result.usage ?? {}), result.processCleanupConfirmed === undefined ? null : result.processCleanupConfirmed ? 1 : 0,
      result.effectiveModel ?? null, result.effectiveReasoningEffort ?? null,
      next, now, now, id, workspaceId, current.revision,
    );
    if (update.changes !== 1) return null;
    appendOutbox(db, { workspaceId, type: 'run.completed', entityId: id, entityVersion: next, occurredAt: now, payload: { status, failureReason } });
    if (result.continuity === 'fresh-fallback' && initial.issueId) {
      db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
        VALUES (?,?,?,'agent',?,'run.continuity_fallback',?,?)`).run(
        randomUUID(), workspaceId, initial.issueId, initial.agentId,
        JSON.stringify({ runId: id, reason: 'resume_rejected', continuity: 'fresh-fallback' }), now,
      );
      appendOutbox(db, {
        workspaceId,
        type: 'run.continuity',
        entityId: id,
        entityVersion: next,
        occurredAt: now,
        payload: { continuity: 'fresh-fallback', reason: 'resume_rejected' },
      });
    }
    // Before the Issue status is derived: a cancelled follow-up no longer counts as pending work.
    if (status !== 'completed' && !shouldRetry) cancelFollowUps(db, workspaceId, id, now);
    if (status === 'completed') {
      if (initial.issueId) {
        deps.comments.addInTransaction(workspaceId, {
          issueId: initial.issueId,
          content: output,
          authorType: 'agent',
          authorId: initial.agentId,
          sourceRunId: id,
          requestId: `run-result-${id}`,
        });
        updateIssueStatus(deps, workspaceId, initial.issueId, 'in_review', id, initial.agentId, now);
      }
    } else if (status === 'failed') {
      if (!shouldRetry && initial.issueId) {
        deps.inbox.notifyRunFailure({
          workspaceId,
          issueId: initial.issueId,
          runId: id,
          agentId: initial.agentId,
          title: deps.issues.repository().byId(workspaceId, initial.issueId)?.title ?? 'Agent run',
          error: error ?? 'Agent run failed',
        });
        updateIssueStatus(deps, workspaceId, initial.issueId, 'todo', id, initial.agentId, now);
      }
    } else if (status === 'cancelled' && initial.issueId) {
      updateIssueStatus(deps, workspaceId, initial.issueId, withdrawnAfterDelivery(deps, initial) ? 'in_review' : 'todo', id, initial.agentId, now);
    }
    const finalizedRun = deps.repository().get(workspaceId, id)!;
    const retryRun = shouldRetry ? deps.insertRetry(finalizedRun, now) : null;
    if (retryRun) retargetFollowUps(db, workspaceId, id, retryRun.id);
    return { run: finalizedRun, retryRun };
  });
  if (!finalized) return { run: deps.repository().get(workspaceId, id)!, unchanged: true };
  return { run: finalized.run, unchanged: false, retryRun: finalized.retryRun };
}
