import { randomUUID } from 'node:crypto';
import type { BridgeRequest } from '../../../shared/agent-bridge-protocol/index.ts';
import { isTerminalRunStatus } from '../../../shared/domain/index.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, withIdempotency } from '../../db/transaction.ts';
import type { WorkspaceService } from '../../modules/workspace/service.ts';
import type { IssueService } from '../../modules/issue/service.ts';
import type { CommentService } from '../../modules/issue/comment-service.ts';
import type { RunService } from '../../modules/run/service.ts';
import type { RunView } from '../../modules/run/repository.ts';
import { DomainError } from '../../modules/issue/rules.ts';

interface BridgeServiceOptions {
  workspaces: WorkspaceService;
  issues: IssueService;
  comments: CommentService;
  runs: RunService;
}

export class AgentBridgeService {
  private readonly host: HostDatabase;
  private readonly options: BridgeServiceOptions;

  constructor(host: HostDatabase, options: BridgeServiceOptions) {
    this.host = host;
    this.options = options;
  }

  async handle(run: RunView, request: BridgeRequest): Promise<unknown> {
    if (request.runId !== run.id || request.workspaceId !== run.workspaceId) throw new DomainError('workspace_mismatch', 'Bridge Run and Workspace do not match');
    if (isTerminalRunStatus(run.status)) throw new DomainError('run_inactive', 'The Run-scoped bridge credential has expired');
    if (!run.issueId || request.payload.issueId !== run.issueId) throw new DomainError('issue_scope_mismatch', 'Bridge actions must target the original Issue');
    return this.host.write((db) => withIdempotency(db, {
      workspaceId: run.workspaceId,
      requestId: `bridge-${run.id}-${request.requestId}`,
      action: request.action,
    }, () => {
      let result: unknown;
      if (request.action === 'issue.comment') {
        result = this.options.comments.addInTransaction(run.workspaceId, {
          issueId: run.issueId!,
          content: request.payload.content,
          parentId: request.payload.parentId ?? null,
          authorType: 'agent',
          authorId: run.agentId,
          sourceRunId: run.id,
          requestId: `bridge-comment-${run.id}-${request.requestId}`,
        });
      } else if (request.action === 'issue.status') {
        const issue = this.options.issues.repository().byId(run.workspaceId, run.issueId!);
        if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
        result = this.options.issues.updateInTransaction(db, run.workspaceId, run.issueId!, {
          status: request.payload.status,
          suppressDispatch: true,
          expectedRevision: issue.revision,
          requestId: `bridge-status-${run.id}-${request.requestId}`,
          actorId: run.agentId,
          actorType: 'agent',
        });
      } else {
        result = this.delegate(run, request.payload);
      }
      this.audit(run, request.action, run.issueId!, { requestId: request.requestId });
      return result;
    }));
  }

  private delegate(run: RunView, payload: Extract<BridgeRequest, { action: 'squad.delegate' }>['payload']) {
    if (!run.squadId) throw new DomainError('squad_required', 'Only a Squad leader Run can delegate work');
    const squad = this.host.db.prepare('SELECT leader_agent_id,archived_at FROM squads WHERE id=? AND workspace_id=?')
      .get(run.squadId, run.workspaceId) as { leader_agent_id: string; archived_at: string | null } | undefined;
    if (!squad || squad.archived_at) throw new DomainError('squad_unavailable', 'The Squad is archived or unavailable');
    if (squad.leader_agent_id !== run.agentId) throw new DomainError('not_squad_leader', 'Only the Squad leader can delegate work');
    if (payload.agentId === run.agentId) throw new DomainError('invalid_delegate', 'Delegate to another Squad member');
    const target = this.host.db.prepare(`SELECT a.id,a.archived_at,sm.agent_id AS member_id FROM agents a
      LEFT JOIN squad_members sm ON sm.agent_id=a.id AND sm.squad_id=? WHERE a.id=? AND a.workspace_id=?`)
      .get(run.squadId, payload.agentId, run.workspaceId) as { id: string; archived_at: string | null; member_id: string | null } | undefined;
    if (!target?.member_id) throw new DomainError('not_squad_member', 'The target Agent does not belong to this Squad');
    if (target.archived_at) throw new DomainError('agent_unavailable', 'The target Agent is archived');
    const dispatched = this.options.runs.dispatch({
      workspaceId: run.workspaceId,
      issueId: run.issueId!,
      assigneeType: 'agent',
      assigneeId: payload.agentId,
      squadId: run.squadId,
      allowConcurrent: true,
      triggerType: 'comment',
      triggerId: run.id,
      prompt: payload.prompt,
    });
    if (dispatched.status !== 'queued' || !dispatched.runId) throw new DomainError('delegation_failed', `Delegation was not accepted: ${dispatched.reason ?? dispatched.status}`);
    const now = new Date().toISOString();
    this.host.db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
      VALUES (?,?,?,'agent',?,'squad.delegated',?,?)`).run(
      randomUUID(), run.workspaceId, run.issueId!, run.agentId,
      JSON.stringify({ leaderRunId: run.id, delegatedRunId: dispatched.runId, targetAgentId: payload.agentId, squadId: run.squadId }), now,
    );
    appendOutbox(this.host.db, {
      workspaceId: run.workspaceId,
      type: 'squad.delegated',
      entityId: run.issueId!,
      occurredAt: now,
      payload: { leaderRunId: run.id, delegatedRunId: dispatched.runId, targetAgentId: payload.agentId, squadId: run.squadId },
    });
    return { runId: dispatched.runId, issueId: run.issueId, squadId: run.squadId, agentId: payload.agentId, leaderRunId: run.id };
  }

  private audit(run: RunView, action: BridgeRequest['action'], resourceId: string, details: Record<string, unknown>): void {
    this.host.db.prepare(`INSERT INTO agent_audit (id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(
      randomUUID(), run.workspaceId, run.id, run.agentId,
      this.options.workspaces.localMember(run.workspaceId)?.id ?? null,
      `bridge.${action}`, resourceId, JSON.stringify(details), new Date().toISOString(),
    );
  }
}
