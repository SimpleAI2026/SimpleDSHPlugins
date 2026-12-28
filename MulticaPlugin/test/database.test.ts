import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { findPackageRoot, migrateDatabase, openDatabase } from '../src/host/db/database.ts';
import { modelDescriptorSchema } from '../src/shared/runtime-protocol/index.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

function temp(t: TestContext) {
  mkdirSync(TMP_ROOT, { recursive: true });
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-db-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function scalar(db: DatabaseSync, sql: string): unknown {
  const row = db.prepare(sql).get() as Record<string, unknown>;
  return Object.values(row)[0];
}

test('opens WAL SQLite, applies all core tables once, and enforces issue catalogs', (t: TestContext) => {
  const stateDir = temp(t);
  const migrationCount = readdirSync(path.join(findPackageRoot(), 'migrations')).filter((file) => /^\d+_.+\.sql$/.test(file)).length;
  assert.ok(migrationCount > 0);
  let db = openDatabase({ stateDir });
  try {
    assert.equal(scalar(db, 'PRAGMA journal_mode'), 'wal');
    assert.equal(scalar(db, 'PRAGMA foreign_keys'), 1);
    for (const table of ['workspaces', 'issues', 'inbox_items', 'agents', 'runtimes', 'squads', 'runs', 'run_events', 'event_outbox']) {
      assert.equal(scalar(db, `SELECT count(*) FROM sqlite_master WHERE type='table' AND name='${table}'`), 1);
    }
    assert.equal(scalar(db, 'SELECT count(*) FROM schema_migrations'), migrationCount);
    const now = new Date().toISOString();
    const workspaceId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    db.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(workspaceId, 'Test', 'test', now, now);
    db.prepare('INSERT INTO members (id,workspace_id,user_id,role,name,created_at) VALUES (?,?,?,?,?,?)').run(memberId, workspaceId, 'local', 'owner', 'Local User', now);
    const issueId = crypto.randomUUID();
    db.prepare(`INSERT INTO issues (id,workspace_id,number,identifier,title,status,priority,creator_type,creator_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(issueId, workspaceId, 1, 'MUL-1', 'First issue', 'todo', 'none', 'member', memberId, now, now);
    assert.equal(scalar(db, 'SELECT count(*) FROM issues'), 1);
    assert.throws(() => db.prepare(`INSERT INTO issues (id,workspace_id,number,identifier,title,status,priority,creator_type,creator_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(crypto.randomUUID(), workspaceId, 2, 'MUL-2', 'Invalid', 'unknown', 'none', 'member', memberId, now, now), /CHECK/);
    db.close();
    db = openDatabase({ stateDir });
    assert.equal(scalar(db, 'SELECT count(*) FROM schema_migrations'), migrationCount);
    assert.equal(scalar(db, 'SELECT count(*) FROM issues'), 1);
  } finally {
    db.close();
  }
});

test('rolls back a failed migration and prevents normal open from continuing', (t: TestContext) => {
  const stateDir = temp(t);
  const migrations = path.join(stateDir, 'migrations');
  mkdirSync(migrations, { recursive: true });
  writeFileSync(path.join(migrations, '0001_good.sql'), 'CREATE TABLE good (id TEXT PRIMARY KEY);');
  writeFileSync(path.join(migrations, '0002_bad.sql'), 'CREATE TABLE partial (id TEXT); INSERT INTO missing_table VALUES (1);');
  assert.throws(() => openDatabase({ stateDir, migrationsDir: migrations, backup: false }), /0002_bad/);
  const db = new DatabaseSync(path.join(stateDir, 'state.sqlite3'));
  try {
    assert.equal(scalar(db, `SELECT count(*) FROM sqlite_master WHERE type='table' AND name='partial'`), 0);
    assert.equal(scalar(db, 'SELECT count(*) FROM schema_migrations'), 1);
    assert.equal(scalar(db, `SELECT count(*) FROM schema_migrations WHERE version='0001_good.sql'`), 1);
  } finally {
    db.close();
  }
});

test('locatePackageRoot works from source and built locations', () => {
  const root = findPackageRoot();
  assert.equal(path.basename(root), 'MulticaPlugin');
  assert.equal(findPackageRoot(path.join(root, 'lib/index.js')), root);
});

test('0002 model selection migration preserves legacy agent models and marks historical Run snapshots unknown', (t) => {
  const root = temp(t);
  const legacyDir = path.join(root, 'legacy-migrations');
  mkdirSync(legacyDir, { recursive: true });
  writeFileSync(path.join(legacyDir, '0001_initial.sql'), readFileSync(path.join(findPackageRoot(), 'migrations/0001_initial.sql'), 'utf8'));
  const legacyPath = path.join(root, 'legacy.sqlite3');
  const legacy = new DatabaseSync(legacyPath);
  migrateDatabase(legacy, legacyDir);
  const now = new Date().toISOString();
  const workspaceId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  legacy.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(workspaceId, 'Legacy', 'legacy', now, now);
  legacy.prepare('INSERT INTO members (id,workspace_id,user_id,role,name,created_at) VALUES (?,?,?,?,?,?)').run(memberId, workspaceId, 'local', 'owner', 'Owner', now);
  legacy.prepare('INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(runtimeId, workspaceId, 'm', 'Local', 'claude', 'online', now, now);
  legacy.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,instructions,runtime_id,model,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(agentId, workspaceId, memberId, 'Legacy Agent', '', runtimeId, 'claude-sonnet', 'worktree', 'default', now, now);
  legacy.prepare(`INSERT INTO runs (id,workspace_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(crypto.randomUUID(), workspaceId, agentId, runtimeId, 'completed', 'assigned', 'old prompt', 'worktree', '/tmp', 'default', now, now);
  legacy.close();

  const stateDir = path.join(root, 'state');
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(path.join(stateDir, 'state.sqlite3'), readFileSync(legacyPath));
  const migrated = openDatabase({ stateDir });
  try {
    const agent = migrated.prepare('SELECT model,reasoning_effort FROM agents WHERE id=?').get(agentId) as { model: string; reasoning_effort: string | null };
    assert.equal(agent.model, 'claude-sonnet');
    assert.equal(agent.reasoning_effort, null);
    const run = migrated.prepare('SELECT model,model_snapshot_source FROM runs WHERE agent_id=?').get(agentId) as { model: string | null; model_snapshot_source: string };
    assert.equal(run.model, null);
    assert.equal(run.model_snapshot_source, 'legacy-unknown');
    assert.ok(readdirSync(path.join(stateDir, 'backups')).some((name) => name.endsWith('.sqlite3')));
  } finally { migrated.close(); }
  const again = openDatabase({ stateDir });
  try { assert.equal((again.prepare('SELECT count(*) FROM schema_migrations').get() as { 'count(*)': number })['count(*)'], readdirSync(path.join(findPackageRoot(), 'migrations')).filter((file) => file.endsWith('.sql')).length); }
  finally { again.close(); }
});

test('failed 0002 migration rolls back and preserves a consistent pre-migration backup', (t) => {
  const root = temp(t);
  const first = openDatabase({ stateDir: root });
  first.close();
  const badDir = path.join(root, 'bad-migrations');
  mkdirSync(badDir, { recursive: true });
  writeFileSync(path.join(badDir, '0002_broken.sql'), 'ALTER TABLE agents ADD COLUMN temporary_bad TEXT; INSERT INTO missing_table VALUES (1);');
  assert.throws(() => openDatabase({ stateDir: root, migrationsDir: badDir }), /0002_broken/);
  const reopened = openDatabase({ stateDir: root, migrationsDir: path.join(findPackageRoot(), 'migrations'), backup: false });
  try {
    const columns = reopened.prepare('PRAGMA table_info(agents)').all() as Array<{ name: string }>;
    assert.equal(columns.some((column) => column.name === 'temporary_bad'), false);
    assert.equal(columns.some((column) => column.name === 'reasoning_effort'), true);
  } finally { reopened.close(); }
});

test('ModelDescriptor schema preserves full model IDs and reasoning efforts', () => {
  const parsed = modelDescriptorSchema.parse({ id: 'deepseek-official/deepseek-chat', label: 'DeepSeek Chat', provider: 'deepseek-official', isDefault: true, efforts: [{ id: 'high', label: 'High' }] });
  assert.equal(parsed.id, 'deepseek-official/deepseek-chat');
  assert.equal(parsed.efforts[0]?.id, 'high');
});

test('0006 agent workdir migration turns in-place Agents into auto once and keeps worktree Agents and Runs', (t) => {
  const root = temp(t);
  const migrationsDir = path.join(findPackageRoot(), 'migrations');
  const legacyDir = path.join(root, 'legacy-migrations');
  mkdirSync(legacyDir, { recursive: true });
  for (const file of readdirSync(migrationsDir).filter((name) => name.endsWith('.sql') && name < '0006')) {
    writeFileSync(path.join(legacyDir, file), readFileSync(path.join(migrationsDir, file), 'utf8'));
  }
  const stateDir = path.join(root, 'state');
  mkdirSync(stateDir, { recursive: true });
  const legacy = openDatabase({ stateDir, migrationsDir: legacyDir });
  const now = new Date().toISOString();
  const workspaceId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const runtimeId = crypto.randomUUID();
  legacy.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(workspaceId, 'Legacy', 'legacy', now, now);
  legacy.prepare('INSERT INTO members (id,workspace_id,user_id,role,name,created_at) VALUES (?,?,?,?,?,?)').run(memberId, workspaceId, 'local', 'owner', 'Owner', now);
  legacy.prepare('INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(runtimeId, workspaceId, 'm', 'Local', 'claude', 'online', now, now);
  const insertAgent = legacy.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,archived_at,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  insertAgent.run('in-place', workspaceId, memberId, 'In place', runtimeId, 'in_place', 'default', null, now, now);
  insertAgent.run('archived', workspaceId, memberId, 'Archived', runtimeId, 'in_place', 'default', now, now, now);
  insertAgent.run('worktree', workspaceId, memberId, 'Worktree', runtimeId, 'worktree', 'default', null, now, now);
  legacy.prepare(`INSERT INTO runs (id,workspace_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run('old-run', workspaceId, 'in-place', runtimeId, 'completed', 'assigned', 'old', 'in_place', '/tmp', 'default', now, now);
  legacy.close();

  const read = (db: DatabaseSync) => db.prepare('SELECT id,workdir_mode,workdir_auto FROM agents ORDER BY id').all().map((row) => ({ ...row }));
  const migrated = openDatabase({ stateDir });
  try {
    assert.deepEqual(read(migrated), [
      { id: 'archived', workdir_mode: 'worktree', workdir_auto: 1 },
      { id: 'in-place', workdir_mode: 'worktree', workdir_auto: 1 },
      { id: 'worktree', workdir_mode: 'worktree', workdir_auto: 0 },
    ]);
    assert.equal(scalar(migrated, `SELECT workdir_mode FROM runs WHERE id='old-run'`), 'in_place');
    // The user pins an Agent back to in place; reopening must not migrate it again.
    migrated.prepare(`UPDATE agents SET workdir_mode='in_place',workdir_auto=0 WHERE id='in-place'`).run();
  } finally { migrated.close(); }
  const again = openDatabase({ stateDir });
  try { assert.deepEqual(read(again)[1], { id: 'in-place', workdir_mode: 'in_place', workdir_auto: 0 }); }
  finally { again.close(); }
});
