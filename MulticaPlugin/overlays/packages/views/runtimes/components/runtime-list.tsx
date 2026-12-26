import type { RuntimeView } from '@multica/dsh/api/team-data';
import { useTeamCopy, type TeamLocale } from '@multica/dsh/app/copy';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { providerDisplayName } from '@multica/dsh/app/provider-label';
import { Badge } from '@multica/dsh/ui/Badge';

export function RuntimeList({ runtimes, selectedId, locale, onSelect }: {
  runtimes: RuntimeView[];
  selectedId: string | null;
  locale: TeamLocale;
  onSelect: (id: string) => void;
}) {
  const t = useTeamCopy();
  const localeRuntime = useMulticaLocale();
  return <div className="multica-team-list">
    {runtimes.map((runtime) => <button type="button"
 key={runtime.id} className="multica-team-list-row multica-runtime-row" aria-pressed={selectedId === runtime.id} onClick={() => onSelect(runtime.id)}>
      <span className="multica-runtime-row-title"><strong>{providerDisplayName(runtime.provider)}</strong><Badge tone={runtime.status === 'online' ? 'success' : runtime.status === 'offline' ? 'danger' : 'neutral'}>{t[runtime.status]}</Badge></span>
      <small>{runtime.machineName} · {localeRuntime.t("team.modelCount", { count: runtime.models.length })} · {t[runtime.workload]} · {localeRuntime.t("team.workloadSummary", { active: runtime.activeRuns, queued: runtime.queuedRuns })}</small>
    </button>)}
  </div>;
}
