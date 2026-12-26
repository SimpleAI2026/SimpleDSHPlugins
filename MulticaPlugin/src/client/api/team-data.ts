import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { AgentView } from '../../host/modules/team/agent-service.ts';
import type { RuntimeView } from '../../host/agent/providers/registry.ts';
import type { SquadView } from '../../host/modules/team/squad-service.ts';
import type { RunRecord } from '@multica/views/issues/components/issue-run-timeline';
import type { HostCall } from '../types.ts';

export type { AgentView, RuntimeView, SquadView };

export interface LocalMemberView {
  id: string;
  workspaceId: string;
  userId: string;
  role: 'owner';
  name: string;
  local: true;
}

export function useAgents(call: HostCall, workspaceId: string | undefined, includeArchived = true) {
  return useQuery({
    queryKey: ['team', 'agents', workspaceId, includeArchived],
    enabled: Boolean(workspaceId),
    queryFn: () => call<AgentView[]>('agent.list', { includeArchived }, { workspaceId }),
  });
}

export function useRuntimes(call: HostCall, workspaceId: string | undefined) {
  return useQuery({
    queryKey: ['team', 'runtimes', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => call<RuntimeView[]>('runtime.list', {}, { workspaceId }),
  });
}

export function useMembers(call: HostCall, workspaceId: string | undefined) {
  return useQuery({
    queryKey: ['team', 'members', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => call<LocalMemberView[]>('member.list', {}, { workspaceId }),
  });
}

export function useSquads(call: HostCall, workspaceId: string | undefined, includeArchived = true) {
  return useQuery({
    queryKey: ['team', 'squads', workspaceId, includeArchived],
    enabled: Boolean(workspaceId),
    queryFn: () => call<SquadView[]>('squad.list', { includeArchived }, { workspaceId }),
  });
}

export function useAgentRuns(call: HostCall, workspaceId: string | undefined, agentId: string | null) {
  return useQuery({
    queryKey: ['team', 'agent-runs', workspaceId, agentId],
    enabled: Boolean(workspaceId && agentId),
    queryFn: () => call<RunRecord[]>('run.list', { agentId, limit: 50 }, { workspaceId }),
  });
}

export async function invalidateTeam(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: ['team'] });
  await queryClient.invalidateQueries({ queryKey: ['runs'] });
}
