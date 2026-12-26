import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { JimengSelect } from '../../ui/JimengSelect.tsx';
import { isScriptNovelTemplate } from '../../../shared/novel-template.ts';
import { MarkdownReader } from '../../ui/MarkdownReader.tsx';
import { NovelLibraryDialog } from './NovelLibraryDialog.tsx';
import {
  errorMessage, formatNovelText, normalizeNovelChapters, paginateNovelChapter,
  type NovelChapterSummary, type NovelLibraryBridge, type NovelWorkCard,
} from './novel-library-model.ts';

type RequestState<T> = { state: 'loading' } | { state: 'failed'; message: string } | { state: 'ready'; data: T };
type ChapterPages = { chapter: number; title: string; pages: string[] };

/** 正文首个块就是一级标题时不再重复渲染页面标题。 */
const startsWithHeading = (text: string | undefined) => /^(?:\s|<!--[\s\S]*?-->)*#\s+\S/.test(text ?? '');

export function NovelLibraryReader({ t, call, work, onClose }: NovelLibraryBridge & { work: NovelWorkCard; onClose: () => void }) {
  const [manifest, setManifest] = useState<RequestState<NovelChapterSummary[]>>({ state: 'loading' });
  const [chapter, setChapter] = useState<RequestState<ChapterPages>>({ state: 'loading' });
  const [chapterIndex, setChapterIndex] = useState(0);
  const [page, setPage] = useState<number | 'last'>(0);
  const [manifestRevision, setManifestRevision] = useState(0);
  const [chapterRevision, setChapterRevision] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void call('novel_library_read', { novelId: work.novelId }, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      setManifest({ state: 'ready', data: normalizeNovelChapters(response?.chapters, t('novelLibraryChaptersFailed')) });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setManifest({ state: 'failed', message: errorMessage(cause, t('novelLibraryChaptersFailed')) });
    });
    return () => controller.abort();
  }, [call, t, work.novelId, manifestRevision]);

  const summaries = manifest.state === 'ready' ? manifest.data : null;
  const selectedChapter = summaries?.[chapterIndex]?.chapter;
  useEffect(() => {
    if (selectedChapter === undefined) return;
    const controller = new AbortController();
    void call('novel_library_read', { novelId: work.novelId, chapter: selectedChapter }, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      if (response?.chapter !== selectedChapter || typeof response?.content !== 'string' || typeof response?.title !== 'string') {
        throw new Error(t('novelLibraryChapterFailed'));
      }
      setChapter({ state: 'ready', data: { chapter: selectedChapter, title: response.title, pages: paginateNovelChapter(response.content) } });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setChapter({ state: 'failed', message: errorMessage(cause, t('novelLibraryChapterFailed')) });
    });
    return () => controller.abort();
  }, [call, t, work.novelId, selectedChapter, chapterRevision]);

  const content = chapter.state === 'ready' && chapter.data.chapter === selectedChapter ? chapter.data : null;
  const pageIndex = page === 'last' ? Math.max(0, (content?.pages.length ?? 1) - 1) : page;
  const currentText = content?.pages[pageIndex];
  const hasPrevious = !!content && (pageIndex > 0 || chapterIndex > 0);
  const hasNext = !!content && (pageIndex + 1 < content.pages.length || chapterIndex + 1 < (summaries?.length ?? 0));

  useLayoutEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [selectedChapter, pageIndex, currentText]);

  const navigateChapter = (index: number, startAt: number | 'last') => {
    if (index === chapterIndex || !summaries?.[index]) return;
    setChapter({ state: 'loading' });
    setChapterIndex(index);
    setPage(startAt);
  };
  const turnPage = (direction: -1 | 1) => {
    if (!content || (direction === -1 ? !hasPrevious : !hasNext)) return;
    const nextPage = pageIndex + direction;
    const withinChapter = nextPage >= 0 && nextPage < content.pages.length;
    const activeButton = document.activeElement;
    if ((activeButton === previousRef.current && (!withinChapter || (nextPage === 0 && chapterIndex === 0)))
        || (activeButton === nextRef.current && (!withinChapter || (nextPage === content.pages.length - 1 && chapterIndex === (summaries?.length ?? 0) - 1)))) {
      scrollRef.current?.focus({ preventScroll: true });
    }
    if (withinChapter) setPage(nextPage);
    else navigateChapter(chapterIndex + direction, direction === -1 ? 'last' : 0);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented
      || event.currentTarget.querySelector('.mc-select-trigger[aria-expanded="true"]')
      || (event.target as HTMLElement).closest('input, textarea, [contenteditable], .mc-popover')) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    turnPage(event.key === 'ArrowLeft' ? -1 : 1);
  };
  const scriptWork = isScriptNovelTemplate(work.templateId);
  const chapterSelectText = t(scriptWork ? 'novelLibraryEpisodeSelect' : 'novelLibraryChapterSelect');
  const chapterLabel = (entry: NovelChapterSummary) => {
    const number = formatNovelText(t(scriptWork ? 'novelLibraryEpisodeNumber' : 'novelLibraryChapterNumber'), { n: entry.chapter });
    return entry.title ? `${number} · ${entry.title}` : number;
  };

  const failure = manifest.state === 'failed' ? manifest.message
    : selectedChapter !== undefined && chapter.state === 'failed' ? chapter.message : '';
  const loading = manifest.state === 'loading' || (selectedChapter !== undefined && !content && !failure);
  const retry = () => {
    if (manifest.state === 'failed') {
      setManifest({ state: 'loading' });
      setManifestRevision((current) => current + 1);
    } else {
      setChapter({ state: 'loading' });
      setChapterRevision((current) => current + 1);
    }
  };

  return (
    <NovelLibraryDialog title={formatNovelText(t('novelLibraryReadFor'), { title: work.title })} closeLabel={t('close')} onClose={onClose}
      className="mc-novel-library-reader" onKeyDown={onKeyDown}>
      <div className="mc-novel-library-reader-toolbar">
        {summaries?.length ? <div className="mc-novel-library-chapter-select">
          <span>{chapterSelectText}</span>
          <JimengSelect value={String(chapterIndex)} ariaLabel={chapterSelectText}
            options={summaries.map((entry, index) => ({ value: String(index), label: chapterLabel(entry) }))}
            onChange={(index) => navigateChapter(Number(index), 0)} width={300} />
        </div> : null}
        <span role="status" className="mc-meta">{content ? formatNovelText(t('novelLibraryPage'), { page: pageIndex + 1, total: content.pages.length }) : ''}</span>
      </div>
      <div className="mc-modal-body mc-novel-library-reader-scroll" aria-busy={loading} ref={scrollRef}
        tabIndex={content ? 0 : -1} role={content ? 'region' : undefined} aria-label={content ? chapterLabel(content) : undefined}>
        {loading ? <p role="status" className="mc-meta">{t('novelLibraryReadingLoading')}</p> : null}
        {failure ? <div role="alert" className="mc-notice error mc-novel-library-card-notice">
          <span>{failure}</span>
          <button type="button" className="mc-btn" onClick={retry}>{t('retry')}</button>
        </div> : null}
        {summaries?.length === 0 ? <p className="mc-empty-inline">{t('novelLibraryNoChapters')}</p> : null}
        {content ? (
          <div key={`${content.chapter}-${pageIndex}`} className="mc-novel-library-reader-page">
            {!startsWithHeading(content.pages[0]) ? <h2>{chapterLabel(content)}</h2> : null}
            {currentText?.trim() ? <MarkdownReader content={currentText} commentsFiltered /> : <p className="mc-meta">{t('novelLibraryEmptyChapter')}</p>}
          </div>
        ) : null}
      </div>
      <div className="mc-modal-foot mc-novel-library-reader-actions">
        <button type="button" className="mc-btn" ref={previousRef} disabled={!hasPrevious} onClick={() => turnPage(-1)}>{t('novelLibraryPreviousPage')}</button>
        <button type="button" className="mc-btn" ref={nextRef} disabled={!hasNext} onClick={() => turnPage(1)}>{t('novelLibraryNextPage')}</button>
      </div>
    </NovelLibraryDialog>
  );
}
