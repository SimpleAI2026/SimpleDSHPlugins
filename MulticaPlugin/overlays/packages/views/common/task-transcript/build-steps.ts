import type { RunEvent } from '@multica/shared/runtime-protocol';

export interface TraceCallStep {
  kind: 'call';
  seq: number;
  tool: string;
  call?: RunEvent;
  result?: RunEvent;
  startedAt?: string;
  endedAt?: string;
  durationMs?: number;
}

export interface TraceMessageStep {
  kind: 'text' | 'thinking' | 'error' | 'status' | 'usage' | 'unknown';
  seq: number;
  item: RunEvent;
  startedAt?: string;
}

export type TraceStep = TraceCallStep | TraceMessageStep;

export interface TraceGroupRow {
  kind: 'group';
  seq: number;
  tool: string;
  steps: TraceCallStep[];
}

export type TraceRow = TraceStep | TraceGroupRow;

function milliseconds(value: string | undefined): number | undefined {
  const parsed = value ? Date.parse(value) : undefined;
  return parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined;
}

function duration(start?: string, end?: string): number | undefined {
  const from = milliseconds(start);
  const to = milliseconds(end);
  return from === undefined || to === undefined ? undefined : Math.max(0, to - from);
}

export function buildSteps(items: readonly RunEvent[]): TraceStep[] {
  const steps: TraceStep[] = [];
  const open = new Map<string, TraceCallStep[]>();
  for (const item of items) {
    const event = item.event;
    if (event.type === 'tool_use') {
      const step: TraceCallStep = { kind: 'call', seq: item.sequence, tool: event.tool, call: item, startedAt: item.createdAt };
      steps.push(step);
      const queue = open.get(event.callId);
      if (queue) queue.push(step);
      else open.set(event.callId, [step]);
      continue;
    }
    if (event.type === 'tool_result') {
      const pending = open.get(event.callId)?.shift();
      if (pending) {
        pending.result = item;
        pending.endedAt = item.createdAt;
        pending.durationMs = duration(pending.startedAt, item.createdAt);
      } else {
        steps.push({ kind: 'call', seq: item.sequence, tool: event.tool, result: item, startedAt: item.createdAt, endedAt: item.createdAt });
      }
      continue;
    }
    steps.push({
      kind: event.type === 'message' ? 'text' : event.type,
      seq: item.sequence,
      item,
      startedAt: item.createdAt,
    });
  }
  return steps;
}

export function groupSteps(steps: readonly TraceStep[]): TraceRow[] {
  const rows: TraceRow[] = [];
  let group: TraceCallStep[] = [];
  const flush = () => {
    if (group.length >= 3 && group.every((step) => typeof step.call?.event !== 'object' || !('input' in step.call.event && typeof step.call.event.input.command === 'string'))) {
      rows.push({ kind: 'group', seq: group[0]!.seq, tool: group[0]!.tool, steps: group });
    } else {
      rows.push(...group);
    }
    group = [];
  };
  for (const step of steps) {
    if (step.kind === 'call' && (group.length === 0 || group[0]!.tool === step.tool)) {
      group.push(step);
    } else {
      flush();
      if (step.kind === 'call') group.push(step);
      else rows.push(step);
    }
  }
  flush();
  return rows;
}

export function isCallStep(row: TraceRow): row is TraceCallStep {
  return row.kind === 'call';
}

export function isGroupRow(row: TraceRow): row is TraceGroupRow {
  return row.kind === 'group';
}

export function rowCalls(row: TraceRow): TraceCallStep[] {
  if (row.kind === 'group') return row.steps;
  return row.kind === 'call' ? [row] : [];
}
