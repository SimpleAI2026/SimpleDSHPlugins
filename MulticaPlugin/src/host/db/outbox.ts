import type { DatabaseSync } from 'node:sqlite';
import type { MulticaEvent } from '../../shared/contracts/index.ts';

export interface AppendOutboxInput {
  workspaceId: string;
  type: string;
  entityId?: string | null;
  entityVersion?: number | null;
  occurredAt?: string;
  payload?: Record<string, unknown>;
}

export function appendOutbox(db: DatabaseSync, input: AppendOutboxInput): number {
  const result = db.prepare(`INSERT INTO event_outbox
    (workspace_id,type,entity_id,entity_version,occurred_at,payload_json)
    VALUES (?,?,?,?,?,?)`).run(
    input.workspaceId,
    input.type,
    input.entityId ?? null,
    input.entityVersion ?? null,
    input.occurredAt ?? new Date().toISOString(),
    JSON.stringify(input.payload ?? {}),
  );
  return Number(result.lastInsertRowid);
}

interface OutboxRow {
  seq: number;
  workspace_id: string;
  type: string;
  entity_id: string | null;
  entity_version: number | null;
  occurred_at: string;
  payload_json: string;
}

function mapEvent(row: OutboxRow): MulticaEvent {
  return {
    seq: row.seq,
    workspaceId: row.workspace_id,
    type: row.type,
    entityId: row.entity_id,
    entityVersion: row.entity_version,
    occurredAt: row.occurred_at,
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
  };
}

export function pullOutbox(db: DatabaseSync, input: { workspaceId: string; afterSeq: number; limit: number }) {
  const limit = Math.max(1, Math.min(1000, Math.trunc(input.limit)));
  const bounds = db.prepare('SELECT min(seq) AS min_seq, max(seq) AS max_seq FROM event_outbox WHERE workspace_id=?').get(input.workspaceId) as {
    min_seq: number | null;
    max_seq: number | null;
  };
  const newest = bounds.max_seq ?? 0;
  const reset = input.afterSeq > newest || (bounds.min_seq !== null && input.afterSeq > 0 && input.afterSeq + 1 < bounds.min_seq) || (bounds.min_seq === null && input.afterSeq > 0);
  if (reset) return { events: [], nextSeq: newest, reset: true, hasMore: false };
  const rows = db.prepare(`SELECT * FROM event_outbox WHERE workspace_id=? AND seq>? ORDER BY seq ASC LIMIT ?`)
    .all(input.workspaceId, input.afterSeq, limit + 1) as unknown as OutboxRow[];
  const hasMore = rows.length > limit;
  const visible = hasMore ? rows.slice(0, limit) : rows;
  return {
    events: visible.map(mapEvent),
    nextSeq: visible.length ? visible[visible.length - 1]!.seq : input.afterSeq,
    reset: false,
    hasMore,
  };
}

export function pruneOutbox(db: DatabaseSync, options: { maxRows?: number; olderThan?: string } = {}): number {
  const maxRows = options.maxRows ?? 50000;
  const threshold = db.prepare('SELECT max(seq) AS max_seq FROM event_outbox').get() as { max_seq: number | null };
  const oldestAllowed = Math.max(0, (threshold.max_seq ?? 0) - maxRows);
  let result;
  if (options.olderThan) {
    result = db.prepare('DELETE FROM event_outbox WHERE seq <= ? OR occurred_at < ?').run(oldestAllowed, options.olderThan);
  } else {
    result = db.prepare('DELETE FROM event_outbox WHERE seq <= ?').run(oldestAllowed);
  }
  let deleted = Number(result.changes);
  const runs = db.prepare('SELECT run_id,max(sequence) AS max_sequence FROM run_events GROUP BY run_id').all() as Array<{ run_id: string; max_sequence: number }>;
  for (const run of runs) {
    const events = db.prepare('DELETE FROM run_events WHERE run_id=? AND sequence<=?').run(run.run_id, Math.max(0, run.max_sequence - maxRows));
    deleted += Number(events.changes);
  }
  return deleted;
}
