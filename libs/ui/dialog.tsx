import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './controls.tsx';
import { useDialogFocus } from './focus.ts';
import { useUiScope } from './scope.ts';

export interface ModalProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  busy?: boolean;
  /** 填有输入内容的弹窗设为 false，避免误点遮罩丢内容。 */
  dismissOnBackdrop?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Modal({ title, description, children, footer, onClose, busy = false, dismissOnBackdrop = true, initialFocusRef }: ModalProps) {
  const scope = useUiScope();
  const titleId = useId();
  const descId = `${titleId}-desc`;
  const { ref, isTop } = useDialogFocus({ onClose, busy, manualTab: true, initialFocus: () => initialFocusRef?.current });
  return createPortal(
    <div
      className="dshx-backdrop"
      data-dshx={scope}
      onMouseDown={(event) => { if (dismissOnBackdrop && !busy && event.target === event.currentTarget && isTop()) onClose(); }}
    >
      <div ref={ref} className="dshx-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined} aria-busy={busy || undefined} tabIndex={-1}>
        <h2 id={titleId} className="dshx-dialog-title">{title}</h2>
        {description ? <p id={descId} className="dshx-dialog-desc">{description}</p> : null}
        {children}
        {footer ? <div className="dshx-dialog-footer">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export interface PromptOptions {
  title: string;
  description?: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
}

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
}

type Request =
  | { kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void }
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void };

const cancel = (request: Request | null) => {
  if (request?.kind === 'prompt') request.resolve(null);
  else request?.resolve(false);
};

function PromptDialog({ options, onDone }: { options: PromptOptions; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(options.defaultValue ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const inputId = `${formId}-input`;
  useEffect(() => { inputRef.current?.select(); }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (value.trim()) onDone(value.trim());
  };
  return (
    <Modal
      title={options.title}
      description={options.description}
      onClose={() => onDone(null)}
      dismissOnBackdrop={false}
      initialFocusRef={inputRef}
      footer={<>
        <Button onClick={() => onDone(null)}>取消</Button>
        <Button variant="primary" type="submit" form={formId} disabled={!value.trim()}>{options.confirmLabel ?? '确定'}</Button>
      </>}
    >
      <form id={formId} className="dshx-form" onSubmit={submit}>
        <label className="dshx-field-label" htmlFor={inputId}>{options.label}</label>
        <input
          ref={inputRef}
          id={inputId}
          className="dshx-input"
          value={value}
          placeholder={options.placeholder}
          spellCheck={false}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault(); }}
        />
      </form>
    </Modal>
  );
}

function ConfirmPrompt({ options, onDone }: { options: ConfirmOptions; onDone: (value: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      title={options.title}
      description={options.description}
      onClose={() => onDone(false)}
      initialFocusRef={cancelRef}
      footer={<>
        <Button ref={cancelRef} onClick={() => onDone(false)}>取消</Button>
        <Button variant={options.tone === 'danger' ? 'danger' : 'primary'} onClick={() => onDone(true)}>{options.confirmLabel ?? '确定'}</Button>
      </>}
    />
  );
}

/** 应用内的 prompt / confirm。把返回的 element 渲染进组件树即可。 */
export function useDialogs() {
  const [request, setRequest] = useState<Request | null>(null);
  const pending = useRef<Request | null>(null);
  const open = useCallback((next: Request) => {
    cancel(pending.current);
    pending.current = next;
    setRequest(next);
  }, []);
  useEffect(() => () => { cancel(pending.current); pending.current = null; }, []);

  const prompt = useCallback((options: PromptOptions) => new Promise<string | null>((resolve) => open({ kind: 'prompt', options, resolve })), [open]);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => open({ kind: 'confirm', options, resolve })), [open]);

  const finish = () => { pending.current = null; setRequest(null); };
  let element: ReactNode = null;
  if (request?.kind === 'prompt') {
    element = <PromptDialog key={request.options.title} options={request.options} onDone={(value) => { finish(); request.resolve(value); }} />;
  } else if (request?.kind === 'confirm') {
    element = <ConfirmPrompt options={request.options} onDone={(value) => { finish(); request.resolve(value); }} />;
  }
  return { prompt, confirm, element };
}
