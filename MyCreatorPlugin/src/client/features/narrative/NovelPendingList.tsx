import { useRef, useState } from 'react';
import { errorMessage, type NovelLibraryBridge, type NovelPendingItem } from './novel-library-model.ts';

export type DiscardPendingResult = { novelId?: string; workspaceRemoved?: boolean; workspaceKeptReason?: string };

export function PendingCreationsList({ t, call, items, templateLabel, onDiscarded }: {
  t: (key: string) => string;
  call: NovelLibraryBridge['call'];
  items: NovelPendingItem[];
  templateLabel?: (item: NovelPendingItem) => string | undefined;
  onDiscarded: (novelId: string, result: DiscardPendingResult) => void;
}) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [keptNote, setKeptNote] = useState('');
  const writing = useRef(false);

  if (!items.length) return null;

  const discard = async (item: NovelPendingItem) => {
    if (writing.current) return;
    writing.current = true;
    setBusyId(item.novelId);
    setError('');
    try {
      const result: DiscardPendingResult = await call('novel_library_discard_pending', { novelId: item.novelId, confirm: true });
      if (result?.novelId !== item.novelId) throw new Error(t('novelPendingDiscardFailed'));
      setConfirmingId(null);
      if (result.workspaceRemoved === false && result.workspaceKeptReason && result.workspaceKeptReason !== 'not_found') {
        setKeptNote(t('novelPendingWorkspaceKept'));
      }
      onDiscarded(item.novelId, result);
    } catch (cause) {
      setError(errorMessage(cause, t('novelPendingDiscardFailed')));
    } finally {
      writing.current = false;
      setBusyId(null);
    }
  };

  return (
    <section className="mc-novel-pending-list" aria-label={t('novelPendingTitle')}>
      <h3>{t('novelPendingTitle')}</h3>
      <p className="mc-meta">{t('novelPendingHint')}</p>
      {keptNote ? <p className="mc-meta">{keptNote}</p> : null}
      <div className="mc-novel-pending-items">
        {items.map((item) => (
          <div key={item.novelId} className="mc-novel-pending-item" data-novel-id={item.novelId}>
            <div className="mc-novel-pending-item-info">
              <strong>{item.title}</strong>
              <span className="mc-meta">{item.path}</span>
              {(templateLabel?.(item) || item.templateId) ? <span className="mc-novel-template-tag">{templateLabel?.(item) || item.templateId}</span> : null}
            </div>
            <div className="mc-novel-pending-item-actions">
              {confirmingId === item.novelId ? (
                <>
                  <button type="button" className="mc-btn danger mini" disabled={busyId !== null}
                    aria-busy={busyId === item.novelId} onClick={() => void discard(item)}>
                    {busyId === item.novelId ? t('novelLibraryDeleting') : t('novelPendingConfirmDiscard')}
                  </button>
                  <button type="button" className="mc-btn mini" disabled={busyId !== null}
                    onClick={() => { setConfirmingId(null); setError(''); }}>{t('cancel')}</button>
                </>
              ) : (
                <button type="button" className="mc-btn mini" disabled={busyId !== null}
                  onClick={() => { setConfirmingId(item.novelId); setError(''); }}>{t('novelPendingDiscard')}</button>
              )}
            </div>
          </div>
        ))}
      </div>
      {error ? <div role="alert" className="mc-notice error">{error}</div> : null}
    </section>
  );
}
