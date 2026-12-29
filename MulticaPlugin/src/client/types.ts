import type { Issue, Workspace } from '../shared/contracts/index.ts';
import type { MulticaActionName, MulticaActions } from '../shared/contracts/actions.ts';

interface HostCallRequestOptions {
  workspaceId?: string;
  requestId?: string;
  signal?: AbortSignal;
}

export interface HostCall {
  /** Actions in the shared contract infer their payload and result. */
  <A extends MulticaActionName>(action: A, payload: MulticaActions[A]['input'], options?: HostCallRequestOptions): Promise<MulticaActions[A]['result']>;
  <T>(action: string, payload: unknown, options?: HostCallRequestOptions): Promise<T>;
}

export interface LatestRunSummary {
  id: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string | null;
  activity?: string;
  changes?: { files: number; additions: number; deletions: number };
}

export type AttentionGroup = 'needs_you' | 'active' | 'other' | 'closed';

export interface RunOutcome {
  status: 'queued' | 'coalesced' | 'blocked' | 'unavailable' | string;
  runId?: string;
  reason?: string;
  run?: LatestRunSummary;
}

export interface IssueMutationResult {
  issue: IssueView;
  runOutcome?: RunOutcome | null;
  released?: unknown;
}

export interface IssueView extends Issue {
  latestRun?: LatestRunSummary | null;
  position: number;
  stage: number | null;
  labelIds: string[];
  blockedCount: number;
  blockedBy: Array<{ id: string; identifier: string; title: string; status: string }>;
  subscriberIds: string[];
  subIssueCount: number;
  completedSubIssueCount: number;
  /** Present when the list was asked to sort by what needs the user. */
  attentionGroup?: AttentionGroup;
}

export interface AssigneeOption {
  id: string;
  name: string;
  type: 'member' | 'agent' | 'squad';
}

export interface ActivityEntry {
  id: string;
  kind: string;
  createdAt: string;
  text?: string;
  actorType?: string;
  actorId?: string;
  runId?: string;
  status?: string;
  output?: string;
  error?: string;
  data?: string;
}

export interface AttachmentView {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface InboxItemView {
  id: string;
  issueId: string | null;
  identifier: string | null;
  title: string;
  body: string | null;
  details?: Record<string, unknown>;
  type: string;
  severity: 'action_required' | 'attention' | 'info' | string;
  actorType: string | null;
  actorId: string | null;
  read: boolean;
  archived: boolean;
  issueStatus: string | null;
  issuePriority: string | null;
  commentId: string | null;
  createdAt: string;
  updateCount: number;
  unreadCount: number;
  snoozedUntil: string | null;
  updates: number;
}

export interface WorkspaceListResult {
  workspaces: Workspace[];
  currentWorkspaceId: string | null;
  member: { id: string; name: string; role: string } | null;
  locale?: 'followDSH' | 'zh-CN' | 'en';
}
