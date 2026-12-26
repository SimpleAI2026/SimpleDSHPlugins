import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useAgents, useRuntimes, type AgentView } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { AgentDetailPage } from './agent-detail-page';
import { ManualCreateAgentPage } from '../create/manual-create-agent-page';

export function AgentsPage({ call, workspaceId, locale }: { call: HostCall; workspaceId: string; locale: TeamLocale }) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  const queryClient = useQueryClient();
  const agents = useAgents(call, workspaceId);
  const runtimes = useRuntimes(call, workspaceId);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'archived'>('active');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'detail' | 'create' | 'edit'>('detail');
  const [blockedArgs, setBlockedArgs] = useState<string[]>([]);
  const visible = (agents.data ?? []).filter((agent) => {
    if (filter === 'active' && agent.archivedAt) return false;
    if (filter === 'archived' && !agent.archivedAt) return false;
    const query = search.trim().toLowerCase();
    return !query || agent.name.toLowerCase().includes(query) || (agent.description ?? '').toLowerCase().includes(query);
  });
  const selected = visible.find((agent) => agent.id === selectedId) ?? visible[0] ?? null;

  async function saved(agent: AgentView, blocked: string[]) {
    setBlockedArgs(blocked);
    setSelectedId(agent.id);
    setMode('detail');
    await invalidateTeam(queryClient);
  }

  return <section className="multica-team-page">
    <header className="multica-team-page-header"><div><h1>{t.agentsTitle}</h1><p>{t.noAgentsBody}</p></div><div className="multica-detail-actions"><Button onClick={() => { void agents.refetch(); void runtimes.refetch(); }}>{t.refresh}</Button><Button variant="primary" onClick={() => { setBlockedArgs([]); setMode('create'); }}>{t.newAgent}</Button></div></header>
    {blockedArgs.length > 0 && <Notice tone="warning">{t.blockedArgs}: {blockedArgs.join(', ')}</Notice>}
    {agents.isError ? <Notice tone="error" actions={<Button onClick={() => void agents.refetch()}>{t.retry}</Button>}>{t.loadFailed}</Notice> : agents.isPending ? <div className="multica-detail-state" role="status">{t.loading}</div> : <div className="multica-team-split">
      <aside className="multica-team-sidebar"><div className="multica-team-list-tools"><input aria-label={t.searchAgents} placeholder={t.searchAgents} value={search} onChange={(event) => setSearch(event.target.value)} /><Select density="compact" aria-label={t.availability} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}><option value="all">{t.all}</option><option value="active">{t.active}</option><option value="archived">{t.archived}</option></Select></div>
        {visible.length ? <div className="multica-team-list">{visible.map((agent) => <button type="button"
 key={agent.id} className="multica-team-list-row" aria-pressed={selected?.id === agent.id} onClick={() => { setSelectedId(agent.id); setMode('detail'); }}><strong>{agent.name}</strong><span>{agent.runtimeStatus ? t[agent.runtimeStatus] : t.unavailable} · {agent.runtimeId ? runtimeName(agent.runtimeId, runtimes.data ?? []) : '—'}</span><small>{t[agent.workload]} · {localeRuntime.t("team.workloadSummary", { active: agent.activeRuns, queued: agent.queuedRuns })}</small></button>)}</div> : <p className="multica-team-empty">{search ? t.noMatches : t.noAgents}</p>}
      </aside>
      <div className="multica-team-content">{selected ? <AgentDetailPage call={call} workspaceId={workspaceId} locale={locale} agent={selected} runtimes={runtimes.data ?? []} onEdit={() => setMode('edit')} onChanged={(id) => { if (id) setSelectedId(id); }} /> : <div className="multica-detail-state"><h2>{t.noAgents}</h2><p>{t.noAgentsBody}</p></div>}</div>
    </div>}
    {(mode === 'create' || (mode === 'edit' && selected)) && <ManualCreateAgentPage
      key={mode === 'edit' ? selected?.id ?? 'missing' : 'new'}
      call={call}
      workspaceId={workspaceId}
      locale={locale}
      agent={mode === 'edit' ? selected : null}
      runtimes={runtimes.data ?? []}
      onClose={() => setMode('detail')}
      onSaved={(agent, blocked) => void saved(agent, blocked)}
    />}
  </section>;
}

function runtimeName(runtimeId: string, runtimes: Array<{ id: string; provider: string }>): string {
  return runtimes.find((runtime) => runtime.id === runtimeId)?.provider ?? runtimeId.slice(0, 8);
}
