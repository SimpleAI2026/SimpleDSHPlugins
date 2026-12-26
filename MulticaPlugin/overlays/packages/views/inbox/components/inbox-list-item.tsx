import type { InboxItemView } from '@multica/dsh/types';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function InboxListItem({ item, selected, onOpen, onArchive, onRestore }: {
  item: InboxItemView;
  selected: boolean;
  onOpen: () => void;
  onArchive: () => void;
  onRestore: () => void;
}) {
  const locale = useMulticaLocale();
  const id = item.identifier ?? item.id;
  const typeLabel = locale.has(`inbox.type.${item.type}`) ? locale.t(`inbox.type.${item.type}`) : locale.t('inbox.type.unknown');
  const status = typeof item.details?.status === 'string' && locale.has(`enum.status.${item.details.status}`) ? locale.statusLabel(item.details.status) : null;
  const property = typeof item.details?.property === 'string' && locale.has(`inbox.property.${item.details.property}`) ? locale.t(`inbox.property.${item.details.property}`) : locale.t('inbox.property.unknown');
  const body = item.type === 'status_changed' && status ? locale.t('inbox.body.status_changedValue', { status }) : locale.has(`inbox.body.${item.type}`) ? locale.t(`inbox.body.${item.type}`, { property }) : locale.t('inbox.body.unknown');
  return (
    <li className="multica-inbox-row" data-notification-id={item.id} data-read={item.read} data-severity={item.severity}>
      <button type="button" className="multica-inbox-open" aria-label={locale.t(item.read ? 'inbox.openAria' : 'inbox.openUnreadAria', { id })} aria-current={selected ? 'true' : undefined} onClick={onOpen}>
        <span className="multica-inbox-row-top"><span className="multica-unread-dot" aria-hidden="true" />{item.identifier}<time>{locale.formatDate(item.createdAt)}</time></span>
        <strong>{item.title}</strong>
        <span className="multica-inbox-summary">{body}{item.updateCount > 1 ? ` · ${locale.t('inbox.updates', { count: item.updateCount })}` : ''}</span>
        <span className="multica-inbox-meta">{item.issueStatus ? locale.statusLabel(item.issueStatus) : typeLabel}{item.updates > 0 ? ` · ${locale.t('inbox.whileSnoozed', { count: item.updates })}` : ''}</span>
      </button>
      {item.archived || item.snoozedUntil ? <button type="button" className="multica-row-action" aria-label={locale.t('inbox.restoreAria', { id })} onClick={onRestore}>{locale.t('inbox.restore')}</button> : <button type="button" className="multica-row-action" aria-label={locale.t('inbox.archiveAria', { id })} onClick={onArchive}>{locale.t('inbox.archive')}</button>}
    </li>
  );
}
