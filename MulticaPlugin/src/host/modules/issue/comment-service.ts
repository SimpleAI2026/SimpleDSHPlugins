import { randomUUID } from 'node:crypto';
import { appendOutbox } from '../../db/outbox.ts';
import { HostDatabase, withIdempotency } from '../../db/transaction.ts';
import type { WorkspaceService } from '../workspace/service.ts';
import type { IssueService } from './service.ts';
import type { InboxService } from '../inbox/service.ts';
import { DomainError } from './rules.ts';

export interface MentionInput {
  type: 'member' | 'agent';
  id: string;
}

export interface CommentDto {
  id: string;
  workspaceId: string;
  issueId: string;
  parentId: string | null;
  authorType: 'member' | 'agent' | 'system';
  authorId: string | null;
  content: string;
  sourceRunId: string | null;
  revision: number;
  deleted: number;
  createdAt: string;
  updatedAt: string;
}

export class CommentService {
  private readonly host: HostDatabase;
  private readonly workspaces: WorkspaceService;
  private readonly issues: IssueService;
  private readonly notifications?: InboxService;

  constructor(host: HostDatabase, workspaces: WorkspaceService, issues: IssueService, notifications?: InboxService) {
    this.host = host;
    this.workspaces = workspaces;
    this.issues = issues;
    this.notifications = notifications;
  }

  private validateMention(workspaceId: string, mention: MentionInput): void {
    const table = mention.type === 'member' ? 'members' : 'agents';
    const active = mention.type === 'agent' ? ' AND archived_at IS NULL' : '';
    const row = this.host.db.prepare(`SELECT id FROM ${table} WHERE id=? AND workspace_id=?${active}`).get(mention.id, workspaceId);
    if (!row) throw new DomainError('mention_unavailable', `Mentioned ${mention.type} is unavailable`);
  }

  add(workspaceId: string, input: Parameters<CommentService['addInTransaction']>[1]) {
    return this.host.write((db) => this.addWithDb(db, workspaceId, input));
  }

  addInTransaction(workspaceId: string, input: {
    issueId: string;
    content: string;
    parentId?: string | null;
    authorType?: 'member' | 'agent';
    authorId?: string;
    sourceRunId?: string | null;
    mentions?: MentionInput[];
    wakeAssignee?: boolean;
    requestId: string;
  }) {
    return this.addWithDb(this.host.db, workspaceId, input);
  }

  /** Wakes the assignee for an already saved comment, after the user granted the permission it needed. */
  wake(workspaceId: string, input: { issueId: string; commentId: string; authorized?: boolean; inPlaceAuthorized?: boolean; requestId: string }) {
    return this.host.write((db) => withIdempotency(db, { workspaceId, requestId: input.requestId, action: 'issue.wake' }, () => {
      const comment = db.prepare(`SELECT content FROM comments WHERE id=? AND workspace_id=? AND issue_id=? AND author_type='member' AND deleted=0`)
        .get(input.commentId, workspaceId, input.issueId) as { content: string } | undefined;
      if (!comment) throw new DomainError('comment_not_found', 'Comment not found on this issue');
      // A second confirmation (lost response, another window) must not start the comment twice.
      const started = db.prepare('SELECT id FROM runs WHERE workspace_id=? AND issue_id=? AND trigger_id=? ORDER BY created_at,id LIMIT 1')
        .get(workspaceId, input.issueId, input.commentId) as { id: string } | undefined;
      if (started) return { status: 'coalesced', runId: started.id, reason: 'already_woken' };
      const woken = this.issues.dispatchCommentWake(workspaceId, input.issueId, input.commentId, comment.content, {
        authorized: input.authorized, inPlaceAuthorized: input.inPlaceAuthorized,
      });
      return woken?.outcome ?? { status: 'blocked', reason: 'assignee_mismatch' };
    }));
  }

  private addWithDb(db: HostDatabase['db'], workspaceId: string, input: {
    issueId: string;
    content: string;
    parentId?: string | null;
    authorType?: 'member' | 'agent';
    authorId?: string;
    sourceRunId?: string | null;
    mentions?: MentionInput[];
    wakeAssignee?: boolean;
    requestId: string;
  }) {
    if (!input.content.trim()) throw new DomainError('empty_comment', 'Comment content is required');
    if (input.content.length > 65536) throw new DomainError('comment_too_large', 'Comment exceeds 65,536 characters');
    return withIdempotency(db, { workspaceId, requestId: input.requestId, action: 'issue.comment' }, () => {
      const issue = this.issues.repository().byId(workspaceId, input.issueId);
      if (!issue) throw new DomainError('issue_not_found', 'Issue not found');
      if (input.parentId) {
        const parent = db.prepare('SELECT id FROM comments WHERE id=? AND issue_id=?').get(input.parentId, input.issueId);
        if (!parent) throw new DomainError('comment_parent_not_found', 'Parent comment must belong to the same issue');
      }
      const authorType = input.authorType ?? 'member';
      const authorId = input.authorId ?? (authorType === 'member' ? this.workspaces.localMember(workspaceId)?.id : undefined);
      if (!authorId) throw new DomainError('author_unavailable', 'Comment author is unavailable');
      const authorTable = authorType === 'member' ? 'members' : 'agents';
      if (!db.prepare(`SELECT id FROM ${authorTable} WHERE id=? AND workspace_id=?`).get(authorId, workspaceId)) {
        throw new DomainError('author_unavailable', 'Comment author is not in this workspace');
      }
      if (input.sourceRunId) {
        const run = db.prepare('SELECT id FROM runs WHERE id=? AND workspace_id=? AND issue_id=?').get(input.sourceRunId, workspaceId, input.issueId);
        if (!run) throw new DomainError('run_not_found', 'Source run must belong to this issue');
      }
      const mentions = [...new Map((input.mentions ?? []).map((mention) => [`${mention.type}:${mention.id}`, mention])).values()];
      for (const mention of mentions) this.validateMention(workspaceId, mention);
      const now = new Date().toISOString();
      const id = randomUUID();
      db.prepare(`INSERT INTO comments (id,workspace_id,issue_id,parent_id,author_type,author_id,content,source_run_id,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id, workspaceId, input.issueId, input.parentId ?? null, authorType, authorId, input.content, input.sourceRunId ?? null, now, now);
      if (authorType === 'member') {
        db.prepare(`INSERT INTO subscriptions (workspace_id,issue_id,member_id,explicit,created_at) VALUES (?,?,?,1,?)
          ON CONFLICT(issue_id,member_id) DO UPDATE SET explicit=1`).run(workspaceId, input.issueId, authorId, now);
      }
      const runOutcomes: Array<{ agentId: string; outcome: unknown }> = [];
      for (const mention of mentions) {
        if (mention.type === 'member') {
          db.prepare(`INSERT INTO subscriptions (workspace_id,issue_id,member_id,explicit,created_at) VALUES (?,?,?,1,?)
            ON CONFLICT(issue_id,member_id) DO UPDATE SET explicit=1`).run(workspaceId, input.issueId, mention.id, now);
          appendOutbox(db, {
            workspaceId,
            type: 'issue.mentioned',
            entityId: input.issueId,
            occurredAt: now,
            payload: { memberId: mention.id, commentId: id, actorId: authorId },
          });
        } else {
          runOutcomes.push({
            agentId: mention.id,
            outcome: this.issues.dispatchMention(workspaceId, input.issueId, mention.id, id, input.content),
          });
        }
      }
      // An explicit agent mention already says who should act.
      if (input.wakeAssignee && authorType === 'member' && !mentions.some((mention) => mention.type === 'agent')) {
        const woken = this.issues.dispatchCommentWake(workspaceId, input.issueId, id, input.content);
        if (woken) runOutcomes.push(woken);
      }
      appendOutbox(db, {
        workspaceId,
        type: 'issue.commented',
        entityId: input.issueId,
        occurredAt: now,
        payload: { commentId: id, authorType, authorId, sourceRunId: input.sourceRunId ?? null },
      });
      const mentionedMembers = mentions.filter((mention) => mention.type === 'member').map((mention) => mention.id);
      this.notifications?.notifyComment({
        workspaceId, issueId: input.issueId, actorType: authorType, actorId: authorId, title: issue.title, body: input.content, commentId: id,
        excludeRecipientIds: mentionedMembers,
      });
      for (const memberId of mentionedMembers) {
        this.notifications?.notifyMention({
          workspaceId, issueId: input.issueId, memberId, actorType: authorType, actorId: authorId, title: issue.title, body: input.content, commentId: id,
        });
      }
      const comment = db.prepare(`SELECT id,workspace_id AS workspaceId,issue_id AS issueId,parent_id AS parentId,
        author_type AS authorType,author_id AS authorId,content,source_run_id AS sourceRunId,revision,deleted,
        created_at AS createdAt,updated_at AS updatedAt FROM comments WHERE id=?`).get(id) as unknown as CommentDto;
      return { comment, mentions, runOutcomes };
    });
  }

  list(workspaceId: string, issueId: string) {
    if (!this.issues.repository().byId(workspaceId, issueId)) throw new DomainError('issue_not_found', 'Issue not found');
    return this.host.db.prepare(`SELECT id,workspace_id AS workspaceId,issue_id AS issueId,parent_id AS parentId,
      author_type AS authorType,author_id AS authorId,content,source_run_id AS sourceRunId,revision,deleted,
      created_at AS createdAt,updated_at AS updatedAt FROM comments WHERE workspace_id=? AND issue_id=? ORDER BY created_at ASC, id ASC`).all(workspaceId, issueId) as unknown as CommentDto[];
  }

  activity(workspaceId: string, issueId: string) {
    if (!this.issues.repository().byId(workspaceId, issueId)) throw new DomainError('issue_not_found', 'Issue not found');
    const comments = this.host.db.prepare(`SELECT id,created_at AS createdAt,'comment' AS kind,content AS text,author_type AS actorType,author_id AS actorId,source_run_id AS runId
      FROM comments WHERE workspace_id=? AND issue_id=?`).all(workspaceId, issueId);
    const activities = this.host.db.prepare(`SELECT id,created_at AS createdAt,kind,data_json AS data,
      json_extract(data_json,'$.runId') AS runId,actor_type AS actorType,actor_id AS actorId
      FROM issue_activities WHERE workspace_id=? AND issue_id=?`).all(workspaceId, issueId);
    const runs = this.host.db.prepare(`SELECT id,created_at AS createdAt,'run' AS kind,status,output,error,agent_id AS agentId
      FROM runs WHERE workspace_id=? AND issue_id=?`).all(workspaceId, issueId);
    return [...comments, ...activities, ...runs].sort((a, b) => {
      const left = String((a as { createdAt: unknown }).createdAt);
      const right = String((b as { createdAt: unknown }).createdAt);
      return left.localeCompare(right);
    });
  }
}
