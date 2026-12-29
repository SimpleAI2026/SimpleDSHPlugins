import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

/** One prepared worktree of an Issue and Agent, newest first when listed. */
export interface LineageWorkdir {
  actualPath: string;
  sourceRoot: string | null;
  baseCommit: string | null;
  branch: string | null;
}

export function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

export function managedWorktreeRoot(stateDir: string): string {
  const root = path.join(stateDir, 'worktrees');
  return existsSync(root) ? realpathSync(root) : root;
}

export function listLineage(db: DatabaseSync, run: { id: string; workspaceId: string; issueId: string; agentId: string }): LineageWorkdir[] {
  return db.prepare(`SELECT rw.actual_path AS actualPath,rw.source_root AS sourceRoot,rw.base_commit AS baseCommit,rw.branch AS branch
    FROM run_workdirs rw JOIN runs r ON r.id=rw.run_id AND r.workspace_id=rw.workspace_id
    WHERE rw.workspace_id=? AND r.issue_id=? AND r.agent_id=? AND rw.mode='worktree' AND r.id<>?
    ORDER BY r.created_at DESC,r.id DESC`).all(run.workspaceId, run.issueId, run.agentId, run.id) as unknown as LineageWorkdir[];
}

const PINNED_TRIGGERS = new Set(['review', 'follow_up']);

/**
 * A change request or follow-up continues the worktree of the Run it answers, even when a newer one exists.
 * Walks back over sources that ended before preparing a directory.
 */
export function pinnedWorkdir(db: DatabaseSync, run: { workspaceId: string; triggerType: string; retryOf: string | null }): LineageWorkdir | null {
  if (!PINNED_TRIGGERS.has(run.triggerType)) return null;
  const workdir = db.prepare(`SELECT actual_path AS actualPath,source_root AS sourceRoot,base_commit AS baseCommit,branch
    FROM run_workdirs WHERE workspace_id=? AND run_id=? AND mode='worktree'`);
  const parent = db.prepare('SELECT retry_of AS retryOf FROM runs WHERE workspace_id=? AND id=?');
  const seen = new Set<string>();
  for (let id = run.retryOf; id && !seen.has(id);) {
    seen.add(id);
    const found = workdir.get(run.workspaceId, id) as unknown as LineageWorkdir | undefined;
    if (found) return found;
    id = (parent.get(run.workspaceId, id) as { retryOf: string | null } | undefined)?.retryOf ?? null;
  }
  return null;
}

/**
 * The newest worktree a follow-up Run should continue: same Issue and Agent, built from the same repository.
 * `requestedRoot` is the repository root of the Run's directory, or a managed worktree for older Runs.
 */
export function selectLineage(lineage: readonly LineageWorkdir[], requestedRoot: string): { match: LineageWorkdir | null; sourceRoot: string | null } {
  const worktree = lineage.find((item) => item.actualPath === requestedRoot);
  const sourceRoot = worktree ? worktree.sourceRoot : requestedRoot;
  const match = lineage.find((item) => sourceRoot !== null && item.sourceRoot === sourceRoot)
    ?? (worktree && sourceRoot === null ? worktree : null);
  return { match, sourceRoot };
}

/**
 * Older follow-up Runs branched from the previous worktree, so `original_path` forms a chain. Walks it back to
 * the first directory outside the managed root; a broken chain stays NULL.
 */
export function backfillSourceRoots(db: DatabaseSync, stateDir: string): void {
  const pending = db.prepare('SELECT run_id AS runId,original_path AS originalPath,mode FROM run_workdirs WHERE source_root IS NULL')
    .all() as Array<{ runId: string; originalPath: string; mode: string }>;
  if (!pending.length) return;
  const root = managedWorktreeRoot(stateDir);
  const previous = db.prepare('SELECT original_path AS originalPath FROM run_workdirs WHERE actual_path=? AND original_path<>actual_path LIMIT 1');
  const update = db.prepare('UPDATE run_workdirs SET source_root=? WHERE run_id=?');
  for (const row of pending) {
    let current: string | null = row.originalPath;
    const seen = new Set<string>();
    while (row.mode === 'worktree' && current !== null && isInside(root, current)) {
      if (seen.has(current)) { current = null; break; }
      seen.add(current);
      current = (previous.get(current) as { originalPath: string } | undefined)?.originalPath ?? null;
    }
    if (current !== null) update.run(current, row.runId);
  }
}
