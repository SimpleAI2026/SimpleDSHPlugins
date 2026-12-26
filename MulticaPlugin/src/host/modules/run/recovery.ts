import type { HostDatabase } from '../../db/transaction.ts';
import { DomainError } from '../issue/rules.ts';
import type { RunView } from './repository.ts';
import type { RunAuthorization, RunService } from './service.ts';
import { LocalProcessInspector, type ProcessInspection, type ProcessInspector } from '../../agent/process-inspector.ts';

export class RunRecoveryService {
  private readonly host: HostDatabase;
  private readonly runs: RunService;
  private readonly inspector: ProcessInspector;

  constructor(host: HostDatabase, runs: RunService, inspector: ProcessInspector = new LocalProcessInspector()) {
    this.host = host;
    this.runs = runs;
    this.inspector = inspector;
  }

  private async audit(run: RunView, inspection: ProcessInspection): Promise<void> {
    await this.host.write((db) => {
      db.prepare(`INSERT OR IGNORE INTO agent_audit (
        id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
        `runtime-recovery-${run.id}`, run.workspaceId, run.id, run.agentId, run.triggerMemberId,
        'run.runtime_recovery', run.issueId,
        JSON.stringify({ state: inspection.state, detail: inspection.detail, pid: run.pid, fingerprint: run.processFingerprint }),
        new Date().toISOString(),
      );
    });
  }

  async recoverWorkspace(workspaceId: string): Promise<{ queued: number; recovered: string[]; blocked: string[] }> {
    const queued = this.runs.repository().queued(workspaceId).length;
    const recovered: string[] = [];
    const blocked: string[] = [];
    for (const run of this.runs.repository().active(workspaceId)) {
      const inspection = await this.inspector.inspect(run);
      await this.audit(run, inspection);
      const cleanupConfirmed = inspection.state === 'dead';
      await this.runs.finalize(workspaceId, run.id, {
        status: 'failed',
        error: cleanupConfirmed
          ? 'Host restarted after the previous process tree had stopped'
          : `Previous process cannot be safely retried: ${inspection.detail}`,
        failureReason: 'runtime_recovery',
        retryable: cleanupConfirmed,
        automaticRetry: cleanupConfirmed,
        processCleanupConfirmed: cleanupConfirmed,
      });
      (cleanupConfirmed ? recovered : blocked).push(run.id);
    }
    return { queued, recovered, blocked };
  }

  async recoverAll(): Promise<{ queued: number; recovered: string[]; blocked: string[] }> {
    const workspaces = this.host.db.prepare('SELECT id FROM workspaces ORDER BY created_at,id').all() as Array<{ id: string }>;
    const result = { queued: 0, recovered: [] as string[], blocked: [] as string[] };
    for (const workspace of workspaces) {
      const current = await this.recoverWorkspace(workspace.id);
      result.queued += current.queued;
      result.recovered.push(...current.recovered);
      result.blocked.push(...current.blocked);
    }
    return result;
  }

  async retry(workspaceId: string, runId: string, authorization: RunAuthorization = {}): Promise<RunView> {
    const run = this.runs.get(workspaceId, runId);
    if (!run) throw new DomainError('run_not_found', 'Run not found');
    if (!['completed', 'failed', 'cancelled'].includes(run.status)) throw new DomainError('run_active', 'Only finished runs can be retried');
    const inspection = await this.inspector.inspect(run);
    if (inspection.state !== 'dead') {
      throw new DomainError('process_cleanup_unconfirmed', `Previous process is not confirmed stopped: ${inspection.detail}`);
    }
    return this.runs.retry(workspaceId, runId, { ...authorization, recoveryConfirmed: true });
  }
}
