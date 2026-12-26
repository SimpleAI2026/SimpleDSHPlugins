import { z } from 'zod';

export const AGENT_BRIDGE_VERSION = 1;
export const AGENT_BRIDGE_MAX_MESSAGE_BYTES = 64 * 1024;

const base = {
  version: z.literal(AGENT_BRIDGE_VERSION),
  requestId: z.string().uuid(),
  runId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  token: z.string().min(16).max(128),
};

export const bridgeRequestSchema = z.discriminatedUnion('action', [
  z.object({
    ...base,
    action: z.literal('issue.comment'),
    payload: z.object({ issueId: z.string().uuid(), content: z.string().min(1).max(32768), parentId: z.string().uuid().nullable().optional() }).strict(),
  }).strict(),
  z.object({
    ...base,
    action: z.literal('issue.status'),
    payload: z.object({ issueId: z.string().uuid(), status: z.enum(['todo', 'in_progress', 'in_review', 'blocked']) }).strict(),
  }).strict(),
  z.object({
    ...base,
    action: z.literal('squad.delegate'),
    payload: z.object({ issueId: z.string().uuid(), agentId: z.string().uuid(), prompt: z.string().trim().min(1).max(32768) }).strict(),
  }).strict(),
]);

export type BridgeRequest = z.infer<typeof bridgeRequestSchema>;
export type BridgeAction = BridgeRequest['action'];

export const bridgeResponseSchema = z.object({
  version: z.literal(AGENT_BRIDGE_VERSION),
  requestId: z.string().uuid().nullable(),
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }).optional(),
}).strict();

export type BridgeResponse = z.infer<typeof bridgeResponseSchema>;
