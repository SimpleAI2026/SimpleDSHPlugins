import { z } from 'zod';
import { RUN_STATUSES } from '../../../shared/domain/index.ts';
import { idSchema } from '../../../shared/contracts/index.ts';
import type { ActionDefinition } from '../../routes/api.ts';
import type { RunService } from './service.ts';
import type { RunRecoveryService } from './recovery.ts';

export function createRunActions(runs: RunService, options: { eventBatchLimit?: number; recovery?: RunRecoveryService } = {}): Record<string, ActionDefinition> {
  return {
    'run.list': {
      input: z.object({ issueId: idSchema.optional(), status: z.enum(RUN_STATUSES).optional(), agentId: idSchema.optional(), runtimeId: idSchema.optional(), limit: z.number().int().min(1).max(200).default(100) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runs.list(context.workspaceId!, payload),
    },
    'run.get': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runs.get(context.workspaceId!, payload.id),
    },
    'run.events': {
      input: z.object({ runId: idSchema, afterSequence: z.number().int().nonnegative().default(0), limit: z.number().int().min(1).max(1000).default(500) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runs.events(context.workspaceId!, payload.runId, payload.afterSequence, Math.min(payload.limit, options.eventBatchLimit ?? payload.limit)),
    },
    'run.dispatch': {
      input: z.object({ issueId: idSchema, assigneeType: z.enum(['agent', 'squad']), assigneeId: idSchema, prompt: z.string().min(1).max(65536).optional(), authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runs.dispatch({
        workspaceId: context.workspaceId!,
        issueId: payload.issueId,
        assigneeType: payload.assigneeType,
        assigneeId: payload.assigneeId,
        triggerType: 'manual',
        prompt: payload.prompt ?? 'Continue the issue',
        authorized: payload.authorized,
        inPlaceAuthorized: payload.inPlaceAuthorized,
      }),
    },
    'run.cancel': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runs.cancel(context.workspaceId!, payload.id),
    },
    'run.retry': {
      input: z.object({ id: idSchema, fresh: z.boolean().default(false), authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => options.recovery
        ? options.recovery.retry(context.workspaceId!, payload.id, {
          fresh: payload.fresh,
          authorized: payload.authorized,
          inPlaceAuthorized: payload.inPlaceAuthorized,
          requestId: context.requestId,
        })
        : runs.retry(context.workspaceId!, payload.id, {
          fresh: payload.fresh,
          authorized: payload.authorized,
          inPlaceAuthorized: payload.inPlaceAuthorized,
          requestId: context.requestId,
        }),
    },
    'run.steer': {
      input: z.object({ id: idSchema, guidance: z.string().min(1).max(65536), authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runs.steer(context.workspaceId!, payload.id, payload.guidance, {
        authorized: payload.authorized,
        inPlaceAuthorized: payload.inPlaceAuthorized,
      }),
    },
  };
}
