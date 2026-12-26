import assert from 'node:assert/strict';
import test from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { ConnectionFetchRoute } from '@deepseek-ai/dsh-client-connection';
import { registerRoutes } from '../src/host/routes/register.ts';
import { createHostClient, HostClientError } from '../src/client/api/host-client.ts';

test('connection routes install late, deduplicate, and dispose asynchronously', async () => {
  let connection: { fetch: { register: (route: ConnectionFetchRoute) => () => Promise<void> } } | undefined;
  let delayed: ((scope: Context) => void) | undefined;
  let registrations = 0;
  let disposed = false;
  const ctx = {
    get: (name: string) => name === 'connection' ? connection : undefined,
    inject: (_deps: string[], callback: (scope: Context) => void) => { delayed = callback; },
  } as unknown as Context;
  const routes = registerRoutes(ctx, async () => new Response('{}'));
  assert.equal(routes.registered, false);
  connection = {
    fetch: {
      register: (_route) => {
        registrations += 1;
        return async () => {
          await Promise.resolve();
          disposed = true;
        };
      },
    },
  };
  delayed!(ctx);
  delayed!(ctx);
  assert.equal(registrations, 1);
  assert.equal(routes.registered, true);
  await routes.dispose();
  assert.equal(disposed, true);
  assert.equal(routes.registered, false);
});

test('HostClient returns canonical results and validates failures', async () => {
  const client = createHostClient(async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.contractVersion, 1);
    assert.equal(body.action, 'events.pull');
    return Response.json({ ok: true, result: { events: [], nextSeq: 0, reset: false, hasMore: false }, requestId: body.requestId });
  });
  const result = await client.call<{ nextSeq: number }>('events.pull', { afterSeq: 0 });
  assert.equal(result.nextSeq, 0);
  const failing = createHostClient(async () => Response.json({
    ok: false,
    error: { code: 'revision_conflict', message: 'stale', retryable: true, revision: 3 },
  }, { status: 409 }));
  await assert.rejects(failing.call('issue.update', {}), (error) => {
    assert.ok(error instanceof HostClientError);
    assert.equal(error.code, 'revision_conflict');
    assert.equal(error.revision, 3);
    return true;
  });
});

test('HostClient cancellation aborts only the current fetch', async () => {
  let observedSignal: AbortSignal | undefined;
  const client = createHostClient(async (_input, init) => {
    observedSignal = init?.signal ?? undefined;
    return await new Promise<Response>((_resolve, reject) => {
      observedSignal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
  });
  const controller = new AbortController();
  const pending = client.call('events.pull', {}, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(observedSignal?.aborted, true);
});
