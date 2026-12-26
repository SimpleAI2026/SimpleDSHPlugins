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

test('Chinese Issue UI translates chrome while submitting canonical status and priority values', async (t) => {
  const dom = new JSDOM('<html lang="en"><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.area.v1', 'issues');
  dom.window.localStorage.setItem('multica.locale.v1', 'zh-CN');
  const workspaceId = crypto.randomUUID();
  let created: any = null;
  let createPayload: any = null;
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}');
    const action = request.action;
    const payload = request.payload ?? {};
    let result: unknown = {};
    if (action === 'workspace.list') result = { workspaces: [{ id: workspaceId, name: 'Multica' }], currentWorkspaceId: workspaceId, member: { id: 'owner', name: 'Owner' }, locale: 'followDSH' };
    if (action === 'inbox.count') result = { unread: 0 };
    if (action === 'runtime.list') result = [];
    if (action === 'issue.list') result = { items: created ? [created] : [], total: created ? 1 : 0, nextCursor: null };
    if (action === 'issue.get') result = created ?? { id: payload.id, title: '详情任务', identifier: 'MUL-1', description: '', status: 'todo', priority: 'none', revision: 1, subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0, blockedCount: 0, blockedBy: [], labelIds: [] };
    if (action === 'issue.create') {
      createPayload = payload;
      created = { id: crypto.randomUUID(), workspaceId, number: 1, identifier: 'MUL-1', title: payload.title, description: payload.description, status: payload.status, priority: payload.priority, revision: 1, subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0, blockedCount: 0, blockedBy: [], labelIds: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      result = { issue: created };
    }
    if (action === 'issue.activity' || action === 'assignee.list' || action === 'project.list' || action === 'attachment.list' || action === 'label.list' || action === 'run.list') result = [];
    if (action === 'events.pull') result = { events: [], nextSeq: 0, reset: false, hasMore: false };
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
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
    get: () => undefined,
    effect: (setup: () => (() => void) | void) => { disposers.push(setup()); },
  } as unknown as Context);
  const root = createRoot(document.getElementById('root')!);
  await act(async () => { root.render(React.createElement(main)); });
  const waitFor = async (predicate: () => boolean) => { for (let i = 0; i < 100; i += 1) { if (predicate()) return; await act(async () => { await delay(20); }); } assert.ok(predicate()); };
  await waitFor(() => Boolean(document.querySelector('.multica-issue-toolbar .multica-btn-primary')));
  assert.match(document.querySelector('.multica-issue-toolbar')?.textContent ?? '', /任务/);
  await act(async () => { (document.querySelector('.multica-issue-toolbar .multica-btn-primary') as HTMLButtonElement).click(); });
  const dialog = document.querySelector('[role="dialog"]')!;
  assert.match(dialog.textContent ?? '', /标题/);
  assert.match(dialog.textContent ?? '', /优先级/);
  assert.doesNotMatch(dialog.textContent ?? '', /New issue|Create issue|All statuses/);
  const submitButton = dialog.querySelector('.multica-modal-footer button[type="submit"]') as HTMLButtonElement;
  assert.ok(submitButton);
  assert.equal(submitButton.getAttribute('form'), dialog.querySelector('form')!.id);
  const titleInput = dialog.querySelector('input') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(titleInput, '中文任务');
    const key = Object.keys(titleInput).find((name) => name.startsWith('__reactProps$'))!;
    (titleInput as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: titleInput });
  });
  await act(async () => { (dialog.querySelector('form') as HTMLFormElement).requestSubmit(); });
  await waitFor(() => createPayload !== null);
  assert.equal(createPayload.title, '中文任务');
  assert.equal(createPayload.status, 'todo');
  assert.equal(createPayload.priority, 'none');
  await waitFor(() => document.querySelector('.multica-issue-table')?.textContent?.includes('MUL-1') === true);
  assert.match(document.querySelector('.multica-issue-table')?.textContent ?? '', /运行状态未知/);
  assert.doesNotMatch(document.querySelector('.multica-issue-table')?.textContent ?? '', /从未运行/);
  await act(async () => { root.unmount(); });
  for (const dispose of disposers) dispose?.();
  for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  dom.window.close();
  t.after(() => { try { dom.window.close(); } catch { /* already closed */ } });
});
