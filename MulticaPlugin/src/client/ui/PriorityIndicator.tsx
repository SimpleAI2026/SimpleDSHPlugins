import { UiIcon, type UiIconName } from './Icons.tsx';
import { useMulticaLocale } from '../app/locale.ts';

const PRIORITIES: Record<string, UiIconName> = {
  urgent: 'priority-urgent',
  high: 'priority-high',
  medium: 'priority-medium',
  low: 'priority-low',
  none: 'priority-none',
};

export function PriorityIndicator({ priority, showLabel = true }: { priority: string; showLabel?: boolean }) {
  const locale = useMulticaLocale();
  const known = Object.hasOwn(PRIORITIES, priority) ? priority : 'none';
  return <span className="multica-priority-indicator" data-priority={priority}>
    <UiIcon name={PRIORITIES[known]!} size={14} />
    {showLabel ? <span>{locale.t(`enum.priority.${known}`)}</span> : null}
  </span>;
}
