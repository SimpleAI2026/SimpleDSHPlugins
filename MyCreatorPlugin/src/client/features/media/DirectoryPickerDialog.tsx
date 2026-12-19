import { useCallback, useEffect, useRef, useState } from 'react';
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
  call: (action: string, payload?: Record<string, unknown>) => Promise<any>;
  onClose: () => void;
  onSelect: (path: string) => Promise<void>;
}

export function DirectoryPickerDialog({ t, call, onClose, onSelect }: Props) {
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [folderName, setFolderName] = useState('');
  const [busy, setBusy] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [error, setError] = useState('');
  const [failedListing, setFailedListing] = useState<{ path?: string } | null>(null);
  const requestId = useRef(0);
  const dialogRef = useDialogFocus(true, onClose);

  const load = useCallback(async (path?: string) => {
    const id = ++requestId.current;
    setBusy(true);
    setError('');
    setFailedListing(null);
    try {
      const result = await call('list_output_directory', path ? { path } : {});
      if (id === requestId.current) setListing(result);
    } catch (cause: any) {
      if (id === requestId.current) {
        setError(cause?.message || t('directoryLoadFailed'));
        setFailedListing({ path });
      }
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  }, [call, t]);

  useEffect(() => { void load(); }, [load]);

  const createFolder = async () => {
    const name = folderName.trim();
    if (!listing || !name) return;
    setBusy(true);
    setError('');
    setFailedListing(null);
    try {
      const result = await call('create_output_directory', { path: listing.path, name });
      setFolderName('');
      await load(result.path);
    } catch (cause: any) {
      setError(cause?.message || t('directoryCreateFailed'));
      setBusy(false);
    }
  };

  const choose = async () => {
    if (!listing) return;
    setSelecting(true);
    setError('');
    setFailedListing(null);
    try {
      await onSelect(listing.path);
    } catch (cause: any) {
      setError(cause?.message || t('saveFailed'));
      setSelecting(false);
    }
  };

  return (
    <div className="mc-modal-backdrop" role="presentation" onClick={(e) => {
      if (e.target === e.currentTarget && !selecting) onClose();
    }}>
      <div className="mc-modal mc-directory-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('chooseSaveDirectory')}>
        <div className="mc-modal-head">
          <span>{t('chooseSaveDirectory')}</span>
          <button type="button" className="mc-btn" disabled={selecting} onClick={onClose}>{t('close')}</button>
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
            {listing?.entries.map((entry) => (
              <button key={entry.path} type="button" className="mc-directory-entry" disabled={busy} onClick={() => void load(entry.path)}>
                <span aria-hidden="true">▸</span>
                <span>{entry.name}</span>
              </button>
            ))}
            {!busy && listing?.entries.length === 0 ? <div className="mc-empty-inline">{t('directoryEmpty')}</div> : null}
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
              disabled={busy || selecting || !listing}
            />
            <button type="button" className="mc-btn" disabled={busy || selecting || !listing || !folderName.trim()} onClick={() => void createFolder()}>
              {t('createFolder')}
            </button>
          </div>
          <div className="mc-modal-foot">
            <span className="mc-meta">{t('chooseSaveDirectoryHint')}</span>
            <div className="mc-row">
              <button type="button" className="mc-btn" disabled={selecting} onClick={onClose}>{t('cancel')}</button>
              <button type="button" className="mc-btn primary" disabled={busy || selecting || !listing} onClick={() => void choose()}>
                {selecting ? t('savingFiles') : t('selectThisDirectory')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
