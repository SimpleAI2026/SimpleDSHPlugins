import { useId, useRef, useState, type RefObject } from 'react';
import { Button } from '@multica/dsh/ui/Button';
import { FormField } from '@multica/dsh/ui/FormField';
import { Popover } from '@multica/dsh/ui/Popover';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function InboxSnoozeMenu({ anchorRef, onClose, onSelect, onError }: {
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onSelect: (until: string) => void;
  onError: (message: string) => void;
}) {
  const locale = useMulticaLocale();
  const id = useId();
  const firstRef = useRef<HTMLButtonElement>(null);
  const [custom, setCustom] = useState('');
  const choices = [
    ['hour1', () => new Date(Date.now() + 3600000)],
    ['hour3', () => new Date(Date.now() + 10800000)],
    ['tomorrow', () => { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(9, 0, 0, 0); return date; }],
  ] as const;
  return <Popover anchorRef={anchorRef} onClose={onClose} role="menu" ariaLabel={locale.t('inbox.snooze.aria')} className="multica-snooze-menu" preferredWidth={280} maxHeight={320} initialFocusRef={firstRef}>
    {choices.map(([key, resolve], index) => <button key={key} ref={index === 0 ? firstRef : undefined} className="multica-menu-item" type="button" role="menuitem" onClick={() => onSelect(resolve().toISOString())}>{locale.t(`inbox.snooze.${key}`)}</button>)}
    <div className="multica-snooze-custom" role="group">
      <FormField label={locale.t('inbox.snooze.custom')} htmlFor={`${id}-custom`}>
        <input id={`${id}-custom`} type="datetime-local" value={custom} onChange={(event) => setCustom(event.target.value)} />
      </FormField>
      <Button size="sm" disabled={!custom} onClick={() => {
        const date = new Date(custom);
        if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) { onError(locale.t('inbox.snooze.futureError')); return; }
        onSelect(date.toISOString());
      }}>{locale.t('inbox.snooze.apply')}</Button>
    </div>
  </Popover>;
}
