import { isTerminalIssueStatus, type IssueStatus } from '@multica/shared/domain';

export function hasOpenBlockers(statuses: readonly IssueStatus[]): boolean {
  return statuses.some((status) => !isTerminalIssueStatus(status));
}
