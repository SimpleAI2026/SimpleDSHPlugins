import { useMulticaLocale } from './locale.ts';
import { Elapsed } from './Elapsed.tsx';

interface ProgressSource {
  status: string;
  startedAt?: string | null;
  activity?: string;
  changes?: { files: number; additions: number; deletions: number };
}

/** The second line under a run's status: what it is doing, or what it changed. */
export function RunProgress({ run }: { run: ProgressSource }) {
  const locale = useMulticaLocale();
  const active = run.status === 'running' || run.status === 'dispatched';
  if (active && (run.activity || run.startedAt)) {
    return <span className="multica-run-progress" title={run.activity}>
      {run.startedAt ? <Elapsed since={run.startedAt} /> : null}
      {run.activity ? <span className="multica-run-activity">{run.activity}</span> : null}
    </span>;
  }
  if (!active && run.changes && run.changes.files > 0) return <span className="multica-run-progress">{locale.t('changes.totals', run.changes)}</span>;
  return null;
}
