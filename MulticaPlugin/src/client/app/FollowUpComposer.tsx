import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { RunDto } from '../../shared/contracts/actions.ts';
import type { HostCall } from '../types.ts';
import { useRuns } from '../api/run-data.ts';
import { useRuntimes } from '../api/team-data.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { Notice } from '../ui/Notice.tsx';
import { useMulticaLocale } from './locale.ts';

/** Additional requests for an Issue Run: steer the current turn when the provider can, or queue the next one. */
export function FollowUpComposer({ call, workspaceId, run }: { call: HostCall; workspaceId: string; run: RunDto }) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const runs = useRuns(call, workspaceId, run.issueId);
  const runtimes = useRuntimes(call, workspaceId);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [confirmation, setConfirmation] = useState<{ text: string; mode: 'steer' | 'queue' } | null>(null);
  const active = run.status === 'queued' || run.status === 'dispatched' || run.status === 'running';
  const steering = run.status === 'running' && runtimes.data?.find((item) => item.id === run.runtimeId)?.capabilities?.steering === true;
  const followUps = (runs.data ?? []).filter((item) => item.triggerType === 'follow_up' && item.retryOf === run.id)
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
  const queued = followUps.filter((item) => item.status === 'queued');
  // A request that was sent again no longer needs to be offered.
  const skipped = followUps.filter((item) => item.status === 'cancelled' && item.failureReason === 'source_run_failed'
    && !followUps.some((later) => later.createdAt > item.createdAt && later.prompt === item.prompt));
  if (!run.issueId || (!active && !queued.length && !skipped.length)) return null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });

  async function send(value: string, mode: 'steer' | 'queue', inPlaceAuthorized = false) {
    if (!value.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await call('run.steer', { id: run.id, guidance: value.trim(), mode, ...(inPlaceAuthorized ? { inPlaceAuthorized: true } : {}) }, { workspaceId });
      if (result.permissionRequired) { setConfirmation({ text: value, mode }); return; }
      if (result.reason === 'in_place_disabled') { setNotice({ tone: 'error', text: locale.t('run.outcome.reason.in_place_disabled') }); return; }
      setText('');
      if (result.accepted) setNotice({ tone: 'info', text: locale.t('followUp.steered') });
      else if (mode === 'steer') setNotice({ tone: 'info', text: locale.t('followUp.notAcknowledged') });
      await refresh();
    } catch (cause) { setNotice({ tone: 'error', text: locale.errorMessage(cause) }); }
    finally { setBusy(false); }
  }

  async function withdraw(item: RunDto) {
    setNotice(null);
    try {
      const result = await call('run.cancel', { id: item.id, queuedOnly: true }, { workspaceId });
      if (result.unchanged) setNotice({ tone: 'info', text: locale.t('followUp.alreadyStarted') });
      else setText((current) => current.trim() ? `${current}\n${item.prompt ?? ''}` : item.prompt ?? '');
      await refresh();
    } catch (cause) { setNotice({ tone: 'error', text: locale.errorMessage(cause) }); }
  }

  return <section className="multica-follow-up" aria-label={locale.t('followUp.title')}>
    {queued.map((item) => <div className="multica-follow-up-item" key={item.id}>
      <span className="multica-follow-up-state">{locale.t('followUp.queued')}</span><span>{item.prompt}</span>
      <Button size="sm" variant="quiet" onClick={() => void withdraw(item)}>{locale.t('followUp.withdraw')}</Button>
    </div>)}
    {skipped.map((item) => <div className="multica-follow-up-item" key={item.id}>
      <span className="multica-follow-up-state">{locale.t('followUp.notRun')}</span><span>{item.prompt}</span>
      <Button size="sm" disabled={busy} onClick={() => void send(item.prompt ?? '', 'queue')}>{locale.t('followUp.resend')}</Button>
    </div>)}
    {active && <div className="multica-follow-up-compose">
      <textarea aria-label={locale.t('followUp.title')} placeholder={locale.t('followUp.placeholder')} rows={2} maxLength={16000} value={text} onChange={(event) => setText(event.target.value)} />
      {steering && <Button disabled={busy || !text.trim()} onClick={() => void send(text, 'steer')}>{locale.t('followUp.steer')}</Button>}
      <Button disabled={busy || !text.trim()} onClick={() => void send(text, 'queue')}>{locale.t('followUp.queue')}</Button>
    </div>}
    {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
    {confirmation && <ConfirmDialog title={locale.t('run.outcome.confirmPermissionTitle')} tone="primary" onClose={() => setConfirmation(null)} confirmLabel={locale.t('run.outcome.confirmExecute')}
      onConfirm={async () => { const pending = confirmation; setConfirmation(null); await send(pending.text, pending.mode, true); }}>
      <p>{locale.t('run.transcript.inPlaceRetryBody')}</p>
    </ConfirmDialog>}
  </section>;
}
