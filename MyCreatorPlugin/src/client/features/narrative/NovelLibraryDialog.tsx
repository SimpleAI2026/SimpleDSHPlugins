import type { KeyboardEventHandler, ReactNode } from 'react';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

export function NovelLibraryDialog({ title, closeLabel, onClose, busy = false, inert = false, className = '', children, onKeyDown }: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  busy?: boolean;
  inert?: boolean;
  className?: string;
  children: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}) {
  const close = () => { if (!busy && !inert) onClose(); };
  const dialogRef = useDialogFocus(true, close);
  return (
    <div className="mc-modal-backdrop" role="presentation" onClick={(event) => {
      if (event.target === event.currentTarget) close();
    }}>
      <div className={`mc-modal mc-novel-library-dialog ${className}`} ref={dialogRef} role="dialog" aria-modal="true"
        aria-label={title} aria-hidden={inert || undefined} inert={inert || undefined} tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="mc-modal-head">
          <span>{title}</span>
          <button type="button" className="mc-btn" disabled={busy} onClick={close}>{closeLabel}</button>
        </div>
        {children}
      </div>
    </div>
  );
}
