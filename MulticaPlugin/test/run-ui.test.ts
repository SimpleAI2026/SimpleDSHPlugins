import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import type { RunEvent } from '../src/shared/runtime-protocol/index.ts';
import type { RunRecord } from '../overlays/packages/views/issues/components/issue-run-timeline.ts';
import { buildArtifacts } from '../scripts/build.mjs';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function makeEvent(runId: string, sequence: number, value: RunEvent['event']): RunEvent {
  return {
    id: crypto.randomUUID(), runId, sequence, provider: 'claude', providerType: value.type,
    event: value, truncated: sequence === 3, omittedBytes: sequence === 3 ? 42 : 0,
    createdAt: new Date(Date.parse('2026-01-01T00:00:00.000Z') + sequence * 1000).toISOString(),
  };
}

function makeRun(workspaceId: string, issueId: string): RunRecord {
  const now = '2026-01-01T00:00:00.000Z';
  return {
    id: crypto.randomUUID(), workspaceId, issueId, agentId: crypto.randomUUID(), runtimeId: crypto.randomUUID(),
    status: 'running', attempt: 1, retryOf: null, providerSessionId: 'session-1', failureReason: null,
    createdAt: now, updatedAt: now, completedAt: null, triggerType: 'assigned', workdirPath: '/synthetic/worktree',
    branch: 'multica/MUL-1/run', permissionMode: 'isolated-autonomous', continuity: 'new', output: null,
    error: null, usage: {}, revision: 2, startedAt: now,
  };
}

async function createHarness(t: TestContext) {
  const dom = new JSDOM('<html><head></head><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const previousGlobals = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    MutationObserver: dom.window.MutationObserver,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    MouseEvent: dom.window.MouseEvent,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  })) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  dom.window.localStorage.setItem('multica.area.v1', 'issues');
  const workspaceId = crypto.randomUUID();
  const issueId = crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const run = makeRun(workspaceId, issueId);
  const now = '2026-01-01T00:00:00.000Z';
  const issue = {
    id: issueId, workspaceId, number: 1, identifier: 'MUL-1', title: 'Verify the run transcript', description: 'Synthetic host fixture',
    status: 'in_progress', priority: 'high', assigneeType: 'agent', assigneeId: run.agentId, creatorType: 'member', creatorId: ownerId,
    parentIssueId: null, projectId: null, revision: 1, createdAt: now, updatedAt: now,
    position: 1, stage: null, labelIds: [], blockedCount: 0, blockedBy: [], subscriberIds: [ownerId], subIssueCount: 0, completedSubIssueCount: 0,
  };
  const state = {
    run,
    events: [
      makeEvent(run.id, 1, { type: 'message', content: 'Working', delta: false }),
      makeEvent(run.id, 2, { type: 'tool_use', callId: 'call-1', tool: 'Bash', input: { command: "bash -lc 'pnpm test'" } }),
      makeEvent(run.id, 3, { type: 'tool_result', callId: 'call-1', tool: 'Bash', output: 'All synthetic tests passed' }),
    ],
    outbox: [] as Array<Record<string, unknown>>,
    nextSeq: 0,
    resetPending: false,
    cancelCalls: [] as unknown[],
    retryCalls: [] as unknown[],
    delayRetry: false,
    retryRelease: null as null | (() => void),
  };
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}') as { action: string; requestId?: string; payload: Record<string, unknown> };
    let result: unknown;
    switch (request.action) {
      case 'workspace.list': result = {
        workspaces: [{ id: workspaceId, name: 'Multica', slug: 'multica', description: null, issuePrefix: 'MUL', createdAt: now, updatedAt: now }],
        currentWorkspaceId: workspaceId, member: { id: ownerId, name: 'Local User', role: 'owner' },
      }; break;
      case 'issue.list': result = { items: [issue], total: 1, nextCursor: null }; break;
      case 'issue.get': result = issue; break;
      case 'issue.activity': result = []; break;
      case 'assignee.list': case 'project.list': case 'label.list': case 'attachment.list': result = []; break;
      case 'inbox.count': result = { unread: 0 }; break;
      case 'run.list': result = [state.run]; break;
      case 'run.events': result = state.events.filter((event) => event.sequence > Number(request.payload.afterSequence ?? 0)); break;
      case 'events.pull': {
        if (state.resetPending) {
          state.resetPending = false;
          result = { events: [], nextSeq: state.nextSeq, reset: true, hasMore: false };
        } else {
          const after = Number(request.payload.afterSeq ?? 0);
          result = { events: state.outbox.filter((event) => Number(event.seq) > after), nextSeq: state.nextSeq, reset: false, hasMore: false };
        }
        break;
      }
      case 'run.cancel': {
        state.cancelCalls.push(request.payload);
        state.run.status = 'cancelled';
        state.run.completedAt = new Date().toISOString();
        result = { run: state.run, unchanged: false };
        break;
      }
      case 'run.retry': {
        state.retryCalls.push({ ...request.payload, requestId: request.requestId });
        if (state.delayRetry) await new Promise<void>((resolve) => { state.retryRelease = resolve; });
        result = { ...state.run, id: crypto.randomUUID(), status: 'queued', attempt: 2 };
        break;
      }
      default: throw new Error(`Unexpected Host action: ${request.action}`);
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
  const artifacts = await buildArtifacts({ write: false });
  let factory: ((require: (id: string) => unknown) => { apply(ctx: Context): void }) | undefined;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = {
    load: (registration: { factory: typeof factory }) => { factory = registration.factory; },
  };
  const context = createContext({
    window: dom.window, document: dom.window.document, console, fetch, crypto,
    setTimeout, clearTimeout, setInterval, clearInterval, AbortController,
  });
  new Script(artifacts.clientCode).runInContext(context);
  assert.ok(factory);
  const registrations: Array<{ name: string; component: unknown }> = [];
  const disposers: Array<(() => void) | void> = [];
  const ctx = {
    slots: {
      inject(_name: string, setup: () => void) { setup(); },
      register(registration: { name: string }, component: unknown) { registrations.push({ ...registration, component }); return () => {}; },
    },
    get: () => undefined,
    effect(setup: () => (() => void) | void) { disposers.push(setup()); },
  } as unknown as Context;
  factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(`Unexpected external ${id}`);
  }).apply(ctx);
  const main = registrations.find((entry) => entry.name === 'main');
  assert.ok(main);
  const root = createRoot(dom.window.document.getElementById('root')!);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => { root.render(React.createElement(main.component as React.ComponentType)); });
  t.after(async () => {
    state.retryRelease?.();
    await act(async () => { root.unmount(); });
    disposers.forEach((dispose) => dispose?.());
    for (const [name, descriptor] of previousGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalRecord[name];
    }
    dom.window.close();
  });
  const waitFor = async (predicate: () => boolean, label: string) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (predicate()) return;
      await act(async () => { await delay(20); });
    }
    throw new Error(`Timed out: ${label}`);
  };
  const click = async (element: Element) => {
    await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  };
  const button = (text: string, rootNode: ParentNode = dom.window.document) => {
    return Array.from(rootNode.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
  };
  return { dom, state, waitFor, click, button };
}

async function openTranscript(harness: Awaited<ReturnType<typeof createHarness>>) {
  const { dom, waitFor, click } = harness;
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-issue-link')), 'issue list');
  await click(dom.window.document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-open')), 'execution log');
  await click(dom.window.document.querySelector('.multica-run-open')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-transcript')), 'transcript dialog');
  await waitFor(() => dom.window.document.querySelectorAll('.multica-transcript-row').length === 2, 'paired transcript rows');
  return dom.window.document.querySelector('.multica-transcript')!;
}

test('real Client renders transcript details, newest-first order, and safe close/cancel/retry actions', async (t) => {
  const fixture = await createHarness(t);
  const { dom, state, waitFor, click, button } = fixture;
  const transcript = await openTranscript(fixture);
  assert.equal(state.cancelCalls.length, 0);
  const firstRow = Array.from(transcript.querySelectorAll('.multica-transcript-row > button')).find((row) => row.textContent?.includes('Bash'))!;
  await click(firstRow);
  assert.match(transcript.textContent ?? '', /All synthetic tests passed/);
  assert.match(transcript.textContent ?? '', /Truncated · 42 bytes omitted/);
  await click(button('Newest first', transcript)!);
  assert.deepEqual(Array.from(transcript.querySelectorAll('.multica-transcript-row')).map((row: Element) => row.getAttribute('data-seq')), ['2', '1']);
  await click(button('Close', transcript)!);
  await waitFor(() => !dom.window.document.querySelector('.multica-transcript'), 'transcript close');
  assert.equal(state.cancelCalls.length, 0);

  await click(dom.window.document.querySelector('.multica-run-open')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-transcript')), 'reopen transcript');
  const reopened = dom.window.document.querySelector('.multica-transcript')!;
  await click(button('Stop', reopened)!);
  await click(button('Confirm stop', reopened)!);
  await waitFor(() => state.cancelCalls.length === 1, 'run.cancel');
  await waitFor(() => Boolean(button('Fresh retry', reopened)), 'cancelled state');
  await click(button('Fresh retry', reopened)!);
  await waitFor(() => state.retryCalls.length === 1, 'run.retry');
  assert.equal((state.retryCalls[0] as { id?: string }).id, state.run.id);
  assert.equal((state.retryCalls[0] as { fresh?: boolean }).fresh, true);
  assert.equal(typeof (state.retryCalls[0] as { requestId?: unknown }).requestId, 'string');
});

test('Chinese Run transcript localizes controls and keeps tool output unchanged', async (t) => {
  const fixture = await createHarness(t);
  const { dom, waitFor, click, button } = fixture;
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-language-select')), 'language select');
  const select = dom.window.document.querySelector('.multica-language-select') as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value')!.set!.call(select, 'zh-CN');
    const key = Object.keys(select).find((name) => name.startsWith('__reactProps$'))!;
    (select as unknown as Record<string, { onChange?: (event: { target: HTMLSelectElement }) => void }>)[key]!.onChange!({ target: select });
  });
  const transcript = await openTranscript(fixture);
  assert.match(dom.window.document.querySelector('.multica-modal')?.textContent ?? '', /第 1 次运行/);
  assert.ok(button('最新优先', transcript));
  assert.match(transcript.textContent ?? '', /关闭此视图不会停止运行/);
  await click(firstBash(transcript));
  assert.match(transcript.textContent ?? '', /All synthetic tests passed/);

  function firstBash(node: Element) { return Array.from(node.querySelectorAll('.multica-transcript-row > button')).find((row) => row.textContent?.includes('Bash'))!; }
});

test('real Client keeps scroll anchored, jumps on demand, and deduplicates after an event reset', async (t) => {
  const fixture = await createHarness(t);
  const { dom, state, waitFor, click, button } = fixture;
  const transcript = await openTranscript(fixture);
  const scroll = transcript.querySelector<HTMLElement>('.multica-transcript-scroll')!;
  Object.defineProperty(scroll, 'scrollHeight', { configurable: true, value: 500 });
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 100 });
  scroll.scrollTop = 0;
  await act(async () => { scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })); });
  await waitFor(() => Boolean(button('Jump to latest', transcript)), 'jump control');
  state.events.push(makeEvent(state.run.id, 4, { type: 'message', content: 'Live update', delta: false }));
  state.nextSeq += 1;
  state.outbox.push({
    seq: state.nextSeq, workspaceId: state.run.workspaceId, type: 'run.event', entityId: state.run.id,
    entityVersion: 4, occurredAt: new Date().toISOString(), payload: {},
  });
  await waitFor(() => transcript.textContent?.includes('Live update') === true, 'incremental RunEvent');
  assert.equal(scroll.scrollTop, 0);
  await click(button('Jump to latest', transcript)!);
  assert.equal(scroll.scrollTop, 500);
  state.resetPending = true;
  await delay(1200);
  await waitFor(() => Array.from(transcript.querySelectorAll('.multica-transcript-row')).map((row: Element) => row.getAttribute('data-seq')).sort().join(',') === '1,2,4', 'reset without duplicate rows');
  assert.equal(state.events.length, 4);
});


test('real Client virtualizes 10,000 RunEvents while preserving viewport navigation', async (t) => {
  const fixture = await createHarness(t);
  const { dom, state, waitFor, click } = fixture;
  state.events = Array.from({ length: 10000 }, (_, index) => makeEvent(state.run.id, index + 1, {
    type: 'message', content: `Synthetic event ${index + 1}`, delta: false,
  }));
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-issue-link')), 'issue list');
  await click(dom.window.document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-open')), 'execution log');
  await click(dom.window.document.querySelector('.multica-run-open')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-transcript')), 'transcript');
  const transcript = dom.window.document.querySelector('.multica-transcript')!;
  await waitFor(() => transcript.textContent?.includes('10000 / 10000') === true, 'all events loaded');
  assert.ok(transcript.querySelectorAll('.multica-transcript-row').length < 100);
  const scroll = transcript.querySelector<HTMLElement>('.multica-transcript-scroll')!;
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 100 });
  scroll.scrollTop = 0;
  await act(async () => { scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })); });
  await waitFor(() => transcript.querySelector('.multica-transcript-row')?.getAttribute('data-seq') === '1', 'top virtual window');
  assert.ok(transcript.querySelectorAll('.multica-transcript-row').length < 100);
});


test('TEST-33i Fresh retry is busy-safe and idempotent', async (t) => {
  const fixture = await createHarness(t);
  const { dom, state, waitFor, click, button } = fixture;
  const transcript = await openTranscript(fixture);
  await click(button('Stop', transcript)!);
  await click(button('Confirm stop', transcript)!);
  await waitFor(() => Boolean(button('Fresh retry', transcript)), 'cancelled state');
  state.delayRetry = true;
  await click(button('Fresh retry', transcript)!);
  await click(button('Fresh retry', transcript)!);
  state.retryRelease?.();
  await waitFor(() => state.retryCalls.length >= 1, 'run.retry');
  assert.equal(state.retryCalls.length, 1);
  assert.equal(typeof (state.retryCalls[0] as { requestId?: unknown }).requestId, 'string');
});

test('TEST-33j expanded transcript rows remain aligned with the virtual window', async (t) => {
  const fixture = await createHarness(t);
  const { dom, state, waitFor, click } = fixture;
  state.events = Array.from({ length: 10000 }, (_, index) => makeEvent(state.run.id, index + 1, {
    type: 'message', content: index === 0 ? 'Expanded proof\n'.repeat(100) : `Synthetic event ${index + 1}`, delta: false,
  }));
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-issue-link')), 'issue list');
  await click(dom.window.document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-open')), 'execution log');
  await click(dom.window.document.querySelector('.multica-run-open')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-transcript')), 'transcript');
  const firstRow = document.querySelector('.multica-transcript-row[data-seq="1"]')!;
  await click(firstRow.querySelector('button')!);
  (firstRow as HTMLElement).getBoundingClientRect = () => ({ height: 1000, width: 300, top: 0, left: 0, right: 300, bottom: 1000, x: 0, y: 0, toJSON: () => ({}) });
  const scroll = document.querySelector<HTMLElement>('.multica-transcript-scroll')!;
  Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 100 });
  scroll.scrollTop = 880;
  await act(async () => { scroll.dispatchEvent(new dom.window.Event('scroll', { bubbles: true })); });
  assert.ok(document.querySelector('.multica-transcript-row[data-seq="1"]'), 'expanded row remains measured within the visible window');
});
