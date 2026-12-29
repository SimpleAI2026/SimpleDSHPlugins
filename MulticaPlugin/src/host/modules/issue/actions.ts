import { z } from 'zod';
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from '../../../shared/domain/index.ts';
import { idSchema } from '../../../shared/contracts/index.ts';
import type { ActionDefinition } from '../../routes/api.ts';
import type { IssueService } from './service.ts';

const issueFields = {
  title: z.string().max(1024).nullable().optional(),
  description: z.string().max(65536).nullable().optional(),
  status: z.enum(ISSUE_STATUSES).optional(),
  priority: z.enum(ISSUE_PRIORITIES).optional(),
  assigneeType: z.enum(['member', 'agent', 'squad']).nullable().optional(),
  assigneeId: idSchema.nullable().optional(),
  parentIssueId: idSchema.nullable().optional(),
  projectId: idSchema.nullable().optional(),
  labelIds: z.array(idSchema).max(100).optional(),
  stage: z.number().int().positive().nullable().optional(),
  position: z.number().optional(),
};

export function createIssueActions(service: IssueService): Record<string, ActionDefinition> {
  return {
    'issue.list': {
      input: z.object({
        statuses: z.array(z.enum(ISSUE_STATUSES)).optional(),
        priorities: z.array(z.enum(ISSUE_PRIORITIES)).optional(),
        assigneeType: z.enum(['member', 'agent', 'squad']).optional(),
        assigneeId: idSchema.optional(),
        projectId: idSchema.optional(),
        parentId: idSchema.optional(),
        labelIds: z.array(idSchema).optional(),
        query: z.string().max(512).optional(),
        view: z.enum(['all', 'my-work', 'working', 'subscribed']).default('all'),
        memberId: idSchema.optional(),
        limit: z.number().int().min(1).max(200).default(100),
        cursor: z.number().int().nonnegative().default(0),
        sort: z.enum(['updated', 'attention']).optional(),
      }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.list(context.workspaceId!, payload),
    },
    'assignee.list': {
      input: z.object({}).strict(),
      workspaceRequired: true,
      handle: (_payload, context) => service.listAssignees(context.workspaceId!),
    },
    'issue.get': {
      input: z.object({ id: z.string().min(1) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.get(context.workspaceId!, payload.id),
    },
    'issue.create': {
      input: z.object(issueFields).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.create(context.workspaceId!, { ...payload, requestId: context.requestId }),
    },
    'issue.update': {
      input: z.object({ id: idSchema, expectedRevision: z.number().int().nonnegative(), ...issueFields }).strict(),
      workspaceRequired: true,
      authorize: (payload, workspaceId) => Boolean(workspaceId && service.get(workspaceId, payload.id)),
      handle: (payload, context) => service.update(context.workspaceId!, payload.id, { ...payload, requestId: context.requestId }),
    },
    'issue.delete': {
      input: z.object({ id: idSchema, confirm: z.literal(true) }).strict(),
      workspaceRequired: true,
      authorize: (payload, workspaceId) => Boolean(workspaceId && service.get(workspaceId, payload.id)),
      handle: (payload, context) => service.delete(context.workspaceId!, payload.id, { confirm: payload.confirm, requestId: context.requestId }),
    },
    'issue.batch': {
      input: z.object({
        ids: z.array(idSchema).min(1).max(100),
        expectedRevisions: z.record(z.string(), z.number().int().nonnegative()),
        ...issueFields,
      }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.batchUpdate(context.workspaceId!, payload.ids, { ...payload, requestId: context.requestId }),
    },
    'issue.relation.add': {
      input: z.object({ issueId: idSchema, blockerId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.addBlocker(context.workspaceId!, payload.issueId, payload.blockerId, context.requestId),
    },
    'issue.relation.remove': {
      input: z.object({ issueId: idSchema, blockerId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.removeBlocker(context.workspaceId!, payload.issueId, payload.blockerId, context.requestId),
    },
    'issue.subscribe': {
      input: z.object({ issueId: idSchema, subscribed: z.boolean() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.subscribe(context.workspaceId!, payload.issueId, undefined, payload.subscribed),
    },
  };
}
