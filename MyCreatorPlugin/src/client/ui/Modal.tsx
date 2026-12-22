import type { KeyboardEventHandler, ReactNode } from 'react';
import { useDialogFocus } from './useDialogFocus.ts';

/**
 * One backdrop + dialog contract: focus moves in and back, Tab wraps, Escape closes.
 * Dialogs holding typed input pass dismissOnBackdrop={false} so a stray click keeps it.
 */
export function Modal({ label, onClose, className = '', dismissOnBackdrop = true, inert = false, restoreFocus, onKeyDown, children }: {
  label: string;
  onClose: () => void;
  className?: string;
  dismissOnBackdrop?: boolean;
  inert?: boolean;
  restoreFocus?: () => HTMLElement | null;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  children: ReactNode;
}) {
  const ref = useDialogFocus(true, onClose, restoreFocus);
  return (
    <div
      className="mc-modal-backdrop"
      role="presentation"
      onClick={(event) => { if (dismissOnBackdrop && event.target === event.currentTarget) onClose(); }}
    >
      <div
        className={className ? `mc-modal ${className}` : 'mc-modal'}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-hidden={inert || undefined}
        inert={inert || undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </div>
  );
}
