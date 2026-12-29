import { Select as SharedSelect, type SelectProps as SharedSelectProps } from '../../../../libs/ui/controls.tsx';
import { UiIcon } from './Icons.tsx';

export type { SelectOption } from '../../../../libs/ui/controls.tsx';
export type SelectProps = Omit<SharedSelectProps, 'classPrefix' | 'chevron'>;

export function Select(props: SelectProps) {
  return <SharedSelect {...props} classPrefix="multica" chevron={<UiIcon name="chevron-down" size={14} />} />;
}
