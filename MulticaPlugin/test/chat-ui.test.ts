import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { buildChatTurn } from '../src/client/app/chat-model.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import type { ProviderEvent, RunEvent } from '../src/shared/runtime-protocol/index.ts';
import { checkVendor } from '../scripts/check-vendor.mjs';
import { chatGlobals, chatShadow, chatTextarea, typeInChat } from './support/chat-dom.ts';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(new URL('..', import.meta.url).pathname);
let bundle: Promise<string> | null = null;

/** 每次挂载重新求值产物：自定义元素类必须继承当前 JSDOM 的 HTMLElement。 */
async function loadComponents() {
  bundle ??= build({
    stdin: {
      resolveDir: rootDir,
      contents: [
        "export { SimpleChatSurface } from './src/client/ui/SimpleChatSurface.tsx';",
        "export { toExternalTurn, chatLabels, neutralizeImages, IMAGE_BREAK } from './src/client/app/chat-state.ts';",
        "export { MulticaLocaleRuntime } from './src/client/app/locale.ts';",
      ].join('\n'),
    },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom'], define: { 'import.meta.env': '{}' },
  }).then((result) => result.outputFiles[0]!.text);
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', await bundle)(require, module, module.exports);
  return module.exports as any;
}

function setupDom(t: TestContext) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const window = dom.window;
  for (const [key, value] of Object.entries({ window, document: window.document, navigator: window.navigator, MutationObserver: window.MutationObserver, HTMLElement: window.HTMLElement, HTMLTextAreaElement: window.HTMLTextAreaElement, Element: window.Element, Node: window.Node, Event: window.Event, MouseEvent: window.MouseEvent, KeyboardEvent: window.KeyboardEvent, getComputedStyle: window.getComputedStyle.bind(window), ...chatGlobals(window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const cleanups: Array<() => Promise<void>> = [];
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    window.close();
  });
  return { dom, cleanups };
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

function sampleTurns() {
  const rich = buildChatTurn(makeRun('rich', { prompt: 'Question', continuity: 'fresh-fallback' }), [
    makeEvent('rich', { type: 'message', content: 'Unique ', delta: true }, 1),
    makeEvent('rich', { type: 'message', content: 'answer', delta: true }, 2),
    makeEvent('rich', { type: 'message', content: 'Unique answer', delta: false }, 3),
    makeEvent('rich', { type: 'thinking', content: 'hidden thought', delta: false }, 4),
    makeEvent('rich', { type: 'tool_use', callId: 't1', tool: 'Bash', input: { command: 'ls' } }, 5),
    makeEvent('rich', { type: 'tool_result', callId: 't1', tool: 'Bash', output: 'paired output' }, 6),
  ]);
  const failed = buildChatTurn(makeRun('failed', { status: 'failed', error: 'boom', failureReason: 'provider_network', output: null }), []);
  const running = buildChatTurn(makeRun('running', { status: 'running', output: null }), []);
  const queued = buildChatTurn(makeRun('queued', { status: 'queued', output: null }), []);
  return [rich, failed, running, queued];
}

async function mountSurface(t: TestContext, locale: 'zh-CN' | 'en', turnViews = sampleTurns()) {
  const api = await loadComponents();
  const { dom, cleanups } = setupDom(t);
  const runtime = new api.MulticaLocaleRuntime();
  runtime.setPreference(locale);
  const sent: string[] = [];
  const actions: Array<{ actionId: string; turnId?: string }> = [];
  const turns = turnViews.map((turn) => api.toExternalTurn(turn, { locale: runtime, cancelingRunId: null, resendDisabled: false, omittedEventsByRun: { rich: 3 }, loadingTraceRunId: null }));
  const state = { threads: [], threadId: 'thread', turns, composer: { draft: '', placeholder: runtime.t('chat.composerPlaceholder'), hint: '' } };
  const backend = {
    send: async ({ text }: { text: string }) => { sent.push(text); return { accepted: false }; },
    draftChange() {}, selectThread() {}, newThread() {},
    action: (input: { actionId: string; turnId?: string }) => actions.push(input),
  };
  const root = createRoot(document.getElementById('root')!);
  cleanups.push(async () => { await act(async () => { root.unmount(); }); });
  const rerender = async (next: typeof state) => {
    await act(async () => {
      root.render(h(api.SimpleChatSurface, { state: next, labels: api.chatLabels(runtime, 'Builder', 'Conversation'), backend, focusPendingRef: { current: false }, focusSignal: 0, loadErrorText: String }));
    });
  };
  await rerender(state);
  for (let index = 0; index < 50 && !chatShadow(); index += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return { api, dom, runtime, sent, actions, turns, state, rerender, shadow: chatShadow()! };
}

test('turn mapping keeps status, ordered blocks and only the actions that apply', async (t) => {
  const { turns } = await mountSurface(t, 'zh-CN');
  const [rich, failed, running, queued] = turns;
  assert.equal(rich.status, 'done');
  assert.deepEqual(rich.blocks.map((block: any) => block.type), ['notice', 'text', 'thinking', 'tool']);
  assert.deepEqual(rich.actions.map((action: any) => action.id), ['load-trace']);
  assert.equal(failed.status, 'error');
  assert.deepEqual(failed.error, { summary: '运行失败', detail: 'boom' });
  assert.deepEqual(failed.actions.map((action: any) => action.id), ['resend']);
  assert.deepEqual([running.status, running.actions[0].label], ['running', '停止']);
  assert.deepEqual([queued.status, queued.actions[0].label], ['pending', '取消']);
});

test('chat surface renders through its own tag, keeps tool cards collapsed and reports turn actions', async (t) => {
  const { dom, shadow, actions } = await mountSurface(t, 'zh-CN');
  assert.ok(document.querySelector('multica-agent-chat[backend="external"]'));
  assert.equal(shadow.querySelectorAll('.sc-ext-turn').length, 4);
  assert.equal(shadow.querySelector('.sc-ext-block-text')!.textContent!.trim(), 'Unique answer');
  assert.match(shadow.textContent!, /上下文可能不完整/);
  assert.equal(shadow.querySelector<HTMLDetailsElement>('.sc-ext-thinking')!.open, false);
  const tool = shadow.querySelector<HTMLDetailsElement>('.sc-ext-tool')!;
  assert.equal(tool.open, false);
  await act(async () => { tool.querySelector('summary')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); });
  assert.equal(tool.open, true);
  assert.match(tool.textContent!, /paired output/);
  assert.equal(shadow.querySelector<HTMLElement>('[data-act="settings"]')!.hidden, true, 'no model settings entry');
  for (const button of shadow.querySelectorAll<HTMLButtonElement>('[data-ext-action]')) await act(async () => { button.click(); });
  assert.deepEqual(actions.map((item) => [item.actionId, item.turnId]), [['load-trace', 'rich'], ['resend', 'failed'], ['cancel', 'running'], ['cancel', 'queued']]);
});

test('composer ignores IME composition, Shift+Enter and blank text and sends on Enter', async (t) => {
  const { dom, sent } = await mountSurface(t, 'zh-CN');
  const press = async (init: KeyboardEventInit & { keyCode?: number } = {}) => {
    const event = new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, composed: true, ...init });
    await act(async () => { chatTextarea()!.dispatchEvent(event); });
    return event;
  };
  await typeInChat('   ');
  await press();
  assert.deepEqual(sent, []);
  await typeInChat('你好世界');
  await act(async () => { chatTextarea()!.dispatchEvent(new dom.window.Event('compositionstart', { bubbles: true })); });
  await press();
  await act(async () => { chatTextarea()!.dispatchEvent(new dom.window.Event('compositionend', { bubbles: true })); });
  await press({ isComposing: true });
  await press({ keyCode: 229 });
  assert.equal((await press({ shiftKey: true })).defaultPrevented, false);
  assert.deepEqual(sent, []);
  await press();
  assert.deepEqual(sent, ['你好世界']);
  assert.equal(chatTextarea()!.value, '你好世界', 'a rejected send keeps the text');
});

test('agent replies never create image elements, and code blocks keep their original text', async (t) => {
  const reply = [
    '![a](https://attacker.invalid/a.png?d=1)', '[![badge](https://attacker.invalid/b.png)](https://attacker.invalid/)',
    '![ref][1]', '![short]', '<img src="https://attacker.invalid/c.png">', '<IMG SRC=https://attacker.invalid/d.png>', '<image src="https://attacker.invalid/e.png">',
    '> ![quote](https://attacker.invalid/f.png)', '| t |\n| - |\n| ![cell](https://attacker.invalid/g.png) |',
    '<div><img src="https://attacker.invalid/h.png"></div>', '`vec![1]` and `<img>`', '```rust\n#![allow(dead_code)]\nlet v = vec![1];\n// <img src=x>\n```',
    '``` not a fence ![i](https://attacker.invalid/i.png) ```', '    ![indented](https://attacker.invalid/j.png)',
    '[1]: https://attacker.invalid/1.png', '[short]: https://attacker.invalid/s.png',
  ].join('\n\n');
  const turn = buildChatTurn(makeRun('images', { output: null }), [makeEvent('images', { type: 'message', content: reply, delta: false }, 1)]);
  const { shadow, api } = await mountSurface(t, 'zh-CN', [turn]);
  assert.equal(shadow.querySelectorAll('img').length, 0);
  const code = [...shadow.querySelectorAll('code')].map((node) => node.textContent ?? '').join('\n');
  assert.match(code, /#!\[allow\(dead_code\)\]\nlet v = vec!\[1\];\n\/\/ <img src=x>/);
  assert.match(code, /vec!\[1\]/);
  assert.ok(!shadow.querySelector('.sc-ext-block-text')!.textContent!.includes(api.IMAGE_BREAK));
});

test('switching conversation keeps the element and resumes following the bottom', async (t) => {
  const { dom, shadow, rerender, state } = await mountSurface(t, 'zh-CN');
  const messages = shadow.querySelector<HTMLElement>('.sc-messages')!;
  Object.defineProperty(messages, 'scrollHeight', { configurable: true, value: 1000 });
  Object.defineProperty(messages, 'clientHeight', { configurable: true, value: 300 });
  messages.scrollTop = 100;
  await act(async () => { messages.dispatchEvent(new dom.window.Event('scroll')); });
  await rerender({ ...state });
  assert.equal(messages.scrollTop, 100, 'new snapshots do not pull the reader down');
  await rerender({ ...state, threadId: 'other' });
  assert.equal(messages.scrollTop, 1000);
  assert.equal(chatShadow(), shadow, 'the element is reused across conversations');
});

test('English chat surface has no Chinese interface text', async (t) => {
  const { shadow } = await mountSurface(t, 'en');
  const visible = [...shadow.children].filter((node) => node.localName !== 'style');
  const text = visible.map((node) => node.textContent).join(' ');
  const names = visible.flatMap((node) => [...node.querySelectorAll('[aria-label], [title], [placeholder]')])
    .flatMap((node) => ['aria-label', 'title', 'placeholder'].map((name) => node.getAttribute(name) ?? ''));
  assert.doesNotMatch(`${text} ${names.join(' ')}`, /\p{Script=Han}/u);
});

test('vendored SimpleChat build matches its manifest and a one byte change is rejected', (t) => {
  const source = path.join(rootDir, '../libs/simplechat');
  assert.doesNotThrow(() => checkVendor(source));
  const copy = mkdtempSync(path.join(tmpdir(), 'multica-vendor-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  cpSync(source, copy, { recursive: true });
  writeFileSync(path.join(copy, 'simplechat.min.js'), `${readFileSync(path.join(copy, 'simplechat.min.js'), 'utf8')} `);
  assert.throws(() => checkVendor(copy), /simplechat\.min\.js does not match/);
});
