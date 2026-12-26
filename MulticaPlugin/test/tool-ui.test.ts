import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../scripts/build.mjs';
import { createUiIntentController } from '../src/client/app/ui-intents.ts';
import type { HostCall } from '../src/client/types.ts';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test('Client heartbeat consumes one intent once and ignores duplicate polling and stale metadata', async (t) => {
  const intent = { seq: 1, intentId: crypto.randomUUID(), area: 'team' as const, teamSection: 'agents' as const };
  let heartbeatCalls = 0;
  const calls: Array<Record<string, unknown>> = [];
  const call = (async (_action: string, payload: unknown) => {
    heartbeatCalls += 1;
    calls.push(payload as Record<string, unknown>);
    return { clientReady: true, intent: heartbeatCalls === 1 ? intent : null };
  }) as HostCall;
  const opened: unknown[] = [];
  const controller = createUiIntentController({ call, clientId: 'test-client', layoutAvailable: true, onIntent: (value) => opened.push(value) });
  controller.start();
  t.after(() => controller.stop());
  await controller.heartbeat();
  await controller.heartbeat();
  controller.handleMetadata({ uiAction: 'open', ok: true, seq: intent.seq, intentId: intent.intentId });
  controller.handleMetadata({ uiAction: 'open', ok: true, seq: 999, intentId: crypto.randomUUID() });
  await controller.heartbeat();
  assert.equal(opened.length, 1);
  assert.equal(calls.filter((payload) => payload.ackSeq === intent.seq).length, 1);
});

async function createHarness(t: TestContext, language = 'en') {
  const dom = new JSDOM('<html><head></head><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  dom.window.localStorage.setItem('multica.locale.v1', language);
  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const previousGlobals = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent })) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const intent = { seq: 7, intentId: crypto.randomUUID(), area: 'issues', issueId: crypto.randomUUID(), workspaceId: crypto.randomUUID() };
  const heartbeatCalls: Array<Record<string, unknown>> = [];
  const selected: Array<string | null> = [];
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}') as { action: string; payload: Record<string, unknown> };
    if (request.action !== 'ui.heartbeat') {
      let result: unknown = {};
      if (request.action === 'workspace.list') result = { workspaces: [{ id: intent.workspaceId, name: 'Workspace' }], currentWorkspaceId: intent.workspaceId, member: { id: 'owner', name: 'Owner', role: 'owner' } };
      if (request.action === 'issue.get') result = {
        id: intent.issueId, workspaceId: intent.workspaceId, number: 1, identifier: 'MUL-1', title: 'Early intent issue', description: '', status: 'todo', priority: 'medium',
        assigneeType: null, assigneeId: null, creatorType: 'member', creatorId: 'owner', parentIssueId: null, projectId: null, revision: 1,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), position: 0, stage: null, labelIds: [], blockedCount: 0,
        blockedBy: [], subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0, latestRun: null,
      };
      if (request.action === 'issue.list') result = { items: [], total: 0, nextCursor: null };
      if (request.action === 'inbox.count') result = { unread: 0 };
      if (request.action === 'events.pull') result = { events: [], nextSeq: 0, reset: false, hasMore: false };
      if (['issue.activity', 'assignee.list', 'project.list', 'label.list', 'attachment.list', 'run.list', 'runtime.list', 'agent.list', 'squad.list'].includes(request.action)) result = [];
      return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
    }
    heartbeatCalls.push(request.payload);
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { clientReady: true, intent: heartbeatCalls.length === 1 ? intent : null } }) };
  };
  const artifacts = await buildArtifacts({ write: false });
  let factory: ((require: (id: string) => unknown) => { apply(ctx: Context): void }) | undefined;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: typeof factory }) => { factory = registration.factory; } };
  const context = createContext({ window: dom.window, document: dom.window.document, console, fetch, crypto, setTimeout, clearTimeout, setInterval, clearInterval, AbortController });
  new Script(artifacts.clientCode).runInContext(context);
  assert.ok(factory);
  const registrations: Array<{ name: string; key?: string; component: unknown }> = [];
  const disposers: Array<(() => void) | void> = [];
  const ctx = {
    slots: {
      inject(_name: string, setup: () => (() => void) | void) { disposers.push(setup()); },
      register(registration: { name: string; key?: string }, component: unknown) { registrations.push({ ...registration, component }); return () => undefined; },
    },
    get: (name: string) => name === 'layout' ? { selectPanel: (id: string | null) => selected.push(id) } : undefined,
    effect(setup: () => (() => void) | void) { disposers.push(setup()); },
  } as unknown as Context;
  factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(`Unexpected external ${id}`);
  }).apply(ctx);
  const waitFor = async (predicate: () => boolean, label: string) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (predicate()) return;
      await act(async () => { await delay(20); });
    }
    throw new Error(`Timed out: ${label}`);
  };
  await waitFor(() => heartbeatCalls.length >= 2 && selected.length === 1, 'heartbeat intent consumption');
  const metadata = { multica: 1, uiAction: 'open', ok: true, clientReady: true, seq: intent.seq, intentId: intent.intentId };
  const ToolView = registrations.find((entry) => entry.name === 'tool.call.toolview' && entry.key === 'multica_open')!.component as React.ComponentType<any>;
  const root = createRoot(dom.window.document.getElementById('root')!);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => { root.render(React.createElement(ToolView, { phase: 'start', toolName: 'multica_open', block: { args: {} } })); });
  await act(async () => { root.render(React.createElement(ToolView, { phase: 'result', toolName: 'multica_open', block: { args: {}, meta: metadata } })); });
  await act(async () => { root.render(React.createElement(ToolView, { key: 'historical', phase: 'result', toolName: 'multica_open', block: { args: {}, meta: metadata } })); });
  await waitFor(() => heartbeatCalls.length >= 2, 'repeat polling');
  assert.equal(selected.length, 1);
  if (language === 'zh-CN') {
    const views = registrations.filter((entry) => entry.name === 'tool.call.toolview') as Array<{ key: string; component: React.ComponentType<any> }>;
    await act(async () => { root.render(React.createElement('div', null, ...views.map((entry) => React.createElement(entry.component, { key: entry.key, phase: 'result', toolName: entry.key, block: { args: { action: 'create' } } })))); });
    await waitFor(() => dom.window.document.querySelectorAll('.multica-tool-view').length === 6, 'six Chinese ToolViews');
    assert.match(dom.window.document.body.textContent ?? '', /已完成/);
    assert.match(dom.window.document.body.textContent ?? '', /创建/);
    assert.doesNotMatch(dom.window.document.body.textContent ?? '', /Done|Failed/);
  } else {
    assert.equal(dom.window.document.querySelectorAll('.multica-tool-view').length, 1);
  }
  t.after(async () => {
    await act(async () => { root.unmount(); });
    disposers.forEach((dispose) => dispose?.());
    for (const [name, descriptor] of previousGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalRecord[name];
    }
    dom.window.close();
  });
  return { dom, root, waitFor, intent, main: registrations.find((entry) => entry.name === 'main')!.component as React.ComponentType<any> };
}

test('real Client ToolView does not navigate twice or replay a historical result', async (t) => {
  await createHarness(t);
});

test('all six real Client ToolViews render localized Chinese summaries without replay side effects', async (t) => {
  await createHarness(t, 'zh-CN');
});


test('TEST-20c an intent received before Workbench mount opens the target issue', async (t) => {
  const fixture = await createHarness(t);
  await act(async () => { fixture.root.render(React.createElement(fixture.main)); });
  await fixture.waitFor(() => fixture.dom.window.document.querySelector('.multica-issue-detail')?.textContent?.includes('Early intent issue') === true, 'early intent opens the issue detail');
  assert.equal(fixture.dom.window.localStorage.getItem(`multica.issue.selected.${fixture.intent.workspaceId}`), fixture.intent.issueId);
});
