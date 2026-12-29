import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { RunProgress } from '@multica/dsh/app/RunProgress';
import { PriorityIndicator } from '@multica/dsh/ui/PriorityIndicator';
import { BUILT_IN_STATUS_ORDER } from '@multica/core/issues/config/status';
import type { AssigneeOption, AttentionGroup, IssueView } from '@multica/dsh/types';
import { Select } from '@multica/dsh/ui/Select';
import { useMulticaLocale } from '@multica/dsh/app/locale';

export function StatusGlyph({ status }: { status: string }) {
  const progress = status === 'done' ? 1 : status === 'in_review' ? 0.75 : status === 'in_progress' ? 0.5 : 0;
  return (
    <svg className="multica-status-glyph" data-status={status} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.25" fill={progress === 1 ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" />
      {progress > 0 && progress < 1 && <path d="M8 2a6 6 0 0 1 6 6H8Z" fill="currentColor" />}
      {(status === 'blocked' || status === 'cancelled') && <path d="m5 5 6 6M11 5l-6 6" stroke="currentColor" strokeWidth="1.4" />}
    </svg>
  );
}

export function StatusSelect({ issue, onChange, density = 'compact', label }: {
  issue: IssueView;
  onChange: (status: string) => void;
  density?: 'default' | 'compact';
  label?: string;
}) {
  const locale = useMulticaLocale();
  const options = BUILT_IN_STATUS_ORDER.map((status) => <option key={status} value={status}>{locale.statusLabel(status)}</option>);
  if (label !== undefined) {
    return (
      <Select label={label} density={density} value={issue.status} onChange={(event) => onChange(event.target.value)} prefix={<StatusGlyph status={issue.status} />}>
        {options}
      </Select>
    );
  }
  return (
    <div className="multica-status-select">
      <StatusGlyph status={issue.status} />
      <Select density={density} aria-label={locale.t('issues.table.status') + ' ' + issue.identifier} value={issue.status} onChange={(event) => onChange(event.target.value)}>
        {options}
      </Select>
    </div>
  );
}

export const ATTENTION_ORDER: readonly AttentionGroup[] = ['needs_you', 'active', 'other', 'closed'];

export function IssueListView({ issues, assignees, onOpen, onOpenRun, onStatusChange, grouping }: {
  issues: IssueView[];
  assignees: AssigneeOption[];
  onOpen: (issue: IssueView) => void;
  onOpenRun: (runId: string, issue: IssueView) => void;
  onStatusChange: (issue: IssueView, status: string) => void;
  /** Sizes of every attention group, including pages not loaded yet. Absent for a flat list. */
  grouping?: { sizes: Record<AttentionGroup, number>; closedOpen: boolean; onToggleClosed: () => void };
}) {
  const locale = useMulticaLocale();
  const wrap = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const panel = wrap.current?.parentElement;
    if (!panel) return;
    const update = (width: number) => { if (width > 0) setCompact(width < 720); };
    const measure = () => update(panel.getBoundingClientRect().width);
    measure();
    if (typeof window.ResizeObserver === 'function') {
      const observer = new window.ResizeObserver(([entry]) => update(entry!.contentRect.width));
      observer.observe(panel);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const rows = issues.map((issue) => {
    const assignee = issue.assigneeId ? assignees.find((item) => item.type === issue.assigneeType && item.id === issue.assigneeId) : null;
    const assigneeLabel = issue.assigneeId ? assignee?.name ?? locale.t('issues.assigneeMissing') : locale.t('issues.unassigned');
    const run = issue.latestRun;
    return { issue, cells: [
      <button type="button" className="multica-issue-link" title={`${issue.identifier} ${issue.title}`} aria-label={`${issue.identifier} ${issue.title}`} onClick={() => onOpen(issue)}><span className="multica-issue-identifier">{issue.identifier}{issue.blockedCount > 0 ? ` · ${locale.t('issues.blockedShort', { count: issue.blockedCount })}` : ''}</span><span className="multica-issue-title-text">{issue.title}</span></button>,
      <StatusSelect issue={issue} onChange={(status) => onStatusChange(issue, status)} />,
      <PriorityIndicator priority={issue.priority} />,
      <span className="multica-assignee-cell" title={assigneeLabel}>{assigneeLabel}</span>,
      run ? <span className="multica-latest-run-cell"><button type="button" className="multica-latest-run" data-status={run.status} title={run.id} onClick={() => onOpenRun(run.id, issue)}>{locale.runStatusLabel(run.status)}</button><RunProgress run={run} /></span> : <span className="multica-table-muted">{run === null ? locale.t('run.outcome.neverRun') : locale.t('run.outcome.latestUnknown')}</span>,
    ] };
  });
  const labels = [locale.t('issues.table.title'), locale.t('issues.table.status'), locale.t('issues.detail.priority'), locale.t('issues.table.assignee'), locale.t('issues.table.latestRun')];
  // An empty list renders like a flat one, so the panel keeps its shape.
  const sections = grouping && ATTENTION_ORDER.some((group) => grouping.sizes[group] > 0)
    ? ATTENTION_ORDER.filter((group) => grouping.sizes[group] > 0).map((group) => ({
      group,
      size: grouping.sizes[group],
      open: group !== 'closed' || grouping.closedOpen,
      rows: rows.filter((row) => (row.issue.attentionGroup ?? 'other') === group),
    }))
    : [{ group: null, size: rows.length, open: true, rows }];
  const heading = (section: (typeof sections)[number]) => {
    const text = <>{locale.t(`issues.group.${section.group}`)} <span>{section.size}</span></>;
    return section.group === 'closed'
      ? <button type="button" className="multica-group-heading" aria-expanded={section.open} onClick={grouping!.onToggleClosed}>{text}</button>
      : <h2 className="multica-group-heading">{text}</h2>;
  };
  return (
    <div className="multica-table-wrap" ref={wrap}>
      {compact ? sections.map((section) => <Fragment key={section.group ?? 'all'}>
        {section.group && <div className="multica-issue-group" data-group={section.group}>{heading(section)}</div>}
        {section.open && <ul className="multica-issue-compact" aria-label={section.group ? locale.t(`issues.group.${section.group}`) : locale.t('issues.title')}>
          {section.rows.map(({ issue, cells }) => <li key={issue.id} data-issue-id={issue.id}>
            {cells[0]}
            <dl>{[4, 1, 2, 3].map((index) => <div key={index}><dt>{labels[index]}</dt><dd>{cells[index]}</dd></div>)}</dl>
          </li>)}
        </ul>}
      </Fragment>) : <table className="multica-issue-table">
        <colgroup><col className="multica-issue-col-title" /><col className="multica-issue-col-status" /><col className="multica-issue-col-priority" /><col className="multica-issue-col-assignee" /><col className="multica-issue-col-run" /></colgroup>
        <thead><tr>{labels.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
        {sections.map((section) => <tbody key={section.group ?? 'all'} data-group={section.group ?? undefined}>
          {section.group && <tr className="multica-issue-group"><td colSpan={labels.length}>{heading(section)}</td></tr>}
          {section.open && section.rows.map(({ issue, cells }) => <tr key={issue.id} data-issue-id={issue.id}>
            {cells.map((cell, index) => <td key={index} className={index === 0 ? 'multica-issue-title-cell' : undefined}>{cell}</td>)}
          </tr>)}
        </tbody>)}
      </table>}
    </div>
  );
}
