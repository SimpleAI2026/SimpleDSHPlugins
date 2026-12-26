import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { ModelDescriptor, ModelEffort } from '../../shared/runtime-protocol/index.ts';
import { useMulticaLocale } from '../app/locale.ts';
import { Button } from './Button.tsx';
import { Select } from './Select.tsx';
import { UiIcon } from './Icons.tsx';
import { focusNextModalControl, useModalOwner } from './Modal.tsx';

export interface ModelPickerProps {
  label: string;
  effortLabel?: string;
  models: ModelDescriptor[];
  value: string;
  onChange: (value: string) => void;
  reasoningEffort?: string;
  onReasoningEffortChange?: (value: string) => void;
  defaultLabel?: string;
  catalogStatus?: string;
  catalogError?: string | null;
  onRefresh?: () => void;
  refreshing?: boolean;
}

export function ModelPicker({ label, effortLabel, models, value, onChange, reasoningEffort = '', onReasoningEffortChange, defaultLabel, catalogStatus, catalogError, onRefresh, refreshing = false }: ModelPickerProps) {
  const locale = useMulticaLocale();
  const id = useId();
  const modalOwner = useModalOwner();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties>({});
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = models.find((model) => model.id === value) ?? null;
  const defaultText = defaultLabel ?? locale.t('model.followDefault');
  const efforts: ModelEffort[] = selected?.efforts ?? [];

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return models.filter((model) => !needle || model.id.toLowerCase().includes(needle) || model.label.toLowerCase().includes(needle) || (model.provider ?? '').toLowerCase().includes(needle));
  }, [models, query]);

  type Entry = { value: string; label: string; model: ModelDescriptor | null };
  const entries: Entry[] = useMemo(() => {
    const result: Entry[] = [];
    if (!query.trim()) result.push({ value: '', label: defaultText, model: null });
    for (const model of filtered) result.push({ value: model.id, label: model.label, model });
    return result;
  }, [filtered, defaultText, query]);

  useEffect(() => { if (open) searchRef.current?.focus(); }, [open]);
  useEffect(() => { setActiveIndex(0); }, [query]);
  useEffect(() => { setActiveIndex((current) => Math.min(current, Math.max(0, entries.length - 1))); }, [entries.length]);
  useEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(280, rect.width), window.innerWidth - 16);
      const height = Math.min(320, popoverRef.current?.getBoundingClientRect().height || 320);
      const top = rect.bottom + 6 + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : rect.bottom + 6;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      setPopoverStyle({ position: 'fixed', top, left, width, maxHeight: 320, zIndex: 'var(--multica-z-popover)' });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, entries.length]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node) || popoverRef.current?.contains(event.target as Node)) return;
      close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function openPicker() {
    setQuery('');
    setActiveIndex(0);
    setOpen(true);
  }

  function close(restoreFocus = false) {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function choose(next: string) {
    onChange(next);
    close(true);
  }

  function onListKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!entries.length) return;
      setActiveIndex((current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length);
    } else if (event.key === 'Home') { event.preventDefault(); setActiveIndex(0); }
    else if (event.key === 'End') { event.preventDefault(); setActiveIndex(Math.max(0, entries.length - 1)); }
    else if (event.key === 'Enter') {
      if (event.nativeEvent.isComposing) return;
      event.preventDefault();
      const entry = entries[Math.min(activeIndex, Math.max(0, entries.length - 1))];
      if (entry) choose(entry.value);
    } else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === 'Tab') {
      if (modalOwner && triggerRef.current) {
        event.preventDefault();
        focusNextModalControl(triggerRef.current, event.shiftKey);
      } else triggerRef.current?.focus();
      close();
    }
  }

  let lastGroup: string | null = null;

  return (
    <div className="multica-model-field" data-field-label={label}>
      <div className="multica-model-label-row"><span className="multica-model-label" id={`${id}-label`}>{label}</span>{onRefresh ? <Button variant="quiet" busy={refreshing} onClick={onRefresh}>{locale.t('model.refreshCatalog')}</Button> : null}</div>
      <div className="multica-model-picker" ref={rootRef}>
        <button ref={triggerRef} type="button" className={`multica-btn multica-model-trigger${!value ? ' multica-model-trigger-default' : ''}`} aria-label={label} aria-labelledby={`${id}-label`} aria-haspopup="listbox" aria-expanded={open} onClick={() => open ? close() : openPicker()} onKeyDown={(event) => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); openPicker(); } }}>
          <span>{selected?.label ?? (value || defaultText)}</span>{value ? <code className="multica-model-trigger-id">{value}</code> : null}<UiIcon name="chevron" size={13} />
        </button>
        {open && createPortal(
          <div ref={popoverRef} className="multica-model-popover" data-multica-owner={modalOwner} style={popoverStyle}>
            <input ref={searchRef} className="multica-model-search" role="searchbox" value={query} placeholder={locale.t('model.searchPlaceholder')} aria-label={locale.t('model.searchPlaceholder')} aria-controls={`${id}-listbox`} aria-activedescendant={entries[activeIndex] ? `${id}-option-${activeIndex}` : undefined} onChange={(event) => setQuery(event.target.value)} onKeyDown={onListKeyDown} />
            <div id={`${id}-listbox`} className="multica-model-options" role="listbox" aria-labelledby={`${id}-label`}>
              {entries.length === 0 && <p className="multica-team-empty">{locale.t('model.empty')}</p>}
              {entries.map((entry, index) => {
                const group = entry.model?.provider || null;
                const heading = group && group !== lastGroup ? group : null;
                lastGroup = group;
                return (
                  <div key={entry.value || '__default__'}>
                    {heading && <div className="multica-model-group" role="presentation">{heading}</div>}
                    <div id={`${id}-option-${index}`} role="option" aria-selected={value === entry.value} data-active={activeIndex === index} data-model-id={entry.value} className="multica-model-option" onMouseEnter={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(entry.value)}>
                      <span className="multica-model-option-text"><strong>{entry.label}</strong>{entry.model ? <small>{entry.model.id}</small> : null}</span>
                      {entry.model?.isDefault ? <span className="multica-badge">{locale.t('common.default')}</span> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>, document.body)}
      </div>
      {onReasoningEffortChange && <>
        <Select label={effortLabel ?? locale.t('model.effortAria')} aria-label={effortLabel ?? locale.t('model.effortAria')} value={reasoningEffort} disabled={!value || efforts.length === 0} onChange={(event) => onReasoningEffortChange(event.target.value)}>
          <option value="">{locale.t('model.followDefault')}</option>{efforts.map((effort) => <option key={effort.id} value={effort.id}>{effort.label}</option>)}
        </Select>
        <p className="multica-model-catalog-note">{!value ? locale.t('model.effortNoModel') : efforts.length === 0 ? locale.t('model.effortUnsupported') : locale.t('model.effortDefault')}</p>
      </>}
      {catalogError && catalogStatus !== 'ready' ? <p className="multica-model-catalog-note" title={catalogError}>{locale.t('model.catalogError')}</p> : null}
    </div>
  );
}
