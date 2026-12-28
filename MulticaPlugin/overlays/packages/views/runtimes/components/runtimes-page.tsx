import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTeam, useRuntimes } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { Button } from '@multica/dsh/ui/Button';
import { Notice } from '@multica/dsh/ui/Notice';
import { PageHeader } from '@multica/dsh/ui/PageHeader';
import { RuntimeList } from './runtime-list';
import { RuntimeDetailPage } from './runtime-detail-page';

export function RuntimesPage({ call, workspaceId, locale }: { call: HostCall; workspaceId: string; locale: TeamLocale }) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  const queryClient = useQueryClient();
  const runtimes = useRuntimes(call, workspaceId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = runtimes.data?.find((runtime) => runtime.id === selectedId) ?? runtimes.data?.[0] ?? null;
  async function probe() {
    setProbing(true);
    setError(null);
    try {
      await call('runtime.probe', {}, { workspaceId, requestId: crypto.randomUUID() });
      await invalidateTeam(queryClient);
    } catch (cause) {
      setError(localeRuntime.errorMessage(cause));
    } finally {
      setProbing(false);
    }
  }
  return <section className="multica-team-page">
    <PageHeader title={t.runtimesTitle} subtitle={t.runtimesBody} actions={<Button variant="primary" busy={probing} onClick={() => void probe()}>{probing ? t.probing : t.probe}</Button>} />
    {error && <Notice tone="error">{error}</Notice>}
    {runtimes.isError ? <Notice tone="error" actions={<Button onClick={() => void runtimes.refetch()}>{t.retry}</Button>}>{t.loadFailed}</Notice> : runtimes.isPending ? <div className="multica-detail-state" role="status">{t.loading}</div> : <div className="multica-team-split" data-detail-open={mobileDetailOpen}>
      <aside className="multica-team-sidebar">{runtimes.data?.length ? <RuntimeList runtimes={runtimes.data} selectedId={selected?.id ?? null} locale={locale} onSelect={(id) => { setSelectedId(id); setMobileDetailOpen(true); }} /> : <p className="multica-team-empty">{t.emptyRuntimes}</p>}</aside>
      <div className="multica-team-content">
        <Button variant="quiet" size="sm" className="multica-team-mobile-back" onClick={() => setMobileDetailOpen(false)}>{t.back}</Button>
        {selected && <RuntimeDetailPage key={selected.id} runtime={selected} locale={locale} call={call} workspaceId={workspaceId} />}
      </div>
    </div>}
  </section>;
}
