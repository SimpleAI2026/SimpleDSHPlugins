import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useAgentRuns, type AgentView, type RuntimeView } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import { Badge } from '@multica/dsh/ui/Badge';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';
import { Modal } from '@multica/dsh/ui/Modal';

export function AgentDetailPage({ call, workspaceId, locale, agent, runtimes, onEdit, onChanged }: {
  call: HostCall;
  workspaceId: string;
  locale: TeamLocale;
  agent: AgentView;
  runtimes: RuntimeView[];
  onEdit: () => void;
  onChanged: (agentId?: string) => void;
}) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  const queryClient = useQueryClient();
  const runs = useAgentRuns(call, workspaceId, agent.id);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const runtime = runtimes.find((item) => item.id === agent.runtimeId) ?? null;
  const activeRuns = runs.data?.filter((run) => ['queued', 'dispatched', 'running'].includes(run.status)) ?? [];
  const recentRuns = runs.data?.filter((run) => !activeRuns.some((active) => active.id === run.id)).slice(0, 8) ?? [];

  async function action(name: string, payload: Record<string, unknown>, nextId?: string) {
    setPending(true); setError(null);
    try { await call(name, payload, { workspaceId, requestId: crypto.randomUUID() }); await invalidateTeam(queryClient); onChanged(nextId); }
    catch (cause) { setError(localeRuntime.errorMessage(cause)); }
    finally { setPending(false); }
  }

  async function duplicate() {
    setPending(true); setError(null);
    try { const result = await call<{ agent: AgentView }>('agent.copy', { id: agent.id, name: localeRuntime.t('team.copyName', { name: agent.name }) }, { workspaceId, requestId: crypto.randomUUID() }); await invalidateTeam(queryClient); onChanged(result.agent.id); }
    catch (cause) { setError(localeRuntime.errorMessage(cause)); }
    finally { setPending(false); }
  }

  return <article className="multica-team-detail">
    <header className="multica-agent-detail-header"><div><h1>{agent.name}</h1><p>{agent.description || agent.instructions || '—'}</p></div><div className="multica-agent-badges"><Badge tone={agent.runtimeStatus === 'online' ? 'success' : 'neutral'}>{agent.runtimeStatus ? t[agent.runtimeStatus] : t.unavailable}</Badge><Badge tone={agent.workload === 'working' ? 'warning' : 'neutral'}>{t[agent.workload]}</Badge></div></header>
    {agent.archivedAt && <Notice tone="warning">{t.archived}: {localeRuntime.formatDate(agent.archivedAt)}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="multica-detail-actions">
      {!agent.archivedAt && <Button onClick={onEdit} disabled={pending}>{t.edit}</Button>}
      <Button onClick={() => void duplicate()} disabled={pending}>{t.copy}</Button>
      {agent.archivedAt ? <Button onClick={() => void action('agent.restore', { id: agent.id })} disabled={pending}>{t.restore}</Button> : <Button variant="danger" onClick={() => setConfirmArchive(true)} disabled={pending}>{t.archive}</Button>}
    </div>
    <section className="multica-team-section"><h2>{t.runtimeModel}</h2><dl className="multica-property-grid">
      <div><dt>{t.runtime}</dt><dd>{runtime ? `${providerDisplayName(runtime.provider)} · ${runtime.machineName}` : '—'}</dd></div>
      <div><dt>{t.model}</dt><dd><code>{agent.model ?? '—'}</code></dd></div>
      <div><dt>{t.modelEffort}</dt><dd><code>{agent.reasoningEffort ?? '—'}</code></dd></div>
      <div><dt>{t.concurrency}</dt><dd>{agent.maxConcurrentTasks}</dd></div>
      <div><dt>{t.workdirMode}</dt><dd>{agent.workdirMode === 'worktree' ? t.worktree : t.inPlace}</dd></div>
      <div><dt>{t.permission}</dt><dd>{agent.permissionMode === 'default' ? t.defaultPermission : t.autonomous}</dd></div>
      <div><dt>{t.workdirPath}</dt><dd><code>{agent.workdirPath ?? '—'}</code></dd></div>
    </dl></section>
    <section className="multica-team-section"><h2>{t.access}</h2><p>{agent.environment.persistent ? t.persistent : t.processOnly}</p>{agent.environment.keys.length ? <ul className="multica-env-list">{agent.environment.keys.map((key) => <li key={key}><code>{key}=••••••••</code></li>)}</ul> : <p>—</p>}</section>
    <section className="multica-team-section"><h2>{t.currentWork}</h2>{activeRuns.length ? <RunRows runs={activeRuns} /> : <p>{t.noRuns}</p>}</section>
    <section className="multica-team-section"><h2>{t.recentWork}</h2>{recentRuns.length ? <RunRows runs={recentRuns} /> : <p>{t.noRuns}</p>}</section>
    {confirmArchive && <Modal title={t.confirmArchive} onClose={() => setConfirmArchive(false)} busy={pending} size="confirm" closeLabel={localeRuntime.t('common.closeDialog')} footer={<><Button onClick={() => setConfirmArchive(false)} disabled={pending}>{t.cancel}</Button><Button variant="danger" busy={pending} onClick={() => { void action('agent.archive', { id: agent.id }).then(() => setConfirmArchive(false)); }}>{t.archive}</Button></>}><div className="multica-delete-confirm"><p>{localeRuntime.t('team.archiveAgentBody', { name: agent.name, count: activeRuns.length })}</p></div></Modal>}
  </article>;
}

function RunRows({ runs }: { runs: Array<{ id: string; issueId: string | null; status: string; createdAt: string; output: string | null; error: string | null }> }) {
  const localeRuntime = useMulticaLocale();
  return <ul className="multica-run-summary-list">{runs.map((run) => <li key={run.id}><span className="multica-status-badge" data-run-status={run.status}>{localeRuntime.runStatusLabel(run.status)}</span><div><strong>{run.output || run.error || run.id.slice(0, 8)}</strong><small>{run.issueId ?? '—'} · {localeRuntime.formatDate(run.createdAt)}</small></div></li>)}</ul>;
}
