import { forwardRef, useId, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes } from 'react';

/*
 * 类名统一由 classPrefix 拼出，默认 dshx（配合 components.css）。
 * 已有自己样式的插件传入自己的前缀，DOM 与类名保持原样。
 */
const join = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  busy?: boolean;
  classPrefix?: string;
  children: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', busy = false, disabled, className = '', classPrefix: p = 'dshx', children, type = 'button', ...props },
  ref,
) {
  return (
    <button ref={ref} type={type} className={join(`${p}-btn`, `${p}-btn-${variant}`, `${p}-btn-${size}`, className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy ? <span className={`${p}-btn-spinner`} aria-hidden="true" /> : null}
      <span className={`${p}-btn-label`}>{children}</span>
    </button>
  );
});

export interface SegmentedOption<V extends string> {
  value: V;
  label: ReactNode;
  disabled?: boolean;
  /** 附加到单个按钮上的属性（标题、aria-label 等）。 */
  buttonProps?: ButtonHTMLAttributes<HTMLButtonElement>;
}

export interface SegmentedControlProps<V extends string> {
  options: ReadonlyArray<SegmentedOption<V>>;
  value: V;
  onChange: (value: V) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
  classPrefix?: string;
  /** 整体替换默认类名，用于沿用插件既有样式。 */
  classNames?: { root?: string; item?: string };
  rootProps?: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement> } & Record<`data-${string}`, unknown>;
}

export function SegmentedControl<V extends string>({ options, value, onChange, ariaLabel, size = 'md', className = '', classPrefix: p = 'dshx', classNames, rootProps }: SegmentedControlProps<V>) {
  return (
    <div {...rootProps} role="group" aria-label={ariaLabel} className={classNames?.root ?? join(`${p}-segmented`, `${p}-segmented-${size}`, className)}>
      {options.map((option) => (
        <button
          key={option.value}
          {...option.buttonProps}
          type="button"
          className={option.buttonProps?.className ?? (classNames ? classNames.item : `${p}-segmented-item`)}
          aria-pressed={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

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
  /** 下拉箭头图标。 */
  chevron?: ReactNode;
  classPrefix?: string;
};

export function Select({ label, hideLabel = false, options, hint, error, children, className = '', fieldClassName = '', prefix, chevron, id, density = 'default', classPrefix: p = 'dshx', ...props }: SelectProps) {
  const generatedId = useId();
  const controlId = id ?? `${p}-select-${generatedId}`;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [props['aria-describedby'], hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;
  const hasLabel = label !== undefined && label !== null;
  return (
    <div className={join(`${p}-field`, `${p}-select-field`, `${p}-select-field-${density}`, hideLabel && hasLabel && `${p}-select-field-hidden`, fieldClassName)}>
      {hasLabel ? <label className={hideLabel ? `${p}-sr-only` : `${p}-field-label`} htmlFor={controlId}>{label}</label> : null}
      <span className={join(`${p}-select-control`, Boolean(prefix) && `${p}-select-control-has-prefix`)}>
        {prefix ? <span className={`${p}-select-prefix`} aria-hidden="true">{prefix}</span> : null}
        <select
          {...props}
          id={controlId}
          className={join(`${p}-select`, `${p}-select-${density}`, Boolean(prefix) && `${p}-select-has-prefix`, className)}
          aria-label={props['aria-label'] ?? (hideLabel && typeof label === 'string' ? label : undefined)}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
        >
          {options?.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
          {children}
        </select>
        {chevron}
      </span>
      {hint ? <div id={hintId} className={`${p}-field-hint`}>{hint}</div> : null}
      {error ? <div id={errorId} className={`${p}-field-error`} role="alert">{error}</div> : null}
    </div>
  );
}

export interface NoticeProps {
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  dismissIcon?: ReactNode;
  classPrefix?: string;
}

export function Notice({ tone = 'info', title, children, actions, onDismiss, dismissLabel = '关闭', dismissIcon = '×', classPrefix: p = 'dshx' }: NoticeProps) {
  return (
    <div className={`${p}-notice ${p}-banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div>
        {title ? <strong className={`${p}-notice-title`}>{title}</strong> : null}
        <div className={`${p}-notice-body`}>{children}</div>
      </div>
      {actions ? <div className={`${p}-notice-actions`}>{actions}</div> : null}
      {onDismiss ? <Button classPrefix={p} variant="icon" aria-label={dismissLabel} onClick={onDismiss}>{dismissIcon}</Button> : null}
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  loading?: boolean;
  classPrefix?: string;
  /** 整体替换默认类名与标题标签，用于沿用插件既有样式。 */
  className?: string;
  titleAs?: 'h2' | 'p';
}

export function EmptyState({ title, description, icon, action, loading = false, classPrefix: p = 'dshx', className, titleAs: Title = 'h2' }: EmptyStateProps) {
  return (
    <div className={className ?? `${p}-empty-state`} role={loading ? 'status' : undefined} aria-busy={loading || undefined}>
      {icon ? <span className={`${p}-empty-state-icon`} aria-hidden="true">{icon}</span> : null}
      <Title>{title}</Title>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}
