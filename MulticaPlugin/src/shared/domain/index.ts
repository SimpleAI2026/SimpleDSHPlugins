import { z } from 'zod';

export const ISSUE_STATUSES = [
  'backlog',
  'todo',
  'in_progress',
  'in_review',
  'blocked',
  'done',
  'cancelled',
] as const;
export const ISSUE_PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none'] as const;
export const RUN_STATUSES = ['queued', 'dispatched', 'running', 'completed', 'failed', 'cancelled'] as const;

export const issueStatusSchema = z.enum(ISSUE_STATUSES);
export const issuePrioritySchema = z.enum(ISSUE_PRIORITIES);
export const runStatusSchema = z.enum(RUN_STATUSES);

export type IssueStatus = z.infer<typeof issueStatusSchema>;
export type IssuePriority = z.infer<typeof issuePrioritySchema>;
export type RunStatus = z.infer<typeof runStatusSchema>;

export function isTerminalIssueStatus(status: IssueStatus): boolean {
  return status === 'done' || status === 'cancelled';
}

export function isAutoStartIssueStatus(status: IssueStatus): boolean {
  return status === 'backlog' || status === 'todo';
}

export function isTerminalRunStatus(status: RunStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

const RUN_TRANSITIONS: Readonly<Record<RunStatus, readonly RunStatus[]>> = {
  queued: ['dispatched', 'cancelled'],
  dispatched: ['queued', 'running', 'failed', 'cancelled'],
  running: ['completed', 'failed', 'cancelled'],
  completed: [],
  failed: [],
  cancelled: [],
};

export function canTransitionRun(from: RunStatus, to: RunStatus): boolean {
  return RUN_TRANSITIONS[from].includes(to);
}

export function deriveIssueTitle(description: string | null | undefined, maxLength = 120): string | null {
  if (!description) return null;
  const plain = description
    .replaceAll(/```[\s\S]*?```/g, ' ')
    .replaceAll(/`[^`]*`/g, ' ')
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/^[#\s>*+-]+/gm, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  if (!plain) return null;
  const firstSentence = plain.match(/^(.+?[.!?。！？])(?:\s|$)/u)?.[1] ?? plain;
  const characters = [...firstSentence];
  if (characters.length <= maxLength) return firstSentence;
  return `${characters.slice(0, Math.max(1, maxLength - 1)).join('').trimEnd()}…`;
}
