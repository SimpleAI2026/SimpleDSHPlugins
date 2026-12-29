import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { canTransitionRun, isTerminalIssueStatus, isTerminalRunStatus, type IssueStatus, type RunStatus } from '../../../shared/domain/index.ts';
import { type ProviderId, type ProviderResult, type TokenUsage } from '../../../shared/runtime-protocol/index.ts';
import { normalizeProviderEvent } from '../../agent/normalize.ts';
import { resolveWorkdirMode } from './workdir-resolution.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, RevisionConflictError, withIdempotency, withTransaction } from '../../db/transaction.ts';
import type { WorkspaceService } from '../workspace/service.ts';
import type { IssueService, DispatchHookInput } from '../issue/service.ts';
import type { InboxService } from '../inbox/service.ts';
import type { CommentService } from '../issue/comment-service.ts';
import { DomainError } from '../issue/rules.ts';
import { RunRepository, type RunView } from './repository.ts';
import type { ReviewNote, RequestChangesResult, RunDto } from '../../../shared/contracts/actions.ts';
import { reopenFromReview, updateIssueStatus } from './issue-status.ts';
import { humanFeedbackSinceDelivery, reviewComment, reviewPrompt, taskHeader } from './prompts.ts';
import type { OwnerState } from './ownership.ts';
import { workdirBusyReason } from './workdir-sharing.ts';
import { settleRun, type RunSettlement } from './settlement.ts';

interface RunServiceOptions {
  workspaces: WorkspaceService;
  issues: IssueService;
  inbox: InboxService;
  comments: CommentService;
  defaultWorkdir: (workspaceId: string, issueId: string | null, projectId: string | null) => string | null;
  allowInPlace: boolean;
  isolatedAutonomy: boolean;
  interrupt?: (run: RunView) => Promise<{ confirmed: boolean; error?: string } | void>;
  steer?: (run: RunView, guidance: string) => Promise<{ accepted: boolean; receipt?: string }>;
  processAlive?: (run: RunView) => boolean;
  /** Which Host runs an active Run. Without it every Run is treated as this Host's own. */
  ownerState?: (run: RunView) => Promise<OwnerState>;
}

export interface RunAuthorization {
  fresh?: boolean;
  authorized?: boolean;
  inPlaceAuthorized?: boolean;
  squadId?: string | null;
  allowConcurrent?: boolean;
  requestId?: string;
  workdir?: 'reuse' | 'new';
}

export interface ChatSendInput {
  agentId: string;
  conversationId: string;
  text: string;
  authorized?: boolean;
  inPlaceAuthorized?: boolean;
}

export type ChatSendResult =
  | { status: 'queued'; runId: string; conversationId: string; run: RunView }
  | { status: 'blocked'; reason: string };

export interface RequestChanges {
  issueId: string;
  sourceRunId: string;
  feedback: string;
  notes: ReviewNote[];
  authorized?: boolean;
  inPlaceAuthorized?: boolean;
}

interface InsertRunInput {
  workspaceId: string;
  issueId: string | null;
  agentId: string;
  runtimeId: string;
  squadId?: string | null;
  triggerType: string;
  triggerId?: string | null;
  triggerMemberId?: string | null;
  prompt: string;
  attempt?: number;
  retryOf?: string | null;
  providerSessionId?: string | null;
  continuity?: 'new' | 'resumed' | 'fresh-fallback';
  workdirMode?: 'worktree' | 'in_place';
  workdirPath: string;
  permissionMode: string;
  model?: string | null;
  reasoningEffort?: string | null;
  modelSnapshotSource?: 'agent' | 'legacy-unknown';
  authorizedAt?: string | null;
  workdirPolicy?: 'reuse' | 'new';
  authorization?: {
    autonomy: boolean;
    inPlace: boolean;
  };
}

export class RunService {
  private readonly host: HostDatabase;
  private readonly options: RunServiceOptions;
  constructor(host: HostDatabase, options: RunServiceOptions) {
    this.host = host;
    this.options = options;
  }

  repository(): RunRepository {
    return new RunRepository(this.host.db);
  }

  get(workspaceId: string, id: string) {
    return this.repository().get(workspaceId, id);
  }

  list(workspaceId: string, filter: Parameters<RunRepository['list']>[1] = {}) {
    return this.repository().list(workspaceId, filter)
      .map((run) => run.status === 'queued' ? { ...run, queueReason: this.queueReason(run) } : run);
  }

  private queueReason(run: RunView): RunDto['queueReason'] {
    const parent = run.retryOf ? this.get(run.workspaceId, run.retryOf) : null;
    if (parent && !isTerminalRunStatus(parent.status)) return 'waiting_previous';
    return workdirBusyReason(this.host.db, run);
  }

  events(workspaceId: string, runId: string, afterSequence = 0, limit = 500) {
    if (!this.get(workspaceId, runId)) throw new DomainError('run_not_found', 'Run not found');
    return this.repository().events(workspaceId, runId, afterSequence, limit);
  }

  sendChat(workspaceId: string, input: ChatSendInput, options: { requestId: string }): ChatSendResult {
    if (this.host.inTransaction) return this.sendChatNow(workspaceId, input, options.requestId);
    return withTransaction(this.host.db, () => this.sendChatNow(workspaceId, input, options.requestId));
  }

  private sendChatNow(workspaceId: string, input: ChatSendInput, requestId: string): ChatSendResult {
    const agent = this.host.db.prepare(`SELECT id,runtime_id,workdir_mode,workdir_auto,workdir_path,permission_mode,model,reasoning_effort FROM agents
      WHERE id=? AND workspace_id=? AND archived_at IS NULL`).get(input.agentId, workspaceId) as {
      id: string;
      runtime_id: string | null;
      workdir_mode: 'worktree' | 'in_place';
      workdir_auto: number;
      workdir_path: string | null;
      permission_mode: string;
      model: string | null;
      reasoning_effort: string | null;
    } | undefined;
    if (!agent) return { status: 'blocked', reason: 'agent_unavailable' };

    // Stays `auto` in blocked audits until the mode of this Run has been resolved.
    let auditedMode: string = agent.workdir_auto ? 'auto' : agent.workdir_mode;
    const auditBlocked = (reason: string, workdirPath: string | null): ChatSendResult => {
      this.auditAuthorization(workspaceId, null, agent.id, null, {
        outcome: 'blocked',
        reason,
        permissionMode: agent.permission_mode,
        workdirMode: auditedMode,
        workdirPath,
      });
      return { status: 'blocked', reason };
    };

    if (!agent.runtime_id) return auditBlocked('runtime_unavailable', agent.workdir_path);
    const runtime = this.host.db.prepare('SELECT id FROM runtimes WHERE id=? AND workspace_id=?').get(agent.runtime_id, workspaceId);
    if (!runtime) return auditBlocked('runtime_unavailable', agent.workdir_path);

    const workdirPath = agent.workdir_path ?? this.options.defaultWorkdir(workspaceId, null, null);
    if (!workdirPath) return auditBlocked('local_directory_required', null);

    const firstTurn = this.host.db.prepare(`SELECT agent_id,runtime_id FROM runs
      WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? ORDER BY created_at ASC,id ASC LIMIT 1`)
      .get(workspaceId, input.conversationId) as { agent_id: string; runtime_id: string } | undefined;
    if (firstTurn && (firstTurn.agent_id !== agent.id || firstTurn.runtime_id !== agent.runtime_id)) {
      return auditBlocked('conversation_target_mismatch', workdirPath);
    }

    const resolution = resolveWorkdirMode(this.host, workspaceId, agent, workdirPath, input.conversationId);
    if ('blocked' in resolution) return auditBlocked(resolution.blocked, workdirPath);
    const workdirMode = resolution.mode;
    auditedMode = workdirMode;

    const needsAutonomy = agent.permission_mode === 'isolated-autonomous';
    const needsInPlace = workdirMode === 'in_place';
    if (needsInPlace && !this.options.allowInPlace) return auditBlocked('in_place_disabled', workdirPath);
    if ((needsInPlace && !input.inPlaceAuthorized) ||
        (needsAutonomy && !this.options.isolatedAutonomy && !input.authorized)) {
      const reason = needsInPlace ? 'in_place_confirmation_required' : 'permission_confirmation_required';
      return auditBlocked(reason, workdirPath);
    }

    return withIdempotency(this.host.db, { workspaceId, requestId, action: 'chat.send' }, (): ChatSendResult => {
      const now = new Date().toISOString();
      const run = this.insertRun({
        workspaceId,
        issueId: null,
        agentId: agent.id,
        runtimeId: agent.runtime_id!,
        squadId: null,
        triggerType: 'chat',
        triggerId: input.conversationId,
        triggerMemberId: this.options.workspaces.localMember(workspaceId)?.id ?? null,
        prompt: input.text,
        attempt: 1,
        retryOf: null,
        providerSessionId: null,
        continuity: 'new',
        workdirMode,
        workdirPath,
        permissionMode: agent.permission_mode,
        model: agent.model ?? null,
        reasoningEffort: agent.reasoning_effort ?? null,
        modelSnapshotSource: 'agent',
        authorizedAt: input.authorized || input.inPlaceAuthorized || (needsAutonomy && this.options.isolatedAutonomy) ? now : null,
        authorization: {
          autonomy: needsAutonomy && (this.options.isolatedAutonomy || input.authorized === true),
          inPlace: needsInPlace && input.inPlaceAuthorized === true,
        },
      });
      return { status: 'queued', runId: run.id, conversationId: input.conversationId, run };
    });
  }

  chatHistory(workspaceId: string, input: { conversationId: string; runLimit?: number }) {
    return this.host.read(() => {
      const runs = this.repository().chatRuns(workspaceId, input.conversationId, input.runLimit ?? 50);
      const eventsByRun: Record<string, { events: ReturnType<RunService['events']>; omittedEvents: number }> = {};
      for (const run of runs) {
        const events = this.repository().events(workspaceId, run.id, 0, 500);
        const total = Number((this.host.db.prepare('SELECT count(*) AS count FROM run_events WHERE workspace_id=? AND run_id=?')
          .get(workspaceId, run.id) as { count: number }).count);
        eventsByRun[run.id] = { events, omittedEvents: Math.max(0, total - events.length) };
      }
      return { conversationId: input.conversationId, runs, eventsByRun };
    });
  }

  chatThreads(workspaceId: string, input: { agentId?: string; runtimeId?: string; limit?: number }) {
    return this.host.read(() => ({ threads: this.repository().chatThreads(workspaceId, input) }));
  }

  dispatch(input: DispatchHookInput & RunAuthorization) {
    if (this.host.inTransaction) return this.dispatchNow(input);
    return withTransaction(this.host.db, () => this.dispatchNow(input));
  }

  private dispatchNow(input: DispatchHookInput & RunAuthorization) {
    const wake = input.triggerType === 'comment_wake';
    if (input.issueId && (input.triggerType === 'manual' || wake)) {
      const issue = this.options.issues.repository().get(input.workspaceId, input.issueId);
      if (!issue) return { status: 'blocked', reason: 'issue_not_found' };
      if (issue.assigneeType !== input.assigneeType || issue.assigneeId !== input.assigneeId) return { status: 'blocked', reason: 'assignee_mismatch' };
      if (isTerminalIssueStatus(issue.status) || issue.blockedCount > 0) return { status: 'blocked', reason: 'status_or_dependencies' };
    }
    let agentId = input.assigneeId;
    let squadId: string | null = input.squadId ?? null;
    if (input.assigneeType === 'squad') {
      squadId = input.assigneeId;
      const squad = this.host.db.prepare(`SELECT leader_agent_id FROM squads WHERE id=? AND workspace_id=? AND archived_at IS NULL
        AND EXISTS (SELECT 1 FROM agents WHERE id=squads.leader_agent_id AND archived_at IS NULL)
        AND EXISTS (SELECT 1 FROM runtimes WHERE id=(SELECT runtime_id FROM agents WHERE id=squads.leader_agent_id) AND status='online')`)
        .get(squadId, input.workspaceId) as { leader_agent_id: string } | undefined;
      if (!squad) return { status: 'blocked', reason: 'squad_leader_unavailable' };
      agentId = squad.leader_agent_id;
    }
    const agent = this.host.db.prepare(`SELECT id,runtime_id,workdir_mode,workdir_auto,workdir_path,permission_mode,model,reasoning_effort FROM agents
      WHERE id=? AND workspace_id=? AND archived_at IS NULL`).get(agentId, input.workspaceId) as {
        id: string;
        runtime_id: string | null;
        workdir_mode: 'worktree' | 'in_place';
        workdir_auto: number;
        workdir_path: string | null;
        permission_mode: string;
        model: string | null;
        reasoning_effort: string | null;
      } | undefined;
    if (!agent) return { status: 'blocked', reason: 'agent_unavailable' };
    if (!agent.runtime_id) return { status: 'blocked', reason: 'runtime_unavailable' };
    if (input.issueId && !input.allowConcurrent && !wake) {
      const existing = this.repository().activeForIssue(input.workspaceId, input.issueId).find((run) => run.agentId === agentId);
      if (existing) return { status: 'coalesced', runId: existing.id, reason: 'active_run_exists' };
    }
    const issue = input.issueId ? this.options.issues.repository().byId(input.workspaceId, input.issueId) : null;
    const project = issue?.projectId ? this.host.db.prepare('SELECT local_root FROM projects WHERE id=? AND workspace_id=?').get(issue.projectId, input.workspaceId) as { local_root: string | null } | undefined : undefined;
    const workdirPath = project?.local_root ?? agent.workdir_path ?? this.options.defaultWorkdir(input.workspaceId, input.issueId, issue?.projectId ?? null);
    if (!workdirPath) return { status: 'blocked', reason: 'local_directory_required' };
    const resolution = resolveWorkdirMode(this.host, input.workspaceId, agent, workdirPath);
    if ('blocked' in resolution) {
      this.auditAuthorization(input.workspaceId, null, agentId, input.issueId, {
        outcome: 'blocked',
        reason: resolution.blocked,
        permissionMode: agent.permission_mode,
        workdirMode: 'auto',
        workdirPath,
      });
      return { status: 'blocked', reason: resolution.blocked };
    }
    const workdirMode = resolution.mode;
    const needsAutonomy = agent.permission_mode === 'isolated-autonomous';
    const needsInPlace = workdirMode === 'in_place';
    if (needsInPlace && !this.options.allowInPlace) {
      this.auditAuthorization(input.workspaceId, null, agentId, input.issueId, {
        outcome: 'blocked',
        reason: 'in_place_disabled',
        permissionMode: agent.permission_mode,
        workdirMode,
        workdirPath,
      });
      return { status: 'blocked', reason: 'in_place_disabled' };
    }
    if ((needsInPlace && !input.inPlaceAuthorized) ||
        (needsAutonomy && !this.options.isolatedAutonomy && !input.authorized)) {
      const reason = needsInPlace ? 'in_place_confirmation_required' : 'permission_confirmation_required';
      this.auditAuthorization(input.workspaceId, null, agentId, input.issueId, {
        outcome: 'blocked',
        reason,
        permissionMode: agent.permission_mode,
        workdirMode,
        workdirPath,
      });
      return { status: 'blocked', reason };
    }
    const now = new Date().toISOString();
    // A comment for a busy agent waits behind its current work instead of being swallowed by it.
    const busy = wake ? this.repository().activeForIssue(input.workspaceId, input.issueId!).filter((run) => run.agentId === agentId).at(-1) : undefined;
    const session = wake && !busy ? this.resumableSession(input.workspaceId, input.issueId!, agentId, agent.runtime_id) : null;
    const run = this.insertRun({
      workspaceId: input.workspaceId,
      issueId: input.issueId,
      agentId,
      runtimeId: agent.runtime_id,
      squadId,
      triggerType: busy ? 'follow_up' : input.triggerType,
      retryOf: busy?.id ?? null,
      providerSessionId: session,
      continuity: session ? 'resumed' : 'new',
      triggerId: input.triggerId ?? null,
      triggerMemberId: this.options.workspaces.localMember(input.workspaceId)?.id ?? null,
      prompt: wake && !busy ? this.wakePrompt(input) : this.promptWithFeedback(input),
      workdirMode,
      workdirPath,
      permissionMode: agent.permission_mode,
      model: agent.model ?? null,
      reasoningEffort: agent.reasoning_effort ?? null,
      modelSnapshotSource: 'agent',
      workdirPolicy: input.workdir,
      authorizedAt: input.authorized || input.inPlaceAuthorized || (needsAutonomy && this.options.isolatedAutonomy) ? now : null,
      authorization: {
        autonomy: needsAutonomy && (this.options.isolatedAutonomy || input.authorized === true),
        inPlace: needsInPlace && input.inPlaceAuthorized === true,
      },
    });
    // Work on a delivered issue puts it back in progress until the Run settles.
    if (wake) reopenFromReview(this.issueStatusDeps(), input.workspaceId, input.issueId!, run.id, run.triggerMemberId, now);
    return { status: 'queued', runId: run.id, run };
  }

  /** The latest session of this Agent on the Issue, when the Runtime it would run on can resume it. */
  private resumableSession(workspaceId: string, issueId: string, agentId: string, runtimeId: string): string | null {
    const runtime = this.host.db.prepare('SELECT capabilities_json FROM runtimes WHERE id=? AND workspace_id=?').get(runtimeId, workspaceId) as { capabilities_json: string } | undefined;
    try { if ((JSON.parse(runtime?.capabilities_json || '{}') as { resume?: unknown }).resume !== true) return null; } catch { return null; }
    const last = this.host.db.prepare(`SELECT provider_session_id AS sid FROM runs WHERE workspace_id=? AND issue_id=? AND agent_id=? AND runtime_id=?
      AND provider_session_id IS NOT NULL AND provider_session_id<>'' ORDER BY created_at DESC,id DESC LIMIT 1`)
      .get(workspaceId, issueId, agentId, runtimeId) as { sid: string } | undefined;
    return last?.sid ?? null;
  }

  private wakePrompt(input: DispatchHookInput): string {
    const issue = this.options.issues.repository().byId(input.workspaceId, input.issueId)!;
    return `${taskHeader(issue)}\n\nNew comment from the user:\n\n${input.prompt}`.slice(0, 65536);
  }

  private insertRun(input: InsertRunInput): RunView {
    const id = randomUUID();
    const latest = this.host.db.prepare('SELECT created_at FROM runs WHERE workspace_id=? ORDER BY created_at DESC LIMIT 1').get(input.workspaceId) as { created_at: string } | undefined;
    const now = new Date(Math.max(Date.now(), latest ? Date.parse(latest.created_at) + 1 : Date.now())).toISOString();
    const columns = ['id','workspace_id','issue_id','agent_id','runtime_id','squad_id','status','trigger_type','trigger_id','trigger_member_id','prompt',
      'attempt','retry_of','provider_session_id','continuity','workdir_mode','workdir_path','permission_mode','authorized_at','created_at','updated_at',
      'model','reasoning_effort','model_snapshot_source','workdir_policy'];
    const placeholders = columns.map((column) => column === 'status' ? "'queued'" : '?').join(',');
    this.host.db.prepare(`INSERT INTO runs (${columns.join(',')}) VALUES (${placeholders})`).run(
      id, input.workspaceId, input.issueId, input.agentId, input.runtimeId, input.squadId ?? null,
      input.triggerType, input.triggerId ?? null, input.triggerMemberId ?? null, input.prompt,
      input.attempt ?? 1, input.retryOf ?? null, input.providerSessionId ?? null, input.continuity ?? 'new',
      input.workdirMode ?? 'worktree', input.workdirPath, input.permissionMode, input.authorizedAt ?? null, now, now,
      input.model ?? null, input.reasoningEffort ?? null, input.modelSnapshotSource ?? 'agent', input.workdirPolicy ?? 'reuse',
    );
    appendOutbox(this.host.db, { workspaceId: input.workspaceId, type: 'run.queued', entityId: id, entityVersion: 1, occurredAt: now, payload: { issueId: input.issueId, agentId: input.agentId, runtimeId: input.runtimeId } });
    if (input.issueId) {
      this.host.db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
        VALUES (?,?,?,'agent',?,'run.queued',?,?)`).run(randomUUID(), input.workspaceId, input.issueId, input.agentId, JSON.stringify({ runId: id, attempt: input.attempt ?? 1 }), now);
    }
    if (input.authorizedAt) {
      this.auditAuthorization(input.workspaceId, id, input.agentId, input.issueId, {
        outcome: 'approved',
        permissionMode: input.permissionMode,
        workdirMode: input.workdirMode ?? 'worktree',
        workdirPath: input.workdirPath,
        autonomy: input.authorization?.autonomy ?? false,
        inPlace: input.authorization?.inPlace ?? false,
      }, input.authorizedAt);
    }
    return this.repository().get(input.workspaceId, id)!;
  }

  private auditAuthorization(
    workspaceId: string,
    runId: string | null,
    agentId: string,
    issueId: string | null,
    details: Record<string, unknown>,
    createdAt = new Date().toISOString(),
  ): void {
    this.host.db.prepare(`INSERT INTO agent_audit (
      id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at
    ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
      randomUUID(), workspaceId, runId, agentId, this.options.workspaces.localMember(workspaceId)?.id ?? null,
      details.outcome === 'blocked' ? 'run.authorization_blocked' : 'run.authorized', issueId,
      JSON.stringify(details), createdAt,
    );
  }

  async transition(
    workspaceId: string,
    id: string,
    target: RunStatus,
    details: { lease?: string | null; pid?: number | null; processStartedAt?: string | null; processFingerprint?: string | null } = {},
  ) {
    return this.host.write((db) => {
      const current = this.repository().get(workspaceId, id);
      if (!current) throw new DomainError('run_not_found', 'Run not found');
      if (current.status === target) return { run: current, unchanged: true };
      if (!canTransitionRun(current.status, target)) throw new DomainError('invalid_run_transition', `Cannot transition ${current.status} to ${target}`);
      const now = new Date().toISOString();
      const next = current.revision + 1;
      const result = db.prepare(`UPDATE runs SET status=?,lease=COALESCE(?,lease),pid=COALESCE(?,pid),
        process_started_at=COALESCE(?,process_started_at),process_fingerprint=COALESCE(?,process_fingerprint),
        started_at=CASE WHEN ?='running' THEN ? ELSE started_at END,
        revision=?,updated_at=? WHERE id=? AND status=?`).run(
        target, details.lease ?? null, details.pid ?? null, details.processStartedAt ?? null, details.processFingerprint ?? null,
        target, target === 'running' ? now : null, next, now, id, current.status,
      );
      if (result.changes !== 1) throw new DomainError('run_transition_conflict', 'Run changed while transitioning', true);
      appendOutbox(db, { workspaceId, type: 'run.status', entityId: id, entityVersion: next, occurredAt: now, payload: { from: current.status, to: target } });
      if (target === 'running' && current.issueId) updateIssueStatus(this.issueStatusDeps(), workspaceId, current.issueId, 'in_progress', id, current.agentId, now);
      return { run: this.repository().get(workspaceId, id)!, unchanged: false };
    });
  }

  async requeue(workspaceId: string, id: string, lease: string, reason: string) {
    return this.host.write((db) => {
      const current = this.repository().get(workspaceId, id);
      if (!current) throw new DomainError('run_not_found', 'Run not found');
      if (current.status !== 'dispatched' || current.lease !== lease) {
        throw new DomainError('run_transition_conflict', 'Only the lease holder can requeue a dispatched Run', true);
      }
      const now = new Date().toISOString();
      const result = db.prepare(`UPDATE runs SET status='queued',lease=NULL,revision=revision+1,updated_at=?
        WHERE id=? AND workspace_id=? AND status='dispatched' AND lease=?`).run(now, id, workspaceId, lease);
      if (result.changes !== 1) throw new DomainError('run_transition_conflict', 'Run changed while requeueing', true);
      appendOutbox(db, {
        workspaceId,
        type: 'run.status',
        entityId: id,
        entityVersion: current.revision + 1,
        occurredAt: now,
        payload: { from: 'dispatched', to: 'queued', reason },
      });
      return this.repository().get(workspaceId, id)!;
    });
  }

  appendEvent(
    workspaceId: string,
    runId: string,
    provider: ProviderId,
    providerType: string,
    event: unknown,
    options: { maxBytes?: number; secrets?: Iterable<string> } = {},
  ) {
    const normalized = normalizeProviderEvent(event, options);
    return this.host.write((db) => {
      const sequence = this.repository().nextSequence(runId);
      const id = randomUUID();
      const now = new Date().toISOString();
      db.prepare(`INSERT INTO run_events (
        id,workspace_id,run_id,sequence,provider,provider_type,event_json,truncated,omitted_bytes,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
        id, workspaceId, runId, sequence, provider, providerType, JSON.stringify(normalized.event),
        normalized.truncated ? 1 : 0, normalized.omittedBytes, now,
      );
      appendOutbox(db, {
        workspaceId,
        type: 'run.event',
        entityId: runId,
        entityVersion: sequence,
        occurredAt: now,
        payload: { provider, providerType, truncated: normalized.truncated, omittedBytes: normalized.omittedBytes },
      });
      return { id, sequence };
    });
  }

  finalize(workspaceId: string, id: string, result: RunSettlement) {
    return settleRun({
      host: this.host,
      issues: this.options.issues,
      comments: this.options.comments,
      inbox: this.options.inbox,
      repository: () => this.repository(),
      insertRetry: (original, now) => this.insertRetry(original, { fresh: false, automatic: true }, now),
    }, workspaceId, id, result);
  }

  private issueStatusDeps() {
    return { host: this.host, issues: this.options.issues, repository: () => this.repository() };
  }

  /** Running an Issue again carries the comments the Agent has not seen yet. */
  private promptWithFeedback(input: DispatchHookInput): string {
    if (input.triggerType !== 'manual' || !input.issueId) return input.prompt;
    const feedback = humanFeedbackSinceDelivery(this.host.db, input.workspaceId, input.issueId);
    return feedback ? `${input.prompt}\n\n${feedback}`.slice(0, 65536) : input.prompt;
  }

  private hasWorkdir(run: RunView): boolean {
    return Boolean(this.host.db.prepare('SELECT 1 FROM run_workdirs WHERE workspace_id=? AND run_id=?').get(run.workspaceId, run.id));
  }

  /** A follow-up asks for the source repository; preparing it then picks the worktree to continue. */
  private sourceDirectory(run: RunView): string {
    if (run.workdirMode !== 'worktree') return run.workdirPath;
    const row = this.host.db.prepare('SELECT source_root FROM run_workdirs WHERE workspace_id=? AND run_id=?')
      .get(run.workspaceId, run.id) as { source_root: string | null } | undefined;
    return row?.source_root ?? run.workdirPath;
  }

  private assertIssueCanRun(run: RunView): void {
    if (!run.issueId) return;
    const issue = this.options.issues.repository().get(run.workspaceId, run.issueId);
    if (!issue || isTerminalIssueStatus(issue.status)) throw new DomainError('issue_terminal', 'The issue is terminal and cannot accept another Run');
    if (issue.blockedCount > 0) throw new DomainError('issue_blocked', 'The issue is blocked and cannot accept another Run');
  }

  private insertRetry(
    original: RunView,
    options: { fresh?: boolean; automatic?: boolean; recoveryConfirmed?: boolean } & RunAuthorization,
    now: string,
  ): RunView {
    this.assertIssueCanRun(original);
    return this.insertRun({
      workspaceId: original.workspaceId,
      issueId: original.issueId,
      agentId: original.agentId,
      runtimeId: original.runtimeId,
      squadId: original.squadId,
      triggerType: original.triggerType,
      triggerId: original.triggerId,
      triggerMemberId: original.triggerMemberId,
      prompt: original.prompt,
      attempt: original.attempt + 1,
      retryOf: original.id,
      providerSessionId: options.fresh ? null : original.providerSessionId,
      continuity: options.fresh ? 'new' : original.providerSessionId ? 'resumed' : 'new',
      workdirMode: original.workdirMode,
      workdirPath: this.sourceDirectory(original),
      workdirPolicy: options.workdir ?? (original.workdirPolicy === 'new' && !this.hasWorkdir(original) ? 'new' : 'reuse'),
      permissionMode: original.permissionMode,
      model: original.model,
      reasoningEffort: original.reasoningEffort,
      modelSnapshotSource: original.modelSnapshotSource === 'legacy-unknown' ? 'legacy-unknown' : 'agent',
      authorizedAt: original.workdirMode === 'in_place' ? now : original.authorizedAt ?? (options.authorized ? now : null),
      authorization: {
        autonomy: original.permissionMode === 'isolated-autonomous' && (this.options.isolatedAutonomy || options.authorized === true || original.authorizedAt !== null),
        inPlace: original.workdirMode === 'in_place' && options.inPlaceAuthorized === true,
      },
    });
  }

  async retry(
    workspaceId: string,
    id: string,
    options: { fresh?: boolean; automatic?: boolean; recoveryConfirmed?: boolean } & RunAuthorization = {},
  ) {
    const original = this.repository().get(workspaceId, id);
    if (!original) throw new DomainError('run_not_found', 'Run not found');
    if (!isTerminalRunStatus(original.status)) throw new DomainError('run_active', 'Only finished runs can be retried');
    if (original.processCleanupConfirmed === false && !options.recoveryConfirmed) {
      throw new DomainError('process_cleanup_unconfirmed', 'The previous process tree must be verified as stopped before retrying');
    }
    if (original.workdirMode === 'in_place' && !this.options.allowInPlace) {
      throw new DomainError('in_place_disabled', 'In-place execution is disabled by configuration (allowInPlace=false)');
    }
    if (original.workdirMode === 'in_place' && !options.inPlaceAuthorized) {
      throw new DomainError('in_place_confirmation_required', 'Each in-place retry requires new confirmation');
    }
    return this.host.write((db) => options.requestId
      ? withIdempotency(db, { workspaceId, requestId: options.requestId, action: 'run.retry' }, () => this.insertRetry(original, options, new Date().toISOString()))
      : this.insertRetry(original, options, new Date().toISOString()));
  }

  async steer(workspaceId: string, id: string, guidance: string, authorization: RunAuthorization = {}, mode: 'steer' | 'queue' = 'steer') {
    if (!guidance.trim()) throw new DomainError('empty_guidance', 'Guidance is required');
    const current = this.repository().get(workspaceId, id);
    if (!current) throw new DomainError('run_not_found', 'Run not found');
    if (mode === 'steer' && current.status === 'running' && this.options.steer) {
      const receipt = await this.options.steer(current, guidance);
      if (receipt.accepted) {
        await this.appendEvent(workspaceId, id, this.provider(current), 'steering', {
          type: 'status', status: 'steering_accepted', sessionId: current.providerSessionId ?? undefined,
        });
        return { accepted: true, receipt: receipt.receipt, runId: id };
      }
    }
    if (current.workdirMode === 'in_place' && !this.options.allowInPlace) {
      return { accepted: false, reason: 'in_place_disabled' };
    }
    if (current.workdirMode === 'in_place' && !authorization.inPlaceAuthorized) {
      return { accepted: false, permissionRequired: 'in_place', reason: 'in_place_confirmation_required' };
    }
    const run = await this.host.write(() => this.insertRun({
      workspaceId,
      issueId: current.issueId,
      agentId: current.agentId,
      runtimeId: current.runtimeId,
      squadId: current.squadId,
      triggerType: 'follow_up',
      triggerId: current.triggerId,
      triggerMemberId: current.triggerMemberId,
      prompt: guidance,
      attempt: current.attempt,
      retryOf: current.id,
      providerSessionId: current.providerSessionId,
      continuity: current.providerSessionId ? 'resumed' : 'new',
      workdirMode: current.workdirMode,
      workdirPath: this.sourceDirectory(current),
      permissionMode: current.permissionMode,
      model: current.model,
      reasoningEffort: current.reasoningEffort,
      modelSnapshotSource: current.modelSnapshotSource,
      authorizedAt: current.workdirMode === 'in_place' ? new Date().toISOString() : current.authorizedAt,
      authorization: {
        autonomy: current.permissionMode === 'isolated-autonomous' && (this.options.isolatedAutonomy || authorization.authorized === true || current.authorizedAt !== null),
        inPlace: current.workdirMode === 'in_place' && authorization.inPlaceAuthorized === true,
      },
    }));
    return { accepted: false, queuedRunId: run.id, reason: 'provider_did_not_acknowledge' };
  }

  /**
   * Turns a review into one follow-up Run of the same Agent, session and worktree. A blocked request writes
   * nothing and does not consume the request id, so it can be resubmitted after confirmation.
   */
  requestChanges(workspaceId: string, input: RequestChanges, requestId: string): RequestChangesResult {
    if (this.host.inTransaction) return this.requestChangesNow(workspaceId, input, requestId);
    return withTransaction(this.host.db, () => this.requestChangesNow(workspaceId, input, requestId));
  }

  private requestChangesNow(workspaceId: string, input: RequestChanges, requestId: string): RequestChangesResult {
    const key = { workspaceId, requestId, action: 'issue.requestChanges' };
    const replay = this.host.db.prepare('SELECT response_json FROM idempotency_keys WHERE workspace_id=? AND request_id=? AND action=?')
      .get(key.workspaceId, key.requestId, key.action) as { response_json: string } | undefined;
    if (replay) return JSON.parse(replay.response_json) as RequestChangesResult;
    const blocked = (reason: string): RequestChangesResult => ({ status: 'blocked', reason });
    const issue = this.options.issues.repository().get(workspaceId, input.issueId);
    if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
    if (issue.status !== 'in_review') return blocked('issue_not_in_review');
    if (issue.blockedCount > 0) return blocked('status_or_dependencies');
    const source = this.get(workspaceId, input.sourceRunId);
    if (!source || source.issueId !== issue.id) throw new DomainError('run_not_found', 'Run not found');
    if (source.status !== 'completed') return blocked('source_not_completed');
    const agent = this.host.db.prepare(`SELECT id,runtime_id,permission_mode,model,reasoning_effort FROM agents WHERE id=? AND workspace_id=? AND archived_at IS NULL`)
      .get(source.agentId, workspaceId) as { id: string; runtime_id: string | null; permission_mode: string; model: string | null; reasoning_effort: string | null } | undefined;
    if (!agent) return blocked('agent_unavailable');
    const runtime = agent.runtime_id
      ? this.host.db.prepare('SELECT capabilities_json FROM runtimes WHERE id=? AND workspace_id=?').get(agent.runtime_id, workspaceId) as { capabilities_json: string } | undefined
      : undefined;
    if (!agent.runtime_id || !runtime) return blocked('runtime_unavailable');

    const needsAutonomy = agent.permission_mode === 'isolated-autonomous';
    const needsInPlace = source.workdirMode === 'in_place';
    const refuse = (reason: string): RequestChangesResult => {
      this.auditAuthorization(workspaceId, null, agent.id, issue.id, { outcome: 'blocked', reason, permissionMode: agent.permission_mode, workdirMode: source.workdirMode, workdirPath: source.workdirPath });
      return blocked(reason);
    };
    if (needsInPlace && !this.options.allowInPlace) return refuse('in_place_disabled');
    if (needsInPlace && !input.inPlaceAuthorized) return refuse('in_place_confirmation_required');
    if (needsAutonomy && !this.options.isolatedAutonomy && !input.authorized) return refuse('permission_confirmation_required');
    if (!needsInPlace) {
      const workdir = this.host.db.prepare('SELECT actual_path FROM run_workdirs WHERE workspace_id=? AND run_id=?').get(workspaceId, source.id) as { actual_path: string } | undefined;
      if (!workdir || !existsSync(workdir.actual_path)) return blocked('workdir_missing');
    }

    let canResume = false;
    try { canResume = (JSON.parse(runtime.capabilities_json || '{}') as { resume?: unknown }).resume === true; } catch { canResume = false; }
    const sessionId = canResume && agent.runtime_id === source.runtimeId ? source.providerSessionId : null;
    const continuity = sessionId ? 'resumed' as const : 'new' as const;

    return withIdempotency(this.host.db, key, (): RequestChangesResult => {
      const now = new Date().toISOString();
      const memberId = this.options.workspaces.localMember(workspaceId)?.id ?? null;
      const { comment } = this.options.comments.addInTransaction(workspaceId, {
        issueId: issue.id, content: reviewComment(input.feedback, input.notes), requestId: `review-${requestId}`,
      });
      const run = this.insertRun({
        workspaceId,
        issueId: issue.id,
        agentId: agent.id,
        runtimeId: agent.runtime_id!,
        squadId: source.squadId,
        triggerType: 'review',
        triggerId: comment.id,
        triggerMemberId: memberId,
        prompt: reviewPrompt(issue, input.feedback, input.notes),
        retryOf: source.id,
        providerSessionId: sessionId,
        continuity,
        workdirMode: source.workdirMode,
        workdirPath: this.sourceDirectory(source),
        permissionMode: agent.permission_mode,
        model: agent.model,
        reasoningEffort: agent.reasoning_effort,
        modelSnapshotSource: 'agent',
        authorizedAt: input.authorized || input.inPlaceAuthorized || (needsAutonomy && this.options.isolatedAutonomy) ? now : null,
        authorization: {
          autonomy: needsAutonomy && (this.options.isolatedAutonomy || input.authorized === true),
          inPlace: needsInPlace && input.inPlaceAuthorized === true,
        },
      });
      reopenFromReview(this.issueStatusDeps(), workspaceId, issue.id, run.id, memberId, now);
      return { status: 'queued', runId: run.id, continuity };
    });
  }

  private provider(run: RunView): ProviderId {
    const row = this.host.db.prepare('SELECT provider FROM runtimes WHERE id=?').get(run.runtimeId) as { provider: ProviderId };
    return row.provider;
  }

  async cancel(workspaceId: string, id: string, { queuedOnly = false }: { queuedOnly?: boolean } = {}) {
    const current = this.repository().get(workspaceId, id);
    if (!current) throw new DomainError('run_not_found', 'Run not found');
    if (isTerminalRunStatus(current.status)) return { run: current, unchanged: true };
    if (queuedOnly) {
      // Checked again inside the write, so a claim in between wins.
      return await this.finalize(workspaceId, id, { status: 'cancelled', error: 'Cancelled by user', processCleanupConfirmed: true, onlyIfQueued: true });
    }
    if (current.status !== 'queued' && await this.options.ownerState?.(current) === 'alive') {
      throw new DomainError('run_owned_elsewhere', 'This Run belongs to another running DSH instance; stop it there');
    }
    if (current.status !== 'queued' && this.options.interrupt) {
      try {
        const interrupted = await this.options.interrupt(current);
        if (interrupted && !interrupted.confirmed) {
          return await this.finalize(workspaceId, id, {
            status: 'failed',
            error: interrupted.error ?? 'Process cleanup could not be confirmed',
            failureReason: 'cleanup_unconfirmed',
            processCleanupConfirmed: false,
          });
        }
      } catch (cause) {
        await this.finalize(workspaceId, id, { status: 'failed', error: cause instanceof Error ? cause.message : String(cause), failureReason: 'cleanup_unconfirmed', processCleanupConfirmed: false });
        throw cause;
      }
    }
    const result = await this.finalize(workspaceId, id, { status: 'cancelled', error: 'Cancelled by user', processCleanupConfirmed: true });
    return result;
  }

  async cancelIssue(workspaceId: string, issueId: string): Promise<number> {
    const active = this.repository().activeForIssue(workspaceId, issueId);
    for (const run of active) await this.cancel(workspaceId, run.id);
    const remaining = this.repository().activeForIssue(workspaceId, issueId);
    if (remaining.length) throw new DomainError('run_cancellation_pending', 'Some runs are still active');
    return active.length;
  }

  async recover(workspaceId: string) {
    const active = this.list(workspaceId, { limit: 200 }).filter((run) => ['queued', 'dispatched', 'running'].includes(run.status));
    const recovered: string[] = [];
    for (const run of active) {
      if (run.status === 'queued') continue;
      const alive = this.options.processAlive?.(run) ?? false;
      await this.finalize(workspaceId, run.id, {
        status: 'failed',
        error: alive ? 'Previous process still needs verified cleanup before retry' : 'Host restarted before the run could be resumed',
        failureReason: 'runtime_recovery',
        retryable: !alive,
        automaticRetry: !alive,
        processCleanupConfirmed: !alive,
      });
      recovered.push(run.id);
    }
    return { recovered };
  }
}
