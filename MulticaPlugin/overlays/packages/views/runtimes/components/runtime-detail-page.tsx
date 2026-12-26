import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, type RuntimeView } from '@multica/dsh/api/team-data';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import { Badge } from '@multica/dsh/ui/Badge';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import type { HostCall } from '@multica/dsh/types';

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
  useEffect(() => {
    generation.current += 1;
    setBundle('');
    setConfirmed(false);
    setInstalling(false);
    setInstallNotice(null);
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

  return <article className="multica-team-detail">
    <header className="multica-agent-detail-header"><div><h1>{providerDisplayName(runtime.provider)}</h1><p>{runtime.machineName}</p></div><Badge tone={runtime.status === 'online' ? 'success' : runtime.status === 'offline' ? 'danger' : 'neutral'}>{t[runtime.status]}</Badge></header>
    <section className="multica-team-section"><h2>{t.availability}</h2><dl className="multica-property-grid">
      <div><dt>{t.machine}</dt><dd>{runtime.machineName}</dd></div>
      <div><dt>{t.version}</dt><dd>{runtime.cliVersion ?? '—'}</dd></div>
      <div><dt>{t.executable}</dt><dd><code>{runtime.executablePath ?? '—'}</code></dd></div>
      <div><dt>{t.workload}</dt><dd>{t[runtime.workload]} · {localeRuntime.t("team.workloadSummary", { active: runtime.activeRuns, queued: runtime.queuedRuns })}</dd></div>
    </dl></section>
    <section className="multica-team-section"><h2>{t.protocol}</h2><ul className="multica-capability-list">{capabilities.map(([label, supported]) => <li key={label}><span>{label}</span><Badge tone={supported ? 'success' : 'neutral'}>{supported ? t.supported : t.unsupported}</Badge></li>)}</ul></section>
    <section className="multica-team-section"><h2>{t.models}</h2>{runtime.models.length ? <div className="multica-model-chips">{runtime.models.map((model) => <code key={model} title={model}>{model}</code>)}</div> : <p>{t.noModels}</p>}{runtime.modelError && <div title={runtime.modelError}><Notice tone="warning">{runtime.provider === 'dsh' && runtime.status !== 'online' ? runtime.modelError : localeRuntime.t("model.catalogError")}</Notice></div>}</section>
    {runtime.provider === 'dsh' && runtime.status !== 'online' && call && workspaceId && <section className="multica-team-section multica-dsh-profile-setup">
      <h2>{localeRuntime.t('team.dshProfileTitle')}</h2>
      <p>{localeRuntime.t('team.dshProfileBody')}</p>
      <label className="multica-field">
        <span>{localeRuntime.t('team.dshBundleLabel')}</span>
        <input value={bundle} placeholder={localeRuntime.t('team.dshBundlePlaceholder')} aria-label={localeRuntime.t('team.dshBundleLabel')} onChange={(event) => setBundle(event.target.value)} />
      </label>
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
