import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { UiIcon } from './Icons.tsx';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'label' | 'prefix'> & {
  label?: ReactNode;
  hideLabel?: boolean;
  options?: SelectOption[];
  hint?: ReactNode;
  error?: ReactNode;
  children?: ReactNode;
  density?: 'default' | 'compact';
  fieldClassName?: string;
  prefix?: ReactNode;
};

export function Select({ label, hideLabel = false, options, hint, error, children, className = '', fieldClassName = '', prefix, id, density = 'default', ...props }: SelectProps) {
  const generatedId = useId();
  const controlId = id ?? `multica-select-${generatedId}`;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [props['aria-describedby'], hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;
  const hasLabel = label !== undefined && label !== null;
  const wrapperClass = `multica-field multica-select-field multica-select-field-${density}${hideLabel && hasLabel ? ' multica-select-field-hidden' : ''}${fieldClassName ? ` ${fieldClassName}` : ''}`;
  const selectClass = `multica-select multica-select-${density}${prefix ? ' multica-select-has-prefix' : ''}${className ? ` ${className}` : ''}`;
  const select = (
    <select
      {...props}
      id={controlId}
      className={selectClass}
      aria-label={props['aria-label'] ?? (hideLabel && typeof label === 'string' ? label : undefined)}
      aria-invalid={Boolean(error) || undefined}
      aria-describedby={describedBy}
    >
      {options?.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      {children}
    </select>
  );
  const hintNode = hint ? <div id={hintId} className="multica-field-hint">{hint}</div> : null;
  const errorNode = error ? <div id={errorId} className="multica-field-error" role="alert">{error}</div> : null;
  return (
    <div className={wrapperClass}>
      {hasLabel ? <label className={hideLabel ? 'multica-sr-only' : 'multica-field-label'} htmlFor={controlId}>{label}</label> : null}
      <span className={`multica-select-control${prefix ? ' multica-select-control-has-prefix' : ''}`}>
        {prefix ? <span className="multica-select-prefix" aria-hidden="true">{prefix}</span> : null}
        {select}
        <UiIcon name="chevron-down" size={14} />
      </span>
      {hintNode}
      {errorNode}
    </div>
  );
}
