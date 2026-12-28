import { createContext, useContext, useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button.tsx';
import { UiIcon } from './Icons.tsx';
import { useOptionalMulticaLocale } from '../app/locale.ts';

const modalStack: symbol[] = [];
const ModalOwner = createContext<string | undefined>(undefined);
export const useModalOwner = () => useContext(ModalOwner);

function focusable(root: ParentNode | null | undefined) {
  return Array.from(root?.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex]') ?? []).filter((item) => {
    if (item.tabIndex < 0 || item.matches(':disabled, input[type="hidden"]') || item.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    for (let node: HTMLElement | null = item; node && node !== root; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  });
}

export function focusNextModalControl(trigger: HTMLElement, backwards: boolean) {
  const items = focusable(trigger.closest('[role="dialog"]'));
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
  const ref = useRef<HTMLDivElement>(null);
  const tokenRef = useRef(Symbol('multica-modal'));
  const titleId = useId();
  const descId = `${titleId}-desc`;
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  closeRef.current = onClose;
  busyRef.current = busy;
  useEffect(() => {
    const token = tokenRef.current;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    const shell = document.querySelector('.multica-plugin[data-layout]:not(.multica-modal-backdrop)');
    const backdrop = dialog?.parentElement;
    let layoutObserver: MutationObserver | null = null;
    if (shell && backdrop && typeof window.MutationObserver === 'function') {
      const syncLayout = () => backdrop.setAttribute('data-layout', shell.getAttribute('data-layout') ?? 'wide');
      syncLayout();
      layoutObserver = new window.MutationObserver(syncLayout);
      layoutObserver.observe(shell, { attributes: true, attributeFilter: ['data-layout'] });
    }
    modalStack.push(token);
    const isTop = () => modalStack.at(-1) === token;
    const ownedPortals = () => Array.from(document.querySelectorAll<HTMLElement>('[data-multica-owner]')).filter((element) => element.dataset.multicaOwner === titleId);
    const preferred = initialFocusRef?.current;
    const preferredUsable = preferred && document.contains(preferred) && !(preferred as HTMLButtonElement).disabled ? preferred : null;
    (preferredUsable ?? focusable(dialog?.querySelector('.multica-modal-body'))[0] ?? focusable(dialog)[0] ?? dialog)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTop()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busyRef.current) closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...focusable(dialog), ...ownedPortals().flatMap(focusable)];
      const index = items.findIndex((item) => item === document.activeElement);
      const next = index < 0 ? (event.shiftKey ? items.length - 1 : 0) : (index + (event.shiftKey ? -1 : 1) + items.length) % items.length;
      event.preventDefault();
      (items[next] ?? dialog)?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      layoutObserver?.disconnect();
      document.removeEventListener('keydown', onKeyDown);
      const index = modalStack.lastIndexOf(token);
      if (index >= 0) modalStack.splice(index, 1);
      previous?.focus();
    };
  }, [titleId, initialFocusRef]);
  const requestClose = () => { if (!busyRef.current) closeRef.current(); };
  const isTop = () => modalStack.at(-1) === tokenRef.current;
  return createPortal(
    <div className="multica-plugin multica-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && isTop()) requestClose(); }}>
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
