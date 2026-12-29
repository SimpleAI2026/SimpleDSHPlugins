import { useEffect, useRef, useState } from 'react';
import { Modal } from '../../ui/Modal.tsx';
import { errorMessage, type NovelLibraryBridge, type NovelWorkCard } from './novel-library-model.ts';

/** Confirms removing a work from the shelf. Only the registration is removed; files, DSH workspace and sessions stay. */
export function NovelDeleteDialog({ t, call, work, onClose, onDeleted }: NovelLibraryBridge & {
  work: NovelWorkCard;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const writing = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const confirm = async () => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError('');
    try {
      // The Host may complete the removal even if this page closes mid-request.
      const result = await call('novel_library_delete', { novelId: work.novelId, confirm: true });
      if (result?.novelId !== work.novelId) throw new Error(t('novelLibraryDeleteFailed'));
      if (mounted.current) onDeleted();
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause, t('novelLibraryDeleteFailed')));
    } finally {
      writing.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const title = t('removeRecordTitle');
  return (
    <Modal className="mc-confirm-modal" label={title} dismissOnBackdrop={!busy} onClose={() => { if (!busy) onClose(); }}>
      <div className="mc-modal-head"><span>{title}</span></div>
      <div className="mc-modal-body">
        <div className="mc-novel-library-field">
          <strong className="mc-novel-delete-title">{work.title}</strong>
          <p className="mc-hint">{t('novelLibraryDeleteScope')}</p>
          <p className="mc-hint">{t('novelLibraryDeleteCleans')}</p>
          <p className="mc-hint">{t('novelLibraryDeleteKeepFolder')}</p>
        </div>
        {error ? <div role="alert" className="mc-notice error">{error}</div> : null}
      </div>
      <div className="mc-modal-foot">
        <button type="button" className="mc-btn" disabled={busy} onClick={onClose}>{t('cancel')}</button>
        <button type="button" className="mc-btn danger" disabled={busy} aria-busy={busy} onClick={() => void confirm()}>
          {t(busy ? 'novelLibraryDeleting' : error ? 'retry' : 'removeRecordConfirm')}
        </button>
      </div>
    </Modal>
  );
}
