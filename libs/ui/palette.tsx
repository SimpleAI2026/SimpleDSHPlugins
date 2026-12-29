import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Modal } from './dialog.tsx';

export interface PaletteItem {
  id: string;
  label: string;
  hint?: ReactNode;
  icon?: ReactNode;
}

/** 输入过滤 + 键盘选择的列表弹窗，用于快速打开、命令面板、选目标等。 */
export function Palette({ title, placeholder, query, onQueryChange, items, onPick, onClose, empty = '没有匹配项' }: {
  title: string;
  placeholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  items: PaletteItem[];
  onPick: (item: PaletteItem) => void;
  onClose: () => void;
  empty?: string;
}) {
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const active = Math.min(index, Math.max(0, items.length - 1));

  useEffect(() => { setIndex(0); }, [query]);
  useEffect(() => { activeRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [active]);

  return (
    <Modal title={title} onClose={onClose} initialFocusRef={inputRef}>
      <input
        ref={inputRef}
        className="dshx-input"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
        aria-label={placeholder}
        placeholder={placeholder}
        spellCheck={false}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            setIndex(items.length ? (active + delta + items.length) % items.length : 0);
          } else if (event.key === 'Enter' && items[active]) {
            event.preventDefault();
            onPick(items[active]!);
          }
        }}
      />
      <div id={listId} role="listbox" aria-label={title} className="dshx-palette-list">
        {items.length === 0 && <div className="dshx-palette-empty">{empty}</div>}
        {items.map((item, i) => (
          <button
            key={item.id}
            id={`${listId}-${i}`}
            ref={i === active ? activeRef : undefined}
            type="button"
            role="option"
            aria-selected={i === active}
            tabIndex={-1}
            className="dshx-palette-item"
            onMouseMove={() => setIndex(i)}
            onClick={() => onPick(item)}
          >
            {item.icon}
            <span className="dshx-palette-label">{item.label}</span>
            {item.hint ? <span className="dshx-palette-hint">{item.hint}</span> : null}
          </button>
        ))}
      </div>
    </Modal>
  );
}
