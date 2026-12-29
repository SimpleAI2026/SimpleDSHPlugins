import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../../scripts/build.mjs';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The built workbench in JSDOM against an in-memory Host. */
export async function createHarness(t: TestContext, seed: { storage?: Record<string, string> } = {}) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.area.v1', 'issues');
  dom.window.localStorage.setItem('multica.locale.v1', 'en');
  for (const [key, value] of Object.entries(seed.storage ?? {})) dom.window.localStorage.setItem(key, value);
  const workspaceId = crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const runtimeId = crypto.randomUUID();
  const now = new Date().toISOString();
  const issues: any[] = [];
  const runs: any[] = [];
  const dispatchPayloads: any[] = [];
  const retryPayloads: any[] = [];
  const outbox: any[] = [];
  /** What a Host change announces; the workbench refetches what the type affects. */
  const emit = (type: string) => { outbox.push({ seq: outbox.length + 1, workspaceId, type, entityId: workspaceId, entityVersion: null, occurredAt: new Date().toISOString() }); };
  const calls: Array<{ action: string; payload: any; requestId: string }> = [];
  const controls: any = { createOutcome: 'queued', manualOutcome: 'coalesced', failRelation: false, failSubscribe: false, listTotal: null, nextCursor: null, activity: [] };
  const success = (result: unknown) => ({ ok: true, status: 200, json: async () => ({ ok: true, result }) });
  function addRun(issue: any, triggerType: string, prompt: string) {
    const run = {
      id: crypto.randomUUID(), workspaceId, issueId: issue.id, agentId, runtimeId, status: 'queued', triggerType,
      attempt: 1, retryOf: null, providerSessionId: null, failureReason: null, createdAt: now, updatedAt: now, completedAt: null,
      workdirPath: '/tmp/multica-ui', branch: 'multica/test', permissionMode: 'isolated-autonomous', continuity: 'new', output: null, error: null,
      usage: {}, revision: 1, startedAt: null, model: 'sonnet-test', reasoningEffort: null, effectiveModel: null, effectiveReasoningEffort: null,
      modelSnapshotSource: 'agent', prompt, workdirMode: 'worktree', authorizedAt: now,
    };
    runs.unshift(run);
    return { status: 'queued', runId: run.id, run };
  }
  const fetch = async (_input: unknown, init?: { body?: string }) => {
    const { action, payload = {}, requestId } = JSON.parse(init?.body ?? '{}');
    calls.push({ action, payload, requestId });
    const failure = (code: string) => ({ ok: true, status: 200, json: async () => ({ ok: false, error: { code, message: code, retryable: true } }) });
    if (action === 'workspace.list') return success({ workspaces: [{ id: workspaceId, name: 'Multica' }], currentWorkspaceId: workspaceId, member: { id: ownerId, name: 'Owner', role: 'owner' }, locale: 'en' });
    if (action === 'inbox.count') return success({ unread: 0 });
    if (action === 'inbox.list') return success({ items: controls.inbox ?? [], total: (controls.inbox ?? []).length, nextCursor: null });
    if (action === 'runtime.list') return success([{ id: runtimeId, status: 'online', provider: 'claude', machineName: 'Test machine', machineId: 'm', cliVersion: '1.0', executablePath: '/fake/claude', models: [], modelError: null, queuedRuns: 0, activeRuns: 0, workload: 'idle',
      capabilities: { steering: controls.steering === true, structuredEvents: true, resume: true, interrupt: true, modelCatalog: false } }]);
    if (action === 'assignee.list') return success([{ id: ownerId, name: 'Owner', type: 'member' }, { id: agentId, name: 'Builder', type: 'agent' }]);
    if (action === 'issue.list') {
      const groupOf = (issue: any) => issue.status === 'in_review' || issue.status === 'blocked' ? 'needs_you'
        : runs.some((run) => run.issueId === issue.id && ['queued', 'dispatched', 'running'].includes(run.status)) ? 'active'
          : issue.status === 'done' || issue.status === 'cancelled' ? 'closed' : 'other';
      const order = ['needs_you', 'active', 'other', 'closed'];
      const query = String(payload.query ?? '').toLowerCase();
      const matching = issues.filter((issue) => !query || `${issue.identifier} ${issue.title}`.toLowerCase().includes(query));
      const items = matching.map((issue) => {
        const run = runs.find((item) => item.issueId === issue.id);
        return { ...issue, latestRun: run ? { id: run.id, status: run.status, createdAt: now, updatedAt: now, startedAt: run.startedAt, activity: run.activity, changes: run.changes } : null, ...(payload.sort === 'attention' ? { attentionGroup: groupOf(issue) } : {}) };
      });
      if (payload.sort === 'attention') items.sort((a, b) => order.indexOf(a.attentionGroup!) - order.indexOf(b.attentionGroup!));
      const groups = Object.fromEntries(order.map((group) => [group, issues.filter((issue) => groupOf(issue) === group).length + (controls.unloaded?.[group] ?? 0)]));
      return success({ items, total: controls.listTotal ?? matching.length, nextCursor: controls.nextCursor, ...(payload.sort === 'attention' ? { groups } : {}) });
    }
    if (action === 'agent.list') return success([{ id: agentId, name: 'Builder', runtimeId, archivedAt: null, description: '', instructions: '', customArgs: [], maxConcurrentTasks: 2, workdirMode: 'auto', workdirPath: null, permissionMode: 'default', runtimeStatus: 'online', workload: 'idle', queuedRuns: 0, activeRuns: 0, model: null, reasoningEffort: null, environment: { configured: false, keys: [], persistent: true } }, ...(controls.extraAgents ?? [])]);
    if (action === 'chat.threads') return success({ threads: [] });
    if (action === 'chat.history') return success({ conversationId: payload.conversationId, runs: [], eventsByRun: {} });
    if (action === 'workdir.list') return success({ items: controls.workdirs ?? [] });
    if (action === 'workdir.remove') {
      if (controls.removeFailure) return failure(controls.removeFailure);
      controls.workdirs = controls.workdirs.filter((item: any) => item.path !== payload.path);
      return success({ removed: true });
    }
    if (action === 'squad.list') return success(controls.squads ?? []);
    if (action === 'member.list') return success([]);
    if (action === 'issue.comment') return success({ comment: { id: crypto.randomUUID() }, runOutcomes: payload.wakeAssignee || payload.mentions?.length ? [{ agentId, outcome: controls.wakeOutcome ?? { status: 'queued', runId: crypto.randomUUID() } }] : [] });
    if (action === 'issue.wake') {
      if (!payload.authorized) return success({ status: 'blocked', reason: 'permission_confirmation_required' });
      if (controls.wakeNeedsBoth && !payload.inPlaceAuthorized) return success({ status: 'blocked', reason: 'in_place_confirmation_required' });
      return success({ status: 'queued', runId: crypto.randomUUID() });
    }
    if (action === 'issue.get') return success(structuredClone(issues.find((issue) => issue.id === payload.id)));
    if (action === 'issue.create') {
      const number = issues.length + 1;
      const issue = {
        id: crypto.randomUUID(), workspaceId, number, identifier: `MUL-${number}`, title: payload.title, description: payload.description,
        status: payload.status, priority: payload.priority, assigneeType: payload.assigneeType, assigneeId: payload.assigneeId,
        creatorType: 'member', creatorId: ownerId, parentIssueId: payload.parentIssueId ?? null, projectId: payload.projectId ?? null,
        revision: 1, createdAt: now, updatedAt: now, position: number, stage: null, labelIds: [], blockedCount: 0, blockedBy: [], subscriberIds: [ownerId], subIssueCount: 0, completedSubIssueCount: 0,
      };
      issues.push(issue);
      const assigned = issue.assigneeType === 'agent' && issue.assigneeId;
      const runOutcome = assigned && controls.createOutcome === 'queued' ? addRun(issue, 'assigned', `${issue.title}\n\n${issue.description ?? ''}`) : assigned && controls.createOutcome === 'permission' ? { status: 'blocked', reason: 'permission_confirmation_required' } : null;
      return success({ issue: structuredClone(issue), runOutcome });
    }
    if (action === 'issue.update') {
      const issue = issues.find((item) => item.id === payload.id);
      Object.assign(issue, payload, { revision: issue.revision + 1, updatedAt: now });
      const assigned = issue.assigneeType === 'agent' && issue.assigneeId;
      const active = runs.find((run) => run.issueId === issue.id && ['queued', 'dispatched', 'running'].includes(run.status));
      const runOutcome = assigned && active ? { status: 'coalesced', runId: active.id } : assigned ? addRun(issue, 'assigned', `${issue.title}\n\n${issue.description ?? ''}`) : null;
      return success({ issue: structuredClone(issue), runOutcome });
    }
    // A real Host answers with fresh objects, so a change is only visible after a refetch.
    if (action === 'run.list') return success(structuredClone(runs.filter((run) => (!payload.issueId || run.issueId === payload.issueId) && (!payload.active || ['queued', 'dispatched', 'running'].includes(run.status)))));
    if (action === 'run.dispatch') {
      dispatchPayloads.push(payload);
      if (controls.manualOutcome === 'permission') return success({ status: 'blocked', reason: 'permission_confirmation_required' });
      const issue = issues.find((item) => item.id === payload.issueId);
      const active = runs.find((run) => run.issueId === issue.id && ['queued', 'dispatched', 'running'].includes(run.status));
      if (active) return success({ status: 'coalesced', runId: active.id, run: active });
      return success(addRun(issue, 'manual', payload.prompt));
    }
    if (action === 'run.events') return success([]);
    if (action === 'run.changes') return success({ available: true, baseCommit: 'abc', branch: 'multica/test', path: '/tmp/multica-ui', omittedFiles: 0, incomplete: false, totals: { files: 2, additions: 3, deletions: 1 }, files: [
      { path: 'src/export.ts', status: 'modified', additions: 2, deletions: 1, binary: false },
      { path: 'docs/notes.md', status: 'untracked', additions: 1, deletions: 0, binary: false },
    ] });
    if (action === 'run.changes.file') return success({ path: payload.path, truncated: false, binary: false, diff: payload.path === 'src/export.ts' ? '@@ -1,2 +1,3 @@\n keep\n-old row\n+new row\n+return row;' : '@@ -0,0 +1 @@\n+# Notes' });
    if (action === 'issue.requestChanges') {
      if (controls.reviewFailures > 0) { controls.reviewFailures -= 1; return failure('host_unavailable'); }
      if (controls.reviewNeedsBoth && !payload.inPlaceAuthorized) return success({ status: 'blocked', reason: 'in_place_confirmation_required' });
      if (controls.reviewNeedsBoth && !payload.authorized) return success({ status: 'blocked', reason: 'permission_confirmation_required' });
      if (controls.reviewBlocked && !payload.authorized) return success({ status: 'blocked', reason: controls.reviewBlocked });
      issues.find((issue) => issue.id === payload.issueId).status = 'in_progress';
      return success({ status: 'queued', runId: crypto.randomUUID(), continuity: controls.continuity ?? 'resumed' });
    }
    if (action === 'run.steer') {
      if (payload.mode === 'steer') return success({ accepted: controls.steerAccepted === true, queuedRunId: controls.steerAccepted ? undefined : crypto.randomUUID() });
      const source = runs.find((run) => run.id === payload.id);
      runs.unshift({ ...source, id: crypto.randomUUID(), status: 'queued', triggerType: 'follow_up', retryOf: source.id, prompt: payload.guidance, failureReason: null, createdAt: new Date().toISOString(), startedAt: null, completedAt: null });
      return success({ accepted: false, queuedRunId: runs[0].id });
    }
    if (action === 'run.cancel') { const run = runs.find((item) => item.id === payload.id); run.status = 'cancelled'; return success({ run, unchanged: false }); }
    if (action === 'run.retry') { retryPayloads.push(payload); return success(runs[0]); }
    if (action === 'attachment.create') { controls.uploads = (controls.uploads ?? 0) + 1; return success({}); }
    if (action === 'issue.relation.add' && controls.failRelation) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'relation_failed', message: 'Synthetic relation failure', retryable: true } }) };
    if (action === 'issue.subscribe' && controls.failSubscribe) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'subscription_failed', message: 'Synthetic subscription failure', retryable: true } }) };
    if (action === 'issue.activity') return success(controls.activity);
    if (action === 'project.list' || action === 'attachment.list' || action === 'label.list') return success([]);
    if (action === 'events.pull') {
      const fresh = outbox.filter((event) => event.seq > payload.afterSeq);
      return success({ events: fresh, nextSeq: outbox.length, reset: false, hasMore: false, pollMs: 250, hiddenPollMs: 250 });
    }
    return success({});
  };
  const artifacts = await buildArtifacts({ write: false });
  let factory: any;
  (dom.window as unknown as Record<string, unknown>).__ModuleLoader__ = { load: (registration: { factory: unknown }) => { factory = registration.factory; } };
  new Script(artifacts.clientCode).runInContext(createContext({ window: dom.window, document: dom.window.document, console, fetch, crypto, setTimeout, clearTimeout, setInterval, clearInterval, AbortController, btoa }));
  const disposers: Array<(() => void) | void> = [];
  let main: any;
  factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
    if (id === 'react-dom') return require('react-dom');
    if (id === 'react-dom/client') return require('react-dom/client');
    throw new Error(id);
  }).apply({
    slots: { inject: (_name: string, setup: () => unknown) => { disposers.push(setup() as () => void); }, register: (registration: { name: string }, component: unknown) => { if (registration.name === 'main') main = component; return () => {}; } },
    get: () => undefined,
    effect: (setup: () => (() => void) | void) => { disposers.push(setup()); },
  } as unknown as Context);
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const dispose of disposers) dispose?.();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => { root.render(React.createElement(main)); });
  const waitFor = async (predicate: () => boolean, label = 'condition') => {
    for (let attempt = 0; attempt < 250; attempt += 1) { if (predicate()) return; await act(async () => { await delay(20); }); }
    assert.ok(predicate(), `Timed out: ${label}; body=${dom.window.document.body.textContent}`);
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
    const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
    await act(async () => { (element as unknown as Record<string, { onChange: (event: { target: Element }) => void }>)[key!]!.onChange({ target: element }); });
  };
  const createIssue = async (title: string, assigned: boolean, createAnother = false) => {
    await click(button('New issue')!);
    await setValue(field('Title')!, title);
    await setValue(field('Description')!, `${title} description`);
    if (assigned) await setValue(field('Assign to')!, `agent:${agentId}`);
    if (createAnother) await click(field('Create another')!);
    await click(button('Create issue')!);
  };
  return { emit, dom, workspaceId, agentId, ownerId, issues, runs, dispatchPayloads, retryPayloads, calls, controls, waitFor, click, button, field, setValue, createIssue };
}
