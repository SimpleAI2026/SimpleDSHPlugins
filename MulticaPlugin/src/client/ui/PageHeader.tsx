import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import { UiIcon } from './Icons.tsx';
import { useMulticaLocale } from '../app/locale.ts';

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  level?: 1 | 2;
  bordered?: boolean;
  onBack?: () => void;
  backLabel?: string;
  className?: string;
}

export function PageHeader({ title, subtitle, actions, level = 1, bordered = true, onBack, backLabel, className = '' }: PageHeaderProps) {
  const locale = useMulticaLocale();
  const Heading = level === 2 ? 'h2' : 'h1';
  return <header className={`multica-page-header${bordered ? ' multica-page-header-bordered' : ''}${className ? ` ${className}` : ''}`}>
    {onBack ? <Button variant="quiet" size="sm" className="multica-page-back" onClick={onBack}><UiIcon name="back" size={14} />{backLabel ?? locale.t('common.back')}</Button> : null}
    <div className="multica-page-header-main">
      <div className="multica-page-header-titles"><Heading className="multica-page-title">{title}</Heading>{subtitle ? <p className="multica-page-subtitle">{subtitle}</p> : null}</div>
      {actions ? <div className="multica-page-header-actions">{actions}</div> : null}
    </div>
  </header>;
}
