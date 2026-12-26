import { deriveIssueTitle, isAutoStartIssueStatus, isTerminalIssueStatus, type IssueStatus } from '../../../shared/domain/index.ts';

export class DomainError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly field?: string;
  constructor(code: string, message: string, retryable = false, field?: string) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.field = field;
  }
}

export function resolveIssueTitle(title: string | null | undefined, description?: string | null): string {
  const explicit = title?.trim();
  if (explicit) return explicit;
  const derived = deriveIssueTitle(description);
  if (!derived) throw new DomainError('invalid_issue_title', 'Provide a title or a plain-text description');
  return derived;
}

export function shouldAutoStart(status: IssueStatus, blockedCount: number): boolean {
  return !isTerminalIssueStatus(status) && isAutoStartIssueStatus(status) && blockedCount === 0;
}
