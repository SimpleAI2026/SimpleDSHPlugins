import { useId, useState, type FormEvent } from 'react';
import type { AgentView, RuntimeView, SquadView } from '@multica/dsh/api/team-data';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { Modal } from '@multica/dsh/ui/Modal';
import { MultiSelect } from '@multica/dsh/ui/MultiSelect';
import { Select } from '@multica/dsh/ui/Select';
import { Button } from '@multica/dsh/ui/Button';
import { Badge } from '@multica/dsh/ui/Badge';
import { ConfirmDialog } from '@multica/dsh/ui/ConfirmDialog';
import { Notice } from '@multica/dsh/ui/Notice';
import { TextField } from '@multica/dsh/ui/TextField';
import { OverflowMenu } from '@multica/dsh/ui/OverflowMenu';

export function SquadDetailPage({ call, workspaceId, locale, squad, agents, runtimes = [], editing, onEdit, onClose, onSaved, onArchived }: {
  call: HostCall;
  workspaceId: string;
  locale: TeamLocale;
  squad: SquadView | null;
  agents: AgentView[];
  runtimes?: RuntimeView[];
  editing: boolean;
  onEdit: () => void;
  onClose: () => void;
  onSaved: (squad: SquadView) => void;
  onArchived: () => void;
}) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  const formId = useId();
  const activeAgents = agents.filter((agent) => !agent.archivedAt);
  const [name, setName] = useState(squad?.name ?? '');
  const [leaderAgentId, setLeaderAgentId] = useState(squad?.leaderAgentId ?? activeAgents[0]?.id ?? '');
  const [memberIds, setMemberIds] = useState<string[]>(() => squad?.memberIds.filter((id) => activeAgents.some((agent) => agent.id === id)) ?? (activeAgents[0] ? [activeAgents[0].id] : []));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const leaderAvailable = activeAgents.some((agent) => agent.id === leaderAgentId);
  const currentLeader = agents.find((agent) => agent.id === squad?.leaderAgentId);

  function changeName(value: string) { setName(value); setDirty(true); }
  function changeLeader(value: string) {
    setLeaderAgentId(value);
    setMemberIds((current) => [...new Set([value, ...current])]);
    setDirty(true);
  }
  function changeMembers(value: string[]) {
    setMemberIds([...new Set([leaderAgentId, ...value])]);
    setDirty(true);
  }
  function requestClose() {
    if (!dirty) onClose();
    else setConfirmClose(true);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const members = [...new Set([leaderAgentId, ...memberIds])];
      const result = await call<SquadView>(squad ? 'squad.update' : 'squad.create', squad ? { id: squad.id, name, leaderAgentId, memberIds: members } : { name, leaderAgentId, memberIds: members }, { workspaceId, requestId: crypto.randomUUID() });
      setDirty(false);
      onSaved(result);
    } catch (cause) {
      setError(localeRuntime.errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function archive() {
    if (!squad) return;
    await call('squad.archive', { id: squad.id }, { workspaceId, requestId: crypto.randomUUID() });
    setConfirmArchive(false);
    onArchived();
  }

  if (editing) return <>
    <Modal title={squad ? t.editSquad : t.createSquad} onClose={requestClose} busy={saving} size="wide" bodyLayout="scroll" closeLabel={localeRuntime.t('common.closeDialog')} footer={<><Button onClick={requestClose} disabled={saving}>{t.cancel}</Button><Button type="submit" form={formId} variant="primary" busy={saving} disabled={!name.trim() || !leaderAvailable}>{saving ? t.saving : t.save}</Button></>}>
      <form id={formId} className="multica-agent-form" onSubmit={(event) => void submit(event)}>
        {error && <Notice tone="error">{error}</Notice>}
        {!leaderAvailable && <Notice tone="warning">{t.leaderUnavailable}</Notice>}
        <section className="multica-team-section"><h2>{t.identity}</h2><div className="multica-form-grid">
          <TextField label={t.name} aria-label={t.name} required maxLength={120} value={name} onChange={(event) => changeName(event.target.value)} />
          <Select label={t.leader} required value={leaderAgentId} onChange={(event) => changeLeader(event.target.value)}>{!leaderAvailable && leaderAgentId && <option value={leaderAgentId} disabled>{t.leaderUnavailable}</option>}{activeAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} · {agent.runtimeStatus ? t[agent.runtimeStatus] : t.unavailable}</option>)}</Select>
        </div></section>
        <section className="multica-team-section"><h2>{t.members}</h2><MultiSelect label={t.members} value={memberIds} onChange={changeMembers} options={agents.map((agent) => ({
          value: agent.id,
          label: agent.name,
          description: agent.runtimeStatus ? t[agent.runtimeStatus] : t.unavailable,
          disabled: Boolean(agent.archivedAt),
          disabledReason: agent.archivedAt ? t.archived : agent.id === leaderAgentId ? t.leader : undefined,
          pinned: agent.id === leaderAgentId,
        }))} /></section>
      </form>
    </Modal>
    {confirmClose && <ConfirmDialog title={t.unsaved} onClose={() => setConfirmClose(false)} cancelLabel={t.keepEditing} confirmLabel={t.discardChanges} onConfirm={() => { onClose(); }}><p>{t.unsaved}</p></ConfirmDialog>}
  </>;

  if (!squad) return null;
  return <article className="multica-team-detail">
    <header className="multica-agent-detail-header"><div><h2>{squad.name}</h2><p>{squad.members.find((member) => member.leader)?.name ?? squad.leaderAgentId} · {t.leader}</p></div><Badge tone={squad.leaderAvailable ? 'success' : 'warning'}>{squad.leaderAvailable ? t.online : t.offline}</Badge></header>
    {!squad.leaderAvailable && !squad.archivedAt && <Notice tone="warning">{t.leaderUnavailable}: {squad.leaderUnavailableReason ? localeRuntime.t(`team.reason.${squad.leaderUnavailableReason}`) : t.unavailable}</Notice>}
    {!squad.archivedAt && currentLeader?.permissionMode === 'default' && <Notice tone="info">{localeRuntime.t('team.delegationDefaultPermission')}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="multica-detail-actions">{!squad.archivedAt && <><Button onClick={onEdit}>{t.edit}</Button><OverflowMenu label={localeRuntime.t('team.moreActions')} items={[{ id: 'archive', label: t.archive, danger: true, disabled: saving, onSelect: () => setConfirmArchive(true) }]} /></>}</div>
    <section className="multica-team-section"><h2>{t.members}</h2><ul className="multica-run-summary-list">{squad.members.map((member) => <li key={member.id}><Badge tone={member.runtimeStatus === 'online' ? 'success' : member.runtimeStatus === 'offline' ? 'danger' : 'neutral'}>{member.runtimeStatus ? t[member.runtimeStatus] : t.unavailable}</Badge><div><strong>{member.name}{member.leader ? ` · ${t.leader}` : ''}</strong><small>{memberFacts(member.id, agents, runtimes) ?? (member.archivedAt ? t.archived : '—')}</small></div></li>)}</ul></section>
    {confirmArchive && <ConfirmDialog title={t.confirmArchiveSquad} onClose={() => setConfirmArchive(false)} confirmLabel={t.archive} onConfirm={archive}><p>{localeRuntime.t('team.archiveSquadBody', { name: squad.name })}</p></ConfirmDialog>}
  </article>;
}

function memberFacts(agentId: string, agents: AgentView[], runtimes: RuntimeView[]): string | null {
  const agent = agents.find((item) => item.id === agentId);
  if (!agent) return null;
  const runtime = runtimes.find((item) => item.id === agent.runtimeId);
  const parts = [runtime ? providerDisplayName(runtime.provider) : null, agent.model].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
