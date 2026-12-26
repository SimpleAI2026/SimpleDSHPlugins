import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createApiHandler, eventsPullAction, type ActionDefinition } from '../src/host/routes/api.ts';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { appendOutbox } from '../src/host/db/outbox.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

function call(action: string, payload: unknown, workspaceId?: string, bodyOverride?: string) {
  return new Request('http://localhost/api/multica', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: bodyOverride ?? JSON.stringify({ contractVersion: 1, action, workspaceId, requestId: crypto.randomUUID(), payload }),
  });
}

test('API validates envelopes, payloads, workspaces, cancellation, and event scope', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-api-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const raw = openDatabase({ stateDir });
  const db = new HostDatabase(raw);
  const workspaceA = crypto.randomUUID();
  const workspaceB = crypto.randomUUID();
  const now = new Date().toISOString();
  const workspaces: Array<[string, string]> = [[workspaceA, 'a'], [workspaceB, 'b']];
  for (const [id, slug] of workspaces) {
    raw.prepare('INSERT INTO workspaces (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(id, slug, slug, now, now);
  }
  raw.exec('CREATE TABLE writes (id TEXT PRIMARY KEY, value TEXT)');
  const fixtureInput = z.object({ value: z.string().min(1), resourceWorkspaceId: z.string().optional() }).strict();
  const fixtureWrite: ActionDefinition<typeof fixtureInput> = {
    input: fixtureInput,
    workspaceRequired: true,
    authorize: (payload, workspaceId) => !payload.resourceWorkspaceId || payload.resourceWorkspaceId === workspaceId,
    handle: async (payload, context) => db.write((tx) => {
      const id = crypto.randomUUID();
      tx.prepare('INSERT INTO writes (id,value) VALUES (?,?)').run(id, payload.value);
      appendOutbox(tx, { workspaceId: context.workspaceId!, type: 'fixture.written', entityId: id });
      return { id };
    }),
  };
  const handler = createApiHandler({
    maxBodyBytes: 512,
    workspaceExists: (id) => {
      const row = raw.prepare('SELECT count(*) AS count FROM workspaces WHERE id=?').get(id) as { count: number };
      return row.count === 1;
    },
    actions: {
      'events.pull': eventsPullAction(db),
      'fixture.write': fixtureWrite,
    },
  });
  try {
    const valid = await handler(call('fixture.write', { value: 'saved' }, workspaceA));
    assert.equal(valid.status, 200);
    const validBody = await valid.json();
    assert.equal(validBody.ok, true);
    let row = raw.prepare('SELECT count(*) AS count FROM writes').get() as { count: number };
    assert.equal(row.count, 1);

    for (const request of [
      call('fixture.write', { value: 'bad' }, workspaceA, '{not-json'),
      call('fixture.write', { value: 42 }, workspaceA),
      call('unknown.action', {}, workspaceA),
      call('fixture.write', { value: 'x'.repeat(600) }, workspaceA),
    ]) {
      const response = await handler(request);
      assert.ok(response.status >= 400);
    }
    const forbidden = await handler(call('fixture.write', { value: 'other', resourceWorkspaceId: workspaceB }, workspaceA));
    assert.equal(forbidden.status, 403);
    const missing = await handler(call('fixture.write', { value: 'missing' }, crypto.randomUUID()));
    assert.equal(missing.status, 404);
    row = raw.prepare('SELECT count(*) AS count FROM writes').get() as { count: number };
    assert.equal(row.count, 1);

    const controller = new AbortController();
    controller.abort();
    const cancelledRequest = new Request('http://localhost/api/multica', {
      method: 'POST', body: JSON.stringify({ contractVersion: 1, action: 'fixture.write', workspaceId: workspaceA, requestId: 'cancelled', payload: { value: 'cancelled' } }), signal: controller.signal,
    });
    const cancelled = await handler(cancelledRequest);
    assert.equal(cancelled.status, 499);
    row = raw.prepare('SELECT count(*) AS count FROM writes').get() as { count: number };
    assert.equal(row.count, 1);

    const events = await handler(call('events.pull', { workspaceId: workspaceA, afterSeq: 0, limit: 200 }, workspaceA));
    const eventBody = await events.json();
    assert.equal(eventBody.ok, true);
    assert.equal(eventBody.result.events.length, 1);
    assert.equal(eventBody.result.events[0].type, 'fixture.written');
    assert.equal(eventBody.result.events[0].workspaceId, workspaceA);
  } finally {
    await db.close();
  }
});
