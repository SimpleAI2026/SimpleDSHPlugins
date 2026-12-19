import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { NovelCoverArt, NovelCoverSettings, novelCoverDataUrl } from './NovelCoverSettings.tsx';
import { NovelCreateDialog } from './NovelCreateDialog.tsx';
import { NovelLibraryReader } from './NovelLibraryReader.tsx';
import { errorMessage, formatNovelText, type NovelLibraryBridge, type NovelWorkCard } from './novel-library-model.ts';
import libraryCss from './novel-library.css';

export type { NovelWorkCard } from './novel-library-model.ts';

type Modal = { mode: 'create' } | { mode: 'read' | 'settings'; work: NovelWorkCard };

function NovelLibraryCard({ t, call, work, revision, savedCover, refreshing, onOpen, onRead, onSettings, onRetry }: NovelLibraryBridge & {
  work: NovelWorkCard;
  revision: number;
  savedCover: string | null | undefined;
  refreshing: boolean;
  onOpen: () => void;
  onRead: () => void;
  onSettings: () => void;
  onRetry: () => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const [visibleRevision, setVisibleRevision] = useState<number | null>(null);
  const [loadedCover, setLoadedCover] = useState<{ revision: number; data: string | null }>();
  const visible = visibleRevision === revision;
  const cover = savedCover !== undefined ? savedCover : loadedCover?.revision === revision ? loadedCover.data : null;
  const coverLoaded = savedCover !== undefined || loadedCover?.revision === revision;

  useEffect(() => {
    if (!work.hasCover || !work.available || coverLoaded) return;
    const card = cardRef.current;
    if (!card || typeof IntersectionObserver !== 'function') {
      setVisibleRevision(revision);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setVisibleRevision(entry?.isIntersecting ? revision : null));
    observer.observe(card);
    return () => observer.disconnect();
  }, [work.hasCover, work.available, coverLoaded, revision]);

  useEffect(() => {
    if (!visible || !work.hasCover || !work.available || coverLoaded) return;
    const controller = new AbortController();
    void call('novel_library_cover', { novelId: work.novelId }, controller.signal).then((response) => {
      if (!controller.signal.aborted) setLoadedCover({ revision, data: novelCoverDataUrl(response?.cover) });
    }).catch(() => {
      if (!controller.signal.aborted) setLoadedCover({ revision, data: null });
    });
    return () => controller.abort();
  }, [call, work.novelId, work.hasCover, work.available, revision, visible, coverLoaded]);

  const hasStats = work.available && typeof work.chapterCount === 'number' && Number.isSafeInteger(work.chapterCount) && work.chapterCount >= 0
    && typeof work.totalWords === 'number' && Number.isSafeInteger(work.totalWords) && work.totalWords >= 0;
  const warning = !work.available ? 'novelLibraryUnavailable' : !hasStats ? 'novelLibraryStatsUnavailable' : '';
  const coverData = work.hasCover && work.available ? cover : null;
  return (
    <article className="mc-novel-library-card" aria-label={work.title} ref={cardRef}>
      <button type="button" className="mc-novel-library-open" aria-label={work.title} disabled={!work.available} onClick={onOpen}>
        <NovelCoverArt data={coverData} />
        <span className="mc-novel-library-book-title" title={work.title}>{work.title}</span>
        {work.available ? <span className="mc-novel-library-open-hint" aria-hidden="true">
          {t('novelLibraryContinueWriting')} <span>→</span>
        </span> : null}
      </button>
      {hasStats ? (
        <div className="mc-meta mc-novel-library-summary">
          <span>{formatNovelText(t('novelLibraryCountChapters'), { n: work.chapterCount! })}</span>
          <span aria-hidden="true">·</span>
          <span>{formatNovelText(t('novelLibraryCountWords'), { n: work.totalWords! })}</span>
        </div>
      ) : null}
      {warning ? <div className="mc-novel-library-warning">
        <strong>{t(warning)}</strong>
        {work.error?.message ? <span>{work.error.message}</span> : null}
        <button type="button" className="mc-btn mini" onClick={onRetry} disabled={refreshing}>{t('retry')}</button>
      </div> : null}
      <div className="mc-novel-library-card-actions">
        <button type="button" className="mc-btn compact" disabled={!work.available} onClick={(event) => { event.currentTarget.focus(); onRead(); }}
          aria-label={formatNovelText(t('novelLibraryReadFor'), { title: work.title })}>{t('novelLibraryReadMode')}</button>
        <button type="button" className="mc-btn compact" disabled={!work.available} onClick={(event) => { event.currentTarget.focus(); onSettings(); }}
          aria-label={formatNovelText(t('novelLibrarySettingsFor'), { title: work.title })}>{t('settings')}</button>
      </div>
    </article>
  );
}

export function NovelLibrary({ t, call, onOpenWork, focusOnMount = false }: NovelLibraryBridge & {
  onOpenWork: (work: NovelWorkCard) => void;
  focusOnMount?: boolean;
}) {
  const heading = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [works, setWorks] = useState<NovelWorkCard[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [listedRevision, setListedRevision] = useState(0);
  const [modal, setModal] = useState<Modal | null>(null);
  const [savedCovers, setSavedCovers] = useState(new Map<string, string | null>());
  const [attempts] = useState(() => new Map<string, string>());

  useLayoutEffect(() => { if (focusOnMount) headingRef.current?.focus(); }, [focusOnMount]);

  useEffect(() => {
    const controller = new AbortController();
    void call('novel_library_list', undefined, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(response?.works) || response.works.some((work: Partial<NovelWorkCard>) => (
        !work || typeof work.novelId !== 'string' || typeof work.title !== 'string' || typeof work.workspaceId !== 'string'
        || typeof work.hasCover !== 'boolean' || typeof work.available !== 'boolean'
      ))) throw new Error(t('novelLibraryLoadFailed'));
      setWorks(response.works);
      setListedRevision(revision);
      setSavedCovers(new Map());
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(errorMessage(cause, t('novelLibraryLoadFailed')));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [call, t, revision]);

  const refresh = () => {
    setLoading(true);
    setError('');
    setRevision((current) => current + 1);
  };
  const close = () => setModal(null);
  return (
    <section className="mc-wrap mc-novel-library" aria-labelledby={heading}>
      <style data-plugin="dsh-mycreator-novel-library">{libraryCss}</style>
      <h1 id={heading} ref={headingRef} tabIndex={-1}>{t('novelLibraryTitle')}</h1>
      {error ? <div role="alert" className="mc-notice error mc-novel-library-card-notice">
        <div className="mc-novel-library-field">
          <strong>{t('novelLibraryLoadFailed')}</strong>
          {error !== t('novelLibraryLoadFailed') ? <span>{error}</span> : null}
        </div>
        <button type="button" className="mc-btn" onClick={refresh}>{t('retry')}</button>
      </div> : null}
      {loading ? <p role="status" className="mc-meta">{t('novelLibraryLoading')}</p> : null}
      <div className="mc-novel-library-grid" aria-busy={loading}>
        <button type="button" className="mc-novel-library-card mc-novel-library-create" onClick={(event) => {
          event.currentTarget.focus();
          setModal({ mode: 'create' });
        }}>
          <span className="mc-novel-library-plus" aria-hidden="true">+</span>
          <strong>{t('novelLibraryCreate')}</strong>
        </button>
        {works.map((work) => (
          <NovelLibraryCard key={work.novelId} t={t} call={call} work={work} revision={listedRevision} refreshing={loading}
            savedCover={savedCovers.get(work.novelId)} onOpen={() => onOpenWork(work)}
            onRead={() => setModal({ mode: 'read', work })} onSettings={() => setModal({ mode: 'settings', work })} onRetry={refresh} />
        ))}
      </div>
      {modal?.mode === 'create' ? <NovelCreateDialog t={t} call={call} attempts={attempts} onClose={close} onCreated={() => { close(); refresh(); }} /> : null}
      {modal?.mode === 'read' ? <NovelLibraryReader key={modal.work.novelId} t={t} call={call} work={modal.work} onClose={close} /> : null}
      {modal?.mode === 'settings' ? <NovelCoverSettings key={modal.work.novelId} t={t} call={call} work={modal.work} onClose={close} onSaved={(cover) => {
        const { novelId } = modal.work;
        setWorks((current) => current.map((work) => work.novelId === novelId ? { ...work, hasCover: cover !== null } : work));
        setSavedCovers((current) => new Map(current).set(novelId, cover));
        close();
      }} /> : null}
    </section>
  );
}
