import type { KeyboardEventHandler, ReactNode } from 'react';
import { Modal } from '../../ui/Modal.tsx';

export function NovelLibraryDialog({ title, closeLabel, onClose, busy = false, inert = false, className = '', dismissOnBackdrop = true, children, onKeyDown }: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  busy?: boolean;
  inert?: boolean;
  className?: string;
  /** false for dialogs holding typed input or a chosen file. */
  dismissOnBackdrop?: boolean;
  children: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}) {
  const close = () => { if (!busy && !inert) onClose(); };
  return (
    <Modal label={title} onClose={close} className={`mc-novel-library-dialog ${className}`.trim()} inert={inert}
      dismissOnBackdrop={dismissOnBackdrop} onKeyDown={onKeyDown}>
      <div className="mc-modal-head">
        <span>{title}</span>
        <button type="button" className="mc-btn" disabled={busy} onClick={close}>{closeLabel}</button>
      </div>
      {children}
    </Modal>
  );
}
