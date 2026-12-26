import { randomUUID } from 'node:crypto';
import { appendOutbox } from '../../db/outbox.ts';
import type { HostDatabase } from '../../db/transaction.ts';
import type { RunView } from './repository.ts';
import type { RunService } from './service.ts';

interface SchedulerOptions {
  globalMaxConcurrentRuns: number;
  onClaim: (run: RunView) => Promise<void>;
  tickIntervalMs?: number;
  onError?: (cause: unknown) => void;
}

export class RunScheduler {
  private readonly runs: RunService;
  private readonly host: HostDatabase;
  private readonly options: SchedulerOptions;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly pending = new Set<Promise<void>>();
  private activeTick: Promise<number> | null = null;
  private stopping = false;

  constructor(runs: RunService, host: HostDatabase, options: SchedulerOptions) {
    this.runs = runs;
    this.host = host;
    this.options = options;
  }

  private async claimNext(workspaceId?: string): Promise<RunView | null> {
    if (this.runs.repository().active().length >= this.options.globalMaxConcurrentRuns) return null;
    const candidates = this.runs.repository().queued(workspaceId);
    for (const candidate of candidates) {
      const claimed = await this.host.write((db) => {
        const fresh = this.runs.get(candidate.workspaceId, candidate.id);
        if (!fresh || fresh.status !== 'queued') return null;
        const now = new Date().toISOString();
        if (fresh.issueId) {
          const issue = db.prepare(`SELECT status,(SELECT count(*) FROM issue_relations r
            JOIN issues blocker ON blocker.id=r.source_issue_id
            WHERE r.target_issue_id=issues.id AND r.type='blocked_by' AND blocker.status NOT IN ('done','cancelled')) AS blocked_count
            FROM issues WHERE id=? AND workspace_id=?`).get(fresh.issueId, fresh.workspaceId) as { status: string; blocked_count: number } | undefined;
          if (issue && (issue.status === 'done' || issue.status === 'cancelled' || issue.blocked_count > 0)) {
            db.prepare(`UPDATE runs SET status='cancelled',completed_at=?,lease=NULL,revision=revision+1,updated_at=? WHERE id=? AND workspace_id=? AND status='queued'`)
              .run(now, now, fresh.id, fresh.workspaceId);
            appendOutbox(db, {
              workspaceId: fresh.workspaceId,
              type: 'run.status',
              entityId: fresh.id,
              entityVersion: fresh.revision + 1,
              occurredAt: now,
              payload: { from: 'queued', to: 'cancelled', reason: issue.status === 'done' || issue.status === 'cancelled' ? 'issue_terminal' : 'issue_blocked' },
            });
            return null;
          }
        }
        const runtime = db.prepare(`SELECT status,max_concurrent_tasks FROM runtimes WHERE id=? AND workspace_id=?`).get(fresh.runtimeId, fresh.workspaceId) as { status: string; max_concurrent_tasks: number } | undefined;
        if (!runtime || runtime.status !== 'online') return null;
        const agent = db.prepare('SELECT max_concurrent_tasks FROM agents WHERE id=? AND workspace_id=? AND archived_at IS NULL').get(fresh.agentId, fresh.workspaceId) as { max_concurrent_tasks: number } | undefined;
        if (!agent) return null;
        const currentActive = this.runs.repository().active();
        if (currentActive.length >= this.options.globalMaxConcurrentRuns) return null;
        if (currentActive.filter((run) => run.runtimeId === fresh.runtimeId).length >= runtime.max_concurrent_tasks) return null;
        if (currentActive.filter((run) => run.agentId === fresh.agentId).length >= agent.max_concurrent_tasks) return null;
        if (fresh.retryOf) {
          const parent = this.runs.get(fresh.workspaceId, fresh.retryOf);
          if (parent && ['queued', 'dispatched', 'running'].includes(parent.status)) return null;
        }
        if (fresh.workdirMode === 'in_place' && currentActive.some((run) => run.workdirMode === 'in_place' && run.workdirPath === fresh.workdirPath)) return null;
        const lease = randomUUID();
        const result = db.prepare(`UPDATE runs SET status='dispatched',lease=?,revision=revision+1,updated_at=? WHERE id=? AND workspace_id=? AND status='queued'`)
          .run(lease, now, fresh.id, fresh.workspaceId);
        if (result.changes !== 1) return null;
        appendOutbox(db, {
          workspaceId: fresh.workspaceId,
          type: 'run.status',
          entityId: fresh.id,
          entityVersion: fresh.revision + 1,
          occurredAt: now,
          payload: { from: 'queued', to: 'dispatched', lease },
        });
        return this.runs.get(fresh.workspaceId, fresh.id);
      });
      if (claimed) return claimed;
    }
    return null;
  }

  private track(run: RunView): void {
    const pending = Promise.resolve()
      .then(() => this.options.onClaim(run))
      .catch(async (cause) => {
        await this.runs.finalize(run.workspaceId, run.id, {
          status: 'failed',
          error: cause instanceof Error ? cause.message : String(cause),
          failureReason: 'process_failure',
          retryable: false,
          processCleanupConfirmed: true,
        });
      });
    this.pending.add(pending);
    void pending.then(
      () => this.pending.delete(pending),
      (cause) => {
        this.pending.delete(pending);
        this.options.onError?.(cause);
      },
    );
  }

  private async performTick(workspaceId?: string): Promise<number> {
    let claimed = 0;
    while (!this.stopping) {
      const run = await this.claimNext(workspaceId);
      if (!run) break;
      claimed += 1;
      this.track(run);
    }
    return claimed;
  }

  tick(workspaceId?: string): Promise<number> {
    if (this.stopping || this.activeTick) return Promise.resolve(0);
    const ticking = this.performTick(workspaceId);
    this.activeTick = ticking;
    void ticking.then(
      () => { if (this.activeTick === ticking) this.activeTick = null; },
      (cause) => {
        if (this.activeTick === ticking) this.activeTick = null;
        this.options.onError?.(cause);
      },
    );
    return ticking;
  }

  start(workspaceId?: string): void {
    if (this.timer) return;
    this.stopping = false;
    void this.tick(workspaceId).catch(() => undefined);
    this.timer = setInterval(() => {
      void this.tick(workspaceId).catch(() => undefined);
    }, this.options.tickIntervalMs ?? 100);
  }

  async stopClaiming(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    try {
      await this.activeTick;
    } finally {
      this.activeTick = null;
    }
  }

  async stop(): Promise<void> {
    await this.stopClaiming();
    await this.idle();
  }

  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }
}
