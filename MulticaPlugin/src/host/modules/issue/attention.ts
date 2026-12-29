/** Where an Issue belongs in the list, in the order the groups are shown and claimed. */
export const ATTENTION_GROUPS = ['needs_you', 'active', 'other', 'closed'] as const;
export type AttentionGroup = typeof ATTENTION_GROUPS[number];

/**
 * SQL giving the group index of the issue aliased `i`. Runs cancelled before they started do not count as
 * the latest attempt, so a skipped follow-up cannot hide the failure it was waiting on.
 */
export const ATTENTION_SQL = `CASE
  WHEN i.status NOT IN ('done','cancelled') AND (
    i.status IN ('in_review','blocked')
    OR EXISTS (SELECT 1 FROM issue_relations rel JOIN issues blocker ON blocker.id=rel.source_issue_id
      WHERE rel.target_issue_id=i.id AND rel.type='blocked_by' AND blocker.status NOT IN ('done','cancelled'))
    OR (SELECT latest.status FROM runs latest WHERE latest.workspace_id=i.workspace_id AND latest.issue_id=i.id
      AND NOT (latest.status='cancelled' AND latest.started_at IS NULL)
      ORDER BY latest.created_at DESC,latest.id DESC LIMIT 1)='failed'
  ) THEN 0
  WHEN EXISTS (SELECT 1 FROM runs act WHERE act.workspace_id=i.workspace_id AND act.issue_id=i.id
    AND act.status IN ('queued','dispatched','running')) THEN 1
  WHEN i.status IN ('done','cancelled') THEN 3
  ELSE 2
END`;
