import { detectWorkdirMode, type WorkdirDetection } from '../../agent/workdir.ts';
import type { HostDatabase } from '../../db/transaction.ts';

/** Turns an Agent's configured strategy into the concrete mode of one new Run. */
export function resolveWorkdirMode(
  host: HostDatabase,
  workspaceId: string,
  agent: { workdir_mode: 'worktree' | 'in_place'; workdir_auto: number },
  directory: string,
  conversationId?: string,
): WorkdirDetection {
  if (!agent.workdir_auto) return { mode: agent.workdir_mode };
  if (conversationId) {
    // A conversation keeps the mode its first prepared turn used, even if the directory changed since.
    const first = host.db.prepare(`SELECT rw.mode FROM run_workdirs rw
      JOIN runs r ON r.id=rw.run_id AND r.workspace_id=rw.workspace_id
      WHERE rw.workspace_id=? AND r.trigger_type='chat' AND r.trigger_id=?
      ORDER BY r.created_at ASC,r.id ASC,rw.rowid ASC LIMIT 1`)
      .get(workspaceId, conversationId) as { mode: 'worktree' | 'in_place' } | undefined;
    if (first) return { mode: first.mode };
  }
  return detectWorkdirMode(directory);
}
