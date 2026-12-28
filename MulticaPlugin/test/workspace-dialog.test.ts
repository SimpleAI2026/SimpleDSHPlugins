import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { buildArtifacts } from '../scripts/build.mjs';
import type { HostCall } from '../src/client/types.ts';
import type { Workspace } from '../src/shared/contracts/index.ts';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
let artifactsPromise: ReturnType<typeof buildArtifacts> | undefined;

function workspace(name: string, slug: string): Workspace {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), name, slug, description: null, issuePrefix: 'MUL', createdAt: now, updatedAt: now };
}

function hostState(additionalWorkspaces: Workspace[] = []) {
  const initial = workspace('default', 'multica');
  const state = {
    workspaces: [initial, ...additionalWorkspaces],
    currentWorkspaceId: initial.id,
    calls: [] as Array<{ action: string; payload: any; workspaceId?: string; requestId?: string }>,
    switchFailures: 0,
    lostCreateResponses: 0,
    createResults: new Map<string, Workspace>(),
    createBarrier: undefined as Promise<void> | undefined,
    listBarrier: undefined as Promise<void> | undefined,
  };
  const call: HostCall = async <T>(action: string, payload: any, options?: { workspaceId?: string; requestId?: string }): Promise<T> => {
    state.calls.push({ action, payload, workspaceId: options?.workspaceId, requestId: options?.requestId });
    if (action === 'workspace.list') {
      await state.listBarrier;
      return { workspaces: [...state.workspaces], currentWorkspaceId: state.currentWorkspaceId, member: { id: 'owner', name: 'Local User', role: 'owner' } } as T;
    }
    if (action === 'workspace.create') {
      await state.createBarrier;
      const requestId = options?.requestId ?? '';
      const existing = state.createResults.get(requestId);
      if (existing) return existing as T;
      const name = String(payload.name).trim();
      const slug = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '') || 'workspace';
      if (state.workspaces.some((item) => item.slug === slug)) throw Object.assign(new Error('Workspace slug conflict'), { code: 'workspace_slug_conflict', field: slug, retryable: false });
      const created = workspace(name, slug);
      state.workspaces.push(created);
      state.createResults.set(requestId, created);
      if (state.lostCreateResponses > 0) {
        state.lostCreateResponses -= 1;
        throw Object.assign(new Error('create response lost'), { code: 'host_unavailable', retryable: true });
      }
      return created as T;
    }
    if (action === 'workspace.switch') {
      if (state.switchFailures > 0) {
        state.switchFailures -= 1;
        throw Object.assign(new Error('switch transport failed'), { code: 'host_unavailable', retryable: true });
      }
      const selected = state.workspaces.find((item) => item.id === options?.workspaceId);
      if (!selected) throw Object.assign(new Error('Workspace not found'), { code: 'workspace_not_found', retryable: false });
      state.currentWorkspaceId = selected.id;
      return selected as T;
    }
    if (action === 'inbox.count') return { unread: 0 } as T;
    if (action === 'inbox.list') return { items: [], nextCursor: null } as T;
    if (action === 'runtime.list' || action === 'agent.list' || action === 'squad.list') return [] as T;
    if (action === 'issue.list') return { items: [], total: 0, nextCursor: null } as T;
    if (action === 'events.pull') return { events: [], nextSeq: 0, reset: false, hasMore: false } as T;
    return {} as T;
  };
  return { state, call };
}

async function createHarness(t: TestContext, options: { intent?: unknown; additionalWorkspaces?: Workspace[]; listBarrier?: Promise<void>; waitForWorkspaces?: boolean } = {}) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.locale.v1', 'en');
  artifactsPromise ??= buildArtifacts({ write: false });
  const artifacts = await artifactsPromise;
  let factory: any;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: unknown }) => { factory = registration.factory; } };
  new Script(artifacts.clientCode).runInContext(createContext({ window: dom.window, document: dom.window.document, console, crypto, setTimeout, clearTimeout, setInterval, clearInterval, AbortController }));
  const client = factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(`Unexpected external ${id}`);
  });
  const { state, call } = hostState(options.additionalWorkspaces);
  state.listBarrier = options.listBarrier;
  const queryClient = new client.QueryClient();
  const localeRuntime = new client.MulticaLocaleRuntime();
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    for (let attempt = 0; attempt < 100 && queryClient.isFetching() > 0; attempt += 1) await act(async () => { await delay(10); });
    await act(async () => { root.unmount(); });
    await act(async () => { await delay(50); });
    queryClient.clear();
    localeRuntime.dispose();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
    dom.window.close();
  });
  await act(async () => {
    root.render(React.createElement(client.LocaleProvider, { runtime: localeRuntime }, React.createElement(client.QueryClientProvider, { client: queryClient }, React.createElement(client.AppShellProvider, null, React.createElement(client.MulticaShell, { call, onReturn: () => undefined, intent: options.intent })))));
  });
  const waitFor = async (predicate: () => boolean, label = 'condition') => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await act(async () => { await delay(10); });
    }
    assert.ok(predicate(), `Timed out: ${label}; body=${document.body.textContent}`);
  };
  const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); };
  const button = (text: string) => [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === text || item.getAttribute('aria-label') === text);
  const field = (label: string) => {
    const wrapper = [...document.querySelectorAll('label')].find((item) => item.textContent?.startsWith(label));
    return wrapper?.querySelector('input,textarea,select') ?? (wrapper?.htmlFor ? document.getElementById(wrapper.htmlFor) : null);
  };
  const setValue = async (element: Element, value: string) => {
    const prototype = element.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : element.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
    const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
    await act(async () => { (element as unknown as Record<string, { onChange: (event: { target: Element }) => void }>)[key!]!.onChange({ target: element }); });
  };
  if (options.waitForWorkspaces !== false) await waitFor(() => ((document.querySelector('.multica-workspace') as HTMLSelectElement | null)?.options.length ?? 0) > 0, 'workspace list loaded');
  return { dom, state, waitFor, click, button, field, setValue };
}

test('creates and selects the Host Workspace, then resets a subsequently opened form', async (t) => {
  const fixture = await createHarness(t);
  const { state, waitFor, click, button, field, setValue } = fixture;
  assert.equal(document.querySelector('.multica-brand'), null);
  assert.ok(button('Create Workspace'), 'Workspace create entry must be available');
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, 0);
  await click(button('Create Workspace')!);
  assert.equal(document.querySelector('[role="dialog"]')?.textContent?.includes('New Workspace'), true);
  assert.equal((button('Create') as HTMLButtonElement).disabled, true);
  await setValue(field('Workspace name')!, 'Beta');
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="dialog"]') === null, 'dialog closes after create and switch');
  const created = state.workspaces.find((item) => item.name === 'Beta');
  assert.ok(created);
  const creates = state.calls.filter((call) => call.action === 'workspace.create');
  assert.equal(creates.length, 1);
  assert.ok(creates[0]!.requestId);
  assert.ok(state.calls.some((call) => call.action === 'workspace.switch' && call.workspaceId === created.id));
  await waitFor(() => (document.querySelector('.multica-workspace') as HTMLSelectElement).value === created.id, 'new Workspace selected');
  await click(button('Create Workspace')!);
  assert.equal((field('Workspace name') as HTMLInputElement).value, '');
  assert.equal(document.querySelector('[role="dialog"]')?.textContent?.includes('Beta'), false);
  assert.notEqual(creates[0]!.requestId, undefined);
});

test('prevents duplicate busy submissions and preserves a conflicting name with a specific error', async (t) => {
  const { dom, state, waitFor, click, button, field, setValue } = await createHarness(t);
  let releaseCreate!: () => void;
  state.createBarrier = new Promise<void>((resolve) => { releaseCreate = resolve; });
  await click(button('Create Workspace')!);
  await setValue(field('Workspace name')!, 'Beta');
  await click(button('Create')!);
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, 1);
  assert.equal((button('Create') as HTMLButtonElement).disabled, true);
  assert.equal((field('Workspace name') as HTMLInputElement).disabled, true);
  await click(button('Create')!);
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, 1);
  assert.ok(document.querySelector('[role="dialog"]'));
  await act(async () => { releaseCreate(); });
  await waitFor(() => document.querySelector('[role="dialog"]') === null, 'busy create completes');

  state.createBarrier = undefined;
  await click(button('Create Workspace')!);
  await setValue(field('Workspace name')!, 'Beta');
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent?.includes('beta') ?? false, 'slug conflict details');
  assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /already exists/i);
  assert.equal((field('Workspace name') as HTMLInputElement).value, 'Beta');
  assert.equal(state.currentWorkspaceId, state.workspaces.find((item) => item.name === 'Beta')!.id);
  const requestIds = state.calls.filter((call) => call.action === 'workspace.create').map((call) => call.requestId);
  assert.equal(new Set(requestIds).size, requestIds.length);
  await click(button('Cancel')!);
  await click(button('Create Workspace')!);
  assert.equal((field('Workspace name') as HTMLInputElement).value, '');
  assert.equal(document.querySelector('[role="alert"]'), null);
});

test('retries only switching after partial success and resets that state when reopened', async (t) => {
  const { state, waitFor, click, button, field, setValue } = await createHarness(t);
  const originalId = state.currentWorkspaceId;
  state.switchFailures = 1;
  await click(button('Create Workspace')!);
  await setValue(field('Workspace name')!, 'Gamma');
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent?.includes('was created') ?? false, 'partial success message');
  const created = state.workspaces.find((item) => item.name === 'Gamma')!;
  assert.ok(created);
  assert.equal(state.currentWorkspaceId, originalId);
  assert.equal((field('Workspace name') as HTMLInputElement).disabled, true);
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, 1);
  assert.ok(button('Retry switch'));
  await click(button('Retry switch')!);
  await waitFor(() => document.querySelector('[role="dialog"]') === null, 'switch retry succeeds');
  assert.equal(state.currentWorkspaceId, created.id);
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, 1);
  assert.equal(state.calls.filter((call) => call.action === 'workspace.switch' && call.workspaceId === created.id).length, 2);
  await waitFor(() => (document.querySelector('.multica-workspace') as HTMLSelectElement).value === created.id, 'retried Workspace selected');

  state.switchFailures = 1;
  await click(button('Create Workspace')!);
  await setValue(field('Workspace name')!, 'Delta');
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent?.includes('was created') ?? false, 'second partial success');
  await click(button('Cancel')!);
  await waitFor(() => [...document.querySelectorAll('.multica-workspace option')].some((option) => option.textContent === 'Delta'), 'partially created Workspace remains selectable after close');
  await click(button('Create Workspace')!);
  assert.equal((field('Workspace name') as HTMLInputElement).value, '');
  assert.equal(document.querySelector('[role="alert"]'), null);
  assert.equal(document.querySelector('[role="dialog"]')?.textContent?.includes('Delta'), false);
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, 2);
  assert.ok(state.workspaces.some((item) => item.name === 'Delta'));
});

test('localizes recovery copy without translating Workspace names or slugs', async (t) => {
  const { state, waitFor, click, button, field, setValue } = await createHarness(t);
  state.workspaces.push(workspace('Beta', 'beta'));
  await click(button('Create Workspace')!);
  await setValue(field('Workspace name')!, 'Beta');
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent?.includes('already exists') ?? false, 'English conflict');
  const createCount = state.calls.filter((call) => call.action === 'workspace.create').length;
  await setValue(document.querySelector('.multica-language-select')!, 'zh-CN');
  await waitFor(() => document.querySelector('[role="dialog"]')?.textContent?.includes('新建工作区') ?? false, 'Chinese dialog');
  assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /beta.*已存在/);
  assert.equal((field('工作区名称') as HTMLInputElement).value, 'Beta');
  assert.deepEqual([...document.querySelectorAll('.multica-workspace option')].map((option) => option.textContent), ['default']);
  assert.equal(state.calls.filter((call) => call.action === 'workspace.create').length, createCount);
  assert.match(state.calls.find((call) => call.action === 'workspace.create')!.requestId!, /^[0-9a-f-]{36}$/);
});

test('reuses the same requestId after a lost create response without duplicating the Workspace', async (t) => {
  const { state, waitFor, click, button, field, setValue } = await createHarness(t);
  state.lostCreateResponses = 1;
  await click(button('Create Workspace')!);
  await setValue(field('Workspace name')!, 'Recovered');
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent?.includes('Host is temporarily unavailable') ?? false, 'lost create response');
  assert.equal(state.workspaces.filter((item) => item.name === 'Recovered').length, 1);
  assert.equal((field('Workspace name') as HTMLInputElement).disabled, false);
  await click(button('Create')!);
  await waitFor(() => document.querySelector('[role="dialog"]') === null, 'idempotent create retry completes');
  const creates = state.calls.filter((call) => call.action === 'workspace.create');
  assert.equal(creates.length, 2);
  assert.equal(creates[0]!.requestId, creates[1]!.requestId);
  assert.equal(state.workspaces.filter((item) => item.name === 'Recovered').length, 1);
  assert.equal(state.currentWorkspaceId, state.workspaces.find((item) => item.name === 'Recovered')!.id);
});

test('applies an initial deep link after Workspace loading and does not replay it on later switches', async (t) => {
  const target = workspace('Beta', 'beta');
  let releaseList!: () => void;
  const listBarrier = new Promise<void>((resolve) => { releaseList = resolve; });
  const { state, waitFor, setValue } = await createHarness(t, {
    intent: { area: 'team', teamSection: 'agents', workspaceId: target.id },
    additionalWorkspaces: [target], listBarrier, waitForWorkspaces: false,
  });
  assert.equal(state.calls.filter((call) => call.action === 'workspace.switch').length, 0);
  await act(async () => { releaseList(); });
  await waitFor(() => state.currentWorkspaceId === target.id, 'initial deep link switches to target');
  await waitFor(() => (document.querySelector('.multica-workspace') as HTMLSelectElement).value === target.id, 'target Workspace selected');
  assert.equal(document.querySelector('[data-area="team"]')?.getAttribute('aria-pressed'), 'true');
  await waitFor(() => state.calls.some((call) => call.action === 'agent.list' && call.workspaceId === target.id), 'team reads target Workspace');
  assert.equal(state.calls.filter((call) => call.action === 'workspace.switch' && call.workspaceId === target.id).length, 1);

  await setValue(document.querySelector('.multica-workspace')!, state.workspaces[0]!.id);
  await waitFor(() => state.currentWorkspaceId === state.workspaces[0]!.id, 'manual switch back to default');
  assert.equal(state.calls.filter((call) => call.action === 'workspace.switch' && call.workspaceId === target.id).length, 1);
  assert.equal(document.querySelector('[data-area="team"]')?.getAttribute('aria-pressed'), 'true');
});
