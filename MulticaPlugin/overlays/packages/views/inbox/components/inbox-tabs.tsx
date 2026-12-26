import type { KeyboardEvent } from 'react';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export type InboxTab = 'inbox' | 'snoozed' | 'archived';

const TABS: readonly InboxTab[] = ['inbox', 'snoozed', 'archived'];

export function InboxTabs({ current, unread, onChange, panelId }: { current: InboxTab; unread: number; onChange: (tab: InboxTab) => void; panelId: string }) {
  const locale = useMulticaLocale();
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = TABS.indexOf(current);
    const nextIndex = event.key === 'ArrowRight' ? (currentIndex + 1) % TABS.length : event.key === 'ArrowLeft' ? (currentIndex + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    onChange(TABS[nextIndex]!);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
  }
  return (
    <div className="multica-inbox-tabs" role="tablist" aria-label={locale.t('inbox.tabs.aria')} onKeyDown={onKeyDown}>
      {TABS.map((tab) => (
        <button key={tab} id={`${panelId}-${tab}`} type="button" role="tab" aria-selected={current === tab} aria-controls={panelId} tabIndex={current === tab ? 0 : -1} onClick={() => onChange(tab)}>
          {tab === 'inbox' ? `${locale.t('inbox.tabs.inbox')} ${unread}` : locale.t(`inbox.tabs.${tab}`)}
        </button>
      ))}
    </div>
  );
}
