import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useModalOwner } from './Modal.tsx';

export interface PopoverPositionInput {
  anchorRect: { top: number; bottom: number; left: number; right: number; width: number };
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth?: number;
  matchAnchorWidth?: boolean;
  maxHeight?: number;
  placement?: 'bottom-start' | 'bottom-end' | 'top-start';
  offset?: number;
  measuredWidth?: number;
  measuredHeight?: number;
}

export function computePopoverPosition(input: PopoverPositionInput): {
  top: number; left: number; width: number; maxHeight: number; placement: 'bottom-start' | 'bottom-end' | 'top-start';
} {
  const offset = input.offset ?? 4;
  const maxHeight = input.maxHeight ?? 320;
  const requestedPlacement = input.placement ?? 'bottom-start';
  const preferred = input.matchAnchorWidth ? input.anchorRect.width : (input.preferredWidth ?? input.anchorRect.width);
  const width = Math.max(1, Math.min(preferred, input.viewportWidth - 16));
  const measuredHeight = input.measuredHeight && input.measuredHeight > 0 ? Math.min(maxHeight, input.measuredHeight) : maxHeight;
  const belowAvailable = input.viewportHeight - input.anchorRect.bottom - 8 - offset;
  const aboveAvailable = input.anchorRect.top - 8 - offset;
  let above = requestedPlacement === 'top-start';
  if (requestedPlacement !== 'top-start' && belowAvailable < measuredHeight && aboveAvailable > belowAvailable) above = true;
  if (requestedPlacement === 'top-start' && aboveAvailable < 80 && belowAvailable > aboveAvailable) above = false;
  const actualHeight = input.measuredHeight && input.measuredHeight > 0 ? Math.min(maxHeight, input.measuredHeight) : maxHeight;
  const top = above
    ? Math.max(8, input.anchorRect.top - offset - actualHeight)
    : Math.min(Math.max(8, input.anchorRect.bottom + offset), Math.max(8, input.viewportHeight - actualHeight - 8));
  const rawLeft = requestedPlacement === 'bottom-end' ? input.anchorRect.right - width : input.anchorRect.left;
  const left = Math.max(8, Math.min(rawLeft, Math.max(8, input.viewportWidth - width - 8)));
  const availableHeight = Math.max(80, above ? aboveAvailable : belowAvailable);
  return { top, left, width, maxHeight: Math.min(maxHeight, availableHeight), placement: above ? 'top-start' : (requestedPlacement === 'bottom-end' ? 'bottom-end' : 'bottom-start') };
}

export interface PopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  onClose: (reason: 'escape' | 'outside' | 'blur' | 'programmatic') => void;
  children: ReactNode;
  className?: string;
  role?: 'menu' | 'listbox' | 'dialog' | 'group';
  ariaLabel?: string;
  labelledBy?: string;
  matchAnchorWidth?: boolean;
  preferredWidth?: number;
  maxHeight?: number;
  placement?: 'bottom-start' | 'bottom-end' | 'top-start';
  offset?: number;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onKeyDown?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

export const Popover = forwardRef<HTMLDivElement, PopoverProps>(function Popover({
  anchorRef, onClose, children, className = '', role, ariaLabel, labelledBy, matchAnchorWidth = false, preferredWidth,
  maxHeight = 320, placement = 'bottom-start', offset = 4, initialFocusRef, onKeyDown,
}, forwardedRef) {
  const modalOwner = useModalOwner();
  const localRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef, () => localRef.current!, []);
  const positionRef = useRef({ top: 8, left: 8, width: 240, maxHeight });

  const updatePosition = useCallback(() => {
    const element = localRef.current;
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!element || !rect) return;
    const measured = element.getBoundingClientRect();
    const next = computePopoverPosition({
      anchorRect: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, width: rect.width },
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      matchAnchorWidth,
      preferredWidth,
      maxHeight,
      placement,
      offset,
      measuredWidth: measured.width,
      measuredHeight: measured.height,
    });
    const style = { top: `${next.top}px`, left: `${next.left}px`, width: `${next.width}px`, maxHeight: `${next.maxHeight}px` };
    const previous = positionRef.current as unknown as typeof style;
    positionRef.current = next;
    const elementStyle = element.style;
    if (previous.top !== style.top || previous.left !== style.left || previous.width !== style.width || previous.maxHeight !== style.maxHeight || !elementStyle.top) {
      elementStyle.top = style.top;
      elementStyle.left = style.left;
      elementStyle.width = style.width;
      elementStyle.maxHeight = style.maxHeight;
    }
  }, [anchorRef, matchAnchorWidth, preferredWidth, maxHeight, placement, offset]);

  useLayoutEffect(() => {
    updatePosition();
    if (initialFocusRef?.current) initialFocusRef.current.focus();
    const handleWindowChange = () => updatePosition();
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('scroll', handleWindowChange, true);
    return () => {
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('scroll', handleWindowChange, true);
    };
  }, [updatePosition, initialFocusRef, children]);

  useLayoutEffect(() => {
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || localRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose('outside');
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [anchorRef, onClose]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose('escape');
      anchorRef.current?.focus();
      return;
    }
    if (role === 'menu') {
      const items = Array.from(localRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled), [role="menuitemradio"]:not(:disabled)') ?? [])
        .filter((item) => item.checkVisibility ? item.checkVisibility() : true);
      if (event.key === 'Tab') {
        onClose('programmatic');
        return;
      }
      if (items.length && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const current = items.indexOf(event.target as HTMLElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
          : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length
            : (current - 1 + items.length) % items.length;
        items[next]?.focus();
        return;
      }
    }
    onKeyDown?.(event);
  }

  const initial = computePopoverPosition({
    anchorRect: anchorRef.current ? { ...anchorRef.current.getBoundingClientRect().toJSON?.() as object, ...anchorRef.current.getBoundingClientRect() } as PopoverPositionInput['anchorRect'] : { top: 8, bottom: 40, left: 8, right: 248, width: 240 },
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    matchAnchorWidth,
    preferredWidth,
    maxHeight,
    placement,
    offset,
  });
  const inlineStyle: CSSProperties = {
    top: `${initial.top}px`,
    left: `${initial.left}px`,
    width: `${initial.width}px`,
    maxHeight: `${initial.maxHeight}px`,
  };

  return createPortal(
    <div ref={localRef} className={`multica-popover${className ? ` ${className}` : ''}`} role={role} aria-label={ariaLabel} aria-labelledby={labelledBy} data-multica-owner={modalOwner} style={inlineStyle} onKeyDown={handleKeyDown}>
      {children}
    </div>, document.body,
  );
});
