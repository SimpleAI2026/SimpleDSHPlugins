import { useDialogFocus as useSharedDialogFocus } from '../../../../libs/ui/focus.ts';

/**
 * 对话框焦点契约（实现见 libs/ui/focus.ts）：打开时把焦点移入、Tab 在内部循环、Escape 关闭、
 * 关闭后把焦点还给触发元素。会话选择弹窗、设置弹窗与灯箱共用；选择器浮层展开时 Escape 交给浮层处理。
 */
export function useDialogFocus(open: boolean, onClose: () => void, restoreFallback?: () => HTMLElement | null) {
  const { ref } = useSharedDialogFocus<HTMLDivElement>({
    open,
    onClose,
    restoreFallback,
    keepOpenOnEscape: (dialog) => Boolean(dialog.querySelector('.mc-select-trigger[aria-expanded="true"]')),
  });
  return ref;
}
