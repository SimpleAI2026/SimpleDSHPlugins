import type { DatabaseSync } from 'node:sqlite';
import { listLineage, pinnedWorkdir } from '../../agent/workdir-lineage.ts';
import type { RunView } from './repository.ts';

/**
 * The earlier Runs whose directory a queued Run would write to: the same conversation, or the same Issue and
 * Agent continuing a worktree. Start-over and in-place Runs have their own rules.
 */
function sharedWorkdirScope(run: RunView): { where: string; values: string[] } | null {
  if (run.triggerType === 'chat' && run.triggerId) return { where: `trigger_type='chat' AND trigger_id=?`, values: [run.triggerId] };
  if (run.issueId && run.workdirMode === 'worktree' && run.workdirPolicy !== 'new') {
    return { where: `issue_id=? AND agent_id=? AND workdir_mode='worktree'`, values: [run.issueId, run.agentId] };
  }
  return null;
}

/**
 * Earlier Runs whose process may still be writing to the directory this Run would use. For an Issue that is
 * only the worktree it will continue: a lost process does not block the worktrees started after it.
 */
export function unconfirmedRunIds(db: DatabaseSync, run: RunView): string[] {
  const scope = sharedWorkdirScope(run);
  if (!scope) return [];
  const rows = db.prepare(`SELECT id FROM runs WHERE workspace_id=? AND ${scope.where} AND id<>? AND process_cleanup_confirmed=0 ORDER BY created_at ASC,id ASC`)
    .all(run.workspaceId, ...scope.values, run.id) as Array<{ id: string }>;
  if (!rows.length || run.triggerType === 'chat' || !run.issueId) return rows.map((row) => row.id);
  const target = pinnedWorkdir(db, run) ?? listLineage(db, { ...run, issueId: run.issueId })[0];
  if (!target) return [];
  const uses = db.prepare('SELECT 1 FROM run_workdirs WHERE workspace_id=? AND run_id=? AND actual_path=?');
  return rows.map((row) => row.id).filter((id) => Boolean(uses.get(run.workspaceId, id, target.actualPath)));
}

/** Read from the database so that the rule also holds between Host instances. */
export function workdirBusyReason(db: DatabaseSync, run: RunView): 'workdir_busy' | 'cleanup_unconfirmed' | null {
  const scope = sharedWorkdirScope(run);
  if (!scope) return null;
  const active = db.prepare(`SELECT 1 FROM runs WHERE workspace_id=? AND ${scope.where} AND id<>? AND status IN ('dispatched','running') LIMIT 1`)
    .get(run.workspaceId, ...scope.values, run.id);
  if (active) return 'workdir_busy';
  return unconfirmedRunIds(db, run).length ? 'cleanup_unconfirmed' : null;
}
