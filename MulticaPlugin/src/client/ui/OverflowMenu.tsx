import { useEffect, useRef, useState } from 'react';
import { Button } from './Button.tsx';
import { Popover } from './Popover.tsx';
import { UiIcon } from './Icons.tsx';

export interface OverflowMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

function MenuItems({ items, onSelect }: { items: OverflowMenuItem[]; onSelect: (item: OverflowMenuItem) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  // Once per opening; a re-render of the owner must not pull focus back to the first item.
  useEffect(() => { listRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(); }, []);
  return <div ref={listRef} className="multica-menu">
    {items.map((item) => <button type="button" role="menuitem" key={item.id} data-danger={item.danger || undefined} disabled={item.disabled} onClick={() => onSelect(item)}>{item.label}</button>)}
  </div>;
}

/** Infrequent and destructive actions behind one keyboard-accessible button. */
export function OverflowMenu({ label, items }: { label: string; items: OverflowMenuItem[] }) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <Button ref={anchorRef} variant="icon" className="multica-menu-trigger" aria-label={label} title={label}
      aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <UiIcon name="more" size={16} />
    </Button>
    {open && <Popover anchorRef={anchorRef} role="menu" ariaLabel={label} preferredWidth={200} placement="bottom-end"
      onClose={(reason) => { if (reason === 'programmatic') anchorRef.current?.focus(); setOpen(false); }}>
      <MenuItems items={items} onSelect={(item) => {
        setOpen(false);
        // A dialog opened by the item hands focus back to the trigger when it closes.
        anchorRef.current?.focus();
        item.onSelect();
      }} />
    </Popover>}
  </>;
}
