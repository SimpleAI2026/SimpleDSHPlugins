import { useQuery } from '@tanstack/react-query';
import type { RunView } from '../../host/modules/run/repository.ts';
import type { RunStatus } from '../../shared/contracts/index.ts';
import type { RunEvent } from '../../shared/runtime-protocol/index.ts';
import type { HostCall } from '../types.ts';

export interface ChatHistoryResult {
  conversationId: string;
  runs: RunView[];
  eventsByRun: Record<string, { events: RunEvent[]; omittedEvents: number }>;
}

export interface ChatThreadSummary {
  conversationId: string;
  agentId: string;
  runtimeId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  runCount: number;
  lastStatus: RunStatus;
}

export function useChatHistory(call: HostCall, workspaceId: string | undefined, conversationId: string | null, runLimit = 20) {
  return useQuery({
    queryKey: ['runs', workspaceId, 'chat-history', conversationId, runLimit],
    queryFn: ({ signal }) => call<ChatHistoryResult>('chat.history', { conversationId: conversationId!, runLimit }, { workspaceId, signal }),
    enabled: Boolean(workspaceId && conversationId),
  });
}

export function useChatThreads(call: HostCall, workspaceId: string | undefined, filter: { agentId?: string; runtimeId?: string }) {
  return useQuery({
    queryKey: ['runs', workspaceId, 'chat-threads', filter.agentId ?? null, filter.runtimeId ?? null],
    queryFn: ({ signal }) => call<{ threads: ChatThreadSummary[] }>('chat.threads', {
      ...(filter.agentId ? { agentId: filter.agentId } : {}),
      ...(filter.runtimeId ? { runtimeId: filter.runtimeId } : {}),
      limit: 20,
    }, { workspaceId, signal }),
    enabled: Boolean(workspaceId),
  });
}
