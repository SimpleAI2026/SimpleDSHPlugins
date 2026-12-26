import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useAgents, useSquads, type SquadView } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { fill, useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';
import { SquadDetailPage } from './squad-detail-page';

export function SquadsPage({ call, workspaceId, locale }: { call: HostCall; workspaceId: string; locale: TeamLocale }) {
  const t = useTeamCopy();
  const queryClient = useQueryClient();
  const squads = useSquads(call, workspaceId);
  const agents = useAgents(call, workspaceId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'detail' | 'create' | 'edit'>('detail');
  const selected = squads.data?.find((squad) => squad.id === selectedId) ?? squads.data?.find((squad) => !squad.archivedAt) ?? squads.data?.[0] ?? null;

  async function changed(squad?: SquadView) {
    if (squad) setSelectedId(squad.id);
    setMode('detail');
    await invalidateTeam(queryClient);
  }

  return <section className="multica-team-page">
    <header className="multica-team-page-header"><div><h1>{t.squadsTitle}</h1><p>{t.squadsBody}</p></div><Button variant="primary" disabled={agents.isError || agents.isPending} onClick={() => setMode('create')}>{t.newSquad}</Button></header>
    {agents.isError && <Notice tone="error" actions={<Button onClick={() => void agents.refetch()}>{t.retry}</Button>}>{t.loadFailed}</Notice>}
    {squads.isError ? <Notice tone="error" actions={<Button onClick={() => void squads.refetch()}>{t.retry}</Button>}>{t.loadFailed}</Notice> : squads.isPending || agents.isPending ? <div className="multica-detail-state" role="status">{t.loading}</div> : <div className="multica-team-split">
      <aside className="multica-team-sidebar">{squads.data?.length ? <div className="multica-team-list">{squads.data.map((squad) => <button type="button"
 key={squad.id} className="multica-team-list-row" aria-pressed={selected?.id === squad.id} onClick={() => { setSelectedId(squad.id); setMode('detail'); }}><strong>{squad.name}</strong><span>{t.leader}: {squad.members.find((member) => member.leader)?.name ?? '—'}</span><small>{squad.archivedAt ? t.archived : squad.leaderAvailable ? t.online : t.leaderUnavailable} · {fill(t.memberCount, { count: squad.members.length })}</small></button>)}</div> : <p className="multica-team-empty">{t.noSquads}</p>}</aside>
      <div className="multica-team-content">{(selected || mode === 'create') && <SquadDetailPage key={mode === 'create' ? 'new' : `${selected?.id}:${mode}`} call={call} workspaceId={workspaceId} locale={locale} squad={mode === 'create' ? null : selected} agents={agents.data ?? []} editing={mode !== 'detail'} onEdit={() => setMode('edit')} onClose={() => setMode('detail')} onSaved={(squad) => void changed(squad)} onArchived={() => void changed()} />}</div>
    </div>}
  </section>;
}
