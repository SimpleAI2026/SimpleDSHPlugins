import { useRef, useState, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { Modal } from './Modal.tsx';
import { Notice } from './Notice.tsx';
import { useMulticaLocale } from '../app/locale.ts';

export interface ConfirmDialogProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  error?: ReactNode;
  onConfirm: () => Promise<boolean | void> | boolean | void;
  onClose: () => void;
}

export function ConfirmDialog({ title, description, children, confirmLabel, cancelLabel, tone = 'danger', busy = false, error, onConfirm, onClose }: ConfirmDialogProps) {
  const locale = useMulticaLocale();
  const [pending, setPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const pendingRef = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const effectiveBusy = Boolean(busy || pending);
  const shownError = localError ?? error;

  async function handleConfirm() {
    if (pendingRef.current || effectiveBusy) return;
    pendingRef.current = true;
    setLocalError(null);
    setPending(true);
    let shouldClose = false;
    try {
      shouldClose = (await onConfirm()) !== false;
    } catch (cause) {
      setLocalError(locale.errorMessage(cause));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
    if (shouldClose) onClose();
  }

  return <Modal title={title} description={description} onClose={onClose} size="confirm" busy={effectiveBusy} initialFocusRef={cancelRef}
    footer={<>
      <Button variant="secondary" ref={cancelRef} disabled={effectiveBusy} onClick={() => { if (!effectiveBusy) onClose(); }}>{cancelLabel ?? locale.t('common.cancel')}</Button>
      <Button variant={tone === 'danger' ? 'danger' : 'primary'} type="button" busy={effectiveBusy} onClick={() => void handleConfirm()}>{confirmLabel ?? locale.t('common.confirm')}</Button>
    </>}>
    {children}
    {shownError ? <div className="multica-confirm-error"><Notice tone="error">{shownError}</Notice></div> : null}
  </Modal>;
}
