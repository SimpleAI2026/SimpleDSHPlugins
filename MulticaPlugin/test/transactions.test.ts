import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase, incrementRevision, RevisionConflictError, withIdempotency } from '../src/host/db/transaction.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

function temp(t: TestContext) {
  mkdirSync(TMP_ROOT, { recursive: true });
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-transaction-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function count(db: HostDatabase, table: string): number {
  return db.read((raw) => {
    const row = raw.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number };
    return row.count;
  });
}

test('serializes concurrent writers and stores idempotent responses once', async (t: TestContext) => {
  const stateDir = temp(t);
  const raw = openDatabase({ stateDir });
  const db = new HostDatabase(raw);
  try {
    const now = new Date().toISOString();
    const workspaceId = crypto.randomUUID();
    raw.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(workspaceId, 'Test', 'test', now, now);
    raw.exec('CREATE TABLE widgets (id TEXT PRIMARY KEY, value INTEGER)');
    const results = await Promise.all(Array.from({ length: 20 }, (_, index) => db.write((tx) => withIdempotency(tx, {
      workspaceId,
      requestId: index < 10 ? 'same-request' : `request-${index}`,
      action: 'widget.create',
    }, () => {
      const id = crypto.randomUUID();
      tx.prepare('INSERT INTO widgets (id,value) VALUES (?,?)').run(id, index);
      return { id, index };
    }))));
    assert.equal(new Set(results.slice(0, 10).map((item) => item.id)).size, 1);
    assert.equal(count(db, 'widgets'), 11);
    assert.equal(count(db, 'idempotency_keys'), 11);
    await assert.rejects(db.write((tx) => {
      tx.prepare('INSERT INTO widgets (id,value) VALUES (?,?)').run('rolled-back', 1);
      throw new Error('fixture failure');
    }), /fixture failure/);
    assert.equal(count(db, 'widgets'), 11);
  } finally {
    await db.close();
  }
});

test('increments revisions with CAS and reports stale writes', async (t: TestContext) => {
  const stateDir = temp(t);
  const db = new HostDatabase(openDatabase({ stateDir }));
  try {
    const now = new Date().toISOString();
    const workspaceId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    const issueId = crypto.randomUUID();
    db.read((raw) => {
      raw.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(workspaceId, 'Test', 'test', now, now);
      raw.prepare('INSERT INTO members (id,workspace_id,user_id,role,name,created_at) VALUES (?,?,?,?,?,?)').run(memberId, workspaceId, 'local', 'owner', 'Local', now);
      raw.prepare(`INSERT INTO issues (id,workspace_id,number,identifier,title,status,priority,creator_type,creator_id,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(issueId, workspaceId, 1, 'MUL-1', 'Issue', 'todo', 'none', 'member', memberId, now, now);
    });
    await db.write((tx) => incrementRevision(tx, { table: 'issues', id: issueId, workspaceId, expectedRevision: 1, updatedAt: now }));
    await assert.rejects(
      db.write((tx) => incrementRevision(tx, { table: 'issues', id: issueId, workspaceId, expectedRevision: 1, updatedAt: now })),
      (error) => error instanceof RevisionConflictError && error.actualRevision === 2,
    );
  } finally {
    await db.close();
  }
});

test('creates a consistent backup before applying a pending migration', async (t: TestContext) => {
  const stateDir = temp(t);
  const migrations = path.join(stateDir, 'migrations');
  mkdirSync(migrations, { recursive: true });
  writeFileSync(path.join(migrations, '0001_initial.sql'), 'CREATE TABLE first (id TEXT PRIMARY KEY);');
  let db = openDatabase({ stateDir, migrationsDir: migrations });
  db.close();
  writeFileSync(path.join(migrations, '0002_second.sql'), 'CREATE TABLE second (id TEXT PRIMARY KEY);');
  db = openDatabase({ stateDir, migrationsDir: migrations });
  try {
    const backups = readdirSync(path.join(stateDir, 'backups')).filter((name) => name.endsWith('.sqlite3'));
    assert.equal(backups.length, 1);
    const row = db.prepare(`SELECT count(*) AS count FROM schema_migrations`).get() as { count: number };
    assert.equal(row.count, 2);
  } finally {
    db.close();
  }
});
