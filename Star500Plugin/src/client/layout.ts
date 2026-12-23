import { useLayoutEffect, useRef, type RefObject } from 'react';

export const CARD_MIN_WIDTH = 280;
export const CARD_GAP = 12;

export function columnCount(width: number): number {
  return Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN_WIDTH + CARD_GAP)));
}

/** Top edges stay in rank order; ties run left to right. DOM order never changes. */
export function masonryPositions(heights: readonly number[], columns: number, width: number) {
  const bottoms = Array<number>(columns).fill(0);
  const items = heights.map((height) => {
    let column = 0;
    for (let i = 1; i < columns; i++) if (bottoms[i]! < bottoms[column]!) column = i;
    const top = bottoms[column]!;
    bottoms[column] = top + height + CARD_GAP;
    return { left: column * (width + CARD_GAP), top };
  });
  return { items, height: Math.max(0, ...bottoms) - (items.length ? CARD_GAP : 0) };
}

type Anchor = { id?: string; offset: number } | { scrollTop: number };

function readingTop(root: HTMLElement, toolbar: HTMLElement | null): number {
  return Math.max(root.getBoundingClientRect().top + root.clientTop, toolbar?.getBoundingClientRect().bottom ?? -Infinity);
}

/** Reveal the focused control inside this market, without scrolling the host shell. */
export function revealMarketFocus(target: HTMLElement | null, root: HTMLElement | null, toolbar: HTMLElement | null) {
  if (!target) return;
  target.focus({ preventScroll: true });
  if (!root) return;
  const top = readingTop(root, toolbar);
  const bottom = root.getBoundingClientRect().top + root.clientTop + root.clientHeight;
  const rect = target.getBoundingClientRect();
  if (rect.top < top || rect.bottom > bottom) {
    root.scrollTop = Math.max(0, Math.min(root.scrollHeight - root.clientHeight, root.scrollTop + rect.top - top - 4));
  }
}

function setProperty(element: HTMLElement, name: string, value: string) {
  if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
}

export function useMarketLayout(
  mode: 'card' | 'list', results: readonly unknown[], filterTab: string,
  root: RefObject<HTMLDivElement | null>, grid: RefObject<HTMLDivElement | null>,
  toolbar: RefObject<HTMLDivElement | null>,
  active = true,
) {
  const anchor = useRef<Anchor | undefined>(undefined);
  const capture = (beforeHide = false) => {
    const host = root.current;
    const content = grid.current;
    if (!active || !host || !content) return;
    const top = readingTop(host, toolbar.current);
    // Leave an unscrolled toolbar/header at its original position.
    if (content.getBoundingClientRect().top > top || host.scrollTop === 0) {
      if (beforeHide) anchor.current = { scrollTop: host.scrollTop };
      return;
    }
    const item = Array.from(content.children).find((el) => {
      const rect = el.getBoundingClientRect();
      return rect.bottom > top && rect.bottom - top >= Math.min(rect.height, 24);
    }) as HTMLElement | undefined;
    anchor.current = !item && beforeHide ? { scrollTop: host.scrollTop } :
      { id: item?.dataset.pluginId, offset: item ? item.getBoundingClientRect().top - top : 0 };
  };

  useLayoutEffect(() => {
    const host = root.current;
    const content = grid.current;
    if (!active || !host || !content) return;
    const cards = Array.from(content.children) as HTMLElement[];
    const view = content.ownerDocument.defaultView;
    const clear = () => {
      delete content.dataset.masonry;
      content.style.removeProperty('--s500-card-width');
      content.style.removeProperty('--s500-grid-height');
    };
    const layout = () => {
      const available = content.clientWidth;
      const columns = columnCount(available);
      if (columns === 1 || cards.length === 0) {
        clear();
        return;
      }
      const width = (available - (columns - 1) * CARD_GAP) / columns;
      setProperty(content, '--s500-card-width', `${width}px`);
      const sizes = cards.map((card) => card.getBoundingClientRect().height);
      const positions = masonryPositions(sizes, columns, width);
      for (const [i, { left, top }] of positions.items.entries()) {
        setProperty(cards[i]!, '--s500-card-left', `${left}px`);
        setProperty(cards[i]!, '--s500-card-top', `${top}px`);
      }
      setProperty(content, '--s500-grid-height', `${positions.height}px`);
      if (content.dataset.masonry !== 'ready') content.dataset.masonry = 'ready';
    };

    const updateToolbarPadding = () => {
      const height = toolbar.current?.getBoundingClientRect().height ?? 0;
      if (height) setProperty(host, '--s500-scroll-padding', `${Math.ceil(height) + 6}px`);
    };
    updateToolbarPadding();
    if (mode === 'card') layout();
    else clear();

    if (!view?.ResizeObserver) return;
    let frame: number | undefined;
    const observer = new view.ResizeObserver(() => {
      if (frame !== undefined) return;
      frame = view.requestAnimationFrame(() => {
        frame = undefined;
        updateToolbarPadding();
        if (mode === 'card') layout();
      });
    });
    if (toolbar.current) observer.observe(toolbar.current, { box: 'border-box' });
    if (mode === 'card') {
      observer.observe(content);
      for (const card of cards) observer.observe(card, { box: 'border-box' });
    }
    return () => {
      observer.disconnect();
      if (frame !== undefined) view.cancelAnimationFrame(frame);
    };
  }, [active, mode, results, root, grid, toolbar]);

  // Filter tabs can move the grid without changing its items or requiring another masonry pass.
  useLayoutEffect(() => {
    if (!active) return; // Keep the saved anchor until the hidden view has real dimensions again.
    const host = root.current;
    const content = grid.current;
    const saved = anchor.current;
    anchor.current = undefined;
    if (!host || !content || !saved) return;
    const max = Math.max(0, host.scrollHeight - host.clientHeight);
    if ('scrollTop' in saved) {
      host.scrollTop = Math.max(0, Math.min(max, saved.scrollTop));
      return;
    }
    const { id, offset } = saved;
    const card = id === undefined ? undefined : Array.from(content.children).find((item) => (item as HTMLElement).dataset.pluginId === id);
    const rect = (card ?? content).getBoundingClientRect();
    const top = readingTop(host, toolbar.current);
    const minReadable = Math.min(rect.height, 24);
    const keepVisible = card && offset >= minReadable - rect.height && offset < host.clientHeight - (top - host.getBoundingClientRect().top) ? offset : 0;
    host.scrollTop = Math.max(0, Math.min(max, host.scrollTop + rect.top - top - keepVisible));
  }, [active, mode, results, filterTab, root, grid, toolbar]);

  return capture;
}
