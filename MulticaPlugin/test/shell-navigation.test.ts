import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../scripts/build.mjs';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test('top Shell restores area, shows unread count, handles keyboard and intent, and returns to chat', async (t) => {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.area.v1', 'issues');
  dom.window.localStorage.setItem('multica.locale.v1', 'en');
  const workspaceA = crypto.randomUUID();
  const workspaceB = crypto.randomUUID();
  const calls: Array<{ action: string; workspaceId?: string }> = [];
  const unhandled: unknown[] = [];
  const onUnhandled = (cause: unknown) => { unhandled.push(cause); };
  process.on('unhandledRejection', onUnhandled);
  t.after(() => process.off('unhandledRejection', onUnhandled));
  let currentWorkspaceId = workspaceA;
  let failWorkspaceSwitch = false;
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}');
    calls.push({ action: request.action, workspaceId: request.workspaceId });
    let result: unknown = {};
    if (request.action === 'workspace.list') result = { workspaces: [{ id: workspaceA, name: 'Alpha' }, { id: workspaceB, name: 'Beta' }], currentWorkspaceId, member: { id: 'owner', name: 'Owner', role: 'owner' } };
    if (request.action === 'workspace.switch') {
      if (failWorkspaceSwitch) throw Object.assign(new Error('Workspace switch denied'), { code: 'workspace_unavailable' });
      currentWorkspaceId = request.workspaceId;
      result = { id: currentWorkspaceId };
    }
    if (request.action === 'inbox.count') result = { unread: 4 };
    if (request.action === 'inbox.list') result = { items: [], nextCursor: null };
    if (request.action === 'runtime.list') result = [{ status: 'online' }, { status: 'offline' }];
    if (request.action === 'events.pull') result = { events: [], nextSeq: 0, reset: false, hasMore: false };
    if (request.action === 'issue.list') result = { items: [], total: 0, nextCursor: null };
    if (request.action === 'issue.get') result = {
      id: request.payload.id, workspaceId: request.workspaceId, number: 1, identifier: 'MUL-1', title: 'Linked issue', description: '', status: 'todo', priority: 'medium',
      assigneeType: null, assigneeId: null, creatorType: 'member', creatorId: 'owner', parentIssueId: null, projectId: null, revision: 1,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), position: 0, stage: null, labelIds: [], blockedCount: 0,
      blockedBy: [], subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0, latestRun: null,
    };
    if (['issue.activity', 'assignee.list', 'project.list', 'label.list', 'attachment.list', 'run.list'].includes(request.action)) result = [];
    if (request.action === 'agent.list' || request.action === 'squad.list') result = [];
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
  const artifacts = await buildArtifacts({ write: false });
  let factory: any;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: unknown }) => { factory = registration.factory; } };
  new Script(artifacts.clientCode).runInContext(createContext({ window: dom.window, document: dom.window.document, console, fetch, crypto, setTimeout, clearTimeout, setInterval, clearInterval, AbortController }));
  const disposers: Array<(() => void) | void> = [];
  const client = factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(`Unexpected external ${id}`);
  });
  client.apply({ slots: { inject: (_name: string, setup: () => unknown) => { disposers.push(setup() as () => void); }, register: () => () => {} }, get: () => undefined, effect: (setup: () => (() => void) | void) => { disposers.push(setup()); } } as unknown as Context);
  let returned = 0;
  const queryClient = new client.QueryClient();
  const localeRuntime = new client.MulticaLocaleRuntime();
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    queryClient.clear();
    for (const dispose of disposers) dispose?.();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
    dom.window.close();
  });
  const view = (intent: unknown) => React.createElement(client.LocaleProvider, { runtime: localeRuntime }, React.createElement(client.QueryClientProvider, { client: queryClient }, React.createElement(client.AppShellProvider, null, React.createElement(client.MulticaShell, { call: async (action: string, payload: unknown, options?: { workspaceId?: string }) => (await fetch('', { body: JSON.stringify({ action, payload, workspaceId: options?.workspaceId }) })).json().then((body: any) => body.result), onReturn: () => { returned += 1; }, intent }))));
  await act(async () => { root.render(view(null)); });
  await act(async () => { await delay(50); });
  assert.equal(document.querySelectorAll('.multica-body > .multica-nav, .multica-body > nav').length, 0);
  assert.equal(document.querySelector('.multica-brand'), null);
  assert.equal(document.querySelectorAll('.multica-top-nav [data-area]').length, 3);
  assert.equal(document.querySelector('[data-area="issues"]')?.getAttribute('aria-pressed'), 'true');
  assert.match(document.querySelector('[data-area="inbox"]')?.textContent ?? '', /4/);

  await act(async () => { document.querySelector<HTMLButtonElement>('[data-area="issues"]')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  assert.equal(dom.window.localStorage.getItem('multica.area.v1'), 'team');
  await act(async () => { root.render(view({ area: 'issues', workspaceId: workspaceB, issueId: crypto.randomUUID() })); });
  await act(async () => { await delay(50); });
  assert.ok(calls.some((call) => call.action === 'workspace.switch' && call.workspaceId === workspaceB));
  assert.equal((document.querySelector('.multica-workspace') as HTMLSelectElement).value, workspaceB);
  assert.ok(calls.some((call) => call.action === 'issue.list' && call.workspaceId === workspaceB));
  assert.equal(document.querySelector('[data-area="issues"]')?.getAttribute('aria-pressed'), 'true');
  for (const area of ['inbox', 'issues', 'team']) {
    await act(async () => { document.querySelector<HTMLButtonElement>(`[data-area="${area}"]`)!.click(); });
    assert.equal(document.querySelector('.multica-footer'), null, `${area} has no global footer`);
  }
  const aboutButton = document.querySelector('button[aria-label="About Multica"]') as HTMLButtonElement;
  aboutButton.focus();
  await act(async () => { aboutButton.click(); });
  assert.match(document.querySelector('[role="dialog"]')?.textContent ?? '', /© 2025–2026 Index Labs \(Hong Kong\) Limited/);
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(document.activeElement, aboutButton);
  const returnButton = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Back to DSH chat') as HTMLButtonElement;
  await act(async () => { returnButton.click(); });
  assert.equal(returned, 1);

  failWorkspaceSwitch = true;
  const workspaceSelect = document.querySelector('.multica-workspace') as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(workspaceSelect, workspaceA);
    const key = Object.keys(workspaceSelect).find((name) => name.startsWith('__reactProps$'))!;
    (workspaceSelect as unknown as Record<string, { onChange: (event: { target: HTMLSelectElement }) => void }>)[key]!.onChange({ target: workspaceSelect });
    await delay(30);
  });
  assert.equal(currentWorkspaceId, workspaceB);
  assert.equal(workspaceSelect.value, workspaceB);
  assert.deepEqual(unhandled, []);
  const switchError = document.querySelector('.multica-plugin [role="alert"]');
  assert.ok(switchError, 'switch failure is visible');
  assert.match(switchError.textContent ?? '', /workspace|Workspace/i);

  unhandled.length = 0;
  failWorkspaceSwitch = false;
  const originalSetItem = dom.window.Storage.prototype.setItem;
  dom.window.Storage.prototype.setItem = () => { throw new Error('storage unavailable'); };
  try {
    await act(async () => { root.render(view({ area: 'issues', workspaceId: workspaceA, issueId: crypto.randomUUID() })); });
    await act(async () => { await delay(30); });
    assert.equal(currentWorkspaceId, workspaceA);
    assert.deepEqual(unhandled, []);
  } finally {
    dom.window.Storage.prototype.setItem = originalSetItem;
  }
});
