// DSH conversation waits only. Media provider requests and polling have separate budgets.
export const NOVEL_SESSION_WAIT_MINUTES = 30;
export const COLLABORATION_SESSION_WAIT_MINUTES = 10;
export const NOVEL_SESSION_WAIT_MS = NOVEL_SESSION_WAIT_MINUTES * 60_000;
export const COLLABORATION_SESSION_WAIT_MS = COLLABORATION_SESSION_WAIT_MINUTES * 60_000;

/** DSH throws this code rather than returning `reason: timeout` if no session state arrived before the deadline. */
export function isDshSessionWaitDeadline(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'session/wait-timeout';
}
