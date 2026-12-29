import { useCallback, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { EmptyState } from '../../../libs/ui/controls.tsx';
import { normalizeMarketQuery } from './filter.ts';
import { revealMarketFocus, useMarketLayout } from './layout.ts';
import { ExternalLink, MarketCard, MarketDialog, MarketToolbar, PromptCopyFeedback, StarCount, usePromptCopyFeedback, type ViewMode } from './MarketViews.tsx';
import { skillInstallPrompt, skillUsagePrompt } from './promptActions.ts';
import { ALL_TAGS, filterRepositories, indexRepositories, repositoryHref, type Repository, type TagSelection, type Topic } from './repositoryFilter.ts';
import { RepositoryTagPicker } from './RepositoryTagPicker.tsx';

interface RepositorySnapshot {
  source: string;
  updatedAt: string;
  kind: 'skill' | 'mcp';
  repositories: readonly Repository[];
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const countText = (value: number) => value.toLocaleString('en-US');
const descriptionOf = (repo: Repository) => repo.description.trim() ? repo.description : '暂无简介';
const PAGE_SIZE = 60;

function PageControls({ page, pages, label, onPage }: { page: number; pages: number; label: string; onPage: (page: number) => void }) {
  if (pages < 2) return null;
  const targets = [['首页', 0], ['上一页', page - 1], ['下一页', page + 1], ['末页', pages - 1]] as const;
  return (
    <nav className="s500-page-controls s500-repo-pagination" aria-label={label}>
      {targets.map(([text, target]) => (
        <button key={text} type="button" className="s500-clear-filter" disabled={target === page || target < 0 || target >= pages}
          onClick={() => onPage(target)}>{text}</button>
      ))}
    </nav>
  );
}

function RepoTags({ tags, compact = false }: { tags: readonly string[]; compact?: boolean }) {
  const shown = compact ? tags.slice(0, 3) : tags;
  return (
    <div className="s500-repo-tags" aria-label="GitHub 标签" role="group">
      {shown.length === 0 && <span className="s500-tag">无标签</span>}
      {shown.map((tag, index) => <span className="s500-tag" key={`${index}:${tag}`}>{tag}</span>)}
      {shown.length < tags.length && <span className="s500-tag" aria-label={`另有 ${tags.length - shown.length} 个标签`}>+{tags.length - shown.length}</span>}
    </div>
  );
}

function SkillCount({ value }: { value: number | undefined }) {
  return value === undefined ? null : <span className="s500-skill-count">{countText(value)} 个 Skill</span>;
}

function RepositoryBrowseCard({ repo, onOpen }: { repo: Repository; onOpen: (opener: HTMLElement) => void }) {
  return (
    <MarketCard entry={repo} href={repositoryHref(repo)} description={descriptionOf(repo)}
      meta={<><SkillCount value={repo.skillCount} /><RepoTags tags={repo.tags} compact /></>}
      onOpen={onOpen} />
  );
}

function SkillRepositoryCard({ repo, onOpen }: { repo: Repository; onOpen: (opener: HTMLElement) => void }) {
  const usagePrompt = skillUsagePrompt(repo);
  const installPrompt = skillInstallPrompt(repo);
  const promptCopy = usePromptCopyFeedback();
  return (
    <MarketCard entry={repo} href={repositoryHref(repo)} description={descriptionOf(repo)}
      meta={<><SkillCount value={repo.skillCount} /><RepoTags tags={repo.tags} compact /></>}
      onOpen={onOpen}
      actions={(
        <>
          <button
            type="button"
            className="s500-card-action-btn s500-prompt-copy"
            disabled={!usagePrompt}
            aria-describedby={promptCopy.describedByFor('usage')}
            onClick={() => { if (usagePrompt) void promptCopy.copyPrompt('usage', usagePrompt); }}
          >
            {promptCopy.isCopied('usage') ? '已复制' : '使用提示词'}
          </button>
          <button
            type="button"
            className="s500-card-action-btn s500-skill-prompt-install"
            disabled={!installPrompt}
            aria-describedby={promptCopy.describedByFor('install')}
            onClick={() => { if (installPrompt) void promptCopy.copyPrompt('install', installPrompt); }}
          >
            {promptCopy.isCopied('install') ? '已复制' : '安装'}
          </button>
        </>
      )}>
      <PromptCopyFeedback state={promptCopy.state} feedbackId={promptCopy.feedbackId} />
    </MarketCard>
  );
}

export function RepositoryMarket({ source, updatedAt, kind, repositories, topics, noun, active, beforeHide }: RepositorySnapshot & {
  topics: readonly Topic[];
  noun: string;
  active: boolean;
  beforeHide: RefObject<(() => void) | null>;
}) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<TagSelection>(ALL_TAGS);
  const [page, setPage] = useState(0);
  const [mode, setMode] = useState<ViewMode>('card');
  const [detail, setDetail] = useState<{ repo: Repository; opener: HTMLElement } | null>(null);
  const closeDetail = useCallback(() => setDetail(null), []);
  const root = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const resultCount = useRef<HTMLSpanElement>(null);
  const focusNewResults = useRef(false);
  const rangeId = useId();
  const revealFocus = useCallback((target: HTMLElement | null) => revealMarketFocus(target, root.current, toolbar.current), []);
  const index = useMemo(() => indexRepositories(repositories, topics), [repositories, topics]);
  const results = useMemo(() => filterRepositories(index, tag, query), [index, tag, query]);
  const activeTagLabel = tag.kind === 'tag' ? index.byTag.get(tag.key)?.label : tag.kind === 'untagged' ? '无标签' : undefined;
  const pages = Math.ceil(results.length / PAGE_SIZE);
  const offset = page * PAGE_SIZE;
  const visible = useMemo(() => results.slice(offset, offset + PAGE_SIZE), [results, offset]);
  const capture = useMarketLayout(mode, visible, '', root, grid, toolbar, active);
  useImperativeHandle(beforeHide, () => () => { capture(true); closeDetail(); });
  useLayoutEffect(() => {
    if (!active || !focusNewResults.current) return;
    focusNewResults.current = false;
    revealFocus(resultCount.current);
  }, [active, page, tag, revealFocus]);
  const movePage = (next: number) => {
    closeDetail();
    if (root.current) root.current.scrollTop = 0;
    setPage(next);
  };
  const updateQuery = (next: string) => {
    if (normalizeMarketQuery(next) !== normalizeMarketQuery(query)) movePage(0);
    setQuery(next);
  };
  const updateTag = (next: TagSelection) => {
    if (tag.kind === next.kind && (next.kind !== 'tag' || (tag.kind === 'tag' && tag.key === next.key))) return;
    movePage(0);
    setTag(next);
  };
  const pageTo = (next: number) => {
    focusNewResults.current = true;
    movePage(next);
  };

  return (
    <div className="s500-root s500-repo-root" ref={root}>
      <p className="s500-subtitle">
        {`GitHub Stars > 1000 的 ${noun}，共 ${countText(repositories.length)} 个，按 Star 排名排列。数据来源：${source}，更新时间：${dateFormat.format(new Date(updatedAt))}（北京时间）`}
      </p>
      <MarketToolbar active={active} toolbar={toolbar} search={search} label="搜索仓库，按名称或简介" query={query} mode={mode}
        onQuery={updateQuery} onMode={(next) => { if (next !== mode) { capture(); setMode(next); } }} />
      <RepositoryTagPicker active={active} index={index} selection={tag} onSelect={updateTag} revealFocus={revealFocus} />
      <div className="s500-results-summary">
        <span className="s500-count" ref={resultCount} tabIndex={-1} aria-live="polite" aria-atomic="true"
          aria-describedby={pages > 0 ? rangeId : undefined}>
          匹配 {countText(results.length)} 个 {noun}
        </span>
        {pages > 0 && (
          <span className="s500-count s500-page-range" id={rangeId}>
            {`第 ${page + 1} / ${pages} 页 · 第 ${countText(offset + 1)}–${countText(offset + visible.length)} 条`}
          </span>
        )}
        {activeTagLabel && (
          <button type="button" className="s500-clear-filter" aria-label={`移除主题标签：${activeTagLabel}`}
            onClick={() => { focusNewResults.current = true; updateTag(ALL_TAGS); }}>
            主题标签：{activeTagLabel} <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      <PageControls page={page} pages={pages} label="仓库结果顶部翻页" onPage={pageTo} />
      <div className="s500-grid" data-view={mode} ref={grid}>
        {visible.map((repo) => kind === 'skill' ? (
          <SkillRepositoryCard key={repo.id} repo={repo} onOpen={(opener) => setDetail({ repo, opener })} />
        ) : (
          <RepositoryBrowseCard key={repo.id} repo={repo} onOpen={(opener) => setDetail({ repo, opener })} />
        ))}
      </div>
      <PageControls page={page} pages={pages} label="仓库结果底部翻页" onPage={pageTo} />
      {results.length === 0 && (
        <EmptyState
          className="s500-empty"
          titleAs="p"
          title={`没有匹配的 ${noun}`}
          action={
              <button type="button" className="s500-clear-filter" onClick={() => {
                movePage(0);
                setQuery('');
                setTag(ALL_TAGS);
                search.current?.focus({ preventScroll: true });
              }}>清除搜索与筛选</button>
          }
        />
      )}
      {active && detail && (
        <MarketDialog entry={detail.repo} opener={detail.opener} fallback={resultCount} onClose={closeDetail}>
          <div className="s500-modal-meta">
            <StarCount stars={detail.repo.stars} exact />
            <SkillCount value={detail.repo.skillCount} />
          </div>
          <section className="s500-modal-section">
            <h4 className="s500-modal-label">简介</h4>
            <p className="s500-modal-desc">{descriptionOf(detail.repo)}</p>
          </section>
          <section className="s500-modal-section">
            <h4 className="s500-modal-label">GitHub 标签</h4>
            <RepoTags tags={detail.repo.tags} />
          </section>
          <div className="s500-modal-section">
            <ExternalLink href={repositoryHref(detail.repo)} name={detail.repo.name} showUrl />
          </div>
        </MarketDialog>
      )}
    </div>
  );
}
