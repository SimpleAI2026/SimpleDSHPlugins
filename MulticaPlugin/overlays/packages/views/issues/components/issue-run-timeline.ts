import type { Run } from '@multica/shared/contracts';
import type { TokenUsage } from '@multica/shared/runtime-protocol';

export interface RunRecord extends Run {
  triggerType: string;
  workdirPath: string;
  branch: string | null;
  permissionMode: string;
  continuity: 'new' | 'resumed' | 'fresh-fallback' | null;
  output: string | null;
  error: string | null;
  usage: Record<string, TokenUsage>;
  revision: number;
  startedAt: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  effectiveModel?: string | null;
  effectiveReasoningEffort?: string | null;
  issueIdentifier?: string | null;
}

export interface TimelineRun {
  task: RunRecord;
  startMs: number;
  endMs: number;
  active: boolean;
  durationMs: number | null;
}

export interface RunTimeline {
  runs: TimelineRun[];
  activeCount: number;
  failedCount: number;
  cancelledCount: number;
  inputTokens: number;
  outputTokens: number;
}

function time(value: string | null): number {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toTimelineRun(task: RunRecord, nowMs: number): TimelineRun {
  const active = ['queued', 'dispatched', 'running'].includes(task.status);
  const startMs = time(task.startedAt ?? task.createdAt);
  const endMs = active ? Math.max(startMs, nowMs) : Math.max(startMs, time(task.completedAt ?? task.createdAt));
  return {
    task,
    startMs,
    endMs,
    active,
    durationMs: active ? null : Math.max(0, endMs - startMs),
  };
}

export function buildRunTimeline(tasks: readonly RunRecord[], nowMs: number): RunTimeline {
  const runs = tasks.map((task) => toTimelineRun(task, nowMs)).toSorted((a, b) => a.startMs - b.startMs || a.task.id.localeCompare(b.task.id));
  let inputTokens = 0;
  let outputTokens = 0;
  for (const run of tasks) {
    for (const usage of Object.values(run.usage)) {
      inputTokens += usage.inputTokens ?? 0;
      outputTokens += usage.outputTokens ?? 0;
    }
  }
  return {
    runs,
    activeCount: runs.filter((run) => run.active).length,
    failedCount: runs.filter((run) => run.task.status === 'failed').length,
    cancelledCount: runs.filter((run) => run.task.status === 'cancelled').length,
    inputTokens,
    outputTokens,
  };
}

export function formatRunDuration(milliseconds: number | null): string {
  if (milliseconds === null) return '—';
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
