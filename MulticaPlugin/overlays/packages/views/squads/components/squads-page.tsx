import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useAgents, useRuntimes, useSquads, type SquadView } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { fill, useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { Button } from '@multica/dsh/ui/Button';
import { EmptyState } from '@multica/dsh/ui/EmptyState';
import { Notice } from '@multica/dsh/ui/Notice';
import { PageHeader } from '@multica/dsh/ui/PageHeader';
import { SquadDetailPage } from './squad-detail-page';

export function SquadsPage({ call, workspaceId, locale, focusId = null, onFocusConsumed }: { call: HostCall; workspaceId: string; locale: TeamLocale; focusId?: string | null; onFocusConsumed?: () => void }) {
  const t = useTeamCopy();
  const queryClient = useQueryClient();
  const squads = useSquads(call, workspaceId);
  const agents = useAgents(call, workspaceId, true);
  const runtimes = useRuntimes(call, workspaceId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'detail' | 'create' | 'edit'>('detail');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  useEffect(() => {
    if (!focusId) return;
    setSelectedId(focusId);
    setMode('detail');
    setMobileDetailOpen(true);
    onFocusConsumed?.();
  }, [focusId]);
  const selected = squads.data?.find((squad) => squad.id === selectedId) ?? squads.data?.find((squad) => !squad.archivedAt) ?? squads.data?.[0] ?? null;

  async function changed(squad?: SquadView) {
    if (squad) setSelectedId(squad.id);
    setMode('detail');
    await invalidateTeam(queryClient);
  }

  return <section className="multica-team-page">
    <PageHeader title={t.squadsTitle} subtitle={t.squadsBody} actions={<Button variant="primary" disabled={agents.isError || agents.isPending} onClick={() => { setMode('create'); setMobileDetailOpen(true); }}>{t.newSquad}</Button>} />
    {agents.isError && <Notice tone="error" actions={<Button onClick={() => void agents.refetch()}>{t.retry}</Button>}>{t.loadFailed}</Notice>}
    {squads.isError ? <Notice tone="error" actions={<Button onClick={() => void squads.refetch()}>{t.retry}</Button>}>{t.loadFailed}</Notice> : squads.isPending || agents.isPending ? <div className="multica-detail-state" role="status">{t.loading}</div> : <div className="multica-team-split" data-detail-open={mobileDetailOpen}>
      <aside className="multica-team-sidebar">{squads.data?.length ? <div className="multica-team-list">{squads.data.map((squad) => <button type="button"
 key={squad.id} className="multica-team-list-row" aria-pressed={selected?.id === squad.id} onClick={() => { setSelectedId(squad.id); setMode('detail'); setMobileDetailOpen(true); }}><strong>{squad.name}</strong><span>{t.leader}: {squad.members.find((member) => member.leader)?.name ?? '—'}</span><small>{squad.archivedAt ? t.archived : squad.leaderAvailable ? t.online : t.leaderUnavailable} · {fill(t.memberCount, { count: squad.members.length })}</small></button>)}</div> : <p className="multica-team-empty">{t.noSquads}</p>}</aside>
      <div className="multica-team-content">
        <Button variant="quiet" size="sm" className="multica-team-mobile-back" onClick={() => { setMobileDetailOpen(false); setMode('detail'); }}>{t.back}</Button>
        {(selected || mode === 'create') ? <SquadDetailPage key={mode === 'create' ? 'new' : `${selected?.id}:${mode}`} call={call} workspaceId={workspaceId} locale={locale} squad={mode === 'create' ? null : selected} agents={agents.data ?? []} runtimes={runtimes.data ?? []} editing={mode !== 'detail'} onEdit={() => setMode('edit')} onClose={() => setMode('detail')} onSaved={(squad) => void changed(squad)} onArchived={() => void changed()} /> : <EmptyState title={t.noSquads} description={t.squadsBody} />}
      </div>
    </div>}
  </section>;
}
