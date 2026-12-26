import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hideLabel?: boolean;
  options?: SelectOption[];
  error?: ReactNode;
  children?: ReactNode;
  density?: 'default' | 'compact';
}

export function Select({ label, hideLabel = false, options, error, children, className = '', id, density = 'default', ...props }: SelectProps) {
  const generatedId = useId();
  const controlId = id ?? `multica-select-${generatedId}`;
  const errorId = `${controlId}-error`;
  const describedBy = [props['aria-describedby'], error ? errorId : undefined].filter(Boolean).join(' ') || undefined;
  const select = (
    <select
      {...props}
      id={controlId}
      className={`multica-select multica-select-${density}${className ? ` ${className}` : ''}`}
      aria-label={props['aria-label'] ?? (hideLabel ? label : undefined)}
      aria-invalid={Boolean(error) || undefined}
      aria-describedby={describedBy}
    >
      {options?.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      {children}
    </select>
  );
  if (!label) return <>{select}{error ? <span id={errorId} className="multica-field-error" role="alert">{error}</span> : null}</>;
  return (
    <label className={`multica-select-field multica-select-field-${density}${hideLabel ? ' multica-select-field-hidden' : ''}`} htmlFor={controlId}>
      <span className={hideLabel ? 'multica-sr-only' : undefined}>{label}</span>
      {select}
      {error ? <span id={errorId} className="multica-field-error" role="alert">{error}</span> : null}
    </label>
  );
}
