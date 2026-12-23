import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ALL_TAGS, searchTagOptions, UNTAGGED_REPOS, type RepositoryIndex, type TagOption, type TagSelection } from './repositoryFilter.ts';

const QUICK_TAGS = 20;
const TAGS_PER_GROUP = 24;
const count = (value: number) => value.toLocaleString('en-US');

export function RepositoryTagPicker({ active, index, selection, onSelect, revealFocus }: {
  active: boolean;
  index: RepositoryIndex;
  selection: TagSelection;
  onSelect: (value: TagSelection) => void;
  revealFocus: (target: HTMLElement | null) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const firstTag = useRef<HTMLButtonElement>(null);
  const focusAfterToggle = useRef(false);
  const focusNewGroup = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(0);
  const matches = useMemo(() => searchTagOptions(index, query), [index, query]);
  const groups = Math.ceil(matches.length / TAGS_PER_GROUP);
  const shown = matches.slice(group * TAGS_PER_GROUP, (group + 1) * TAGS_PER_GROUP);

  useLayoutEffect(() => {
    if (!focusAfterToggle.current) return;
    focusAfterToggle.current = false;
    // Layout changes before the disclosure button's new position can be measured.
    if (active) revealFocus(expanded ? search.current : trigger.current);
  }, [active, expanded, revealFocus]);

  useLayoutEffect(() => {
    if (!active || !focusNewGroup.current) return;
    focusNewGroup.current = false;
    revealFocus(firstTag.current);
  }, [active, group, revealFocus]);

  const togglePicker = (next: boolean) => {
    focusAfterToggle.current = true;
    setExpanded(next);
  };
  const choose = (value: TagSelection, from: HTMLButtonElement) => {
    onSelect(value);
    if (expanded) togglePicker(false);
    else revealFocus(from);
  };
  const changeGroup = (next: number) => {
    focusNewGroup.current = true;
    setGroup(next);
  };
  const options = (tags: readonly TagOption[]) => (
    <>
      <button type="button" className="s500-chip" aria-pressed={selection.kind === 'all'}
        onClick={(event) => choose(ALL_TAGS, event.currentTarget)}>全部（{count(index.repositories.length)}）</button>
      <button type="button" className="s500-chip" aria-pressed={selection.kind === 'untagged'}
        onClick={(event) => choose(UNTAGGED_REPOS, event.currentTarget)}>无标签（{count(index.untagged.length)}）</button>
      {tags.map(({ key, label, count: total }, i) => (
        <button key={key} ref={expanded && i === 0 ? firstTag : undefined} type="button" className="s500-chip" data-topic={key}
          aria-pressed={selection.kind === 'tag' && selection.key === key}
          onClick={(event) => choose({ kind: 'tag', key }, event.currentTarget)}>{label}（{count(total)}）</button>
      ))}
    </>
  );

  return (
    <div className="s500-tag-filter" onKeyDown={(event) => {
      if (expanded && active && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        togglePicker(false);
      }
    }}>
      {!expanded && <p className="s500-filter-note">主题标签 · 共 {count(index.tags.length)} 个，在「更多」中搜索；括号内为仓库数</p>}
      <div className="s500-filter-options" role={expanded ? undefined : 'group'} aria-label={expanded ? undefined : '主题标签快捷筛选'}>
        {!expanded && options(index.tags.slice(0, QUICK_TAGS))}
        <button ref={trigger} type="button" className="s500-tag-trigger s500-chip" aria-controls={id} aria-expanded={expanded}
          aria-label={expanded ? '收起主题标签' : '更多主题标签：搜索或浏览'}
          onClick={() => togglePicker(!expanded)}>
          {expanded ? '收起' : '更多'}
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d={expanded ? 'm2 8 4-4 4 4' : 'm2 4 4 4 4-4'} />
          </svg>
        </button>
      </div>
      <div id={id} hidden={!expanded} className="s500-tag-picker">
        {expanded && (
          <>
            <input ref={search} type="search" className="s500-search s500-tag-search" aria-label="搜索主题标签"
              placeholder="搜索主题标签或别名…" value={query}
              onChange={(event) => { setQuery(event.currentTarget.value); setGroup(0); }} />
            <p className="s500-filter-note">括号内为榜单中归入该主题的仓库数</p>
            <div className="s500-filter-options" role="group" aria-label="主题标签选项">
              {options(shown)}
            </div>
            <div className="s500-page-controls">
              <span className="s500-count" aria-live="polite" aria-atomic="true">
                {groups ? `匹配 ${count(matches.length)} 个主题标签 · 第 ${group + 1} / ${groups} 组` : '没有匹配的主题标签'}
              </span>
              {groups > 1 && (
                <>
                  <button type="button" className="s500-clear-filter" disabled={group === 0} onClick={() => changeGroup(group - 1)}>上一组标签</button>
                  <button type="button" className="s500-clear-filter" disabled={group + 1 >= groups} onClick={() => changeGroup(group + 1)}>下一组标签</button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
