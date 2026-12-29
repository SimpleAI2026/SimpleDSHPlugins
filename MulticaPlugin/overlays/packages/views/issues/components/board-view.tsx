import type { DragEvent } from 'react';
import { PriorityIndicator } from '@multica/dsh/ui/PriorityIndicator';
import { Badge } from '@multica/dsh/ui/Badge';
import { BUILT_IN_STATUS_ORDER } from '@multica/core/issues/config/status';
import type { AssigneeOption, IssueView } from '@multica/dsh/types';
import { findAssigneeName } from '@multica/dsh/api/multica-data';
import { StatusGlyph } from './list-view.tsx';
import { useMulticaLocale } from '@multica/dsh/app/locale';
import { RunProgress } from '@multica/dsh/app/RunProgress';

export function IssueBoardView({ issues, assignees, onOpen, onStatusChange }: {
  issues: IssueView[];
  assignees: AssigneeOption[];
  onOpen: (issue: IssueView) => void;
  onStatusChange: (issue: IssueView, status: string) => void;
}) {
  const locale = useMulticaLocale();
  function drop(event: DragEvent<HTMLElement>, status: string) {
    event.preventDefault();
    const id = event.dataTransfer.getData('application/x-multica-issue');
    const issue = issues.find((item) => item.id === id);
    if (issue && issue.status !== status) onStatusChange(issue, status);
  }
  return (
    <div className="multica-board" aria-label={locale.t('issues.board.aria')}>
      {BUILT_IN_STATUS_ORDER.map((status) => {
        const column = issues.filter((issue) => issue.status === status);
        return (
          <section className="multica-board-column" key={status} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, status)} aria-label={`${locale.statusLabel(status)} ${column.length}`}>
            <header><StatusGlyph status={status} /><Badge tone={status === 'done' ? 'success' : status === 'cancelled' ? 'danger' : status === 'in_progress' ? 'warning' : 'neutral'}>{locale.statusLabel(status)}</Badge><span>{column.length}</span></header>
            <div className="multica-board-cards">
              {column.map((issue) => (
                <article className="multica-issue-card" key={issue.id} draggable onDragStart={(event) => event.dataTransfer.setData('application/x-multica-issue', issue.id)}>
                  <button type="button" onClick={() => onOpen(issue)}>
                    <span className="multica-card-meta"><code>{issue.identifier}</code><PriorityIndicator priority={issue.priority} /></span>
                    <strong>{issue.title}</strong>
                    <span className="multica-card-meta"><span>{findAssigneeName(assignees, issue.assigneeType, issue.assigneeId) ?? (issue.assigneeType ? locale.enumLabel('assigneeType', issue.assigneeType) : locale.t('issues.unassigned'))}</span><span data-status={issue.latestRun?.status}>{issue.latestRun ? locale.runStatusLabel(issue.latestRun.status) : issue.latestRun === null ? locale.t('run.outcome.neverRun') : locale.t('run.outcome.latestUnknown')}</span>{issue.blockedCount > 0 ? <span> · {locale.t('issues.blockedShort', { count: issue.blockedCount })}</span> : null}</span>
                    {issue.latestRun ? <RunProgress run={issue.latestRun} /> : null}
                  </button>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
