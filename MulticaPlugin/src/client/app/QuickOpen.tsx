import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { HostCall, IssueView } from '../types.ts';
import { useAssignees } from '../api/multica-data.ts';
import { Modal } from '../ui/Modal.tsx';
import { useMulticaLocale } from './locale.ts';

export interface QuickOpenAction {
  id: string;
  label: string;
  run: () => void;
}

interface Item {
  key: string;
  kind: 'action' | 'issue' | 'agent' | 'squad';
  label: string;
  run: () => void;
}

const LIMIT = 8;

export function QuickOpen({ call, workspaceId, actions, onOpenIssue, onOpenAssignee, onClose }: {
  call: HostCall;
  workspaceId: string;
  actions: QuickOpenAction[];
  onOpenIssue: (issueId: string) => void;
  onOpenAssignee: (type: 'agent' | 'squad', id: string) => void;
  onClose: () => void;
}) {
  const locale = useMulticaLocale();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [enterPending, setEnterPending] = useState(false);
  const needle = query.trim().toLowerCase();
  const issues = useQuery({
    queryKey: ['issues', workspaceId, 'quick-open', needle],
    queryFn: () => call<{ items: IssueView[] }>('issue.list', { query: needle || undefined, limit: LIMIT }, { workspaceId }),
  });
  const assignees = useAssignees(call, workspaceId);
  const searching = issues.isFetching && !issues.data;

  const issueItems: Item[] = (issues.data?.items ?? []).map((issue) => ({ key: `issue:${issue.id}`, kind: 'issue', label: `${issue.identifier} · ${issue.title}`, run: () => onOpenIssue(issue.id) }));
  const teamItems: Item[] = needle ? (assignees.data ?? [])
    .filter((item) => item.type !== 'member' && item.name.toLowerCase().includes(needle)).slice(0, LIMIT)
    .map((item) => ({ key: `${item.type}:${item.id}`, kind: item.type as 'agent' | 'squad', label: item.name, run: () => onOpenAssignee(item.type as 'agent' | 'squad', item.id) })) : [];
  const actionItems: Item[] = actions.filter((action) => !needle || action.label.toLowerCase().includes(needle))
    .map((action) => ({ key: `action:${action.id}`, kind: 'action', label: action.label, run: action.run }));
  const items = needle ? [...issueItems, ...teamItems, ...actionItems] : [...actionItems, ...issueItems];
  const current = Math.min(active, Math.max(0, items.length - 1));

  function choose(item: Item | undefined) {
    if (!item) return;
    onClose();
    item.run();
  }

  // Enter pressed before the search answered applies to the answer, not to what happened to be listed.
  useEffect(() => {
    if (!enterPending || searching) return;
    setEnterPending(false);
    choose(items[current]);
  });

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (items.length) setActive((current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (searching) setEnterPending(true);
      else choose(items[current]);
    }
  }

  const selectedId = items[current] ? `${listId}-${current}` : undefined;
  useEffect(() => {
    if (selectedId) document.getElementById(selectedId)?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedId]);

  return <Modal title={locale.t('quick.title')} onClose={onClose} initialFocusRef={inputRef} closeLabel={locale.t('common.closeDialog')}>
    <div className="multica-quick-open">
      <input ref={inputRef} type="text" role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={selectedId} aria-label={locale.t('quick.placeholder')}
        placeholder={locale.t('quick.placeholder')} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); setEnterPending(false); }} onKeyDown={onKeyDown} />
      {searching && <p role="status">{locale.t('quick.searching')}</p>}
      {!searching && items.length === 0 && <p role="status">{locale.t('quick.empty')}</p>}
      <ul id={listId} role="listbox" aria-label={locale.t('quick.title')}>
        {items.map((item, index) => <li key={item.key} id={`${listId}-${index}`} role="option" aria-selected={index === current} onMouseMove={() => setActive(index)} onClick={() => choose(item)}>
          <span className="multica-quick-kind">{locale.t(`quick.kind.${item.kind}`)}</span><span>{item.label}</span>
        </li>)}
      </ul>
    </div>
  </Modal>;
}
