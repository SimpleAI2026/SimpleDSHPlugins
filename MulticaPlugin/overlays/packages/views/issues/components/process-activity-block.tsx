import type { ActivityEntry } from '@multica/dsh/types';
import { Badge } from '@multica/dsh/ui/Badge';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function ProcessActivityBlock({ entry }: { entry: ActivityEntry }) {
  const locale = useMulticaLocale();
  const details = entry.kind === 'run' ? entry.output || entry.error : entry.data;
  return (
    <article className="multica-process-entry" data-status={entry.status}>
      <header><span className="multica-activity-kind" title={entry.kind}>{locale.has(`issues.activityKind.${entry.kind}`) ? locale.t(`issues.activityKind.${entry.kind}`) : entry.kind}</span><time>{locale.formatDate(entry.createdAt)}</time>{entry.status && <Badge tone={entry.status === 'failed' ? 'danger' : 'neutral'}>{locale.runStatusLabel(entry.status)}</Badge>}</header>
      {details && <details><summary>{locale.t('comment.details')}</summary><pre>{String(details)}</pre></details>}
    </article>
  );
}
