import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import type { HostCall } from '../src/client/types.ts';
import type { AgentView, RuntimeView } from '../src/client/api/team-data.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(new URL('..', import.meta.url).pathname);

async function loadComponents() {
  const result = await build({
    stdin: {
      resolveDir: rootDir,
      contents: [
        "export { AgentDetailPage } from './overlays/packages/views/agents/components/agent-detail-page.tsx';",
        "export { ManualCreateAgentPage } from './overlays/packages/views/agents/create/manual-create-agent-page.tsx';",
        "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
        "export { QueryClient, QueryClientProvider } from '@tanstack/react-query';",
      ].join('\n'),
    },
    alias: { '@multica/dsh': path.join(rootDir, 'src/client'), '@multica/shared': path.join(rootDir, 'src/shared') },
    bundle: true, write: false, format: 'cjs', platform: 'node',
    external: ['react', 'react-dom', '@tanstack/react-query', 'zustand'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as any;
}

function makeRuntime(id: string): RuntimeView {
  return {
    id, workspaceId: 'ws', machineId: id, machineName: `Runtime ${id.slice(0, 4)}`, provider: 'claude', executablePath: '/fake/claude', cliVersion: '1', status: 'online',
    capabilities: { structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }, models: [], modelError: null,
    modelCatalogStatus: 'unavailable', queuedRuns: 0, activeRuns: 0, workload: 'idle',
  } as unknown as RuntimeView;
}

function makeAgent(id: string, runtimeId: string | null): AgentView {
  return {
    id, workspaceId: 'ws', name: 'Agent detail target', description: 'Detail description', instructions: 'Do things', runtimeId, model: null, reasoningEffort: null,
    customArgs: [], maxConcurrentTasks: 2, workdirMode: 'worktree', workdirPath: null, permissionMode: 'default', archivedAt: null,
    runtimeStatus: 'online', workload: 'idle', environment: { configured: false, keys: [], persistent: true },
  } as unknown as AgentView;
}

function setupDom(t: TestContext) {
  const dom = new JSDOM('<html><body><div class="multica-plugin" data-layout="wide" id="host"><div id="root"></div></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, PointerEvent: dom.window.Event, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  return { dom, restore: () => {
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  } };
}

test('AgentDetailPage embeds chat with shared draft/message flow and ConfirmDialog archive retry', async (t) => {
  const { AgentDetailPage, LocaleProvider, MulticaLocaleRuntime, QueryClient, QueryClientProvider } = await loadComponents();
  const { dom, restore } = setupDom(t);
  const r1 = makeRuntime('runtime-1');
  const agent = makeAgent(crypto.randomUUID(), r1.id);
  const runs: RunView[] = [];
  let archiveFailures = 1;
  const archiveCalls: unknown[] = [];
  const call = (async (action: string, payload: any) => {
    if (action === 'run.list') return runs.filter((run) => !payload.issueId || run.issueId === payload.issueId);
    if (action === 'runtime.list') return [r1];
    if (action === 'chat.threads') return { threads: runs.length ? [{ conversationId: runs[0]!.triggerId, agentId: agent.id, runtimeId: r1.id, title: runs[0]!.prompt, createdAt: runs[0]!.createdAt, updatedAt: runs.at(-1)!.updatedAt, runCount: runs.length, lastStatus: 'queued' }] : [] };
    if (action === 'chat.history') {
      const selected = runs.filter((run) => run.triggerId === payload.conversationId);
      return { conversationId: payload.conversationId, runs: selected, eventsByRun: Object.fromEntries(selected.map((run) => [run.id, { events: [], omittedEvents: 0 }])) };
    }
    if (action === 'chat.send') {
      const now = new Date().toISOString();
      const run = { id: crypto.randomUUID(), workspaceId: 'ws', issueId: null, agentId: agent.id, runtimeId: r1.id, status: 'queued', prompt: payload.text, output: null, error: null, failureReason: null, createdAt: now, updatedAt: now, completedAt: null, triggerType: 'chat', triggerId: payload.conversationId, attempt: 1, continuity: 'new' } as RunView;
      runs.push(run);
      return { status: 'queued', runId: run.id, conversationId: payload.conversationId, run };
    }
    if (action === 'agent.archive') {
      archiveCalls.push(payload);
      if (archiveFailures-- > 0) throw Object.assign(new Error('archive fixture failure'), { code: 'agent_archive_conflict' });
      return { agent: { ...agent, archivedAt: new Date().toISOString() }, cancelledRuns: 0 };
    }
    return {};
  }) as HostCall;
  const locale = new MulticaLocaleRuntime();
  locale.setPreference('zh-CN');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => { await act(async () => { root.unmount(); }); queryClient.clear(); restore(); });
  await act(async () => { root.render(h(QueryClientProvider, { client: queryClient }, h(LocaleProvider, { runtime: locale }, h(AgentDetailPage, {
    call, workspaceId: 'ws', locale: 'zh-CN', agent, runtimes: [r1], onEdit: () => undefined, onChanged: () => undefined,
  })))); });

  const waitFor = async (predicate: () => boolean, label: string) => {
    for (let index = 0; index < 150; index += 1) {
      if (predicate()) return;
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }
    assert.ok(predicate(), `Timed out: ${label}; body=${document.body.textContent}`);
  };
  const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); }); };
  const button = (text: string, scope: ParentNode = document) => [...scope.querySelectorAll('button')].find((item) => item.textContent?.trim() === text) as HTMLButtonElement | undefined;
  const chatTextarea = () => (document.querySelector('.multica-chat-panel textarea') ?? document.querySelector('.multica-chat-dialog-content textarea')) as HTMLTextAreaElement;
  const setTextarea = async (value: string) => {
    const field = chatTextarea();
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
      const key = Object.keys(field).find((name) => name.startsWith('__reactProps$'))!;
      (field as unknown as Record<string, { onChange: (event: { target: HTMLTextAreaElement }) => void }>)[key]!.onChange({ target: field });
    });
  };

  await waitFor(() => Boolean(chatTextarea() && !chatTextarea().disabled), 'embedded chat composer ready');
  assert.ok(document.querySelector('.multica-property-grid dt'));
  await setTextarea('shared detail draft');
  await click(button('在弹窗中打开')!);
  await waitFor(() => Boolean(document.querySelector('[role="dialog"] textarea')), 'detail chat dialog');
  assert.equal(document.querySelectorAll('.multica-chat-surface textarea').length, 1);
  assert.equal(chatTextarea().value, 'shared detail draft');
  await click(document.querySelector('[role="dialog"] [aria-label="关闭对话框"]')!);
  await waitFor(() => !document.querySelector('[role="dialog"]'), 'detail dialog closed');
  assert.equal(chatTextarea().value, 'shared detail draft');

  await click(button('归档')!);
  await waitFor(() => Boolean(document.querySelector('[role="dialog"]')), 'archive confirm open');
  const totalArchiveAttempts = archiveFailures + 1;
  for (let attempt = 0; attempt < totalArchiveAttempts; attempt += 1) {
    const dialog = document.querySelector('[role="dialog"]')!;
    await click(button('归档', dialog)!);
    if (attempt < totalArchiveAttempts - 1) {
      await waitFor(() => Boolean(dialog.querySelector('[role="alert"]')), 'archive failure inside dialog');
      assert.equal(dialog.querySelectorAll('[role="alert"]').length, 1);
      assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
    } else {
      await waitFor(() => !document.querySelector('[role="dialog"]'), 'archive succeeds and closes');
    }
  }
  assert.equal(archiveCalls.length, 2);
});

test('ManualCreateAgentPage applies defaultRuntimeId only to initial create state and keeps field labels associated', async (t) => {
  const { ManualCreateAgentPage, LocaleProvider, MulticaLocaleRuntime, QueryClient, QueryClientProvider } = await loadComponents();
  const { dom, restore } = setupDom(t);
  const r1 = makeRuntime('runtime-a');
  const r2 = makeRuntime('runtime-b');
  const locale = new MulticaLocaleRuntime();
  locale.setPreference('zh-CN');
  const call = (async () => ({})) as HostCall;
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => { await act(async () => { root.unmount(); }); restore(); });
  const renderForm = async (agent: AgentView | null, defaultRuntimeId: string) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => { root.render(h(QueryClientProvider, { client: queryClient }, h(LocaleProvider, { runtime: locale }, h(ManualCreateAgentPage, {
      key: agent?.id ?? `new-${defaultRuntimeId}`, call, workspaceId: 'ws', locale: 'zh-CN', agent, runtimes: [r1, r2], defaultRuntimeId, onClose: () => undefined, onSaved: () => undefined,
    })))); });
    return queryClient;
  };

  let queryClient = await renderForm(null, r2.id);
  const selects = [...document.querySelectorAll('select')] as HTMLSelectElement[];
  assert.equal(selects[0]!.value, r2.id);
  assert.ok(document.querySelectorAll('.multica-field').length >= 5);
  assert.equal(document.querySelectorAll('label label').length, 0);
  const runtimeLabel = [...document.querySelectorAll('label')].find((item) => item.textContent === '运行时') as HTMLLabelElement;
  assert.ok(runtimeLabel && selects[0]!.id === runtimeLabel.htmlFor);

  queryClient.clear();
  queryClient = await renderForm(makeAgent('edit-agent', r1.id), r2.id);
  assert.equal(document.querySelectorAll('select')[0]!.value, r1.id, 'edit mode uses agent.runtimeId over defaultRuntimeId');
  queryClient.clear();
});
