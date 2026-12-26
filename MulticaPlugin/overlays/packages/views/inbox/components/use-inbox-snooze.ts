import { useQueryClient } from '@tanstack/react-query';
import type { HostCall, InboxItemView } from '@multica/dsh/types';
import { invalidateInbox } from '@multica/core/inbox/mutations';
import type { InboxUndoState } from './use-leave-inbox-row.ts';

export function useInboxSnooze(call: HostCall, workspaceId: string, rows: InboxItemView[], onSelect: (id: string | null) => void, setUndo: (state: InboxUndoState) => void) {
  const queryClient = useQueryClient();
  const next = (item: InboxItemView) => { const index = rows.findIndex((row) => row.id === item.id); return rows[index + 1] ?? rows[index - 1] ?? null; };
  async function snooze(item: InboxItemView, until: string) {
    if (!item.issueId) throw new Error('Snooze requires an issue');
    const result = await call<{ undoId: string }>('inbox.snooze', { issueId: item.issueId, until }, { workspaceId });
    setUndo({ id: result.undoId, itemId: item.id, label: item.identifier ?? item.id, kind: 'snooze', identifier: item.identifier });
    onSelect(next(item)?.id ?? null);
    await invalidateInbox(queryClient, workspaceId);
  }
  async function unsnooze(item: InboxItemView) {
    if (!item.issueId) return;
    await call('inbox.unsnooze', { issueId: item.issueId }, { workspaceId });
    onSelect(null);
    await invalidateInbox(queryClient, workspaceId);
  }
  return { snooze, unsnooze };
}
