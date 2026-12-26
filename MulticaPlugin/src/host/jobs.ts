import type { Context } from '@deepseek-ai/cordis';
import type { JobRegistry } from '@deepseek-ai/dsh-jobs';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { isTerminalRunStatus } from '../shared/domain/index.ts';
import type { RunService } from './modules/run/service.ts';

declare module '@deepseek-ai/dsh-jobs/types' {
  interface JobKindMap {
    'multica-run': 'multica-run';
  }
}

export class JobProjectionService {
  private readonly ctx: Context;
  private readonly runs: RunService;
  private readonly pollMs: number;
  private readonly projections = new Map<string, string>();
  private stopped = false;

  constructor(ctx: Context, runs: RunService, options: { pollMs?: number } = {}) {
    this.ctx = ctx;
    this.runs = runs;
    this.pollMs = options.pollMs ?? 100;
  }

  private registry(): JobRegistry | undefined {
    return (this.ctx.get('jobs') as unknown as JobRegistry | undefined) ?? (this.ctx as unknown as { jobs?: JobRegistry }).jobs;
  }

  project(workspaceId: string, runId: string, exec: ToolRunContext): string | null {
    if (this.stopped) return null;
    const existing = this.projections.get(runId);
    if (existing) return existing;
    const jobs = this.registry();
    if (!jobs || typeof jobs.start !== 'function') return null;
    try {
      const jobId = jobs.start({
        kind: 'multica-run',
        label: `Multica Run · ${runId.slice(0, 8)}`,
        ...(exec.agent?.id ? { owner: exec.agent.id } : {}),
        toolCall: { callId: exec.callId, rootCallId: exec.rootCallId ?? exec.callId },
        run: (job) => {
          job.append('Multica Run queued in SQLite');
          let cancelled = false;
          const done = (async () => {
            try {
              while (!this.stopped) {
                const run = this.runs.get(workspaceId, runId);
                if (!run) return { status: 'failed' as const, detail: 'Multica Run is missing' };
                job.updateProgress(run.status);
                if (isTerminalRunStatus(run.status)) {
                  job.append(`Multica Run ${run.status}`);
                  return {
                    status: run.status === 'completed' ? 'completed' as const : run.status === 'cancelled' ? 'killed' as const : 'failed' as const,
                    detail: run.error ?? run.failureReason ?? run.status,
                  };
                }
                await new Promise<void>((resolve) => setTimeout(resolve, this.pollMs));
              }
              return { status: 'killed' as const, detail: 'Job projection stopped; Multica Run remains in SQLite' };
            } catch (cause) {
              return { status: 'failed' as const, detail: cause instanceof Error ? cause.message : String(cause) };
            }
          })().finally(() => { this.projections.delete(runId); });
          return {
            cancel: (reason?: string) => {
              if (cancelled) return;
              cancelled = true;
              void this.runs.cancel(workspaceId, runId).catch((cause) => {
                job.append(`Run cancellation failed: ${cause instanceof Error ? cause.message : String(cause)}`);
              });
              if (reason) job.updateProgress(`Cancelling: ${reason}`);
            },
            done,
          };
        },
      });
      this.projections.set(runId, jobId);
      return jobId;
    } catch {
      return null;
    }
  }

  stop(): void {
    this.stopped = true;
  }
}
