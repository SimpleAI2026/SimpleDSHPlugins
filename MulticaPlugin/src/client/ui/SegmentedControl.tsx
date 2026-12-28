import type { ReactNode } from 'react';

export interface SegmentedControlProps {
  options: Array<{ value: string; label: ReactNode; disabled?: boolean }>;
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedControl({ options, value, onChange, ariaLabel, size = 'md', className = '' }: SegmentedControlProps) {
  return <div role="group" aria-label={ariaLabel} className={`multica-segmented multica-segmented-${size}${className ? ` ${className}` : ''}`}>
    {options.map((option) => <button key={option.value} type="button" className="multica-segmented-item" aria-pressed={value === option.value} disabled={option.disabled} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}
