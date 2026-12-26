import { z } from 'zod';

export const providerIdSchema = z.enum(['claude', 'codex', 'antigravity', 'kimi', 'dsh']);
export type ProviderId = z.infer<typeof providerIdSchema>;

export const modelEffortSchema = z.object({
  id: z.string().min(1).max(128),
  label: z.string().min(1).max(128),
  description: z.string().max(512).optional(),
}).strict();
export type ModelEffort = z.infer<typeof modelEffortSchema>;

export const modelDescriptorSchema = z.object({
  id: z.string().min(1).max(512),
  label: z.string().min(1).max(512),
  provider: z.string().min(1).max(128).optional(),
  isDefault: z.boolean().default(false),
  efforts: z.array(modelEffortSchema).default([]),
  defaultEffort: z.string().max(128).optional(),
}).strict();
export type ModelDescriptor = z.infer<typeof modelDescriptorSchema>;

export const modelCatalogStatusSchema = z.enum(['ready', 'empty', 'unavailable', 'error']);
export type ModelCatalogStatus = z.infer<typeof modelCatalogStatusSchema>;

export const modelCatalogResultSchema = z.object({
  status: modelCatalogStatusSchema,
  items: z.array(modelDescriptorSchema),
  currentModelId: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
}).strict();
export type ModelCatalogResult = z.infer<typeof modelCatalogResultSchema>;

export const providerCapabilitiesSchema = z.object({
  structuredEvents: z.boolean(),
  resume: z.boolean(),
  steering: z.boolean(),
  modelCatalog: z.boolean(),
  interrupt: z.boolean(),
});
export type ProviderCapabilities = z.infer<typeof providerCapabilitiesSchema>;

export const tokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  cacheReadTokens: z.number().int().nonnegative().optional(),
  cacheWriteTokens: z.number().int().nonnegative().optional(),
}).strict();
export type TokenUsage = z.infer<typeof tokenUsageSchema>;

export const providerEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('status'), status: z.string(), sessionId: z.string().optional() }),
  z.object({ type: z.literal('message'), content: z.string(), delta: z.boolean().default(false) }),
  z.object({ type: z.literal('thinking'), content: z.string(), delta: z.boolean().default(false) }),
  z.object({ type: z.literal('tool_use'), callId: z.string(), tool: z.string(), input: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal('tool_result'), callId: z.string(), tool: z.string(), output: z.string(), failed: z.boolean().optional() }),
  z.object({ type: z.literal('usage'), model: z.string(), usage: tokenUsageSchema }),
  z.object({ type: z.literal('error'), message: z.string(), code: z.string().optional(), retryable: z.boolean().default(false) }),
  z.object({ type: z.literal('unknown'), providerType: z.string(), raw: z.unknown() }),
]);
export type ProviderEvent = z.infer<typeof providerEventSchema>;

export const providerResultSchema = z.object({
  status: z.enum(['completed', 'failed', 'cancelled']),
  output: z.string(),
  error: z.string().nullable(),
  durationMs: z.number().int().nonnegative(),
  sessionId: z.string().nullable(),
  continuity: z.enum(['new', 'resumed', 'fresh-fallback']),
  failureReason: z.string().nullable().optional(),
  retryable: z.boolean().optional(),
  usage: z.record(z.string(), tokenUsageSchema),
  effectiveModel: z.string().nullable().optional(),
  effectiveReasoningEffort: z.string().nullable().optional(),
});
export type ProviderResult = z.infer<typeof providerResultSchema>;

export const runEventSchema = z.object({
  id: z.string().uuid(),
  runId: z.string().uuid(),
  sequence: z.number().int().positive(),
  provider: providerIdSchema,
  providerType: z.string().min(1),
  event: providerEventSchema,
  truncated: z.boolean().default(false),
  omittedBytes: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime({ offset: true }),
});
export type RunEvent = z.infer<typeof runEventSchema>;
