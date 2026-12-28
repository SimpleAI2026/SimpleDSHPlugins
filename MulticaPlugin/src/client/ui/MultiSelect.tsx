import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from './Button.tsx';
import { UiIcon } from './Icons.tsx';
import { Popover } from './Popover.tsx';
import { useMulticaLocale } from '../app/locale.ts';
import { focusNextModalControl, useModalOwner } from './Modal.tsx';

export interface MultiSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  disabledReason?: string;
  pinned?: boolean;
}

interface MultiSelectProps {
  label: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (value: string[]) => void;
}

export function MultiSelect({ label, options, value, onChange }: MultiSelectProps) {
  const locale = useMulticaLocale();
  const id = useId();
  const modalOwner = useModalOwner();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const entries = useMemo(() => options.filter((option) => {
    const needle = query.trim().toLowerCase();
    return !needle || `${option.label} ${option.value} ${option.description ?? ''}`.toLowerCase().includes(needle);
  }), [options, query]);
  const selected = options.filter((option) => value.includes(option.value));

  useEffect(() => {
    const enabled = entries.findIndex((option) => !option.disabled && !option.pinned);
    setActiveIndex(Math.max(0, enabled));
  }, [entries]);

  function toggle(option: MultiSelectOption) {
    if (option.disabled || option.pinned) return;
    onChange(value.includes(option.value) ? value.filter((item) => item !== option.value) : [...value, option.value]);
  }
  function close(restoreFocus = false) {
    setOpen(false);
    setQuery('');
    if (restoreFocus) triggerRef.current?.focus();
  }
  function handlePopoverClose(reason: 'escape' | 'outside' | 'blur' | 'programmatic') {
    close(reason === 'escape');
  }
  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Tab') {
      const items = Array.from(popoverRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? []);
      const index = items.indexOf(event.target as HTMLElement);
      const next = items[index + (event.shiftKey ? -1 : 1)];
      if (next) { event.preventDefault(); next.focus(); }
      else if (triggerRef.current) {
        if (modalOwner) {
          event.preventDefault();
          focusNextModalControl(triggerRef.current, event.shiftKey);
        } else triggerRef.current.focus();
        close();
      }
      return;
    }
    if (event.target !== searchRef.current || event.nativeEvent.isComposing) return;
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    const enabled = entries.map((option, index) => ({ option, index })).filter(({ option }) => !option.disabled && !option.pinned);
    if (!enabled.length) return;
    if (event.key === 'Enter') {
      const option = entries[activeIndex];
      if (option) toggle(option);
      return;
    }
    const current = enabled.findIndex(({ index }) => index === activeIndex);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : event.key === 'ArrowDown' ? Math.min(enabled.length - 1, current + 1) : Math.max(0, current - 1);
    setActiveIndex(enabled[next]!.index);
  }

  return <div className="multica-multi-field" data-multi-select>
    <span className="multica-multi-label" id={`${id}-label`}>{label}</span>
    <button ref={triggerRef} type="button" className="multica-btn multica-multi-trigger" aria-label={label} aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-listbox`} onClick={() => setOpen((current) => !current)}>
      <span>{locale.t('multi.selectedCount', { count: value.length })}</span><UiIcon name="chevron-down" size={14} />
    </button>
    {selected.length > 0 && <div className="multica-multi-chips">{selected.map((option) => <span className="multica-multi-chip" key={option.value}>{option.label}{!option.pinned && <button type="button" aria-label={locale.t('multi.remove', { name: option.label })} onClick={() => toggle(option)}><UiIcon name="close" size={12} /></button>}</span>)}</div>}
    {open && <Popover ref={popoverRef} anchorRef={triggerRef} className="multica-multi-popover" onClose={handlePopoverClose} preferredWidth={360} maxHeight={360} offset={6} initialFocusRef={searchRef} onKeyDown={onKeyDown}>
      <input ref={searchRef} className="multica-multi-search" role="searchbox" aria-label={locale.t('multi.search')} aria-controls={`${id}-listbox`} aria-activedescendant={entries[activeIndex] ? `${id}-option-${activeIndex}` : undefined} placeholder={locale.t('multi.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="multica-multi-bulk"><Button variant="quiet" onClick={() => onChange([...new Set([...value, ...entries.filter((option) => !option.disabled && !option.pinned).map((option) => option.value)])])}>{locale.t('multi.selectAll')}</Button><Button variant="quiet" onClick={() => { const removable = new Set(entries.filter((option) => !option.disabled && !option.pinned).map((option) => option.value)); onChange(value.filter((item) => !removable.has(item))); }}>{locale.t('multi.clear')}</Button></div>
      <div id={`${id}-listbox`} className="multica-multi-options" role="listbox" aria-labelledby={`${id}-label`} aria-multiselectable="true">
        {entries.length === 0 && <p className="multica-team-empty">{locale.t('multi.empty')}</p>}
        {entries.map((option, index) => <div key={option.value} id={`${id}-option-${index}`} role="option" aria-selected={value.includes(option.value)} aria-disabled={option.disabled || option.pinned || undefined} data-active={activeIndex === index} data-value={option.value} className="multica-multi-option" onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!option.disabled && !option.pinned) toggle(option); }}>
          <span className="multica-multi-option-check" aria-hidden="true">{value.includes(option.value) ? <UiIcon name="check" size={12} /> : null}</span><span className="multica-multi-option-text"><strong>{option.label}</strong>{(option.disabledReason || option.description) && <small>{option.disabledReason ?? option.description}</small>}</span>
        </div>)}
      </div>
    </Popover>}
  </div>;
}
