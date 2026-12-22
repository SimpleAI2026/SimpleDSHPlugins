import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { NovelTemplateOption } from '../../../shared/novel-template.ts';
import { DirectoryPickerDialog, InlineDirectoryPicker } from '../media/DirectoryPickerDialog.tsx';
import { NovelLibraryDialog } from './NovelLibraryDialog.tsx';
import { errorMessage, newNovelId, type NovelLibraryBridge, type NovelWorkCard } from './novel-library-model.ts';
import { finishNovelCreateReceipt, getNovelCreateReceipt } from './novel-create-receipt.ts';
import { isTemplateWork } from './novel-template-launch-model.ts';

type Props = NovelLibraryBridge & { attempts: Map<string, string> } & (
  | { mode: 'blank'; onClose: () => void; onCreated: () => void }
  | { mode: 'template'; template: NovelTemplateOption; pending: boolean; onRecheck: () => void; onCreated: (work: NovelWorkCard) => void }
);

export function NovelCreateForm(props: Props) {
  const { t, call, attempts } = props;
  const inline = props.mode === 'template';
  const template = inline ? props.template : undefined;
  const pending = inline && props.pending;
  const [title, setTitle] = useState('');
  const [path, setPath] = useState('');
  const [browse, setBrowse] = useState(false);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [canRecheck, setCanRecheck] = useState(false);
  const pickingRequest = useRef<AbortController | null>(null);
  const browseRequest = useRef<AbortController | null>(null);
  const browseOpen = useRef(false);
  const restorePicker = useRef<'browse' | 'native' | null>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const mounted = useRef(false);
  const setupHeading = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      browseOpen.current = false;
      pickingRequest.current?.abort();
      browseRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (browse || picking || !restorePicker.current) return;
    const from = restorePicker.current;
    restorePicker.current = null;
    const active = document.activeElement;
    // Native picker round-trips can remove focus from the temporarily disabled trigger.
    if (from === 'browse' || !active || active === document.body || active === pickerButton.current) pickerButton.current?.focus();
  }, [browse, picking]);

  const pick = async () => {
    if (pickingRequest.current || submittingRef.current) return;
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
      } else if (result?.kind === 'native' && typeof result.path === 'string' && result.path) setPath(result.path);
      else throw new Error(t('directoryPickerUnavailable'));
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

  const callBrowse = useCallback<NovelLibraryBridge['call']>((action, payload) => {
    if (!browseOpen.current) return Promise.reject(new DOMException('Directory picker closed', 'AbortError'));
    if (action !== 'list_output_directory') return call(action, payload);
    browseRequest.current?.abort();
    const controller = new AbortController();
    browseRequest.current = controller;
    return call(action, payload, controller.signal);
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
    if (!trimmedTitle || !path || browseOpen.current || pickingRequest.current || submittingRef.current) return;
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

  const form = (
    <form aria-labelledby={inline ? setupHeading : undefined} inert={(inline && browse) || undefined} onSubmit={(event) => void submit(event)}>
      <div className={inline ? 'mc-novel-create-fields' : 'mc-modal-body'}>
        {inline ? <h2 id={setupHeading}>{t('novelTemplateSetupTitle')}</h2> : null}
        {pending ? <p className="mc-notice info">{t('novelTemplateRetryOriginal')}</p> : null}
        <label className="mc-novel-library-field">
          <span>{t('novelLibraryBookTitle')}</span>
          <input className="mc-input wide" value={title} onChange={(event) => setTitle(event.currentTarget.value)}
            placeholder={t('novelLibraryTitlePlaceholder')} required disabled={submitting} />
        </label>
        <div className="mc-novel-library-field">
          <span>{t('novelLibraryFolder')}</span>
          {path ? <output className="mc-novel-library-path">{path}</output> : !pending ? <span className="mc-meta">{t('novelLibraryEmptyFolder')}</span> : null}
          <button type="button" className="mc-btn" ref={pickerButton} onClick={() => void pick()} disabled={picking || browse || submitting} aria-busy={picking}>
            {picking ? t('novelLibraryPicking') : t('novelLibraryChooseFolder')}
          </button>
        </div>
        {!pending && (inline || path) ? <p className="mc-notice">{t('novelLibraryFolderUse')}</p> : null}
        {error ? <div role="alert" className="mc-notice error">{error}</div> : null}
      </div>
      <div className={inline ? 'mc-row' : 'mc-modal-foot mc-novel-library-dialog-actions'}>
        {!inline ? <button type="button" className="mc-btn" onClick={props.onClose} disabled={submitting}>{t('cancel')}</button> : null}
        {inline && (canRecheck || pending) ? <button type="button" className="mc-btn" onClick={props.onRecheck} disabled={browse || submitting || picking}>{t('retry')}</button> : null}
        <button type="submit" className="mc-btn primary" disabled={!title.trim() || !path || browse || submitting || picking} aria-busy={submitting}>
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
      {browse ? <Picker t={browseT} call={callBrowse} onClose={closeBrowse} onSelect={async (selected) => {
        setPath(selected);
        closeBrowse();
      }} /> : null}
    </>
  );
}
