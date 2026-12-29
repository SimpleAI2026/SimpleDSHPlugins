import { z } from 'zod';
import { idSchema } from '../../../shared/contracts/index.ts';
import { issueWakeInput } from '../../../shared/contracts/actions.ts';
import type { ActionDefinition } from '../../routes/api.ts';
import type { CommentService } from './comment-service.ts';
import type { AttachmentService } from './attachment-service.ts';

export function createDiscussionActions(comments: CommentService, attachments: AttachmentService): Record<string, ActionDefinition> {
  return {
    'issue.comment': {
      input: z.object({
        issueId: idSchema,
        content: z.string().min(1).max(65536),
        parentId: idSchema.nullable().optional(),
        mentions: z.array(z.object({ type: z.enum(['member', 'agent']), id: idSchema }).strict()).max(20).optional(),
        wakeAssignee: z.boolean().optional(),
      }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => comments.add(context.workspaceId!, { ...payload, requestId: context.requestId }),
    },
    'issue.wake': {
      input: issueWakeInput,
      workspaceRequired: true,
      handle: (payload, context) => comments.wake(context.workspaceId!, { ...payload, requestId: context.requestId }),
    },
    'issue.comments': {
      input: z.object({ issueId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => comments.list(context.workspaceId!, payload.issueId),
    },
    'issue.activity': {
      input: z.object({ issueId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => comments.activity(context.workspaceId!, payload.issueId),
    },
    'attachment.create': {
      input: z.object({
        ownerType: z.enum(['issue', 'comment']),
        ownerId: idSchema,
        filename: z.string().min(1).max(255),
        contentType: z.string().min(1).max(255),
        contentBase64: z.string().max(7_000_000),
      }).strict(),
      workspaceRequired: true,
      handle: async (payload, context) => attachments.create({
        workspaceId: context.workspaceId!,
        ownerType: payload.ownerType,
        ownerId: payload.ownerId,
        filename: payload.filename,
        contentType: payload.contentType,
        bytes: Buffer.from(payload.contentBase64, 'base64'),
      }),
    },
    'attachment.list': {
      input: z.object({ ownerType: z.enum(['issue', 'comment']), ownerId: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => attachments.list(context.workspaceId!, payload.ownerType, payload.ownerId),
    },
    'attachment.get': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => {
        const { metadata, bytes } = attachments.read(context.workspaceId!, payload.id);
        return { metadata, contentBase64: Buffer.from(bytes).toString('base64') };
      },
    },
  };
}
