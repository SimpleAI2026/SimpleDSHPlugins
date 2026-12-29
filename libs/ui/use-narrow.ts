import { useEffect, useState, type RefObject } from 'react';

/** 面板自身宽度（而非窗口宽度）小于阈值时返回 true。 */
export function useNarrow(ref: RefObject<HTMLElement | null>, threshold = 900): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setNarrow(entry.contentRect.width < threshold);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, threshold]);
  return narrow;
}
