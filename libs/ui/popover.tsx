import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useUiScope } from './scope.ts';

export interface PopoverPositionInput {
  anchor: { top: number; bottom: number; left: number; right: number };
  /** 浮层未限高时的自然尺寸。 */
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  align: 'start' | 'end';
  gap?: number;
  margin?: number;
}

export interface PopoverPosition {
  left: number;
  top: number;
  maxHeight: number;
  placement: 'below' | 'above';
}

/** 优先向下展开；下方放不下而上方更宽裕时向上翻转，并限制在窗口内。 */
export function computePopoverPosition({ anchor, width, height, viewportWidth, viewportHeight, align, gap = 6, margin = 8 }: PopoverPositionInput): PopoverPosition {
  const below = Math.max(0, viewportHeight - anchor.bottom - gap - margin);
  const above = Math.max(0, anchor.top - gap - margin);
  const placement = height <= below || below >= above ? 'below' : 'above';
  const maxHeight = placement === 'below' ? below : above;
  const top = placement === 'below' ? anchor.bottom + gap : anchor.top - gap - Math.min(height, maxHeight);
  const wanted = align === 'end' ? anchor.right - width : anchor.left;
  const left = Math.max(margin, Math.min(wanted, viewportWidth - width - margin));
  return { left, top, maxHeight, placement };
}

const ITEMS = '[role="menuitem"], [role="option"]';

/** 下拉菜单与设置浮层：挂到 body，点击外部或按 Escape 关闭，焦点回到触发按钮。 */
export function Popover({ label, trigger, triggerClassName = 'dshx-btn dshx-btn-secondary dshx-btn-md', align = 'start', role = 'dialog', children }: {
  /** 浮层的可访问名称。 */
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  align?: 'start' | 'end';
  role?: 'dialog' | 'menu' | 'listbox';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const scope = useUiScope();

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const button = triggerRef.current;
    const popup = popupRef.current;
    if (!button || !popup) return;
    const view = button.ownerDocument.defaultView;
    if (!view) return;
    // offset 尺寸不受入场动画的 transform 影响。
    setPosition(computePopoverPosition({
      anchor: button.getBoundingClientRect(),
      width: popup.offsetWidth,
      height: popup.offsetHeight,
      viewportWidth: view.innerWidth,
      viewportHeight: view.innerHeight,
      align,
    }));
  }, [open, align]);

  const positioned = position !== null;
  useEffect(() => {
    if (!open || !positioned) return;
    const popup = popupRef.current;
    const target = popup?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?? popup?.querySelector<HTMLElement>(':is(button, input, select):not(:disabled)');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest' });
  }, [open, positioned]);

  useEffect(() => {
    if (!open) return undefined;
    const doc = rootRef.current?.ownerDocument ?? document;
    const view = doc.defaultView;
    const inside = (node: Node) => Boolean(rootRef.current?.contains(node) || popupRef.current?.contains(node));
    const onPointerDown = (event: Event) => {
      if (!inside(event.target as Node)) setOpen(false);
    };
    // 只有触发按钮所在的容器滚动时浮层才会错位；浮层自身与无关区域的滚动不关闭。
    const onScroll = (event: Event) => {
      const target = event.target as Node;
      if (target === doc || (!popupRef.current?.contains(target) && target.contains?.(rootRef.current))) setOpen(false);
    };
    const onResize = () => setOpen(false);
    doc.addEventListener('pointerdown', onPointerDown);
    doc.addEventListener('scroll', onScroll, true);
    view?.addEventListener('resize', onResize);
    return () => {
      doc.removeEventListener('pointerdown', onPointerDown);
      doc.removeEventListener('scroll', onScroll, true);
      view?.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (role === 'dialog') return;
    if (event.key === 'Tab') {
      event.preventDefault();
      close();
      return;
    }
    const popup = popupRef.current;
    if (!popup || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(popup.querySelectorAll<HTMLElement>(ITEMS)).filter((item) => !item.matches(':disabled'));
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.indexOf(popup.ownerDocument.activeElement as HTMLElement);
    const last = items.length - 1;
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? last
        : event.key === 'ArrowDown' ? (index < 0 || index === last ? 0 : index + 1)
          : index <= 0 ? last : index - 1;
    items[next]!.focus();
    items[next]!.scrollIntoView?.({ block: 'nearest' });
  };

  const style: CSSProperties = position
    ? { position: 'fixed', left: position.left, top: position.top, right: 'auto', maxHeight: position.maxHeight, overflowY: 'auto', zIndex: 1100 }
    : { position: 'fixed', left: 0, top: 0, right: 'auto', visibility: 'hidden', zIndex: 1100 };

  return (
    <div ref={rootRef} className="dshx-popover-anchor" onKeyDown={onKeyDown}>
      <button ref={triggerRef} type="button" className={triggerClassName} aria-label={label} title={label} aria-haspopup={role} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((value) => !value)}>
        {trigger}
      </button>
      {open ? createPortal(
        <div data-dshx={scope}>
          <div ref={popupRef} id={panelId} className="dshx-popover" role={role} aria-label={label} style={style} data-placement={position?.placement}>
            {children(close)}
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
