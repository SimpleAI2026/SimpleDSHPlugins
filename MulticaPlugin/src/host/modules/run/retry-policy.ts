const TRANSIENT_FAILURES = new Set(['provider_network', 'provider_timeout', 'runtime_unavailable', 'runtime_recovery']);

export function automaticRetryEligible(input: {
  status: 'completed' | 'failed' | 'cancelled';
  retryable?: boolean;
  automaticRetry?: boolean;
  failureReason: string | null;
  attempt: number;
  processCleanupConfirmed?: boolean;
  workdirMode: 'worktree' | 'in_place';
}): boolean {
  return input.status === 'failed' &&
    input.retryable === true &&
    input.automaticRetry !== false &&
    TRANSIENT_FAILURES.has(input.failureReason ?? '') &&
    input.attempt < 2 &&
    input.processCleanupConfirmed !== false &&
    input.workdirMode === 'worktree';
}
