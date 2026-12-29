import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readClientStyles } from '../scripts/client-styles.mjs';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../scripts/build.mjs';
import type { AgentView, RuntimeView, SquadView } from '../src/client/api/team-data.ts';

import { chatGlobals, chatTextarea } from './support/chat-dom.ts';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function createHarness(t: TestContext, language = 'en', options: { failAgents?: boolean; runs?: unknown[] } = {}) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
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
    ...chatGlobals(dom.window),
  })) {
    previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  dom.window.localStorage.setItem('multica.area.v1', 'team');
  dom.window.localStorage.setItem('multica.team-section.v1', 'agents');
  dom.window.localStorage.setItem('multica.locale.v1', language);
  const workspaceId = crypto.randomUUID();
  const now = '2026-01-01T00:00:00.000Z';
  const runtimes: RuntimeView[] = [
    { id: crypto.randomUUID(), workspaceId, machineId: 'machine', machineName: 'Synthetic Mac', provider: 'claude', executablePath: '/fake/claude', cliVersion: 'claude 1.0', status: 'online', capabilities: { structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }, models: ['sonnet-test'], modelCatalogItems: [{ id: 'sonnet-test', label: 'Sonnet Test', isDefault: true, efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }] }], modelError: null, queuedRuns: 1, activeRuns: 2, workload: 'working' },
    { id: crypto.randomUUID(), workspaceId, machineId: 'machine', machineName: 'Synthetic Mac', provider: 'codex', executablePath: '/fake/codex', cliVersion: 'codex 1.0', status: 'offline', capabilities: { structuredEvents: true, resume: true, steering: false, modelCatalog: true, interrupt: true }, models: ['codex-test'], modelCatalogItems: [{ id: 'codex-test', label: 'Codex Test', isDefault: true, efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }] }], modelError: null, queuedRuns: 0, activeRuns: 0, workload: 'idle' },
    { id: crypto.randomUUID(), workspaceId, machineId: 'machine', machineName: 'Synthetic Mac', provider: 'antigravity', executablePath: null, cliVersion: null, status: 'unavailable', capabilities: { structuredEvents: false, resume: false, steering: false, modelCatalog: false, interrupt: false }, models: [], modelError: 'CLI not found', queuedRuns: 0, activeRuns: 0, workload: 'idle' },
  ];
  const agents: AgentView[] = [{
    id: crypto.randomUUID(), workspaceId, name: 'Builder', description: 'Synthetic builder', instructions: 'Build and test', runtimeId: runtimes[0]!.id,
    model: 'sonnet-test', customArgs: [], maxConcurrentTasks: 2, workdirMode: 'worktree', workdirPath: null, permissionMode: 'default', archivedAt: null,
    runtimeStatus: 'online', workload: 'working', queuedRuns: 1, activeRuns: 2, environment: { configured: true, keys: ['API_TOKEN'], persistent: true },
  }];
  const squads: SquadView[] = [];
  const failures = { squadArchive: false };
  const calls: Array<{ action: string; payload: Record<string, unknown> }> = [];
  let confirmResult = true;
  dom.window.confirm = () => confirmResult;
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const request = JSON.parse(init?.body ?? '{}') as { action: string; payload: Record<string, unknown> };
    calls.push({ action: request.action, payload: request.payload });
    let result: unknown;
    switch (request.action) {
      case 'workspace.list': result = { workspaces: [{ id: workspaceId, name: 'Multica', slug: 'multica', description: null, issuePrefix: 'MUL', createdAt: now, updatedAt: now }], currentWorkspaceId: workspaceId, member: { id: 'owner', name: 'Local User', role: 'owner' } }; break;
      case 'inbox.count': result = { unread: 0 }; break;
      case 'events.pull': result = { events: [], nextSeq: 0, reset: false, hasMore: false }; break;
      case 'agent.list': {
        if (options.failAgents) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'host_unavailable', message: 'Synthetic agent list failure', retryable: true } }) };
        result = agents;
        break;
      }
      case 'runtime.list': result = runtimes; break;
      case 'member.list': result = [{ id: 'owner', workspaceId, userId: 'local-owner', role: 'owner', name: 'Local User', local: true }]; break;
      case 'run.list': result = options.runs ?? []; break;
      case 'squad.list': result = squads; break;
      case 'squad.create': case 'squad.update': {
        const existing = request.action === 'squad.update' ? squads.find((squad) => squad.id === request.payload.id) : undefined;
        const leaderAgentId = String(request.payload.leaderAgentId ?? existing?.leaderAgentId);
        const memberIds = (request.payload.memberIds as string[] | undefined) ?? existing?.memberIds ?? [];
        const leader = agents.find((agent) => agent.id === leaderAgentId);
        const squad: SquadView = {
          id: existing?.id ?? crypto.randomUUID(), workspaceId, name: String(request.payload.name ?? existing?.name), leaderAgentId, memberIds,
          members: memberIds.map((id) => {
            const agent = agents.find((item) => item.id === id)!;
            return { id, name: agent.name, archivedAt: agent.archivedAt, runtimeStatus: agent.runtimeStatus, leader: id === leaderAgentId };
          }),
          archivedAt: existing?.archivedAt ?? null,
          leaderAvailable: leader?.archivedAt === null && leader.runtimeStatus === 'online', leaderUnavailableReason: leader?.runtimeStatus === 'online' ? null : 'runtime_unavailable',
        };
        if (existing) Object.assign(existing, squad); else squads.push(squad);
        result = squad;
        break;
      }
      case 'squad.archive': {
        if (failures.squadArchive) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'squad_unavailable', message: 'Synthetic archive failure', retryable: true } }) };
        const squad = squads.find((item) => item.id === request.payload.id)!;
        squad.archivedAt = new Date().toISOString();
        squad.leaderAvailable = false;
        result = { squad, unchanged: false };
        break;
      }
      case 'agent.create': case 'agent.update': {
        if (agents.some((agent) => agent.id !== request.payload.id && agent.name.toLowerCase() === String(request.payload.name).toLowerCase())) {
          return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'agent_name_exists', message: 'Agent name already exists', retryable: false } }) };
        }
        const existing = request.action === 'agent.update' ? agents.find((agent) => agent.id === request.payload.id) : undefined;
        const runtime = runtimes.find((item) => item.id === request.payload.runtimeId) ?? null;
        const agent: AgentView = {
          id: existing?.id ?? crypto.randomUUID(), workspaceId,
          name: String(request.payload.name ?? existing?.name), description: request.payload.description === null ? null : String(request.payload.description ?? existing?.description ?? ''),
          instructions: String(request.payload.instructions ?? existing?.instructions ?? ''), runtimeId: runtime?.id ?? null,
          model: request.payload.model === null ? null : String(request.payload.model ?? existing?.model ?? ''), customArgs: (request.payload.customArgs as string[] | undefined)?.filter((arg) => arg !== '--output-format' && arg !== 'json') ?? existing?.customArgs ?? [],
          maxConcurrentTasks: Number(request.payload.maxConcurrentTasks ?? existing?.maxConcurrentTasks ?? 2), workdirMode: (request.payload.workdirMode ?? existing?.workdirMode ?? 'worktree') as AgentView['workdirMode'],
          workdirPath: request.payload.workdirPath === null ? null : String(request.payload.workdirPath ?? existing?.workdirPath ?? ''), permissionMode: (request.payload.permissionMode ?? existing?.permissionMode ?? 'default') as AgentView['permissionMode'],
          archivedAt: existing?.archivedAt ?? null, runtimeStatus: runtime?.status ?? null, workload: existing?.workload ?? 'idle', queuedRuns: existing?.queuedRuns ?? 0, activeRuns: existing?.activeRuns ?? 0,
          environment: existing?.environment ?? { configured: false, keys: [], persistent: false },
        };
        if (existing) Object.assign(existing, agent); else agents.push(agent);
        result = { agent, blockedArgs: ['--output-format'] };
        break;
      }
      case 'agent.environment.set': {
        const agent = agents.find((item) => item.id === request.payload.id)!;
        const deleted = new Set(request.payload.deleteKeys as string[]);
        const added = Object.keys(request.payload.values as Record<string, string>).filter((key) => (request.payload.values as Record<string, string>)[key] !== '');
        agent.environment = { configured: true, keys: [...new Set([...agent.environment.keys.filter((key) => !deleted.has(key)), ...added])].sort(), persistent: Boolean(request.payload.persist) };
        result = agent.environment;
        break;
      }
      case 'agent.copy': {
        const source = agents.find((agent) => agent.id === request.payload.id)!;
        const copy = { ...source, id: crypto.randomUUID(), name: String(request.payload.name), archivedAt: null, environment: { configured: false, keys: [], persistent: false } };
        agents.push(copy);
        result = { agent: copy };
        break;
      }
      case 'agent.archive': case 'agent.restore': {
        const agent = agents.find((item) => item.id === request.payload.id)!;
        agent.archivedAt = request.action === 'agent.archive' ? new Date().toISOString() : null;
        result = { agent, cancelledRuns: 0 };
        break;
      }
      case 'runtime.probe': result = []; break;
      default: throw new Error(`Unexpected Host action: ${request.action}`);
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
  const artifacts = await buildArtifacts({ write: false });
  let factory: ((require: (id: string) => unknown) => { apply(ctx: Context): void }) | undefined;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: typeof factory }) => { factory = registration.factory; } };
  const context = createContext({ window: dom.window, document: dom.window.document, console, fetch, crypto, setTimeout, clearTimeout, setInterval, clearInterval, AbortController, ...chatGlobals(dom.window) });
  new Script(artifacts.clientCode).runInContext(context);
  assert.ok(factory);
  const registrations: Array<{ name: string; component: unknown }> = [];
  const disposers: Array<(() => void) | void> = [];
  const ctx = {
    slots: { inject(_name: string, setup: () => void) { setup(); }, register(registration: { name: string }, component: unknown) { registrations.push({ ...registration, component }); return () => {}; } },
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
  if (!(dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).attachEvent) {
    (dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).attachEvent = () => undefined;
    (dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).detachEvent = () => undefined;
  }
  await act(async () => { root.render(React.createElement(main.component as React.ComponentType)); });
  t.after(async () => {
    await act(async () => { root.unmount(); });
    disposers.forEach((dispose) => dispose?.());
    await act(async () => { await delay(50); });
    for (const [name, descriptor] of previousGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalRecord[name];
    }
    dom.window.close();
  });
  const waitFor = async (predicate: () => boolean, label: string) => {
    for (let attempt = 0; attempt < 400; attempt += 1) {
      if (predicate()) return;
      await act(async () => { await delay(20); });
    }
    throw new Error(`Timed out: ${label}`);
  };
  const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }); };
  const button = (text: string) => Array.from(dom.window.document.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
  const field = (label: string) => {
    const wrapper = Array.from(dom.window.document.querySelectorAll('label')).find((item) => item.textContent?.startsWith(label));
    return wrapper?.querySelector('input,textarea,select') ?? (wrapper?.htmlFor ? dom.window.document.getElementById(wrapper.htmlFor) : null);
  };
  const setValue = async (element: Element, value: string) => {
    const prototype = element.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : element.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
    const propsKey = Object.keys(element).find((key) => key.startsWith('__reactProps$'));
    const props = propsKey ? (element as unknown as Record<string, { onChange?: (event: { target: Element }) => void }>)[propsKey] : undefined;
    assert.ok(props?.onChange, `React onChange handler for ${element.tagName}`);
    await act(async () => { props!.onChange!({ target: element }); });
  };
  const setConfirm = (value: boolean) => { confirmResult = value; };
  const modelTrigger = () => dom.window.document.querySelector<HTMLButtonElement>('.multica-model-trigger');
  const selectModel = async (value: string) => {
    const trigger = modelTrigger();
    assert.ok(trigger, 'ModelPicker trigger exists');
    await click(trigger);
    const option = Array.from(dom.window.document.querySelectorAll('[data-model-id]')).find((item) => item.getAttribute('data-model-id') === value);
    assert.ok(option, `model option ${value} exists`);
    await click(option);
  };
  return { dom, calls, agents, runtimes, squads, failures, waitFor, click, button, field, setValue, setConfirm, modelTrigger, selectModel };
}

test('real Client creates and edits Agents with dirty-close, runtime reset, argument filtering and masked secrets', async (t) => {
  const fixture = await createHarness(t);
  const { dom, calls, agents, runtimes, waitFor, click, button, field, setValue, setConfirm } = fixture;
  await waitFor(() => Boolean(button('New agent')), 'Agents page');
  await click(button('New agent')!);
  await setValue(field('Name')!, 'Reviewer');
  await waitFor(() => (button('Save') as HTMLButtonElement | undefined)?.disabled === false, 'name state update');
  assert.ok(dom.window.document.querySelector('.multica-team-split'));
  await click(button('Cancel')!);
  assert.ok(field('Name'));
  await click(button('Discard changes')!);
  await waitFor(() => Boolean(button('New agent')), 'dirty close return');

  await click(button('New agent')!);
  await setValue(field('Name')!, 'Reviewer');
  await setValue(field('Instructions')!, 'Review and test');
  await setValue(field('Runtime')!, runtimes[1]!.id);
  await fixture.selectModel('codex-test');
  await setValue(field('Reasoning effort')!, 'high');
  await setValue(field('Custom arguments')!, '--output-format\njson\n--verbose');
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.create'), 'agent.create');
  const created = calls.find((call) => call.action === 'agent.create')!;
  assert.equal(created.payload.runtimeId, runtimes[1]!.id);
  assert.equal(created.payload.model, 'codex-test');
  assert.equal(created.payload.reasoningEffort, 'high');
  assert.deepEqual(created.payload.customArgs, ['--output-format', 'json', '--verbose']);
  assert.equal(agents.at(-1)?.instructions, 'Review and test');
  assert.match(dom.window.document.body.textContent ?? '', /Managed protocol arguments filtered: --output-format/);

  await click(button('Edit')!);
  assert.match(fixture.modelTrigger()?.textContent ?? '', /codex-test/);
  await setValue(field('Runtime')!, runtimes[0]!.id);
  assert.doesNotMatch(fixture.modelTrigger()?.textContent ?? '', /codex-test|sonnet-test/);
  await setValue(field('Add or update environment')!, 'NEW_SECRET=secret-value');
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.update'), 'agent.update');
  await waitFor(() => calls.some((call) => call.action === 'agent.environment.set'), 'agent.environment.set');
  assert.equal(calls.find((call) => call.action === 'agent.update')?.payload.model, null);
  assert.equal(calls.find((call) => call.action === 'agent.update')?.payload.reasoningEffort, null);
  assert.equal(dom.window.document.body.textContent?.includes('secret-value'), false);
  await click(button('Edit')!);
  assert.match(dom.window.document.body.textContent ?? '', /NEW_SECRET=••••••••/);
  assert.equal(dom.window.document.body.textContent?.includes('secret-value'), false);
});

test('real Client defaults new Agents to the auto workdir strategy and echoes the saved choice', async (t) => {
  const fixture = await createHarness(t);
  const { dom, calls, waitFor, click, button, field, setValue } = fixture;
  const strategy = () => field('Working directory policy') as HTMLSelectElement;
  await waitFor(() => Boolean(button('New agent')), 'Agents page');
  await click(button('New agent')!);
  assert.equal(strategy().value, 'auto');
  assert.match(dom.window.document.body.textContent ?? '', /every run needs confirmation and nothing is backed up/);
  await setValue(field('Name')!, 'Auto agent');
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.create'), 'agent.create');
  assert.equal(calls.find((call) => call.action === 'agent.create')?.payload.workdirMode, 'auto');
  await waitFor(() => Boolean(button('Edit')), 'detail page');
  assert.match(dom.window.document.body.textContent ?? '', /Auto \(Git worktree, otherwise in place with confirmation\)/);

  await click(button('Edit')!);
  assert.equal(strategy().value, 'auto');
  await setValue(strategy(), 'in_place');
  assert.doesNotMatch(dom.window.document.body.textContent ?? '', /nothing is backed up/);
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.update'), 'agent.update');
  assert.equal(calls.find((call) => call.action === 'agent.update')?.payload.workdirMode, 'in_place');
  await waitFor(() => Boolean(button('Edit')), 'detail page after update');
  await click(button('Edit')!);
  assert.equal(strategy().value, 'in_place');
});

test('real Client shows three Runtimes, installation help, local-only Members and Agent lifecycle actions', async (t) => {
  const fixture = await createHarness(t);
  const { dom, calls, waitFor, click, button } = fixture;
  await waitFor(() => Boolean(button('Runtimes')), 'Team tabs');
  await click(button('Runtimes')!);
  await waitFor(() => dom.window.document.body.textContent?.includes('Synthetic Mac') === true, 'Runtime list');
  assert.ok(Array.from(dom.window.document.querySelectorAll('.multica-team-list-row')).some((row) => row.textContent?.includes('Claude Code')));
  assert.ok(Array.from(dom.window.document.querySelectorAll('.multica-team-list-row')).some((row) => row.textContent?.includes('Codex')));
  const antigravity = Array.from(dom.window.document.querySelectorAll('.multica-team-list-row')).find((row) => row.textContent?.includes('Antigravity'))!;
  await click(antigravity);
  assert.match(dom.window.document.body.textContent ?? '', /Installation help/);
  await click(button('Probe again')!);
  await waitFor(() => calls.some((call) => call.action === 'runtime.probe'), 'runtime.probe');

  await click(button('Members')!);
  await waitFor(() => dom.window.document.body.textContent?.includes('Local single-user mode') === true, 'Members page');
  assert.match(dom.window.document.body.textContent ?? '', /Local User/);
  assert.equal(dom.window.document.body.textContent?.includes('Invite'), false);

  await click(button('Agents')!);
  const menu = () => dom.window.document.querySelector<HTMLButtonElement>('.multica-team-detail [aria-label="More actions"]');
  await waitFor(() => Boolean(menu()), 'Agent detail');
  await click(menu()!);
  await click(button('Duplicate')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.copy'), 'agent.copy');
  await click(menu()!);
  await waitFor(() => Boolean(button('Archive') && !(button('Archive') as HTMLButtonElement).disabled), 'archive item enabled');
  await click(button('Archive')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('[role="dialog"]')), 'archive confirmation');
  await click(Array.from(dom.window.document.querySelectorAll('[role="dialog"] button')).find((item) => item.textContent?.trim() === 'Archive')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.archive'), 'agent.archive');
});


test('real Client creates, edits and archives a Squad with an explicit leader and members', async (t) => {
  const fixture = await createHarness(t);
  const { agents, runtimes, calls, dom, waitFor, click, button, field, setValue } = fixture;
  agents.push({ ...agents[0]!, id: crypto.randomUUID(), name: 'Reviewer', runtimeId: runtimes[1]!.id, runtimeStatus: 'offline', environment: { configured: false, keys: [], persistent: false } });
  agents.push({ ...agents[0]!, id: crypto.randomUUID(), name: 'Debugger', runtimeId: runtimes[0]!.id, environment: { configured: false, keys: [], persistent: false } });
  await waitFor(() => Boolean(button('Squads')), 'Squad tab');
  await click(button('Squads')!);
  await waitFor(() => (button('New squad') as HTMLButtonElement | undefined)?.disabled === false, 'Squad agents loaded');
  await click(button('New squad')!);
  assert.ok(dom.window.document.querySelector('[role="dialog"]'));
  await setValue(field('Name')!, 'Delivery');
  await setValue(field('Leader')!, agents[1]!.id);
  await click(dom.window.document.querySelector('.multica-multi-trigger')!);
  assert.equal(dom.window.document.querySelectorAll('[role="option"]').length, 3);
  await click(dom.window.document.querySelector('[data-value="' + agents[2]!.id + '"]')!);
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'squad.create'), 'squad.create');
  const created = calls.find((call) => call.action === 'squad.create')!;
  assert.equal(created.payload.leaderAgentId, agents[1]!.id);
  assert.deepEqual(new Set(created.payload.memberIds as string[]), new Set(agents.map((agent) => agent.id)));
  assert.match(dom.window.document.body.textContent ?? '', /leader is unavailable/);
  assert.match(dom.window.document.body.textContent ?? '', /Debugger/);

  await click(button('Edit')!);
  await setValue(field('Name')!, 'Delivery team');
  await click(dom.window.document.querySelector('.multica-multi-trigger')!);
  await click(dom.window.document.querySelector('[data-value="' + agents[2]!.id + '"]')!);
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'squad.update'), 'squad.update');
  const updated = calls.find((call) => call.action === 'squad.update')!;
  assert.deepEqual(new Set(updated.payload.memberIds as string[]), new Set([agents[0]!.id, agents[1]!.id]));
  await click(dom.window.document.querySelector('.multica-team-detail [aria-label="More actions"]')!);
  await click(button('Archive')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('[role="dialog"]')), 'squad archive confirmation');
  await click(Array.from(dom.window.document.querySelectorAll('[role="dialog"] button')).find((item) => item.textContent?.trim() === 'Archive')!);
  await waitFor(() => calls.some((call) => call.action === 'squad.archive'), 'squad.archive');
});

test('Chinese Team form localizes labels and keeps model IDs unchanged', async (t) => {
  const fixture = await createHarness(t, 'zh-CN');
  const { dom, button, field, setValue, click, waitFor } = fixture;
  await waitFor(() => Boolean(button('新建智能体')), 'Chinese New agent');
  assert.equal(button('New agent'), undefined);
  await click(button('新建智能体')!);
  await setValue(field('名称')!, '中文智能体');
  await setValue(field('指令')!, '执行任务');
  await fixture.selectModel('sonnet-test');
  assert.match(fixture.modelTrigger()?.textContent ?? '', /sonnet-test/);
  assert.match(dom.window.document.body.textContent ?? '', /运行时与模型/);
  assert.doesNotMatch(dom.window.document.body.textContent ?? '', /Runtime & model|New agent|Search agents/);
});


test('Agent save errors preserve dirty input and do not expose environment secrets', async (t) => {
  const fixture = await createHarness(t);
  const { dom, calls, waitFor, click, button, field, setValue } = fixture;
  await waitFor(() => Boolean(button('New agent')), 'Agents page');
  await click(button('New agent')!);
  await setValue(field('Name')!, 'Reviewer');
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.create'), 'initial create');
  await click(button('Edit')!);
  await setValue(field('Name')!, 'Builder');
  await setValue(field('Add or update environment')!, 'NEW_SECRET=secret-value');
  await click(button('Save')!);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"] .multica-notice') !== null, 'save error');
  assert.ok(field('Name'));
  assert.equal((field('Name') as HTMLInputElement).value, 'Builder');
  assert.equal((field('Add or update environment') as HTMLTextAreaElement).value, 'NEW_SECRET=secret-value');
  assert.equal(dom.window.document.querySelector('[role="dialog"] .multica-notice')?.textContent?.includes('secret-value'), false);
  assert.equal(calls.some((call) => call.action === 'agent.environment.set'), false);

  await setValue(field('Name')!, 'Unique reviewer');
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.update'), 'successful retry');
  assert.equal(calls.some((call) => call.action === 'agent.environment.set'), true);
  assert.equal(dom.window.document.body.textContent?.includes('secret-value'), false);
});


test('Members shows real local setup guidance and navigates without remote installation', async (t) => {
  const fixture = await createHarness(t);
  const { dom, calls, waitFor, click, button } = fixture;
  await waitFor(() => Boolean(button('Members')), 'Team tabs');
  await click(button('Members')!);
  await waitFor(() => dom.window.document.body.textContent?.includes('Local runtime setup') === true, 'local guide');
  assert.match(dom.window.document.body.textContent ?? '', /other machines/i);
  assert.match(dom.window.document.body.textContent ?? '', /This version cannot register or connect runtimes/);
  const guideButtons = Array.from(dom.window.document.querySelectorAll('.multica-member-guide button'));
  assert.equal(guideButtons.length, 2);
  await click(guideButtons[0]!);
  await waitFor(() => dom.window.localStorage.getItem('multica.team-section.v1') === 'runtimes', 'runtime navigation');
  await click(button('Members')!);
  const agentsGuide = Array.from(dom.window.document.querySelectorAll('.multica-member-guide button')).find((item) => item.textContent?.trim() === 'Agents')!;
  await click(agentsGuide);
  await waitFor(() => dom.window.localStorage.getItem('multica.team-section.v1') === 'agents', 'agent navigation');
  assert.equal(calls.some((call) => call.action === 'runtime.installProfile'), false);
});


function addSquad(fixture: Awaited<ReturnType<typeof createHarness>>) {
  const agent = fixture.agents[0]!;
  const squad: SquadView = {
    id: crypto.randomUUID(), workspaceId: agent.workspaceId, name: 'Delivery', leaderAgentId: agent.id, memberIds: [agent.id],
    members: [{ id: agent.id, name: agent.name, archivedAt: null, runtimeStatus: 'online', leader: true }],
    archivedAt: null, leaderAvailable: true, leaderUnavailableReason: null,
  };
  fixture.squads.push(squad);
  return squad;
}

test('TEST-33a discarding a Squad edit resets the editing session', async (t) => {
  const fixture = await createHarness(t);
  const { dom, waitFor, click, button, field, setValue } = fixture;
  addSquad(fixture);
  await waitFor(() => Boolean(button('Squads')), 'Squad tab');
  await click(button('Squads')!);
  await waitFor(() => Boolean(button('Edit')), 'Squad detail');
  await click(button('Edit')!);
  await setValue(field('Name')!, 'Dirty value');
  await click(button('Cancel')!);
  await click(button('Discard changes')!);
  await click(button('Edit')!);
  assert.equal((field('Name') as HTMLInputElement).value, 'Delivery');
  assert.equal(button('Discard changes'), undefined);
  assert.equal(dom.window.document.querySelectorAll('[role="dialog"]').length, 1);
});

test('TEST-33b archive failure stays visible inside the confirmation Modal', async (t) => {
  const fixture = await createHarness(t);
  const { dom, failures, waitFor, click, button } = fixture;
  addSquad(fixture);
  failures.squadArchive = true;
  await waitFor(() => Boolean(button('Squads')), 'Squad tab');
  await click(button('Squads')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-team-detail [aria-label="More actions"]')), 'Squad detail');
  await click(dom.window.document.querySelector('.multica-team-detail [aria-label="More actions"]')!);
  await click(button('Archive')!);
  const dialog = document.querySelector('[role="dialog"]')!;
  await click([...dialog.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'Archive')!);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"] [role="alert"]') !== null, 'archive error inside dialog');
  assert.equal(document.querySelectorAll('[role="dialog"] [role="alert"]').length, 1, 'archive failure is rendered once inside the dialog');
});

test('TEST-33c an archived leader cannot be submitted', async (t) => {
  const fixture = await createHarness(t);
  const { agents, waitFor, click, button } = fixture;
  addSquad(fixture);
  agents[0]!.archivedAt = new Date().toISOString();
  await waitFor(() => Boolean(button('Squads')), 'Squad tab');
  await click(button('Squads')!);
  await waitFor(() => Boolean(button('Edit')), 'Squad detail');
  await click(button('Edit')!);
  assert.equal((button('Save') as HTMLButtonElement).disabled, true);
});

test('TEST-33d Agent list failure is visible and blocks Squad creation', async (t) => {
  const fixture = await createHarness(t, 'en', { failAgents: true });
  const { dom, waitFor, click, button } = fixture;
  await waitFor(() => Boolean(button('Squads')), 'Squad tab');
  await click(button('Squads')!);
  await waitFor(() => dom.window.document.querySelector('.multica-team-page [role="alert"]') !== null, 'agent list error');
  assert.equal((button('New squad') as HTMLButtonElement).disabled, true);
});

test('TEST-33e persist honors existing process-only config and toggle-only saves', async (t) => {
  const fixture = await createHarness(t);
  const { agents, calls, waitFor, click, button, field } = fixture;
  agents[0]!.environment.persistent = false;
  await waitFor(() => Boolean(button('Edit')), 'Agent detail');
  await click(button('Edit')!);
  const persist = field('Persist new environment values') as HTMLInputElement;
  assert.equal(persist.checked, false);
  await click(persist);
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.update'), 'agent.update');
  const environment = calls.find((call) => call.action === 'agent.environment.set');
  assert.ok(environment, 'toggle-only save submits environment settings');
  assert.equal(environment.payload.persist, true);
});

test('TEST-33f stale reasoning effort is cleared before saving', async (t) => {
  const fixture = await createHarness(t);
  const { agents, calls, waitFor, click, button } = fixture;
  agents[0]!.reasoningEffort = 'max';
  await waitFor(() => Boolean(button('Edit')), 'Agent detail');
  await click(button('Edit')!);
  await click(button('Save')!);
  await waitFor(() => calls.some((call) => call.action === 'agent.update'), 'agent.update');
  assert.equal(calls.find((call) => call.action === 'agent.update')?.payload.reasoningEffort, null);
});

test('TEST-33g team list rows retain native button semantics', async (t) => {
  const fixture = await createHarness(t);
  const { dom, waitFor, button } = fixture;
  await waitFor(() => Boolean(button('New agent')), 'Agents page');
  for (const row of document.querySelectorAll('.multica-team-list-row')) {
    assert.equal(row.tagName, 'BUTTON');
    assert.notEqual(row.getAttribute('role'), 'listitem');
    assert.ok(row.hasAttribute('aria-pressed'));
  }
});

test('Team master-detail narrow state preserves selection, single h1 hierarchy and member scroll wrapper', async (t) => {
  const fixture = await createHarness(t);
  const { dom, click, button, waitFor } = fixture;
  await waitFor(() => Boolean(button('New agent')), 'Agents page');
  assert.equal(dom.window.document.querySelectorAll('h1').length, 1, 'Team page header has one h1');
  assert.ok(dom.window.document.querySelector('.multica-team-detail h2'));
  const split = dom.window.document.querySelector('.multica-team-split')!;
  assert.equal(split.getAttribute('data-detail-open'), 'false');
  const rows = [...dom.window.document.querySelectorAll<HTMLButtonElement>('.multica-team-list-row')];
  assert.ok(rows.length >= 1);
  await click(rows[0]!);
  assert.equal(split.getAttribute('data-detail-open'), 'true');
  const back = dom.window.document.querySelector('.multica-team-mobile-back') as HTMLButtonElement;
  assert.ok(back);
  await click(back);
  assert.equal(split.getAttribute('data-detail-open'), 'false');
  assert.equal(rows[0]!.getAttribute('aria-pressed'), 'true', 'selection survives returning to list');

  await click(button('Members')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-member-scroll .multica-member-list')), 'members scroll wrapper');
  const css = readClientStyles();
  assert.match(css, /\.multica-member-scroll\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto/);  const attribution = dom.window.document.querySelector('.multica-member-list .multica-attribution');
  assert.ok(attribution, 'members page shows the upstream attribution line');
  assert.match(attribution.textContent ?? '', /Multica · © 2025–2026 Index Labs \(Hong Kong\) Limited/);
});

test('TEST-33h leader unavailability reason is localized', async (t) => {
  const fixture = await createHarness(t, 'zh-CN');
  const { dom, waitFor, click, button } = fixture;
  const squad = addSquad(fixture);
  squad.leaderAvailable = false;
  squad.leaderUnavailableReason = 'runtime_unavailable';
  await waitFor(() => Boolean(button('小队')), 'Squad tab');
  await click(button('小队')!);
  await waitFor(() => dom.window.document.querySelector('.multica-team-detail .multica-banner-warning') !== null, 'leader unavailable detail');
  assert.doesNotMatch(dom.window.document.querySelector('.multica-team-detail .multica-banner-warning')?.textContent ?? '', /runtime_unavailable/);
  assert.match(dom.window.document.querySelector('.multica-team-detail .multica-banner-warning')?.textContent ?? '', /运行时不可用/);
});

test('team detail prioritizes chat, summarizes runs with readable sources and localizes list identifiers', async (t) => {
  const now = new Date().toISOString();
  const longOutput = 'First line of a long agent answer\nSecond line\nThird line\nFourth line';
  const fixture = await createHarness(t, 'en', { runs: [
    { id: crypto.randomUUID(), issueId: null, status: 'completed', createdAt: now, output: longOutput, error: null, triggerType: 'chat', issueIdentifier: null },
    { id: crypto.randomUUID(), issueId: crypto.randomUUID(), status: 'failed', createdAt: now, output: null, error: 'boom', triggerType: 'assigned', issueIdentifier: 'MUL-42' },
  ] });
  const { dom, waitFor, click, button } = fixture;
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-chat-panel')), 'agent chat panel');
  const detail = dom.window.document.querySelector('.multica-team-detail')!;
  const chat = detail.querySelector('.multica-chat-panel')!;
  // 走真实的 lib 产物：按需加载的 SimpleChat 能在插件包内注册并渲染。
  await waitFor(() => Boolean(chatTextarea(chat)), 'bundled SimpleChat composer');
  const firstSection = detail.querySelector('.multica-team-section')!;
  assert.ok(chat.compareDocumentPosition(firstSection) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'chat panel comes before configuration sections');
  await waitFor(() => detail.querySelectorAll('.multica-run-summary-list li').length >= 2, 'agent run rows');
  const rows = [...detail.querySelectorAll('.multica-run-summary-list li')];
  const texts = rows.map((row) => row.textContent ?? '');
  assert.ok(texts.some((text) => text.includes('Direct chat') && !/[0-9a-f]{8}-[0-9a-f]{4}/i.test(text)), `chat run source is readable: ${texts}`);
  assert.ok(texts.some((text) => text.includes('MUL-42') && !text.includes('—')), `issue run shows its identifier: ${texts}`);
  for (const row of rows) assert.ok(row.querySelector('.multica-run-summary-text'), 'run summary uses the clamped text class');
  const css = readClientStyles();
  assert.match(css, /\.multica-run-summary-text\s*\{[^}]*-webkit-line-clamp:\s*2/);
  assert.match(css, /\.multica-team-list-tools\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  const agentRow = dom.window.document.querySelector('.multica-team-list-row')!;
  assert.match(agentRow.textContent ?? '', /Claude Code/, 'agent list shows the provider display name');
  assert.ok(!/\bclaude\b/.test(agentRow.textContent ?? ''), 'agent list does not expose the internal provider id');

  const leader = fixture.agents[0]!;
  fixture.squads.push({ id: crypto.randomUUID(), workspaceId: fixture.runtimes[0]!.workspaceId, name: 'Alpha squad', leaderAgentId: leader.id, memberIds: [leader.id],
    members: [{ id: leader.id, name: leader.name, archivedAt: null, runtimeStatus: 'online', leader: true }], archivedAt: null, leaderAvailable: true, leaderUnavailableReason: null });
  await click(button('Squads')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-team-detail .multica-run-summary-list')), 'squad members');
  const squadDetail = dom.window.document.querySelector('.multica-team-detail')!.textContent ?? '';
  assert.match(squadDetail, /Claude Code · sonnet-test/, 'squad member shows runtime and model');
  assert.ok(!squadDetail.includes(leader.id), 'squad member list hides the raw agent UUID');
  assert.match(squadDetail, /The leader uses the default permission mode/, 'default-permission leaders show the delegation limit');
  fixture.agents[0]!.permissionMode = 'isolated-autonomous';
  await click(button('Runtimes')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-runtime-chat-section')), 'runtime view');
  await click(button('Squads')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-team-detail .multica-run-summary-list')), 'squad view again');
  await waitFor(() => !(dom.window.document.querySelector('.multica-team-detail')!.textContent ?? '').includes('The leader uses the default permission mode'), 'autonomous leader hides the notice');

  await click(button('Runtimes')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-runtime-chat-section')), 'runtime chat section');
  const runtimeDetail = dom.window.document.querySelector('.multica-team-detail')!;
  const sections = [...runtimeDetail.querySelectorAll('.multica-team-section')];
  assert.ok(sections.findIndex((section) => section.classList.contains('multica-runtime-chat-section')) < sections.findIndex((section) => section.textContent?.includes('Structured events')), 'bound agents and chat come before protocol capabilities');
});
