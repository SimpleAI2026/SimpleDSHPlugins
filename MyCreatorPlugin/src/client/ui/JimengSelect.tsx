import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { sharedConsoleLocale } from '../i18n.ts';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  header?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
}

interface Props {
  label?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  width?: number;
  icon?: ReactNode;
  hideLabel?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  collapsibleGroups?: boolean;
}

interface Placement {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
}

const warnedDuplicates = new Set<string>();

function optionKey(item: SelectOption): string {
  return item.header ? (item.value || `hdr:${item.label}`) : item.value;
}

function filterSelectOptions(options: SelectOption[], query: string): SelectOption[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const out: SelectOption[] = [];
  let currentGroup: SelectOption | null = null;
  let groupPushed = false;
  for (const item of options) {
    if (item.header) {
      currentGroup = item;
      groupPushed = false;
      continue;
    }
    const haystack = `${item.label} ${item.description || ''} ${currentGroup?.label || ''}`.toLowerCase();
    if (!terms.every((term) => haystack.includes(term))) continue;
    if (currentGroup && !groupPushed) {
      out.push(currentGroup);
      groupPushed = true;
    }
    out.push(item);
  }
  return out;
}

function applyCollapsedGroups(options: SelectOption[], collapsed: Set<string>): SelectOption[] {
  const out: SelectOption[] = [];
  let groupCollapsed = false;
  for (const item of options) {
    if (item.header) {
      groupCollapsed = collapsed.has(optionKey(item));
      out.push(item);
      continue;
    }
    if (!groupCollapsed) out.push(item);
  }
  return out;
}

function buildNavigable(
  options: SelectOption[],
  query: string,
  collapsible: boolean,
  collapsed: Set<string>,
): SelectOption[] {
  const filtered = filterSelectOptions(options, query);
  const visible = collapsible ? applyCollapsedGroups(filtered, collapsed) : filtered;
  return visible.filter((item) => (item.header ? collapsible : !item.disabled));
}

/** 确定性去重：同 value 只保留首个，开发/测试环境告警一次 */
export function dedupeOptions(options: SelectOption[]): SelectOption[] {
  const seen = new Set<string>();
  const out: SelectOption[] = [];
  for (const item of options) {
    const key = optionKey(item);
    if (item.header) {
      if (seen.has(key)) continue;
    } else if (seen.has(key)) {
      const warnKey = `${item.value}`;
      if (!warnedDuplicates.has(warnKey)) {
        warnedDuplicates.add(warnKey);
        if (typeof process === 'undefined' || process.env?.NODE_ENV !== 'production') {
          console.warn(`[mycreator] duplicate option value "${item.value}" was dropped`);
        }
      }
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** 最近可裁剪边界：dialog → modal → mc-root → viewport */
function resolveBounds(anchor: HTMLElement): DOMRect | null {
  const dialog = anchor.closest('[role="dialog"]');
  if (dialog) return dialog.getBoundingClientRect();
  const modal = anchor.closest('.mc-modal');
  if (modal) return modal.getBoundingClientRect();
  const root = anchor.closest('.mc-root');
  if (root) return root.getBoundingClientRect();
  return null;
}

export function JimengSelect({
  label,
  value,
  options,
  onChange,
  placeholder = sharedConsoleLocale().t('selectPlaceholder'),
  searchable = false,
  searchPlaceholder = sharedConsoleLocale().t('selectSearch'),
  emptyText = sharedConsoleLocale().t('selectEmpty'),
  width = 240,
  icon,
  hideLabel = false,
  disabled = false,
  ariaLabel,
  id,
  collapsibleGroups = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [portalEl, setPortalEl] = useState<HTMLElement | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  const boxRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  // 重复 value 防御：去重后再派生所有视图，保证触发器/列表/提交同源
  const safeOptions = useMemo(() => dedupeOptions(options), [options]);

  const activeOption = useMemo(
    () => safeOptions.find((o) => !o.header && o.value === value),
    [safeOptions, value],
  );
  const isUnknown = value !== '' && !activeOption;

  const filteredOptions = useMemo(() => filterSelectOptions(safeOptions, query), [safeOptions, query]);
  const visibleOptions = useMemo(
    () => (collapsibleGroups ? applyCollapsedGroups(filteredOptions, collapsedGroups) : filteredOptions),
    [filteredOptions, collapsibleGroups, collapsedGroups],
  );
  const navigableItems = useMemo(
    () => visibleOptions.filter((item) => (item.header ? collapsibleGroups : !item.disabled)),
    [visibleOptions, collapsibleGroups],
  );
  const navIndexByValue = useMemo(() => {
    const map = new Map<string, number>();
    navigableItems.forEach((item, index) => {
      const key = optionKey(item);
      if (!map.has(key)) map.set(key, index);
    });
    return map;
  }, [navigableItems]);
  const activeNavIndex = activeIndex >= 0 && activeIndex < navigableItems.length ? activeIndex : 0;
  const activeNavItem = navigableItems[activeNavIndex] || null;
  const optionGroups = useMemo(() => {
    if (!collapsibleGroups) return null;
    const groups: Array<{ header: SelectOption | null; items: SelectOption[] }> = [];
    for (const item of visibleOptions) {
      if (item.header) {
        groups.push({ header: item, items: [] });
        continue;
      }
      const last = groups[groups.length - 1];
      if (last) last.items.push(item);
      else groups.push({ header: null, items: [item] });
    }
    return groups;
  }, [visibleOptions, collapsibleGroups]);

  const baseId = useMemo(() => id || `mc-sel-${Math.random().toString(36).slice(2, 9)}`, [id]);
  const listId = `${baseId}-listbox`;

  const computePlacement = (): Placement | null => {
    const anchor = anchorRef.current;
    if (!anchor) return null;
    const rect = anchor.getBoundingClientRect();
    const bounds = resolveBounds(anchor);
    const margin = 12;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const leftEdge = Math.max(margin, bounds?.left ?? 0);
    const rightEdge = Math.min(viewportWidth - margin, bounds?.right ?? viewportWidth);
    const topEdge = Math.max(margin, (bounds?.top ?? 0) + margin);
    const bottomEdge = Math.min(viewportHeight - margin, (bounds?.bottom ?? viewportHeight) - margin);
    const menuWidth = Math.min(Math.max(rect.width, width), Math.max(160, rightEdge - leftEdge));
    const gap = 6;
    const spaceAbove = Math.max(0, rect.top - topEdge - gap);
    const spaceBelow = Math.max(0, bottomEdge - rect.bottom - gap);
    const limit = Math.min(320, Math.max(140, (bottomEdge - topEdge) * 0.5));
    const upward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(limit, upward ? spaceAbove : spaceBelow);
    return {
      left: Math.max(leftEdge, Math.min(rect.left, rightEdge - menuWidth)),
      width: menuWidth,
      maxHeight: Math.max(120, maxHeight),
      ...(upward ? { bottom: viewportHeight - rect.top + gap } : { top: rect.bottom + gap }),
    };
  };

  const openMenu = () => {
    const next = computePlacement();
    // 挂到 .mc-root，避开 backdrop-filter 祖先成为 position: fixed 的包含块
    setPortalEl((anchorRef.current?.closest('.mc-root') as HTMLElement | null) ?? null);
    setPlacement(next);
    setQuery('');
    if (collapsibleGroups) setCollapsedGroups(new Set());
    const initialNav = buildNavigable(safeOptions, '', collapsibleGroups, new Set());
    const currentIdx = initialNav.findIndex((item) => !item.header && item.value === value);
    const firstSelectableIdx = initialNav.findIndex((item) => !item.header && !item.disabled);
    setActiveIndex(currentIdx >= 0 ? currentIdx : firstSelectableIdx >= 0 ? firstSelectableIdx : 0);
    setOpen(true);
  };

  const closeMenu = (restoreFocus = true) => {
    setOpen(false);
    setPlacement(null);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame?.(rafRef.current);
      rafRef.current = null;
    }
    if (restoreFocus) anchorRef.current?.focus({ preventScroll: true });
  };

  const choose = (option: SelectOption) => {
    if (option.disabled) return;
    setOpen(false);
    setPlacement(null);
    onChange(option.value);
    anchorRef.current?.focus({ preventScroll: true });
  };

  const toggleGroup = (header: SelectOption) => {
    const key = optionKey(header);
    const headerIndex = navIndexByValue.get(key);
    if (headerIndex !== undefined) setActiveIndex(headerIndex);
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  useEffect(() => {
    if (navigableItems.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0);
      return;
    }
    if (activeIndex < 0 || activeIndex >= navigableItems.length) setActiveIndex(0);
  }, [navigableItems.length, activeIndex]);

  // 打开时：焦点、外部点击、滚动重算、窗口变化、键盘
  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (e: Event) => {
      const target = e.target as Node;
      if (boxRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
      setPlacement(null);
    };

    const scheduleReposition = () => {
      if (rafRef.current !== null) window.cancelAnimationFrame?.(rafRef.current);
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        if (anchorRef.current) setPlacement(computePlacement());
      });
    };

    const onScroll = (e: Event) => {
      const target = e.target as Node;
      if (listRef.current?.contains(target) || boxRef.current?.contains(target)) return;
      scheduleReposition();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // While an input method is composing, Enter and Escape belong to it.
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }
      if (e.key === 'Tab') {
        setOpen(false);
        setPlacement(null);
        return;
      }
      if (e.key === 'Enter') {
        const focused = document.activeElement;
        const inPopoverList = focused instanceof Node && Boolean(listRef.current?.contains(focused));
        if (focused === anchorRef.current || focused === searchRef.current || inPopoverList) {
          e.preventDefault();
          const item = navigableItems[activeNavIndex];
          if (item?.header) toggleGroup(item);
          else if (item) choose(item);
        }
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) return;
      e.preventDefault();
      if (navigableItems.length === 0) return;
      const currentIdx = activeIndex >= 0 && activeIndex < navigableItems.length ? activeIndex : -1;
      let nextIdx = currentIdx;
      if (e.key === 'ArrowDown') nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % navigableItems.length;
      else if (e.key === 'ArrowUp') nextIdx = currentIdx < 0 ? navigableItems.length - 1 : (currentIdx - 1 + navigableItems.length) % navigableItems.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = navigableItems.length - 1;
      else if (e.key === 'PageDown') nextIdx = Math.min(navigableItems.length - 1, currentIdx + 5);
      else if (e.key === 'PageUp') nextIdx = Math.max(0, currentIdx - 5);
      setActiveIndex(nextIdx);
      const itemEl = document.getElementById(`${baseId}-item-${nextIdx}`);
      itemEl?.scrollIntoView?.({ block: 'nearest' });
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('keydown', onKeyDown);
      if (rafRef.current !== null) window.cancelAnimationFrame?.(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, navigableItems, activeIndex, baseId]);

  useEffect(() => {
    if (!open || !placement) return;
    (searchable ? searchRef.current : anchorRef.current)?.focus({ preventScroll: true });
    const itemEl = document.getElementById(`${baseId}-item-${activeNavIndex}`);
    itemEl?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, placement, searchable, activeNavIndex]);

  const toggleMenu = () => {
    if (disabled) return;
    if (open) {
      closeMenu(false);
      return;
    }
    openMenu();
  };

  const renderOption = (item: SelectOption) => {
    const optionIndex = navIndexByValue.get(optionKey(item));
    return (
      <button
        key={item.value}
        id={optionIndex !== undefined ? `${baseId}-item-${optionIndex}` : undefined}
        type="button"
        role="option"
        aria-selected={item.value === value}
        aria-checked={item.value === value}
        disabled={item.disabled}
        className={`mc-popover-item${item.value === value ? ' active' : ''}`}
        onMouseEnter={() => {
          if (optionIndex !== undefined) setActiveIndex(optionIndex);
        }}
        onClick={() => choose(item)}
      >
        {item.icon ? <span className="mc-select-icon">{item.icon}</span> : null}
        <span className="mc-popover-item-text">
          <span>{item.label}</span>
          {item.description ? <small>{item.description}</small> : null}
        </span>
        {item.value === value ? (
          <svg className="mc-popover-check" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </button>
    );
  };

  const popover = open && placement ? (
    <div
      className="mc-popover"
      role="presentation"
      style={{
        position: 'fixed',
        left: `${placement.left}px`,
        width: `${placement.width}px`,
        maxHeight: `${placement.maxHeight}px`,
        ...(placement.top !== undefined ? { top: `${placement.top}px` } : {}),
        ...(placement.bottom !== undefined ? { bottom: `${placement.bottom}px` } : {}),
      }}
    >
      {searchable ? (
        <div className="mc-popover-search">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            onChange={(e) => {
              const nextQuery = e.target.value;
              setQuery(nextQuery);
              if (collapsibleGroups) setCollapsedGroups(new Set());
              const nextNav = buildNavigable(safeOptions, nextQuery, collapsibleGroups, new Set());
              const firstSelectableIdx = nextNav.findIndex((item) => !item.header && !item.disabled);
              setActiveIndex(firstSelectableIdx >= 0 ? firstSelectableIdx : 0);
            }}
          />
        </div>
      ) : null}

      <div
        className="mc-popover-list"
        id={listId}
        ref={listRef}
        role="listbox"
        aria-label={ariaLabel || label || placeholder}
        aria-activedescendant={activeNavItem ? `${baseId}-item-${activeNavIndex}` : undefined}
      >
        {visibleOptions.length === 0 ? (
          <div className="mc-popover-empty">{emptyText}</div>
        ) : collapsibleGroups && optionGroups ? (
          optionGroups.map((group, groupIndex) => {
            const header = group.header;
            if (!header) return group.items.map(renderOption);
            const headerKey = optionKey(header);
            const collapsed = collapsedGroups.has(headerKey);
            const headerIndex = navIndexByValue.get(headerKey);
            const headerId = headerIndex !== undefined
              ? `${baseId}-item-${headerIndex}`
              : `${baseId}-group-${groupIndex}-head`;
            const bodyId = `${baseId}-group-${groupIndex}-body`;
            return (
              <div className="mc-popover-group" key={headerKey}>
                <button
                  type="button"
                  id={headerId}
                  className={`mc-popover-head mc-popover-head--collapsible${headerIndex !== undefined && headerIndex === activeNavIndex ? ' active' : ''}`}
                  aria-expanded={!collapsed}
                  aria-controls={bodyId}
                  onMouseEnter={() => {
                    if (headerIndex !== undefined) setActiveIndex(headerIndex);
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    toggleGroup(header);
                  }}
                >
                  <svg className="mc-popover-head-chevron" viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M6 3l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span>{header.label}</span>
                </button>
                <div id={bodyId} role="group" aria-labelledby={headerId} className="mc-popover-group-body">
                  {group.items.map(renderOption)}
                </div>
              </div>
            );
          })
        ) : (
          visibleOptions.map((item) => {
            if (item.header) {
              return (
                <div key={optionKey(item)} className="mc-popover-head" role="presentation">
                  {item.label}
                </div>
              );
            }
            return renderOption(item);
          })
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="mc-select-wrap" ref={boxRef}>
      <button
        type="button"
        id={baseId}
        ref={anchorRef}
        disabled={disabled}
        className={`mc-select-trigger${open ? ' open' : ''}${isUnknown ? ' mc-select-trigger--unknown' : ''}`}
        aria-label={ariaLabel || `${label || ''} ${activeOption?.label || value || placeholder}`.trim()}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={isUnknown ? value : undefined}
        onClick={toggleMenu}
      >
        {icon || activeOption?.icon ? <span className="mc-select-icon">{icon || activeOption?.icon}</span> : null}
        {label && !hideLabel ? <span className="mc-select-label">{label}</span> : null}
        <span className="mc-select-value">{activeOption?.label || value || placeholder}</span>
        <svg className="mc-select-chevron" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {popover ? (portalEl ? createPortal(popover, portalEl) : popover) : null}
    </div>
  );
}
