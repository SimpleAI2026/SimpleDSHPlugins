import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { backfillSourceRoots } from '../src/host/agent/workdir-lineage.ts';
import { openDatabase } from '../src/host/db/database.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const MIGRATIONS = fileURLToPath(new URL('../migrations', import.meta.url));

/** A database at the 0006 schema with worktree rows chained the way 0.12.0 wrote them. */
function upgraded(t: TestContext, chain: (worktrees: string) => Array<[runId: string, original: string, actual: string]>) {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-migrate-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const oldMigrations = path.join(stateDir, 'old-migrations');
  mkdirSync(oldMigrations);
  for (const file of readdirSync(MIGRATIONS)) if (file < '0007') copyFileSync(path.join(MIGRATIONS, file), path.join(oldMigrations, file));
  const worktrees = path.join(stateDir, 'worktrees');
  mkdirSync(worktrees);
  const old = openDatabase({ stateDir, migrationsDir: oldMigrations });
  old.exec('PRAGMA foreign_keys = OFF');
  const now = new Date().toISOString();
  for (const [runId, original, actual] of chain(worktrees)) {
    old.prepare(`INSERT INTO run_workdirs (run_id,workspace_id,original_path,actual_path,mode,base_commit,branch,diff_summary_json,created_at,updated_at)
      VALUES (?,'w',?,?,'worktree','abc','b','{}',?,?)`).run(runId, original, actual, now, now);
  }
  old.close();
  const db = openDatabase({ stateDir });
  t.after(() => db.close());
  backfillSourceRoots(db, stateDir);
  const roots = Object.fromEntries((db.prepare('SELECT run_id,source_root FROM run_workdirs').all() as Array<{ run_id: string; source_root: string | null }>)
    .map((row) => [row.run_id, row.source_root]));
  return { db, stateDir, roots };
}

test('upgrading backfills the source repository through a three-level worktree chain', (t) => {
  const { db, stateDir, roots } = upgraded(t, (worktrees) => [
    ['r1', '/repo', path.join(worktrees, 'r1')],
    ['r2', path.join(worktrees, 'r1'), path.join(worktrees, 'r2')],
    ['r3', path.join(worktrees, 'r2'), path.join(worktrees, 'r3')],
    ['chat-2', '/repo', path.join(worktrees, 'r1')],
  ]);
  assert.deepEqual(roots, { r1: '/repo', r2: '/repo', r3: '/repo', 'chat-2': '/repo' });
  assert.ok(readdirSync(path.join(stateDir, 'backups')).length >= 1, 'the database is backed up before migrating');
  const columns = (db.prepare('PRAGMA table_info(runs)').all() as Array<{ name: string }>).map((column) => column.name);
  assert.ok(columns.includes('workdir_policy') && columns.includes('owner_instance_id'));
  backfillSourceRoots(db, stateDir);
});

test('a chain with a missing link stays unresolved instead of pointing at a managed worktree', (t) => {
  const { roots } = upgraded(t, (worktrees) => [
    ['r3', path.join(worktrees, 'r2'), path.join(worktrees, 'r3')],
  ]);
  assert.deepEqual(roots, { r3: null });
});
