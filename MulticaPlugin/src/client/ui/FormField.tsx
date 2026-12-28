import { Children, Fragment, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';

export interface FormFieldProps {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function FormField({ label, htmlFor, hint, error, required = false, className = '', children }: FormFieldProps) {
  const hintId = htmlFor ? `${htmlFor}-hint` : undefined;
  const errorId = htmlFor ? `${htmlFor}-error` : undefined;
  const body = Children.map(children, (child) => {
    if (!isValidElement(child) || child.type === Fragment) return child;
    const element = child as ReactElement<Record<string, unknown>>;
    const describedBy = [element.props['aria-describedby'], hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;
    return cloneElement(element, {
      'aria-describedby': describedBy,
      ...(error ? { 'aria-invalid': true } : {}),
    });
  });
  return <div className={`multica-field${className ? ` ${className}` : ''}`}>
    {label !== undefined && label !== null ? (htmlFor
      ? <label className="multica-field-label" htmlFor={htmlFor}>{label}{required ? <span className="multica-required" aria-hidden="true">*</span> : null}</label>
      : <span className="multica-field-label">{label}{required ? <span className="multica-required" aria-hidden="true">*</span> : null}</span>) : null}
    {body}
    {hint ? <div className="multica-field-hint" id={hintId}>{hint}</div> : null}
    {error ? <div className="multica-field-error" id={errorId} role="alert">{error}</div> : null}
  </div>;
}
