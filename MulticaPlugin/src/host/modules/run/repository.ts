import type { DatabaseSync } from 'node:sqlite';
import type { Run, RunStatus } from '../../../shared/contracts/index.ts';
import type { ProviderId, RunEvent, TokenUsage } from '../../../shared/runtime-protocol/index.ts';

export interface RunView extends Run {
  squadId: string | null;
  triggerType: string;
  triggerId: string | null;
  triggerMemberId: string | null;
  prompt: string;
  lease: string | null;
  continuity: 'new' | 'resumed' | 'fresh-fallback' | null;
  workdirMode: 'worktree' | 'in_place';
  workdirPath: string;
  baseCommit: string | null;
  branch: string | null;
  permissionMode: string;
  authorizedAt: string | null;
  pid: number | null;
  processStartedAt: string | null;
  processFingerprint: string | null;
  processCleanupConfirmed: boolean | null;
  output: string | null;
  error: string | null;
  usage: Record<string, TokenUsage>;
  revision: number;
  startedAt: string | null;
  model: string | null;
  reasoningEffort: string | null;
  effectiveModel: string | null;
  effectiveReasoningEffort: string | null;
  modelSnapshotSource: 'legacy-unknown' | 'agent';
}

export interface RunRow {
  id: string;
  workspace_id: string;
  issue_id: string | null;
  agent_id: string;
  runtime_id: string;
  squad_id: string | null;
  status: RunStatus;
  trigger_type: string;
  trigger_id: string | null;
  trigger_member_id: string | null;
  prompt: string;
  attempt: number;
  retry_of: string | null;
  lease: string | null;
  provider_session_id: string | null;
  continuity: RunView['continuity'];
  failure_reason: string | null;
  workdir_mode: 'worktree' | 'in_place';
  workdir_path: string;
  base_commit: string | null;
  branch: string | null;
  permission_mode: string;
  authorized_at: string | null;
  pid: number | null;
  process_started_at: string | null;
  process_fingerprint: string | null;
  process_cleanup_confirmed: number | null;
  output: string | null;
  error: string | null;
  usage_json: string;
  revision: number;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
  model: string | null;
  reasoning_effort: string | null;
  effective_model: string | null;
  effective_reasoning_effort: string | null;
  model_snapshot_source: 'legacy-unknown' | 'agent';
}

export function mapRun(row: RunRow): RunView {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    issueId: row.issue_id,
    agentId: row.agent_id,
    runtimeId: row.runtime_id,
    squadId: row.squad_id,
    status: row.status,
    triggerType: row.trigger_type,
    triggerId: row.trigger_id,
    triggerMemberId: row.trigger_member_id,
    prompt: row.prompt,
    attempt: row.attempt,
    retryOf: row.retry_of,
    lease: row.lease,
    providerSessionId: row.provider_session_id,
    continuity: row.continuity,
    failureReason: row.failure_reason,
    workdirMode: row.workdir_mode,
    workdirPath: row.workdir_path,
    baseCommit: row.base_commit,
    branch: row.branch,
    permissionMode: row.permission_mode,
    authorizedAt: row.authorized_at,
    pid: row.pid,
    processStartedAt: row.process_started_at,
    processFingerprint: row.process_fingerprint,
    processCleanupConfirmed: row.process_cleanup_confirmed === null ? null : row.process_cleanup_confirmed === 1,
    output: row.output,
    error: row.error,
    usage: JSON.parse(row.usage_json) as Record<string, TokenUsage>,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    model: row.model ?? null,
    reasoningEffort: row.reasoning_effort ?? null,
    effectiveModel: row.effective_model ?? null,
    effectiveReasoningEffort: row.effective_reasoning_effort ?? null,
    modelSnapshotSource: row.model_snapshot_source ?? 'legacy-unknown',
  };
}

export class RunRepository {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  get(workspaceId: string, id: string): RunView | null {
    const row = this.db.prepare('SELECT * FROM runs WHERE workspace_id=? AND id=?').get(workspaceId, id) as unknown as RunRow | undefined;
    return row ? mapRun(row) : null;
  }

  list(workspaceId: string, options: { issueId?: string; status?: RunStatus; agentId?: string; runtimeId?: string; limit?: number } = {}) {
    const where = ['workspace_id=?'];
    const values: string[] = [workspaceId];
    if (options.issueId) { where.push('issue_id=?'); values.push(options.issueId); }
    if (options.status) { where.push('status=?'); values.push(options.status); }
    if (options.agentId) { where.push('agent_id=?'); values.push(options.agentId); }
    if (options.runtimeId) { where.push('runtime_id=?'); values.push(options.runtimeId); }
    const rows = this.db.prepare(`SELECT * FROM runs WHERE ${where.join(' AND ')} ORDER BY created_at DESC,id DESC LIMIT ?`)
      .all(...values, Math.max(1, Math.min(200, options.limit ?? 100))) as unknown as RunRow[];
    return rows.map(mapRun);
  }

  active(workspaceId?: string): RunView[] {
    const where = `status IN ('dispatched','running')`;
    const rows = workspaceId
      ? this.db.prepare(`SELECT * FROM runs WHERE workspace_id=? AND ${where} ORDER BY created_at ASC,id ASC`).all(workspaceId)
      : this.db.prepare(`SELECT * FROM runs WHERE ${where} ORDER BY created_at ASC,id ASC`).all();
    return (rows as unknown as RunRow[]).map(mapRun);
  }

  queued(workspaceId?: string): RunView[] {
    const where = workspaceId ? `runs.status='queued' AND runs.workspace_id=?` : `runs.status='queued'`;
    const statement = this.db.prepare(`SELECT runs.* FROM runs
      LEFT JOIN issues ON issues.id=runs.issue_id AND issues.workspace_id=runs.workspace_id
      WHERE ${where}
      ORDER BY CASE COALESCE(issues.priority,'none')
        WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,
        runs.created_at ASC,runs.id ASC`);
    const rows = workspaceId ? statement.all(workspaceId) : statement.all();
    return (rows as unknown as RunRow[]).map(mapRun);
  }

  activeForIssue(workspaceId: string, issueId: string, exceptRunId?: string): RunView[] {
    const rows = this.db.prepare(`SELECT * FROM runs WHERE workspace_id=? AND issue_id=?
      AND status IN ('queued','dispatched','running') AND id<>COALESCE(?, '')
      ORDER BY created_at ASC,id ASC`).all(workspaceId, issueId, exceptRunId ?? null) as unknown as RunRow[];
    return rows.map(mapRun);
  }

  nextSequence(runId: string): number {
    const row = this.db.prepare('SELECT max(sequence) AS sequence FROM run_events WHERE run_id=?').get(runId) as { sequence: number | null };
    return (row.sequence ?? 0) + 1;
  }

  events(workspaceId: string, runId: string, afterSequence = 0, limit = 500): RunEvent[] {
    const rows = this.db.prepare('SELECT * FROM run_events WHERE workspace_id=? AND run_id=? AND sequence>? ORDER BY sequence ASC LIMIT ?')
      .all(workspaceId, runId, afterSequence, Math.max(1, Math.min(1000, limit))) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      runId: String(row.run_id),
      sequence: Number(row.sequence),
      provider: row.provider as ProviderId,
      providerType: String(row.provider_type),
      event: JSON.parse(String(row.event_json)) as RunEvent['event'],
      truncated: row.truncated === 1,
      omittedBytes: Number(row.omitted_bytes),
      createdAt: String(row.created_at),
    }));
  }
}
