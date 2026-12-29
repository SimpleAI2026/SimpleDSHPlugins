import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HostCall, IssueMutationResult, IssueView } from '@multica/dsh/types';
import { useAssignees } from '@multica/dsh/api/multica-data';
import { useRuntimes } from '@multica/dsh/api/team-data';
import { useRuns } from '@multica/dsh/api/run-data';
import { runOutcomeMessage, runOutcomeTone } from '@multica/dsh/app/run-outcome';
import { Button } from '@multica/dsh/ui/Button';
import { ConfirmDialog } from '@multica/dsh/ui/ConfirmDialog';
import { Notice } from '@multica/dsh/ui/Notice';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { AgentTranscriptDialog } from '../../common/task-transcript/agent-transcript-dialog.tsx';
import { IssueRunsDialog } from './issue-runs-dialog.tsx';
import { buildRunTimeline, formatRunDuration, type RunRecord } from './issue-run-timeline.ts';

interface ExecutionLogSectionProps {
  issue: IssueView;
  outcome?: IssueMutationResult;
  onOutcome?: (outcome: IssueMutationResult) => void;
  identifier?: string;
  issueTitle?: string;
  call: HostCall;
  workspaceId: string;
  requestedRunId?: string | null;
  onRunIntentConsumed?: () => void;
  /** False while the review panel holds the primary action. */
  primary?: boolean;
}

const PERMISSION_REASONS = new Set(['permission_confirmation_required', 'in_place_confirmation_required']);

export function canExecuteIssue(issue: IssueView) {
  return Boolean(issue.assigneeId && (issue.assigneeType === 'agent' || issue.assigneeType === 'squad') && issue.status !== 'done' && issue.status !== 'cancelled' && issue.blockedCount === 0);
}

export function ExecutionLogSection({ issue, outcome, onOutcome, identifier = '', issueTitle, call, workspaceId, requestedRunId, onRunIntentConsumed, primary = true }: ExecutionLogSectionProps) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const query = useRuns(call, workspaceId, issue.id);
  const runtimes = useRuntimes(call, workspaceId);
  const assignees = useAssignees(call, workspaceId);
  const [open, setOpen] = useState(true);
  const [runsOpen, setRunsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcomeState, setOutcomeState] = useState(outcome);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [permissionReason, setPermissionReason] = useState<string | null>(null);
  const [startOver, setStartOver] = useState(false);
  const runs = useMemo(() => query.data ?? [], [query.data]);
  const timeline = useMemo(() => buildRunTimeline(runs, Date.now()), [runs]);
  const active = timeline.runs.filter((run) => run.active).toSorted((a, b) => a.startMs - b.startMs);
  const past = timeline.runs.filter((run) => !run.active).reverse();
  const selected = runs.find((run) => run.id === selectedId) ?? null;
  const selectedAgentName = selected ? assignees.data?.find((item) => item.type === 'agent' && item.id === selected.agentId)?.name : undefined;
  const closeTranscript = useCallback(() => setSelectedId(null), []);
  const changeRuns = useCallback((next: boolean) => setRunsOpen(next), []);
  const hasWorktree = runs.some((run) => run.workdirMode !== 'in_place' && Boolean(run.branch));
  const lostWorkdir = runs[0]?.status === 'failed' && runs[0].failureReason === 'workdir_missing';
  const terminal = issue.status === 'done' || issue.status === 'cancelled';
  const canExecute = canExecuteIssue(issue);
  const outcomeValue = outcomeState?.runOutcome ?? (terminal || issue.blockedCount > 0 ? { status: 'blocked', reason: 'status_or_dependencies' } : null);
  const latestRuntime = runs[0] ? runtimes.data?.find((runtime) => runtime.id === runs[0]!.runtimeId) : null;

  useEffect(() => { setOutcomeState(outcome); }, [outcome]);
  useEffect(() => {
    if (!requestedRunId || !runs.some((run) => run.id === requestedRunId)) return;
    setSelectedId(requestedRunId);
    onRunIntentConsumed?.();
  }, [onRunIntentConsumed, requestedRunId, runs]);

  const cancel = async (run: RunRecord) => {
    await call('run.cancel', { id: run.id }, { workspaceId });
    setCancelId(null);
    await query.refetch();
  };

  async function dispatch(authorization: { authorized?: boolean; inPlaceAuthorized?: boolean } = {}) {
    if (dispatchBusy || !canExecute || !issue.assigneeId || !issue.assigneeType) return undefined;
    setDispatchBusy(true);
    setError(null);
    try {
      const result = await call('run.dispatch', {
        issueId: issue.id,
        assigneeType: issue.assigneeType as 'agent' | 'squad',
        assigneeId: issue.assigneeId,
        prompt: `${issue.title}\n\n${issue.description ?? ''}`,
        ...(startOver && hasWorktree ? { workdir: 'new' as const } : {}),
        ...authorization,
      }, { workspaceId });
      const next = { issue, runOutcome: result };
      setOutcomeState(next);
      onOutcome?.(next);
      if (result.status === 'blocked' && PERMISSION_REASONS.has(result.reason ?? '')) setPermissionReason(result.reason!);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issue.id] }),
        queryClient.invalidateQueries({ queryKey: ['activity', workspaceId, issue.id] }),
      ]);
      if (result.status === 'queued') setStartOver(false);
      if (result.runId) setSelectedId(result.runId);
      return result;
    } catch (cause) {
      setError(locale.errorMessage(cause));
      return undefined;
    } finally {
      setDispatchBusy(false);
    }
  }

  const visible = [...active, ...past.slice(0, Math.max(0, 3 - active.length))];
  const emptyMessage = issue.assigneeType === 'member' ? locale.t('run.outcome.none.member') : !issue.assigneeId ? locale.t('run.outcome.none.unassigned') : locale.t('run.outcome.none.default');
  return (
    <section className="multica-detail-section multica-execution-log" aria-label={locale.t('run.log.title')}>
      <div className="multica-section-heading">
        <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{locale.t('run.log.title')} <span>{runs.length}</span></button>
        <div className="multica-execution-actions">
          {hasWorktree && canExecute && <label className="multica-start-over" title={locale.t('run.startOver.hint')}><input type="checkbox" checked={startOver} disabled={dispatchBusy} onChange={(event) => setStartOver(event.target.checked)} />{locale.t('run.startOver.label')}</label>}
          <Button variant={canExecute && primary ? 'primary' : 'secondary'} busy={dispatchBusy} disabled={!canExecute} onClick={() => void dispatch()}>{locale.t('run.outcome.execute')}</Button>
          <Button variant="quiet" onClick={() => setRunsOpen(true)}>{locale.t('run.log.viewAll')}</Button>
        </div>
      </div>
      {open && <>
        {query.isPending && <p role="status">{locale.t('run.log.loading')}</p>}
        {query.isError && <Notice tone="error" actions={<Button onClick={() => void query.refetch()}>{locale.t('common.retry')}</Button>}>{locale.t('run.log.loadFailed')}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {!query.isPending && !query.isError && runs.length === 0 && !outcomeValue && <Notice tone="info">{emptyMessage}</Notice>}
        {outcomeValue && <Notice tone={runOutcomeTone(outcomeValue)} title={outcomeValue.status === 'blocked' ? locale.t('run.outcome.blocked') : undefined} actions={<>
          {outcomeValue.runId && <Button onClick={() => setSelectedId(outcomeValue.runId!)}>{locale.t('run.outcome.open')}</Button>}
          {outcomeValue.status === 'blocked' && PERMISSION_REASONS.has(outcomeValue.reason ?? '') && <Button onClick={() => setPermissionReason(outcomeValue.reason!)}>{locale.t('run.outcome.confirmPermissionTitle')}</Button>}
        </>}>{runOutcomeMessage(locale, outcomeValue)}</Notice>}
        {latestRuntime && latestRuntime.status !== 'online' && runs[0]?.status === 'queued' && <Notice tone="warning">{locale.t('run.outcome.reason.runtime_unavailable')}</Notice>}
        {lostWorkdir && <Notice tone="warning">{locale.t('run.workdirMissing')}</Notice>}
        <div className="multica-run-list">
          {visible.map((item) => (
            <div className="multica-run-row" key={item.task.id} data-active={item.active}>
              <button type="button" className="multica-run-open" onClick={() => setSelectedId(item.task.id)}>
                <span className="multica-run-status" data-status={item.task.status}>{locale.runStatusLabel(item.task.status)}</span>
                <span>{locale.t('run.attempt', { trigger: locale.enumLabel('trigger', item.task.triggerType), attempt: item.task.attempt })}{item.task.status === 'queued' && item.task.queueReason ? <small className="multica-queue-reason">{locale.t(`run.queue.${item.task.queueReason}`)}</small> : null}</span>
                <span>{formatRunDuration(item.active ? Date.now() - item.startMs : item.durationMs)}</span>
              </button>
              {item.active && <Button variant="danger" onClick={() => setCancelId(item.task.id)}>{locale.t('common.stop')}</Button>}
            </div>
          ))}
        </div>
        {cancelId && <ConfirmDialog title={locale.t('run.log.stopQuestion')} onClose={() => setCancelId(null)} cancelLabel={locale.t('common.keepRunning')} confirmLabel={locale.t('common.confirmStop')} onConfirm={async () => { const run = runs.find((item) => item.id === cancelId); if (!run) return false; await cancel(run); }}><p>{locale.t('run.log.stopQuestion')}</p></ConfirmDialog>}
      </>}
      <IssueRunsDialog open={runsOpen} onOpenChange={changeRuns} issueId={issue.id} identifier={identifier} issueTitle={issueTitle} call={call} workspaceId={workspaceId} />
      {selected && <AgentTranscriptDialog open onOpenChange={closeTranscript} task={selected} call={call} workspaceId={workspaceId} agentName={selectedAgentName} issueIdentifier={identifier} />}
      {permissionReason && <ConfirmDialog title={locale.t('run.outcome.confirmPermissionTitle')} tone="primary" onClose={() => setPermissionReason(null)} confirmLabel={locale.t('run.outcome.confirmExecute')} onConfirm={async () => { const authorization = permissionReason === 'in_place_confirmation_required' ? { inPlaceAuthorized: true } : { authorized: true }; const result = await dispatch(authorization); return Boolean(result); }}><p>{locale.t('run.outcome.confirmPermissionBody')}</p></ConfirmDialog>}
    </section>
  );
}
