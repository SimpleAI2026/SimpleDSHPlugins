import type { DatabaseSync } from 'node:sqlite';

/** Batched projections for run and issue lists, so that no list asks once per row. */

export const ACTIVITY_LENGTH = 120;

export interface ChangeTotals {
  files: number;
  additions: number;
  deletions: number;
}

/** Input fields that say what a tool is working on, most telling first. */
const DETAIL_KEYS = ['command', 'cmd', 'file_path', 'path', 'pattern', 'query', 'url', 'description', 'prompt'];

function activityLine(tool: string, input: unknown): string {
  const record = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const value = DETAIL_KEYS.map((key) => record[key]).find((item) => (typeof item === 'string' && item.trim()) || Array.isArray(item));
  const detail = Array.isArray(value) ? value.filter((part) => typeof part === 'string').join(' ') : typeof value === 'string' ? value : '';
  const line = (detail ? `${tool}: ${detail}` : tool).replace(/\s+/g, ' ').trim();
  return line.length > ACTIVITY_LENGTH ? `${line.slice(0, ACTIVITY_LENGTH - 1)}…` : line;
}

/** The latest tool call of each Run. Events are stored already redacted. */
export function runActivities(db: DatabaseSync, runIds: readonly string[]): Map<string, string> {
  const activities = new Map<string, string>();
  if (!runIds.length) return activities;
  const rows = db.prepare(`SELECT run_id AS runId,event_json AS event FROM run_events WHERE (run_id,sequence) IN (
    SELECT run_id,max(sequence) FROM run_events WHERE run_id IN (${runIds.map(() => '?').join(',')})
      AND json_extract(event_json,'$.type')='tool_use' GROUP BY run_id)`).all(...runIds) as Array<{ runId: string; event: string }>;
  for (const row of rows) {
    const event = JSON.parse(row.event) as { tool?: string; input?: unknown };
    if (event.tool) activities.set(row.runId, activityLine(event.tool, event.input));
  }
  return activities;
}

/** Totals recorded when a worktree Run finished. */
export function runChangeTotals(db: DatabaseSync, runIds: readonly string[]): Map<string, ChangeTotals> {
  const totals = new Map<string, ChangeTotals>();
  if (!runIds.length) return totals;
  const rows = db.prepare(`SELECT run_id AS runId,diff_summary_json AS summary FROM run_workdirs WHERE run_id IN (${runIds.map(() => '?').join(',')})`)
    .all(...runIds) as Array<{ runId: string; summary: string }>;
  for (const row of rows) {
    const summary = JSON.parse(row.summary) as { filesChanged?: number; additions?: number; deletions?: number; untrackedFiles?: number };
    if (summary.filesChanged === undefined) continue;
    totals.set(row.runId, { files: summary.filesChanged + (summary.untrackedFiles ?? 0), additions: summary.additions ?? 0, deletions: summary.deletions ?? 0 });
  }
  return totals;
}
