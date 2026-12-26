import { useEffect, useRef, useState } from 'react';
import { NovelPromptField } from './NovelPromptField.tsx';
import { errorMessage, formatNovelText, newNovelId, type NovelLibraryBridge } from './novel-library-model.ts';

interface QuickStatus {
  nextChapter?: number;
  stateRevision?: number;
  pendingProjection?: boolean;
  runs?: Array<{ status?: string }>;
  currentRun?: { status?: string } | null;
  outline?: { ready?: boolean; reason?: string; candidates?: string[] };
}

const SESSION_ERRORS = new Set(['novel_session_mismatch', 'novel_session_required', 'novel_session_unavailable', 'session/not-found']);

function quickKey(novelId: string, kind: 'session' | 'request' | 'draft') {
  return `mycreator.novel.quick.${kind}.v1:${novelId}`;
}

function rememberedSession(novelId: string) {
  try { return window.localStorage.getItem(quickKey(novelId, 'session')) || ''; } catch { return ''; }
}

function rememberSession(novelId: string, id: string) {
  try {
    if (id) window.localStorage.setItem(quickKey(novelId, 'session'), id);
    else window.localStorage.removeItem(quickKey(novelId, 'session'));
  } catch { /* in-memory selection still works */ }
}

function intentKey(value: unknown) {
  const text = JSON.stringify(value);
  let hash = 14695981039346656037n;
  for (const ch of text) hash = BigInt.asUintN(64, (hash ^ BigInt(ch.codePointAt(0)!)) * 1099511628211n);
  return `${text.length}:${hash.toString(16)}`;
}

interface Receipt { key: string; id: string }
function loadReceipt(novelId: string): Receipt | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(quickKey(novelId, 'request')) || 'null');
    return typeof value?.key === 'string' && typeof value.id === 'string' && /^[A-Za-z0-9_-]{8,128}$/u.test(value.id) ? value : null;
  } catch { return null; }
}
function storeReceipt(novelId: string, receipt: Receipt | null) {
  try {
    if (receipt) window.sessionStorage.setItem(quickKey(novelId, 'request'), JSON.stringify(receipt));
    else window.sessionStorage.removeItem(quickKey(novelId, 'request'));
  } catch { /* in-memory deduplication still works */ }
}

export function NovelQuickGenerate({ novelId, templateLabel, t, call, status, editorBusy = false, editorDirty = false, scriptMode = false, onPickSession, onStarted, onRefresh }: NovelLibraryBridge & {
  novelId: string;
  templateLabel: string;
  status: QuickStatus;
  editorBusy?: boolean;
  editorDirty?: boolean;
  scriptMode?: boolean;
  onPickSession?: (purpose?: 'generate' | 'choose') => Promise<string | null>;
  onStarted: (runId: string, run?: unknown) => void | Promise<void>;
  onRefresh: () => void | Promise<void>;
}) {
  const [session, setSession] = useState(() => rememberedSession(novelId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLElement>(null);
  const generateButton = useRef<HTMLButtonElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<'generate' | 'choose' | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const receipt = useRef<Receipt | null>(null);
  const editorGate = useRef('');
  editorGate.current = editorBusy ? 'novelQuickSavingFile' : editorDirty ? 'novelQuickUnsavedFile' : '';
  const [initialInstruction] = useState(() => {
    try { return window.sessionStorage.getItem(quickKey(novelId, 'draft')) || ''; } catch { return ''; }
  });
  useEffect(() => () => { inFlight.current?.abort(); }, [novelId]);
  useEffect(() => {
    if (busy || !restoreFocus.current) return;
    const active = window.document.activeElement;
    const button = restoreFocus.current === 'choose' ? changeButton.current : generateButton.current;
    restoreFocus.current = null;
    if (active && active !== window.document.body && active !== window.document.documentElement) return;
    if (button && !button.disabled) button.focus({ preventScroll: true });
    else box.current?.focus({ preventScroll: true });
  }, [busy]);

  const chapter = status.nextChapter;
  const revision = status.stateRevision;
  const runStates = [...(status.runs || []), status.currentRun].map((row) => row?.status);
  const missing = status.outline?.reason === 'missing' && !status.outline.candidates?.length;
  const chapterLabel = Number.isSafeInteger(chapter) && chapter! > 0 && Number.isSafeInteger(revision) && revision! >= 0;
  const block = status.pendingProjection || runStates.includes('projection_pending') ? 'novelProjectionPending'
    : runStates.includes('awaiting_commit') ? 'novelAwaitingCommit'
      : runStates.some((state) => state === 'running' || state === 'queued') ? 'novelRunInProgress'
        : editorGate.current ? editorGate.current
          : chapterLabel && !status.outline?.ready && !missing ? 'novelQuickOutlineBlocked'
          : !chapterLabel ? 'novelLibraryUnavailable' : '';

  const choose = async (purpose: 'generate' | 'choose') => {
    if (!onPickSession) throw new Error(t('novelQuickSessionRequired'));
    restoreFocus.current = purpose;
    const selected = await onPickSession(purpose);
    return selected || '';
  };

  const submit = async (chooseOnly: boolean) => {
    if (inFlight.current || (!chooseOnly && block)) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    setError('');
    const instruction = input.current?.value.trim() || '';
    try {
      const id = chooseOnly || !session ? await choose(chooseOnly ? 'choose' : 'generate') : session;
      if (!id || controller.signal.aborted) return;
      if (id !== session) {
        setSession(id);
        rememberSession(novelId, id);
      }
      if (chooseOnly) return;
      if (editorGate.current) { setError(t(editorGate.current)); return; }
      const payload = {
        novelId, chapter, expectedStateRevision: revision, runAction: 'write_next',
        quick: true, instruction, sessionId: id,
      };
      const key = intentKey(payload);
      const previous = receipt.current?.key === key ? receipt.current : loadReceipt(novelId);
      const idempotency = previous?.key === key ? previous : { key, id: newNovelId() };
      receipt.current = idempotency;
      storeReceipt(novelId, idempotency);
      const response = await call('novel_run_start', { ...payload, requestId: idempotency.id }, controller.signal);
      if (controller.signal.aborted) return;
      if (typeof response?.runId !== 'string' || !response.runId) throw new Error(t('novelRunStartFailed'));
      receipt.current = null;
      storeReceipt(novelId, null);
      if (input.current) input.current.value = '';
      try { window.sessionStorage.removeItem(quickKey(novelId, 'draft')); } catch { /* optional */ }
      await onStarted(response.runId, response.run);
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = (error as { code?: string } | null)?.code;
      if (code && SESSION_ERRORS.has(code)) {
        rememberSession(novelId, '');
        setSession('');
        setError(t('novelQuickSessionInvalid'));
      } else setError(errorMessage(error, t('novelRunStartFailed')));
      if (code === 'state_revision_conflict' || code === 'novel_run_busy' || code === 'novel_projection_pending') await onRefresh();
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return <section className="mc-workbench-bar mc-novel-quick" ref={box} tabIndex={-1} aria-label={t('novelQuickLabel')} aria-busy={busy}>
    <div className="mc-stack">
      <strong>{templateLabel}</strong>
      <span className="mc-meta">{t(scriptMode ? 'novelQuickHintEpisode' : 'novelQuickHint')}</span>
      {chapterLabel && missing ? <span className="mc-meta">{t('novelQuickWillPrepareOutline')}</span> : null}
      {block ? <span className="mc-meta">{t(block)}</span> : null}
    </div>
    <span className="mc-spacer" />
    <div className="mc-row">
      {session ? <button type="button" ref={changeButton} className="mc-btn" onClick={() => void submit(true)} disabled={busy}>
        {t('novelQuickChangeSession')}
      </button> : null}
      <button type="button" ref={generateButton} className="mc-btn primary" onClick={() => void submit(false)} disabled={Boolean(block) || busy}>
        {busy ? t('novelSubmitting') : chapter === 1 ? t(scriptMode ? 'novelQuickGenerateFirstEpisode' : 'novelQuickGenerateFirst')
          : chapterLabel ? formatNovelText(t(scriptMode ? 'novelQuickGenerateNextEpisode' : 'novelQuickGenerateNext'), { chapter: chapter! }) : t('novelQuickLabel')}
      </button>
    </div>
    <details className="mc-novel-quick-instruction" open={initialInstruction ? true : undefined}>
      <summary>{t('novelQuickInstruction')}</summary>
      <NovelPromptField ref={input} readOnly={busy}
        aria-label={t('novelQuickInstruction')} placeholder={t('novelPromptPlaceholder')} defaultValue={initialInstruction}
        onChange={(event) => {
          try { window.sessionStorage.setItem(quickKey(novelId, 'draft'), event.currentTarget.value); } catch { /* optional */ }
        }} />
    </details>
    {error ? <div role="alert" className="mc-notice error mc-bar">{error}</div> : null}
  </section>;
}
