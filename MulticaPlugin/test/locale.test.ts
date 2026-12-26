import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { MulticaLocaleRuntime } from '../src/client/app/locale.ts';
import { buildArtifacts } from '../scripts/build.mjs';

const require = createRequire(import.meta.url);

function mockLocaleService(initialActive = 'zh') {
  let active = initialActive;
  const listeners = new Set<() => void>();
  let registered: unknown;
  let registerDisposed = 0;
  let unsubscribed = 0;
  return {
    get registered() { return registered; },
    get registerDisposed() { return registerDisposed; },
    get unsubscribed() { return unsubscribed; },
    register(_ns: string, dicts: unknown) { registered = dicts; return () => { registerDisposed += 1; }; },
    bind() { return (key: string) => key; },
    getLocale() { return { active }; },
    subscribe(fn: () => void) { listeners.add(fn); return () => { unsubscribed += 1; listeners.delete(fn); }; },
    emit(next: string) { active = next; for (const fn of [...listeners]) fn(); },
  };
}

test('locale runtime follows DSH, honors overrides, interpolates and disposes subscriptions', () => {
  const service = mockLocaleService('zh');
  const effectCleanups: Array<() => void> = [];
  const runtime = new MulticaLocaleRuntime();
  runtime.register({ get: () => service, effect: (setup: () => () => void) => { effectCleanups.push(setup()); } });
  assert.equal(runtime.locale, 'zh-CN');
  assert.equal(runtime.t('shell.area.inbox'), '收件箱');
  service.emit('en');
  assert.equal(runtime.locale, 'en');
  runtime.setPreference('zh-CN');
  service.emit('en');
  assert.equal(runtime.locale, 'zh-CN');
  assert.equal(runtime.t('missing.key.for.test'), '未翻译文本');
  runtime.setPreference('en');
  assert.equal(runtime.t('missing.key.for.test'), 'Untranslated text');
  runtime.setPreference('followDSH');
  assert.equal(runtime.locale, 'en');
  runtime.dispose();
  effectCleanups.forEach((cleanup) => cleanup());
  assert.equal(service.registerDisposed, 1);
  assert.equal(service.unsubscribed, 1);
});

test('real built Client registers namespace, updates visible labels without reload and cleans up locale', async (t) => {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.locale.v1', 'en');
  const workspaceId = crypto.randomUUID();
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const action = JSON.parse(init?.body ?? '{}').action;
    let result: unknown = {};
    if (action === 'workspace.list') result = { workspaces: [{ id: workspaceId, name: 'Multica' }], currentWorkspaceId: workspaceId, member: { id: 'owner', name: 'Owner' }, locale: 'followDSH' };
    if (action === 'inbox.count') result = { unread: 0 };
    if (action === 'runtime.list' || action === 'agent.list' || action === 'squad.list') result = [];
    if (action === 'issue.list') result = { items: [], total: 0, nextCursor: null };
    if (action === 'events.pull') result = { events: [], nextSeq: 0, reset: false, hasMore: false };
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
  const service = mockLocaleService('en');
  const artifacts = await buildArtifacts({ write: false });
  let factory: any;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: unknown }) => { factory = registration.factory; } };
  new Script(artifacts.clientCode).runInContext(createContext({ window: dom.window, document: dom.window.document, console, fetch, crypto, setTimeout, clearTimeout, setInterval, clearInterval, AbortController }));
  const disposers: Array<(() => void) | void> = [];
  let main: any;
  factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(id);
  }).apply({
    slots: { inject: (_name: string, setup: () => unknown) => { disposers.push(setup() as () => void); }, register: (registration: { name: string }, component: unknown) => { if (registration.name === 'main') main = component; return () => {}; } },
    get: (name: string) => name === 'locale' ? service : undefined,
    effect: (setup: () => (() => void) | void) => { disposers.push(setup()); },
  } as unknown as Context);
  const root = createRoot(document.getElementById('root')!);
  await act(async () => { root.render(React.createElement(main)); });
  assert.ok(service.registered);
  assert.match(document.querySelector('[data-area="inbox"]')?.textContent ?? '', /Inbox/);
  await act(async () => { service.emit('zh'); });
  const select = document.querySelector('.multica-language-select') as HTMLSelectElement;
  assert.ok(select);
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(select, 'zh-CN');
    const key = Object.keys(select).find((name) => name.startsWith('__reactProps$'))!;
    (select as unknown as Record<string, { onChange?: (event: { target: HTMLSelectElement }) => void }>)[key]!.onChange!({ target: select });
  });
  assert.match(document.querySelector('[data-area="inbox"]')?.textContent ?? '', /收件箱/);
  assert.match(document.querySelector('[data-area="issues"]')?.textContent ?? '', /任务/);
  await act(async () => { root.unmount(); });
  for (const dispose of disposers) dispose?.();
  assert.equal(service.registerDisposed, 1);
  assert.equal(service.unsubscribed, 1);
  t.after(() => {
    dom.window.close();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  });
});
