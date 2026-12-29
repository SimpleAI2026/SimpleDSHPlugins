import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AgentTranscriptDialog } from '@multica/views/common/task-transcript/agent-transcript-dialog';
import type { RunDto } from '../../shared/contracts/actions.ts';
import type { HostCall } from '../types.ts';
import { useAgents } from '../api/team-data.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { Popover } from '../ui/Popover.tsx';
import { UiIcon } from '../ui/Icons.tsx';
import { Elapsed } from './Elapsed.tsx';
import { useMulticaLocale } from './locale.ts';

export function useActiveRuns(call: HostCall, workspaceId: string | undefined) {
  return useQuery({
    // Under `runs` so that every run event refreshes it without another poller.
    queryKey: ['runs', workspaceId, 'active'],
    enabled: Boolean(workspaceId),
    queryFn: () => call('run.list', { active: true, limit: 200 }, { workspaceId }),
  });
}

function ActivityPanel({ runs, agentName, onOpen, onStop, onRuntimes }: {
  runs: RunDto[];
  agentName: (id: string) => string;
  onOpen: (run: RunDto) => void;
  onStop: (run: RunDto) => void;
  onRuntimes: () => void;
}) {
  const locale = useMulticaLocale();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => { panelRef.current?.focus(); }, []);
  return <div className="multica-activity-panel" ref={panelRef} tabIndex={-1}>
    <h2>{locale.t('activity.title')}</h2>
    {runs.length === 0 ? <p className="multica-activity-empty">{locale.t('activity.empty')}</p> : <ul>
      {runs.map((run) => {
        const source = run.issueId ? run.issueIdentifier ?? run.issueId.slice(0, 8) : locale.t('activity.chat');
        const label = `${agentName(run.agentId)} · ${source}`;
        return <li key={run.id} data-run-id={run.id}>
          <div className="multica-activity-line"><strong>{label}</strong><span className="multica-run-status" data-status={run.status}>{locale.runStatusLabel(run.status)}</span>{run.startedAt && run.status !== 'queued' ? <Elapsed since={run.startedAt} /> : null}</div>
          {run.activity ? <p className="multica-run-activity" title={run.activity}>{run.activity}</p> : null}
          {run.status === 'queued' && run.queueReason ? <p className="multica-run-activity">{locale.t(`run.queue.${run.queueReason}`)}</p> : null}
          <div className="multica-activity-actions">
            <Button size="sm" aria-label={`${locale.t('activity.open')} ${label}`} onClick={() => onOpen(run)}>{locale.t('activity.open')}</Button>
            <Button size="sm" variant="danger" aria-label={`${locale.t('common.stop')} ${label}`} onClick={() => onStop(run)}>{locale.t('common.stop')}</Button>
          </div>
        </li>;
      })}
    </ul>}
    <Button size="sm" variant="quiet" onClick={onRuntimes}>{locale.t('activity.runtimes')}</Button>
  </div>;
}

/**
 * The header's runtime status, which also lists what is running and queued. While the runtimes are loading
 * or failed, their indicator keeps its own element and the list stays reachable from a count beside it.
 */
export function ActivityMenu({ call, workspaceId, online, total, state, onOpenIssueRun, onOpenRuntimes }: {
  call: HostCall;
  workspaceId: string | undefined;
  online: number;
  total: number;
  state: 'ready' | 'loading' | 'failed';
  onOpenIssueRun: (issueId: string, runId: string) => void;
  onOpenRuntimes: () => void;
}) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [stopping, setStopping] = useState<RunDto | null>(null);
  const [transcript, setTranscript] = useState<RunDto | null>(null);
  const active = useActiveRuns(call, workspaceId);
  const agents = useAgents(call, open || transcript || stopping ? workspaceId : undefined, true);
  const runs = Array.isArray(active.data) ? active.data : [];
  const running = runs.filter((run) => run.status !== 'queued').length;
  const queued = runs.length - running;
  const agentName = (id: string) => agents.data?.find((agent) => agent.id === id)?.name ?? id.slice(0, 8);
  const counts = [running ? locale.t('activity.running', { count: running }) : '', queued ? locale.t('activity.queued', { count: queued }) : ''].filter(Boolean).join(' · ');
  const trigger = state === 'ready' || counts;
  const toggle = () => setOpen((value) => !value);

  return <>
    {state === 'loading' && <span className="multica-status-pill" data-state="loading" role="status">{locale.t('shell.status.loading')}</span>}
    {state === 'ready' ? <button ref={anchorRef} type="button" className="multica-status-pill" data-state="ready" title={locale.t('activity.title')}
      aria-haspopup="dialog" aria-expanded={open} aria-label={`${locale.t('shell.status.label')}: ${online}/${total}${counts ? ` · ${counts}` : ''}`} onClick={toggle}>
      <span className="multica-status-dot" data-state={online > 0 ? 'ok' : 'idle'} />{`${online}/${total} ${locale.t('shell.team.runtimes')}`}{counts ? <span className="multica-status-counts">{counts}</span> : null}
      <UiIcon name="chevron-down" size={12} />
    </button> : counts ? <button ref={anchorRef} type="button" className="multica-activity-pill" aria-haspopup="dialog" aria-expanded={open} title={locale.t('activity.title')} onClick={toggle}>
      <span className="multica-status-counts">{counts}</span><UiIcon name="chevron-down" size={12} />
    </button> : null}
    {open && trigger && <Popover anchorRef={anchorRef} onClose={() => setOpen(false)} role="dialog" ariaLabel={locale.t('activity.title')} preferredWidth={380} maxHeight={480} placement="bottom-end">
      <ActivityPanel runs={runs} agentName={agentName}
        onOpen={(run) => { setOpen(false); if (run.issueId) onOpenIssueRun(run.issueId, run.id); else setTranscript(run); }}
        onStop={(run) => { setOpen(false); setStopping(run); }}
        onRuntimes={() => { setOpen(false); onOpenRuntimes(); }} />
    </Popover>}
    {stopping && workspaceId && <ConfirmDialog title={locale.t('run.log.stopQuestion')} onClose={() => setStopping(null)} cancelLabel={locale.t('common.keepRunning')} confirmLabel={locale.t('common.confirmStop')}
      onConfirm={async () => {
        await call('run.cancel', { id: stopping.id }, { workspaceId });
        await queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });
      }}>
      <p>{agentName(stopping.agentId)} · {stopping.issueIdentifier ?? locale.t('activity.chat')}</p>
    </ConfirmDialog>}
    {transcript && workspaceId && <AgentTranscriptDialog open onOpenChange={() => setTranscript(null)} task={runs.find((run) => run.id === transcript.id) ?? transcript} call={call} workspaceId={workspaceId} agentName={agentName(transcript.agentId)} issueIdentifier={locale.t('activity.chat')} />}
  </>;
}
