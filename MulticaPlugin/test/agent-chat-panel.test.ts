import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { HostCall } from '../src/client/types.ts';
import type { AgentView, RuntimeView } from '../src/client/api/team-data.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import type { RunEvent } from '../src/shared/runtime-protocol/index.ts';

const require = createRequire(import.meta.url);
let cachedComponents: Promise<any> | null = null;
function loadComponents() {
  if (!cachedComponents) cachedComponents = (async () => {
    const result = await build({
      stdin: {
        resolveDir: new URL('..', import.meta.url).pathname,
        contents: [
          "export { AgentChatPanel } from './src/client/app/AgentChatPanel.tsx';",
          "export { useChatDraftStore } from './src/client/app/chat-drafts.ts';",
          "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
          "export { QueryClient, QueryClientProvider } from '@tanstack/react-query';",
        ].join('\n'),
      },
      bundle: true, write: false, format: 'cjs', platform: 'node',
      external: ['react', 'react-dom', '@tanstack/react-query', 'zustand'],
    });
    const module = { exports: {} as Record<string, unknown> };
    new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
    return module.exports;
  })();
  return cachedComponents;
}

function makeAgent(id = crypto.randomUUID()): AgentView {
  return {
    id, workspaceId: '', name: 'Builder', description: 'Agent description', instructions: 'Help', runtimeId: 'runtime', model: 'model-1', reasoningEffort: null,
    customArgs: [], maxConcurrentTasks: 2, workdirMode: 'worktree', workdirPath: null, permissionMode: 'default', archivedAt: null,
    runtimeStatus: 'online', workload: 'idle', environment: { configured: false, keys: [], persistent: true },
  } as unknown as AgentView;
}

function makeRuntime(id = 'runtime', status = 'online'): RuntimeView {
  return {
    id, workspaceId: '', machineId: 'machine', machineName: 'Local Runtime', provider: 'claude', executablePath: '/fake/claude', cliVersion: '1.0', status,
    capabilities: { structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }, models: ['model-1'], modelError: null,
    modelCatalogStatus: 'ready', queuedRuns: 0, activeRuns: 0, workload: 'idle',
  } as unknown as RuntimeView;
}

function makeRun(agent: AgentView, conversationId: string, prompt: string, overrides: Partial<RunView> = {}): RunView {
  const now = new Date(Date.now() + Math.floor(Math.random() * 1000)).toISOString();
  return {
    id: crypto.randomUUID(), workspaceId: agent.workspaceId, issueId: null, agentId: agent.id, runtimeId: agent.runtimeId!, status: 'queued', attempt: 1, retryOf: null,
    prompt, output: null, error: null, failureReason: null, createdAt: now, updatedAt: now, completedAt: null,
    triggerType: 'chat', triggerId: conversationId, triggerMemberId: null, squadId: null, providerSessionId: null, lease: null, continuity: 'new',
    workdirMode: agent.workdirMode, workdirPath: '/tmp', baseCommit: null, branch: null, permissionMode: agent.permissionMode, authorizedAt: null,
    pid: null, processStartedAt: null, processFingerprint: null, processCleanupConfirmed: true, usage: {}, revision: 1, startedAt: null,
    model: agent.model, reasoningEffort: agent.reasoningEffort, effectiveModel: null, effectiveReasoningEffort: null, modelSnapshotSource: 'agent', ...overrides,
  } as RunView;
}

function createMock(agentInput: AgentView, runtimeInput: RuntimeView) {
  const agent = { ...agentInput, workspaceId: agentInput.workspaceId || crypto.randomUUID() };
  agentInput.workspaceId = agent.workspaceId;
  const runtime = { ...runtimeInput, workspaceId: agent.workspaceId, id: runtimeInput.id };
  if (agent.runtimeId) agent.runtimeId = runtime.id;
  const runs: RunView[] = [];
  const events: Record<string, RunEvent[]> = {};
  const state = {
    agent, runtime, runs, events,
    allowInPlace: true,
    failNextChatSend: false,
    autoComplete: false,
    onRestore: null as null | ((agent: AgentView) => void),
  };

  const call = (async (action: string, payload: any, options: any) => {
    if (action === 'chat.threads') {
      const filtered = runs.filter((run) => run.triggerType === 'chat' && run.triggerId && (!payload.agentId || run.agentId === payload.agentId) && (!payload.runtimeId || run.runtimeId === payload.runtimeId));
      const groups = new Map<string, RunView[]>();
      for (const run of filtered) {
        const list = groups.get(run.triggerId!) ?? [];
        list.push(run);
        groups.set(run.triggerId!, list);
      }
      const threads = [...groups.entries()].map(([conversationId, items]) => {
        const ordered = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        const first = ordered[0]!;
        const last = [...ordered].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id)).at(-1)!;
        const normalized = first.prompt.trim().replace(/\s+/g, ' ');
        return {
          conversationId, agentId: last.agentId, runtimeId: last.runtimeId,
          title: Array.from(normalized).length > 40 ? `${Array.from(normalized).slice(0, 40).join('')}…` : normalized,
          createdAt: first.createdAt, updatedAt: last.updatedAt, runCount: ordered.length, lastStatus: last.status,
        };
      }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, payload.limit ?? 20);
      return { threads };
    }
    if (action === 'chat.history') {
      const all = runs.filter((run) => run.triggerType === 'chat' && run.triggerId === payload.conversationId).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
      const selected = all.slice(-(payload.runLimit ?? 20)).map((run) => ({ ...run }));
      const eventsByRun: Record<string, { events: RunEvent[]; omittedEvents: number }> = {};
      for (const run of selected) eventsByRun[run.id] = { events: [...(events[run.id] ?? [])], omittedEvents: 0 };
      return { conversationId: payload.conversationId, runs: selected, eventsByRun };
    }
    if (action === 'chat.send') {
      if (state.failNextChatSend) {
        state.failNextChatSend = false;
        throw Object.assign(new Error('network offline'), { code: 'host_unavailable' });
      }
      if (agent.workdirMode === 'in_place' && !state.allowInPlace) return { status: 'blocked', reason: 'in_place_disabled' };
      if (agent.workdirMode === 'in_place' && !payload.inPlaceAuthorized) return { status: 'blocked', reason: 'in_place_confirmation_required' };
      if (agent.permissionMode === 'isolated-autonomous' && !payload.authorized) return { status: 'blocked', reason: 'permission_confirmation_required' };
      const now = new Date(Date.now() + runs.length).toISOString();
      const run = makeRun(agent, payload.conversationId, payload.text, {
        status: state.autoComplete ? 'completed' : 'queued', output: state.autoComplete ? `Reply to ${payload.text}` : null,
        providerSessionId: state.autoComplete ? 'session-1' : null, createdAt: now, updatedAt: now, completedAt: state.autoComplete ? now : null,
      });
      runs.push(run);
      if (state.autoComplete) {
        events[run.id] = [...(events[run.id] ?? []), {
          id: crypto.randomUUID(), runId: run.id, sequence: 1, provider: 'claude', providerType: 'message', event: { type: 'message', content: run.output!, delta: false },
          truncated: false, omittedBytes: 0, createdAt: now,
        } as RunEvent];
      }
      return { status: 'queued', runId: run.id, conversationId: payload.conversationId, run: { ...run, status: 'queued' } };
    }
    if (action === 'run.cancel') {
      const run = runs.find((item) => item.id === payload.id);
      if (run) { run.status = 'cancelled'; run.updatedAt = new Date().toISOString(); run.completedAt = run.updatedAt; }
      return { run: run ? { ...run } : null, unchanged: false };
    }
    if (action === 'run.events') return (events[payload.runId] ?? []).filter((event) => event.sequence > (payload.afterSequence ?? 0)).slice(0, payload.limit ?? 500);
    if (action === 'runtime.list') return [runtime];
    if (action === 'agent.list') return [agent];
    if (action === 'agent.restore') {
      agent.archivedAt = null;
      state.onRestore?.({ ...agent });
      return { agent: { ...agent }, unchanged: false };
    }
    if (action === 'events.pull') return { events: [], nextSeq: 0, reset: false, hasMore: false };
    throw new Error(`Unexpected action in chat panel test: ${action}`);
  }) as HostCall;
  return { state, call };
}

async function mountPanel(t: TestContext, agentInput: AgentView, runtimeInput: RuntimeView, configure?: (state: ReturnType<typeof createMock>['state']) => void, extraProps: Record<string, unknown> = {}) {
  const { AgentChatPanel, useChatDraftStore, LocaleProvider, MulticaLocaleRuntime, QueryClient, QueryClientProvider } = await loadComponents();
  useChatDraftStore.setState({ drafts: {} });
  const mock = createMock(agentInput, runtimeInput);
  configure?.(mock.state);
  const calls: Array<{ action: string; payload: any; requestId?: string }> = [];
  const call = (async (action: string, payload: unknown, options?: { requestId?: string }) => {
    calls.push({ action, payload: payload as any, requestId: options?.requestId });
    return mock.call(action, payload, options);
  }) as HostCall;

  const dom = new JSDOM('<html><body><div class="multica-plugin" data-layout="wide" id="host-root"><div id="root"></div></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, PointerEvent: dom.window.Event, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }) as InstanceType<typeof QueryClient>;
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('zh-CN');
  let setAgentFromMock: ((value: AgentView) => void) | null = null;
  mock.state.onRestore = (restored) => setAgentFromMock?.(restored);
  function Harness() {
    const [agent, setAgent] = useState(mock.state.agent);
    setAgentFromMock = setAgent;
    return h(AgentChatPanel, { call, workspaceId: mock.state.agent.workspaceId, agent, runtime: mock.state.runtime, ...extraProps });
  }
  const root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(h(QueryClientProvider, { client: queryClient }, h(LocaleProvider, { runtime }, h(Harness))));
  });
  const unmount = async () => {
    await act(async () => { root.unmount(); });
    queryClient.clear();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  };
  t.after(unmount);

  const waitFor = async (predicate: () => boolean, label: string) => {
    for (let index = 0; index < 150; index += 1) {
      if (predicate()) return;
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }
    assert.ok(predicate(), `Timed out waiting for ${label}; body=${document.body.textContent}`);
  };
  const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); }); };
  const buttons = (text: string, rootNode: ParentNode = document) => [...rootNode.querySelectorAll('button')].filter((button) => button.textContent?.trim() === text);
  const textarea = () => document.querySelector('textarea') as HTMLTextAreaElement;
  const setTextarea = async (value: string) => {
    const field = textarea();
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
      const propsKey = Object.keys(field).find((key) => key.startsWith('__reactProps$'))!;
      (field as unknown as Record<string, { onChange: (event: { target: HTMLTextAreaElement }) => void }>)[propsKey]!.onChange({ target: field });
    });
  };
  return { mock, calls, waitFor, click, buttons, textarea, setTextarea, document };
}

test('AgentChatPanel drives in_place preflight confirmation twice with same requestIds and separate runs', async (t) => {
  const agent = makeAgent();
  agent.workdirMode = 'in_place';
  const view = await mountPanel(t, agent, makeRuntime());
  await view.waitFor(() => view.calls.some((call) => call.action === 'chat.history'), 'initial conversation selected');

  await view.setTextarea('第一轮问题');
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') !== null, 'first permission dialog');
  assert.equal(view.mock.state.runs.length, 0, 'preflight blocked before creating Run');
  assert.equal(view.textarea().value, '第一轮问题');
  await view.click(view.buttons('确认并发送', document.querySelector('[role="dialog"]')!)[0]!);
  await view.waitFor(() => view.mock.state.runs.length === 1 && !document.querySelector('[role="dialog"]'), 'first authorized run');
  assert.equal(view.textarea().value, '', 'composer draft clears after queued');

  await view.setTextarea('第二轮问题');
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') !== null, 'second permission dialog');
  await view.click(view.buttons('确认并发送', document.querySelector('[role="dialog"]')!)[0]!);
  await view.waitFor(() => view.mock.state.runs.length === 2 && !document.querySelector('[role="dialog"]'), 'second authorized run');

  const sends = view.calls.filter((call) => call.action === 'chat.send');
  assert.equal(sends.length, 4);
  assert.equal(sends[0]!.requestId, sends[1]!.requestId);
  assert.equal(sends[2]!.requestId, sends[3]!.requestId);
  assert.notEqual(sends[0]!.requestId, sends[2]!.requestId);
  assert.equal(sends[1]!.payload.inPlaceAuthorized, true);
  assert.equal(sends[3]!.payload.inPlaceAuthorized, true);
  assert.equal(view.mock.state.runs[0]!.triggerId, view.mock.state.runs[1]!.triggerId);
  assert.notEqual(view.mock.state.runs[0]!.id, view.mock.state.runs[1]!.id);
  await view.waitFor(() => document.body.textContent?.includes('第二轮问题') === true, 'history shows second turn');
  assert.equal(view.calls.filter((call) => call.action === 'events.pull').length, 0);
});

test('AgentChatPanel cancel keeps draft and globally disabled in_place explains config without confirm loop', async (t) => {
  const agent = makeAgent();
  agent.workdirMode = 'in_place';
  const view = await mountPanel(t, agent, makeRuntime());
  await view.waitFor(() => view.calls.some((call) => call.action === 'chat.history'), 'conversation selected');
  await view.setTextarea('Keep draft');
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') !== null, 'permission dialog');
  const cancelButton = document.querySelector('[role="dialog"] .multica-modal-footer button') as HTMLButtonElement;
  await view.click(cancelButton);
  await view.waitFor(() => !document.querySelector('[role="dialog"]'), 'cancel closes confirmation');
  assert.equal(view.mock.state.runs.length, 0);
  assert.equal(view.textarea().value, 'Keep draft');
  assert.equal(view.calls.filter((call) => call.action === 'chat.send').length, 1, 'cancel does not send authorized retry');

  view.mock.state.allowInPlace = false;
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.body.textContent?.includes('原目录执行已被全局配置禁用') === true, 'disabled in-place reason shown without dialog');
  assert.equal(document.querySelector('[role="dialog"]'), null, 'disabled global allowInPlace must not open per-run confirm dialog');
  assert.equal(view.mock.state.runs.length, 0);
  assert.equal(view.textarea().value, 'Keep draft');
  assert.equal(view.calls.filter((call) => call.action === 'chat.send').length, 2, 'no pointless authorized resend when globally disabled');

  view.mock.state.allowInPlace = true;
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') !== null, 'confirm dialog appears once global allowInPlace enabled');
  await view.click(view.buttons('确认并发送', document.querySelector('[role="dialog"]')!)[0]!);
  await view.waitFor(() => view.mock.state.runs.length === 1 && !document.querySelector('[role="dialog"]'), 'confirmed send queues run after enabling allowInPlace');
  assert.equal(view.textarea().value, '', 'composer draft cleared after successful send');
});

test('AgentChatPanel isolated-autonomous preflight confirms once with same requestId', async (t) => {
  const agent = makeAgent();
  agent.permissionMode = 'isolated-autonomous';
  const view = await mountPanel(t, agent, makeRuntime());
  await view.waitFor(() => view.calls.some((call) => call.action === 'chat.history'), 'conversation selected');
  await view.setTextarea('Autonomy request');
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.body.textContent?.includes('确认自主执行权限') === true, 'autonomy prompt');
  await view.click(view.buttons('确认并发送', document.querySelector('[role="dialog"]')!)[0]!);
  await view.waitFor(() => view.mock.state.runs.length === 1 && !document.querySelector('[role="dialog"]'), 'autonomy run queued');
  const sends = view.calls.filter((call) => call.action === 'chat.send');
  assert.equal(sends.length, 2);
  assert.equal(sends[0]!.requestId, sends[1]!.requestId);
  assert.equal(sends[1]!.payload.authorized, true);
  assert.equal(view.mock.state.runs[0]!.prompt, 'Autonomy request');
});

test('AgentChatPanel failed resend uses turn text without clearing draft and network retry reuses requestId', async (t) => {
  const agent = makeAgent();
  const failedConversation = crypto.randomUUID();
  const view = await mountPanel(t, agent, makeRuntime(), (state) => {
    state.runs.push(makeRun(agent, failedConversation, 'Original failed question', { status: 'failed', failureReason: 'provider_network', error: 'network down' }));
  });
  await view.waitFor(() => Boolean(document.querySelector('.multica-chat-turn[data-status="failed"]')), 'failed turn loaded');
  await view.setTextarea('Draft to keep');
  await view.click(view.buttons('重新发送')[0]!);
  await view.waitFor(() => view.mock.state.runs.length === 2, 'resend run queued');
  assert.equal(view.mock.state.runs.at(-1)!.prompt, 'Original failed question');
  assert.equal(view.textarea().value, 'Draft to keep', 'resend does not touch composer draft');

  const beforeNetwork = view.calls.filter((call) => call.action === 'chat.send').length;
  view.mock.state.failNextChatSend = true;
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => Boolean(view.buttons('重试').length), 'network retry action visible');
  await view.click(view.buttons('重试')[0]!);
  await view.waitFor(() => view.mock.state.runs.length === 3, 'network retry succeeded once');
  const sends = view.calls.filter((call) => call.action === 'chat.send');
  assert.equal(sends.length, beforeNetwork + 2);
  assert.equal(sends.at(-2)!.requestId, sends.at(-1)!.requestId);
  assert.equal(view.mock.state.runs.at(-1)!.prompt, 'Draft to keep');
  assert.equal(view.textarea().value, '');
});

test('AgentChatPanel shows offline queue state and cancels queued run without per-panel polling', async (t) => {
  const agent = makeAgent();
  const view = await mountPanel(t, agent, makeRuntime('runtime', 'offline'));
  await view.waitFor(() => view.calls.some((call) => call.action === 'chat.history'), 'conversation selected');
  assert.match(document.body.textContent ?? '', /当前运行时不在线/);
  await view.setTextarea('Queue offline message');
  await view.click(view.buttons('发送')[0]!);
  await view.waitFor(() => document.querySelector('.multica-chat-turn[data-status="queued"]') !== null, 'queued turn visible');
  const queuedTurn = document.querySelector('.multica-chat-turn[data-status="queued"]')!;
  await view.click(view.buttons('取消', queuedTurn)[0]!);
  await view.waitFor(() => view.mock.state.runs[0]?.status === 'cancelled' && document.querySelector('.multica-chat-turn[data-status="cancelled"]') !== null, 'cancelled state visible');
  assert.equal(view.calls.filter((call) => call.action === 'run.cancel').length, 1);
  assert.equal(view.calls.filter((call) => call.action === 'events.pull').length, 0);
});

test('AgentChatPanel disables unbound runtime with edit guidance and restores archived agent history', async (t) => {
  const unbound = makeAgent();
  unbound.runtimeId = null;
  let editCalls = 0;
  const unboundView = await mountPanel(t, unbound, makeRuntime(), undefined, { onEditAgent: () => { editCalls += 1; } });
  await unboundView.waitFor(() => unboundView.textarea().disabled, 'unbound composer disabled');
  await unboundView.click(unboundView.buttons('编辑智能体')[0]!);
  assert.equal(editCalls, 1);
});

test('AgentChatPanel archived agent can browse history and unlock after restore', async (t) => {
  const archived = makeAgent();
  archived.archivedAt = new Date().toISOString();
  const archivedConversation = crypto.randomUUID();
  const view = await mountPanel(t, archived, makeRuntime(), (state) => {
    state.runs.push(makeRun(agentForSeed(state), archivedConversation, 'Archived history prompt', { status: 'completed', output: 'Old answer' }));
  });
  await view.waitFor(() => document.body.textContent?.includes('Archived history prompt') === true, 'archived history visible');
  assert.equal(view.textarea().disabled, true);
  await view.click(view.buttons('恢复智能体')[0]!);
  await view.waitFor(() => !view.textarea().disabled, 'composer enabled after restore');
  assert.doesNotMatch(document.body.textContent ?? '', /恢复后才能继续发送/);
});

function agentForSeed(state: ReturnType<typeof createMock>['state']): AgentView {
  return state.agent;
}

test('AgentChatPanel isolates conversation drafts and shares inline/dialog draft and sent messages', async (t) => {
  const agent = makeAgent();
  const c1 = crypto.randomUUID();
  const c2 = crypto.randomUUID();
  const view = await mountPanel(t, agent, makeRuntime(), (state) => {
    state.runs.push(
      makeRun(state.agent, c1, 'C1 history message', { createdAt: '2026-02-02T00:00:00.000Z', updatedAt: '2026-02-02T00:01:00.000Z', status: 'completed' }),
      makeRun(state.agent, c2, 'C2 history message', { createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-01T00:01:00.000Z', status: 'completed' }),
    );
  });
  await view.waitFor(() => document.body.textContent?.includes('C1 history message') === true, 'default latest thread C1');
  await view.setTextarea('draft-C1');

  await view.click(view.buttons('新对话')[0]!);
  assert.equal(view.textarea().value, '', 'new local conversation starts with empty draft');
  await view.setTextarea('draft-new');

  const openRecent = async (needle: string) => {
    await view.click(view.buttons('最近会话')[0]!);
    await view.waitFor(() => document.querySelector('[role="menu"]') !== null, 'recent menu open');
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((entry) => entry.textContent?.includes(needle)) as HTMLButtonElement;
    assert.ok(item, `recent item ${needle} exists`);
    await view.click(item);
    await view.waitFor(() => document.querySelector('[role="menu"]') === null, 'recent menu closed');
  };
  await openRecent('C2 history message');
  await view.waitFor(() => document.body.textContent?.includes('C2 history message') === true, 'C2 selected');
  assert.equal(view.textarea().value, '');
  await view.setTextarea('draft-C2');

  await openRecent('C1 history message');
  await view.waitFor(() => view.textarea().value === 'draft-C1', 'C1 draft restored');
  await openRecent('C2 history message');
  await view.waitFor(() => view.textarea().value === 'draft-C2', 'C2 draft restored');

  await view.click(view.buttons('在弹窗中打开')[0]!);
  await view.waitFor(() => document.querySelectorAll('[role="dialog"]').length === 1, 'chat dialog opened');
  assert.equal(document.querySelectorAll('textarea').length, 1, 'only one conversation surface mounted');
  assert.equal(view.textarea().value, 'draft-C2');
  await view.click(document.querySelector('[role="dialog"] [aria-label="关闭对话框"]')!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') === null, 'dialog closed');
  assert.equal(view.textarea().value, 'draft-C2', 'unsent draft shared back inline');

  await view.click(view.buttons('在弹窗中打开')[0]!);
  await view.waitFor(() => document.querySelector('[role="dialog"]') !== null, 'dialog reopened');
  view.mock.state.autoComplete = true;
  await view.setTextarea('sent from dialog');
  await view.click(view.buttons('发送', document.querySelector('[role="dialog"]')!)[0]!);
  await view.waitFor(() => Boolean(document.querySelector('[role="dialog"]')?.textContent?.includes('Reply to sent from dialog')), 'assistant reply visible in dialog');
  await view.click(document.querySelector('[role="dialog"] [aria-label="关闭对话框"]')!);
  await view.waitFor(() => !document.querySelector('[role="dialog"]') && Boolean(document.body.textContent?.includes('sent from dialog')), 'sent message visible inline after close');
  assert.equal(view.textarea().value, '');
  assert.equal(view.mock.state.runs.at(-1)!.triggerId, c2, 'message sent to current C2 conversation');
  assert.equal(view.calls.filter((call) => call.action === 'events.pull').length, 0);
});
