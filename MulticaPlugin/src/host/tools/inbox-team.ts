import { defineTool } from '@deepseek-ai/dsh-tools';
import type { WorkspaceService } from '../modules/workspace/service.ts';
import type { InboxService } from '../modules/inbox/service.ts';
import type { AgentService } from '../modules/team/agent-service.ts';
import type { SquadService } from '../modules/team/squad-service.ts';
import type { RuntimeService } from '../agent/providers/registry.ts';
import { confirmation, output, presentCall, presentResult, requestId, throwIfAborted } from './tool-utils.ts';

export function createInboxTool(inbox: InboxService, workspaces: WorkspaceService) {
  return defineTool({
    name: 'multica_inbox',
    description: 'Read the local owner’s Multica Inbox and apply read, archive, restore, snooze, bulk, or notification-preference operations. Results include actual changed counts.',
    parameters: {
      action: { type: 'string', required: true, enum: ['list', 'count', 'read', 'unread', 'archive', 'restore', 'snooze', 'unsnooze', 'bulk', 'preferences.get', 'preferences.set'] },
      workspaceId: { type: 'string' },
      view: { type: 'string', enum: ['inbox', 'snoozed', 'archived'] },
      id: { type: 'string' },
      issueId: { type: 'string' },
      until: { type: 'string' },
      bulkAction: { type: 'string', enum: ['read_all', 'archive_read', 'archive_completed', 'archive_all'] },
      confirm: { type: 'boolean' },
      kind: { type: 'string', enum: ['comments', 'mentions', 'assignments', 'status_changes', 'properties', 'agent_failures', 'blockers_done'] },
      enabled: { type: 'boolean' },
      limit: { type: 'integer' },
      cursor: { type: 'integer' },
    },
    output: {
      ...output(),
      presentationMeta: (_args, value: any) => ({ multica: 1, tool: 'inbox', ok: value?.ok, unread: value?.unread ?? null, changed: value?.changed ?? value?.count ?? null }),
    },
    isConcurrencySafe: (args: any) => ['list', 'count', 'preferences.get'].includes(args?.action),
    presentCall: (args: any) => presentCall(`Multica Inbox · ${args?.action ?? 'list'}`),
    presentResult: (_args, result) => presentResult('Multica Inbox', result),
    async execute(args: any, exec): Promise<any> {
      throwIfAborted(exec.signal);
      const workspaceId = args.workspaceId ?? workspaces.current().id;
      const memberId = workspaces.localMember(workspaceId)?.id;
      if (!memberId) return { ok: false, message: 'Local owner not found' };
      if (args.action === 'list') return { ok: true, ...inbox.list(workspaceId, memberId, { view: args.view ?? 'inbox', limit: args.limit ?? 50, cursor: args.cursor ?? 0 }) };
      if (args.action === 'count') return { ok: true, ...inbox.count(workspaceId, memberId) };
      if (args.action === 'read' || args.action === 'unread') return { ok: true, ...await inbox.mark(workspaceId, memberId, { id: args.id, issueId: args.issueId, read: args.action === 'read' }) };
      if (args.action === 'archive' || args.action === 'restore') return { ok: true, ...await inbox.archive(workspaceId, memberId, { id: args.id, issueId: args.issueId, archived: args.action === 'archive' }) };
      if (args.action === 'snooze') return { ok: true, ...await inbox.snooze(workspaceId, memberId, args.issueId, args.until) };
      if (args.action === 'unsnooze') return { ok: true, ...await inbox.unsnooze(workspaceId, memberId, args.issueId) };
      if (args.action === 'bulk') {
        if (args.bulkAction !== 'read_all') {
          const blocked = confirmation(args.confirm, `run ${args.bulkAction} on the Inbox`);
          if (blocked) return blocked;
        }
        return { ok: true, ...await inbox.bulk(workspaceId, memberId, { action: args.bulkAction, confirm: true }) };
      }
      if (args.action === 'preferences.get') return { ok: true, preferences: inbox.preferences(workspaceId, memberId) };
      return { ok: true, ...await inbox.setPreference(workspaceId, memberId, args.kind, args.enabled) };
    },
  });
}

function agentConfiguration(args: any) {
  return {
    name: args.name,
    description: args.description,
    instructions: args.instructions,
    runtimeId: args.runtimeId,
    model: args.model,
    reasoningEffort: args.reasoningEffort,
    customArgs: args.customArgs,
    maxConcurrentTasks: args.maxConcurrentTasks,
    workdirMode: args.workdirMode,
    workdirPath: args.workdirPath,
    permissionMode: args.permissionMode,
  };
}

export function createTeamTool(agents: AgentService, runtimes: RuntimeService, squads: SquadService, workspaces: WorkspaceService) {
  return defineTool({
    name: 'multica_team',
    description: 'Inspect and manage local Agents, Runtimes, the local owner, and Squads. Secret values are never returned. Autonomous/in-place configuration and archive operations require confirm:true.',
    parameters: {
      action: { type: 'string', required: true, enum: ['agent.list', 'agent.get', 'agent.create', 'agent.update', 'agent.copy', 'agent.archive', 'agent.restore', 'agent.environment.set', 'runtime.list', 'runtime.probe', 'runtime.models', 'member.list', 'squad.list', 'squad.create', 'squad.update', 'squad.archive'] },
      workspaceId: { type: 'string' },
      id: { type: 'string' },
      name: { type: 'string' },
      description: { type: 'string' },
      instructions: { type: 'string' },
      runtimeId: { type: 'string' },
      model: { type: 'string' },
      reasoningEffort: { type: 'string' },
      customArgs: { type: 'json' },
      maxConcurrentTasks: { type: 'integer' },
      workdirMode: { type: 'string', enum: ['auto', 'worktree', 'in_place'], description: 'Defaults to auto: a Git worktree for committed Git directories, otherwise in place with per-Run confirmation.' },
      workdirPath: { type: 'string' },
      permissionMode: { type: 'string', enum: ['default', 'isolated-autonomous'] },
      values: { type: 'json', description: 'Environment values to write; never included in results.' },
      persist: { type: 'boolean' },
      deleteKeys: { type: 'json' },
      leaderAgentId: { type: 'string' },
      memberIds: { type: 'json' },
      includeArchived: { type: 'boolean' },
      confirm: { type: 'boolean' },
    },
    output: {
      ...output(),
      presentationMeta: (_args, value: any) => ({
        multica: 1,
        tool: 'team',
        ok: value?.ok,
        agent: value?.agent ? { id: value.agent.id, name: value.agent.name, archivedAt: value.agent.archivedAt, environment: value.agent.environment } : null,
        runtimes: Array.isArray(value?.runtimes) ? value.runtimes.map((runtime: any) => ({ id: runtime.id, provider: runtime.provider, status: runtime.status })) : undefined,
      }),
    },
    presentCall: (args: any) => presentCall(`Multica Team · ${args?.action ?? 'agent.list'}`),
    presentResult: (_args, result) => presentResult('Multica Team', result),
    async execute(args: any, exec): Promise<any> {
      throwIfAborted(exec.signal);
      const workspaceId = args.workspaceId ?? workspaces.current().id;
      if (args.action === 'runtime.list') return { ok: true, runtimes: runtimes.list(workspaceId) };
      if (args.action === 'runtime.probe') return { ok: true, runtimes: await runtimes.scan(workspaceId) };
      if (args.action === 'runtime.models') return { ok: true, runtime: await runtimes.models(workspaceId, args.id) };
      if (args.action === 'member.list') {
        const member = workspaces.localMember(workspaceId);
        return { ok: true, members: member ? [{ ...member, local: true }] : [] };
      }
      if (args.action === 'agent.list') return { ok: true, agents: await agents.list(workspaceId, args.includeArchived === true) };
      if (args.action === 'agent.get') return { ok: true, agent: await agents.get(workspaceId, args.id) };
      if (args.action === 'agent.create' || args.action === 'agent.update') {
        if (args.workdirMode === 'in_place' || args.permissionMode === 'isolated-autonomous') {
          const blocked = confirmation(args.confirm, 'save autonomous or in-place Agent configuration');
          if (blocked) return blocked;
        }
        const configuration = agentConfiguration(args);
        const result = args.action === 'agent.create'
          ? await agents.create(workspaceId, { ...configuration, requestId: requestId(exec) })
          : await agents.update(workspaceId, args.id, { ...configuration, requestId: requestId(exec) });
        return { ok: true, ...result };
      }
      if (args.action === 'agent.copy') return { ok: true, ...await agents.copy(workspaceId, args.id, args.name, requestId(exec)) };
      if (args.action === 'agent.archive' || args.action === 'squad.archive') {
        const blocked = confirmation(args.confirm, `run ${args.action}`);
        if (blocked) return blocked;
        return { ok: true, ...await (args.action === 'agent.archive' ? agents.archive(workspaceId, args.id) : squads.archive(workspaceId, args.id)) };
      }
      if (args.action === 'agent.restore') return { ok: true, ...await agents.restore(workspaceId, args.id) };
      if (args.action === 'agent.environment.set') {
        const result = await agents.setEnvironment(workspaceId, args.id, { values: args.values ?? {}, persist: args.persist ?? true, deleteKeys: args.deleteKeys ?? [] });
        return { ok: true, environment: result };
      }
      if (args.action === 'squad.list') return { ok: true, squads: squads.list(workspaceId, args.includeArchived === true) };
      if (args.action === 'squad.create') return { ok: true, squad: await squads.create(workspaceId, { name: args.name, leaderAgentId: args.leaderAgentId, memberIds: args.memberIds, requestId: requestId(exec) }) };
      return { ok: true, squad: await squads.update(workspaceId, args.id, { name: args.name, leaderAgentId: args.leaderAgentId, memberIds: args.memberIds, requestId: requestId(exec) }) };
    },
  });
}
