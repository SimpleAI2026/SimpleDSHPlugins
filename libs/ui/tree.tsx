import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './icons.tsx';

export interface TreeItem {
  id: string;
  label: string;
  /** 有 children（即使为空）即为分支。 */
  children?: TreeItem[];
  icon?: ReactNode;
  meta?: ReactNode;
  title?: string;
  disabled?: boolean;
}

export interface TreeProps {
  items: TreeItem[];
  label: string;
  expanded: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSelect: (item: TreeItem) => void;
  selectedId?: string;
  /** 分支点名称即选中（如标签），展开只由箭头控制。 */
  selectableBranches?: boolean;
  /** 行尾操作按钮。 */
  actions?: (item: TreeItem) => ReactNode;
  /** 启用固定行距虚拟窗口（默认 true，行数超过阈值且视口高 >0 时生效）。 */
  virtualize?: boolean;
  /** 行高像素，默认 28（与 .dshx-tree-row 一致）。 */
  rowHeight?: number;
  /** 可见展开行数超过该值才启用窗口化，默认 80。 */
  virtualThreshold?: number;
  /** 可选显式视口高度；传入时树根自身作为滚动容器（便于固定高容器与测试）。 */
  viewportHeight?: number;
}

interface Row {
  item: TreeItem;
  depth: number;
  parent?: string;
}

function flatten(items: TreeItem[], expanded: ReadonlySet<string>, depth = 0, parent?: string, out: Row[] = []): Row[] {
  for (const item of items) {
    out.push({ item, depth, parent });
    if (item.children && expanded.has(item.id)) flatten(item.children, expanded, depth + 1, item.id, out);
  }
  return out;
}

const OVERSCAN = 12;

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement ?? null;
  while (p && p !== document.body && p !== document.documentElement) {
    const oy = window.getComputedStyle(p).overflowY;
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return p;
    p = p.parentElement;
  }
  return null;
}

/** 可折叠树：方向键移动与展开，回车选择；大行数下仅挂载可视窗口内的树行。 */
export function Tree({
  items,
  label,
  expanded,
  onToggle,
  onSelect,
  selectedId,
  selectableBranches = false,
  actions,
  virtualize = true,
  rowHeight = 28,
  virtualThreshold = 80,
  viewportHeight,
}: TreeProps) {
  const rows = useMemo(() => flatten(items, expanded), [items, expanded]);
  const indexById = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r, i) => m.set(r.item.id, i));
    return m;
  }, [rows]);

  const [focused, setFocused] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const pendingFocusRef = useRef<string | null>(null);

  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [scrollState, setScrollState] = useState({ scrollTop: 0, offsetInScroll: 0, measuredHeight: 0 });

  const measure = useCallback((target: HTMLElement, explicit: boolean) => {
    const isSelf = target === rootRef.current;
    let offsetInScroll = 0;
    if (!isSelf && rootRef.current) {
      const r = rootRef.current.getBoundingClientRect();
      const s = target.getBoundingClientRect();
      offsetInScroll = r.top - s.top + target.scrollTop;
    }
    const measuredHeight = explicit ? 0 : target.clientHeight;
    setScrollState({ scrollTop: target.scrollTop, offsetInScroll, measuredHeight });
  }, []);

  useLayoutEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl) return;
    const target = viewportHeight !== undefined ? rootEl : (findScrollParent(rootEl) ?? rootEl);
    setScroller(target);
  }, [viewportHeight]);

  useEffect(() => {
    const target = scroller;
    if (!target) return;
    const explicit = viewportHeight !== undefined;
    measure(target, explicit);

    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      const run = () => { raf = 0; measure(target, explicit); };
      if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(run);
      else run();
    };
    const onResize = () => measure(target, explicit);
    target.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(target);
    return () => {
      target.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    };
  }, [scroller, viewportHeight, measure]);

  const effHeight = viewportHeight ?? scrollState.measuredHeight;
  const windowed = Boolean(virtualize && effHeight > 0 && rows.length > virtualThreshold);
  const pitch = rowHeight + 1;

  const relScrollTop = scroller === rootRef.current
    ? scrollState.scrollTop
    : scrollState.scrollTop - scrollState.offsetInScroll;

  const startIndex = windowed ? Math.max(0, Math.floor(relScrollTop / pitch) - OVERSCAN) : 0;
  const endIndex = windowed ? Math.min(rows.length, Math.ceil((relScrollTop + effHeight) / pitch) + OVERSCAN) : rows.length;

  const sliceRows = useMemo(() => {
    const out: Array<{ row: Row; index: number }> = [];
    for (let i = startIndex; i < endIndex; i++) out.push({ row: rows[i]!, index: i });
    return out;
  }, [rows, startIndex, endIndex]);

  useLayoutEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const el = refs.current.get(pending);
    if (el) {
      pendingFocusRef.current = null;
      el.focus();
    }
  });

  const ensureVisible = (index: number) => {
    const target = scroller ?? rootRef.current;
    if (!windowed || !target) return;
    const baseOffset = target === rootRef.current ? 0 : scrollState.offsetInScroll;
    const viewTop = scrollState.scrollTop - baseOffset;
    const viewBottom = viewTop + effHeight;
    const rowTop = index * pitch;
    const rowBottom = rowTop + rowHeight;
    if (rowTop < viewTop) {
      target.scrollTop = Math.max(0, baseOffset + rowTop);
    } else if (rowBottom > viewBottom) {
      target.scrollTop = Math.max(0, baseOffset + rowBottom - effHeight);
    }
    measure(target, viewportHeight !== undefined);
  };

  const move = (id: string | undefined) => {
    if (id === undefined) return;
    setFocused(id);
    const idx = indexById.get(id);
    if (idx !== undefined) ensureVisible(idx);
    const el = refs.current.get(id);
    if (el) {
      pendingFocusRef.current = null;
      el.focus();
    } else {
      pendingFocusRef.current = id;
    }
  };

  const activate = (item: TreeItem) => {
    if (item.disabled) return;
    if (item.children && !selectableBranches) onToggle(item.id);
    else onSelect(item);
  };

  const onKeyDown = (event: KeyboardEvent, row: Row, index: number) => {
    if (event.target !== event.currentTarget) return;
    const { item } = row;
    const open = expanded.has(item.id);
    if (event.key === 'ArrowDown') move(rows[index + 1]?.item.id);
    else if (event.key === 'ArrowUp') move(rows[index - 1]?.item.id);
    else if (event.key === 'ArrowRight' && item.children) {
      if (open) move(item.children[0]?.id);
      else onToggle(item.id);
    } else if (event.key === 'ArrowLeft') {
      if (item.children && open) onToggle(item.id);
      else move(row.parent);
    } else if (event.key === 'Enter' || event.key === ' ') activate(item);
    else return;
    event.preventDefault();
  };

  const tabStop = rows.some((r) => r.item.id === focused) ? focused : rows.some((r) => r.item.id === selectedId) ? selectedId : rows[0]?.item.id;

  const renderRow = (row: Row, index: number) => {
    const { item, depth } = row;
    const branch = Boolean(item.children);
    const style = windowed
      ? { position: 'absolute' as const, top: index * pitch, left: 0, right: 0, height: rowHeight, paddingLeft: 4 + depth * 14 }
      : { paddingLeft: 4 + depth * 14 };
    return (
      <div
        key={item.id}
        ref={(node) => { if (node) refs.current.set(item.id, node); else refs.current.delete(item.id); }}
        role="treeitem"
        aria-level={depth + 1}
        aria-setsize={windowed ? rows.length : undefined}
        aria-posinset={windowed ? index + 1 : undefined}
        aria-expanded={branch ? expanded.has(item.id) : undefined}
        aria-selected={item.id === selectedId}
        aria-disabled={item.disabled || undefined}
        tabIndex={item.id === tabStop ? 0 : -1}
        className="dshx-tree-row"
        style={style}
        title={item.title}
        onFocus={() => setFocused((prev) => (prev === item.id ? prev : item.id))}
        onClick={() => activate(item)}
        onKeyDown={(event) => onKeyDown(event, row, index)}
      >
        <span
          className="dshx-tree-twisty"
          onClick={branch ? (event) => { event.stopPropagation(); onToggle(item.id); } : undefined}
        >
          {branch ? <Icon name={expanded.has(item.id) ? 'chevron-down' : 'chevron-right'} size={12} /> : null}
        </span>
        {item.icon}
        <span className="dshx-tree-label">{item.label}</span>
        {item.meta !== undefined ? <span className="dshx-tree-meta">{item.meta}</span> : null}
        {actions ? <span className="dshx-tree-actions" onClick={(event) => event.stopPropagation()}>{actions(item)}</span> : null}
      </div>
    );
  };

  const rootStyle = viewportHeight !== undefined
    ? ({ height: viewportHeight, overflowY: 'auto' } as const)
    : undefined;

  return (
    <div ref={rootRef} role="tree" aria-label={label} className="dshx-tree" style={rootStyle}>
      {windowed ? (
        <div style={{ position: 'relative', height: Math.max(0, rows.length * pitch - 1), width: '100%' }}>
          {sliceRows.map(({ row, index }) => renderRow(row, index))}
        </div>
      ) : (
        rows.map((row, index) => renderRow(row, index))
      )}
    </div>
  );
}
