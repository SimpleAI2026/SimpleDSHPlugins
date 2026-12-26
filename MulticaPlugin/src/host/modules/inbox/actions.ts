import { z } from 'zod';
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from '../../../shared/domain/index.ts';
import { idSchema } from '../../../shared/contracts/index.ts';
import type { ActionDefinition } from '../../routes/api.ts';
import type { WorkspaceService } from '../workspace/service.ts';
import type { InboxService } from './service.ts';
import type { InboxTriageService } from './triage-service.ts';

const idOrIssue = { id: idSchema.optional(), issueId: idSchema.optional() };

export function createInboxActions(inbox: InboxService, workspaces: WorkspaceService, triage?: InboxTriageService): Record<string, ActionDefinition> {
  const member = (workspaceId: string | undefined) => {
    const value = workspaceId ? workspaces.localMember(workspaceId) : null;
    if (!value) throw new Error('Local member not found');
    return value.id;
  };
  return {
    'inbox.list': {
      input: z.object({
        view: z.enum(['inbox', 'snoozed', 'archived']).default('inbox'),
        types: z.array(z.string()).optional(),
        actorId: idSchema.optional(),
        since: z.string().datetime({ offset: true }).optional(),
        status: z.enum(ISSUE_STATUSES).optional(),
        priority: z.enum(ISSUE_PRIORITIES).optional(),
        limit: z.number().int().min(1).max(100).default(50),
        cursor: z.number().int().nonnegative().default(0),
      }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.list(context.workspaceId!, member(context.workspaceId), payload),
    },
    'inbox.count': {
      input: z.object({}).strict(),
      workspaceRequired: true,
      handle: (_payload, context) => inbox.count(context.workspaceId!, member(context.workspaceId)),
    },
    'inbox.read': {
      input: z.object(idOrIssue).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.mark(context.workspaceId!, member(context.workspaceId), { ...payload, read: true }),
    },
    'inbox.unread': {
      input: z.object(idOrIssue).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.mark(context.workspaceId!, member(context.workspaceId), { ...payload, read: false }),
    },
    'inbox.archive': {
      input: z.object(idOrIssue).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.archive(context.workspaceId!, member(context.workspaceId), { ...payload, archived: true }),
    },
    'inbox.restore': {
      input: z.object(idOrIssue).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.archive(context.workspaceId!, member(context.workspaceId), { ...payload, archived: false }),
    },
    'inbox.done_archive': {
      input: z.object({ issueId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => {
        if (!triage) throw new Error('Inbox triage coordinator is unavailable');
        return triage.doneArchive(context.workspaceId!, member(context.workspaceId), payload.issueId, context.requestId);
      },
    },
    'inbox.unsubscribe_archive': {
      input: z.object({ issueId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.unsubscribeArchive(context.workspaceId!, member(context.workspaceId), payload.issueId),
    },
    'inbox.snooze': {
      input: z.object({ issueId: idSchema, until: z.string().datetime({ offset: true }) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.snooze(context.workspaceId!, member(context.workspaceId), payload.issueId, payload.until),
    },
    'inbox.unsnooze': {
      input: z.object({ issueId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.unsnooze(context.workspaceId!, member(context.workspaceId), payload.issueId),
    },
    'inbox.bulk': {
      input: z.object({ action: z.enum(['read_all', 'archive_read', 'archive_completed', 'archive_all']), confirm: z.boolean().optional() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.bulk(context.workspaceId!, member(context.workspaceId), payload),
    },
    'inbox.undo': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => triage ? triage.undo(context.workspaceId!, member(context.workspaceId), payload.id, context.requestId) : inbox.undo(context.workspaceId!, member(context.workspaceId), payload.id),
    },
    'inbox.preferences.get': {
      input: z.object({}).strict(),
      workspaceRequired: true,
      handle: (_payload, context) => inbox.preferences(context.workspaceId!, member(context.workspaceId)),
    },
    'inbox.preferences.set': {
      input: z.object({ kind: z.enum(['comments', 'mentions', 'assignments', 'status_changes', 'properties', 'agent_failures', 'blockers_done']), enabled: z.boolean() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.setPreference(context.workspaceId!, member(context.workspaceId), payload.kind, payload.enabled),
    },
    'agent.inbox.list': {
      input: z.object({ runId: idSchema, agentId: idSchema, memberId: idSchema, view: z.enum(['inbox', 'snoozed', 'archived']).default('inbox'), limit: z.number().int().min(1).max(100).default(50), cursor: z.number().int().nonnegative().default(0) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.agentList(context.workspaceId!, payload.runId, payload.agentId, payload.memberId, payload),
    },
    'agent.inbox.read': {
      input: z.object({ runId: idSchema, agentId: idSchema, memberId: idSchema, ...idOrIssue }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => inbox.agentMark(context.workspaceId!, payload.runId, payload.agentId, payload.memberId, { id: payload.id, issueId: payload.issueId, read: true }),
    },
  };
}
