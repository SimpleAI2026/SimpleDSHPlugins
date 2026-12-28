import { randomUUID } from 'node:crypto';
import { canTransitionRun, isTerminalIssueStatus, isTerminalRunStatus, type IssueStatus, type RunStatus } from '../../../shared/domain/index.ts';
import { type ProviderId, type ProviderResult, type TokenUsage } from '../../../shared/runtime-protocol/index.ts';
import { normalizeProviderEvent } from '../../agent/normalize.ts';
import { detectWorkdirMode, type WorkdirDetection } from '../../agent/workdir.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, RevisionConflictError, withIdempotency, withTransaction } from '../../db/transaction.ts';
import type { WorkspaceService } from '../workspace/service.ts';
import type { IssueService, DispatchHookInput } from '../issue/service.ts';
import type { InboxService } from '../inbox/service.ts';
import type { CommentService } from '../issue/comment-service.ts';
import { DomainError } from '../issue/rules.ts';
import { RunRepository, type RunView } from './repository.ts';
import { automaticRetryEligible } from './retry-policy.ts';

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
}

export interface RunAuthorization {
  fresh?: boolean;
  authorized?: boolean;
  inPlaceAuthorized?: boolean;
  squadId?: string | null;
  allowConcurrent?: boolean;
  requestId?: string;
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
    return this.repository().list(workspaceId, filter);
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

    const resolution = this.resolveWorkdirMode(workspaceId, agent, workdirPath, input.conversationId);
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
    if (input.issueId && input.triggerType === 'manual') {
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
    if (input.issueId && !input.allowConcurrent) {
      const existing = this.repository().activeForIssue(input.workspaceId, input.issueId).find((run) => run.agentId === agentId);
      if (existing) return { status: 'coalesced', runId: existing.id, reason: 'active_run_exists' };
    }
    const issue = input.issueId ? this.options.issues.repository().byId(input.workspaceId, input.issueId) : null;
    const project = issue?.projectId ? this.host.db.prepare('SELECT local_root FROM projects WHERE id=? AND workspace_id=?').get(issue.projectId, input.workspaceId) as { local_root: string | null } | undefined : undefined;
    const workdirPath = project?.local_root ?? agent.workdir_path ?? this.options.defaultWorkdir(input.workspaceId, input.issueId, issue?.projectId ?? null);
    if (!workdirPath) return { status: 'blocked', reason: 'local_directory_required' };
    const resolution = this.resolveWorkdirMode(input.workspaceId, agent, workdirPath);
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
    const run = this.insertRun({
      workspaceId: input.workspaceId,
      issueId: input.issueId,
      agentId,
      runtimeId: agent.runtime_id,
      squadId,
      triggerType: input.triggerType,
      triggerId: input.triggerId ?? null,
      triggerMemberId: this.options.workspaces.localMember(input.workspaceId)?.id ?? null,
      prompt: input.prompt,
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
    return { status: 'queued', runId: run.id, run };
  }

  /** Turns an Agent's configured strategy into the concrete mode of one new Run. */
  private resolveWorkdirMode(
    workspaceId: string,
    agent: { workdir_mode: 'worktree' | 'in_place'; workdir_auto: number },
    directory: string,
    conversationId?: string,
  ): WorkdirDetection {
    if (!agent.workdir_auto) return { mode: agent.workdir_mode };
    if (conversationId) {
      // A conversation keeps the mode its first prepared turn used, even if the directory changed since.
      const first = this.host.db.prepare(`SELECT rw.mode FROM run_workdirs rw
        JOIN runs r ON r.id=rw.run_id AND r.workspace_id=rw.workspace_id
        WHERE rw.workspace_id=? AND r.trigger_type='chat' AND r.trigger_id=?
        ORDER BY r.created_at ASC,r.id ASC,rw.rowid ASC LIMIT 1`)
        .get(workspaceId, conversationId) as { mode: 'worktree' | 'in_place' } | undefined;
      if (first) return { mode: first.mode };
    }
    return detectWorkdirMode(directory);
  }

  private insertRun(input: InsertRunInput): RunView {
    const id = randomUUID();
    const latest = this.host.db.prepare('SELECT created_at FROM runs WHERE workspace_id=? ORDER BY created_at DESC LIMIT 1').get(input.workspaceId) as { created_at: string } | undefined;
    const now = new Date(Math.max(Date.now(), latest ? Date.parse(latest.created_at) + 1 : Date.now())).toISOString();
    const columns = ['id','workspace_id','issue_id','agent_id','runtime_id','squad_id','status','trigger_type','trigger_id','trigger_member_id','prompt',
      'attempt','retry_of','provider_session_id','continuity','workdir_mode','workdir_path','permission_mode','authorized_at','created_at','updated_at',
      'model','reasoning_effort','model_snapshot_source'];
    const placeholders = columns.map((column) => column === 'status' ? "'queued'" : '?').join(',');
    this.host.db.prepare(`INSERT INTO runs (${columns.join(',')}) VALUES (${placeholders})`).run(
      id, input.workspaceId, input.issueId, input.agentId, input.runtimeId, input.squadId ?? null,
      input.triggerType, input.triggerId ?? null, input.triggerMemberId ?? null, input.prompt,
      input.attempt ?? 1, input.retryOf ?? null, input.providerSessionId ?? null, input.continuity ?? 'new',
      input.workdirMode ?? 'worktree', input.workdirPath, input.permissionMode, input.authorizedAt ?? null, now, now,
      input.model ?? null, input.reasoningEffort ?? null, input.modelSnapshotSource ?? 'agent',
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

  private updateIssueStatus(workspaceId: string, issueId: string, target: IssueStatus, runId: string, actorId: string, now: string) {
    const issue = this.options.issues.repository().byId(workspaceId, issueId);
    if (!issue) return;
    if (target === 'in_progress') {
      if (issue.status !== 'todo' && issue.status !== 'backlog') return;
    } else {
      if (issue.status !== 'in_progress') return;
      if (this.repository().activeForIssue(workspaceId, issueId, runId).length > 0) return;
    }
    const next = issue.revision + 1;
    const result = this.host.db.prepare('UPDATE issues SET status=?,revision=?,updated_at=? WHERE id=? AND revision=?')
      .run(target, next, now, issueId, issue.revision);
    if (result.changes !== 1) throw new RevisionConflictError(issueId, issue.revision, null);
    this.host.db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
      VALUES (?,?,?,'agent',?,'issue.status_changed',?,?)`).run(randomUUID(), workspaceId, issueId, actorId, JSON.stringify({ status: target, runId }), now);
    appendOutbox(this.host.db, { workspaceId, type: 'issue.updated', entityId: issueId, entityVersion: next, occurredAt: now, payload: { status: target, runId } });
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
      if (target === 'running' && current.issueId) this.updateIssueStatus(workspaceId, current.issueId, 'in_progress', id, current.agentId, now);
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

  async finalize(workspaceId: string, id: string, result: {
    status: 'completed' | 'failed' | 'cancelled';
    output?: string;
    error?: string | null;
    failureReason?: string | null;
    sessionId?: string | null;
    continuity?: 'new' | 'resumed' | 'fresh-fallback';
    usage?: Record<string, TokenUsage>;
    effectiveModel?: string | null;
    effectiveReasoningEffort?: string | null;
    retryable?: boolean;
    automaticRetry?: boolean;
    processCleanupConfirmed?: boolean;
  }) {
    const initial = this.repository().get(workspaceId, id);
    if (!initial) throw new DomainError('run_not_found', 'Run not found');
    if (isTerminalRunStatus(initial.status)) return { run: initial, unchanged: true };
    const output = result.output ?? '';
    let status = result.status;
    let error = result.error ?? null;
    let failureReason = result.failureReason ?? null;
    if (status === 'completed' && !output.trim()) {
      status = 'failed';
      error = 'Agent exited without a final response';
      failureReason = 'empty_or_unparseable_output';
    }
    const shouldRetry = initial.triggerType === 'chat' ? false : automaticRetryEligible({
      status,
      retryable: result.retryable,
      automaticRetry: result.automaticRetry,
      failureReason,
      attempt: initial.attempt,
      processCleanupConfirmed: result.processCleanupConfirmed,
      workdirMode: initial.workdirMode,
    });
    const now = new Date().toISOString();
    const finalized = await this.host.write((db) => {
      const current = this.repository().get(workspaceId, id);
      if (!current || isTerminalRunStatus(current.status)) return null;
      const next = current.revision + 1;
      const update = db.prepare(`UPDATE runs SET status=?,output=?,error=?,failure_reason=?,provider_session_id=COALESCE(?,provider_session_id),
        continuity=COALESCE(?,continuity),usage_json=?,process_cleanup_confirmed=COALESCE(?,process_cleanup_confirmed),
        effective_model=COALESCE(?,effective_model),effective_reasoning_effort=COALESCE(?,effective_reasoning_effort),
        revision=?,updated_at=?,completed_at=?,lease=NULL
        WHERE id=? AND workspace_id=? AND revision=? AND status NOT IN ('completed','failed','cancelled')`).run(
        status, output, error, failureReason, result.sessionId ?? null, result.continuity ?? null,
        JSON.stringify(result.usage ?? {}), result.processCleanupConfirmed === undefined ? null : result.processCleanupConfirmed ? 1 : 0,
        result.effectiveModel ?? null, result.effectiveReasoningEffort ?? null,
        next, now, now, id, workspaceId, current.revision,
      );
      if (update.changes !== 1) return null;
      appendOutbox(db, { workspaceId, type: 'run.completed', entityId: id, entityVersion: next, occurredAt: now, payload: { status, failureReason } });
      if (result.continuity === 'fresh-fallback' && initial.issueId) {
        db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
          VALUES (?,?,?,'agent',?,'run.continuity_fallback',?,?)`).run(
          randomUUID(), workspaceId, initial.issueId, initial.agentId,
          JSON.stringify({ runId: id, reason: 'resume_rejected', continuity: 'fresh-fallback' }), now,
        );
        appendOutbox(db, {
          workspaceId,
          type: 'run.continuity',
          entityId: id,
          entityVersion: next,
          occurredAt: now,
          payload: { continuity: 'fresh-fallback', reason: 'resume_rejected' },
        });
      }
      if (status === 'completed') {
        if (initial.issueId) {
          this.options.comments.addInTransaction(workspaceId, {
            issueId: initial.issueId,
            content: output,
            authorType: 'agent',
            authorId: initial.agentId,
            sourceRunId: id,
            requestId: `run-result-${id}`,
          });
          this.updateIssueStatus(workspaceId, initial.issueId, 'in_review', id, initial.agentId, now);
        }
      } else if (status === 'failed') {
        if (!shouldRetry && initial.issueId) {
          this.options.inbox.notifyRunFailure({
            workspaceId,
            issueId: initial.issueId,
            runId: id,
            agentId: initial.agentId,
            title: this.options.issues.repository().byId(workspaceId, initial.issueId)?.title ?? 'Agent run',
            error: error ?? 'Agent run failed',
          });
          this.updateIssueStatus(workspaceId, initial.issueId, 'todo', id, initial.agentId, now);
        }
      } else if (status === 'cancelled' && initial.issueId) {
        this.updateIssueStatus(workspaceId, initial.issueId, 'todo', id, initial.agentId, now);
      }
      const finalizedRun = this.repository().get(workspaceId, id)!;
      const retryRun = shouldRetry ? this.insertRetry(finalizedRun, { fresh: false, automatic: true }, now) : null;
      return { run: finalizedRun, retryRun };
    });
    if (!finalized) return { run: this.repository().get(workspaceId, id)!, unchanged: true };
    return { run: finalized.run, unchanged: false, retryRun: finalized.retryRun };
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
      workdirPath: original.workdirPath,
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

  async steer(workspaceId: string, id: string, guidance: string, authorization: RunAuthorization = {}) {
    if (!guidance.trim()) throw new DomainError('empty_guidance', 'Guidance is required');
    const current = this.repository().get(workspaceId, id);
    if (!current) throw new DomainError('run_not_found', 'Run not found');
    if (current.status === 'running' && this.options.steer) {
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
      triggerType: 'comment',
      triggerId: current.triggerId,
      triggerMemberId: current.triggerMemberId,
      prompt: guidance,
      attempt: current.attempt,
      retryOf: current.id,
      providerSessionId: current.providerSessionId,
      continuity: current.providerSessionId ? 'resumed' : 'new',
      workdirMode: current.workdirMode,
      workdirPath: current.workdirPath,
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

  private provider(run: RunView): ProviderId {
    const row = this.host.db.prepare('SELECT provider FROM runtimes WHERE id=?').get(run.runtimeId) as { provider: ProviderId };
    return row.provider;
  }

  async cancel(workspaceId: string, id: string) {
    const current = this.repository().get(workspaceId, id);
    if (!current) throw new DomainError('run_not_found', 'Run not found');
    if (isTerminalRunStatus(current.status)) return { run: current, unchanged: true };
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
