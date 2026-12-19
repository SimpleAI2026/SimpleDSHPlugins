import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { DirectoryPickerDialog } from '../media/DirectoryPickerDialog.tsx';
import { NovelLibraryDialog } from './NovelLibraryDialog.tsx';
import { errorMessage, newNovelId, type NovelLibraryBridge } from './novel-library-model.ts';
import { finishNovelCreateReceipt, getNovelCreateReceipt } from './novel-create-receipt.ts';

export function NovelCreateDialog({ t, call, attempts, onClose, onCreated }: NovelLibraryBridge & {
  attempts: Map<string, string>;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [path, setPath] = useState('');
  const [browse, setBrowse] = useState(false);
  const [picking, setPicking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const pickingRequest = useRef<AbortController | null>(null);
  const browseRequest = useRef<AbortController | null>(null);
  const browseOpen = useRef(false);
  const restorePicker = useRef(false);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const mounted = useRef(false);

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
    if (!browse && restorePicker.current) {
      restorePicker.current = false;
      pickerButton.current?.focus();
    }
  }, [browse]);

  const pick = async () => {
    if (pickingRequest.current || submittingRef.current) return;
    const controller = new AbortController();
    pickingRequest.current = controller;
    setPicking(true);
    setError('');
    try {
      const result = await call('pick_output_directory', undefined, controller.signal);
      if (controller.signal.aborted || result?.cancelled) return;
      if (result?.kind === 'browse') {
        browseOpen.current = true;
        setBrowse(true);
      }
      else if (result?.kind === 'native' && typeof result.path === 'string' && result.path) setPath(result.path);
      else throw new Error(t('directoryPickerUnavailable'));
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause, t('directoryPickerUnavailable')));
    } finally {
      if (pickingRequest.current === controller) pickingRequest.current = null;
      if (!controller.signal.aborted) setPicking(false);
    }
  };

  const closeBrowse = () => {
    browseOpen.current = false;
    restorePicker.current = true;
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
      : key === 'chooseSaveDirectoryHint' ? 'novelLibraryEmptyFolder'
      : key === 'selectThisDirectory' ? 'novelLibraryUseFolder'
      : key,
  ), [t]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !path || browse || pickingRequest.current || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const receipt = await getNovelCreateReceipt(attempts, path, trimmedTitle, newNovelId);
      if (!mounted.current) return;
      // Once confirmed this is durable at the Host; disconnect is not evidence of rollback.
      await call('novel_library_create', { novelId: receipt.novelId, title: trimmedTitle, path, confirm: true });
      finishNovelCreateReceipt(attempts, receipt);
      if (mounted.current) onCreated();
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause, t('novelLibraryCreateFailed')));
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  return (
    <>
      <NovelLibraryDialog title={t('novelLibraryCreate')} closeLabel={t('close')} onClose={onClose} busy={submitting} inert={browse}>
        <form onSubmit={(event) => void submit(event)}>
          <div className="mc-modal-body">
            <label className="mc-novel-library-field">
              <span>{t('novelLibraryBookTitle')}</span>
              <input className="mc-input wide" value={title} onChange={(event) => setTitle(event.currentTarget.value)}
                placeholder={t('novelLibraryTitlePlaceholder')} required disabled={submitting} />
            </label>
            <div className="mc-novel-library-field">
              <span>{t('novelLibraryFolder')}</span>
              {path ? <output className="mc-novel-library-path">{path}</output> : <span className="mc-meta">{t('novelLibraryEmptyFolder')}</span>}
              <button type="button" className="mc-btn" ref={pickerButton} onClick={() => void pick()} disabled={picking || submitting} aria-busy={picking}>
                {picking ? t('novelLibraryPicking') : t('novelLibraryChooseFolder')}
              </button>
            </div>
            {path ? <p className="mc-notice">{t('novelLibraryFolderUse')}</p> : null}
            {error ? <div role="alert" className="mc-notice error">{error}</div> : null}
          </div>
          <div className="mc-modal-foot mc-novel-library-dialog-actions">
            <button type="button" className="mc-btn" onClick={onClose} disabled={submitting}>{t('cancel')}</button>
            <button type="submit" className="mc-btn primary" disabled={!title.trim() || !path || submitting || picking} aria-busy={submitting}>
              {submitting ? t('novelLibraryCreating') : t('novelLibraryConfirmCreate')}
            </button>
          </div>
        </form>
      </NovelLibraryDialog>
      {browse ? <DirectoryPickerDialog t={browseT} call={callBrowse} onClose={closeBrowse} onSelect={async (selected) => {
        setPath(selected);
        closeBrowse();
      }} /> : null}
    </>
  );
}
