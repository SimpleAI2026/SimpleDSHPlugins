import { useMembers, useRuntimes } from '@multica/dsh/api/team-data';
import type { HostCall } from '@multica/dsh/types';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import { Badge } from '@multica/dsh/ui/Badge';
import { Button } from '@multica/dsh/ui/Button';
import { PageHeader } from '@multica/dsh/ui/PageHeader';
import { MemberProfileCard } from './member-profile-card';

export function MemberDetailPage({ call, workspaceId, locale, onNavigate }: {
  call: HostCall;
  workspaceId: string;
  locale: TeamLocale;
  onNavigate: (section: 'agents' | 'runtimes') => void;
}) {
  const members = useMembers(call, workspaceId);
  const runtimes = useRuntimes(call, workspaceId);
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  if (members.isPending || runtimes.isPending) return <div className="multica-detail-state" role="status">{t.loading}</div>;
  if (members.isError || runtimes.isError) return <div className="multica-detail-state" role="alert"><p>{t.loadFailed}</p><Button onClick={() => { void members.refetch(); void runtimes.refetch(); }}>{t.retry}</Button></div>;
  return <section className="multica-team-page">
    <PageHeader title={t.membersTitle} subtitle={t.membersBody} actions={<Badge tone="neutral">{t.localMode}</Badge>} />
    <div className="multica-member-scroll">
      <div className="multica-member-list">
        {members.data?.map((member) => <MemberProfileCard key={member.id} member={member} locale={locale} />)}
        <section className="multica-member-guide" aria-labelledby="multica-member-guide-title">
          <div><h2 id="multica-member-guide-title">{t.guideTitle}</h2><p>{t.guideBody}</p></div>
          <ol>
            <li>{t.guideCli}</li>
            <li>{t.guideRuntime}</li>
            <li>{t.guideAgent}</li>
            <li>{t.guideDispatch}</li>
          </ol>
          <div className="multica-detail-actions"><Button onClick={() => onNavigate('runtimes')}>{t.runtimesTitle}</Button><Button variant="primary" onClick={() => onNavigate('agents')}>{t.agentsTitle}</Button></div>
        </section>
        <section className="multica-member-guide" aria-labelledby="multica-member-runtimes-title">
          <h2 id="multica-member-runtimes-title">{t.guideRuntimeStatus}</h2>
          {(runtimes.data ?? []).length ? <ul className="multica-run-summary-list">{runtimes.data!.map((runtime) => <li key={runtime.id}><Badge tone={runtime.status === 'online' ? 'success' : runtime.status === 'offline' ? 'danger' : 'neutral'}>{t[runtime.status]}</Badge><div><strong>{providerDisplayName(runtime.provider)}</strong><small>{runtime.machineName}</small></div></li>)}</ul> : <p>{t.emptyRuntimes}</p>}
        </section>
        <section className="multica-member-guide multica-member-boundary" aria-labelledby="multica-member-boundary-title">
          <h2 id="multica-member-boundary-title">{t.remoteTitle}</h2>
          <p>{t.remoteUnsupported}</p>
        </section>
        <p className="multica-attribution">{localeRuntime.t('shell.about.copyright')}</p>
      </div>
    </div>
  </section>;
}
