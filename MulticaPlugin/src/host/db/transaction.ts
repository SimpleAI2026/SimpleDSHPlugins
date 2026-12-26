import type { DatabaseSync } from 'node:sqlite';

export class RevisionConflictError extends Error {
  readonly code = 'revision_conflict';
  readonly retryable = true;
  readonly resourceId: string;
  readonly expectedRevision: number;
  readonly actualRevision: number | null;

  constructor(resourceId: string, expectedRevision: number, actualRevision: number | null) {
    super(`Revision conflict for ${resourceId}: expected ${expectedRevision}, actual ${actualRevision ?? 'missing'}`);
    this.resourceId = resourceId;
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

export function withTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (cause) {
    try { db.exec('ROLLBACK'); } catch { /* preserve the original failure */ }
    throw cause;
  }
}

export class HostDatabase {
  private tail: Promise<void> = Promise.resolve();
  private transactionActive = false;
  readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  read<T>(read: (db: DatabaseSync) => T): T {
    return read(this.db);
  }

  get inTransaction(): boolean {
    return this.transactionActive;
  }

  write<T>(work: (db: DatabaseSync) => T | Promise<T>): Promise<T> {
    if (this.transactionActive) return Promise.resolve().then(() => work(this.db));
    const result = this.tail.then(async () => {
      this.transactionActive = true;
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const value = await work(this.db);
        this.db.exec('COMMIT');
        return value;
      } catch (cause) {
        try { this.db.exec('ROLLBACK'); } catch { /* preserve the original failure */ }
        throw cause;
      } finally {
        this.transactionActive = false;
      }
    });
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }

  async close(): Promise<void> {
    await this.tail;
    this.db.close();
  }
}

export function withIdempotency<T>(
  db: DatabaseSync,
  key: { workspaceId: string; requestId: string; action: string },
  work: () => T,
): T {
  const existing = db.prepare(
    'SELECT response_json FROM idempotency_keys WHERE workspace_id=? AND request_id=? AND action=?',
  ).get(key.workspaceId, key.requestId, key.action) as { response_json: string } | undefined;
  if (existing) return JSON.parse(existing.response_json) as T;
  const result = work();
  db.prepare(
    'INSERT INTO idempotency_keys (workspace_id,request_id,action,response_json,created_at) VALUES (?,?,?,?,?)',
  ).run(key.workspaceId, key.requestId, key.action, JSON.stringify(result), new Date().toISOString());
  return result;
}

export async function withAsyncIdempotency<T>(
  db: DatabaseSync,
  key: { workspaceId: string; requestId: string; action: string },
  work: () => Promise<T>,
): Promise<T> {
  const existing = db.prepare(
    'SELECT response_json FROM idempotency_keys WHERE workspace_id=? AND request_id=? AND action=?',
  ).get(key.workspaceId, key.requestId, key.action) as { response_json: string } | undefined;
  if (existing) return JSON.parse(existing.response_json) as T;
  const result = await work();
  db.prepare(
    'INSERT INTO idempotency_keys (workspace_id,request_id,action,response_json,created_at) VALUES (?,?,?,?,?)',
  ).run(key.workspaceId, key.requestId, key.action, JSON.stringify(result), new Date().toISOString());
  return result;
}

export function incrementRevision(
  db: DatabaseSync,
  options: {
    table: 'issues' | 'runs';
    id: string;
    workspaceId: string;
    expectedRevision: number;
    updatedAt: string;
  },
): number {
  const current = db.prepare(`SELECT revision FROM ${options.table} WHERE id=? AND workspace_id=?`).get(options.id, options.workspaceId) as { revision: number } | undefined;
  if (!current || current.revision !== options.expectedRevision) {
    throw new RevisionConflictError(options.id, options.expectedRevision, current?.revision ?? null);
  }
  const next = options.expectedRevision + 1;
  const result = db.prepare(`UPDATE ${options.table} SET revision=?, updated_at=? WHERE id=? AND workspace_id=? AND revision=?`).run(
    next,
    options.updatedAt,
    options.id,
    options.workspaceId,
    options.expectedRevision,
  );
  if (result.changes !== 1) throw new RevisionConflictError(options.id, options.expectedRevision, null);
  return next;
}
