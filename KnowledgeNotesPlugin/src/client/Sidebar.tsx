import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import { Button } from '../../../libs/ui/controls.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import { Tree, type TreeItem } from '../../../libs/ui/tree.tsx';
import type { SearchHit, TreeNode } from '../shared/contracts.ts';
import { callKb } from './api.ts';
import { NoteIcon } from './icons.tsx';
import { ancestorsOf, baseName, flattenFolders, type TagNode } from './model.ts';
import type { Notes } from './use-notes.ts';

export type SidebarTab = 'files' | 'search' | 'tags' | 'bookmarks' | 'overview' | 'trash';

export const SIDEBAR_TITLE: Record<SidebarTab, string> = {
  files: '目录',
  search: '搜索',
  tags: '标签',
  bookmarks: '收藏',
  overview: '概览',
  trash: '回收站',
};

export interface SidebarProps {
  notes: Notes;
  tab: SidebarTab;
  searchQuery: string;
  onSearchQuery: (query: string) => void;
  searchTag: string;
  onSearchTag: (tag: string) => void;
  onOpen: (path: string) => void;
  onNewNote: (folder: string) => void;
  onNewFolder: (folder: string) => void;
  onMove: (path: string) => void;
  onRestore: (trashId: string) => void;
  onError: (cause: unknown) => void;
  isBusy: (key: string) => boolean;
}

const EXPANDED_STORAGE_KEY = 'kb.expanded';

function readExpandedStorage(): Record<string, string[]> {
  try {
    const raw = window.localStorage.getItem(EXPANDED_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function treeNodeToItem(node: TreeNode): TreeItem {
  return {
    id: node.path,
    label: node.kind === 'folder' ? node.name : node.name.replace(/\.md$/i, ''),
    title: node.reason ?? node.path,
    disabled: node.kind === 'abnormal',
    icon: node.kind === 'abnormal' ? <Icon name="warning" size={14} /> : undefined,
    children: node.kind === 'folder' ? (node.children ?? []).map(treeNodeToItem) : undefined,
  };
}

function Files({ notes, onOpen, onNewNote, onNewFolder, onMove }: SidebarProps) {
  const [expandedByVault, setExpandedState] = useState<Record<string, string[]>>(readExpandedStorage);
  const pendingExpandedRef = useRef<Record<string, string[]> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushExpanded = useCallback(() => {
    if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
    const val = pendingExpandedRef.current;
    pendingExpandedRef.current = null;
    if (val === null) return;
    try { window.localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(val)); } catch {}
  }, []);
  useEffect(() => () => flushExpanded(), [flushExpanded]);
  const expandedRef = useRef(expandedByVault);
  expandedRef.current = expandedByVault;
  const setExpandedByVault = useCallback((next: SetStateAction<Record<string, string[]>>) => {
    const prev = expandedRef.current;
    const resolved = typeof next === 'function' ? (next as (p: Record<string, string[]>) => Record<string, string[]>)(prev) : next;
    expandedRef.current = resolved;
    setExpandedState(resolved);
    pendingExpandedRef.current = resolved;
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { timerRef.current = null; flushExpanded(); }, 150);
  }, [flushExpanded]);
  const vaultId = notes.vaultId ?? '';
  const expanded = useMemo(() => new Set(expandedByVault[vaultId] ?? []), [expandedByVault, vaultId]);
  const setExpanded = (next: Set<string>) => setExpandedByVault((all) => ({ ...all, [vaultId]: [...next] }));
  const current = notes.note?.path;

  // 打开笔记时展开它所在的文件夹。
  useEffect(() => {
    if (!current) return;
    setExpandedByVault((all) => {
      const have = new Set(all[vaultId] ?? []);
      const missing = ancestorsOf(current).filter((p) => !have.has(p));
      return missing.length ? { ...all, [vaultId]: [...have, ...missing] } : all;
    });
  }, [current, vaultId, setExpandedByVault]);

  const items = useMemo(() => notes.data.tree.map(treeNodeToItem), [notes.data.tree]);
  const folders = useMemo(() => flattenFolders(notes.data.tree), [notes.data.tree]);

  return (
    <>
      <div className="kb-side-actions">
        <Button variant="icon" size="sm" aria-label="新建笔记" title="新建笔记" onClick={() => onNewNote('')}><NoteIcon name="file-plus" /></Button>
        <Button variant="icon" size="sm" aria-label="新建文件夹" title="新建文件夹" onClick={() => onNewFolder('')}><NoteIcon name="folder-plus" /></Button>
        <Button variant="icon" size="sm" aria-label="全部展开或折叠" title="全部展开 / 折叠" onClick={() => setExpanded(new Set(expanded.size ? [] : folders))}><NoteIcon name="collapse" /></Button>
      </div>
      {items.length === 0 ? <div className="kb-hint">这个知识库还没有笔记</div> : (
        <Tree
          label="目录"
          items={items}
          expanded={expanded}
          selectedId={current}
          onToggle={(id) => {
            const next = new Set(expanded);
            if (!next.delete(id)) next.add(id);
            setExpanded(next);
          }}
          onSelect={(item) => onOpen(item.id)}
          actions={(item) => item.disabled ? null : item.children ? (
            <>
              <button type="button" className="kb-mini" aria-label={`在 ${item.label} 中新建笔记`} title="在此新建笔记" onClick={() => onNewNote(item.id)}><NoteIcon name="file-plus" size={13} /></button>
              <button type="button" className="kb-mini" aria-label={`在 ${item.label} 中新建文件夹`} title="在此新建文件夹" onClick={() => onNewFolder(item.id)}><NoteIcon name="folder-plus" size={13} /></button>
            </>
          ) : (
            <button type="button" className="kb-mini" aria-label={`移动 ${item.label}`} title="移动到…" onClick={() => onMove(item.id)}><NoteIcon name="move" size={13} /></button>
          )}
        />
      )}
    </>
  );
}

function Search({ notes, searchQuery, onSearchQuery, searchTag, onSearchTag, onOpen, onError }: SidebarProps) {
  const [hits, setHits] = useState<SearchHit[]>([]);
  const { vaultId } = notes;
  // 知识库内容变化后结果要跟着刷新。
  const version = notes.data.graph;

  useEffect(() => {
    if (!vaultId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      callKb<SearchHit[]>('note.search', { query: searchQuery, tags: searchTag ? [searchTag] : undefined, limit: 50 }, { vaultId, signal: controller.signal })
        .then((response) => setHits(response.result))
        .catch((cause) => { if (!controller.signal.aborted) onError(cause); });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [vaultId, searchQuery, searchTag, version, onError]);

  return (
    <div className="kb-stack">
      <input className="dshx-input" type="search" aria-label="全文搜索" placeholder="全文搜索…" autoFocus value={searchQuery} onChange={(e) => onSearchQuery(e.target.value)} />
      {searchTag && (
        <button type="button" className="kb-tag" onClick={() => onSearchTag('')} aria-label={`清除标签过滤 ${searchTag}`}>
          #{searchTag} <Icon name="close" size={12} />
        </button>
      )}
      <div className="kb-hint" role="status">{hits.length ? `${hits.length} 条结果` : '没有匹配的笔记'}</div>
      {hits.map((hit) => (
        <button key={hit.path} type="button" className="kb-card" onClick={() => onOpen(hit.path)}>
          <span className="kb-card-title">{hit.title}</span>
          <span className="kb-card-meta">{hit.path}{hit.line ? `:${hit.line}` : ''}</span>
          {hit.excerpt && <span className="kb-card-excerpt">{hit.excerpt}</span>}
        </button>
      ))}
    </div>
  );
}

function Tags({ notes, searchTag, onSearchTag }: SidebarProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const tags = notes.data.tagTree ?? [];
  const { items, expanded } = useMemo(() => {
    const exp = new Set<string>();
    const toItem = (tag: TagNode): TreeItem => {
      if (!collapsed.has(tag.id)) exp.add(tag.id);
      return { id: tag.id, label: tag.label, meta: tag.count, title: `#${tag.id}`, icon: <NoteIcon name="tag" size={13} />, children: tag.children?.map(toItem) };
    };
    return { items: tags.map(toItem), expanded: exp };
  }, [tags, collapsed]);
  if (!items.length) return <div className="kb-hint">{notes.data.tagTree ? '还没有标签。在正文写 #标签，或在 front matter 里写 tags。' : '正在加载标签…'}</div>;
  return (
    <Tree
      label="标签"
      items={items}
      expanded={expanded}
      selectableBranches
      selectedId={searchTag}
      onToggle={(id) => setCollapsed((previous) => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
      })}
      onSelect={(item) => onSearchTag(item.id)}
    />
  );
}

function Bookmarks({ notes, onOpen }: SidebarProps) {
  if (!notes.bookmarks.length) return <div className="kb-hint">打开笔记后点书签图标即可收藏。</div>;
  return (
    <div>
      {notes.bookmarks.map((path) => (
        <div key={path} className="kb-bookmark">
          <button type="button" className={`kb-row ${notes.note?.path === path ? 'active' : ''}`} title={path} onClick={() => onOpen(path)}>
            <NoteIcon name="bookmark" size={14} /><span className="kb-row-name">{baseName(path)}</span>
          </button>
          <button type="button" className="kb-mini" aria-label={`取消收藏 ${baseName(path)}`} title="取消收藏" onClick={() => void notes.setBookmarks(notes.bookmarks.filter((p) => p !== path))}>
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

function Overview({ notes, onOpen }: SidebarProps) {
  const overview = notes.data.overview;
  if (!overview) return <div className="kb-hint">正在统计…</div>;
  return (
    <div className="kb-stack">
      <div className="kb-stats">
        <div className="kb-stat"><strong>{overview.noteCount}</strong><span>笔记</span></div>
        <div className="kb-stat"><strong>{overview.linkCount}</strong><span>链接</span></div>
        <div className="kb-stat"><strong>{overview.tagCount}</strong><span>标签</span></div>
      </div>
      <h4 className="kb-section-title">孤立笔记 {overview.orphanNotes.length}</h4>
      <div>
        {overview.orphanNotes.slice(0, 100).map((o) => (
          <button key={o.path} type="button" className="kb-row" title={o.path} onClick={() => onOpen(o.path)}>
            <Icon name="file" /><span className="kb-row-name">{o.title}</span>
          </button>
        ))}
      </div>
      <h4 className="kb-section-title">失效链接 {overview.brokenLinks.length}</h4>
      <div>
        {overview.brokenLinks.slice(0, 100).map((b, i) => (
          <button key={`${b.sourcePath}-${b.line}-${i}`} type="button" className="kb-row" title={`${b.sourcePath}:${b.line}`} onClick={() => onOpen(b.sourcePath)}>
            <Icon name="warning" /><span className="kb-row-name">{b.sourceTitle} → {b.target}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Trash({ notes, onRestore, isBusy }: SidebarProps) {
  return (
    <div className="kb-stack">
      <div className="kb-hint">回收目录：.foam/trash/（不自动清空）</div>
      {notes.data.trash.length === 0 && <div className="kb-hint">回收站为空</div>}
      {notes.data.trash.map((item) => (
        <div key={item.id} className="kb-card kb-card-static">
          <span className="kb-card-title">{item.originalPath}</span>
          <span className="kb-card-meta">{new Date(item.deletedAt).toLocaleString()}</span>
          <Button size="sm" busy={isBusy(`restore:${item.id}`)} onClick={() => onRestore(item.id)}>
            <Icon name="restore" size={13} />恢复
          </Button>
        </div>
      ))}
    </div>
  );
}

const VIEWS = { files: Files, search: Search, tags: Tags, bookmarks: Bookmarks, overview: Overview, trash: Trash };

export function SidebarContent(props: SidebarProps) {
  const View = VIEWS[props.tab];
  return <View {...props} />;
}
