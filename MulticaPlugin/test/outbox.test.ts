import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { appendOutbox, pruneOutbox, pullOutbox } from '../src/host/db/outbox.ts';
import { withTransaction } from '../src/host/db/transaction.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('pulls ordered batches, resets stale cursors, and rolls back with domain data', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-outbox-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const db = openDatabase({ stateDir });
  try {
    const workspaceId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(workspaceId, 'Test', 'test', now, now);
    const first = withTransaction(db, () => {
      db.prepare('INSERT INTO projects (id,workspace_id,name,created_at,updated_at) VALUES (?,?,?,?,?)').run('project-1', workspaceId, 'Core', now, now);
      return appendOutbox(db, { workspaceId, type: 'project.created', entityId: 'project-1', entityVersion: 1, occurredAt: now });
    });
    assert.equal(first, 1);
    for (let index = 2; index <= 5; index += 1) {
      appendOutbox(db, { workspaceId, type: 'issue.updated', entityId: `issue-${index}`, entityVersion: index, occurredAt: new Date(now).toISOString() });
    }
    const page1 = pullOutbox(db, { workspaceId, afterSeq: 0, limit: 2 });
    assert.deepEqual(page1.events.map((event) => event.seq), [1, 2]);
    assert.equal(page1.hasMore, true);
    assert.equal(page1.nextSeq, 2);
    const page2 = pullOutbox(db, { workspaceId, afterSeq: page1.nextSeq, limit: 2 });
    assert.deepEqual(page2.events.map((event) => event.seq), [3, 4]);
    assert.equal(page2.events[0]?.entityVersion, 3);
    assert.equal(page2.reset, false);
    pruneOutbox(db, { maxRows: 2 });
    const reset = pullOutbox(db, { workspaceId, afterSeq: 2, limit: 2 });
    assert.equal(reset.reset, true);
    assert.equal(reset.nextSeq, 5);
    assert.deepEqual(reset.events, []);
    const future = pullOutbox(db, { workspaceId, afterSeq: 99, limit: 2 });
    assert.equal(future.reset, true);

    assert.throws(() => withTransaction(db, () => {
      db.prepare('DELETE FROM projects WHERE id=?').run('project-1');
      appendOutbox(db, { workspaceId, type: 'project.deleted', entityId: 'project-1' });
      throw new Error('rollback fixture');
    }));
    const project = db.prepare('SELECT count(*) AS count FROM projects WHERE id=?').get('project-1') as { count: number };
    assert.equal(project.count, 1);
    const outbox = db.prepare(`SELECT count(*) AS count FROM event_outbox WHERE type='project.deleted'`).get() as { count: number };
    assert.equal(outbox.count, 0);
  } finally {
    db.close();
  }
});
