import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { buildChatTurn } from '../src/client/app/chat-model.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import type { ProviderEvent, RunEvent } from '../src/shared/runtime-protocol/index.ts';

const require = createRequire(import.meta.url);

async function loadComponents() {
  const result = await build({
    stdin: {
      resolveDir: new URL('..', import.meta.url).pathname,
      contents: [
        "export { ChatView, ChatComposer } from './src/client/ui/ChatView.tsx';",
        "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
      ].join('\n'),
    },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as any;
}

function setupDom(t: TestContext) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  return { dom, restore: () => {
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  } };
}

function makeRun(id: string, overrides: Partial<RunView> = {}): RunView {
  return {
    id, workspaceId: 'ws', issueId: null, agentId: 'agent', runtimeId: 'runtime', status: 'completed', attempt: 1, retryOf: null,
    prompt: 'User message', output: 'Answer', error: null, failureReason: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:01.000Z', completedAt: '2026-01-01T00:00:01.000Z',
    triggerType: 'chat', triggerId: 'thread', triggerMemberId: null, squadId: null, providerSessionId: 'S', lease: null, continuity: 'new',
    workdirMode: 'worktree', workdirPath: '/tmp', baseCommit: null, branch: null, permissionMode: 'default', authorizedAt: null,
    pid: null, processStartedAt: null, processFingerprint: null, processCleanupConfirmed: true, usage: {}, revision: 1, startedAt: null,
    model: null, reasoningEffort: null, effectiveModel: null, effectiveReasoningEffort: null, modelSnapshotSource: 'agent', ...overrides,
  };
}

function makeEvent(runId: string, event: ProviderEvent, sequence: number): RunEvent {
  return { id: `${runId}-${sequence}`, runId, sequence, provider: 'claude', providerType: event.type, event, truncated: false, omittedBytes: 0, createdAt: '2026-01-01T00:00:00.000Z' };
}

test('ChatComposer handles composition, keyCode 229, Enter, Shift+Enter and blank guards', async (t) => {
  const { ChatComposer, LocaleProvider, MulticaLocaleRuntime } = await loadComponents();
  const { dom, restore } = setupDom(t);
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('zh-CN');
  const sent: string[] = [];
  function Harness() {
    const [value, setValue] = useState('你好世界');
    return h(LocaleProvider, { runtime }, h(ChatComposer, { value, onChange: setValue, onSend: () => sent.push(value) }));
  }
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => { await act(async () => { root.unmount(); }); restore(); });
  await act(async () => { root.render(h(Harness)); });
  const textarea = document.querySelector('textarea')!;
  const pressEnter = async (options: { shift?: boolean; composing?: boolean; keyCode?: number } = {}) => {
    let defaultPrevented = false;
    await act(async () => {
      const propsKey = Object.keys(textarea).find((key) => key.startsWith('__reactProps$'))!;
      const props = (textarea as unknown as Record<string, Record<string, (event: unknown) => void>>)[propsKey]!;
      props.onKeyDown!({
        key: 'Enter', shiftKey: Boolean(options.shift), keyCode: options.keyCode ?? 0,
        nativeEvent: { isComposing: Boolean(options.composing) },
        preventDefault: () => { defaultPrevented = true; },
      });
    });
    return { defaultPrevented };
  };

  textarea.focus();
  const textareaProps = textarea as unknown as Record<string, { onCompositionStart: (event: { target: HTMLTextAreaElement }) => void; onCompositionEnd: (event: { target: HTMLTextAreaElement }) => void }>;
  await act(async () => { textareaProps[Object.keys(textareaProps).find((key) => key.startsWith('__reactProps$'))!]!.onCompositionStart({ target: textarea }); });
  await pressEnter();
  assert.equal(sent.length, 0);
  await act(async () => { textareaProps[Object.keys(textareaProps).find((key) => key.startsWith('__reactProps$'))!]!.onCompositionEnd({ target: textarea }); });
  await pressEnter({ composing: true });
  assert.equal(sent.length, 0);
  await pressEnter({ keyCode: 229 });
  assert.equal(sent.length, 0);

  const shift = await pressEnter({ shift: true });
  assert.equal(shift.defaultPrevented, false);
  assert.equal(sent.length, 0);
  await pressEnter();
  assert.deepEqual(sent, ['你好世界']);

  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, '   ');
    const key = Object.keys(textarea).find((name) => name.startsWith('__reactProps$'))!;
    (textarea as unknown as Record<string, { onChange: (event: { target: HTMLTextAreaElement }) => void }>)[key]!.onChange({ target: textarea });
  });
  await pressEnter();
  assert.equal(sent.length, 1);
  const sendButton = [...document.querySelectorAll('button')].find((button) => button.textContent?.includes('发送')) as HTMLButtonElement;
  assert.equal(sendButton.disabled, true);
});

test('ChatView renders deduplicated assistant text, paired tools, fallback and action callbacks', async (t) => {
  const { ChatView, LocaleProvider, MulticaLocaleRuntime } = await loadComponents();
  const { dom, restore } = setupDom(t);
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('zh-CN');
  const rich = buildChatTurn(makeRun('rich', { prompt: 'Question', continuity: 'fresh-fallback' }), [
    makeEvent('rich', { type: 'message', content: 'Unique ', delta: true }, 1),
    makeEvent('rich', { type: 'message', content: 'answer', delta: true }, 2),
    makeEvent('rich', { type: 'message', content: 'Unique answer', delta: false }, 3),
    makeEvent('rich', { type: 'thinking', content: 'hidden thought', delta: false }, 4),
    makeEvent('rich', { type: 'tool_use', callId: 't1', tool: 'Bash', input: { command: 'ls' } }, 5),
    makeEvent('rich', { type: 'tool_result', callId: 't1', tool: 'Bash', output: 'paired output' }, 6),
    makeEvent('rich', { type: 'tool_result', callId: 'orphan', tool: 'Read', output: 'orphan output' }, 7),
  ]);
  const failed = buildChatTurn(makeRun('failed', { status: 'failed', error: 'boom', failureReason: 'provider_network' }), []);
  const running = buildChatTurn(makeRun('running', { status: 'running' }), []);
  const resent: string[] = [];
  const cancelled: string[] = [];

  function Harness() {
    const [draft, setDraft] = useState('Draft remains');
    return h(LocaleProvider, { runtime }, h(React.Fragment, null,
      h('input', { id: 'external-draft', value: draft, onChange: (event: any) => setDraft(event.target.value) }),
      h(ChatView, { turns: [rich, failed, running], onResendTurn: (turn: { runId: string }) => resent.push(turn.runId), onCancelRun: (runId: string) => cancelled.push(runId) })));
  }
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => { await act(async () => { root.unmount(); }); restore(); });
  await act(async () => { root.render(h(Harness)); });

  const assistantBubbles = document.querySelectorAll('.multica-chat-bubble-assistant');
  assert.equal(assistantBubbles.length, 1);
  assert.equal(assistantBubbles[0]!.textContent, 'Unique answer');
  assert.match(document.body.textContent ?? '', /上下文可能不完整/);
  const thinking = document.querySelector('.multica-chat-thinking') as HTMLDetailsElement;
  assert.equal(thinking.open, false, 'thinking is collapsed by default');
  const tools = [...document.querySelectorAll<HTMLDetailsElement>('.multica-chat-tool')];
  assert.equal(tools.length, 2);
  assert.match(tools[0]!.textContent ?? '', /paired output/);
  assert.match(tools[1]!.textContent ?? '', /orphan output/);
  const summary = tools[0]!.querySelector('summary')!;
  await act(async () => { summary.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); });
  assert.equal(tools[0]!.open, true, 'tool card expands to show result');

  const resendButton = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '重新发送') as HTMLButtonElement;
  await act(async () => { resendButton.click(); });
  assert.deepEqual(resent, ['failed']);
  assert.equal((document.getElementById('external-draft') as HTMLInputElement).value, 'Draft remains');

  const stopButton = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '停止') as HTMLButtonElement;
  await act(async () => { stopButton.click(); });
  assert.deepEqual(cancelled, ['running']);
});

test('ChatView preserves upward reading position and jumps back to bottom on demand', async (t) => {
  const { ChatView, LocaleProvider, MulticaLocaleRuntime } = await loadComponents();
  const { dom, restore } = setupDom(t);
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('zh-CN');
  const firstTurn = buildChatTurn(makeRun('r1'), [makeEvent('r1', { type: 'message', content: 'First', delta: false }, 1)]);
  const nextTurn = buildChatTurn(makeRun('r1'), [makeEvent('r1', { type: 'message', content: 'First plus new', delta: false }, 1)]);

  function renderView(turns: typeof firstTurn extends never ? never : Array<typeof firstTurn>) {
    return h(LocaleProvider, { runtime }, h(ChatView, { turns }));
  }
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => { await act(async () => { root.unmount(); }); restore(); });
  await act(async () => { root.render(renderView([firstTurn])); });
  const scroll = document.querySelector('.multica-chat-scroll') as HTMLDivElement;
  Object.defineProperty(scroll, 'scrollHeight', { configurable: true, value: 1000 });
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 300 });
  scroll.scrollTop = 500;
  await act(async () => { scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })); });
  assert.equal(scroll.scrollTop, 500);
  await act(async () => { root.render(renderView([nextTurn])); });
  assert.equal(scroll.scrollTop, 500, 'new stream text does not pull user back to bottom');
  const jump = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === '回到底部') as HTMLButtonElement;
  assert.ok(jump);
  await act(async () => { jump.click(); });
  assert.equal(scroll.scrollTop, 1000);
  assert.equal([...document.querySelectorAll('button')].some((button) => button.textContent?.trim() === '回到底部'), false);
});
