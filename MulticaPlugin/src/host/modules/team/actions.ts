import { z } from 'zod';
import { idSchema } from '../../../shared/contracts/index.ts';
import type { ActionDefinition } from '../../routes/api.ts';
import type { WorkspaceService } from '../workspace/service.ts';
import type { RuntimeService } from '../../agent/providers/registry.ts';
import { agentInputSchema, agentUpdateSchema, type AgentService } from './agent-service.ts';
import { squadInputSchema, squadUpdateSchema, type SquadService } from './squad-service.ts';

export function createTeamActions(agents: AgentService, runtimes: RuntimeService, workspaces: WorkspaceService, squads: SquadService): Record<string, ActionDefinition> {
  return {
    'agent.list': {
      input: z.object({ includeArchived: z.boolean().default(false) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => agents.list(context.workspaceId!, payload.includeArchived),
    },
    'agent.get': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => agents.get(context.workspaceId!, payload.id),
    },
    'agent.create': {
      input: agentInputSchema,
      workspaceRequired: true,
      handle: (payload, context) => agents.create(context.workspaceId!, { ...payload, requestId: context.requestId }),
    },
    'agent.update': {
      input: agentUpdateSchema.extend({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => {
        const { id, ...input } = payload;
        return agents.update(context.workspaceId!, id, { ...input, requestId: context.requestId });
      },
    },
    'agent.copy': {
      input: z.object({ id: idSchema, name: z.string().trim().min(1).max(120) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => agents.copy(context.workspaceId!, payload.id, payload.name, context.requestId),
    },
    'agent.archive': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => agents.archive(context.workspaceId!, payload.id),
    },
    'agent.restore': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => agents.restore(context.workspaceId!, payload.id),
    },
    'agent.environment.set': {
      input: z.object({
        id: idSchema,
        values: z.record(z.string(), z.string()).default({}),
        persist: z.boolean().default(true),
        deleteKeys: z.array(z.string()).max(100).default([]),
      }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => agents.setEnvironment(context.workspaceId!, payload.id, payload),
    },
    'runtime.list': {
      input: z.object({}).strict(),
      workspaceRequired: true,
      handle: (_payload, context) => runtimes.list(context.workspaceId!),
    },
    'runtime.probe': {
      input: z.object({}).strict(),
      workspaceRequired: true,
      handle: (_payload, context) => runtimes.scan(context.workspaceId!),
    },
    'runtime.models': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runtimes.models(context.workspaceId!, payload.id),
    },
    'runtime.installProfile': {
      input: z.object({ id: idSchema, bundle: z.string().max(512).optional(), confirm: z.boolean() }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => runtimes.installProfile(context.workspaceId!, payload.id, { bundle: payload.bundle, confirm: payload.confirm }),
    },
    'member.list': {
      input: z.object({}).strict(),
      workspaceRequired: true,
      handle: (_payload, context) => {
        const member = workspaces.localMember(context.workspaceId!);
        return member ? [{ ...member, local: true }] : [];
      },
    },
    'squad.list': {
      input: z.object({ includeArchived: z.boolean().default(false) }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => squads.list(context.workspaceId!, payload.includeArchived),
    },
    'squad.get': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => squads.get(context.workspaceId!, payload.id),
    },
    'squad.create': {
      input: squadInputSchema,
      workspaceRequired: true,
      handle: (payload, context) => squads.create(context.workspaceId!, { ...payload, requestId: context.requestId }),
    },
    'squad.update': {
      input: squadUpdateSchema.extend({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => {
        const { id, ...input } = payload;
        return squads.update(context.workspaceId!, id, { ...input, requestId: context.requestId });
      },
    },
    'squad.archive': {
      input: z.object({ id: idSchema }).strict(),
      workspaceRequired: true,
      handle: (payload, context) => squads.archive(context.workspaceId!, payload.id),
    },
  };
}
