import test from 'node:test';
import assert from 'node:assert/strict';
import { createHostClient } from '../src/client/api/host-client.ts';

const options = { getBaseURI: () => 'http://localhost/workbench/', getOrigin: () => 'http://localhost' };

test('已开始的会话等待连接丢失时不切地址再等待一次', async () => {
  const attempts = [];
  const { call } = createHostClient({ ...options, fetchRequest: async (url) => {
    attempts.push(url);
    throw new TypeError('connection lost');
  } });
  await assert.rejects(call('session_wait', { sessionId: 'slow-session', afterSeq: 3 }), /connection lost/);
  assert.equal(attempts.length, 1);
});

test('HTTP 404 从未开始等待，仍可发现正确 Host 路由', async () => {
  const attempts = [];
  const { call } = createHostClient({ ...options, fetchRequest: async (url) => {
    attempts.push(url);
    return attempts.length === 1 ? new Response('not found', { status: 404 })
      : Response.json({ ok: true, completed: false, reason: 'timeout', sessionId: 'slow-session' });
  } });
  assert.equal((await call('session_wait', { sessionId: 'slow-session', afterSeq: 3 })).reason, 'timeout');
  assert.deepEqual(attempts, ['http://localhost/workbench/api/mycreator', 'http://localhost/api/mycreator']);
});
