import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HostCall, IssueView } from '../types.ts';
import { useAssignees } from '../api/multica-data.ts';
import { useRuns } from '../api/run-data.ts';
import { changesSummary, RunChanges, useRunChanges } from './RunChanges.tsx';
import { useMulticaLocale } from './locale.ts';
import { EMPTY_REVIEW_DRAFT, reviewDraftKey, useReviewDrafts } from './review-drafts.ts';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Notice } from '../ui/Notice.tsx';
import { TextAreaField } from '../ui/TextField.tsx';

const EXCERPT_LENGTH = 600;
const CONFIRMABLE = new Set(['permission_confirmation_required', 'in_place_confirmation_required']);

export function ReviewPanel({ issue, call, workspaceId, onApprove, onRequested }: {
  issue: IssueView;
  call: HostCall;
  workspaceId: string;
  onApprove: () => Promise<unknown>;
  onRequested: (result: { runId: string; continuity: 'resumed' | 'new' }) => void;
}) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const runs = useRuns(call, workspaceId, issue.id);
  const assignees = useAssignees(call, workspaceId);
  const source = (runs.data ?? []).filter((run) => run.status === 'completed').toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  const worktree = source && source.workdirMode !== 'in_place';
  const changes = useRunChanges(call, workspaceId, worktree ? source.id : null);
  const key = source ? reviewDraftKey(workspaceId, source.id) : '';
  const draft = useReviewDrafts((state) => state.drafts[key] ?? EMPTY_REVIEW_DRAFT);
  const setFeedback = useReviewDrafts((state) => state.setFeedback);
  const removeNote = useReviewDrafts((state) => state.removeNote);
  const clearDraft = useReviewDrafts((state) => state.clear);
  const [dialog, setDialog] = useState<'changes' | 'request' | null>(null);
  const [busy, setBusy] = useState<'approve' | 'request' | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const sent = useRef<{ content: string; requestId: string } | null>(null);
  const granted = useRef<{ authorized?: boolean; inPlaceAuthorized?: boolean }>({});
  const canSubmit = Boolean(draft.feedback.trim() || draft.notes.length);
  const agentName = source ? assignees.data?.find((item) => item.type === 'agent' && item.id === source.agentId)?.name ?? source.agentId.slice(0, 8) : '';
  const output = source?.output?.trim() ?? '';
  const path = changes.data?.available ? changes.data.path : worktree ? source.workdirPath : null;

  async function approve() {
    setBusy('approve');
    try { await onApprove(); } finally { setBusy(null); }
  }

  async function submit(authorization: { authorized?: boolean; inPlaceAuthorized?: boolean } = {}): Promise<'sent' | 'confirm' | 'failed'> {
    if (!source || busy || !canSubmit) return 'failed';
    setBusy('request');
    setError('');
    const notes = draft.notes.map(({ id: _id, ...note }) => note);
    // The same content resent after a failed response keeps its request id, so it is applied once.
    const content = JSON.stringify([source.id, draft.feedback, notes]);
    if (sent.current?.content !== content) sent.current = { content, requestId: crypto.randomUUID() };
    try {
      const result = await call('issue.requestChanges', { issueId: issue.id, sourceRunId: source.id, feedback: draft.feedback, notes, ...authorization }, { workspaceId, requestId: sent.current.requestId });
      if (result.status === 'blocked') {
        if (CONFIRMABLE.has(result.reason)) setConfirmation(result.reason);
        else setError(locale.t(`run.outcome.reason.${result.reason}`));
        return CONFIRMABLE.has(result.reason) ? 'confirm' : 'failed';
      }
      granted.current = {};
      clearDraft(key);
      setDialog(null);
      onRequested(result);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['issue', workspaceId, issue.id] }),
        queryClient.invalidateQueries({ queryKey: ['issues', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ['activity', workspaceId, issue.id] }),
      ]);
      return 'sent';
    } catch (cause) {
      setError(locale.errorMessage(cause));
      return 'failed';
    } finally { setBusy(null); }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(locale.t('review.copied', { label }));
    } catch { setCopied(value); }
  }

  const noteCount = draft.notes.length;
  return (
    <section className="multica-detail-section multica-review" aria-label={locale.t('review.title')}>
      <h2>{locale.t('review.title')}</h2>
      {source ? <>
        <p className="multica-review-meta">{agentName}{source.completedAt ? ` · ${locale.formatDate(source.completedAt)}` : ''}</p>
        {output && <p className="multica-review-output">{output.length > EXCERPT_LENGTH ? `${output.slice(0, EXCERPT_LENGTH)}…` : output}</p>}
        <p className="multica-review-changes">{!worktree ? locale.t('changes.unavailable.in_place') : changes.data ? changesSummary(locale, changes.data) : changes.isError ? locale.errorMessage(changes.error) : locale.t('changes.loading')}</p>
      </> : <p className="multica-review-meta">{locale.t(runs.isPending ? 'run.log.loading' : 'review.noDelivery')}</p>}
      {error && dialog !== 'request' && <Notice tone="error">{error}</Notice>}
      <div className="multica-review-actions">
        <Button variant="primary" busy={busy === 'approve'} disabled={busy !== null} onClick={() => void approve()}>{locale.t('review.approve')}</Button>
        {source && <Button disabled={busy !== null} onClick={() => { setError(''); setDialog('request'); }}>{noteCount ? locale.t('review.requestWithNotes', { count: noteCount }) : locale.t('review.request')}</Button>}
        {worktree && <Button onClick={() => setDialog('changes')}>{locale.t('review.viewChanges')}</Button>}
        {source?.branch && <Button variant="quiet" onClick={() => void copy(source.branch!, locale.t('review.branch'))}>{locale.t('review.copyBranch')}</Button>}
        {path && <Button variant="quiet" onClick={() => void copy(path, locale.t('review.directory'))}>{locale.t('review.copyDirectory')}</Button>}
      </div>
      {copied && <p className="multica-review-meta" role="status">{copied}</p>}
      {dialog === 'changes' && source && <Modal title={locale.t('changes.title')} description={issue.identifier} size="full" onClose={() => setDialog(null)} closeLabel={locale.t('common.closeDialog')}
        footer={<><Button onClick={() => setDialog(null)}>{locale.t('common.close')}</Button><Button variant="primary" onClick={() => { setError(''); setDialog('request'); }}>{noteCount ? locale.t('review.requestWithNotes', { count: noteCount }) : locale.t('review.request')}</Button></>}>
        <RunChanges call={call} workspaceId={workspaceId} runId={source.id} annotate />
      </Modal>}
      {dialog === 'request' && source && <Modal title={locale.t('review.request')} description={issue.identifier} size="wide" busy={busy === 'request'} onClose={() => setDialog(null)} closeLabel={locale.t('common.closeDialog')}
        footer={<><Button disabled={busy === 'request'} onClick={() => setDialog(null)}>{locale.t('common.cancel')}</Button><Button variant="primary" busy={busy === 'request'} disabled={!canSubmit} onClick={() => { granted.current = {}; void submit(); }}>{locale.t('review.submit')}</Button></>}>
        <div className="multica-review-form">
          <TextAreaField label={locale.t('review.feedback')} rows={5} maxLength={16000} value={draft.feedback} onChange={(event) => setFeedback(key, event.target.value)} />
          {noteCount > 0 && <ul className="multica-review-notes" aria-label={locale.t('review.notes')}>
            {draft.notes.map((note) => <li key={note.id}>
              <code>{note.path}:{note.line}</code><span>{note.body}</span>
              <Button size="sm" variant="quiet" onClick={() => removeNote(key, note.id)}>{locale.t('common.remove')}</Button>
            </li>)}
          </ul>}
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </Modal>}
      {confirmation && <ConfirmDialog title={locale.t('run.outcome.confirmPermissionTitle')} tone="primary" onClose={() => setConfirmation(null)} confirmLabel={locale.t('run.outcome.confirmExecute')}
        onConfirm={async () => {
          granted.current = { ...granted.current, ...(confirmation === 'in_place_confirmation_required' ? { inPlaceAuthorized: true } : { authorized: true }) };
          // A Run can need both confirmations: keep the dialog open for the second one.
          return await submit(granted.current) !== 'confirm';
        }}>
        <p>{locale.t('run.outcome.confirmPermissionBody')}</p>
      </ConfirmDialog>}
    </section>
  );
}
