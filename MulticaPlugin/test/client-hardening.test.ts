import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { applyEventToQueryCache, createEventSource, optimisticUpdate } from '../src/client/api/event-source.ts';
import { createUiIntentController } from '../src/client/app/ui-intents.ts';
import { MulticaLocaleRuntime } from '../src/client/app/locale.ts';
import { createHostClient, HostClientError } from '../src/client/api/host-client.ts';
import type { MulticaEvent } from '../src/shared/contracts/index.ts';
import type { HostCall } from '../src/client/types.ts';
import en from '../locale/en.json' with { type: 'json' };

const require = createRequire(import.meta.url);

function event(type: string, seq = 1): MulticaEvent {
  return { seq, workspaceId: crypto.randomUUID(), type, entityId: 'entity-1', entityVersion: seq, occurredAt: new Date().toISOString() };
}

test('TEST-18 event types invalidate their real query roots', async (t) => {
  const queryClient = new QueryClient();
  t.after(() => queryClient.clear());
  for (const [type, roots] of Object.entries({
    'issue.commented': ['activity', 'inbox'],
    'issue.mentioned': ['activity', 'inbox'],
    'attachment.created': ['attachments'],
    'project.created': ['projects'],
    'label.created': ['labels'],
    'issue.updated': ['issues', 'issue', 'inbox'],
  })) {
    for (const root of roots) queryClient.setQueryData([root], { stale: false });
    await applyEventToQueryCache(queryClient, event(type));
    for (const root of roots) assert.equal(queryClient.getQueryState([root])?.isInvalidated, true, `${type} must invalidate ${root}`);
    queryClient.clear();
  }
});

test('TEST-18b abort and stop/start never surface cancellation errors', async () => {
  const errors: unknown[] = [];
  let rejectPull!: (cause: unknown) => void;
  const source = createEventSource({
    workspaceId: crypto.randomUUID(),
    call: async <T>(_action: string, _payload: unknown, options?: { signal?: AbortSignal }): Promise<T> => {
      return new Promise<T>((_resolve, reject) => {
        rejectPull = reject;
        options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      });
    },
    onEvent: () => {},
    onError: (cause) => { errors.push(cause); },
  });
  source.start();
  source.stop();
  source.start();
  rejectPull(new DOMException('Aborted', 'AbortError'));
  await source.idle();
  source.stop();
  assert.deepEqual(errors, []);
});

test('TEST-18c optimistic rollback removes a previously empty query', async (t) => {
  const queryClient = new QueryClient();
  t.after(() => queryClient.clear());
  const queryKey = ['issue', 'new-issue'];
  const result = await optimisticUpdate({
    queryClient, queryKey, update: () => ({ status: 'optimistic' }), mutate: async () => { throw new Error('rejected'); },
  });
  assert.equal(result, false);
  assert.equal(queryClient.getQueryData(queryKey), undefined);
});

test('TEST-20a failed intent acknowledgement retries without reapplying', async (t) => {
  const intent = { seq: 1, intentId: crypto.randomUUID(), area: 'issues' as const };
  let heartbeats = 0;
  let ackAttempts = 0;
  const call = (async (_action: string, payload: unknown) => {
    const value = payload as { ackSeq?: number };
    if (value.ackSeq !== undefined) {
      ackAttempts += 1;
      if (ackAttempts === 1) throw new Error('ack unavailable');
      return { clientReady: true, intent: null };
    }
    heartbeats += 1;
    return { clientReady: true, intent: heartbeats === 1 || ackAttempts === 1 ? intent : null };
  }) as HostCall;
  const opened: unknown[] = [];
  const controller = createUiIntentController({ call, clientId: 'ack-retry', layoutAvailable: true, onIntent: (value) => opened.push(value) });
  controller.start();
  t.after(() => controller.stop());
  await controller.heartbeat();
  await controller.heartbeat();
  assert.equal(opened.length, 1);
  assert.equal(ackAttempts, 2);
});

test('TEST-20b stopped heartbeat discards its late intent', async (t) => {
  const intent = { seq: 2, intentId: crypto.randomUUID(), area: 'team' as const };
  let release!: (value: { clientReady: boolean; intent: typeof intent }) => void;
  let heartbeatCalls = 0;
  const call = (async (_action: string, payload: unknown) => {
    const value = payload as { ackSeq?: number };
    if (value.ackSeq !== undefined) return { clientReady: true, intent: null };
    heartbeatCalls += 1;
    return new Promise<{ clientReady: boolean; intent: typeof intent }>((resolve) => { release = resolve; });
  }) as HostCall;
  const opened: unknown[] = [];
  const controller = createUiIntentController({ call, clientId: 'stop-race', layoutAvailable: true, onIntent: (value) => opened.push(value) });
  controller.start();
  const inFlight = controller.heartbeat();
  controller.stop();
  t.after(() => controller.stop());
  release({ clientReady: true, intent });
  await inFlight;
  await Promise.resolve();
  assert.equal(heartbeatCalls, 1);
  assert.deepEqual(opened, []);
});

test('TEST-27 locale has() is prototype-safe', () => {
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('en');
  assert.equal(runtime.has('toString'), false);
});

test('TEST-27b known Host error codes have specific copy', () => {
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('en');
  assert.equal(runtime.errorMessage({ code: 'agent_name_exists', message: 'Duplicate agent' }), 'An active Agent with this name already exists');
});

test('TEST-27c unknown Host errors preserve their safe message', () => {
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('en');
  assert.equal(runtime.errorMessage({ code: 'new_host_code', message: 'Runtime rejected the request' }), 'Runtime rejected the request');
});

test('TEST-27d missing singular does not fall back to plural', () => {
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('en');
  const oneKey = 'common.modelsCount_one' as keyof typeof en;
  const original = en[oneKey];
  delete (en as Record<string, string | undefined>)[oneKey];
  try { assert.equal(runtime.t('common.modelsCount', { count: 1 }), 'Untranslated text'); }
  finally { (en as Record<string, string | undefined>)[oneKey] = original; }
});

test('TEST-28 network and non-JSON failures are retryable Host errors', async () => {
  const network = createHostClient(async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(network.call('workspace.list', {}), (cause) => {
    assert.ok(cause instanceof HostClientError);
    assert.equal(cause.code, 'host_unavailable');
    assert.equal(cause.retryable, true);
    return true;
  });
  const invalid = createHostClient(async () => new Response('<html>offline</html>', { status: 502 }));
  await assert.rejects(invalid.call('workspace.list', {}), (cause) => {
    assert.ok(cause instanceof HostClientError);
    assert.equal(cause.code, 'host_unavailable');
    assert.equal(cause.retryable, true);
    return true;
  });
});

test('TEST-29 Markdown blocks top navigation and remote images', async (t) => {
  const result = await build({
    stdin: { resolveDir: process.cwd(), contents: "export { Markdown } from './src/client/ui/Markdown.tsx';" },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  const Markdown = module.exports.Markdown as React.ComponentType<{ children: string }>;
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => { root.render(React.createElement(Markdown, null, '[external](https://example.com)\n\n![pixel](https://example.com/pixel.png)')); });
  const anchor = document.querySelector('a')!;
  assert.equal(anchor.getAttribute('target'), '_blank');
  assert.match(anchor.getAttribute('rel') ?? '', /noopener/);
  assert.equal(document.querySelector('img'), null);
});


test('TEST-18e useMulticaEvents wires document visibility to polling', async (t) => {
  const result = await build({
    stdin: { resolveDir: process.cwd(), contents: "export { useMulticaEvents } from './src/client/api/multica-data.ts'; export { QueryClient, QueryClientProvider } from '@tanstack/react-query';" },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  const useMulticaEvents = module.exports.useMulticaEvents as (call: HostCall, workspaceId?: string) => void;
  const { QueryClient: HookQueryClient, QueryClientProvider: HookQueryClientProvider } = module.exports as any;
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  Object.defineProperty(dom.window.document, 'visibilityState', { configurable: true, value: 'hidden' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const delays: number[] = [];
  const originalSetTimeout = globalThis.setTimeout;
  (globalThis as unknown as { setTimeout: unknown }).setTimeout = (_callback: () => void, delay: number) => { delays.push(delay); return delay; };
  t.after(() => { (globalThis as unknown as { setTimeout: unknown }).setTimeout = originalSetTimeout; });
  const calls = (async <T>(): Promise<T> => ({ events: [], nextSeq: 0, reset: false, hasMore: false } as T)) as HostCall;
  const queryClient = new HookQueryClient();
  const root = createRoot(document.getElementById('root')!);
  function View() {
    useMulticaEvents(calls, 'workspace-1');
    return null;
  }
  t.after(async () => {
    await act(async () => { root.unmount(); });
    queryClient.clear();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => { root.render(React.createElement(HookQueryClientProvider, { client: queryClient }, React.createElement(View))); });
  await act(async () => { await Promise.resolve(); });
  assert.ok(delays.includes(5000), `expected hidden poll interval, got ${delays.join(',')}`);
});
