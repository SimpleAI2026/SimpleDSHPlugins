import { useEffect, useMemo, useRef, useState } from 'react';
import { novelSessionMessage } from './novel-session-message.ts';

const STAGES = ['brief', 'context_pack', 'draft', 'checks', 'review', 'commit', 'projection'] as const;

const STAGE_LABEL_KEYS: Record<string, string> = {
  brief: 'novelStageBrief',
  context_pack: 'novelStageContext',
  draft: 'novelStageDraft',
  checks: 'novelStageChecks',
  review: 'novelStageReview',
  commit: 'novelStageCommit',
  projection: 'novelStageProjection',
};

const STAGE_STATUS_KEYS: Record<string, string> = {
  pending: 'novelPhasePending',
  running: 'novelPhaseRunning',
  succeeded: 'novelPhaseSucceeded',
  failed: 'novelPhaseFailed',
  skipped: 'novelPhaseSkipped',
  waiting: 'novelPhaseWaiting',
};

const RUN_STATUS_KEYS: Record<string, string> = {
  queued: 'novelRunQueued',
  running: 'novelRunRunning',
  awaiting_commit: 'novelRunAwaiting',
  succeeded: 'novelRunSucceeded',
  failed: 'novelRunFailed',
  cancelled: 'novelRunCancelled',
  projection_pending: 'novelRunProjectionPending',
};

const SEVERITY_KEYS: Record<string, string> = {
  blocker: 'novelSeverityBlocker', major: 'novelSeverityMajor', minor: 'novelSeverityMinor',
};

const CATEGORY_KEYS: Record<string, string> = {
  setting: 'novelCategorySetting', timeline: 'novelCategoryTimeline', continuity: 'novelCategoryContinuity',
  character: 'novelCategoryCharacter', logic: 'novelCategoryLogic', foreshadow: 'novelCategoryForeshadow', style: 'novelCategoryStyle',
};

const ACTION_LABEL_KEYS: Record<string, string> = {
  write_next: 'novelActionWriteNext',
  rewrite_chapter: 'novelActionRewrite',
  review_chapter: 'novelActionReview',
};

function parseJson(text: string): any {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function highlightDraft(text: string, findings: any[]): any[] {
  if (!text) return [];
  const ranges: Array<{ start: number; end: number }> = [];
  for (const finding of findings) {
    if (!finding?.verified || finding?.source_mismatch) continue;
    const quote = String(finding?.evidence?.quote || '').replace(/\r\n?/g, '\n').trim();
    if (!quote) continue;
    const start = text.indexOf(quote);
    if (start < 0) continue;
    ranges.push({ start, end: start + quote.length });
  }
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  const nodes: any[] = [];
  let cursor = 0;
  let key = 0;
  for (const range of merged) {
    if (range.start > cursor) nodes.push(text.slice(cursor, range.start));
    nodes.push(<mark key={`hl-${key++}`}>{text.slice(range.start, range.end)}</mark>);
    cursor = range.end;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

export interface NovelRunPanelProps {
  t: (key: string) => string;
  novelId: string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  run: any;
  runs: any[];
  onSelectRun: (runId: string) => void;
  onResume: () => void;
  onCancel: () => void;
  onRebuild: () => void;
  /** The run action whose request is still in flight. */
  pending?: '' | 'resume' | 'cancel' | 'rebuild';
  sessionLabel: (sessionId: string) => string;
  onOpenConversation: (sessionId: string) => void;
  onOpenArtifact: (runId: string, name: string) => void;
  onRefresh: () => Promise<void> | void;
  say: (message: string) => void;
  /** Template works start from quick generation, which needs no writing request. */
  quickStart?: boolean;
}

export function NovelRunPanel({
  t,
  novelId,
  call,
  run,
  runs,
  onSelectRun,
  onResume,
  onCancel,
  onRebuild,
  pending = '',
  sessionLabel,
  onOpenConversation,
  onOpenArtifact,
  onRefresh,
  say,
  quickStart = false,
}: NovelRunPanelProps) {
  const [review, setReview] = useState<any>(null);
  const [checks, setChecks] = useState<any>(null);
  const [checksRevision, setChecksRevision] = useState<any>(null);
  const [revisionNotes, setRevisionNotes] = useState<any>(null);
  const [draftText, setDraftText] = useState('');
  const [loadError, setLoadError] = useState('');
  const [acceptedArtifact, setAcceptedArtifact] = useState<'draft.md' | 'revision.md'>('draft.md');
  const [discardedRevision, setDiscardedRevision] = useState(false);
  const [waivers, setWaivers] = useState<Record<string, { enabled: boolean; reason: string; note: string }>>({});
  const [submitting, setSubmitting] = useState(false);
  const [commitError, setCommitError] = useState('');
  // Which manuscript the author's choices belong to; a refresh of the same one keeps them.
  const judged = useRef<{ runId: string; manuscript: string }>({ runId: '', manuscript: '' });

  const runId = run?.runId || '';
  const runStatus = run?.status || '';

  useEffect(() => {
    if (!run || run.status !== 'awaiting_commit') {
      setReview(null);
      setChecks(null);
      setChecksRevision(null);
      setRevisionNotes(null);
      setDraftText('');
      setLoadError('');
      setCommitError('');
      judged.current = { runId: '', manuscript: '' };
      return undefined;
    }
    let cancelled = false;
    const controller = new AbortController();
    const base = `.novel/runs/${run.runId}`;
    const readOptional = async (name: string): Promise<string> => {
      try {
        const res = await call('novel_file_read', { novelId, path: `${base}/${name}` }, controller.signal);
        return typeof res?.content === 'string' ? res.content : '';
      } catch (error: any) {
        if (error?.name === 'AbortError' || controller.signal.aborted) throw error;
        return '';
      }
    };
    setLoadError('');
    (async () => {
      try {
        const [verifiedText, checksText, checksRevisionText, notesText, draft, revision] = await Promise.all([
          readOptional('review-verified.json'),
          readOptional('checks.json'),
          readOptional('checks-revision.json'),
          readOptional('revision-notes.json'),
          readOptional('draft.md'),
          readOptional('revision.md'),
        ]);
        if (cancelled) return;
        // A failed re-read of the run already on screen must not discard what the author typed.
        if (!verifiedText && judged.current.runId === run.runId) {
          setLoadError(t('novelReviewUnavailable'));
          return;
        }
        if (!verifiedText) setLoadError(t('novelReviewUnavailable'));
        setReview(parseJson(verifiedText));
        setChecks(parseJson(checksText));
        setChecksRevision(parseJson(checksRevisionText));
        setRevisionNotes(parseJson(notesText));
        setDraftText(draft);
        const manuscript = JSON.stringify([verifiedText, draft, revision]);
        if (judged.current.runId === run.runId && judged.current.manuscript === manuscript) return;
        judged.current = { runId: verifiedText ? run.runId : '', manuscript };
        setAcceptedArtifact(run.acceptedArtifact === 'revision.md' && revision.trim() ? 'revision.md' : 'draft.md');
        setDiscardedRevision(false);
        setWaivers({});
        setCommitError('');
      } catch (error: any) {
        if (cancelled || error?.name === 'AbortError') return;
        setLoadError(error?.message || t('novelReviewUnavailable'));
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [novelId, call, runId, runStatus, run?.acceptedArtifact, t, run]);

  const findings: any[] = Array.isArray(review?.findings) ? review.findings : [];
  const hasRevision = Array.isArray(run?.artifacts) && run.artifacts.includes('revision.md');
  const notesMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const note of Array.isArray(revisionNotes?.notes) ? revisionNotes.notes : []) map.set(note.findingId, note);
    return map;
  }, [revisionNotes]);
  const activeChecks = acceptedArtifact === 'revision.md' ? checksRevision : checks;
  const checkErrors: any[] = Array.isArray(activeChecks?.errors) ? activeChecks.errors : [];
  const checkWarnings: any[] = Array.isArray(activeChecks?.warnings) ? activeChecks.warnings : [];

  const effectiveBlockers = findings.filter((finding) => {
    if (finding.severity !== 'blocker' || finding.source_mismatch || !finding.verified) return false;
    if (acceptedArtifact === 'revision.md' && notesMap.get(finding.id)?.disposition === 'applied') return false;
    const waiver = waivers[finding.id];
    if (waiver?.enabled && waiver.reason.trim()) return false;
    return true;
  });
  const canCommit = !submitting && effectiveBlockers.length === 0 && checkErrors.length === 0 && Boolean(review && checks);
  const commitBlockReason = effectiveBlockers.length > 0
    ? t('novelCommitBlockedBlockers')
    : checkErrors.length > 0
      ? t('novelCommitBlockedChecks')
      : !review || !checks
        ? t('novelReviewUnavailable')
        : '';

  const setWaiver = (findingId: string, patch: Partial<{ enabled: boolean; reason: string; note: string }>) => {
    setWaivers((previous) => {
      const current = previous[findingId] || { enabled: false, reason: '', note: '' };
      return { ...previous, [findingId]: { ...current, ...patch } };
    });
  };

  const submitCommit = async () => {
    if (!canCommit) return;
    setSubmitting(true);
    setCommitError('');
    const payloadWaivers = findings
      .filter((finding) => waivers[finding.id]?.enabled && waivers[finding.id]?.reason.trim())
      .map((finding) => ({
        findingId: finding.id,
        reason: waivers[finding.id]!.reason.trim(),
        ...(waivers[finding.id]!.note.trim() ? { note: waivers[finding.id]!.note.trim() } : {}),
      }));
    try {
      await call('novel_commit', {
        novelId,
        runId: run.runId,
        expectedStateRevision: run.stateRevisionAtStart,
        acceptedArtifact,
        waivers: payloadWaivers,
      });
      say(t('novelCommitSuccess'));
      await onRefresh();
    } catch (error: any) {
      setCommitError(error?.message || t('novelCommitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const currentStage = stageOf(run);
  const waiting = run?.status === 'running' && (run?.stages?.[currentStage]?.status === 'running');
  const history = (Array.isArray(runs) ? runs : []).filter((item: any) => item?.runId && item.runId !== run?.runId).slice(0, 6);

  return (
    <section className="mc-gallery mc-novel-run-panel" aria-label={t('novelPipelineTitle')}>
      {run ? (
        <div className={`mc-novel-run-card status-${run.status}`} data-run-id={run.runId} data-run-status={run.status} data-current-stage={run.currentStage}>
          <div className="mc-gallery-head">
            <h2>
              {t('novelPipelineHeading')
                .replace('{chapter}', String(run.chapter))
                .replace('{action}', t(ACTION_LABEL_KEYS[run.action] || 'novelActionWriteNext'))}
            </h2>
            <span className={`mc-status-badge ${run.status}`} data-run-status-badge>{t(RUN_STATUS_KEYS[run.status] || run.status)}</span>
            <span className="mc-spacer" />
            {run.status === 'queued' || run.status === 'running' ? (
              <button type="button" className="mc-btn" disabled={Boolean(pending)} aria-busy={pending === 'cancel'} onClick={onCancel}>{t(pending === 'cancel' ? 'novelCancelling' : 'novelCancelRun')}</button>
            ) : null}
            {run.status === 'failed' || run.status === 'cancelled' || ((run.status === 'queued' || run.status === 'running') && run.active === false) ? (
              <button type="button" className="mc-btn primary" disabled={Boolean(pending)} aria-busy={pending === 'resume'} onClick={onResume}>{t(pending === 'resume' ? 'novelResuming' : 'novelRetryFromFailed')}</button>
            ) : null}
            {run.status === 'projection_pending' ? (
              <button type="button" className="mc-btn primary" disabled={Boolean(pending)} aria-busy={pending === 'rebuild'} onClick={onRebuild}>{t(pending === 'rebuild' ? 'novelRebuilding' : 'novelRebuildProjection')}</button>
            ) : null}
          </div>

          <div className="mc-novel-stages" role="list" aria-label={t('novelStagesLabel')}>
            {STAGES.map((stage, index) => {
              const record = run.stages?.[stage] || { status: 'pending' };
              return (
                <div
                  key={stage}
                  role="listitem"
                  className={`mc-novel-stage ${record.status}`}
                  data-stage={stage}
                  data-stage-status={record.status}
                >
                  <span className="mc-novel-stage-index">{index + 1}</span>
                  <span className="mc-novel-stage-label">{t(STAGE_LABEL_KEYS[stage] || stage)}</span>
                  <span className={`mc-novel-stage-state ${record.status}`}>{t(STAGE_STATUS_KEYS[record.status] || record.status)}</span>
                  {record.summary ? <span className="mc-novel-stage-summary">{record.summary}</span> : null}
                </div>
              );
            })}
          </div>

          {run.error?.message ? (
            <div className="mc-notice error mc-row" role="alert">
              <span>{novelSessionMessage(t, run.error)}</span>
              {run.sessionId && !waiting && (Boolean(run.quickRequest) || String(run.error.code || '').startsWith('novel_session_')
                || run.error.code === 'novel_outline_session_busy') ? (
                <button type="button" className="mc-btn compact" onClick={() => onOpenConversation(run.sessionId)}>
                  {t('novelViewConversation')}
                </button>
              ) : null}
            </div>
          ) : null}

          {Array.isArray(run.artifacts) && run.artifacts.length > 0 ? (
            <div className="mc-novel-artifacts">
              <span className="mc-section-label">{t('novelArtifactsLabel')}</span>
              {run.artifacts.map((name: string) => (
                <button
                  key={name}
                  type="button"
                  className="mc-idea"
                  title={`.novel/runs/${run.runId}/${name}`}
                  onClick={() => onOpenArtifact(run.runId, name)}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}

          {waiting ? (
            <div className="mc-novel-waiting" role="status">
              <span className="mc-spinner" aria-hidden="true" />
              <span>
                {t('novelWaitingAi').replace('{stage}', t(STAGE_LABEL_KEYS[currentStage] || 'novelStageDraft'))}
                {run.sessionId ? ` · ${sessionLabel(run.sessionId)}` : ''}
              </span>
              {run.sessionId ? (
                <button type="button" className="mc-btn compact" onClick={() => onOpenConversation(run.sessionId)}>
                  {t('novelViewConversation')}
                </button>
              ) : null}
            </div>
          ) : null}

          {run.status === 'awaiting_commit' ? (
            <div className="mc-novel-review" data-novel-review>
              <div className="mc-gallery-head">
                <h3>{t('novelReviewTitle')}</h3>
                <span className="mc-meta">
                  {t('novelReviewSummary')
                    .replace('{n}', String(findings.length))
                    .replace('{errors}', String(checkErrors.length))
                    .replace('{warnings}', String(checkWarnings.length))}
                </span>
              </div>
              {loadError ? <div className="mc-notice error">{loadError}</div> : null}

              {activeChecks ? (
                <div className="mc-novel-checks" data-check-summary>
                  <strong>{t('novelChecksTitle')}</strong>
                  <span className="mc-meta">
                    {t('novelChecksCount').replace('{errors}', String(checkErrors.length)).replace('{warnings}', String(checkWarnings.length))}
                  </span>
                  {checkErrors.length > 0 ? (
                    <ul className="mc-novel-check-list">
                      {checkErrors.map((issue: any, index: number) => (
                        <li key={`err-${index}`} className="error" data-check-rule={issue.rule}>
                          <code>{issue.rule}</code> {issue.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {checkWarnings.length > 0 ? (
                    <ul className="mc-novel-check-list">
                      {checkWarnings.map((issue: any, index: number) => (
                        <li key={`warn-${index}`} className="warning" data-check-rule={issue.rule}>
                          <code>{issue.rule}</code> {issue.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              {hasRevision ? (
                <div className="mc-novel-artifact-choice">
                  <span className="mc-section-label">{t('novelAcceptedArtifact')}</span>
                  <button
                    type="button"
                    className={`mc-btn${acceptedArtifact === 'draft.md' ? ' active' : ''}`}
                    aria-pressed={acceptedArtifact === 'draft.md'}
                    onClick={() => setAcceptedArtifact('draft.md')}
                  >
                    {t('novelArtifactDraft')}
                  </button>
                  {!discardedRevision ? (
                    <button
                      type="button"
                      className={`mc-btn${acceptedArtifact === 'revision.md' ? ' active' : ''}`}
                      aria-pressed={acceptedArtifact === 'revision.md'}
                      onClick={() => setAcceptedArtifact('revision.md')}
                    >
                      {t('novelArtifactRevision')}
                    </button>
                  ) : null}
                  {!discardedRevision && acceptedArtifact === 'revision.md' ? (
                    <button
                      type="button"
                      className="mc-btn"
                      onClick={() => {
                        setAcceptedArtifact('draft.md');
                        setDiscardedRevision(true);
                        say(t('novelRevisionDiscarded'));
                      }}
                    >
                      {t('novelDiscardRevision')}
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="mc-novel-findings">
                {findings.length === 0 && review ? (
                  <p className="mc-meta">{t('novelReviewNoFindings')}</p>
                ) : null}
                {findings.map((finding: any) => {
                  const mismatch = Boolean(finding.source_mismatch);
                  const resolved = acceptedArtifact === 'revision.md' && notesMap.get(finding.id)?.disposition === 'applied';
                  const waiver = waivers[finding.id] || { enabled: false, reason: '', note: '' };
                  const showWaiver = finding.severity === 'blocker' || finding.severity === 'major';
                  return (
                    <article
                      key={finding.id}
                      className={`mc-novel-finding ${finding.severity}${mismatch ? ' source-mismatch' : ''}`}
                      data-finding-id={finding.id}
                      data-severity={finding.severity}
                      data-source-mismatch={mismatch ? 'true' : 'false'}
                    >
                      <header>
                        <span className={`mc-finding-severity ${finding.severity}`}>{t(SEVERITY_KEYS[finding.severity] || finding.severity)}</span>
                        <span className="mc-finding-category">{t(CATEGORY_KEYS[finding.category] || finding.category)}</span>
                        <code className="mc-finding-id">{finding.id}</code>
                        {mismatch ? <span className="mc-finding-flag">{t('novelSourceMismatch')}</span> : null}
                        {resolved ? <span className="mc-finding-flag good">{t('novelResolvedByRevision')}</span> : null}
                      </header>
                      <blockquote className="mc-finding-quote">{finding.evidence?.quote}</blockquote>
                      <p className="mc-finding-message">{finding.message}</p>
                      {finding.suggestion ? <p className="mc-finding-suggestion">{finding.suggestion}</p> : null}
                      {showWaiver ? (
                        <div className="mc-finding-waiver">
                          <label className="mc-check-line">
                            <input
                              type="checkbox"
                              checked={waiver.enabled}
                              aria-label={`${t('novelWaiveFinding')} ${finding.id}`}
                              onChange={(event) => setWaiver(finding.id, { enabled: event.target.checked })}
                            />
                            <span>{t('novelWaiveFinding')}</span>
                          </label>
                          <input
                            className="mc-input"
                            aria-label={`${t('novelWaiveReason')} ${finding.id}`}
                            placeholder={t('novelWaiveReasonPlaceholder')}
                            value={waiver.reason}
                            onChange={(event) => setWaiver(finding.id, { reason: event.target.value })}
                          />
                          {waiver.enabled ? (
                            <input
                              className="mc-input"
                              aria-label={`${t('novelWaiveNote')} ${finding.id}`}
                              placeholder={t('novelWaiveNotePlaceholder')}
                              value={waiver.note}
                              onChange={(event) => setWaiver(finding.id, { note: event.target.value })}
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {draftText ? (
                <div className="mc-novel-draft-preview-wrap">
                  <div className="mc-section-label">{t('novelDraftPreview')}</div>
                  <div className="mc-novel-draft-preview">{highlightDraft(draftText, findings)}</div>
                </div>
              ) : null}

              {commitError ? <div className="mc-notice error" role="alert">{commitError}</div> : null}
              <div className="mc-novel-commit-bar">
                <span className="mc-meta">
                  {canCommit ? t('novelCommitReady') : commitBlockReason}
                </span>
                <span className="mc-spacer" />
                <button
                  type="button"
                  className="mc-btn primary mc-novel-commit"
                  disabled={!canCommit}
                  aria-disabled={!canCommit}
                  onClick={() => void submitCommit()}
                >
                  {submitting ? t('novelCommitting') : t('novelCommit')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mc-empty">
          <span>{t(quickStart ? 'novelNoRunsTemplate' : 'novelNoRuns')}</span>
        </div>
      )}

      {history.length > 0 ? (
        <div className="mc-novel-run-history">
          <span className="mc-section-label">{t('novelRunHistory')}</span>
          {history.map((item: any) => (
            <button
              key={item.runId}
              type="button"
              className="mc-idea"
              onClick={() => onSelectRun(item.runId)}
              title={item.runId}
            >
              {t('novelRunHistoryItem')
                .replace('{id}', item.runId.slice(-8))
                .replace('{chapter}', String(item.chapter))
                .replace('{status}', t(RUN_STATUS_KEYS[item.status] || item.status))}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function stageOf(run: any): string {
  if (!run) return 'brief';
  if (run.currentStage) return run.currentStage;
  for (const stage of STAGES) {
    const status = run.stages?.[stage]?.status;
    if (status === 'running' || status === 'failed' || status === 'waiting') return stage;
  }
  return 'brief';
}
