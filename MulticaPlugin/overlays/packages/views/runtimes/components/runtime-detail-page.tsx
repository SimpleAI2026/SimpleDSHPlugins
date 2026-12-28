import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useAgents, useRuntimes, type AgentView, type RuntimeView } from '@multica/dsh/api/team-data';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import { AgentChatPanel } from '@multica/dsh/app/AgentChatPanel';
import { Badge } from '@multica/dsh/ui/Badge';
import { Button } from '@multica/dsh/ui/Button';
import { EmptyState } from '@multica/dsh/ui/EmptyState';
import { Notice } from '@multica/dsh/ui/Notice';
import { SelectableList } from '@multica/dsh/ui/MasterDetail';
import { TextField } from '@multica/dsh/ui/TextField';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import type { HostCall } from '@multica/dsh/types';
import { ManualCreateAgentPage } from '../../agents/create/manual-create-agent-page.tsx';

export function RuntimeDetailPage({ runtime, locale, call, workspaceId }: {
  runtime: RuntimeView;
  locale: TeamLocale;
  call?: HostCall;
  workspaceId?: string;
}) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  const queryClient = useQueryClient();
  const [bundle, setBundle] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installNotice, setInstallNotice] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const generation = useRef(0);
  const [selectedChatAgentId, setSelectedChatAgentId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);

  const agentsQuery = useAgents(call as HostCall, call && workspaceId ? workspaceId : undefined, true);
  const runtimesQuery = useRuntimes(call as HostCall, call && workspaceId ? workspaceId : undefined);
  const boundAgents = useMemo(() => (agentsQuery.data ?? []).filter((item) => item.runtimeId === runtime.id), [agentsQuery.data, runtime.id]);
  const activeBoundAgents = useMemo(() => boundAgents.filter((item) => !item.archivedAt), [boundAgents]);
  const archivedBoundAgents = useMemo(() => boundAgents.filter((item) => item.archivedAt), [boundAgents]);
  const effectiveSelectedId = selectedChatAgentId && boundAgents.some((item) => item.id === selectedChatAgentId)
    ? selectedChatAgentId
    : activeBoundAgents[0]?.id ?? archivedBoundAgents[0]?.id ?? null;
  const selectedAgent = boundAgents.find((item) => item.id === effectiveSelectedId) ?? null;
  const formRuntimes = runtimesQuery.data?.length ? runtimesQuery.data : [runtime];

  useEffect(() => {
    generation.current += 1;
    setBundle('');
    setConfirmed(false);
    setInstalling(false);
    setInstallNotice(null);
    setSelectedChatAgentId(null);
    setCreateOpen(false);
    setFocusNonce(0);
  }, [runtime.id]);

  const capabilities = [
    [t.protocol, runtime.capabilities.structuredEvents],
    [t.resume, runtime.capabilities.resume],
    [t.steering, runtime.capabilities.steering],
    [t.interrupt, runtime.capabilities.interrupt],
  ] as const;

  async function installProfile() {
    if (!call || !workspaceId || !bundle.trim() || !confirmed) return;
    const requestGeneration = generation.current;
    setInstalling(true);
    setInstallNotice(null);
    try {
      const result = await call<{ install: { installed: boolean; reason: string }; probe: { status: string } }>('runtime.installProfile', {
        id: runtime.id,
        bundle: bundle.trim(),
        confirm: confirmed,
      }, { workspaceId, requestId: crypto.randomUUID() });
      if (requestGeneration !== generation.current) return;
      setInstallNotice(result.install.installed
        ? { tone: result.probe.status === 'online' ? 'success' : 'warning', text: localeRuntime.t('team.dshInstallDone', { status: result.probe.status }) }
        : { tone: 'warning', text: localeRuntime.t('team.dshInstallRefused', { reason: result.install.reason }) });
      await invalidateTeam(queryClient);
    } catch (cause) {
      if (requestGeneration === generation.current) setInstallNotice({ tone: 'error', text: localeRuntime.errorMessage(cause) });
    } finally {
      if (requestGeneration === generation.current) {
        setConfirmed(false);
        setInstalling(false);
      }
    }
  }

  const chooseChatAgent = (agentId: string, focus = true) => {
    setSelectedChatAgentId(agentId);
    if (focus) setFocusNonce((value) => value + 1);
  };

  return <article className="multica-team-detail">
    <header className="multica-agent-detail-header"><div><h2>{providerDisplayName(runtime.provider)}</h2><p>{runtime.machineName}</p></div><Badge tone={runtime.status === 'online' ? 'success' : runtime.status === 'offline' ? 'danger' : 'neutral'}>{t[runtime.status]}</Badge></header>
    <section className="multica-team-section"><h2>{t.availability}</h2><dl className="multica-property-grid">
      <div><dt>{t.machine}</dt><dd>{runtime.machineName}</dd></div>
      <div><dt>{t.version}</dt><dd>{runtime.cliVersion ?? '—'}</dd></div>
      <div><dt>{t.executable}</dt><dd><code>{runtime.executablePath ?? '—'}</code></dd></div>
      <div><dt>{t.workload}</dt><dd>{t[runtime.workload]} · {localeRuntime.t("team.workloadSummary", { active: runtime.activeRuns, queued: runtime.queuedRuns })}</dd></div>
    </dl></section>
    {call && workspaceId ? <section className="multica-team-section multica-runtime-chat-section">
      <div className="multica-section-heading">
        <h2>{localeRuntime.t('chat.boundAgentsTitle')}</h2>
        {boundAgents.length > 0 ? <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>{localeRuntime.t('chat.createAgentForRuntime')}</Button> : null}
      </div>
      {agentsQuery.isPending ? <p role="status">{localeRuntime.t('chat.loading')}</p> : null}
      {agentsQuery.isError ? <Notice tone="error" actions={<Button size="sm" onClick={() => void agentsQuery.refetch()}>{localeRuntime.t('chat.retry')}</Button>}>{localeRuntime.errorMessage(agentsQuery.error)}</Notice> : null}
      {boundAgents.length > 0 ? <SelectableList
        items={boundAgents}
        selectedId={selectedAgent?.id ?? null}
        ariaLabel={localeRuntime.t('chat.selectChatTarget')}
        onSelect={(id) => chooseChatAgent(id)}
        renderItem={(agent: AgentView) => <div className="multica-runtime-agent-row">
          <div className="multica-runtime-agent-summary"><strong>{agent.name}</strong><span>{agent.model ?? '—'} · {agent.workload ? t[agent.workload] : ''}</span></div>
          <div className="multica-runtime-agent-actions">
            <Badge tone={agent.archivedAt ? 'neutral' : agent.runtimeStatus === 'online' ? 'success' : 'neutral'}>{agent.archivedAt ? localeRuntime.t('chat.archivedBadge') : agent.runtimeStatus ? t[agent.runtimeStatus] : t.unavailable}</Badge>
            <Button variant="quiet" size="sm" onClick={(event) => { event.stopPropagation(); chooseChatAgent(agent.id, true); }}>{agent.archivedAt ? localeRuntime.t('chat.viewHistory') : localeRuntime.t('chat.startChat')}</Button>
          </div>
        </div>}
      /> : null}
      {boundAgents.length === 0 ? <EmptyState title={localeRuntime.t('chat.noRuntimeAgentsTitle')} description={localeRuntime.t('chat.noRuntimeAgentsBody')} action={<Button variant="primary" onClick={() => setCreateOpen(true)}>{localeRuntime.t('chat.createAgentForRuntime')}</Button>} /> : null}
      {selectedAgent ? <AgentChatPanel key={`${workspaceId}:${selectedAgent.id}`} call={call} workspaceId={workspaceId} agent={selectedAgent} runtime={runtime} autoFocusKey={focusNonce} /> : null}
      {createOpen ? <ManualCreateAgentPage call={call} workspaceId={workspaceId} locale={locale} agent={null} runtimes={formRuntimes} defaultRuntimeId={runtime.id}
        onClose={() => setCreateOpen(false)}
        onSaved={(newAgent) => { setCreateOpen(false); setSelectedChatAgentId(newAgent.id); setFocusNonce((value) => value + 1); void invalidateTeam(queryClient); }} /> : null}
    </section> : null}
    <section className="multica-team-section"><h2>{t.protocol}</h2><ul className="multica-capability-list">{capabilities.map(([label, supported]) => <li key={label}><span>{label}</span><Badge tone={supported ? 'success' : 'neutral'}>{supported ? t.supported : t.unsupported}</Badge></li>)}</ul></section>
    <section className="multica-team-section"><h2>{t.models}</h2>{runtime.models.length ? <div className="multica-model-chips">{runtime.models.map((model) => <code key={model} title={model}>{model}</code>)}</div> : <p>{t.noModels}</p>}{runtime.modelError && <div title={runtime.modelError}><Notice tone="warning">{runtime.provider === 'dsh' && runtime.status !== 'online' ? runtime.modelError : localeRuntime.t("model.catalogError")}</Notice></div>}</section>
    {runtime.provider === 'dsh' && runtime.status !== 'online' && call && workspaceId && <section className="multica-team-section multica-dsh-profile-setup">
      <h2>{localeRuntime.t('team.dshProfileTitle')}</h2>
      <p>{localeRuntime.t('team.dshProfileBody')}</p>
      <TextField label={localeRuntime.t('team.dshBundleLabel')} value={bundle} placeholder={localeRuntime.t('team.dshBundlePlaceholder')} aria-label={localeRuntime.t('team.dshBundleLabel')} onChange={(event) => setBundle(event.target.value)} />
      <label className="multica-checkbox-field">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        <span>{localeRuntime.t('team.dshConfirmLabel')}</span>
      </label>
      <Button busy={installing} disabled={!bundle.trim() || !confirmed} onClick={() => void installProfile()}>{installing ? localeRuntime.t('team.dshInstalling') : localeRuntime.t('team.dshInstallButton')}</Button>
      {installNotice && <Notice tone={installNotice.tone}>{installNotice.text}</Notice>}
    </section>}

    {runtime.status !== 'online' && <section className="multica-install-help"><h2>{t.installHelp}</h2><p>{t.installBody}</p></section>}
  </article>;
}
