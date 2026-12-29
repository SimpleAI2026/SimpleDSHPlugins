import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { isTerminalIssueStatus, issuePrioritySchema, issueStatusSchema, type IssuePriority, type IssueStatus } from '../../../shared/domain/index.ts';
import type { Issue } from '../../../shared/contracts/index.ts';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, RevisionConflictError, withIdempotency } from '../../db/transaction.ts';
import type { WorkspaceService } from '../workspace/service.ts';
import type { InboxService } from '../inbox/service.ts';
import { DomainError, resolveIssueTitle, shouldAutoStart } from './rules.ts';
import { IssueRepository, type IssueListFilter } from './repository.ts';

export type AssigneeType = 'member' | 'agent' | 'squad';

export interface IssueInput {
  title?: string | null;
  description?: string | null;
  status?: IssueStatus;
  priority?: IssuePriority;
  assigneeType?: AssigneeType | null;
  assigneeId?: string | null;
  parentIssueId?: string | null;
  projectId?: string | null;
  labelIds?: string[];
  stage?: number | null;
  position?: number;
  suppressDispatch?: boolean;
}

export interface DispatchHookInput {
  workspaceId: string;
  issueId: string;
  assigneeType: 'agent' | 'squad';
  assigneeId: string;
  triggerType: 'assigned' | 'mentioned' | 'comment' | 'comment_wake' | 'manual';
  triggerId?: string;
  prompt: string;
  authorized?: boolean;
  inPlaceAuthorized?: boolean;
}

export interface IssueServiceHooks {
  dispatch?: (input: DispatchHookInput) => { runId?: string; status: string; reason?: string };
  cancelRuns?: (workspaceId: string, issueId: string) => void | Promise<void>;
  notifications?: InboxService;
  stateDir?: string;
}

function ownedPath(root: string, candidate: string): string | null {
  const base = path.resolve(root);
  const target = path.resolve(base, candidate);
  return target !== base && target.startsWith(`${base}${path.sep}`) ? target : null;
}

export class IssueService {
  private readonly host: HostDatabase;
  private readonly workspaces: WorkspaceService;
  private readonly hooks: IssueServiceHooks;

  constructor(host: HostDatabase, workspaces: WorkspaceService, hooks: IssueServiceHooks = {}) {
    this.host = host;
    this.workspaces = workspaces;
    this.hooks = hooks;
  }

  repository(): IssueRepository {
    return new IssueRepository(this.host.db);
  }

  get(workspaceId: string, id: string) {
    return this.repository().get(workspaceId, id);
  }

  list(workspaceId: string, filter: IssueListFilter = {}) {
    return this.repository().list(workspaceId, {
      ...filter,
      memberId: filter.memberId ?? this.workspaces.localMember(workspaceId)?.id,
    });
  }

  listAssignees(workspaceId: string) {
    const members = this.host.db.prepare(`SELECT id,name,'member' AS type FROM members WHERE workspace_id=? ORDER BY name`).all(workspaceId);
    const agents = this.host.db.prepare(`SELECT id,name,'agent' AS type FROM agents WHERE workspace_id=? AND archived_at IS NULL ORDER BY name`).all(workspaceId);
    const squads = this.host.db.prepare(`SELECT id,name,'squad' AS type FROM squads WHERE workspace_id=? AND archived_at IS NULL ORDER BY name`).all(workspaceId);
    return [...members, ...agents, ...squads];
  }

  private validateReferences(workspaceId: string, input: IssueInput, issueId?: string): void {
    const hasAssigneeType = (input.assigneeType ?? null) !== null;
    const hasAssigneeId = (input.assigneeId ?? null) !== null;
    if (hasAssigneeType !== hasAssigneeId) {
      throw new DomainError('invalid_assignee', 'assigneeType and assigneeId must be provided together');
    }
    if (input.assigneeType && input.assigneeId) {
      const table = input.assigneeType === 'member' ? 'members' : input.assigneeType === 'agent' ? 'agents' : 'squads';
      const active = input.assigneeType === 'member' ? '' : ' AND archived_at IS NULL';
      const row = this.host.db.prepare(`SELECT id FROM ${table} WHERE id=? AND workspace_id=?${active}`).get(input.assigneeId, workspaceId);
      if (!row) throw new DomainError('assignee_unavailable', `The ${input.assigneeType} is not available in this workspace`);
    }
    if (input.parentIssueId) {
      if (input.parentIssueId === issueId) throw new DomainError('relation_cycle', 'An issue cannot be its own parent');
      let current = this.repository().byId(workspaceId, input.parentIssueId);
      if (!current) throw new DomainError('parent_not_found', 'Parent issue not found');
      if (issueId) {
        const visited = new Set<string>();
        while (current?.parentIssueId) {
          if (visited.has(current.id)) throw new DomainError('relation_cycle', 'The existing parent tree contains a cycle');
          visited.add(current.id);
          if (current.parentIssueId === issueId) throw new DomainError('relation_cycle', 'Parent assignment would create a cycle');
          current = this.repository().byId(workspaceId, current.parentIssueId);
        }
      }
    }
    if (input.projectId) {
      const project = this.host.db.prepare('SELECT id FROM projects WHERE id=? AND workspace_id=? AND archived_at IS NULL').get(input.projectId, workspaceId);
      if (!project) throw new DomainError('project_not_found', 'Project not found in this workspace');
    }
    for (const labelId of input.labelIds ?? []) {
      const label = this.host.db.prepare('SELECT id FROM labels WHERE id=? AND workspace_id=?').get(labelId, workspaceId);
      if (!label) throw new DomainError('label_not_found', `Label not found: ${labelId}`);
    }
  }

  private setSubscription(db: HostDatabase['db'], workspaceId: string, issueId: string, memberId: string, explicit = true): void {
    db.prepare(`INSERT INTO subscriptions (workspace_id,issue_id,member_id,explicit,created_at) VALUES (?,?,?,?,?)
      ON CONFLICT(issue_id,member_id) DO UPDATE SET explicit=max(subscriptions.explicit, excluded.explicit)`)
      .run(workspaceId, issueId, memberId, explicit ? 1 : 0, new Date().toISOString());
  }

  private dispatch(issue: Issue, triggerType: 'assigned' | 'mentioned' | 'comment' = 'assigned', triggerId?: string) {
    if (issue.assigneeType !== 'agent' && issue.assigneeType !== 'squad') return null;
    const blockedCount = this.repository().get(issue.workspaceId, issue.id)?.blockedCount ?? 0;
    if (!issue.assigneeId || !shouldAutoStart(issue.status, blockedCount)) return { status: 'blocked', reason: 'status_or_dependencies' };
    return this.hooks.dispatch?.({
      workspaceId: issue.workspaceId,
      issueId: issue.id,
      assigneeType: issue.assigneeType,
      assigneeId: issue.assigneeId,
      triggerType,
      triggerId,
      prompt: `${issue.title}\n\n${issue.description ?? ''}`,
    }) ?? { status: 'unavailable', reason: 'dispatcher_unavailable' };
  }

  async create(workspaceId: string, input: IssueInput & {
    requestId: string;
    creatorType?: 'member' | 'agent';
    creatorId?: string;
  }) {
    return this.host.write((db) => withIdempotency(db, { workspaceId, requestId: input.requestId, action: 'issue.create' }, () => {
      const workspace = this.workspaces.repository().get(workspaceId);
      if (!workspace) throw new DomainError('workspace_not_found', 'Workspace not found');
      this.validateReferences(workspaceId, input);
      const creatorType = input.creatorType ?? 'member';
      const creatorId = input.creatorId ?? this.workspaces.localMember(workspaceId)?.id;
      if (!creatorId) throw new DomainError('member_not_found', 'Local member not found');
      if (creatorType === 'agent') this.validateReferences(workspaceId, { assigneeType: 'agent', assigneeId: creatorId });
      const status = issueStatusSchema.parse(input.status ?? 'todo');
      const priority = issuePrioritySchema.parse(input.priority ?? 'none');
      const title = resolveIssueTitle(input.title, input.description);
      const now = new Date().toISOString();
      const id = randomUUID();
      const counter = db.prepare('SELECT next_issue_number AS number FROM workspace_counters WHERE workspace_id=?').get(workspaceId) as { number: number } | undefined;
      if (!counter) throw new DomainError('workspace_not_initialized', 'Workspace counter is missing');
      const number = counter.number;
      const identifier = `${workspace.issuePrefix}-${number}`;
      db.prepare('UPDATE workspace_counters SET next_issue_number=? WHERE workspace_id=?').run(number + 1, workspaceId);
      db.prepare(`INSERT INTO issues (
        id,workspace_id,number,identifier,title,description,status,priority,assignee_type,assignee_id,
        creator_type,creator_id,parent_issue_id,project_id,position,stage,revision,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`).run(
        id, workspaceId, number, identifier, title, input.description ?? null, status, priority,
        input.assigneeType ?? null, input.assigneeId ?? null, creatorType, creatorId,
        input.parentIssueId ?? null, input.projectId ?? null, input.position ?? number, input.stage ?? null, now, now,
      );
      for (const labelId of input.labelIds ?? []) db.prepare('INSERT INTO issue_labels (issue_id,label_id) VALUES (?,?)').run(id, labelId);
      if (creatorType === 'member') this.setSubscription(db, workspaceId, id, creatorId);
      if (input.assigneeType === 'member' && input.assigneeId) this.setSubscription(db, workspaceId, id, input.assigneeId);
      db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(randomUUID(), workspaceId, id, creatorType, creatorId, 'issue.created', JSON.stringify({ title, status }), now);
      appendOutbox(db, { workspaceId, type: 'issue.created', entityId: id, entityVersion: 1, occurredAt: now, payload: { identifier } });
      const issue = this.repository().get(workspaceId, id)!;
      const runOutcome = input.suppressDispatch ? null : this.dispatch(issue);
      if (issue.assigneeType === 'member' && issue.assigneeId) {
        this.hooks.notifications?.notifyAssignment({ workspaceId, issueId: id, memberId: issue.assigneeId, actorId: creatorId, title: issue.title });
      }
      return { issue, runOutcome };
    }));
  }

  async update(workspaceId: string, id: string, input: IssueInput & { expectedRevision: number; requestId: string; actorId?: string; actorType?: 'member' | 'agent' }) {
    return this.host.write((db) => withIdempotency(db, { workspaceId, requestId: input.requestId, action: 'issue.update' }, () => this.updateInTransaction(db, workspaceId, id, input)));
  }

  updateInTransaction(db: DatabaseSync, workspaceId: string, id: string, input: IssueInput & { expectedRevision: number; requestId: string; actorId?: string; actorType?: 'member' | 'agent' }) {
      const current = this.repository().byId(workspaceId, id);
      if (!current) throw new DomainError('issue_not_found', 'Issue not found');
      if (current.revision !== input.expectedRevision) throw new RevisionConflictError(id, input.expectedRevision, current.revision);
      this.validateReferences(workspaceId, input, id);
      const fields: string[] = [];
      const values: Array<string | number | null> = [];
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      const set = (key: keyof IssueInput, column: string, value: string | number | null | undefined) => {
        if (value === undefined) return;
        fields.push(`${column}=?`);
        values.push(value);
        changes[key] = { from: current[key as keyof typeof current], to: value };
      };
      if (input.title !== undefined) set('title', 'title', resolveIssueTitle(input.title, input.description ?? current.description));
      if (input.description !== undefined) set('description', 'description', input.description ?? null);
      if (input.status !== undefined) set('status', 'status', issueStatusSchema.parse(input.status));
      if (input.priority !== undefined) set('priority', 'priority', issuePrioritySchema.parse(input.priority));
      if (input.assigneeType !== undefined || input.assigneeId !== undefined) {
        set('assigneeType', 'assignee_type', input.assigneeType ?? null);
        set('assigneeId', 'assignee_id', input.assigneeId ?? null);
      }
      set('parentIssueId', 'parent_issue_id', input.parentIssueId === undefined ? undefined : input.parentIssueId ?? null);
      set('projectId', 'project_id', input.projectId === undefined ? undefined : input.projectId ?? null);
      set('stage', 'stage', input.stage === undefined ? undefined : input.stage ?? null);
      set('position', 'position', input.position);
      if (input.labelIds !== undefined) {
        db.prepare('DELETE FROM issue_labels WHERE issue_id=?').run(id);
        for (const labelId of input.labelIds) db.prepare('INSERT INTO issue_labels (issue_id,label_id) VALUES (?,?)').run(id, labelId);
        changes.labelIds = { from: undefined, to: input.labelIds };
      }
      const now = new Date().toISOString();
      const nextRevision = current.revision + 1;
      let result;
      if (fields.length > 0) {
        result = db.prepare(`UPDATE issues SET ${fields.join(',')},revision=?,updated_at=?
          WHERE id=? AND workspace_id=? AND revision=?`).run(...values, nextRevision, now, id, workspaceId, current.revision);
      } else {
        result = db.prepare('UPDATE issues SET revision=?,updated_at=? WHERE id=? AND workspace_id=? AND revision=?')
          .run(nextRevision, now, id, workspaceId, current.revision);
      }
      if (result.changes !== 1) throw new RevisionConflictError(id, current.revision, null);
      const actorId = input.actorId ?? this.workspaces.localMember(workspaceId)?.id ?? null;
      db.prepare(`INSERT INTO issue_activities (id,workspace_id,issue_id,actor_type,actor_id,kind,data_json,created_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(randomUUID(), workspaceId, id, input.actorType ?? 'member', actorId, 'issue.updated', JSON.stringify(changes), now);
      if (input.assigneeType === 'member' && input.assigneeId) this.setSubscription(db, workspaceId, id, input.assigneeId);
      appendOutbox(db, { workspaceId, type: 'issue.updated', entityId: id, entityVersion: nextRevision, occurredAt: now, payload: { changes: Object.keys(changes) } });
      const issue = this.repository().get(workspaceId, id)!;
      const assignmentChanged = input.assigneeType !== undefined || input.assigneeId !== undefined;
      const statusChanged = input.status !== undefined && input.status !== current.status;
      const runOutcome = !input.suppressDispatch && (assignmentChanged || statusChanged) ? this.dispatch(issue) : null;
      const released = statusChanged && isTerminalIssueStatus(input.status!) ? this.releaseDependents(workspaceId, id) : [];
      if (actorId && assignmentChanged && issue.assigneeType === 'member' && issue.assigneeId) {
        this.hooks.notifications?.notifyAssignment({ workspaceId, issueId: id, memberId: issue.assigneeId, actorId, title: issue.title });
      }
      if (actorId && statusChanged) {
        this.hooks.notifications?.notifyStatus({ workspaceId, issueId: id, actorId, title: issue.title, status: issue.status });
      }
      for (const property of ['priority', 'projectId', 'stage', 'parentId']) {
        if (actorId && changes[property]) this.hooks.notifications?.notifyProperty({ workspaceId, issueId: id, actorId, title: issue.title, property });
      }
      return { issue, runOutcome, released };
  }

  private releaseDependents(workspaceId: string, blockerId: string): Array<{ issueId: string; outcome: unknown }> {
    const rows = this.host.db.prepare(`SELECT target_issue_id AS id FROM issue_relations WHERE workspace_id=? AND source_issue_id=? AND type='blocked_by'`).all(workspaceId, blockerId) as unknown as Array<{ id: string }>;
    const released: Array<{ issueId: string; outcome: unknown }> = [];
    for (const row of rows) {
      const issue = this.repository().get(workspaceId, row.id);
      if (!issue) continue;
      if (issue.assigneeType === 'member' && issue.assigneeId) {
        this.hooks.notifications?.notifyBlockersDone({ workspaceId, issueId: issue.id, memberId: issue.assigneeId, title: issue.title });
        appendOutbox(this.host.db, {
          workspaceId,
          type: 'issue.blockers_done',
          entityId: issue.id,
          payload: { memberId: issue.assigneeId, blockerId },
        });
      }
      if (issue.blockedCount === 0 && shouldAutoStart(issue.status, 0) && (issue.assigneeType === 'agent' || issue.assigneeType === 'squad')) {
        released.push({ issueId: issue.id, outcome: this.dispatch(issue) });
      }
    }
    return released;
  }

  async addBlocker(workspaceId: string, issueId: string, blockerId: string, requestId: string) {
    if (issueId === blockerId) throw new DomainError('relation_cycle', 'An issue cannot block itself');
    return this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'issue.blocker.add' }, () => {
      if (!this.repository().byId(workspaceId, issueId) || !this.repository().byId(workspaceId, blockerId)) {
        throw new DomainError('issue_not_found', 'Both issues must exist in this workspace');
      }
      const visited = new Set<string>();
      let current: string | null = blockerId;
      while (current) {
        if (current === issueId) throw new DomainError('relation_cycle', 'Blocker relation would create a cycle');
        if (visited.has(current)) throw new DomainError('relation_cycle', 'Existing blocker graph contains a cycle');
        visited.add(current);
        const row = db.prepare(`SELECT source_issue_id AS id FROM issue_relations WHERE target_issue_id=? AND type='blocked_by'`).get(current) as { id: string } | undefined;
        current = row?.id ?? null;
      }
      const id = randomUUID();
      const now = new Date().toISOString();
      try {
        db.prepare(`INSERT INTO issue_relations (id,workspace_id,source_issue_id,target_issue_id,type,created_at)
          VALUES (?,?,?,?, 'blocked_by', ?)`).run(id, workspaceId, blockerId, issueId, now);
      } catch (cause) {
        if (String(cause).includes('UNIQUE')) return { id: null, issueId, blockerId, created: false };
        throw cause;
      }
      appendOutbox(db, { workspaceId, type: 'issue.relation_added', entityId: issueId, occurredAt: now, payload: { blockerId } });
      return { id, issueId, blockerId, created: true };
    }));
  }

  async removeBlocker(workspaceId: string, issueId: string, blockerId: string, requestId: string) {
    return this.host.write((db) => withIdempotency(db, { workspaceId, requestId, action: 'issue.blocker.remove' }, () => {
      const result = db.prepare(`DELETE FROM issue_relations WHERE workspace_id=? AND target_issue_id=? AND source_issue_id=? AND type='blocked_by'`)
        .run(workspaceId, issueId, blockerId);
      const now = new Date().toISOString();
      appendOutbox(db, { workspaceId, type: 'issue.relation_removed', entityId: issueId, occurredAt: now, payload: { blockerId } });
      const released = result.changes > 0 ? this.releaseDependents(workspaceId, blockerId) : [];
      const issue = this.repository().get(workspaceId, issueId);
      const outcome = issue?.blockedCount === 0 && (issue.assigneeType === 'agent' || issue.assigneeType === 'squad') ? this.dispatch(issue) : null;
      return { removed: result.changes > 0, issueId, blockerId, outcome, released };
    }));
  }

  async batchUpdate(workspaceId: string, ids: string[], input: IssueInput & {
    expectedRevisions: Record<string, number>;
    requestId: string;
    actorId?: string;
  }) {
    const results: Array<{ id: string; ok: boolean; issue?: unknown; error?: string }> = [];
    for (const id of ids) {
      try {
        const updated = await this.update(workspaceId, id, {
          ...input,
          expectedRevision: input.expectedRevisions[id] ?? -1,
          requestId: `${input.requestId}:${id}`,
        });
        results.push({ id, ok: true, issue: updated.issue });
      } catch (cause) {
        results.push({ id, ok: false, error: cause instanceof Error ? cause.message : String(cause) });
      }
    }
    return {
      results,
      succeeded: results.filter((item) => item.ok).length,
      failed: results.filter((item) => !item.ok).length,
    };
  }

  /**
   * Wakes the agent the issue is assigned to with a member's comment. Returns why it could not, so the
   * comment itself is always kept. Null when the assignee is not an agent.
   */
  dispatchCommentWake(workspaceId: string, issueId: string, commentId: string, prompt: string, authorization: { authorized?: boolean; inPlaceAuthorized?: boolean } = {}) {
    const issue = this.repository().byId(workspaceId, issueId);
    if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
    if (issue.assigneeType !== 'agent' || !issue.assigneeId) return null;
    return {
      agentId: issue.assigneeId,
      outcome: this.hooks.dispatch?.({
        workspaceId,
        issueId,
        assigneeType: 'agent',
        assigneeId: issue.assigneeId,
        triggerType: 'comment_wake',
        triggerId: commentId,
        prompt,
        ...authorization,
      }) ?? { status: 'unavailable', reason: 'dispatcher_unavailable' },
    };
  }

  dispatchMention(workspaceId: string, issueId: string, agentId: string, commentId: string, prompt: string) {
    const issue = this.repository().byId(workspaceId, issueId);
    if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
    this.validateReferences(workspaceId, { assigneeType: 'agent', assigneeId: agentId });
    return this.hooks.dispatch?.({
      workspaceId,
      issueId,
      assigneeType: 'agent',
      assigneeId: agentId,
      triggerType: 'mentioned',
      triggerId: commentId,
      prompt,
    }) ?? { status: 'unavailable', reason: 'dispatcher_unavailable' };
  }

  async subscribe(workspaceId: string, issueId: string, memberId?: string, subscribed = true): Promise<{ subscribed: boolean }> {
    if (!this.repository().byId(workspaceId, issueId)) throw new DomainError('issue_not_found', 'Issue not found');
    const target = memberId ?? this.workspaces.localMember(workspaceId)?.id;
    if (!target || !this.host.db.prepare('SELECT id FROM members WHERE id=? AND workspace_id=?').get(target, workspaceId)) {
      throw new DomainError('member_not_found', 'Member not found');
    }
    await this.host.write((db) => {
      if (subscribed) this.setSubscription(db, workspaceId, issueId, target, true);
      else db.prepare('DELETE FROM subscriptions WHERE issue_id=? AND member_id=?').run(issueId, target);
      appendOutbox(db, { workspaceId, type: 'issue.subscription', entityId: issueId, payload: { memberId: target, subscribed } });
    });
    return { subscribed };
  }

  async delete(workspaceId: string, id: string, options: { confirm: boolean; requestId: string }): Promise<{ deleted: boolean; id: string }> {
    if (!options.confirm) throw new DomainError('confirmation_required', 'Permanent issue deletion requires confirmation');
    const issue = this.repository().byId(workspaceId, id);
    if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
    await this.hooks.cancelRuns?.(workspaceId, id);
    const attachmentPaths: string[] = [];
    const workdirs: Array<{ actualPath: string; mode: string }> = [];
    const result = await this.host.write((db) => withIdempotency(db, { workspaceId, requestId: options.requestId, action: 'issue.delete' }, () => {
      const attachments = db.prepare(`SELECT relative_path FROM attachments WHERE
        (owner_type='issue' AND owner_id=?) OR (owner_type='comment' AND owner_id IN (SELECT id FROM comments WHERE issue_id=?))`)
        .all(id, id) as Array<{ relative_path: string }>;
      attachmentPaths.push(...attachments.map((row) => row.relative_path));
      const dirs = db.prepare('SELECT actual_path,mode FROM run_workdirs WHERE run_id IN (SELECT id FROM runs WHERE issue_id=?)').all(id) as Array<{ actual_path: string; mode: string }>;
      workdirs.push(...dirs.map((row) => ({ actualPath: row.actual_path, mode: row.mode })));
      db.prepare('UPDATE issues SET parent_issue_id=NULL WHERE parent_issue_id=?').run(id);
      db.prepare('DELETE FROM run_events WHERE run_id IN (SELECT id FROM runs WHERE issue_id=?)').run(id);
      db.prepare('DELETE FROM run_workdirs WHERE run_id IN (SELECT id FROM runs WHERE issue_id=?)').run(id);
      db.prepare('DELETE FROM runtime_sessions WHERE issue_id=?').run(id);
      db.prepare('UPDATE agent_audit SET run_id=NULL WHERE run_id IN (SELECT id FROM runs WHERE issue_id=?)').run(id);
      db.prepare('UPDATE runs SET retry_of=NULL WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM runs WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM inbox_snoozes WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM inbox_items WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM comments WHERE issue_id=?').run(id);
      db.prepare(`DELETE FROM attachments WHERE (owner_type='issue' AND owner_id=?)
        OR (owner_type='comment' AND owner_id IN (SELECT id FROM comments WHERE issue_id=?))`).run(id, id);
      db.prepare('DELETE FROM issue_activities WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM subscriptions WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM issue_labels WHERE issue_id=?').run(id);
      db.prepare('DELETE FROM issue_relations WHERE source_issue_id=? OR target_issue_id=?').run(id, id);
      const deleted = db.prepare('DELETE FROM issues WHERE id=? AND workspace_id=?').run(id, workspaceId);
      if (deleted.changes !== 1) throw new DomainError('issue_not_found', 'Issue not found');
      appendOutbox(db, { workspaceId, type: 'issue.deleted', entityId: id, occurredAt: new Date().toISOString() });
      return { deleted: true, id };
    }));
    if (this.hooks.stateDir) {
      const stateDir = this.hooks.stateDir;
      for (const relativePath of attachmentPaths) {
        try {
          const remaining = this.host.db.prepare('SELECT count(*) AS count FROM attachments WHERE relative_path=?').get(relativePath) as { count: number };
          if (remaining.count > 0) continue;
          const target = ownedPath(stateDir, relativePath);
          if (target) rmSync(target, { force: true });
        } catch (cause) {
          console.warn(`[multica] issue.delete attachment cleanup failed: ${cause instanceof Error ? cause.message : String(cause)}`);
        }
      }
      for (const workdir of workdirs) {
        if (workdir.mode !== 'worktree') continue;
        try {
          const target = ownedPath(path.join(stateDir, 'worktrees'), workdir.actualPath);
          if (target) rmSync(target, { recursive: true, force: true });
        } catch (cause) {
          console.warn(`[multica] issue.delete worktree cleanup failed: ${cause instanceof Error ? cause.message : String(cause)}`);
        }
      }
    }
    return result;
  }
}
