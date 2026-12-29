import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useAgentRuns, type AgentView, type RuntimeView } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import { Badge } from '@multica/dsh/ui/Badge';
import { Button } from '@multica/dsh/ui/Button';
import { ConfirmDialog } from '@multica/dsh/ui/ConfirmDialog';
import { Notice } from '@multica/dsh/ui/Notice';
import { PropertyGrid } from '@multica/dsh/ui/Section';
import { OverflowMenu } from '@multica/dsh/ui/OverflowMenu';
import { AgentChatPanel } from '@multica/dsh/app/AgentChatPanel';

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
    <header className="multica-agent-detail-header"><div><h2>{agent.name}</h2><p>{agent.description || agent.instructions || '—'}</p></div><div className="multica-agent-badges"><Badge tone={agent.runtimeStatus === 'online' ? 'success' : 'neutral'}>{agent.runtimeStatus ? t[agent.runtimeStatus] : t.unavailable}</Badge><Badge tone={agent.workload === 'working' ? 'warning' : 'neutral'}>{t[agent.workload]}</Badge></div></header>
    {agent.archivedAt && <Notice tone="warning">{t.archived}: {localeRuntime.formatDate(agent.archivedAt)}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="multica-detail-actions">
      {!agent.archivedAt && <Button onClick={onEdit} disabled={pending}>{t.edit}</Button>}
      {agent.archivedAt && <Button onClick={() => void action('agent.restore', { id: agent.id })} disabled={pending}>{t.restore}</Button>}
      <OverflowMenu label={localeRuntime.t('team.moreActions')} items={[
        { id: 'copy', label: t.copy, disabled: pending, onSelect: () => void duplicate() },
        ...(agent.archivedAt ? [] : [{ id: 'archive', label: t.archive, danger: true, disabled: pending, onSelect: () => setConfirmArchive(true) }]),
      ]} />
    </div>
    <AgentChatPanel key={agent.id} call={call} workspaceId={workspaceId} agent={agent} runtime={runtime} onEditAgent={onEdit} />
    <section className="multica-team-section"><h2>{t.runtimeModel}</h2><PropertyGrid items={[
      { label: t.runtime, value: runtime ? `${providerDisplayName(runtime.provider)} · ${runtime.machineName}` : '—' },
      { label: t.model, value: <code>{agent.model ?? '—'}</code> },
      { label: t.modelEffort, value: <code>{agent.reasoningEffort ?? '—'}</code> },
      { label: t.concurrency, value: agent.maxConcurrentTasks },
      { label: t.workdirMode, value: { auto: t.workdirAuto, worktree: t.worktree, in_place: t.inPlace }[agent.workdirMode] },
      { label: t.permission, value: agent.permissionMode === 'default' ? t.defaultPermission : t.autonomous },
      { label: t.workdirPath, value: <code>{agent.workdirPath ?? '—'}</code> },
    ]} /></section>
    <section className="multica-team-section"><h2>{t.access}</h2><p>{agent.environment.persistent ? t.persistent : t.processOnly}</p>{agent.environment.keys.length ? <ul className="multica-env-list">{agent.environment.keys.map((key) => <li key={key}><code>{key}=••••••••</code></li>)}</ul> : <p>—</p>}</section>
    <section className="multica-team-section"><h2>{t.currentWork}</h2>{activeRuns.length ? <RunRows runs={activeRuns} /> : <p>{t.noRuns}</p>}</section>
    <section className="multica-team-section"><h2>{t.recentWork}</h2>{recentRuns.length ? <RunRows runs={recentRuns} /> : <p>{t.noRuns}</p>}</section>
    {confirmArchive && <ConfirmDialog title={t.confirmArchive} onClose={() => setConfirmArchive(false)} confirmLabel={t.archive} onConfirm={async () => {
      await call('agent.archive', { id: agent.id }, { workspaceId, requestId: crypto.randomUUID() });
      await invalidateTeam(queryClient);
      onChanged(agent.id);
    }}><p>{localeRuntime.t('team.archiveAgentBody', { name: agent.name, count: activeRuns.length })}</p></ConfirmDialog>}
  </article>;
}

function RunRows({ runs }: { runs: Array<{ id: string; issueId: string | null; status: string; createdAt: string; output: string | null; error: string | null; triggerType?: string; issueIdentifier?: string | null }> }) {
  const localeRuntime = useMulticaLocale();
  return <ul className="multica-run-summary-list">{runs.map((run) => <li key={run.id}><Badge tone={run.status === 'completed' ? 'success' : run.status === 'failed' ? 'danger' : run.status === 'running' ? 'warning' : 'neutral'}>{localeRuntime.runStatusLabel(run.status)}</Badge><div><strong className="multica-run-summary-text">{run.output || run.error || run.id.slice(0, 8)}</strong><small>{run.triggerType === 'chat' ? localeRuntime.t('enum.trigger.chat') : run.issueIdentifier ?? '—'} · {localeRuntime.formatDate(run.createdAt)}</small></div></li>)}</ul>;
}
