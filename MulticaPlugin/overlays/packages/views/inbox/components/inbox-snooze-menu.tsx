import { useState } from 'react';
import { Button } from '@multica/dsh/ui/Button';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function InboxSnoozeMenu({ onSelect, onError }: { onSelect: (until: string) => void; onError: (message: string) => void }) {
  const locale = useMulticaLocale();
  const [custom, setCustom] = useState('');
  const choices = [
    ['hour1', () => new Date(Date.now() + 3600000)],
    ['hour3', () => new Date(Date.now() + 10800000)],
    ['tomorrow', () => { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(9, 0, 0, 0); return date; }],
  ] as const;
  return (
    <div className="multica-snooze-menu" role="menu" aria-label={locale.t('inbox.snooze.aria')}>
      {choices.map(([key, resolve]) => <button key={key} type="button" role="menuitem" onClick={() => onSelect(resolve().toISOString())}>{locale.t(`inbox.snooze.${key}`)}</button>)}
      <label>{locale.t('inbox.snooze.custom')}<input type="datetime-local" value={custom} onChange={(event) => setCustom(event.target.value)} /></label>
      <Button disabled={!custom} onClick={() => {
        const date = new Date(custom);
        if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) { onError(locale.t('inbox.snooze.futureError')); return; }
        onSelect(date.toISOString());
      }}>{locale.t('inbox.snooze.apply')}</Button>
    </div>
  );
}
