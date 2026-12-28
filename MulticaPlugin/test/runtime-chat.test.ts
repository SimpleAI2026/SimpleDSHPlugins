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
let cached: Promise<any> | null = null;
function loadComponents() {
  if (!cached) cached = (async () => {
    const result = await build({
      stdin: {
        resolveDir: rootDir,
        contents: [
          "export { RuntimeDetailPage } from './overlays/packages/views/runtimes/components/runtime-detail-page.tsx';",
          "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
          "export { QueryClient, QueryClientProvider } from '@tanstack/react-query';",
          "export { useChatDraftStore } from './src/client/app/chat-drafts.ts';",
        ].join('\n'),
      },
      alias: { '@multica/dsh': path.join(rootDir, 'src/client'), '@multica/shared': path.join(rootDir, 'src/shared') },
      bundle: true, write: false, format: 'cjs', platform: 'node',
      external: ['react', 'react-dom', '@tanstack/react-query', 'zustand'],
    });
    const module = { exports: {} as Record<string, unknown> };
    new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
    return module.exports;
  })();
  return cached;
}

function makeAgent(name: string, runtimeId: string | null, archived = false): AgentView {
  return {
    id: crypto.randomUUID(), workspaceId: 'ws', name, description: `${name} description`, instructions: 'Help', runtimeId, model: `${name}-model`, reasoningEffort: null,
    customArgs: [], maxConcurrentTasks: 2, workdirMode: 'worktree', workdirPath: null, permissionMode: 'default', archivedAt: archived ? '2026-01-01T00:00:00.000Z' : null,
    runtimeStatus: 'online', workload: 'idle', environment: { configured: false, keys: [], persistent: true },
  } as unknown as AgentView;
}

function makeRuntime(id = 'runtime-r'): RuntimeView {
  return {
    id, workspaceId: 'ws', machineId: id, machineName: 'Runtime Machine', provider: 'claude', executablePath: '/fake/claude', cliVersion: '1', status: 'online',
    capabilities: { structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }, models: ['model'], modelError: null,
    modelCatalogStatus: 'ready', queuedRuns: 0, activeRuns: 0, workload: 'idle',
  } as unknown as RuntimeView;
}

function makeRun(agent: AgentView, prompt: string, index: number): RunView {
  const conversationId = `conversation-${agent.id}-${index}`;
  const now = `2026-03-01T00:0${index}:00.000Z`;
  return {
    id: crypto.randomUUID(), workspaceId: 'ws', issueId: null, agentId: agent.id, runtimeId: agent.runtimeId!, status: 'completed', attempt: 1, retryOf: null,
    prompt, output: `${agent.name} reply ${index}`, error: null, failureReason: null, createdAt: now, updatedAt: now, completedAt: now,
    triggerType: 'chat', triggerId: conversationId, triggerMemberId: null, squadId: null, providerSessionId: null, lease: null, continuity: 'new',
    workdirMode: 'worktree', workdirPath: '/tmp', baseCommit: null, branch: null, permissionMode: 'default', authorizedAt: null,
    pid: null, processStartedAt: null, processFingerprint: null, processCleanupConfirmed: true, usage: {}, revision: 1, startedAt: null,
    model: agent.model, reasoningEffort: null, effectiveModel: null, effectiveReasoningEffort: null, modelSnapshotSource: 'agent',
  } as RunView;
}

async function mountRuntime(t: TestContext, initialAgents: AgentView[], runtime = makeRuntime(), extraRuntimes: RuntimeView[] = []) {
  const { RuntimeDetailPage, LocaleProvider, MulticaLocaleRuntime, QueryClient, QueryClientProvider, useChatDraftStore } = await loadComponents();
  useChatDraftStore.setState({ drafts: {} });
  const agents = [...initialAgents];
  const runtimes = [runtime, ...extraRuntimes];
  const runs: RunView[] = [];
  for (const agent of initialAgents) runs.push(makeRun(agent, `${agent.name} seed message`, 1));
  const createPayloads: any[] = [];
  const sendPayloads: any[] = [];
  const calls: Array<{ action: string; payload: any }> = [];
  const call = (async (action: string, payload: any) => {
    calls.push({ action, payload });
    if (action === 'agent.list') return agents.map((agent) => ({ ...agent }));
    if (action === 'runtime.list') return runtimes;
    if (action === 'agent.create') {
      createPayloads.push(payload);
      const created = { ...makeAgent(payload.name, payload.runtimeId ?? null), ...payload, workspaceId: 'ws', id: crypto.randomUUID(), archivedAt: null, environment: { configured: false, keys: [], persistent: true } } as AgentView;
      agents.push(created);
      return { agent: created, blockedArgs: [] };
    }
    if (action === 'agent.restore') {
      const agent = agents.find((item) => item.id === payload.id)!;
      agent.archivedAt = null;
      return { agent: { ...agent }, unchanged: false };
    }
    if (action === 'chat.threads') {
      const filtered = runs.filter((run) => (!payload.agentId || run.agentId === payload.agentId) && (!payload.runtimeId || run.runtimeId === payload.runtimeId));
      const groups = new Map<string, RunView[]>();
      for (const run of filtered) groups.set(run.triggerId!, [...(groups.get(run.triggerId!) ?? []), run]);
      const threads = [...groups.entries()].map(([conversationId, items]) => {
        const ordered = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        const last = ordered.at(-1)!;
        return { conversationId, agentId: last.agentId, runtimeId: last.runtimeId, title: ordered[0]!.prompt.slice(0, 40), createdAt: ordered[0]!.createdAt, updatedAt: last.updatedAt, runCount: ordered.length, lastStatus: last.status };
      }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, payload.limit ?? 20);
      return { threads };
    }
    if (action === 'chat.history') {
      const selected = runs.filter((run) => run.triggerId === payload.conversationId).slice(-(payload.runLimit ?? 20));
      return { conversationId: payload.conversationId, runs: selected, eventsByRun: Object.fromEntries(selected.map((run) => [run.id, { events: [], omittedEvents: 0 }])) };
    }
    if (action === 'chat.send') {
      sendPayloads.push(payload);
      const now = new Date(Date.now() + runs.length * 1000).toISOString();
      const run = { ...makeRun(agents.find((item) => item.id === payload.agentId)!, payload.text, runs.length + 2), triggerId: payload.conversationId, createdAt: now, updatedAt: now, status: 'queued' } as RunView;
      runs.push(run);
      return { status: 'queued', runId: run.id, conversationId: payload.conversationId, run };
    }
    if (action === 'run.cancel') return { run: null, unchanged: false };
    if (action === 'runtime.models') return {};
    return {};
  }) as HostCall;

  const dom = new JSDOM('<html><body><div class="multica-plugin" data-layout="wide" id="host"><div id="root"></div></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, PointerEvent: dom.window.Event, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const locale = new MulticaLocaleRuntime();
  locale.setPreference('zh-CN');
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => { await act(async () => { root.unmount(); }); queryClient.clear(); for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; } dom.window.close(); });
  await act(async () => {
    root.render(h(QueryClientProvider, { client: queryClient }, h(LocaleProvider, { runtime: locale }, h(RuntimeDetailPage, { runtime, locale: 'zh-CN', call, workspaceId: 'ws' }))));
  });

  const waitFor = async (predicate: () => boolean, label: string) => {
    for (let index = 0; index < 180; index += 1) {
      if (predicate()) return;
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }
    assert.ok(predicate(), `Timed out: ${label}; body=${document.body.textContent}`);
  };
  const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); }); };
  const chatTextarea = () => (document.querySelector('.multica-chat-panel textarea') ?? document.querySelector('.multica-chat-dialog-content textarea')) as HTMLTextAreaElement | null;
  const setFieldValue = async (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    const proto = field.tagName === 'INPUT' ? dom.window.HTMLInputElement.prototype : dom.window.HTMLTextAreaElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value);
      const key = Object.keys(field).find((name) => name.startsWith('__reactProps$'))!;
      (field as unknown as Record<string, { onChange: (event: { target: unknown }) => void }>)[key]!.onChange({ target: field });
    });
  };
  const agentRow = (name: string) => [...document.querySelectorAll('.multica-selectable-item')].find((item) => item.textContent?.includes(name)) as HTMLElement | undefined;
  const sendButton = () => [...document.querySelectorAll('.multica-chat-composer button')].find((item) => item.textContent?.includes('发送')) as HTMLButtonElement | undefined;

  return { agents, calls, createPayloads, sendPayloads, waitFor, click, chatTextarea, setFieldValue, agentRow, sendButton, runtime };
}

test('RuntimeDetail selects active agent by default, switches A/B without cross messages/drafts and sends correct agentIds', async (t) => {
  const runtime = makeRuntime();
  const archived = makeAgent('Archived target', runtime.id, true);
  const a = makeAgent('Agent A', runtime.id);
  const b = makeAgent('Agent B', runtime.id);
  const view = await mountRuntime(t, [archived, a, b], runtime);
  await view.waitFor(() => Boolean(view.chatTextarea() && !view.chatTextarea()!.disabled), 'default A composer ready');
  assert.match(document.querySelector('.multica-chat-conversation-heading')?.textContent ?? '', /Agent A/);
  assert.match(view.agentRow('Archived target')?.textContent ?? '', /已归档/);
  assert.notEqual(view.chatTextarea()!.value, 'Archived target');

  await view.setFieldValue(view.chatTextarea()!, 'Draft A');
  await view.click(view.agentRow('Agent B')!.querySelector('button')!);
  await view.waitFor(() => Boolean(document.querySelector('.multica-chat-conversation-heading')?.textContent?.includes('Agent B')) && Boolean(view.chatTextarea() && !view.chatTextarea()!.disabled) && [...document.querySelectorAll('.multica-chat-bubble-user')].some((item) => item.textContent === 'Agent B seed message'), 'Agent B selected and history loaded');
  assert.equal(view.chatTextarea()!.value, '', 'B composer has no A draft');
  const bBubbles = [...document.querySelectorAll('.multica-chat-bubble-user')].map((item) => item.textContent);
  assert.ok(bBubbles.includes('Agent B seed message'));
  assert.ok(!bBubbles.includes('Agent A seed message'), 'A history is not shown for B');
  await view.setFieldValue(view.chatTextarea()!, 'Send to B');
  await view.click(view.sendButton()!);
  await view.waitFor(() => view.sendPayloads.length === 1, 'B send');
  assert.equal(view.sendPayloads[0]!.agentId, b.id);

  await view.setFieldValue(view.chatTextarea()!, 'Draft B2');
  await view.click(view.agentRow('Agent A')!.querySelector('button')!);
  await view.waitFor(() => Boolean(document.querySelector('.multica-chat-conversation-heading')?.textContent?.includes('Agent A')) && view.chatTextarea()?.value === 'Draft A' && [...document.querySelectorAll('.multica-chat-bubble-user')].some((item) => item.textContent === 'Agent A seed message'), 'A draft restored and history loaded');
  const aBubbles = [...document.querySelectorAll('.multica-chat-bubble-user')].map((item) => item.textContent);
  assert.ok(aBubbles.includes('Agent A seed message'));
  assert.ok(!aBubbles.includes('Agent B seed message'), 'B seed message not in A history');
  await view.click(view.sendButton()!);
  await view.waitFor(() => view.sendPayloads.length === 2, 'A send');
  assert.equal(view.sendPayloads[1]!.agentId, a.id);

  await view.click(view.agentRow('Agent B')!.querySelector('button')!);
  await view.waitFor(() => view.chatTextarea()?.value === 'Draft B2', 'B unsent draft restored');
});

test('RuntimeDetail archived bound item is identifiable and selectable as read-only without defaulting to it', async (t) => {
  const runtime = makeRuntime();
  const archived = makeAgent('Archived Z', runtime.id, true);
  const active = makeAgent('Active A', runtime.id, false);
  const view = await mountRuntime(t, [archived, active], runtime);
  await view.waitFor(() => Boolean(document.querySelector('.multica-chat-conversation-heading')?.textContent?.includes('Active A')), 'active default');
  await view.click(view.agentRow('Archived Z')!.querySelector('button')!);
  await view.waitFor(() => view.chatTextarea()?.disabled === true, 'archived read-only composer');
  assert.match(view.agentRow('Archived Z')?.textContent ?? '', /已归档/);
  assert.match(document.body.textContent ?? '', /恢复后才能继续发送/);
});

test('RuntimeDetail only-archived state keeps read-only history and create entry', async (t) => {
  const runtime = makeRuntime();
  const onlyArchived = await mountRuntime(t, [makeAgent('Only archived', runtime.id, true)], runtime);
  await onlyArchived.waitFor(() => Boolean(onlyArchived.chatTextarea() && onlyArchived.chatTextarea()!.disabled), 'archived-only panel');
  assert.equal(onlyArchived.chatTextarea()!.disabled, true);
  assert.match(document.querySelector('.multica-runtime-agent-row')?.textContent ?? '', /已归档/);
  assert.ok(onlyArchived.chatTextarea() && [...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === '新建智能体'));
});

test('RuntimeDetail no-agent create entry is prefilled, cancel creates nothing, and saved agent becomes target', async (t) => {
  const runtime = makeRuntime();
  const view = await mountRuntime(t, [], runtime);
  await view.waitFor(() => document.body.textContent?.includes('暂无可对话的智能体') === true, 'no-agent empty state');
  assert.equal(view.createPayloads.length, 0, 'no implicit agent.create');
  await view.click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '新建智能体')!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') !== null, 'create Modal open');
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1, 'ManualCreate is its own single Modal');
  const runtimeLabel = [...document.querySelectorAll('label')].find((item) => item.textContent === '运行时') as HTMLLabelElement;
  assert.ok(runtimeLabel);
  assert.equal((document.getElementById(runtimeLabel.htmlFor) as HTMLSelectElement).value, runtime.id);

  await view.click(document.querySelector('[role="dialog"] .multica-modal-footer button')!);
  await view.waitFor(() => !document.querySelector('[role="dialog"]'), 'create canceled');
  assert.equal(view.createPayloads.length, 0);

  await view.click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '新建智能体')!);
  await view.waitFor(() => Boolean(document.querySelector('[role="dialog"] input')), 'create form reopened');
  const nameLabel = [...document.querySelectorAll('label')].find((item) => item.textContent === '名称') as HTMLLabelElement;
  assert.ok(nameLabel);
  await view.setFieldValue(document.getElementById(nameLabel.htmlFor) as HTMLInputElement, 'Created chat agent');
  await view.click(document.querySelector('[role="dialog"] .multica-modal-footer button[type="submit"]')!);
  await view.waitFor(() => view.createPayloads.length === 1 && !document.querySelector('[role="dialog"]') && Boolean(document.querySelector('.multica-chat-conversation-heading')?.textContent?.includes('Created chat agent')), 'new agent selected for chat');
  assert.equal(view.createPayloads[0]!.runtimeId, runtime.id);
  await view.waitFor(() => Boolean(view.chatTextarea() && !view.chatTextarea()!.disabled), 'new agent composer enabled');
  assert.ok(view.agentRow('Created chat agent'));
});
