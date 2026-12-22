import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]';
const openDialogs: HTMLElement[] = [];

/**
 * 对话框焦点契约：打开时把焦点移入、Tab 在内部循环、Escape 关闭、关闭后把焦点还给触发元素。
 * 会话选择弹窗、设置弹窗与灯箱共用；选择器浮层展开时 Escape 交给浮层处理。
 */
export function useDialogFocus(open: boolean, onClose: () => void, restoreFallback?: () => HTMLElement | null) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const restoreFallbackRef = useRef(restoreFallback);
  closeRef.current = onClose;
  restoreFallbackRef.current = restoreFallback;

  useEffect(() => {
    if (!open) return undefined;
    const node = ref.current;
    const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
      .filter((el) => el.tabIndex >= 0 && !el.hidden);
    if (node) {
      const current = openDialogs.indexOf(node);
      if (current >= 0) openDialogs.splice(current, 1);
      openDialogs.push(node);
    }

    focusables()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (!node || e.defaultPrevented || e.isComposing || e.keyCode === 229 || openDialogs[openDialogs.length - 1] !== node) return;
      if (e.key === 'Escape') {
        if (node.querySelector('.mc-select-trigger[aria-expanded="true"]')) return;
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables();
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!first || !last || active === node || !node.contains(active) || active === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last ?? node : first ?? node).focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (node) {
        const index = openDialogs.lastIndexOf(node);
        if (index >= 0) openDialogs.splice(index, 1);
      }
      if (restore?.isConnected && !restore.matches(':disabled')) restore.focus();
      else restoreFallbackRef.current?.()?.focus();
    };
  }, [open]);

  return ref;
}
