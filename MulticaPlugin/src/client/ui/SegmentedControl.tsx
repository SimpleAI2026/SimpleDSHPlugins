import type { ReactNode } from 'react';
import { SegmentedControl as SharedSegmentedControl } from '../../../../libs/ui/controls.tsx';

export interface SegmentedControlProps {
  options: Array<{ value: string; label: ReactNode; disabled?: boolean }>;
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedControl(props: SegmentedControlProps) {
  return <SharedSegmentedControl<string> {...props} classPrefix="multica" />;
}
