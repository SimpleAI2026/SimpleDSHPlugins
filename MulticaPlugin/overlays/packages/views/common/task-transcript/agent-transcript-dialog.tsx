import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HostCall } from '@multica/dsh/types';
import { HostClientError } from '@multica/dsh/api/host-client';
import { useRunEvents } from '@multica/dsh/api/run-data';
import { Button } from '@multica/dsh/ui/Button';
import { Badge } from '@multica/dsh/ui/Badge';
import { Modal } from '@multica/dsh/ui/Modal';
import { ConfirmDialog } from '@multica/dsh/ui/ConfirmDialog';
import { Notice } from '@multica/dsh/ui/Notice';
import { useMulticaLocale, type MulticaLocaleRuntime } from '@multica/dsh/app/locale';
import type { RunEvent } from '@multica/shared/runtime-protocol';
import { formatRunDuration, type RunRecord } from '@multica/views/issues/components/issue-run-timeline';
import { FollowUpComposer } from '@multica/dsh/app/FollowUpComposer';
import { RunChanges } from '@multica/dsh/app/RunChanges';
import { buildSteps, type TraceStep } from './build-steps.ts';
import { redactSecrets } from '@multica/views/common/task-transcript/redact';
import { traceEventCopyText, traceEventSummary, type TraceEvent } from '@multica/views/common/task-transcript/trace-event-presenter';

interface AgentTranscriptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task: RunRecord;
  call: HostCall;
  workspaceId: string;
  agentName?: string;
  issueIdentifier?: string;
}

function presenterEvent(entry: RunEvent): TraceEvent {
  const event = entry.event;
  const base = { seq: entry.sequence, created_at: entry.createdAt, type: event.type === 'message' ? 'text' : event.type === 'unknown' ? event.providerType : event.type };
  if (event.type === 'message' || event.type === 'thinking') return { ...base, content: event.content };
  if (event.type === 'tool_use') return { ...base, tool: event.tool, input: event.input };
  if (event.type === 'tool_result') return { ...base, tool: event.tool, output: event.output };
  if (event.type === 'error') return { ...base, content: event.message };
  if (event.type === 'status') return { ...base, content: event.status };
  if (event.type === 'usage') return { ...base, content: JSON.stringify(event.usage) };
  return { ...base, content: JSON.stringify(event.raw) };
}

function eventLabel(entry: RunEvent, locale: MulticaLocaleRuntime): string {
  const type = entry.event.type;
  if (type === 'message') return locale.t('run.event.agent');
  if (type === 'thinking') return locale.t('run.event.thinking');
  if (type === 'status') return locale.t('run.event.status');
  if (type === 'error') return locale.t('run.event.error');
  if (type === 'usage') return locale.t('run.event.usage');
  if (type === 'tool_use' || type === 'tool_result') return entry.event.tool;
  return entry.providerType;
}

function stepText(step: TraceStep): string {
  const entries = step.kind === 'call' ? [step.call, step.result] : [step.item];
  return entries.flatMap((entry) => entry ? [entry.providerType, traceEventSummary(presenterEvent(entry)), traceEventCopyText(presenterEvent(entry))] : []).join(' ').toLowerCase();
}

function StepDetails({ step }: { step: TraceStep }) {
  const locale = useMulticaLocale();
  const entries = step.kind === 'call' ? [step.call, step.result] : [step.item];
  return <div className="multica-transcript-details">{entries.map((entry) => entry && <section key={`${entry.id}-${entry.event.type}`}><h3>{eventLabel(entry, locale)}</h3><pre>{redactSecrets(traceEventCopyText(presenterEvent(entry)))}</pre>{entry.truncated && <p role="note">{locale.t('run.transcript.truncated', { bytes: entry.omittedBytes })}</p>}</section>)}{step.kind === 'call' && step.durationMs !== undefined && <p>{locale.t('run.transcript.duration', { duration: formatRunDuration(step.durationMs) })}</p>}</div>;
}

export function AgentTranscriptDialog({ open, onOpenChange, task, call, workspaceId, agentName, issueIdentifier }: AgentTranscriptDialogProps) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const transcript = useRunEvents(call, workspaceId, task.id, open);
  const [query, setQuery] = useState('');
  const [newestFirst, setNewestFirst] = useState(false);
  const [selectedSeq, setSelectedSeq] = useState<number | null>(null);
  const [following, setFollowing] = useState(true);
  const [scrollWindow, setScrollWindow] = useState({ top: 0, height: 400 });
  const [confirmStop, setConfirmStop] = useState(false);
  const [permissionRetry, setPermissionRetry] = useState<{ fresh: boolean; workdir?: 'new' } | null>(null);
  const [startOver, setStartOver] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowHeightsRef = useRef(new Map<number, number>());
  const [rowHeightsVersion, setRowHeightsVersion] = useState(0);
  const retryRequests = useRef(new Map<string, string>());
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const measureRow = useCallback((seq: number, node: HTMLElement) => {
    const height = node.getBoundingClientRect().height;
    if (height <= 0 || rowHeightsRef.current.get(seq) === height) return;
    rowHeightsRef.current.set(seq, height);
    setRowHeightsVersion((value) => value + 1);
  }, []);

  useEffect(() => { rowHeightsRef.current.clear(); setSelectedSeq(null); setQuery(''); setConfirmStop(false); setPermissionRetry(null); setActionError(null); setStartOver(false); setShowChanges(false); setFollowing(true); }, [task.id]);
  useEffect(() => {
    if (!open || task.status !== 'running') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, task.status]);

  const steps = useMemo(() => buildSteps(transcript.events), [transcript.events]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const result = needle ? steps.filter((step) => stepText(step).includes(needle)) : steps;
    return newestFirst ? [...result].reverse() : result;
  }, [steps, query, newestFirst]);
  const rowLayout = useMemo(() => {
    const offsets = [0];
    for (const step of filtered) offsets.push(offsets.at(-1)! + (rowHeightsRef.current.get(step.seq) ?? 44));
    return { offsets, totalHeight: offsets.at(-1)! };
  }, [filtered, rowHeightsVersion]);
  const overscan = 12;
  const indexAt = (top: number) => {
    let low = 0;
    let high = rowLayout.offsets.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (rowLayout.offsets[middle]! <= top) low = middle;
      else high = middle - 1;
    }
    return Math.max(0, Math.min(filtered.length - 1, low));
  };
  const firstVisible = Math.max(0, indexAt(scrollWindow.top) - overscan);
  const lastVisible = Math.min(filtered.length, indexAt(scrollWindow.top + scrollWindow.height) + overscan + 1);
  const visibleSteps = filtered.slice(firstVisible, lastVisible);
  const active = ['queued', 'dispatched', 'running'].includes(task.status);
  const duration = task.startedAt ? Date.parse(task.startedAt) : Date.parse(task.createdAt);
  const elapsed = task.completedAt ? Date.parse(task.completedAt) - duration : now - duration;
  const shortAgent = agentName ?? task.agentId.slice(0, 8);
  const context = issueIdentifier ?? (task.issueId ? task.issueId.slice(0, 8) : locale.t('issues.title'));
  const title = locale.t('run.transcript.title', { agent: shortAgent, issue: context, attempt: task.attempt });

  useLayoutEffect(() => {
    if (!open || !following) return;
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = newestFirst ? 0 : element.scrollHeight;
  }, [open, following, newestFirst, filtered.length, transcript.resetCount]);

  const jumpToLatest = () => { setFollowing(true); const element = scrollRef.current; if (element) element.scrollTop = newestFirst ? 0 : element.scrollHeight; };
  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    element.querySelectorAll<HTMLElement>('.multica-transcript-row[data-seq]').forEach((row) => measureRow(Number(row.dataset.seq), row));
    setScrollWindow({ top: element.scrollTop, height: element.clientHeight || 400 });
    setFollowing(newestFirst ? element.scrollTop <= 16 : element.scrollHeight - element.scrollTop - element.clientHeight <= 16);
  };
  const refreshRuns = async () => { await queryClient.invalidateQueries({ queryKey: ['runs', workspaceId, task.issueId] }); };
  const stop = async () => {
    await call('run.cancel', { id: task.id }, { workspaceId });
    setConfirmStop(false);
    await Promise.all([refreshRuns(), transcript.refresh()]);
  };
  const retry = async (fresh: boolean, workdir: 'new' | undefined = startOver ? 'new' : undefined) => {
    if (busy) return;
    const key = `${task.id}:${fresh}:${workdir ?? 'reuse'}`;
    const requestId = retryRequests.current.get(key) ?? crypto.randomUUID();
    retryRequests.current.set(key, requestId);
    setBusy(true); setActionError(null);
    try { await call('run.retry', { id: task.id, fresh, ...(workdir ? { workdir } : {}) }, { workspaceId, requestId }); setPermissionRetry(null); await refreshRuns(); }
    catch (cause) { if (cause instanceof HostClientError && cause.code === 'in_place_confirmation_required') setPermissionRetry({ fresh, workdir }); else setActionError(locale.errorMessage(cause)); }
    finally { retryRequests.current.delete(key); setBusy(false); }
  };

  if (!open) return null;
  return <>
    <Modal title={title} description={issueIdentifier} onClose={close} size="full" bodyLayout="fixed" closeLabel={locale.t('run.transcript.closeAria')}
      headerExtra={<div className="multica-transcript-header-actions">
        <Badge tone={task.status === 'failed' ? 'danger' : task.status === 'completed' ? 'success' : 'warning'}>{locale.runStatusLabel(task.status)}</Badge>
        <span className="multica-run-time">{formatRunDuration(elapsed)}</span>
        {task.workdirMode === 'worktree' && <Button onClick={() => setShowChanges(true)}>{locale.t('review.viewChanges')}</Button>}
        {active && <Button variant="danger" onClick={() => setConfirmStop(true)}>{locale.t('common.stop')}</Button>}
        {(task.status === 'failed' || task.status === 'cancelled') && <>{task.workdirMode === 'worktree' && <label className="multica-start-over" title={locale.t('run.startOver.hint')}><input type="checkbox" checked={startOver} disabled={busy} onChange={(event) => setStartOver(event.target.checked)} />{locale.t('run.startOver.label')}</label>}<Button busy={busy} onClick={() => void retry(false)}>{locale.t('common.retry')}</Button><Button busy={busy} disabled={busy} onClick={() => void retry(true)}>{locale.t('run.transcript.freshRetry')}</Button></>}
      </div>}
      footer={<><span className="multica-transcript-close-note">{locale.t('run.transcript.closeNote')}</span><Button variant="secondary" onClick={close}>{locale.t('common.close')}</Button></>}>
      <article className="multica-transcript" data-run-id={task.id}>
        <dl className="multica-run-facts">
          <div><dt>{locale.t('run.transcript.trigger')}</dt><dd>{locale.enumLabel('trigger', task.triggerType)}{task.attempt > 1 ? ` · ${locale.t('run.attemptShort', { attempt: task.attempt })}` : ''}</dd></div>
          <div><dt>{locale.t('run.transcript.permission')}</dt><dd>{locale.enumLabel('permission', task.permissionMode)}</dd></div>
          <div><dt>{locale.t('run.transcript.worktree')}</dt><dd>{task.branch ?? task.workdirPath}</dd></div>
          {task.providerSessionId && <div><dt>{locale.t('run.transcript.session')}</dt><dd>{task.providerSessionId}{task.continuity ? ` · ${locale.enumLabel('continuity', task.continuity)}` : ''}</dd></div>}
          <div><dt>{locale.t('run.transcript.runId')}</dt><dd><code>{task.id}</code></dd></div>
          {task.error && <div className="multica-run-error"><dt>{locale.t('run.transcript.diagnostics')}</dt><dd>{task.error}</dd></div>}
        </dl>
        {actionError && <Notice tone="error">{actionError}</Notice>}
        {(task.failureReason === 'workdir_missing' || task.failureReason === 'workdir_source_unknown') && <Notice tone="warning" actions={task.failureReason === 'workdir_missing' ? <Button busy={busy} onClick={() => void retry(false, 'new')}>{locale.t('run.startOver.retry')}</Button> : undefined}>{locale.t(task.failureReason === 'workdir_missing' ? 'run.workdirMissing' : 'run.workdirSourceUnknown')}</Notice>}
        <div className="multica-transcript-toolbar">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={locale.t('run.transcript.searchPlaceholder')} aria-label={locale.t('run.transcript.searchAria')} />
          <Button aria-pressed={newestFirst} onClick={() => { setNewestFirst((value) => !value); setFollowing(true); }}>{locale.t('run.transcript.newestFirst')}</Button>
          <span>{filtered.length} / {steps.length}</span>
        </div>
        {transcript.droppedBefore > 0 && <p role="note">{locale.t('run.transcript.windowNote', { count: transcript.droppedBefore })}</p>}
        <div className="multica-transcript-layout">
          <div className="multica-transcript-scroll" ref={scrollRef} onScroll={onScroll} role="log" aria-label={locale.t('run.transcript.logAria')} aria-live="off" data-following={following}>
            {transcript.pending && <p role="status">{locale.t('run.transcript.loading')}</p>}
            {transcript.error && <Notice tone="error" actions={<Button onClick={() => void transcript.refresh()}>{locale.t('run.transcript.retryEvents')}</Button>}>{locale.errorMessage(transcript.error)}</Notice>}
            {!transcript.pending && filtered.length === 0 && <p className="multica-detail-state">{locale.t(steps.length === 0 ? 'run.transcript.noEvents' : 'run.transcript.noMatch')}</p>}
            {firstVisible > 0 && <div aria-hidden="true" style={{ height: rowLayout.offsets[firstVisible] }} />}
            {visibleSteps.map((step) => {
              const entries = step.kind === 'call' ? [step.call, step.result] : [step.item];
              const first = entries.find(Boolean)!;
              const selected = selectedSeq === step.seq;
              return <div className="multica-transcript-row" data-seq={step.seq} key={step.seq} ref={(node) => {
                if (!node) return;
                measureRow(step.seq, node);
                if (typeof window.ResizeObserver !== 'function') return;
                const observer = new window.ResizeObserver(() => measureRow(step.seq, node));
                observer.observe(node);
                return () => observer.disconnect();
              }}><button type="button" aria-expanded={selected} onClick={() => setSelectedSeq(selected ? null : step.seq)}><span className="multica-event-label">{eventLabel(first, locale)}</span><span className="multica-event-summary">{redactSecrets(traceEventSummary(presenterEvent(first)))}</span><time>{new Date(step.startedAt ?? task.createdAt).toLocaleTimeString(locale.locale)}</time></button>{selected && <StepDetails step={step} />}</div>;
            })}
            {lastVisible < filtered.length && <div aria-hidden="true" style={{ height: rowLayout.totalHeight - rowLayout.offsets[lastVisible]! }} />}
          </div>
          {!following && <Button className="multica-jump-latest" onClick={jumpToLatest}>{locale.t('run.transcript.jumpLatest')}</Button>}
        </div>
        <FollowUpComposer call={call} workspaceId={workspaceId} run={task} />
      </article>
    </Modal>
    {showChanges && <Modal title={locale.t('changes.title')} description={issueIdentifier} size="full" onClose={() => setShowChanges(false)} closeLabel={locale.t('common.closeDialog')} footer={<Button onClick={() => setShowChanges(false)}>{locale.t('common.close')}</Button>}>
      <RunChanges call={call} workspaceId={workspaceId} runId={task.id} />
    </Modal>}
    {confirmStop && <ConfirmDialog title={locale.t('common.confirmStop')} onClose={() => setConfirmStop(false)} cancelLabel={locale.t('common.keepRunning')} confirmLabel={locale.t('common.confirmStop')} onConfirm={stop}><p>{locale.t('run.transcript.stopConfirmBody')}</p></ConfirmDialog>}
    {permissionRetry && <ConfirmDialog title={locale.t('run.outcome.confirmPermissionTitle')} tone="primary" onClose={() => setPermissionRetry(null)} confirmLabel={locale.t('run.transcript.inPlaceRetryConfirm')} onConfirm={async () => { await call('run.retry', { id: task.id, fresh: permissionRetry.fresh, ...(permissionRetry.workdir ? { workdir: permissionRetry.workdir } : {}), inPlaceAuthorized: true }, { workspaceId, requestId: crypto.randomUUID() }); setPermissionRetry(null); await refreshRuns(); }}><p>{locale.t('run.transcript.inPlaceRetryBody')}</p></ConfirmDialog>}
  </>;
}
