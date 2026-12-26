import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HostCall, InboxItemView } from '@multica/dsh/types';
import { invalidateInbox } from '@multica/core/inbox/mutations';

export interface InboxUndoState {
  id: string;
  itemId: string;
  label: string;
  kind?: 'archive' | 'done' | 'unsubscribe' | 'snooze' | 'bulk';
  identifier?: string | null;
  actionName?: string;
  count?: number;
  restoreStatus?: string;
  issueId?: string;
  revisionAfterDone?: number;
  restoreSubscription?: boolean;
}

export function useLeaveInboxRow(call: HostCall, workspaceId: string, rows: InboxItemView[], onSelect: (id: string | null) => void) {
  const queryClient = useQueryClient();
  const [undoState, setUndoState] = useState<InboxUndoState | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const nextRow = (item: InboxItemView) => { const index = rows.findIndex((row) => row.id === item.id); return rows[index + 1] ?? rows[index - 1] ?? null; };

  async function archive(item: InboxItemView) {
    const next = nextRow(item);
    const result = await call<{ undoId: string | null }>('inbox.archive', { id: item.id }, { workspaceId });
    if (result.undoId) setUndoState({ id: result.undoId, itemId: item.id, label: item.identifier ?? item.id, kind: 'archive', identifier: item.identifier });
    onSelect(next?.id ?? null);
    await invalidateInbox(queryClient, workspaceId);
  }
  async function restore(item: InboxItemView) {
    await call('inbox.restore', { id: item.id }, { workspaceId });
    onSelect(null);
    await invalidateInbox(queryClient, workspaceId);
  }
  async function refreshExecutionQueries() {
    await Promise.all([
      invalidateInbox(queryClient, workspaceId),
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['activity', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] }),
    ]);
  }
  async function markDoneArchive(item: InboxItemView) {
    if (!item.issueId) throw new Error('This notification has no issue to complete');
    const next = nextRow(item);
    const result = await call<{ undoId: string | null; changed: number }>('inbox.done_archive', { issueId: item.issueId }, { workspaceId });
    if (result.undoId) setUndoState({ id: result.undoId, itemId: item.id, label: item.identifier ?? item.id, kind: 'done', identifier: item.identifier });
    onSelect(next?.id ?? null);
    await refreshExecutionQueries();
  }
  async function unsubscribeArchive(item: InboxItemView) {
    if (!item.issueId) throw new Error('This notification has no issue subscription');
    const next = nextRow(item);
    const result = await call<{ undoId: string | null }>('inbox.unsubscribe_archive', { issueId: item.issueId }, { workspaceId });
    if (result.undoId) setUndoState({ id: result.undoId, itemId: item.id, label: item.identifier ?? item.id, kind: 'unsubscribe', identifier: item.identifier, restoreSubscription: true, issueId: item.issueId });
    onSelect(next?.id ?? null);
    await invalidateInbox(queryClient, workspaceId);
  }
  async function undo() {
    if (!undoState) return;
    if (undoState.restoreStatus && undoState.issueId && undoState.revisionAfterDone) await call('issue.update', { id: undoState.issueId, expectedRevision: undoState.revisionAfterDone, status: undoState.restoreStatus }, { workspaceId });
    if (undoState.restoreSubscription && undoState.issueId) await call('issue.subscribe', { issueId: undoState.issueId, subscribed: true }, { workspaceId });
    await call('inbox.undo', { id: undoState.id }, { workspaceId });
    const itemId = undoState.itemId;
    setRestoringId(itemId || null);
    setUndoState(null);
    onSelect(itemId || null);
    try { await refreshExecutionQueries(); }
    finally { setRestoringId(null); }
  }
  return { undoState, setUndoState, restoringId, archive, restore, markDoneArchive, unsubscribeArchive, undo };
}
