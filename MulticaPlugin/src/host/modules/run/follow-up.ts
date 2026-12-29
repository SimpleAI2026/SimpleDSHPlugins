import type { DatabaseSync } from 'node:sqlite';
import { appendOutbox } from '../../db/outbox.ts';

/**
 * Queued follow-ups depend on the Run they were added to. Both functions run inside the settlement transaction.
 */

/** The source is being retried automatically: the follow-up now waits for the retry. */
export function retargetFollowUps(db: DatabaseSync, workspaceId: string, sourceId: string, retryId: string): void {
  // The retry of a follow-up is itself a follow-up of the source; it must keep pointing at the source.
  db.prepare(`UPDATE runs SET retry_of=?,revision=revision+1 WHERE workspace_id=? AND retry_of=? AND id<>? AND trigger_type='follow_up' AND status='queued'`)
    .run(retryId, workspaceId, sourceId, retryId);
}

/** The source failed for good or was cancelled: follow-ups are cancelled and keep their text for resending. */
export function cancelFollowUps(db: DatabaseSync, workspaceId: string, sourceId: string, now: string): void {
  const queued = db.prepare(`SELECT id,revision FROM runs WHERE workspace_id=? AND retry_of=? AND trigger_type='follow_up' AND status='queued'`)
    .all(workspaceId, sourceId) as Array<{ id: string; revision: number }>;
  for (const run of queued) {
    db.prepare(`UPDATE runs SET status='cancelled',failure_reason='source_run_failed',completed_at=?,updated_at=?,revision=revision+1 WHERE id=?`)
      .run(now, now, run.id);
    appendOutbox(db, { workspaceId, type: 'run.status', entityId: run.id, entityVersion: run.revision + 1, occurredAt: now, payload: { from: 'queued', to: 'cancelled', reason: 'source_run_failed' } });
    cancelFollowUps(db, workspaceId, run.id, now);
  }
}
