import type { DatabaseSync } from 'node:sqlite';
import type { Issue, IssuePriority, IssueStatus, RunStatus } from '../../../shared/contracts/index.ts';
import { mapRun, type RunRow } from '../run/repository.ts';
import { runActivities, runChangeTotals, type ChangeTotals } from '../run/summaries.ts';
import { ATTENTION_GROUPS, ATTENTION_SQL, type AttentionGroup } from './attention.ts';

export interface LatestRunSummary {
  id: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  /** What an active Run is doing right now. */
  activity?: string;
  changes?: ChangeTotals;
}

export interface IssueRow {
  id: string;
  workspace_id: string;
  number: number;
  identifier: string;
  title: string;
  description: string | null;
  status: IssueStatus;
  priority: IssuePriority;
  assignee_type: 'member' | 'agent' | 'squad' | null;
  assignee_id: string | null;
  creator_type: 'member' | 'agent';
  creator_id: string;
  parent_issue_id: string | null;
  project_id: string | null;
  position: number;
  stage: number | null;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface IssueListFilter {
  statuses?: IssueStatus[];
  priorities?: IssuePriority[];
  assigneeType?: 'member' | 'agent' | 'squad';
  assigneeId?: string;
  projectId?: string;
  parentId?: string;
  labelIds?: string[];
  query?: string;
  view?: 'all' | 'my-work' | 'working' | 'subscribed';
  memberId?: string;
  limit?: number;
  cursor?: number;
  /** `attention` puts what needs the user first and reports the size of every group. */
  sort?: 'updated' | 'attention';
}

export function mapIssue(row: IssueRow): Issue & { position: number; stage: number | null } {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    number: row.number,
    identifier: row.identifier,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assigneeType: row.assignee_type,
    assigneeId: row.assignee_id,
    creatorType: row.creator_type,
    creatorId: row.creator_id,
    parentIssueId: row.parent_issue_id,
    projectId: row.project_id,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    position: row.position,
    stage: row.stage,
  };
}

export class IssueRepository {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  get(workspaceId: string, id: string) {
    const row = this.db.prepare('SELECT * FROM issues WHERE workspace_id=? AND (id=? OR identifier=?)').get(workspaceId, id, id) as unknown as IssueRow | undefined;
    return row ? this.withDetails(mapIssue(row)) : null;
  }

  byId(workspaceId: string, id: string) {
    const row = this.db.prepare('SELECT * FROM issues WHERE workspace_id=? AND id=?').get(workspaceId, id) as unknown as IssueRow | undefined;
    return row ? mapIssue(row) : null;
  }

  withDetails(issue: ReturnType<typeof mapIssue>, latestRun?: LatestRunSummary | null) {
    const labelIds = this.db.prepare('SELECT label_id FROM issue_labels WHERE issue_id=? ORDER BY label_id').all(issue.id) as unknown as Array<{ label_id: string }>;
    const blocked = this.db.prepare(`SELECT count(*) AS count FROM issue_relations r
      JOIN issues blocker ON blocker.id=r.source_issue_id
      WHERE r.target_issue_id=? AND r.type='blocked_by' AND blocker.status NOT IN ('done','cancelled')`).get(issue.id) as { count: number };
    const blockedBy = this.db.prepare(`SELECT blocker.id,blocker.identifier,blocker.title,blocker.status
      FROM issue_relations r JOIN issues blocker ON blocker.id=r.source_issue_id
      WHERE r.target_issue_id=? AND r.type='blocked_by' ORDER BY blocker.number`).all(issue.id);
    const subscriberIds = this.db.prepare('SELECT member_id FROM subscriptions WHERE issue_id=? ORDER BY member_id').all(issue.id) as unknown as Array<{ member_id: string }>;
    const children = this.db.prepare(`SELECT count(*) AS total,
      sum(CASE WHEN status IN ('done','cancelled') THEN 1 ELSE 0 END) AS completed
      FROM issues WHERE parent_issue_id=?`).get(issue.id) as { total: number; completed: number | null };
    return {
      ...issue,
      labelIds: labelIds.map((row) => row.label_id),
      blockedCount: blocked.count,
      blockedBy,
      subscriberIds: subscriberIds.map((row) => row.member_id),
      subIssueCount: children.total,
      completedSubIssueCount: children.completed ?? 0,
      ...(latestRun === undefined ? {} : { latestRun }),
    };
  }

  private latestRuns(workspaceId: string, issueIds: string[]) {
    const latest = new Map<string, LatestRunSummary>();
    if (!issueIds.length) return latest;
    const placeholders = issueIds.map(() => '?').join(',');
    const rows = this.db.prepare(`SELECT * FROM runs WHERE workspace_id=? AND issue_id IN (${placeholders})
      AND COALESCE(failure_reason,'')<>'source_run_failed' ORDER BY created_at DESC,id DESC`)
      .all(workspaceId, ...issueIds) as unknown as RunRow[];
    const chosen = new Map<string, RunRow>();
    for (const row of rows) {
      if (!row.issue_id) continue;
      const current = chosen.get(row.issue_id);
      // A newer queued Run does not hide the one that is executing.
      if (!current || (current.status === 'queued' && (row.status === 'running' || row.status === 'dispatched'))) chosen.set(row.issue_id, row);
    }
    const running = [...chosen.values()].filter((row) => row.status === 'running' || row.status === 'dispatched').map((row) => row.id);
    const activities = runActivities(this.db, running);
    const totals = runChangeTotals(this.db, [...chosen.values()].map((row) => row.id));
    for (const [issueId, row] of chosen) {
      const run = mapRun(row);
      const activity = activities.get(run.id);
      const changes = totals.get(run.id);
      latest.set(issueId, {
        id: run.id, status: run.status, createdAt: run.createdAt, updatedAt: run.updatedAt, startedAt: run.startedAt,
        ...(activity ? { activity } : {}), ...(changes ? { changes } : {}),
      });
    }
    return latest;
  }

  private groupSizes(clause: string, values: Array<string | number>): Record<AttentionGroup, number> {
    const sizes: Record<AttentionGroup, number> = { needs_you: 0, active: 0, other: 0, closed: 0 };
    const rows = this.db.prepare(`SELECT attention, count(*) AS count FROM (SELECT ${ATTENTION_SQL} AS attention FROM issues i WHERE ${clause}) GROUP BY attention`)
      .all(...values) as Array<{ attention: number; count: number }>;
    for (const row of rows) sizes[ATTENTION_GROUPS[row.attention]!] = row.count;
    return sizes;
  }

  list(workspaceId: string, filter: IssueListFilter = {}) {
    const where = ['i.workspace_id = ?'];
    const values: Array<string | number> = [workspaceId];
    if (filter.statuses?.length) {
      where.push(`i.status IN (${filter.statuses.map(() => '?').join(',')})`);
      values.push(...filter.statuses);
    }
    if (filter.priorities?.length) {
      where.push(`i.priority IN (${filter.priorities.map(() => '?').join(',')})`);
      values.push(...filter.priorities);
    }
    if (filter.assigneeType) {
      where.push('i.assignee_type = ?');
      values.push(filter.assigneeType);
    }
    if (filter.assigneeId) {
      where.push('i.assignee_id = ?');
      values.push(filter.assigneeId);
    }
    if (filter.projectId) {
      where.push('i.project_id = ?');
      values.push(filter.projectId);
    }
    if (filter.parentId) {
      where.push('i.parent_issue_id = ?');
      values.push(filter.parentId);
    }
    if (filter.labelIds?.length) {
      for (const labelId of filter.labelIds) {
        where.push('EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id=i.id AND il.label_id=?)');
        values.push(labelId);
      }
    }
    if (filter.query?.trim()) {
      const query = `%${filter.query.trim().replaceAll(/[\\%_]/g, (value) => `\\${value}`)}%`;
      where.push(`(i.title LIKE ? ESCAPE '\\' OR i.identifier LIKE ? ESCAPE '\\')`);
      values.push(query, query);
    }
    if (filter.view === 'working') {
      where.push(`EXISTS (SELECT 1 FROM runs r WHERE r.issue_id=i.id AND r.status IN ('queued','dispatched','running'))`);
    } else if (filter.view === 'subscribed') {
      where.push('EXISTS (SELECT 1 FROM subscriptions s WHERE s.issue_id=i.id AND s.member_id=?)');
      values.push(filter.memberId ?? '');
    } else if (filter.view === 'my-work') {
      where.push(`(i.assignee_id=? OR (i.assignee_type='agent' AND EXISTS (
        SELECT 1 FROM agents a WHERE a.id=i.assignee_id AND a.owner_member_id=? AND a.archived_at IS NULL
      )))`);
      values.push(filter.memberId ?? '', filter.memberId ?? '');
    }
    const clause = where.join(' AND ');
    const totalRow = this.db.prepare(`SELECT count(*) AS count FROM issues i WHERE ${clause}`).get(...values) as { count: number };
    const limit = Math.max(1, Math.min(200, Math.trunc(filter.limit ?? 100)));
    const offset = Math.max(0, Math.trunc(filter.cursor ?? 0));
    const byAttention = filter.sort === 'attention';
    // Searching for an identifier puts that exact issue first.
    const exact = filter.query?.trim() ?? '';
    const order = [...(exact ? ['(i.identifier = ? COLLATE NOCASE) DESC'] : []), ...(byAttention ? ['attention ASC'] : []), 'i.updated_at DESC', 'i.id DESC'];
    const rows = this.db.prepare(`SELECT i.*${byAttention ? `, ${ATTENTION_SQL} AS attention` : ''} FROM issues i WHERE ${clause} ORDER BY ${order.join(', ')} LIMIT ? OFFSET ?`)
      .all(...values, ...(exact ? [exact] : []), limit, offset) as unknown as Array<IssueRow & { attention?: number }>;
    const latest = this.latestRuns(workspaceId, rows.map((row) => row.id));
    return {
      items: rows.map((row) => ({
        ...this.withDetails(mapIssue(row), latest.get(row.id) ?? null),
        ...(row.attention === undefined ? {} : { attentionGroup: ATTENTION_GROUPS[row.attention]! }),
      })),
      total: totalRow.count,
      nextCursor: offset + rows.length < totalRow.count ? offset + rows.length : null,
      ...(byAttention ? { groups: this.groupSizes(clause, values) } : {}),
    };
  }
}
