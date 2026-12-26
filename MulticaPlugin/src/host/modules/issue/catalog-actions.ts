import { z } from 'zod';
import type { ActionDefinition } from '../../routes/api.ts';
import type { CatalogService } from './catalog-service.ts';

export function createCatalogActions(service: CatalogService): Record<string, ActionDefinition> {
  return {
    'project.list': { input: z.object({}).strict(), workspaceRequired: true, handle: (_payload, context) => service.listProjects(context.workspaceId!) },
    'project.create': {
      input: z.object({ name: z.string().min(1).max(120), description: z.string().nullable().optional(), localRoot: z.string().optional() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.createProject({ ...payload, workspaceId: context.workspaceId!, requestId: context.requestId }),
    },
    'label.list': { input: z.object({}).strict(), workspaceRequired: true, handle: (_payload, context) => service.listLabels(context.workspaceId!) },
    'label.create': {
      input: z.object({ name: z.string().min(1).max(80), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => service.createLabel({ ...payload, workspaceId: context.workspaceId!, requestId: context.requestId }),
    },
  };
}
