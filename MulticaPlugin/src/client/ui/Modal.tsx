import { createContext, useContext, useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { focusableIn, useDialogFocus } from '../../../../libs/ui/focus.ts';
import { Button } from './Button.tsx';
import { UiIcon } from './Icons.tsx';
import { useOptionalMulticaLocale } from '../app/locale.ts';

const ModalOwner = createContext<string | undefined>(undefined);
export const useModalOwner = () => useContext(ModalOwner);

export function focusNextModalControl(trigger: HTMLElement, backwards: boolean) {
  const items = focusableIn(trigger.closest('[role="dialog"]'));
  const index = items.indexOf(trigger);
  (items[(index + (backwards ? -1 : 1) + items.length) % items.length] ?? trigger).focus();
}

export interface ModalProps {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'confirm' | 'default' | 'wide' | 'full';
  closeLabel?: string;
  busy?: boolean;
  description?: ReactNode;
  headerExtra?: ReactNode;
  bodyLayout?: 'scroll' | 'fixed';
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Modal({ title, onClose, children, footer, size = 'default', closeLabel, busy = false, description, headerExtra, bodyLayout = 'scroll', initialFocusRef }: ModalProps) {
  const locale = useOptionalMulticaLocale();
  const backdropRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = `${titleId}-desc`;

  // 必须声明在 useDialogFocus 之前：布局属性会影响哪些控件可见、可聚焦。
  useEffect(() => {
    const backdrop = backdropRef.current;
    const shell = document.querySelector('.multica-plugin[data-layout]:not(.multica-modal-backdrop)');
    if (!shell || !backdrop || typeof window.MutationObserver !== 'function') return undefined;
    const syncLayout = () => backdrop.setAttribute('data-layout', shell.getAttribute('data-layout') ?? 'wide');
    syncLayout();
    const observer = new window.MutationObserver(syncLayout);
    observer.observe(shell, { attributes: true, attributeFilter: ['data-layout'] });
    return () => observer.disconnect();
  }, []);

  const { ref, isTop } = useDialogFocus({
    onClose,
    busy,
    manualTab: true,
    listenOn: 'document',
    initialFocus: (dialog) => {
      const preferred = initialFocusRef?.current;
      if (preferred && document.contains(preferred) && !(preferred as HTMLButtonElement).disabled) return preferred;
      return focusableIn(dialog.querySelector('.multica-modal-body'))[0];
    },
    extraRoots: () => Array.from(document.querySelectorAll<HTMLElement>('[data-multica-owner]')).filter((element) => element.dataset.multicaOwner === titleId),
  });
  const requestClose = () => { if (!busy) onClose(); };
  return createPortal(
    <div ref={backdropRef} className="multica-plugin multica-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && isTop()) requestClose(); }}>
      <div className={`multica-modal multica-modal-${size}`} data-size={size} data-busy={busy || undefined} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined} aria-busy={busy || undefined} tabIndex={-1} ref={ref}>
        <ModalOwner.Provider value={titleId}>
          <div className="multica-modal-header">
            <div className="multica-modal-heading"><h2 id={titleId} className="multica-modal-title">{title}</h2>{description ? <div id={descId} className="multica-modal-desc">{description}</div> : null}</div>
            <div className="multica-modal-header-actions">{headerExtra}<Button variant="icon" aria-label={closeLabel ?? locale?.t('common.closeDialog')} disabled={busy} onClick={requestClose}><UiIcon name="close" /></Button></div>
          </div>
          <div className={`multica-modal-body${bodyLayout === 'fixed' ? ' multica-modal-body-fixed' : ''}`}>{children}</div>
          {footer ? <div className="multica-modal-footer">{footer}</div> : null}
        </ModalOwner.Provider>
      </div>
    </div>, document.body,
  );
}
