import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { Button } from './Button.tsx';
import { FormField } from './FormField.tsx';
import { UiIcon } from './Icons.tsx';
import { useMulticaLocale } from '../app/locale.ts';

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label?: string;
  hint?: ReactNode;
  error?: ReactNode;
  size?: 'sm' | 'md';
  fieldClassName?: string;
};

export function TextField({ label, hint, error, size = 'md', fieldClassName = '', className = '', id, ...props }: TextFieldProps) {
  const generated = useId();
  const controlId = id ?? `multica-input-${generated}`;
  return <FormField label={label} htmlFor={label ? controlId : undefined} hint={hint} error={error} className={`multica-field-${size}${fieldClassName ? ` ${fieldClassName}` : ''}`}>
    <input {...props} id={controlId} className={`${size === 'sm' ? 'multica-input-sm' : ''}${className ? ` ${className}` : ''}`} />
  </FormField>;
}

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: ReactNode;
  error?: ReactNode;
  fieldClassName?: string;
}

export function TextAreaField({ label, hint, error, fieldClassName = '', className = '', id, ...props }: TextAreaFieldProps) {
  const generated = useId();
  const controlId = id ?? `multica-textarea-${generated}`;
  return <FormField label={label} htmlFor={label ? controlId : undefined} hint={hint} error={error} className={fieldClassName}>
    <textarea {...props} id={controlId} className={className} />
  </FormField>;
}

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
  onClear?: () => void;
  clearLabel?: string;
  className?: string;
  id?: string;
}

export function SearchInput({ value, onChange, placeholder, ariaLabel, onClear, clearLabel, className = '', id }: SearchInputProps) {
  const locale = useMulticaLocale();
  return <div className={`multica-search-input${className ? ` ${className}` : ''}`}>
    <UiIcon name="search" size={14} />
    <input id={id} type="search" role="searchbox" value={value} placeholder={placeholder} aria-label={ariaLabel} onChange={(event) => onChange(event.target.value)} />
    {onClear && value ? <Button variant="icon" size="sm" aria-label={clearLabel ?? locale.t('common.close')} onClick={onClear}><UiIcon name="close" size={12} /></Button> : null}
  </div>;
}
