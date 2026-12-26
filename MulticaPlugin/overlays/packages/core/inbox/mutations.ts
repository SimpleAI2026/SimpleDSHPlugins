import type { QueryClient } from '@tanstack/react-query';
import type { HostCall } from '@multica/dsh/types';

export function inboxMutation<T>(call: HostCall, workspaceId: string, action: string, payload: unknown): Promise<T> {
  return call<T>(action, payload, { workspaceId });
}

export async function invalidateInbox(queryClient: QueryClient, workspaceId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['inbox', workspaceId] }),
    queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }),
  ]);
}
