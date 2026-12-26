import type { InboxItemView } from '@multica/dsh/types';
import { InboxListItem } from './inbox-list-item.tsx';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function InboxList({ items, selectedId, onOpen, onArchive, onRestore }: {
  items: InboxItemView[];
  selectedId: string | null;
  onOpen: (item: InboxItemView) => void;
  onArchive: (item: InboxItemView) => void;
  onRestore: (item: InboxItemView) => void;
}) {
  const locale = useMulticaLocale();
  return <ul className="multica-inbox-list" aria-label={locale.t('inbox.listAria')}>{items.map((item) => <InboxListItem key={item.id} item={item} selected={selectedId === item.id} onOpen={() => onOpen(item)} onArchive={() => onArchive(item)} onRestore={() => onRestore(item)} />)}</ul>;
}
