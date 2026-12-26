import { z } from 'zod';
import type { ActionDefinition } from '../../routes/api.ts';
import type { WorkspaceService } from './service.ts';

const clientInput = z.object({ clientId: z.string().min(1).max(128).default('default') }).strict();

export function createWorkspaceActions(service: WorkspaceService, options: { locale?: 'followDSH' | 'zh-CN' | 'en' } = {}): Record<string, ActionDefinition> {
  return {
    'workspace.list': {
      input: clientInput,
      workspaceRequired: false,
      handle: (payload) => ({ ...service.list(payload.clientId), ...(options.locale ? { locale: options.locale } : {}) }),
    },
    'workspace.current': {
      input: clientInput,
      workspaceRequired: false,
      handle: (payload) => service.current(payload.clientId),
    },
    'workspace.create': {
      input: z.object({
        name: z.string().min(1).max(120),
        slug: z.string().max(64).optional(),
        description: z.string().nullable().optional(),
        issuePrefix: z.string().max(16).optional(),
      }).strict(),
      workspaceRequired: false,
      handle: (payload, context) => service.create({
        ...payload,
        requestId: context.requestId,
        idempotencyWorkspaceId: service.current().id,
      }),
    },
    'workspace.update': {
      input: z.object({ name: z.string().min(1).max(120) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.rename(context.workspaceId!, payload.name, context.requestId),
    },
    'workspace.switch': {
      input: clientInput,
      workspaceRequired: true,
      handle: (payload, context) => service.switch(context.workspaceId!, payload.clientId),
    },
  };
}
