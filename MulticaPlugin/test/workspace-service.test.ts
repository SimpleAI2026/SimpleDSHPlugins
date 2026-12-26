import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService, slugifyWorkspace } from '../src/host/modules/workspace/service.ts';
import { pullOutbox } from '../src/host/db/outbox.ts';
import { DEFAULT_CONFIG } from '../src/host/config.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('initializes a local owner and isolates workspace counters, preferences, and events', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-workspace-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const db = new HostDatabase(openDatabase({ stateDir }));
  const service = new WorkspaceService(db, { defaultName: DEFAULT_CONFIG.defaultWorkspaceName, issuePrefix: DEFAULT_CONFIG.defaultIssuePrefix });
  try {
    const first = service.initialize();
    assert.equal(first.name, 'default');
    assert.equal(first.issuePrefix, 'MUL');
    assert.equal(service.localMember(first.id)?.role, 'owner');
    assert.equal(service.initialize().id, first.id);
    const input = { name: 'Second Workspace', requestId: 'create-second', idempotencyWorkspaceId: first.id };
    const second = await service.create(input);
    const repeated = await service.create(input);
    assert.equal(second.id, repeated.id);
    assert.equal(service.list().workspaces.length, 2);
    const expectedPreferences = [
      { kind: 'agent_failures', enabled: 1 }, { kind: 'assignments', enabled: 1 }, { kind: 'comments', enabled: 1 },
      { kind: 'mentions', enabled: 1 }, { kind: 'properties', enabled: 1 }, { kind: 'status_changes', enabled: 0 },
    ];
    const preferences = (workspaceId: string) => db.read((raw) => (raw.prepare('SELECT kind,enabled FROM notification_preferences WHERE workspace_id=? ORDER BY kind').all(workspaceId) as Array<{ kind: string; enabled: number }>).map((row) => ({ ...row })));
    assert.deepEqual(preferences(first.id), expectedPreferences);
    assert.deepEqual(preferences(second.id), expectedPreferences);
    assert.equal(service.localMember(second.id)?.role, 'owner');
    assert.notEqual(service.localMember(second.id)?.id, service.localMember(first.id)?.id);
    await assert.rejects(service.create({ name: 'Duplicate', slug: 'second-workspace', requestId: 'duplicate-slug', idempotencyWorkspaceId: first.id }), /Workspace slug already exists: second-workspace/);
    assert.equal(service.list().workspaces.length, 2);
    assert.equal(service.current('client-a').id, first.id);
    await service.switch(second.id, 'client-a');
    assert.equal(service.current('client-a').id, second.id);
    assert.equal(service.current('default').id, first.id);

    await db.write((tx) => {
      tx.prepare('UPDATE workspace_counters SET next_issue_number=2 WHERE workspace_id=?').run(first.id);
      const insert = tx.prepare(`INSERT INTO ui_preferences (workspace_id,client_id,key,value_json,updated_at) VALUES (?,?,?,?,?)`);
      insert.run(first.id, 'client-a', 'draft', JSON.stringify('first draft'), new Date().toISOString());
      insert.run(second.id, 'client-a', 'draft', JSON.stringify('second draft'), new Date().toISOString());
    });
    assert.equal(db.read((raw) => (raw.prepare('SELECT next_issue_number AS n FROM workspace_counters WHERE workspace_id=?').get(second.id) as { n: number }).n), 1);
    const drafts = db.read((raw) => raw.prepare(`SELECT workspace_id,value_json FROM ui_preferences WHERE key='draft' ORDER BY workspace_id`).all());
    assert.equal(drafts.length, 2);
    assert.equal(pullOutbox(db.db, { workspaceId: first.id, afterSeq: 0, limit: 200 }).events.every((event) => event.workspaceId === first.id), true);
    assert.equal(pullOutbox(db.db, { workspaceId: second.id, afterSeq: 0, limit: 200 }).events.every((event) => event.workspaceId === second.id), true);
    await service.rename(second.id, 'Renamed', 'rename-second');
    assert.equal(service.current('client-a').name, 'Renamed');
    assert.equal(slugifyWorkspace('工作区'), 'workspace');
  } finally {
    await db.close();
  }
});

test('upgrades only the built-in default name without rewriting workspace data', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-workspace-upgrade-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const db = new HostDatabase(openDatabase({ stateDir }));
  try {
    const legacy = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' }).initialize();
    await db.write((tx) => {
      tx.prepare('UPDATE workspace_counters SET next_issue_number=7 WHERE workspace_id=?').run(legacy.id);
      tx.prepare(`INSERT INTO issues (id,workspace_id,number,identifier,title,status,priority,creator_type,creator_id,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run('legacy-issue-id', legacy.id, 3, 'MUL-3', 'Keep legacy issue', 'todo', 'medium', 'member', 'local-owner', new Date().toISOString(), new Date().toISOString());
      tx.prepare(`INSERT INTO ui_preferences (workspace_id,client_id,key,value_json,updated_at) VALUES (?,?,?,?,?)`)
        .run(legacy.id, 'web', 'draft', JSON.stringify({ issue: 'keep me' }), new Date().toISOString());
      tx.prepare('UPDATE notification_preferences SET enabled=0 WHERE workspace_id=? AND kind=?').run(legacy.id, 'comments');
    });
    const before = db.read((raw) => ({
      counter: raw.prepare('SELECT next_issue_number FROM workspace_counters WHERE workspace_id=?').get(legacy.id),
      drafts: raw.prepare('SELECT * FROM ui_preferences WHERE workspace_id=?').all(legacy.id),
      preferences: raw.prepare('SELECT * FROM notification_preferences WHERE workspace_id=? ORDER BY kind').all(legacy.id),
      issues: raw.prepare('SELECT * FROM issues WHERE workspace_id=? ORDER BY id').all(legacy.id),
    }));
    const service = new WorkspaceService(db, { defaultName: 'default', issuePrefix: 'MUL' });
    const upgraded = service.initialize();
    assert.equal(upgraded.id, legacy.id);
    assert.equal(upgraded.name, 'default');
    assert.equal(upgraded.slug, 'multica');
    assert.equal(upgraded.createdAt, legacy.createdAt);
    assert.deepEqual(db.read((raw) => ({
      counter: raw.prepare('SELECT next_issue_number FROM workspace_counters WHERE workspace_id=?').get(legacy.id),
      drafts: raw.prepare('SELECT * FROM ui_preferences WHERE workspace_id=?').all(legacy.id),
      preferences: raw.prepare('SELECT * FROM notification_preferences WHERE workspace_id=? ORDER BY kind').all(legacy.id),
      issues: raw.prepare('SELECT * FROM issues WHERE workspace_id=? ORDER BY id').all(legacy.id),
    })), before);
    const events = pullOutbox(db.db, { workspaceId: legacy.id, afterSeq: 0, limit: 20 }).events;
    assert.deepEqual(events.map((event) => event.type), ['workspace.created', 'workspace.updated']);
    assert.equal(service.initialize().updatedAt, upgraded.updatedAt);
    assert.equal(pullOutbox(db.db, { workspaceId: legacy.id, afterSeq: 0, limit: 20 }).events.length, 2);

    const custom = await service.create({ name: 'Multica', slug: 'custom-multica', requestId: 'custom-multica', idempotencyWorkspaceId: legacy.id });
    await service.rename(legacy.id, 'My workspace', 'rename-default');
    service.initialize();
    assert.equal(service.repository().get(legacy.id)?.name, 'My workspace');
    assert.equal(service.repository().get(custom.id)?.name, 'Multica');
    await service.rename(legacy.id, 'Multica', 'customize-default-name');
    assert.equal(service.initialize().name, 'Multica');
  } finally {
    await db.close();
  }
});
