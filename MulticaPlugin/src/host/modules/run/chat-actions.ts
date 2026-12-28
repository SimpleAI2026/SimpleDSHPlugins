import { z } from 'zod';
import { idSchema } from '../../../shared/contracts/index.ts';
import type { ActionDefinition } from '../../routes/api.ts';
import type { RunService } from './service.ts';

export const chatSendSchema = z.object({
  agentId: idSchema,
  conversationId: idSchema,
  text: z.string().trim().min(1).max(65536),
  authorized: z.boolean().optional(),
  inPlaceAuthorized: z.boolean().optional(),
}).strict();

export const chatHistorySchema = z.object({
  conversationId: idSchema,
  runLimit: z.number().int().min(1).max(100).default(50),
}).strict();

export const chatThreadsSchema = z.object({
  agentId: idSchema.optional(),
  runtimeId: idSchema.optional(),
  limit: z.number().int().min(1).max(50).default(20),
}).strict();

export function createChatActions(runs: RunService): Record<string, ActionDefinition> {
  return {
    'chat.send': {
      input: chatSendSchema,
      workspaceRequired: true,
      handle: (payload, context) => runs.sendChat(context.workspaceId!, payload, { requestId: context.requestId }),
    },
    'chat.history': {
      input: chatHistorySchema,
      workspaceRequired: true,
      handle: (payload, context) => runs.chatHistory(context.workspaceId!, payload),
    },
    'chat.threads': {
      input: chatThreadsSchema,
      workspaceRequired: true,
      handle: (payload, context) => runs.chatThreads(context.workspaceId!, payload),
    },
  };
}
