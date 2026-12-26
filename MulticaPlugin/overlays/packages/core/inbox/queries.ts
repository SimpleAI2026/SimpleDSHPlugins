import type { HostCall, InboxItemView } from '@multica/dsh/types';

export interface InboxQueryFilter {
  view: 'inbox' | 'snoozed' | 'archived';
  types?: string[];
  status?: string;
  priority?: string;
  since?: string;
  limit?: number;
  cursor?: number;
}

export interface InboxListResult {
  items: InboxItemView[];
  total: number;
  nextCursor: number | null;
}

export function inboxInfiniteListOptions(call: HostCall, workspaceId: string, filter: InboxQueryFilter) {
  const { cursor: _cursor, ...filterWithoutCursor } = filter;
  return {
    queryKey: ['inbox', workspaceId, 'list', filterWithoutCursor],
    queryFn: ({ pageParam }: { pageParam: number }) => call<InboxListResult>('inbox.list', {
      ...filterWithoutCursor,
      limit: filterWithoutCursor.limit ?? 50,
      cursor: pageParam,
    }, { workspaceId }),
    initialPageParam: 0,
    getNextPageParam: (lastPage: InboxListResult) => lastPage.nextCursor,
  };
}

export function inboxListOptions(call: HostCall, workspaceId: string, filter: InboxQueryFilter) {
  return {
    queryKey: ['inbox', workspaceId, 'list', filter],
    queryFn: () => call<{ items: InboxItemView[]; total: number; nextCursor: number | null }>('inbox.list', {
      ...filter,
      limit: filter.limit ?? 50,
      cursor: filter.cursor ?? 0,
    }, { workspaceId }),
  };
}

export function inboxCountOptions(call: HostCall, workspaceId: string) {
  return {
    queryKey: ['inbox', workspaceId, 'count'],
    queryFn: () => call<{ unread: number }>('inbox.count', {}, { workspaceId }),
  };
}
