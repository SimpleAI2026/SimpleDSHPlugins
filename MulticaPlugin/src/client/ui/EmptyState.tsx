import type { ReactNode } from 'react';
import { EmptyState as SharedEmptyState } from '../../../../libs/ui/controls.tsx';
import { UiIcon, type UiIconName } from './Icons.tsx';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: UiIconName;
  action?: ReactNode;
  loading?: boolean;
}

export function EmptyState({ icon = 'inbox', ...props }: EmptyStateProps) {
  return <SharedEmptyState {...props} classPrefix="multica" icon={<UiIcon name={icon} size={18} />} />;
}
