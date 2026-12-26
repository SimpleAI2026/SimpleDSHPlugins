import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_DATABASE_NAME = 'state.sqlite3';

export interface OpenDatabaseOptions {
  stateDir: string;
  migrationsDir?: string;
  filename?: string;
  backup?: boolean;
}

export function findPackageRoot(start = fileURLToPath(import.meta.url)): string {
  let current = statSync(start).isDirectory() ? start : path.dirname(start);
  while (true) {
    const manifestPath = path.join(current, 'package.json');
    if (existsSync(manifestPath)) {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { name?: string };
      if (manifest.name === 'dsh-multica-plugin') return current;
    }
    const parent = path.dirname(current);
    if (parent === current) throw new Error('Unable to locate dsh-multica-plugin package root');
    current = parent;
  }
}

function sqlPath(filePath: string): string {
  return path.resolve(filePath).replaceAll("'", "''");
}

export function backupDatabase(db: DatabaseSync, backupDir: string): string {
  mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const suffix = `${new Date().toISOString().replaceAll(/[^0-9]/g, '')}-${randomUUID().slice(0, 8)}`;
  const target = path.join(backupDir, `state-${suffix}.sqlite3`);
  db.exec(`VACUUM INTO '${sqlPath(target)}'`);
  return target;
}

export function migrateDatabase(
  db: DatabaseSync,
  migrationsDir: string,
  options: { backupDir?: string; backup?: boolean; databaseExisted?: boolean } = {},
): number[] {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((row) => String((row as { version: string }).version)));
  const files = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d+_.+\.sql$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const pending = files.filter((file) => !applied.has(file));
  if (options.backup !== false && options.backupDir && options.databaseExisted && pending.length > 0) {
    backupDatabase(db, options.backupDir);
  }
  const appliedNow: number[] = [];
  for (const file of pending) {
    const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
    const foreignKeysOff = sql.startsWith('-- multica:foreign-keys-off');
    if (foreignKeysOff) db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(sql);
      if (foreignKeysOff) {
        const violations = db.prepare('PRAGMA foreign_key_check').all();
        if (violations.length > 0) throw new Error(`Migration left ${violations.length} foreign key violations`);
      }
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(file, new Date().toISOString());
      db.exec('COMMIT');
      if (foreignKeysOff) db.exec('PRAGMA foreign_keys = ON');
      appliedNow.push(files.indexOf(file));
    } catch (cause) {
      try { db.exec('ROLLBACK'); } catch { /* transaction may already be committed */ }
      if (foreignKeysOff) db.exec('PRAGMA foreign_keys = ON');
      throw new Error(`Database migration ${file} failed: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  return appliedNow;
}

export function openDatabase(options: OpenDatabaseOptions): DatabaseSync {
  mkdirSync(options.stateDir, { recursive: true, mode: 0o700 });
  const dbPath = path.join(options.stateDir, options.filename ?? DEFAULT_DATABASE_NAME);
  const databaseExisted = existsSync(dbPath) && statSync(dbPath).size > 0;
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA synchronous = NORMAL');
    const migrationsDir = options.migrationsDir ?? path.join(findPackageRoot(), 'migrations');
    migrateDatabase(db, migrationsDir, {
      backupDir: path.join(options.stateDir, 'backups'),
      backup: options.backup,
      databaseExisted,
    });
    return db;
  } catch (cause) {
    db.close();
    throw cause;
  }
}
