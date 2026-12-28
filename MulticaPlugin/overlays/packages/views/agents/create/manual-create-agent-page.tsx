import { useId, useState, type FormEvent } from 'react';
import { invalidateTeam, type AgentView, type RuntimeView } from '@multica/dsh/api/team-data';
import { useQueryClient } from '@tanstack/react-query';
import { ModelPicker } from '@multica/dsh/ui/ModelPicker';
import { Modal } from '@multica/dsh/ui/Modal';
import { ConfirmDialog } from '@multica/dsh/ui/ConfirmDialog';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';
import { Select } from '@multica/dsh/ui/Select';
import { TextAreaField, TextField } from '@multica/dsh/ui/TextField';
import type { ModelDescriptor } from '@multica/shared/runtime-protocol';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { fill } from '@multica/dsh/app/copy';
import { providerDisplayName } from '@multica/dsh/app/provider-label';

interface AgentSaveResult {
  agent: AgentView;
  blockedArgs: string[];
}

export function ManualCreateAgentPage({ call, workspaceId, locale, agent, runtimes, defaultRuntimeId, onClose, onSaved }: {
  call: HostCall;
  workspaceId: string;
  locale: TeamLocale;
  agent?: AgentView | null;
  runtimes: RuntimeView[];
  defaultRuntimeId?: string;
  onClose: () => void;
  onSaved: (agent: AgentView, blockedArgs: string[]) => void;
}) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  const formId = useId();
  const queryClient = useQueryClient();
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [name, setName] = useState(agent?.name ?? '');
  const [description, setDescription] = useState(agent?.description ?? '');
  const [instructions, setInstructions] = useState(agent?.instructions ?? '');
  const [runtimeId, setRuntimeId] = useState(agent?.runtimeId ?? defaultRuntimeId ?? runtimes[0]?.id ?? '');
  const [model, setModel] = useState(agent?.model ?? '');
  const [reasoningEffort, setReasoningEffort] = useState(agent?.reasoningEffort ?? '');
  const [customArgs, setCustomArgs] = useState(agent?.customArgs.join('\n') ?? '');
  const [maxConcurrentTasks, setMaxConcurrentTasks] = useState(agent?.maxConcurrentTasks ?? 2);
  const [workdirMode, setWorkdirMode] = useState<AgentView['workdirMode']>(agent?.workdirMode ?? 'auto');
  const [workdirPath, setWorkdirPath] = useState(agent?.workdirPath ?? '');
  const [permissionMode, setPermissionMode] = useState<'default' | 'isolated-autonomous'>(agent?.permissionMode ?? 'default');
  const [newEnvironment, setNewEnvironment] = useState('');
  const [deleteKeys, setDeleteKeys] = useState<string[]>([]);
  const [persist, setPersist] = useState(agent?.environment.persistent ?? true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const runtime = runtimes.find((item) => item.id === runtimeId) ?? null;

  function change<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setDirty(true);
  }

  function requestClose() {
    if (!dirty) onClose();
    else setConfirmClose(true);
  }

  function environmentValues(): Record<string, string> {
    const values: Record<string, string> = {};
    for (const line of newEnvironment.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const separator = line.indexOf('=');
      if (separator < 1) throw new Error(fill(t.envFormatError, { entry: line }));
      values[line.slice(0, separator)] = line.slice(separator + 1);
    }
    return values;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const values = environmentValues();
      const payload = {
        name,
        description: description || null,
        instructions,
        runtimeId: runtimeId || null,
        model: model || null,
        reasoningEffort: validReasoningEffort || null,
        customArgs: customArgs.split(/\r?\n/).map((item) => item.trim()).filter(Boolean),
        maxConcurrentTasks,
        workdirMode,
        workdirPath: workdirPath || null,
        permissionMode,
      };
      const result = await call<AgentSaveResult>(agent ? 'agent.update' : 'agent.create', agent ? { id: agent.id, ...payload } : payload, { workspaceId, requestId: crypto.randomUUID() });
      if (agent && (Object.keys(values).length > 0 || deleteKeys.length > 0 || persist !== agent.environment.persistent)) {
        await call('agent.environment.set', { id: agent.id, values, persist, deleteKeys }, { workspaceId, requestId: crypto.randomUUID() });
      }
      setDirty(false);
      onSaved(result.agent, result.blockedArgs);
    } catch (cause) {
      setError(localeRuntime.errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  const effortOptions = runtime?.modelCatalogItems?.find((item) => item.id === model)?.efforts ?? [];
  const validReasoningEffort = effortOptions.some((effort) => effort.id === reasoningEffort) ? reasoningEffort : '';
  function changeModel(nextModel: string) {
    change(setModel, nextModel);
    const nextEfforts = runtime?.modelCatalogItems?.find((item) => item.id === nextModel)?.efforts ?? [];
    if (reasoningEffort && !nextEfforts.some((effort) => effort.id === reasoningEffort)) setReasoningEffort('');
  }

  return <>
    <Modal title={agent ? t.editAgent : t.createAgent} onClose={requestClose} busy={saving} size="wide" bodyLayout="scroll" closeLabel={localeRuntime.t('common.closeDialog')} footer={<><Button onClick={requestClose} disabled={saving}>{t.cancel}</Button><Button type="submit" form={formId} variant="primary" busy={saving} disabled={!name.trim()}>{saving ? t.saving : t.save}</Button></>}>
      <form id={formId} className="multica-agent-form" onSubmit={(event) => void submit(event)}>
    {error && <Notice tone="error">{error}</Notice>}
    <section className="multica-team-section"><h2>{t.identity}</h2><div className="multica-form-grid">
      <TextField label={t.name} aria-label={t.name} required maxLength={120} value={name} onChange={(event) => change(setName, event.target.value)} />
      <TextField label={t.description} maxLength={4096} value={description} onChange={(event) => change(setDescription, event.target.value)} />
      <TextAreaField fieldClassName="multica-form-wide" label={t.instructions} aria-label={t.instructions} rows={7} maxLength={65536} value={instructions} onChange={(event) => change(setInstructions, event.target.value)} />
    </div></section>
    <section className="multica-team-section"><h2>{t.runtimeModel}</h2><p className="multica-field-help">{t.runtimeSwitch}</p><div className="multica-form-grid">
      <Select label={t.runtime} value={runtimeId} onChange={(event) => { change(setRuntimeId, event.target.value); setModel(''); setReasoningEffort(''); }}>
        <option value="">—</option>
        {runtimes.map((item) => <option key={item.id} value={item.id}>{providerDisplayName(item.provider)} · {item.machineName} · {t[item.status]}</option>)}
      </Select>
      <ModelPicker
        label={t.model}
        effortLabel={t.modelEffort}
        models={runtime?.modelCatalogItems?.length ? runtime.modelCatalogItems : (runtime?.models ?? []).map((id): ModelDescriptor => ({ id, label: id, isDefault: false, efforts: [] }))}
        value={model}
        onChange={changeModel}
        defaultLabel="—"
        effortPlacement="external"
        catalogStatus={runtime?.modelCatalogStatus}
        catalogError={runtime?.modelError}
        refreshing={refreshingModels}
        onRefresh={runtime ? async () => {
          setRefreshingModels(true);
          try { await call('runtime.models', { id: runtime.id }, { workspaceId }); await invalidateTeam(queryClient); }
          catch (cause) { setError(localeRuntime.errorMessage(cause)); }
          finally { setRefreshingModels(false); }
        } : undefined}
      />
      <Select label={t.modelEffort} value={validReasoningEffort} disabled={!model || effortOptions.length === 0} onChange={(event) => change(setReasoningEffort, event.target.value)}>
        <option value="">{localeRuntime.t('model.followDefault')}</option>{effortOptions.map((effort) => <option key={effort.id} value={effort.id}>{effort.label}</option>)}
      </Select>
      <p className="multica-model-catalog-note">{!model ? localeRuntime.t('model.effortNoModel') : effortOptions.length === 0 ? localeRuntime.t('model.effortUnsupported') : localeRuntime.t('model.effortDefault')}</p>
      <TextAreaField fieldClassName="multica-form-wide" label={t.customArgs} rows={4} value={customArgs} onChange={(event) => change(setCustomArgs, event.target.value)} />
    </div></section>
    <section className="multica-team-section"><h2>{t.execution}</h2><div className="multica-form-grid">
      <TextField label={t.concurrency} type="number" min={1} max={32} required value={maxConcurrentTasks} onChange={(event) => change(setMaxConcurrentTasks, Number(event.target.value))} />
      <Select label={t.workdirMode} value={workdirMode} hint={workdirMode === 'auto' ? t.workdirAutoHint : undefined} onChange={(event) => change(setWorkdirMode, event.target.value as AgentView['workdirMode'])}><option value="auto">{t.workdirAuto}</option><option value="worktree">{t.worktree}</option><option value="in_place">{t.inPlace}</option></Select>
      <TextField label={t.workdirPath} value={workdirPath} onChange={(event) => change(setWorkdirPath, event.target.value)} />
      <Select label={t.permission} value={permissionMode} onChange={(event) => change(setPermissionMode, event.target.value as 'default' | 'isolated-autonomous')}><option value="default">{t.defaultPermission}</option><option value="isolated-autonomous">{t.autonomous}</option></Select>
    </div></section>
    {agent && <section className="multica-team-section"><h2>{t.access}</h2><p className="multica-field-help">{t.envSaved}</p><p className="multica-field-help">{agent.environment.persistent ? t.persistent : t.processOnly}</p>
      {agent.environment.keys.length > 0 && <ul className="multica-env-list">{agent.environment.keys.map((key) => <li key={key}><code>{key}=••••••••</code><label><input type="checkbox" checked={deleteKeys.includes(key)} onChange={(event) => { setDirty(true); setDeleteKeys((current) => event.target.checked ? [...current, key] : current.filter((item) => item !== key)); }} />{t.removeEnv}</label></li>)}</ul>}
      <TextAreaField fieldClassName="multica-form-wide" label={t.newEnv} rows={4} value={newEnvironment} onChange={(event) => change(setNewEnvironment, event.target.value)} autoComplete="off" />
      <label className="multica-checkbox-label"><input type="checkbox" checked={persist} onChange={(event) => change(setPersist, event.target.checked)} />{t.persistValues}</label>
    </section>}
      </form>
    </Modal>
    {confirmClose && <ConfirmDialog title={t.unsaved} onClose={() => setConfirmClose(false)} cancelLabel={t.keepEditing} confirmLabel={t.discardChanges} onConfirm={() => { onClose(); }}><p>{t.unsaved}</p></ConfirmDialog>}
  </>;
}
