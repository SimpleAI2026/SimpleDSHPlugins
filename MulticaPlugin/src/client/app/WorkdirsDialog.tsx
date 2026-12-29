import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ManagedWorkdir } from '../../shared/contracts/actions.ts';
import type { HostCall } from '../types.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Notice } from '../ui/Notice.tsx';
import { useMulticaLocale } from './locale.ts';

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** The managed worktrees of the workspace, with confirmed removal. */
export function WorkdirsDialog({ call, workspaceId, onClose }: { call: HostCall; workspaceId: string; onClose: () => void }) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<ManagedWorkdir | null>(null);
  // Measuring directories is not cheap, so this is only read while the dialog is open.
  const query = useQuery({
    queryKey: ['workdirs', workspaceId],
    queryFn: ({ signal }) => call('workdir.list', {}, { workspaceId, signal }),
    gcTime: 0,
  });
  const items = query.data?.items ?? [];
  const owner = (item: ManagedWorkdir) => item.issueIdentifier ? `${item.issueIdentifier} · ${item.issueTitle}` : locale.t('activity.chat');

  return <Modal title={locale.t('workdirs.title')} description={locale.t('workdirs.description')} size="wide" onClose={onClose} closeLabel={locale.t('common.closeDialog')}
    footer={<><Button busy={query.isFetching && !query.isPending} onClick={() => void query.refetch()}>{locale.t('workdirs.refresh')}</Button><Button onClick={onClose}>{locale.t('common.close')}</Button></>}>
    {query.isPending && <EmptyState title={locale.t('workdirs.loading')} loading />}
    {query.isError && <Notice tone="error" actions={<Button onClick={() => void query.refetch()}>{locale.t('common.retry')}</Button>}>{locale.errorMessage(query.error)}</Notice>}
    {query.data && items.length === 0 && <EmptyState title={locale.t('workdirs.empty')} />}
    {items.length > 0 && <ul className="multica-workdirs">
      {items.map((item) => <li key={item.path}>
        <div className="multica-workdir-head">
          <strong>{owner(item)}</strong>
          <Badge tone={item.state === 'clean' ? 'neutral' : 'warning'}>{locale.t(`workdirs.state.${item.state}`)}</Badge>
        </div>
        <p>{[item.agentName, item.branch, item.sizeBytes === null ? locale.t('workdirs.sizeUnknown') : formatSize(item.sizeBytes), locale.formatDate(item.lastUsedAt)].filter(Boolean).join(' · ')}</p>
        <code title={item.path}>{item.path}</code>
        <div className="multica-workdir-actions">
          {item.inUseBy.length > 0 && <span>{locale.t('workdirs.inUse', { runs: item.inUseBy.map((id) => id.slice(0, 8)).join(', ') })}</span>}
          <Button size="sm" variant="danger" disabled={item.inUseBy.length > 0} aria-label={`${locale.t('common.delete')} ${owner(item)}`} onClick={() => setRemoving(item)}>{locale.t('common.delete')}</Button>
        </div>
      </li>)}
    </ul>}
    {removing && <ConfirmDialog title={locale.t('workdirs.removeTitle')} onClose={() => setRemoving(null)} confirmLabel={locale.t(removing.state === 'clean' ? 'workdirs.remove' : 'workdirs.discard')}
      onConfirm={async () => {
        try {
          await call('workdir.remove', { path: removing.path, confirm: true, ...(removing.state === 'clean' ? {} : { discardChanges: true }) }, { workspaceId });
        } finally {
          // Also after a refusal: the list then shows why.
          await queryClient.invalidateQueries({ queryKey: ['workdirs', workspaceId] });
        }
      }}>
      <p>{owner(removing)}</p>
      <p><code>{removing.path}</code></p>
      {removing.state !== 'clean' && <Notice tone="warning">{locale.t(removing.state === 'dirty' ? 'workdirs.dirtyWarning' : 'workdirs.unknownWarning')}</Notice>}
      <p>{locale.t(removing.issueIdentifier ? 'workdirs.removeBody' : 'workdirs.removeChatBody')}</p>
    </ConfirmDialog>}
  </Modal>;
}
