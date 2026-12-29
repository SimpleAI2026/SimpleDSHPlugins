import { randomUUID } from 'node:crypto';
import { appendOutbox } from '../../db/outbox.ts';
import type { HostDatabase } from '../../db/transaction.ts';
import type { RunView } from './repository.ts';
import type { RunService } from './service.ts';
import { unconfirmedRunIds, workdirBusyReason } from './workdir-sharing.ts';
import { LocalProcessInspector, type ProcessInspector } from '../../agent/process-inspector.ts';

interface SchedulerOptions {
  globalMaxConcurrentRuns: number;
  onClaim: (run: RunView) => Promise<void>;
  tickIntervalMs?: number;
  onError?: (cause: unknown) => void;
  processInspector?: ProcessInspector;
  /** Recorded on claimed Runs so that other Hosts leave them alone. */
  ownerInstanceId?: string;
}

export class RunScheduler {
  private readonly runs: RunService;
  private readonly host: HostDatabase;
  private readonly options: SchedulerOptions;
  private readonly processInspector: ProcessInspector;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly pending = new Set<Promise<void>>();
  private activeTick: Promise<number> | null = null;
  private stopping = false;

  constructor(runs: RunService, host: HostDatabase, options: SchedulerOptions) {
    this.runs = runs;
    this.host = host;
    this.options = options;
    this.processInspector = options.processInspector ?? new LocalProcessInspector();
  }

  /** Marks earlier Runs of a shared directory as cleaned up once their processes are verified dead. */
  private async settleVerifiedCleanup(run: RunView): Promise<boolean> {
    const workspaceId = run.workspaceId;
    const staleIds = this.host.read((db) => unconfirmedRunIds(db, run));
    if (!staleIds.length) return true;
    for (const id of staleIds) {
      const run = this.runs.get(workspaceId, id);
      if (!run) continue;
      const inspection = await this.processInspector.inspect(run);
      if (inspection.state !== 'dead') return false;
    }
    await this.host.write((db) => {
      const update = db.prepare(`UPDATE runs SET process_cleanup_confirmed=1
        WHERE workspace_id=? AND id=? AND process_cleanup_confirmed=0`);
      for (const id of staleIds) update.run(workspaceId, id);
    });
    return true;
  }

  private async claimNext(workspaceId?: string): Promise<RunView | null> {
    if (this.runs.repository().active().length >= this.options.globalMaxConcurrentRuns) return null;
    const candidates = this.runs.repository().queued(workspaceId);
    for (const candidate of candidates) {
      if (!await this.settleVerifiedCleanup(candidate)) continue;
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
        const runtime = db.prepare(`SELECT status,max_concurrent_tasks,capabilities_json FROM runtimes WHERE id=? AND workspace_id=?`).get(fresh.runtimeId, fresh.workspaceId) as { status: string; max_concurrent_tasks: number; capabilities_json: string } | undefined;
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
        if (workdirBusyReason(db, fresh)) return null;
        if (fresh.workdirMode === 'in_place' && currentActive.some((run) => run.workdirMode === 'in_place' && run.workdirPath === fresh.workdirPath)) return null;

        let resolvedSessionId: string | null = null;
        let resolvedContinuity: 'new' | 'resumed' = 'new';
        const isChat = fresh.triggerType === 'chat' && Boolean(fresh.triggerId);
        if (isChat) {
          const unresolvedCleanup = db.prepare(`SELECT id FROM runs WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=?
            AND process_cleanup_confirmed=0 LIMIT 1`).get(fresh.workspaceId, fresh.triggerId!);
          if (unresolvedCleanup) return null;
          const activeSibling = db.prepare(`SELECT id FROM runs WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? AND id<>?
            AND status IN ('dispatched','running') LIMIT 1`).get(fresh.workspaceId, fresh.triggerId!, fresh.id);
          if (activeSibling) return null;
          const earlierQueued = db.prepare(`SELECT id FROM runs WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? AND id<>?
            AND status='queued' AND (created_at < ? OR (created_at = ? AND id < ?)) LIMIT 1`)
            .get(fresh.workspaceId, fresh.triggerId!, fresh.id, fresh.createdAt, fresh.createdAt, fresh.id);
          if (earlierQueued) return null;
          const prevSession = db.prepare(`SELECT provider_session_id AS sid FROM runs
            WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? AND id<>?
              AND provider_session_id IS NOT NULL AND provider_session_id<>'' AND status IN ('completed','failed','cancelled')
            ORDER BY created_at DESC,id DESC LIMIT 1`).get(fresh.workspaceId, fresh.triggerId!, fresh.id) as { sid: string } | undefined;
          let canResume = false;
          try { canResume = (JSON.parse(runtime.capabilities_json || '{}') as { resume?: unknown }).resume === true; } catch { canResume = false; }
          if (prevSession?.sid && canResume) { resolvedSessionId = prevSession.sid; resolvedContinuity = 'resumed'; }
        }

        // A follow-up continues the session its source ended with, which is only known once the source is done.
        const isFollowUp = fresh.triggerType === 'follow_up' && Boolean(fresh.retryOf);
        if (isFollowUp) {
          const source = this.runs.get(fresh.workspaceId, fresh.retryOf!);
          let canResume = false;
          try { canResume = (JSON.parse(runtime.capabilities_json || '{}') as { resume?: unknown }).resume === true; } catch { canResume = false; }
          const sessionId = source?.providerSessionId ?? fresh.providerSessionId;
          if (sessionId && canResume && source?.runtimeId === fresh.runtimeId) { resolvedSessionId = sessionId; resolvedContinuity = 'resumed'; }
        }

        const lease = randomUUID();
        const result = isChat || isFollowUp
          ? db.prepare(`UPDATE runs SET status='dispatched',lease=?,provider_session_id=?,continuity=?,revision=revision+1,updated_at=? WHERE id=? AND workspace_id=? AND status='queued'`)
            .run(lease, resolvedSessionId, resolvedContinuity, now, fresh.id, fresh.workspaceId)
          : db.prepare(`UPDATE runs SET status='dispatched',lease=?,revision=revision+1,updated_at=? WHERE id=? AND workspace_id=? AND status='queued'`)
            .run(lease, now, fresh.id, fresh.workspaceId);
        if (result.changes !== 1) return null;
        db.prepare('UPDATE runs SET owner_instance_id=? WHERE id=?').run(this.options.ownerInstanceId ?? null, fresh.id);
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
