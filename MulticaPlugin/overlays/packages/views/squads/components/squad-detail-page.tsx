import { useId, useState, type FormEvent } from 'react';
import type { AgentView, SquadView } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { Modal } from '@multica/dsh/ui/Modal';
import { MultiSelect } from '@multica/dsh/ui/MultiSelect';
import { Select } from '@multica/dsh/ui/Select';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';

export function SquadDetailPage({ call, workspaceId, locale, squad, agents, editing, onEdit, onClose, onSaved, onArchived }: {
  call: HostCall;
  workspaceId: string;
  locale: TeamLocale;
  squad: SquadView | null;
  agents: AgentView[];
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
    setSaving(true);
    setError(null);
    try {
      await call('squad.archive', { id: squad.id }, { workspaceId, requestId: crypto.randomUUID() });
      setConfirmArchive(false);
      onArchived();
    } catch (cause) {
      setError(localeRuntime.errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  if (editing) return <>
    <Modal title={squad ? t.editSquad : t.createSquad} onClose={requestClose} busy={saving} size="wide" closeLabel={localeRuntime.t('common.closeDialog')} footer={<><Button onClick={requestClose} disabled={saving}>{t.cancel}</Button><Button type="submit" form={formId} variant="primary" busy={saving} disabled={!name.trim() || !leaderAvailable}>{saving ? t.saving : t.save}</Button></>}>
      <form id={formId} className="multica-agent-form" onSubmit={(event) => void submit(event)}>
        {error && <Notice tone="error">{error}</Notice>}
        {!leaderAvailable && <Notice tone="warning">{t.leaderUnavailable}</Notice>}
        <section className="multica-team-section"><h2>{t.identity}</h2><div className="multica-form-grid">
          <label>{t.name}<input aria-label={t.name} required maxLength={120} value={name} onChange={(event) => changeName(event.target.value)} /></label>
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
    {confirmClose && <Modal title={t.unsaved} onClose={() => setConfirmClose(false)} size="confirm" closeLabel={localeRuntime.t('common.closeDialog')} footer={<><Button onClick={() => setConfirmClose(false)}>{t.keepEditing}</Button><Button variant="danger" onClick={onClose}>{t.discardChanges}</Button></>}><div className="multica-delete-confirm"><p>{t.unsaved}</p></div></Modal>}
  </>;

  if (!squad) return null;
  return <article className="multica-team-detail">
    <header className="multica-agent-detail-header"><div><h1>{squad.name}</h1><p>{squad.members.find((member) => member.leader)?.name ?? squad.leaderAgentId} · {t.leader}</p></div><span className="multica-status-badge" data-status={squad.leaderAvailable ? 'online' : 'offline'}>{squad.leaderAvailable ? t.online : t.offline}</span></header>
    {!squad.leaderAvailable && !squad.archivedAt && <p className="multica-inline-warning">{t.leaderUnavailable}: {squad.leaderUnavailableReason ? localeRuntime.t(`team.reason.${squad.leaderUnavailableReason}`) : t.unavailable}</p>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="multica-detail-actions">{!squad.archivedAt && <><Button onClick={onEdit}>{t.edit}</Button><Button variant="danger" disabled={saving} onClick={() => setConfirmArchive(true)}>{t.archive}</Button></>}</div>
    <section className="multica-team-section"><h2>{t.members}</h2><ul className="multica-run-summary-list">{squad.members.map((member) => <li key={member.id}><span className="multica-status-badge" data-status={member.runtimeStatus ?? 'unavailable'}>{member.runtimeStatus ? t[member.runtimeStatus] : t.unavailable}</span><div><strong>{member.name}{member.leader ? ` · ${t.leader}` : ''}</strong><small>{member.archivedAt ? t.archived : member.id}</small></div></li>)}</ul></section>
    {confirmArchive && <Modal title={t.confirmArchiveSquad} onClose={() => setConfirmArchive(false)} busy={saving} size="confirm" closeLabel={localeRuntime.t('common.closeDialog')} footer={<><Button onClick={() => setConfirmArchive(false)} disabled={saving}>{t.cancel}</Button><Button variant="danger" busy={saving} onClick={() => void archive()}>{t.archive}</Button></>}><div className="multica-delete-confirm">{error && <Notice tone="error">{error}</Notice>}<p>{localeRuntime.t('team.archiveSquadBody', { name: squad.name })}</p></div></Modal>}
  </article>;
}
