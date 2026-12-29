import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from '@multica/shared/domain';
import type { HostCall, InboxItemView, IssueMutationResult } from '@multica/dsh/types';
import { inboxCountOptions, inboxInfiniteListOptions } from '@multica/core/inbox/queries';
import { invalidateInbox, inboxMutation } from '@multica/core/inbox/mutations';
import { useInboxFilterStore } from '@multica/core/inbox/filter-store';
import { useInboxSelectionStore } from '@multica/core/inbox/selection-store';
import { Button } from '@multica/dsh/ui/Button';
import { EmptyState } from '@multica/dsh/ui/EmptyState';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { OverflowMenu } from '@multica/dsh/ui/OverflowMenu';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { IssueDetail } from '../../issues/components/issue-detail.tsx';
import { CreateIssueDialog } from '../../modals/create-issue-dialog.tsx';
import { Modal } from '@multica/dsh/ui/Modal';
import { ConfirmDialog } from '@multica/dsh/ui/ConfirmDialog';
import { InboxTabs, type InboxTab } from './inbox-tabs.tsx';
import { InboxList } from './inbox-list.tsx';
import { InboxSnoozeMenu } from './inbox-snooze-menu.tsx';
import { useLeaveInboxRow, type InboxUndoState } from './use-leave-inbox-row.ts';
import { useInboxSnooze } from './use-inbox-snooze.ts';

interface Preference {
  kind: string;
  enabled: boolean;
}

interface RetrySave {
  kind: string;
  enabled: boolean;
  refetch: boolean;
}

function InboxPreferencesDialog({ call, workspaceId, onClose }: {
  call: HostCall;
  workspaceId: string;
  onClose: () => void;
}) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const queryKey = ['inbox', workspaceId, 'preferences'] as const;
  const query = useQuery({ queryKey, queryFn: () => call<Preference[]>('inbox.preferences.get', {}, { workspaceId }), retry: 1 });
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [pendingKinds, setPendingKinds] = useState<string[]>([]);
  const [saveError, setSaveError] = useState('');
  const [retrySave, setRetrySave] = useState<RetrySave | null>(null);

  async function update(preference: Preference, enabled: boolean) {
    const { kind } = preference;
    if (pendingKinds.includes(kind)) return;
    const previous = overrides[kind] ?? preference.enabled;
    setOverrides((current) => ({ ...current, [kind]: enabled }));
    setPendingKinds((current) => [...current, kind]);
    setSaveError('');
    setRetrySave(null);
    try {
      await call('inbox.preferences.set', { kind, enabled }, { workspaceId });
      const refreshed = await query.refetch();
      if (refreshed.isError) {
        setSaveError(locale.errorMessage(refreshed.error));
        setRetrySave({ kind, enabled, refetch: true });
      } else {
        setOverrides((current) => {
          const next = { ...current };
          delete next[kind];
          return next;
        });
        await queryClient.invalidateQueries({ queryKey: ['inbox', workspaceId, 'count'] });
      }
    } catch (cause) {
      setOverrides((current) => ({ ...current, [kind]: previous }));
      setSaveError(locale.errorMessage(cause));
      setRetrySave({ kind, enabled, refetch: false });
    } finally {
      setPendingKinds((current) => current.filter((item) => item !== kind));
    }
  }

  async function refresh() {
    const refreshed = await query.refetch();
    if (refreshed.isError) { setSaveError(locale.errorMessage(refreshed.error)); return; }
    setSaveError('');
    if (retrySave?.refetch) {
      setOverrides((current) => {
        const next = { ...current };
        delete next[retrySave.kind];
        return next;
      });
    }
    setRetrySave(null);
  }

  const busy = pendingKinds.length > 0;
  const error = query.isError ? locale.errorMessage(query.error) : saveError;
  const retry = query.isError || retrySave?.refetch
    ? () => void refresh()
    : retrySave
      ? () => void update({ kind: retrySave.kind, enabled: retrySave.enabled }, retrySave.enabled)
      : undefined;

  return <Modal title={locale.t('inbox.preferencesTitle')} onClose={onClose} size="default" bodyLayout="scroll" busy={busy} closeLabel={locale.t('common.closeDialog')} footer={<Button onClick={onClose} disabled={busy}>{locale.t('common.close')}</Button>}>
    <div className="multica-preferences">
      {query.isPending && <EmptyState title={locale.t('common.loading')} loading />}
      {error && <Notice tone="error" actions={retry ? <Button onClick={retry}>{locale.t('common.retry')}</Button> : undefined}>{error}</Notice>}
      {(query.data ?? []).map((preference) => {
        const pending = pendingKinds.includes(preference.kind);
        const label = locale.has(`inbox.preference.${preference.kind}`) ? locale.t(`inbox.preference.${preference.kind}`) : locale.has(`inbox.type.${preference.kind}`) ? locale.t(`inbox.type.${preference.kind}`) : preference.kind;
        return <label key={preference.kind} className="multica-preference-row" aria-busy={pending || undefined}>
          <input type="checkbox" checked={overrides[preference.kind] ?? preference.enabled} disabled={pending} onChange={(event) => void update(preference, event.target.checked)} />
          <span>{label}</span>
          {pending && <small>{locale.t('common.saving')}</small>}
        </label>;
      })}
    </div>
  </Modal>;
}

export function InboxPage({ call, workspaceId, onOpenIssue, leaveGuard }: {
  call: HostCall;
  workspaceId: string;
  onOpenIssue: (issueId: string) => void;
  /** Set by the open detail, so that leaving the inbox can ask about an unsaved description. */
  leaveGuard?: RefObject<((action: () => void) => void) | null>;
}) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const panelId = useId();
  const focusRowRef = useRef(false);
  const snoozeTriggerRef = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<InboxTab>('inbox');
  const [showSnooze, setShowSnooze] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [showArchiveAll, setShowArchiveAll] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [createParent, setCreateParent] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const type = useInboxFilterStore((state) => state.type);
  const status = useInboxFilterStore((state) => state.status);
  const priority = useInboxFilterStore((state) => state.priority);
  const setFilter = useInboxFilterStore((state) => state.set);
  const clearFilters = useInboxFilterStore((state) => state.clear);
  const selectedId = useInboxSelectionStore((state) => state.selectedByWorkspace[workspaceId] ?? null);
  const select = useInboxSelectionStore((state) => state.select);
  const listQuery = useInfiniteQuery(inboxInfiniteListOptions(call, workspaceId, { view: tab, types: type ? [type] : undefined, status: status || undefined, priority: priority || undefined, limit: 50 }));
  const countQuery = useQuery(inboxCountOptions(call, workspaceId));
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return (listQuery.data?.pages ?? []).flatMap((page) => page.items).filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [listQuery.data?.pages]);
  const selected = rows.find((item) => item.id === selectedId) ?? null;
  const unread = countQuery.data?.unread ?? 0;
  const initialLoadError = listQuery.isError && rows.length === 0;
  const nextPageError = listQuery.isError && rows.length > 0;

  async function refresh() { await invalidateInbox(queryClient, workspaceId); await countQuery.refetch(); }
  async function openItem(item: InboxItemView) {
    select(workspaceId, item.id);
    setError('');
    if (!item.read) {
      try { await inboxMutation(call, workspaceId, 'inbox.read', { id: item.id }); await refresh(); }
      catch (cause) { setError(locale.errorMessage(cause)); }
    }
  }
  async function openId(id: string | null) {
    if (!id) { select(workspaceId, null); return; }
    focusRowRef.current = true;
    const item = rows.find((row) => row.id === id);
    if (item) await openItem(item); else select(workspaceId, id);
  }
  const leave = useLeaveInboxRow(call, workspaceId, rows, openId);
  const snooze = useInboxSnooze(call, workspaceId, rows, openId, leave.setUndoState);
  useEffect(() => {
    if (!leave.undoState) return;
    const timer = setTimeout(() => leave.setUndoState(null), 10000);
    return () => clearTimeout(timer);
  }, [leave.undoState, leave.setUndoState]);
  useEffect(() => {
    if (selectedId && selectedId !== leave.restoringId && !rows.some((item) => item.id === selectedId) && !listQuery.isPending && !listQuery.isFetching) select(workspaceId, null);
  }, [workspaceId, tab, rows.length, selectedId, listQuery.isPending, listQuery.isFetching, leave.restoringId, select]);
  useEffect(() => {
    if (!focusRowRef.current) return;
    if (!selectedId) { focusRowRef.current = false; return; }
    const button = Array.from(document.getElementById(panelId)?.querySelectorAll<HTMLButtonElement>('.multica-inbox-open') ?? []).find((item) => item.parentElement?.dataset.notificationId === selectedId);
    if (button) { button.focus(); focusRowRef.current = false; }
  }, [panelId, rows, selectedId]);

  async function run(action: () => Promise<unknown>) {
    setError('');
    try { await action(); } catch (cause) { setError(locale.errorMessage(cause)); }
  }
  async function updateIssue(id: string, revision: number, patch: Record<string, unknown>) {
    const result = await call<IssueMutationResult>('issue.update', { id, expectedRevision: revision, ...patch }, { workspaceId });
    await refresh();
    return result;
  }
  async function bulk(action: 'read_all' | 'archive_read' | 'archive_completed' | 'archive_all') {
    if (bulkBusy) return;
    setBulkBusy(true);
    try {
      await run(async () => {
        const result = await inboxMutation<{ changed: number; undoId: string | null }>(call, workspaceId, 'inbox.bulk', { action, confirm: action === 'archive_all' ? true : undefined });
        if (result.undoId) leave.setUndoState({ id: result.undoId, itemId: selected?.id ?? '', label: action, kind: 'bulk', actionName: action, count: result.changed });
        if (action !== 'read_all') select(workspaceId, null);
        setShowArchiveAll(false);
        await refresh();
      });
    } finally {
      setBulkBusy(false);
    }
  }

  function undoLabel(state: InboxUndoState): string {
    const id = state.identifier ?? locale.t('inbox.defaultItem');
    if (state.kind === 'archive') return locale.t('inbox.undoArchived', { id });
    if (state.kind === 'done') return locale.t('inbox.undoCompleted', { id: state.identifier ?? locale.t('inbox.defaultIssue') });
    if (state.kind === 'unsubscribe') return locale.t('inbox.undoUnsubscribed', { id: state.identifier ?? locale.t('inbox.defaultIssue') });
    if (state.kind === 'snooze') return locale.t('inbox.undoSnoozed', { id: state.identifier ?? locale.t('inbox.defaultIssue') });
    if (state.kind === 'bulk' && state.actionName) return locale.t('inbox.undoLabel', { action: locale.t(`inbox.bulk.${state.actionName}`), count: state.count ?? 0 });
    return state.label;
  }

  async function keyboard(event: React.KeyboardEvent<HTMLElement>) {
    if (showPreferences || showArchiveAll || showSnooze || createParent !== undefined) return;
    const target = event.target as HTMLElement;
    // Menus and dialogs are portals, so their key events still bubble here.
    if (target.closest('.multica-popover, .multica-modal-backdrop')) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return;
    const index = selected ? rows.findIndex((item) => item.id === selected.id) : -1;
    if (event.key.toLowerCase() === 'j' || event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const nextIndex = event.key.toLowerCase() === 'j' ? Math.min(rows.length - 1, index + 1) : Math.max(0, index - 1);
      if (rows[nextIndex]) await openItem(rows[nextIndex]);
    } else if (selected && event.key.toLowerCase() === 'e') { event.preventDefault(); await run(() => leave.archive(selected)); }
    else if (selected && event.key.toLowerCase() === 'h') { event.preventDefault(); await run(() => snooze.snooze(selected, new Date(Date.now() + 3600000).toISOString())); }
    else if (selected && event.key.toLowerCase() === 'u') {
      event.preventDefault();
      await run(async () => { await inboxMutation(call, workspaceId, selected.read ? 'inbox.unread' : 'inbox.read', { id: selected.id }); await refresh(); });
    } else if (event.key.toLowerCase() === 'z') { event.preventDefault(); await run(() => leave.undo()); }
  }

  function updateFilter(key: 'type' | 'status' | 'priority', value: string) {
    select(workspaceId, null);
    setFilter(key, value);
  }
  function resetFilters() {
    select(workspaceId, null);
    clearFilters();
  }

  return (
    <section className={`multica-inbox-page${selected ? ' has-detail' : ''}`} onKeyDown={keyboard}>
      <div className="multica-inbox-list-panel" role="tabpanel" id={panelId} aria-labelledby={`${panelId}-${tab}`}>
        <header className="multica-inbox-toolbar">
          <InboxTabs current={tab} unread={unread} panelId={panelId} onChange={(next) => { setTab(next); select(workspaceId, null); }} />
          <Button className="multica-inbox-read-all" onClick={() => void bulk('read_all')}>{locale.t('inbox.markAllRead')}</Button>
          <OverflowMenu label={locale.t('inbox.more')} items={[
            { id: 'archive_read', label: locale.t('inbox.archiveRead'), onSelect: () => void bulk('archive_read') },
            { id: 'archive_completed', label: locale.t('inbox.archiveCompleted'), onSelect: () => void bulk('archive_completed') },
            { id: 'archive_all', label: locale.t('inbox.archiveAll'), danger: true, onSelect: () => setShowArchiveAll(true) },
            { id: 'preferences', label: locale.t('inbox.notifications'), onSelect: () => setShowPreferences(true) },
          ]} />
        </header>
        <div className="multica-inbox-filterbar">
          <div className="multica-inbox-filters" role="group" aria-label={locale.t('inbox.filtersAria')}>
            <Select density="default" aria-label={locale.t('inbox.filter.typeAria')} value={type} onChange={(event) => updateFilter('type', event.target.value)}>
              <option value="">{locale.t('inbox.filter.allTypes')}</option>{['new_comment', 'mentioned', 'issue_assigned', 'status_changed', 'priority_changed', 'blockers_done', 'task_failed', 'issue_snoozed'].map((kind) => <option key={kind} value={kind}>{locale.t(`inbox.type.${kind}`)}</option>)}
            </Select>
            <Select density="default" aria-label={locale.t('inbox.filter.statusAria')} value={status} onChange={(event) => updateFilter('status', event.target.value)}><option value="">{locale.t('issues.filter.allStatuses')}</option>{ISSUE_STATUSES.map((item) => <option key={item} value={item}>{locale.statusLabel(item)}</option>)}</Select>
            <Select density="default" aria-label={locale.t('inbox.filter.priorityAria')} value={priority} onChange={(event) => updateFilter('priority', event.target.value)}><option value="">{locale.t('issues.filter.allPriorities')}</option>{ISSUE_PRIORITIES.map((item) => <option key={item} value={item}>{locale.priorityLabel(item)}</option>)}</Select>
            {(type || status || priority) && <Button variant="quiet" onClick={resetFilters}>{locale.t('common.clearFilters')}</Button>}
          </div>
        </div>
        {error && <Notice tone="error" onDismiss={() => setError('')} dismissLabel={locale.t('issues.detail.dismissError')}>{error}</Notice>}
        {listQuery.isPending && <EmptyState title={locale.t('inbox.loading')} loading />}
        {initialLoadError && <Notice tone="error" actions={<Button onClick={() => void listQuery.refetch()}>{locale.t('common.retry')}</Button>}>{locale.errorMessage(listQuery.error)}</Notice>}
        {nextPageError && <Notice tone="error" actions={<Button onClick={() => void listQuery.fetchNextPage()}>{locale.t('common.retry')}</Button>}>{locale.errorMessage(listQuery.error)}</Notice>}
        {!listQuery.isPending && !initialLoadError && rows.length === 0 && <EmptyState title={locale.t(tab === 'inbox' ? 'inbox.empty.inbox' : tab === 'snoozed' ? 'inbox.empty.snoozed' : 'inbox.empty.archived')} description={locale.t(tab === 'inbox' ? 'inbox.empty.inboxBody' : 'inbox.empty.otherBody')} icon="inbox" />}
        <InboxList items={rows} selectedId={selectedId} onOpen={(item) => void openItem(item)} onArchive={(item) => void run(() => leave.archive(item))} onRestore={(item) => void run(() => tab === 'snoozed' ? snooze.unsnooze(item) : leave.restore(item))} />
        {listQuery.hasNextPage && !nextPageError && <div className="multica-inbox-load-more"><Button busy={listQuery.isFetchingNextPage} onClick={() => void listQuery.fetchNextPage()}>{listQuery.isFetchingNextPage ? locale.t('inbox.loadingMore') : locale.t('inbox.loadMore')}</Button></div>}
      </div>
      {selected?.issueId ? <div className="multica-inbox-detail">
        <div className="multica-inbox-triage">
          <Button onClick={() => void run(() => leave.markDoneArchive(selected))}>{locale.t('inbox.doneArchive')}</Button>
          <Button ref={snoozeTriggerRef} aria-haspopup="menu" aria-expanded={showSnooze} onClick={() => setShowSnooze(!showSnooze)}>{locale.t('inbox.snooze')}</Button>
          <Button onClick={() => void run(() => leave.archive(selected))}>{locale.t('inbox.archive')}</Button>
          <OverflowMenu label={locale.t('inbox.moreForItem')} items={[
            { id: 'read', label: locale.t(selected.read ? 'inbox.markUnread' : 'inbox.markRead'), onSelect: () => void run(async () => { await inboxMutation(call, workspaceId, selected.read ? 'inbox.unread' : 'inbox.read', { id: selected.id }); await refresh(); }) },
            { id: 'unsubscribe', label: locale.t('inbox.unsubscribeArchive'), onSelect: () => void run(() => leave.unsubscribeArchive(selected)) },
          ]} />
        </div>
        {showSnooze && <InboxSnoozeMenu anchorRef={snoozeTriggerRef} onClose={() => setShowSnooze(false)} onSelect={(until) => { setShowSnooze(false); void run(() => snooze.snooze(selected, until)); }} onError={setError} />}
        <IssueDetail key={selected.issueId} leaveGuard={leaveGuard} call={call} workspaceId={workspaceId} issueId={selected.issueId} onClose={() => select(workspaceId, null)} onSelectIssue={onOpenIssue} onCreateSubIssue={setCreateParent} onUpdate={updateIssue} targetCommentId={selected.commentId} />
      </div> : <div className="multica-inbox-detail-empty"><strong>{locale.t('inbox.select')}</strong><p>{locale.t('inbox.shortcuts')}</p></div>}
      {leave.undoState && <div className="multica-undo-toast" role="status"><span>{undoLabel(leave.undoState)}</span><Button onClick={() => void run(() => leave.undo())}>{locale.t('common.undo')}</Button></div>}
      {showArchiveAll && <ConfirmDialog title={locale.t('inbox.archiveAllTitle')} onClose={() => setShowArchiveAll(false)} confirmLabel={locale.t('inbox.archiveAll')} onConfirm={async () => {
        setBulkBusy(true);
        try {
          const result = await inboxMutation<{ changed: number; undoId: string | null }>(call, workspaceId, 'inbox.bulk', { action: 'archive_all', confirm: true });
          if (result.undoId) leave.setUndoState({ id: result.undoId, itemId: selected?.id ?? '', label: 'archive_all', kind: 'bulk', actionName: 'archive_all', count: result.changed });
          select(workspaceId, null);
          setShowArchiveAll(false);
          await refresh();
        } finally {
          setBulkBusy(false);
        }
      }}><p>{locale.t('inbox.archiveAllBody')}</p></ConfirmDialog>}
      {showPreferences && <InboxPreferencesDialog call={call} workspaceId={workspaceId} onClose={() => setShowPreferences(false)} />}
      {createParent !== undefined && <CreateIssueDialog call={call} workspaceId={workspaceId} parentIssueId={createParent ?? undefined} onCreated={(issue) => onOpenIssue(issue.id)} onClose={() => setCreateParent(undefined)} />}
    </section>
  );
}
