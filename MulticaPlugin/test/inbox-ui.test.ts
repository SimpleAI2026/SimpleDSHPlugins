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

test('real Client Inbox supports open, keyboard navigation, archive, undo and list-detail return', async (t) => {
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
  const rows = [1, 2].map((number) => ({ id: crypto.randomUUID(), issueId: crypto.randomUUID(), identifier: `MUL-${number}`, title: `Notification ${number}`, body: 'Synthetic body', type: 'new_comment', severity: 'info', actorType: 'agent', actorId: 'agent', read: false, archived: false, issueStatus: 'in_progress', issuePriority: 'high', commentId: null, createdAt: now, updateCount: 1, unreadCount: 1, snoozedUntil: null, updates: 0 }));
  const calls: string[] = [];
  let undoArchive: (() => void) | null = null;
  let releaseBulk: (() => void) | undefined;
  const listPayloads: Array<Record<string, unknown>> = [];
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}');
    const action = request.action as string;
    calls.push(action);
    const payload = request.payload ?? {};
    let result: unknown = {};
    if (action === 'workspace.list') result = { workspaces: [{ id: workspaceId, name: 'Multica' }], currentWorkspaceId: workspaceId, member: { id: 'owner', name: 'Owner', role: 'owner' } };
    if (action === 'inbox.count') result = { unread: rows.filter((item) => !item.read && !item.archived).length };
    if (action === 'inbox.list') { listPayloads.push(payload); result = { items: rows.filter((item) => !item.archived), total: rows.filter((item) => !item.archived).length, nextCursor: null }; }
    if (action === 'inbox.read') { const item = rows.find((entry) => entry.id === payload.id); if (item) item.read = true; result = { changed: 1 }; }
    if (action === 'inbox.archive') {
      const item = rows.find((entry) => entry.id === payload.id);
      if (item) item.archived = true;
      undoArchive = () => { if (item) item.archived = false; };
      result = { changed: 1, undoId: crypto.randomUUID() };
    }
    if (action === 'inbox.undo') { undoArchive?.(); undoArchive = null; result = { changed: 1 }; }
    if (action === 'inbox.bulk') { await new Promise<void>((resolve) => { releaseBulk = resolve; }); result = { changed: 0, undoId: null }; }
    if (action === 'issue.get') result = { id: payload.id, workspaceId, number: 1, identifier: 'MUL-1', title: 'Task detail', description: '', status: 'in_progress', priority: 'high', revision: 1, subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0, blockedCount: 0, blockedBy: [], labelIds: [] };
    if (action === 'runtime.list') result = [{ status: 'online' }];
    if (action === 'issue.activity' || action === 'assignee.list' || action === 'project.list' || action === 'attachment.list' || action === 'label.list' || action === 'run.list') result = [];
    if (action === 'inbox.preferences.get') result = ['comments', 'mentions', 'assignments', 'status_changes', 'properties', 'agent_failures', 'blockers_done'].map((kind) => ({ kind, enabled: true }));
    if (action === 'inbox.preferences.set') result = { kind: payload.kind, enabled: payload.enabled };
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
    slots: { inject: (name: string, setup: () => unknown) => { if (name === 'main') { main = undefined; } disposers.push(setup() as () => void); }, register: (registration: { name: string }, component: unknown) => { if (registration.name === 'main') main = component; return () => {}; } },
    get: () => undefined,
    effect: (setup: () => (() => void) | void) => { disposers.push(setup()); },
  } as unknown as Context);
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    releaseBulk?.();
    await act(async () => { root.unmount(); });
    for (const dispose of disposers) dispose?.();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => { root.render(React.createElement(main)); });
  const waitFor = async (predicate: () => boolean) => { for (let i = 0; i < 100; i += 1) { if (predicate()) return; await act(async () => { await delay(20); }); } assert.ok(predicate()); };
  await waitFor(() => document.querySelectorAll('.multica-inbox-row').length === 2);
  const regressions: string[] = [];
  const unreadOpen = document.querySelector('.multica-inbox-open')!;
  if (!/unread/i.test(unreadOpen.getAttribute('aria-label') ?? '')) regressions.push('unread is visual-only');
  const typeOptions = Array.from(document.querySelector('[aria-label="Filter notification type"]')?.querySelectorAll('option') ?? []).map((option) => option.value).join(',');
  for (const type of ['status_changed', 'priority_changed', 'issue_snoozed']) if (!typeOptions.includes(type)) regressions.push(`notification filter is missing ${type}`);
  const currentTab = document.querySelector('[role="tab"][aria-selected="true"]')!;
  await act(async () => { currentTab.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  if (currentTab.getAttribute('aria-selected') !== 'false' || !document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.includes('Snoozed')) regressions.push('tabs do not support arrow-key navigation');
  if (!document.querySelector('[role="tabpanel"]')) regressions.push('tabs are not associated with a tabpanel');
  await act(async () => { document.querySelector('[role="tab"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  const openInboxMenu = async () => { await act(async () => { (document.querySelector('[aria-label="More inbox actions"]') as HTMLButtonElement).click(); }); };
  const menuItem = (text: string) => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent?.trim() === text) as HTMLButtonElement;
  assert.equal([...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Notifications'), false, 'preferences live in the menu');
  await openInboxMenu();
  assert.deepEqual([...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent), ['Archive read', 'Archive completed', 'Archive all', 'Notifications']);
  await act(async () => { menuItem('Notifications').click(); });
  await waitFor(() => document.querySelectorAll('.multica-preference-row').length === 7);
  const preferenceText = document.querySelector('.multica-preferences')?.textContent ?? '';
  for (const kind of ['comments', 'mentions', 'assignments', 'status_changes', 'properties', 'agent_failures', 'blockers_done']) {
    if (preferenceText.includes(kind)) regressions.push(`preference ${kind} is not localized`);
  }
  await act(async () => { ([...document.querySelectorAll('[role="dialog"] button')].find((button) => button.textContent?.trim() === 'Close') as HTMLButtonElement).click(); });
  assert.equal(document.querySelectorAll('.multica-inbox-filterbar > .multica-inbox-filters > .multica-select-field').length, 3);
  assert.equal(document.querySelectorAll('.multica-inbox-filters > .multica-select-field > .multica-select-control > select').length, 3);
  assert.ok([...document.querySelectorAll('.multica-inbox-filters select')].every((select) => select.classList.contains('multica-select-default')));
  const statusFilter = document.querySelector('[aria-label="Filter issue status"]') as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(statusFilter, 'done');
    const key = Object.keys(statusFilter).find((name) => name.startsWith('__reactProps$'))!;
    (statusFilter as unknown as Record<string, { onChange: (event: { target: HTMLSelectElement }) => void }>)[key]!.onChange({ target: statusFilter });
  });
  await waitFor(() => listPayloads.at(-1)?.status === 'done');
  await waitFor(() => document.querySelectorAll('.multica-inbox-row').length === 2);
  const buttons = (text: string) => [...document.querySelectorAll('button')].filter((button) => button.textContent?.trim() === text);
  await act(async () => { document.querySelector('.multica-inbox-open')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await waitFor(() => Boolean(document.querySelector('.multica-inbox-detail .multica-issue-detail')));
  assert.ok(calls.includes('inbox.read'));

  const snoozeTrigger = buttons('Snooze')[0] as HTMLButtonElement;
  await act(async () => { snoozeTrigger.click(); });
  await waitFor(() => document.querySelector('[role="menu"]') !== null);
  const firstMenuItem = document.querySelector('[role="menuitem"]') as HTMLButtonElement;
  assert.equal(document.activeElement, firstMenuItem, 'Snooze menu focuses first item on open');
  await act(async () => { document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); });
  assert.notEqual(document.activeElement, firstMenuItem, 'ArrowDown moves to next menuitem');
  await act(async () => { document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  await waitFor(() => document.querySelector('[role="menu"]') === null);
  assert.equal(document.activeElement, snoozeTrigger, 'Escape returns focus to Snooze trigger');
  await act(async () => { snoozeTrigger.click(); });
  await waitFor(() => document.querySelector('[role="menu"]') !== null);
  await act(async () => { document.body.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })); });
  await waitFor(() => document.querySelector('[role="menu"]') === null);

  const focusedRow = document.querySelector('.multica-inbox-open') as HTMLButtonElement;
  focusedRow.focus();
  await act(async () => { focusedRow.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'e', bubbles: true })); });
  await waitFor(() => rows.filter((item) => !item.archived).length === 1);
  if (!document.activeElement?.classList.contains('multica-inbox-open')) regressions.push('archiving the focused row drops keyboard focus');
  const undoButton = buttons('Undo')[0];
  assert.ok(undoButton);
  await act(async () => { undoButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await waitFor(() => rows.filter((item) => !item.archived).length === 2);
  if (!document.querySelector('.multica-inbox-open[aria-current="true"]')) regressions.push('undo does not restore the selected row');
  if (!document.querySelector('.multica-inbox-detail .multica-issue-detail')) regressions.push('undo does not restore the detail context');

  await act(async () => { document.querySelector('.multica-inbox-open')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await waitFor(() => Boolean(document.querySelector('.multica-inbox-detail .multica-issue-detail')));
  const detailClose = document.querySelector('.multica-inbox-detail [aria-label="Close issue"]') as HTMLButtonElement;
  await act(async () => { detailClose.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await waitFor(() => !document.querySelector('.multica-inbox-detail .multica-issue-detail'));
  assert.equal(document.querySelectorAll('.multica-inbox-row').length, 2);
  assert.equal(document.querySelector('.multica-inbox-page')?.classList.contains('has-detail'), false);
  assert.ok(document.querySelector('.multica-inbox-detail-empty'), 'unselected state keeps the detail empty slot for desktop layout');

  await openInboxMenu();
  await act(async () => { menuItem('Archive all').click(); });
  const archiveDialog = document.querySelector('[role="dialog"]')!;
  assert.ok(archiveDialog.querySelector('.multica-modal-footer'));
  const archiveSubmit = archiveDialog.querySelector('.multica-modal-footer .multica-btn-danger') as HTMLButtonElement;
  await act(async () => { archiveSubmit.click(); });
  await waitFor(() => archiveSubmit.disabled);
  archiveSubmit.click();
  assert.equal(calls.filter((action) => action === 'inbox.bulk').length, 1);
  await act(async () => { releaseBulk?.(); });
  await waitFor(() => !document.querySelector('[role="dialog"]'));
  assert.equal(calls.filter((action) => action === 'inbox.bulk').length, 1);

  const languageSelect = document.querySelector('.multica-language-select') as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(languageSelect, 'zh-CN');
    const key = Object.keys(languageSelect).find((name) => name.startsWith('__reactProps$'))!;
    (languageSelect as unknown as Record<string, { onChange?: (event: { target: HTMLSelectElement }) => void }>)[key]!.onChange!({ target: languageSelect });
  });
  await act(async () => { document.querySelector('.multica-inbox-open')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  await waitFor(() => Boolean(document.querySelector('.multica-inbox-triage')));
  assert.match(document.querySelector('.multica-inbox-triage')?.textContent ?? '', /暂缓/);
  assert.match(document.querySelector('.multica-inbox-triage')?.textContent ?? '', /归档/);
  assert.equal(document.querySelectorAll('.multica-inbox-triage > button').length, 4, 'three actions and the menu');
  await act(async () => { (document.querySelector('.multica-inbox-triage .multica-menu-trigger') as HTMLButtonElement).click(); });
  assert.match(document.querySelector('[role="menu"]')?.textContent ?? '', /取消订阅并归档/);
  // Triage keys typed into the open menu must not act on the notification behind it.
  const archivedBefore = calls.filter((action) => action === 'inbox.archive').length;
  await act(async () => { document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'e', bubbles: true, cancelable: true })); });
  assert.equal(calls.filter((action) => action === 'inbox.archive').length, archivedBefore);
  assert.match(document.body.textContent ?? '', /Notification 1/);
  const chineseRow = document.querySelector('.multica-inbox-row')?.textContent ?? '';
  if (chineseRow.includes('Synthetic body') || chineseRow.includes('new_comment')) regressions.push('notification type/body remains in English');
  assert.deepEqual(regressions, []);

});
