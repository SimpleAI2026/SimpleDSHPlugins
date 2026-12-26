import type { ReactNode } from 'react';
import { UiIcon, type UiIconName } from './Icons.tsx';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: UiIconName;
  action?: ReactNode;
  loading?: boolean;
}

export function EmptyState({ title, description, icon = 'inbox', action, loading = false }: EmptyStateProps) {
  return (
    <div className="multica-empty-state" role={loading ? 'status' : undefined} aria-busy={loading || undefined}>
      <span className="multica-empty-state-icon" aria-hidden="true"><UiIcon name={icon} size={18} /></span>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}
