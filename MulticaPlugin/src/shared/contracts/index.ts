import { z } from 'zod';
import { issuePrioritySchema, issueStatusSchema, runStatusSchema } from '../domain/index.ts';
export type { IssueStatus, IssuePriority, RunStatus } from '../domain/index.ts';

export const CONTRACT_VERSION = 1 as const;
export const idSchema = z.string().uuid();
export const isoDateTimeSchema = z.string().datetime({ offset: true });
export const requestIdSchema = z.string().min(1).max(128);

export const workspaceSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(120),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(64),
  description: z.string().nullable(),
  issuePrefix: z.string().regex(/^[A-Z][A-Z0-9]*$/).max(16),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const issueSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  number: z.number().int().positive(),
  identifier: z.string().min(1),
  title: z.string().min(1).max(1024),
  description: z.string().max(65536).nullable(),
  status: issueStatusSchema,
  priority: issuePrioritySchema,
  assigneeType: z.enum(['member', 'agent', 'squad']).nullable(),
  assigneeId: idSchema.nullable(),
  creatorType: z.enum(['member', 'agent']),
  creatorId: idSchema,
  parentIssueId: idSchema.nullable(),
  projectId: idSchema.nullable(),
  revision: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Issue = z.infer<typeof issueSchema>;

export const runSchema = z.object({
  id: idSchema,
  workspaceId: idSchema,
  issueId: idSchema.nullable(),
  agentId: idSchema,
  runtimeId: idSchema,
  status: runStatusSchema,
  attempt: z.number().int().positive(),
  retryOf: idSchema.nullable(),
  providerSessionId: z.string().nullable(),
  failureReason: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  completedAt: isoDateTimeSchema.nullable(),
});
export type Run = z.infer<typeof runSchema>;

export const multicaErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  field: z.string().optional(),
  retryable: z.boolean(),
  revision: z.number().int().nonnegative().optional(),
});
export type MulticaError = z.infer<typeof multicaErrorSchema>;

export const multicaEventSchema = z.object({
  seq: z.number().int().positive(),
  workspaceId: idSchema,
  type: z.string().min(1).max(120),
  entityId: z.string().min(1).nullable(),
  entityVersion: z.number().int().nonnegative().nullable(),
  occurredAt: isoDateTimeSchema,
  payload: z.record(z.string(), z.unknown()).optional(),
});
export type MulticaEvent = z.infer<typeof multicaEventSchema>;

export function multicaRequestSchema<T extends z.ZodType>(payloadSchema: T) {
  return z.object({
    contractVersion: z.literal(CONTRACT_VERSION),
    action: z.string().min(1).max(120),
    workspaceId: idSchema.optional(),
    requestId: requestIdSchema,
    payload: payloadSchema,
  }).strict();
}

export const eventsPullInputSchema = z.object({
  afterSeq: z.number().int().nonnegative(),
  limit: z.number().int().min(1).max(1000).default(200),
  workspaceId: idSchema,
}).strict();

export const eventsPullResultSchema = z.object({
  events: z.array(multicaEventSchema),
  nextSeq: z.number().int().nonnegative(),
  reset: z.boolean(),
  hasMore: z.boolean(),
  pollMs: z.number().int().positive().optional(),
  hiddenPollMs: z.number().int().positive().optional(),
});
export type EventsPullResult = z.infer<typeof eventsPullResultSchema>;

export const uiIntentSchema = z.object({
  seq: z.number().int().positive(),
  area: z.enum(['inbox', 'issues', 'team']),
  workspaceId: idSchema.optional(),
  issueId: idSchema.optional(),
  runId: idSchema.optional(),
  teamSection: z.enum(['agents', 'runtimes', 'members', 'squads']).optional(),
});
export type UiIntent = z.infer<typeof uiIntentSchema>;
