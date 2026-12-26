import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import { UiIcon } from './Icons.tsx';
import { useOptionalMulticaLocale } from '../app/locale.ts';

export interface NoticeProps {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export function Notice({ tone = 'info', title, children, actions, onDismiss, dismissLabel }: NoticeProps) {
  const locale = useOptionalMulticaLocale();
  return (
    <div className={`multica-notice multica-banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div>
        {title ? <strong className="multica-notice-title">{title}</strong> : null}
        <div className="multica-notice-body">{children}</div>
      </div>
      {actions ? <div className="multica-notice-actions">{actions}</div> : null}
      {onDismiss ? <Button variant="icon" aria-label={dismissLabel ?? locale?.t('common.close') ?? 'Close'} onClick={onDismiss}><UiIcon name="close" size={14} /></Button> : null}
    </div>
  );
}
