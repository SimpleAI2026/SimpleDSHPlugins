import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ISSUE_PRIORITIES, ISSUE_STATUSES } from '@multica/shared/domain';
import type { AttentionGroup, HostCall, IssueMutationResult, IssueView } from '@multica/dsh/types';
import { useAssignees, useIssues } from '@multica/dsh/api/multica-data';
import { Button } from '@multica/dsh/ui/Button';
import { EmptyState } from '@multica/dsh/ui/EmptyState';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { ATTENTION_ORDER, IssueListView } from '../components/list-view.tsx';
import { IssueBoardView } from '../components/board-view.tsx';
import { IssueDetail } from '../components/issue-detail.tsx';
import { CreateIssueDialog } from '../../modals/create-issue-dialog.tsx';

type Layout = 'list' | 'board';
type IssueFilter = { query: string; status: string; priority: string; view: 'all' | 'my-work' | 'working' | 'subscribed' };
const DEFAULT_FILTER: IssueFilter = { query: '', status: '', priority: '', view: 'all' };

function storedValue(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function storeValue(key: string, value: string | null): void {
  try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); } catch { /* optional UI state */ }
}

export function IssueSurface({ call, workspaceId, intentIssueId = null, intentRunId = null, onIntentConsumed, createRequested = false, onCreateConsumed }: {
  call: HostCall;
  workspaceId: string;
  intentIssueId?: string | null;
  intentRunId?: string | null;
  onIntentConsumed?: () => void;
  /** The shell asked for the new issue dialog (shortcut or quick open). */
  createRequested?: boolean;
  onCreateConsumed?: () => void;
}) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const [layout, setLayout] = useState<Layout>(() => storedValue(`multica.issue.layout.${workspaceId}`) === 'board' ? 'board' : 'list');
  const [filter, setFilter] = useState<IssueFilter>(DEFAULT_FILTER);
  const [grouped, setGrouped] = useState(() => storedValue(`multica.issue.grouped.${workspaceId}`) !== 'off');
  const [closedOpen, setClosedOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => storedValue(`multica.issue.selected.${workspaceId}`));
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const guardDetailLeave = useRef<((action: () => void) => void) | null>(null);
  const [createParent, setCreateParent] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [lastOutcome, setLastOutcome] = useState<IssueMutationResult | null>(null);
  const [additionalIssues, setAdditionalIssues] = useState<IssueView[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const assigneesQuery = useAssignees(call, workspaceId);
  const issueFilter: Parameters<typeof useIssues>[2] = {
    query: filter.query || undefined,
    statuses: filter.status ? [filter.status as (typeof ISSUE_STATUSES)[number]] : undefined,
    priorities: filter.priority ? [filter.priority as (typeof ISSUE_PRIORITIES)[number]] : undefined,
    view: filter.view,
    limit: 200,
    // Groups belong to the list; sorted that way, a board column of closed work could be empty on the first page.
    ...(grouped && layout === 'list' ? { sort: 'attention' as const } : {}),
  };
  const issuesQuery = useIssues(call, workspaceId, issueFilter, { keepOnResort: true });

  const selectIssue = useCallback((id: string | null, runId: string | null = null) => {
    setSelectedRunId(runId);
    setSelectedId(id);
    setCreateParent(undefined);
  }, []);
  const requestIssue = useCallback((id: string, runId: string | null = null) => {
    const open = () => selectIssue(id, runId);
    if (id !== selectedId && guardDetailLeave.current) guardDetailLeave.current(open);
    else open();
  }, [selectIssue, selectedId]);
  function requestCreate(parent: string | null) {
    const open = () => setCreateParent(parent);
    if (guardDetailLeave.current) guardDetailLeave.current(open);
    else open();
  }

  useEffect(() => { storeValue(`multica.issue.layout.${workspaceId}`, layout); }, [layout, workspaceId]);
  useEffect(() => { storeValue(`multica.issue.selected.${workspaceId}`, selectedId); }, [selectedId, workspaceId]);
  useEffect(() => {
    if (!createRequested) return;
    requestCreate(null);
    onCreateConsumed?.();
  }, [createRequested]);
  useEffect(() => {
    setGrouped(storedValue(`multica.issue.grouped.${workspaceId}`) !== 'off');
    setClosedOpen(false);
    setSelectedId(storedValue(`multica.issue.selected.${workspaceId}`));
    setSelectedRunId(null);
    setFilter(DEFAULT_FILTER);
  }, [workspaceId]);
  useEffect(() => {
    if (!intentIssueId) return;
    requestIssue(intentIssueId, intentRunId);
    onIntentConsumed?.();
  }, [intentIssueId, intentRunId, onIntentConsumed, requestIssue]);
  useEffect(() => {
    setAdditionalIssues([]);
    setNextCursor(null);
  }, [filter, workspaceId]);
  useEffect(() => {
    setAdditionalIssues([]);
    // A cursor of the other order would skip and repeat rows.
    setNextCursor(issuesQuery.isPlaceholderData ? null : issuesQuery.data?.nextCursor ?? null);
  }, [issuesQuery.data, issuesQuery.isPlaceholderData]);

  async function updateIssue(id: string, revision: number, patch: Record<string, unknown>) {
    const result = await call<IssueMutationResult>('issue.update', { id, expectedRevision: revision, ...patch }, { workspaceId });
    setLastOutcome(result);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, id] }),
      queryClient.invalidateQueries({ queryKey: ['activity', workspaceId, id] }),
      queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] }),
      queryClient.invalidateQueries({ queryKey: ['team', 'assignees', workspaceId] }),
    ]);
    return result;
  }

  function openRun(runId: string, issue: IssueView) {
    requestIssue(issue.id, runId);
  }

  function changeStatus(issue: IssueView, status: string) {
    setError('');
    void updateIssue(issue.id, issue.revision, { status }).catch((cause) => setError(locale.errorMessage(cause)));
  }

  async function loadMore() {
    if (nextCursor === null || loadingMore) return;
    setLoadingMore(true);
    setError('');
    try {
      const page = await call<{ items: IssueView[]; nextCursor: number | null }>('issue.list', { ...issueFilter, cursor: nextCursor }, { workspaceId });
      setAdditionalIssues((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (cause) { setError(locale.errorMessage(cause)); }
    finally { setLoadingMore(false); }
  }

  const issues = [...new Map([...(issuesQuery.data?.items ?? []), ...additionalIssues].map((issue) => [issue.id, issue])).values()];
  const sizes: Record<AttentionGroup, number> | undefined = issuesQuery.data?.groups;
  const grouping = layout === 'list' && grouped && sizes ? { sizes, closedOpen, onToggleClosed: () => setClosedOpen((value) => !value) } : undefined;
  // Everything still to load belongs to the folded group, so loading it would show nothing.
  const onlyFoldedLeft = Boolean(grouping && !closedOpen && grouping.sizes.closed > 0 && issues.filter((issue) => issue.attentionGroup !== 'closed').length
    >= ATTENTION_ORDER.filter((group) => group !== 'closed').reduce((sum, group) => sum + grouping.sizes[group], 0));
  function toggleGrouped() {
    storeValue(`multica.issue.grouped.${workspaceId}`, grouped ? 'off' : null);
    setGrouped(!grouped);
  }
  return (
    <section className={`multica-issue-surface${selectedId ? ' has-detail' : ''}`}>
      <div className="multica-issue-list-panel">
        <header className="multica-issue-toolbar">
          <strong>{locale.t('issues.title')} <span>{issuesQuery.data?.total ?? 0}</span></strong>
          <div role="group" aria-label={locale.t('issues.layout.aria')}>
            <button type="button" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}>{locale.t('issues.layout.list')}</button>
            <button type="button" aria-pressed={layout === 'board'} onClick={() => setLayout('board')}>{locale.t('issues.layout.board')}</button>
          </div>
          {layout === 'list' && <Button variant="quiet" className="multica-issue-grouping" aria-pressed={grouped} title={locale.t('issues.group.toggleHint')} onClick={toggleGrouped}>{locale.t('issues.group.toggle')}</Button>}
          <Button variant={selectedId ? 'secondary' : 'primary'} onClick={() => requestCreate(null)}>{locale.t('issues.create')}</Button>
        </header>
        <div className="multica-issue-filters">
          <input type="search" aria-label={locale.t('issues.filter.aria')} placeholder={locale.t('issues.search.placeholder')} value={filter.query} onChange={(event) => setFilter({ ...filter, query: event.target.value })} />
          <Select aria-label={locale.t('issues.filter.status.aria')} value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value })}>
            <option value="">{locale.t('issues.filter.allStatuses')}</option>{ISSUE_STATUSES.map((status) => <option key={status} value={status}>{locale.statusLabel(status)}</option>)}
          </Select>
          <Select aria-label={locale.t('issues.filter.priority.aria')} value={filter.priority} onChange={(event) => setFilter({ ...filter, priority: event.target.value })}>
            <option value="">{locale.t('issues.filter.allPriorities')}</option>{ISSUE_PRIORITIES.map((priority) => <option key={priority} value={priority}>{locale.priorityLabel(priority)}</option>)}
          </Select>
          <Select aria-label={locale.t('issues.filter.view.aria')} value={filter.view} onChange={(event) => setFilter({ ...filter, view: event.target.value as IssueFilter['view'] })}>
            <option value="all">{locale.t('issues.filter.all')}</option><option value="my-work">{locale.t('issues.filter.myWork')}</option><option value="working">{locale.t('issues.filter.working')}</option><option value="subscribed">{locale.t('issues.filter.subscribed')}</option>
          </Select>
        </div>
        {error && <Notice tone="error" onDismiss={() => setError('')} dismissLabel={locale.t('issues.detail.dismissError')}>{error}</Notice>}
        {issuesQuery.isPending && <EmptyState title={locale.t('issues.loading')} loading />}
        {issuesQuery.isError && <Notice tone="error" actions={<Button onClick={() => void issuesQuery.refetch()}>{locale.t('common.retry')}</Button>}>{locale.errorMessage(issuesQuery.error)}</Notice>}
        {!issuesQuery.isPending && !issuesQuery.isError && issues.length === 0 && (
          <EmptyState title={issuesQuery.data?.total === 0 ? locale.t('issues.empty.title') : locale.t('issues.empty.filtered')} description={locale.t('issues.empty.body')} icon="issues" />
        )}
        {layout === 'list' ? <IssueListView issues={issues} assignees={assigneesQuery.data ?? []} onOpen={(issue) => requestIssue(issue.id)} onOpenRun={openRun} onStatusChange={changeStatus} grouping={grouping} /> : <IssueBoardView issues={issues} assignees={assigneesQuery.data ?? []} onOpen={(issue) => requestIssue(issue.id)} onStatusChange={changeStatus} />}
        {nextCursor !== null && !onlyFoldedLeft && <Button busy={loadingMore} onClick={() => void loadMore()}>{locale.t('issues.loadMore')}</Button>}
      </div>
      {selectedId && <IssueDetail key={selectedId} leaveGuard={guardDetailLeave} call={call} workspaceId={workspaceId} issueId={selectedId} initialOutcome={lastOutcome?.issue.id === selectedId ? lastOutcome : undefined} onClose={() => selectIssue(null)} onSelectIssue={requestIssue} onCreateSubIssue={requestCreate} onUpdate={updateIssue} requestedRunId={selectedRunId} onRunIntentConsumed={() => setSelectedRunId(null)} />}
      {createParent !== undefined && <CreateIssueDialog call={call} workspaceId={workspaceId} parentIssueId={createParent ?? undefined} onCreated={(issue, outcome) => { setLastOutcome({ issue, runOutcome: outcome }); setSelectedRunId(null); setSelectedId(issue.id); }} onOpenRun={openRun} onClose={() => setCreateParent(undefined)} />}
    </section>
  );
}
