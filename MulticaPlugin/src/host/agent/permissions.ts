import { randomUUID } from 'node:crypto';
import type { HostDatabase } from '../db/transaction.ts';
import type { RunView } from '../modules/run/repository.ts';
import type { RunService } from '../modules/run/service.ts';

export type PermissionScope = 'isolated-autonomous' | 'in-place';

export interface PermissionRequest {
  runId: string;
  workspaceId: string;
  issueId: string | null;
  agentId: string;
  scope: PermissionScope;
  workdirPath: string;
}

interface PermissionOptions {
  allowInPlace: boolean;
  isolatedAutonomy: boolean;
  confirmationTimeoutMs?: number;
  confirm: (request: PermissionRequest) => Promise<boolean>;
}

type DeniedReason = 'permission_denied' | 'permission_timeout' | 'permission_disabled' | 'run_not_startable';

export class RunPermissionService {
  private readonly host: HostDatabase;
  private readonly runs: RunService;
  private readonly options: PermissionOptions;

  constructor(host: HostDatabase, runs: RunService, options: PermissionOptions) {
    this.host = host;
    this.runs = runs;
    this.options = options;
  }

  private required(run: RunView): PermissionScope[] {
    const scopes: PermissionScope[] = [];
    if (run.permissionMode === 'isolated-autonomous' && !this.options.isolatedAutonomy) scopes.push('isolated-autonomous');
    if (run.workdirMode === 'in_place') scopes.push('in-place');
    return scopes;
  }

  private hasApproval(run: RunView, scope: PermissionScope): boolean {
    if (!run.authorizedAt) return false;
    const rows = this.host.db.prepare(`SELECT details_json FROM agent_audit WHERE workspace_id=? AND run_id=? AND action='run.authorized'`)
      .all(run.workspaceId, run.id) as Array<{ details_json: string }>;
    return rows.some((row) => {
      const details = JSON.parse(row.details_json) as { autonomy?: boolean; inPlace?: boolean; scopes?: string[] };
      return scope === 'in-place'
        ? details.inPlace === true || details.scopes?.includes('in-place') === true
        : details.autonomy === true || details.scopes?.includes('isolated-autonomous') === true;
    });
  }

  private async confirm(run: RunView, scope: PermissionScope): Promise<'approved' | 'denied' | 'timeout'> {
    const timeout = this.options.confirmationTimeoutMs ?? 30000;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        this.options.confirm({
          runId: run.id,
          workspaceId: run.workspaceId,
          issueId: run.issueId,
          agentId: run.agentId,
          scope,
          workdirPath: run.workdirPath,
        }).then((approved) => approved ? 'approved' as const : 'denied' as const, () => 'denied' as const),
        new Promise<'timeout'>((resolve) => {
          timer = setTimeout(() => resolve('timeout'), timeout);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async audit(run: RunView, action: string, details: Record<string, unknown>): Promise<void> {
    await this.host.write((db) => {
      db.prepare(`INSERT INTO agent_audit (
        id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
        randomUUID(), run.workspaceId, run.id, run.agentId, run.triggerMemberId, action, run.issueId,
        JSON.stringify(details), new Date().toISOString(),
      );
    });
  }

  private async deny(run: RunView, reason: DeniedReason, scopes: PermissionScope[]): Promise<{ started: false; reason: DeniedReason }> {
    await this.audit(run, 'run.permission_denied', { reason, scopes, workdirPath: run.workdirPath });
    await this.runs.finalize(run.workspaceId, run.id, {
      status: 'cancelled',
      error: reason === 'permission_timeout' ? 'Permission confirmation timed out' : 'Run permission was not approved',
      failureReason: reason,
      processCleanupConfirmed: true,
    });
    return { started: false, reason };
  }

  async confirmAndStart<T>(run: RunView, start: (approvedRun: RunView) => Promise<T>): Promise<
    { started: true; value: T } | { started: false; reason: DeniedReason }
  > {
    let current = this.runs.get(run.workspaceId, run.id);
    if (!current || (current.status !== 'queued' && current.status !== 'dispatched')) {
      return { started: false, reason: 'run_not_startable' };
    }
    if (current.workdirMode === 'in_place' && !this.options.allowInPlace) {
      return this.deny(current, 'permission_disabled', ['in-place']);
    }
    let approvedRun: RunView = current;
    const scopes = this.required(approvedRun).filter((scope) => !this.hasApproval(approvedRun, scope));
    for (const scope of scopes) {
      const result = await this.confirm(approvedRun, scope);
      if (result !== 'approved') return this.deny(approvedRun, result === 'timeout' ? 'permission_timeout' : 'permission_denied', [scope]);
    }
    if (scopes.length > 0) {
      const now = new Date().toISOString();
      await this.host.write((db) => {
        const result = db.prepare(`UPDATE runs SET authorized_at=COALESCE(authorized_at,?),revision=revision+1,updated_at=?
          WHERE id=? AND workspace_id=? AND status IN ('queued','dispatched') AND revision=?`)
          .run(now, now, approvedRun.id, approvedRun.workspaceId, approvedRun.revision);
        if (result.changes !== 1) throw new Error('Run permission changed concurrently');
        db.prepare(`INSERT INTO agent_audit (
          id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at
        ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
          randomUUID(), approvedRun.workspaceId, approvedRun.id, approvedRun.agentId, approvedRun.triggerMemberId,
          'run.authorized', approvedRun.issueId,
          JSON.stringify({ outcome: 'approved', scopes, workdirPath: approvedRun.workdirPath }), now,
        );
      });
      approvedRun = this.runs.get(approvedRun.workspaceId, approvedRun.id)!;
    }
    const value = await start(approvedRun);
    return { started: true, value };
  }
}
