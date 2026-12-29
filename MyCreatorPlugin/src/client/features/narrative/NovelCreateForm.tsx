import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { NovelTemplateOption } from '../../../shared/novel-template.ts';
import { DirectoryPickerDialog, InlineDirectoryPicker } from '../media/DirectoryPickerDialog.tsx';
import { NovelLibraryDialog } from './NovelLibraryDialog.tsx';
import { PendingCreationsList } from './NovelPendingList.tsx';
import {
  errorMessage, isNovelPendingItem, newNovelId, type NovelLibraryBridge, type NovelPendingItem, type NovelWorkCard,
} from './novel-library-model.ts';
import { finishNovelCreateReceipt, getNovelCreateReceipt } from './novel-create-receipt.ts';
import { isTemplateWork } from './novel-template-launch-model.ts';

type Props = NovelLibraryBridge & { attempts: Map<string, string>; pendingItems?: NovelPendingItem[] } & (
  | { mode: 'blank'; onClose: () => void; onCreated: () => void }
  | { mode: 'template'; template: NovelTemplateOption; pending: boolean; onRecheck: () => void; onCreated: (work: NovelWorkCard) => void }
);

type PathCheck = { status: 'idle' | 'checking' | 'valid' | 'invalid'; code?: string; conflictKind?: string; message?: string };

export function NovelCreateForm(props: Props) {
  const { t, call, attempts } = props;
  const inline = props.mode === 'template';
  const template = inline ? props.template : undefined;
  const pending = inline && props.pending;
  const targetPending = pending ? props.pendingItems?.[0] : undefined;
  const [title, setTitle] = useState(() => targetPending?.title ?? '');
  const [path, setPath] = useState(() => targetPending?.path ?? '');
  const [pathCheck, setPathCheck] = useState<PathCheck>({ status: 'idle' });
  const [blankPending, setBlankPending] = useState<NovelPendingItem[]>([]);
  const [browse, setBrowse] = useState(false);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [canRecheck, setCanRecheck] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const pickingRequest = useRef<AbortController | null>(null);
  const browseRequest = useRef<AbortController | null>(null);
  const browseOpen = useRef(false);
  const restorePicker = useRef<'browse' | 'native' | null>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const discardWriting = useRef(false);
  const validateSeq = useRef(0);
  const validateAbort = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const setupHeading = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      browseOpen.current = false;
      pickingRequest.current?.abort();
      browseRequest.current?.abort();
      validateSeq.current++;
      validateAbort.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (props.mode !== 'blank') return undefined;
    const controller = new AbortController();
    void call('novel_library_pending', undefined, controller.signal).then((response) => {
      if (controller.signal.aborted || !mounted.current || !Array.isArray(response?.pending)) return;
      setBlankPending((response.pending as unknown[]).filter(isNovelPendingItem));
    }).catch(() => { /* Optional cleanup list must never block creating a novel. */ });
    return () => controller.abort();
  }, [call, props.mode]);

  useEffect(() => {
    if (browse || picking || !restorePicker.current) return;
    const from = restorePicker.current;
    restorePicker.current = null;
    const active = document.activeElement;
    // Native picker round-trips can remove focus from the temporarily disabled trigger.
    if (from === 'browse' || !active || active === document.body || active === pickerButton.current) pickerButton.current?.focus();
  }, [browse, picking]);

  const runPreflight = async (targetPath: string, extraNovelId?: string): Promise<{ valid: boolean; canonicalPath?: string; message?: string; aborted?: boolean }> => {
    const id = ++validateSeq.current;
    validateAbort.current?.abort();
    const controller = new AbortController();
    validateAbort.current = controller;
    if (mounted.current) setPathCheck({ status: 'checking' });
    try {
      const result = await call('novel_library_validate_directory', {
        path: targetPath,
        ...(extraNovelId ? { novelId: extraNovelId } : {}),
      }, controller.signal);
      if (id !== validateSeq.current || controller.signal.aborted || !mounted.current) return { valid: false, aborted: true };
      if (result?.valid === true) {
        const canonicalPath = typeof result.canonicalPath === 'string' && result.canonicalPath ? result.canonicalPath : targetPath;
        setPathCheck({ status: 'valid' });
        return { valid: true, canonicalPath };
      }
      const message = typeof result?.message === 'string' && result.message ? result.message : t('novelLibraryCreateFailed');
      const code = typeof result?.code === 'string' ? result.code : undefined;
      const conflictKind = typeof result?.conflictKind === 'string' ? result.conflictKind : undefined;
      setPathCheck({ status: 'invalid', code, conflictKind, message });
      return { valid: false, message };
    } catch (cause) {
      if (id !== validateSeq.current || controller.signal.aborted || !mounted.current
          || (cause as { name?: string } | null)?.name === 'AbortError') return { valid: false, aborted: true };
      const message = errorMessage(cause, t('novelLibraryCreateFailed'));
      setPathCheck({ status: 'invalid', message });
      return { valid: false, message };
    }
  };

  const resumeKey = targetPending ? `${targetPending.novelId}:${targetPending.path}:${targetPending.title}` : '';
  useEffect(() => {
    if (targetPending) void runPreflight(targetPending.path, targetPending.novelId);
  }, [resumeKey]);

  const pick = async () => {
    if (pickingRequest.current || submittingRef.current || discarding) return;
    const controller = new AbortController();
    pickingRequest.current = controller;
    let restoreNative = document.activeElement === pickerButton.current || document.activeElement === document.body;
    setPicking(true);
    setError('');
    try {
      const result = await call('pick_output_directory', undefined, controller.signal);
      if (controller.signal.aborted || result?.cancelled) return;
      if (result?.kind === 'browse') {
        restoreNative = false;
        browseOpen.current = true;
        setBrowse(true);
      } else if (result?.kind === 'native' && typeof result.path === 'string' && result.path) {
        setPath(result.path);
        await runPreflight(result.path);
      } else throw new Error(t('directoryPickerUnavailable'));
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause, t('directoryPickerUnavailable')));
    } finally {
      if (pickingRequest.current === controller) pickingRequest.current = null;
      if (!controller.signal.aborted) {
        if (restoreNative) restorePicker.current = 'native';
        setPicking(false);
      }
    }
  };

  const closeBrowse = () => {
    browseOpen.current = false;
    restorePicker.current = 'browse';
    browseRequest.current?.abort();
    browseRequest.current = null;
    setBrowse(false);
  };

  const callBrowse = useCallback<NovelLibraryBridge['call']>((action, payload, externalSignal) => {
    if (!browseOpen.current) return Promise.reject(new DOMException('Directory picker closed', 'AbortError'));
    const forwardTo = (controller: AbortController) => {
      const forward = () => controller.abort();
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener('abort', forward, { once: true });
      }
      return () => externalSignal?.removeEventListener('abort', forward);
    };
    if (action === 'list_output_directory') {
      browseRequest.current?.abort();
      const controller = new AbortController();
      browseRequest.current = controller;
      const disposeForward = forwardTo(controller);
      return call(action, payload, controller.signal).finally(() => {
        disposeForward();
        if (browseRequest.current === controller) browseRequest.current = null;
      });
    }
    const local = new AbortController();
    const disposeForward = forwardTo(local);
    return call(action, payload, local.signal).finally(disposeForward);
  }, [call]);
  const browseT = useCallback((key: string) => t(
    key === 'chooseSaveDirectory' ? 'novelLibraryChooseFolder'
      : key === 'chooseSaveDirectoryHint' ? (pending ? 'novelTemplateRetryOriginal' : 'novelLibraryEmptyFolder')
      : key === 'selectThisDirectory' ? 'novelLibraryUseFolder'
      : key,
  ), [t, pending]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !path || browseOpen.current || pickingRequest.current || submittingRef.current || discarding || pathCheck.status !== 'valid') return;
    submittingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const receipt = await getNovelCreateReceipt(attempts, path, trimmedTitle, newNovelId, template?.id);
      if (!mounted.current) return;
      // Once confirmed this is durable at the Host; disconnect is not evidence of rollback.
      const result = await call('novel_library_create', {
        novelId: receipt.novelId, title: trimmedTitle, path, confirm: true,
        ...(template ? { templateId: template.id, templateLaunch: true } : {}),
        ...(pending ? { resumePending: true } : {}),
      });
      if (inline) {
        const work: unknown = result?.work;
        // Only the Host's recovery mode may return an original ID different from this tab's receipt.
        if (!isTemplateWork(work, props.template.id) || (!pending && work.novelId !== receipt.novelId)) throw new Error(t('novelLibraryCreateFailed'));
        finishNovelCreateReceipt(attempts, receipt);
        if (mounted.current) props.onCreated(work);
      } else {
        finishNovelCreateReceipt(attempts, receipt);
        if (mounted.current) props.onCreated();
      }
    } catch (cause) {
      if (mounted.current) {
        setError(errorMessage(cause, t('novelLibraryCreateFailed')));
        const code = (cause as { code?: string } | null)?.code;
        if (inline && (code === 'novel_template_work_exists' || code === 'novel_template_initialization_pending'
          || code === 'novel_template_target_conflict' || code === 'novel_template_target_stale')) setCanRecheck(true);
      }
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const useOriginal = () => {
    if (!targetPending || submitting || discarding) return;
    setTitle(targetPending.title);
    setPath(targetPending.path);
    setError('');
    void runPreflight(targetPending.path, targetPending.novelId);
  };

  const discardAndRestart = async () => {
    if (!targetPending || discarding || discardWriting.current || props.mode !== 'template') return;
    discardWriting.current = true;
    setDiscarding(true);
    setError('');
    try {
      const result = await call('novel_library_discard_pending', { novelId: targetPending.novelId, confirm: true });
      if (result?.novelId !== targetPending.novelId) throw new Error(t('novelPendingDiscardFailed'));
      if (mounted.current) {
        setConfirmRestart(false);
        props.onRecheck();
      }
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause, t('novelPendingDiscardFailed')));
    } finally {
      discardWriting.current = false;
      if (mounted.current) setDiscarding(false);
    }
  };

  if (pending && props.mode === 'template' && props.pendingItems !== undefined && !targetPending) {
    return (
      <div className="mc-novel-create-inline">
        <p className="mc-meta">{t('novelTemplateRetryOriginal')}</p>
        <div className="mc-row">
          <button type="button" className="mc-btn" onClick={props.onRecheck}>{t('retry')}</button>
        </div>
      </div>
    );
  }

  const form = (
    <form aria-labelledby={inline ? setupHeading : undefined} inert={(inline && browse) || undefined} onSubmit={(event) => void submit(event)}>
      <div className={inline ? 'mc-novel-create-fields' : 'mc-modal-body'}>
        {inline ? <h2 id={setupHeading}>{t('novelTemplateSetupTitle')}</h2> : null}
        {pending ? <p className="mc-notice info">{t('novelTemplateRetryOriginal')}</p> : null}
        <label className="mc-novel-library-field">
          <span>{t('novelLibraryBookTitle')}</span>
          <input className="mc-input wide" value={title} onChange={(event) => setTitle(event.currentTarget.value)}
            placeholder={t('novelLibraryTitlePlaceholder')} required readOnly={Boolean(pending)} disabled={submitting || discarding} />
        </label>
        <div className="mc-novel-library-field">
          <span>{t('novelLibraryFolder')}</span>
          {path ? <output className="mc-novel-library-path">{path}</output> : !pending ? <span className="mc-meta">{t('novelLibraryEmptyFolder')}</span> : null}
          {pending ? null : (
            <button type="button" className="mc-btn" ref={pickerButton} onClick={() => void pick()} disabled={picking || browse || submitting || discarding} aria-busy={picking}>
              {picking ? t('novelLibraryPicking') : t('novelLibraryChooseFolder')}
            </button>
          )}
          {pathCheck.status === 'checking' ? <span className="mc-meta" role="status">{t('novelLibraryFolderChecking')}</span> : null}
        </div>
        {pathCheck.status === 'invalid' && pathCheck.message && pathCheck.message !== error ? (
          <div role="alert" className="mc-notice error">
            <span>{pathCheck.message}</span>
            {pathCheck.conflictKind === 'pending' ? <span>{` ${t('novelDirectoryPendingHint')}`}</span> : null}
          </div>
        ) : null}
        {!pending && (inline || path) ? <p className="mc-notice">{t('novelLibraryFolderUse')}</p> : null}
        {error ? <div role="alert" className="mc-notice error">{error}</div> : null}
        {inline && pending && targetPending ? (
          confirmRestart ? (
            <div className="mc-novel-restart-confirm">
              <span className="mc-meta">{t('novelPendingHint')}</span>
              <button type="button" className="mc-btn danger" disabled={discarding || submitting} aria-busy={discarding} onClick={() => void discardAndRestart()}>
                {discarding ? t('novelLibraryDeleting') : t('novelPendingConfirmDiscard')}
              </button>
              <button type="button" className="mc-btn" disabled={discarding} onClick={() => setConfirmRestart(false)}>{t('cancel')}</button>
            </div>
          ) : (
            <div className="mc-row">
              <button type="button" className="mc-btn" onClick={useOriginal} disabled={submitting || discarding}>{t('novelTemplateUseOriginal')}</button>
              <button type="button" className="mc-btn" onClick={() => { setConfirmRestart(true); setError(''); }} disabled={submitting || discarding}>
                {t('novelTemplateDiscardAndRestart')}
              </button>
            </div>
          )
        ) : null}
        {!inline && blankPending.length > 0 ? (
          <PendingCreationsList t={t} call={call} items={blankPending} onDiscarded={(novelId) => {
            setBlankPending((current) => current.filter((item) => item.novelId !== novelId));
            setError('');
            if (path) void runPreflight(path);
          }} />
        ) : null}
      </div>
      <div className={inline ? 'mc-row' : 'mc-modal-foot mc-novel-library-dialog-actions'}>
        {!inline ? <button type="button" className="mc-btn" onClick={props.onClose} disabled={submitting || discarding}>{t('cancel')}</button> : null}
        {inline && (canRecheck || (pending && !targetPending)) ? <button type="button" className="mc-btn" onClick={props.onRecheck} disabled={browse || submitting || picking || discarding}>{t('retry')}</button> : null}
        <button type="submit" className="mc-btn primary" disabled={!title.trim() || !path || browse || submitting || picking || discarding || pathCheck.status !== 'valid'} aria-busy={submitting}>
          {submitting ? t('novelLibraryCreating') : t('novelLibraryConfirmCreate')}
        </button>
      </div>
    </form>
  );
  const Picker = inline ? InlineDirectoryPicker : DirectoryPickerDialog;
  return (
    <>
      {inline ? <div className="mc-novel-create-inline">{form}</div>
        : <NovelLibraryDialog dismissOnBackdrop={false} title={t('novelLibraryCreate')} closeLabel={t('close')} onClose={props.onClose} busy={submitting} inert={browse}>{form}</NovelLibraryDialog>}
      {browse ? <Picker t={browseT} call={callBrowse} initialPath={path || undefined} hideHidden onClose={closeBrowse} onSelect={async (selected) => {
        const check = await runPreflight(selected);
        if (!check.valid) {
          if (check.aborted) throw new DOMException('Folder check aborted', 'AbortError');
          throw new Error(check.message || t('novelLibraryCreateFailed'));
        }
        setPath(check.canonicalPath || selected);
        closeBrowse();
      }} /> : null}
    </>
  );
}
