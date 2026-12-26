import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { HostCall } from '../src/client/types.ts';
import type { RunEvent } from '../src/shared/runtime-protocol/index.ts';

const require = createRequire(import.meta.url);

async function loadHook() {
  const result = await build({
    stdin: { resolveDir: process.cwd(), contents: "export { useRunEvents } from './src/client/api/run-data.ts';" },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports.useRunEvents as (call: HostCall, workspaceId: string, runId: string, active: boolean) => {
    events: RunEvent[]; error: string | null; pending: boolean; resetCount: number; droppedBefore: number; refresh: () => Promise<void>;
  };
}

async function harness(t: TestContext, calls: HostCall) {
  const useRunEvents = await loadHook();
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, AbortController })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  function View({ runId, active = true }: { runId: string; active?: boolean }) {
    const state = useRunEvents(calls, 'workspace-1', runId, active);
    return React.createElement('div', {
      'data-pending': state.pending, 'data-error': state.error ?? '', 'data-count': state.events.length,
      'data-reset': state.resetCount, 'data-dropped': state.droppedBefore,
    });
  }
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  const render = async (runId: string, active = true) => { await act(async () => { root.render(React.createElement(View, { runId, active })); }); };
  const state = () => document.querySelector('[data-pending]')!;
  const waitFor = async (predicate: () => boolean) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 5)); });
    }
    assert.ok(predicate());
  };
  return { dom, render, state, waitFor };
}

function runEvent(runId: string, sequence: number): RunEvent {
  return {
    id: crypto.randomUUID(), runId, sequence, provider: 'claude', providerType: 'message',
    event: { type: 'message', content: `event-${sequence}`, delta: false }, truncated: false, omittedBytes: 0,
    createdAt: new Date(sequence * 1000).toISOString(),
  };
}

test('TEST-19 stale run responses cannot overwrite the current run state', async (t) => {
  const pending = new Map<string, { resolve: (events: RunEvent[]) => void; reject: (cause: unknown) => void }>();
  const calls = (async <T>(action: string, payload: unknown): Promise<T> => {
    if (action === 'events.pull') return { events: [], nextSeq: 0, reset: false, hasMore: false } as T;
    if (action === 'run.events') {
      const runId = String((payload as { runId: string }).runId);
      return new Promise<T>((resolve, reject) => { pending.set(runId, { resolve: resolve as (events: RunEvent[]) => void, reject }); });
    }
    throw new Error(`Unexpected action ${action}`);
  }) as HostCall;
  const fixture = await harness(t, calls);
  await fixture.render('run-a');
  await fixture.waitFor(() => pending.has('run-a'));
  await fixture.render('run-b');
  pending.get('run-a')!.reject(new Error('old run failed'));
  await fixture.waitFor(() => pending.has('run-b'));
  assert.equal(fixture.state().getAttribute('data-error'), '');
  assert.equal(fixture.state().getAttribute('data-pending'), 'true');
  pending.get('run-b')!.resolve([]);
  await fixture.waitFor(() => fixture.state().getAttribute('data-pending') === 'false');
  assert.equal(fixture.state().getAttribute('data-error'), '');
});

test('TEST-19b aborting a closed transcript does not surface an error', async (t) => {
  let rejectEvents!: (cause: unknown) => void;
  const calls = (async <T>(action: string): Promise<T> => {
    if (action === 'events.pull') return { events: [], nextSeq: 0, reset: false, hasMore: false } as T;
    if (action === 'run.events') return new Promise<T>((_resolve, reject) => { rejectEvents = reject; });
    throw new Error(`Unexpected action ${action}`);
  }) as HostCall;
  const fixture = await harness(t, calls);
  await fixture.render('run-a');
  await fixture.waitFor(() => rejectEvents !== undefined);
  await fixture.render('run-a', false);
  rejectEvents(new DOMException('Aborted', 'AbortError'));
  await act(async () => { await Promise.resolve(); });
  assert.equal(fixture.state().getAttribute('data-error'), '');
});

test('TEST-19c pagination, reset and the 10,000-event cap remain bounded', async (t) => {
  const runId = crypto.randomUUID();
  const all = Array.from({ length: 10001 }, (_, index) => runEvent(runId, index + 1));
  const calls = (async <T>(action: string, payload: unknown): Promise<T> => {
    if (action === 'events.pull') return { events: [], nextSeq: 0, reset: false, hasMore: false } as T;
    if (action === 'run.events') {
      const input = payload as { afterSequence?: number; limit?: number };
      const after = input.afterSequence ?? 0;
      return all.filter((event) => event.sequence > after).slice(0, input.limit ?? 200) as T;
    }
    throw new Error(`Unexpected action ${action}`);
  }) as HostCall;
  const fixture = await harness(t, calls);
  await fixture.render(runId);
  await fixture.waitFor(() => fixture.state().getAttribute('data-pending') === 'false');
  assert.equal(fixture.state().getAttribute('data-count'), '10000', fixture.state().outerHTML);
  assert.equal(fixture.state().getAttribute('data-dropped'), '1');
  assert.equal(fixture.state().getAttribute('data-pending'), 'false');
});
