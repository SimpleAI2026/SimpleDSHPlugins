import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

interface DirectoryEntry {
  name: string;
  path: string;
  hidden: boolean;
}

interface DirectoryListing {
  path: string;
  home: string;
  crumbs: DirectoryEntry[];
  entries: DirectoryEntry[];
  truncated: boolean;
}

interface Props {
  t: (key: string) => string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  onClose: () => void;
  onSelect: (path: string) => Promise<void>;
  initialPath?: string;
  hideHidden?: boolean;
}

function pickerErrorText(t: (key: string) => string, cause: any, fallbackKey: string): string {
  const code = cause?.code;
  if (code === 'directory-unreadable') return t('directoryLoadFailed');
  if (code === 'directory-exists') return t('directoryExists');
  if (code === 'directory-create-failed') return t('directoryCreateFailed');
  return cause?.message || t(fallbackKey);
}

const isAbort = (signal: AbortSignal, cause: unknown) =>
  signal.aborted || (cause as { name?: string } | null)?.name === 'AbortError';

function DirectoryPicker({ t, call, onClose, onSelect, inline = false, initialPath, hideHidden = false }: Props & { inline?: boolean }) {
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [folderName, setFolderName] = useState('');
  const [busy, setBusy] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [error, setError] = useState('');
  const [failedListing, setFailedListing] = useState<{ path?: string } | null>(null);
  const requestId = useRef(0);
  const listController = useRef<AbortController | null>(null);
  const createController = useRef<AbortController | null>(null);
  const initialPathRef = useRef(initialPath);
  const close = () => { if (!selecting) onClose(); };
  const dialogRef = useDialogFocus(!inline, close);
  const heading = useId();
  const inlineHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { if (inline) inlineHeading.current?.focus(); }, [inline]);

  const load = useCallback(async (path?: string): Promise<'loaded' | 'failed' | 'aborted'> => {
    const id = ++requestId.current;
    listController.current?.abort();
    const controller = new AbortController();
    listController.current = controller;
    setBusy(true);
    setError('');
    setFailedListing(null);
    try {
      const result = await call('list_output_directory', path ? { path } : {}, controller.signal);
      if (id === requestId.current && !controller.signal.aborted) {
        setListing(result);
        return 'loaded';
      }
      return 'aborted';
    } catch (cause: any) {
      if (isAbort(controller.signal, cause)) return 'aborted';
      if (id === requestId.current) {
        setError(pickerErrorText(t, cause, 'directoryLoadFailed'));
        setFailedListing({ path });
        setBusy(false);
        return 'failed';
      }
      return 'aborted';
    } finally {
      if (id === requestId.current && !controller.signal.aborted) setBusy(false);
    }
  }, [call, t]);

  useEffect(() => {
    void (async () => {
      const initial = initialPathRef.current;
      if (initial && (await load(initial)) !== 'failed') return;
      await load(undefined);
    })();
    return () => {
      requestId.current++;
      listController.current?.abort();
      createController.current?.abort();
    };
  }, [load]);

  const createFolder = async () => {
    const name = folderName.trim();
    if (!listing || !name || failedListing) return;
    const id = ++requestId.current;
    createController.current?.abort();
    const controller = new AbortController();
    createController.current = controller;
    setBusy(true);
    setError('');
    setFailedListing(null);
    try {
      const result = await call('create_output_directory', { path: listing.path, name }, controller.signal);
      if (id !== requestId.current || controller.signal.aborted) return;
      setFolderName('');
      await load(result.path);
    } catch (cause: any) {
      if (isAbort(controller.signal, cause)) return;
      if (id !== requestId.current) return;
      setError(pickerErrorText(t, cause, 'directoryCreateFailed'));
      setBusy(false);
    }
  };

  const choose = async () => {
    if (!listing || failedListing) return;
    setSelecting(true);
    setError('');
    setFailedListing(null);
    try {
      await onSelect(listing.path);
    } catch (cause: any) {
      if (cause?.name !== 'AbortError') setError(cause?.message || t('saveFailed'));
      setSelecting(false);
    }
  };

  const visibleEntries = listing ? (hideHidden ? listing.entries.filter((entry) => !entry.hidden) : listing.entries) : [];
  const contents = (
    <>
        <div className="mc-modal-head">
          {inline ? <h3 id={heading} ref={inlineHeading} tabIndex={-1}>{t('chooseSaveDirectory')}</h3> : <span>{t('chooseSaveDirectory')}</span>}
          <button type="button" className="mc-btn" disabled={selecting} onClick={close}>{t('close')}</button>
        </div>
        <div className="mc-modal-body">
          {error ? <div className="mc-notice error" role="alert">
            <span>{error}</span>
            {failedListing ? <button type="button" className="mc-btn mini" onClick={() => void load(failedListing.path)}>{t('retry')}</button> : null}
          </div> : null}
          <div className="mc-directory-crumbs">
            {listing?.crumbs.map((crumb, index) => (
              <span key={crumb.path} className="mc-directory-crumb">
                {index > 0 ? <span aria-hidden="true">/</span> : null}
                <button type="button" className="mc-btn mini" disabled={busy} onClick={() => void load(crumb.path)}>{crumb.name}</button>
              </span>
            ))}
          </div>
          {listing ? <div className="mc-directory-current" title={listing.path}>{listing.path}</div> : null}
          <div className="mc-directory-list" aria-busy={busy}>
            {visibleEntries.map((entry) => (
              <button key={entry.path} type="button" className="mc-directory-entry" disabled={busy} onClick={() => void load(entry.path)}>
                <span aria-hidden="true">▸</span>
                <span>{entry.name}</span>
              </button>
            ))}
            {!busy && listing && !failedListing && visibleEntries.length === 0 ? <div className="mc-empty-inline">{t('directoryEmpty')}</div> : null}
            {!busy && failedListing ? <div className="mc-empty-inline">{t('directoryLoadFailed')}</div> : null}
            {busy ? <div className="mc-empty-inline">{t('workspaceLoading')}</div> : null}
          </div>
          {listing?.truncated ? <div className="mc-meta">{t('directoryTruncated')}</div> : null}
          <div className="mc-row">
            <input
              className="mc-input wide"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder={t('folderNamePlaceholder')}
              aria-label={t('newFolder')}
              disabled={busy || selecting || !listing || !!failedListing}
            />
            <button type="button" className="mc-btn" disabled={busy || selecting || !listing || !!failedListing || !folderName.trim()} onClick={() => void createFolder()}>
              {t('createFolder')}
            </button>
          </div>
        </div>
        <div className="mc-modal-foot">
          <span className="mc-meta">{t('chooseSaveDirectoryHint')}</span>
          <div className="mc-row">
            <button type="button" className="mc-btn" disabled={selecting} onClick={close}>{t('cancel')}</button>
            <button type="button" className="mc-btn primary" disabled={busy || selecting || !listing || !!failedListing} onClick={() => void choose()}>
              {selecting ? t('savingFiles') : t('selectThisDirectory')}
            </button>
          </div>
        </div>
    </>
  );
  if (inline) return (
    <section className="mc-novel-directory-picker" aria-labelledby={heading} onKeyDown={(event) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing && !selecting) {
        event.preventDefault();
        close();
      }
    }}>
      {contents}
    </section>
  );
  return (
    <div className="mc-modal-backdrop" role="presentation" onClick={(event) => {
      // A typed folder name is kept: only an untouched picker closes on a backdrop click.
      if (event.target === event.currentTarget && !folderName.trim()) close();
    }}>
      <div className="mc-modal mc-directory-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('chooseSaveDirectory')}>
        {contents}
      </div>
    </div>
  );
}

export function DirectoryPickerDialog(props: Props) {
  return <DirectoryPicker {...props} />;
}

export function InlineDirectoryPicker(props: Props) {
  return <DirectoryPicker {...props} inline />;
}
