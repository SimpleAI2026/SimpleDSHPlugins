import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { migrateDatabase, openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';

const PROJECT_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

test('migration failure rolls back and a consistent backup restores the previous schema and data', async (t: TestContext) => {
  const root = mkdtempSync(path.join(PROJECT_ROOT, '.cache', 'migration-recovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stateDir = path.join(root, 'state');
  const migrationsDir = path.join(root, 'migrations');
  cpSync(path.join(PROJECT_ROOT, 'migrations'), migrationsDir, { recursive: true });
  const raw = openDatabase({ stateDir, migrationsDir });
  const host = new HostDatabase(raw);
  const workspace = new WorkspaceService(host, { defaultName: 'Multica', issuePrefix: 'MUL' }).initialize();
  const owner = host.db.prepare('SELECT id FROM members WHERE workspace_id=?').get(workspace.id) as { id: string };
  const now = new Date().toISOString();
  const issueId = crypto.randomUUID();
  host.db.prepare(`INSERT INTO issues (
    id,workspace_id,number,identifier,title,status,priority,creator_type,creator_id,position,revision,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(issueId, workspace.id, 1, 'MUL-1', 'Backup fixture', 'todo', 'none', 'member', owner.id, 1, 1, now, now);
  const failureFile = path.join(migrationsDir, '9999_failure.sql');
  writeFileSync(failureFile, 'CREATE TABLE migration_rollback_probe (id TEXT);\nINSERT INTO missing_migration_table VALUES (1);\n');
  const backups = path.join(stateDir, 'backups');
  assert.throws(() => migrateDatabase(raw, migrationsDir, { backupDir: backups, databaseExisted: true }), /Database migration 9999_failure.sql failed/);
  assert.equal((raw.prepare("SELECT count(*) AS count FROM sqlite_master WHERE type='table' AND name='migration_rollback_probe'").get() as { count: number }).count, 0);
  assert.equal((raw.prepare('SELECT count(*) AS count FROM schema_migrations WHERE version=?').get('9999_failure.sql') as { count: number }).count, 0);
  assert.equal((raw.prepare('SELECT title FROM issues WHERE id=?').get(issueId) as { title: string }).title, 'Backup fixture');
  const backupFiles = readdirSync(backups).filter((file) => file.endsWith('.sqlite3'));
  assert.equal(backupFiles.length, 1);
  await host.close();

  const restoreDir = path.join(root, 'restored');
  mkdirSync(restoreDir, { recursive: true });
  cpSync(path.join(backups, backupFiles[0]!), path.join(restoreDir, 'state.sqlite3'));
  const restored = openDatabase({ stateDir: restoreDir });
  assert.equal((restored.prepare('SELECT title FROM issues WHERE id=?').get(issueId) as { title: string }).title, 'Backup fixture');
  assert.equal((restored.prepare('SELECT count(*) AS count FROM schema_migrations WHERE version=?').get('9999_failure.sql') as { count: number }).count, 0);
  restored.close();
});
