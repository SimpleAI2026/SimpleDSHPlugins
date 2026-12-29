import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../scripts/build.mjs';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function createHarness(t: TestContext) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.area.v1', 'inbox');
  dom.window.localStorage.setItem('multica.locale.v1', 'en');
  const workspaceId = crypto.randomUUID();
  const now = new Date().toISOString();
  const rows = Array.from({ length: 55 }, (_, index) => {
    const number = index + 1;
    const issueId = crypto.randomUUID();
    return { id: crypto.randomUUID(), issueId, identifier: `MUL-${number}`, title: `Notification ${number}`, body: 'Synthetic body', type: 'new_comment', severity: 'info', actorType: 'agent', actorId: 'agent', read: false, archived: false, issueStatus: 'todo', issuePriority: 'high', commentId: null, createdAt: now, updateCount: 1, unreadCount: 1, snoozedUntil: null, updates: 0 };
  });
  const controls = { nextPageFailures: 4, failPreferencesGet: false, failPreferenceSet: false };
  const listPayloads: Array<Record<string, unknown>> = [];
  const actions: string[] = [];
  let events: Array<Record<string, unknown>> = [];
  const preferences = [{ kind: 'comments', enabled: true }, { kind: 'mentions', enabled: true }];
  const success = (result: unknown) => ({ ok: true, status: 200, json: async () => ({ ok: true, result }) });
  const failure = (message: string) => ({ ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'synthetic_failure', message, retryable: true } }) });
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}') as { action: string; payload: Record<string, unknown> };
    const { action, payload } = request;
    actions.push(action);
    if (action === 'workspace.list') return success({ workspaces: [{ id: workspaceId, name: 'Multica' }], currentWorkspaceId: workspaceId, member: { id: 'owner', name: 'Owner', role: 'owner' } });
    if (action === 'inbox.count') return success({ unread: rows.filter((item) => !item.read && !item.archived).length });
    if (action === 'inbox.list') {
      listPayloads.push(payload);
      const cursor = Number(payload.cursor ?? 0);
      if (cursor > 0 && controls.nextPageFailures > 0) { controls.nextPageFailures -= 1; return failure('next page failed'); }
      const filtered = rows.filter((item) => !item.archived && (!payload.status || item.issueStatus === payload.status) && (!payload.priority || item.issuePriority === payload.priority) && (!payload.types || (payload.types as string[]).includes(item.type)));
      return success({ items: filtered.slice(cursor, cursor + Number(payload.limit ?? 50)), total: filtered.length, nextCursor: cursor + 50 < filtered.length ? cursor + 50 : null });
    }
    if (action === 'inbox.read' || action === 'inbox.unread') { const item = rows.find((entry) => entry.id === payload.id); if (item) item.read = action === 'inbox.read'; return success({ changed: item ? 1 : 0 }); }
    if (action === 'inbox.done_archive') { const item = rows.find((entry) => entry.issueId === payload.issueId); if (item) item.archived = true; return success({ changed: item ? 1 : 0, undoId: item?.id ?? null, issue: { id: payload.issueId, status: 'done' } }); }
    if (action === 'inbox.archive') { const item = rows.find((entry) => entry.id === payload.id); if (item) item.archived = true; return success({ changed: item ? 1 : 0, undoId: item ? 'undo-1' : null }); }
    if (action === 'inbox.restore') { const item = rows.find((entry) => entry.id === payload.id); if (item) item.archived = false; return success({ changed: item ? 1 : 0 }); }
    if (action === 'inbox.undo') { const item = rows.find((entry) => entry.id === payload.id); if (item) item.archived = false; return success({ changed: 1 }); }
    if (action === 'inbox.preferences.get') return controls.failPreferencesGet ? failure('preferences read failed') : success(preferences);
    if (action === 'inbox.preferences.set') {
      if (controls.failPreferenceSet) return failure('preference write failed');
      const preference = preferences.find((entry) => entry.kind === payload.kind);
      if (preference) preference.enabled = Boolean(payload.enabled);
      return success(preference);
    }
    if (action === 'issue.get') {
      const item = rows.find((entry) => entry.issueId === payload.id) ?? rows[0]!;
      return success({ id: item.issueId, workspaceId, number: 1, identifier: item.identifier, title: item.title, description: '', status: item.issueStatus, priority: item.issuePriority, revision: 1, subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0, blockedCount: 0, blockedBy: [], labelIds: [] });
    }
    if (action === 'runtime.list') return success([{ status: 'online' }]);
    if (action === 'issue.activity' || action === 'assignee.list' || action === 'project.list' || action === 'attachment.list' || action === 'label.list' || action === 'run.list') return success([]);
    if (action === 'events.pull') return success({ events, nextSeq: events.length ? 1 : 0, reset: false, hasMore: false });
    return success({});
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
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const dispose of disposers) dispose?.();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => { root.render(React.createElement(main)); });
  const waitFor = async (predicate: () => boolean, label = 'condition') => {
    for (let attempt = 0; attempt < 750; attempt += 1) { if (predicate()) return; await act(async () => { await delay(20); }); }
    assert.ok(predicate(), `Timed out: ${label}; payloads=${JSON.stringify(listPayloads)}; body=${dom.window.document.body.textContent}`);
  };
  const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); };
  const button = (text: string) => Array.from(dom.window.document.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
  const setSelect = async (element: HTMLSelectElement, value: string) => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(element, value);
    const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'))!;
    await act(async () => { (element as unknown as Record<string, { onChange: (event: { target: HTMLSelectElement }) => void }>)[key]!.onChange({ target: element }); });
  };
  const pushEvent = (event: Record<string, unknown>) => { events = [event]; };
  return { dom, workspaceId, rows, controls, actions, listPayloads, preferences, waitFor, click, button, setSelect, pushEvent };
}

test('Inbox loads and retries additional pages, preserves cross-page triage and refreshes without duplicates', async (t) => {
  const fixture = await createHarness(t);
  const { dom, workspaceId, rows, controls, listPayloads, waitFor, click, button, setSelect, pushEvent } = fixture;
  await waitFor(() => dom.window.document.querySelectorAll('.multica-inbox-row').length === 50, 'first page');
  await click(dom.window.document.querySelector('.multica-inbox-open')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-inbox-detail .multica-issue-detail')), 'first detail');
  await click(button('Load more')!);
  await waitFor(() => dom.window.document.querySelector('.multica-inbox-list-panel .multica-notice')?.textContent?.includes('next page failed') === true, 'next page error');
  assert.equal(dom.window.document.querySelectorAll('.multica-inbox-row').length, 50);
  assert.match(dom.window.document.querySelector('.multica-inbox-detail h1')?.textContent ?? '', /Notification 1/);
  assert.equal(controls.nextPageFailures, 0);

  const retry = Array.from(dom.window.document.querySelectorAll('.multica-inbox-list-panel .multica-notice button')).find((item) => item.textContent?.trim() === 'Retry')!;
  await click(retry);
  await waitFor(() => dom.window.document.querySelectorAll('.multica-inbox-row').length === 55, 'second page');
  assert.equal(new Set(Array.from(dom.window.document.querySelectorAll('[data-notification-id]')).map((item) => item.getAttribute('data-notification-id'))).size, 55);
  assert.ok(listPayloads.some((payload) => payload.cursor === 50));

  await click(dom.window.document.querySelectorAll('.multica-inbox-open')[49]!);
  await waitFor(() => dom.window.document.querySelector('.multica-inbox-detail h1')?.textContent === 'Notification 50', 'page one last detail');
  await act(async () => { dom.window.document.querySelector('.multica-inbox-detail')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'j', bubbles: true })); });
  await waitFor(() => dom.window.document.querySelector('.multica-inbox-detail h1')?.textContent === 'Notification 51', 'cross-page keyboard selection');
  await act(async () => { dom.window.document.querySelector('.multica-inbox-detail')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'e', bubbles: true })); });
  await waitFor(() => dom.window.document.querySelector('.multica-inbox-detail h1')?.textContent === 'Notification 52', 'next row after archive');
  assert.equal(rows.find((item) => item.identifier === 'MUL-51')?.archived, true);

  await setSelect(dom.window.document.querySelector('[aria-label="Filter issue status"]') as HTMLSelectElement, 'done');
  await waitFor(() => dom.window.document.querySelector('.multica-inbox-list-panel .multica-empty-state') !== null, 'filtered empty state');
  assert.equal(listPayloads.at(-1)?.cursor, 0);
  assert.equal(dom.window.document.querySelector('.multica-inbox-detail .multica-issue-detail'), null);
  await setSelect(dom.window.document.querySelector('[aria-label="Filter issue status"]') as HTMLSelectElement, '');
  await waitFor(() => dom.window.document.querySelectorAll('.multica-inbox-row').length === 54, 'restored filter');

  rows.push({ ...rows.at(-1)!, id: crypto.randomUUID(), issueId: crypto.randomUUID(), identifier: 'MUL-56', title: 'Notification 56', archived: false, read: false });
  pushEvent({ seq: 1, workspaceId, type: 'inbox.comment', entityId: rows.at(-1)!.issueId, entityVersion: null, occurredAt: new Date().toISOString(), payload: {} });
  await waitFor(() => Array.from(dom.window.document.querySelectorAll('.multica-inbox-open')).some((item) => item.textContent?.includes('Notification 56')), 'event refresh');
  assert.equal(dom.window.document.querySelectorAll('.multica-inbox-row').length, 55);
});


test('Inbox preferences retry reads, roll back only the failed switch and retry saves inside the Modal', async (t) => {
  const fixture = await createHarness(t);
  const { dom, controls, preferences, waitFor, click, button } = fixture;
  const errorText = 'preferences read failed';
  controls.failPreferencesGet = true;
  await waitFor(() => Boolean(document.querySelector('[aria-label="More inbox actions"]')), 'notifications action');
  await click(document.querySelector('[aria-label="More inbox actions"]')!);
  await click(button('Notifications')!);
  await waitFor(() => document.querySelector('[role="dialog"]')?.textContent?.includes(errorText) === true, 'preference read error');
  assert.ok(document.querySelector('[role="dialog"]')!.contains(document.activeElement));

  controls.failPreferencesGet = false;
  const readRetry = Array.from(document.querySelectorAll('[role="dialog"] .multica-notice button')).find((item) => item.textContent?.trim() === 'Retry')!;
  await click(readRetry);
  await waitFor(() => document.querySelectorAll('.multica-preference-row input').length === 2, 'preference rows');
  const checkboxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('.multica-preference-row input'));
  assert.ok(checkboxes().every((input) => input.checked));

  controls.failPreferenceSet = true;
  await click(checkboxes()[0]!);
  await waitFor(() => document.querySelector('[role="dialog"]')?.textContent?.includes('preference write failed') === true, 'preference save error');
  await waitFor(() => checkboxes()[0]!.disabled === false, 'failed switch finished');
  assert.equal(checkboxes()[0]!.checked, true);
  assert.equal(checkboxes()[1]!.checked, true);
  assert.equal(preferences[0]!.enabled, true);
  assert.equal(preferences[1]!.enabled, true);

  controls.failPreferenceSet = false;
  const saveRetry = Array.from(document.querySelectorAll('[role="dialog"] .multica-notice button')).find((item) => item.textContent?.trim() === 'Retry')!;
  await click(saveRetry);
  await waitFor(() => checkboxes()[0]!.checked === false, 'retry saved switch');
  assert.equal(preferences[0]!.enabled, false);
  assert.equal(preferences[1]!.enabled, true);
  assert.doesNotMatch(document.querySelector('[role="dialog"]')?.textContent ?? '', /The operation could not be completed/);
});


test('Done and archive uses one Host action and joint undo without browser-side compensation writes', async (t) => {
  const fixture = await createHarness(t);
  const { dom, rows, actions, waitFor, click, button } = fixture;
  await waitFor(() => dom.window.document.querySelectorAll('.multica-inbox-row').length === 50, 'first page');
  await click(dom.window.document.querySelector('.multica-inbox-open')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-inbox-detail .multica-issue-detail')), 'detail');
  await click(button('Done & archive')!);
  await waitFor(() => !Array.from(dom.window.document.querySelectorAll('.multica-inbox-open strong')).some((item) => item.textContent === 'Notification 1'), 'done archive');
  assert.equal(dom.window.document.querySelectorAll('.multica-inbox-row').length, 50);
  assert.ok(button('Load more'));
  assert.equal(actions.filter((action) => action === 'inbox.done_archive').length, 1);
  assert.equal(actions.filter((action) => action === 'issue.update').length, 0);
  assert.equal(actions.filter((action) => action === 'inbox.archive').length, 0);
  assert.equal(rows[0]!.archived, true);

  await click(button('Undo')!);
  await waitFor(() => Array.from(dom.window.document.querySelectorAll('.multica-inbox-open strong')).some((item) => item.textContent === 'Notification 1'), 'joint undo');
  assert.equal(actions.filter((action) => action === 'inbox.undo').length, 1);
  assert.equal(actions.filter((action) => action === 'issue.update').length, 0);
  assert.equal(rows[0]!.archived, false);
});
