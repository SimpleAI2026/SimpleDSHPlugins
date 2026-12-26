import { useRef, type KeyboardEvent } from 'react';
import { AreaIcon } from '@multica/dsh/ui/AreaIcon';
import type { MulticaArea } from '@multica/dsh/app/MulticaShell';

export function MulticaPanelNav({ areas, current, labels, unreadInbox, localMode, onChange }: {
  areas: readonly MulticaArea[];
  current: MulticaArea;
  labels: Record<MulticaArea, string>;
  unreadInbox: number;
  localMode: string;
  onChange: (area: MulticaArea) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % areas.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + areas.length - 1) % areas.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = areas.length - 1;
    else return;
    event.preventDefault();
    onChange(areas[next]!);
    refs.current[next]?.focus();
  }
  return (
    <nav className="multica-nav" aria-label="Multica">
      {areas.map((area, index) => (
        <button key={area} ref={(element) => { refs.current[index] = element; }} type="button" className="multica-nav-item" aria-label={labels[area]} aria-current={current === area ? 'page' : undefined} onClick={() => onChange(area)} onKeyDown={(event) => navigate(event, index)}>
          <AreaIcon area={area} /><span className="multica-nav-label">{labels[area]}</span>{area === 'inbox' && unreadInbox > 0 && <span className="multica-unread-badge" aria-label={`${unreadInbox} unread notifications`}>{unreadInbox}</span>}
        </button>
      ))}
      <div className="multica-nav-spacer" /><span className="multica-local-mode">{localMode}</span>
    </nav>
  );
}
