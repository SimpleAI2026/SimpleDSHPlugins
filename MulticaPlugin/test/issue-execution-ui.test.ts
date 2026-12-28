import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { createContext, Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Context } from '@deepseek-ai/cordis';
import { buildArtifacts } from '../scripts/build.mjs';

const require = createRequire(import.meta.url);
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function createHarness(t: TestContext) {
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.localStorage.setItem('multica.area.v1', 'issues');
  dom.window.localStorage.setItem('multica.locale.v1', 'en');
  const workspaceId = crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const runtimeId = crypto.randomUUID();
  const now = new Date().toISOString();
  const issues: any[] = [];
  const runs: any[] = [];
  const dispatchPayloads: any[] = [];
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
    const { action, payload = {} } = JSON.parse(init?.body ?? '{}');
    if (action === 'workspace.list') return success({ workspaces: [{ id: workspaceId, name: 'Multica' }], currentWorkspaceId: workspaceId, member: { id: ownerId, name: 'Owner', role: 'owner' }, locale: 'en' });
    if (action === 'inbox.count') return success({ unread: 0 });
    if (action === 'runtime.list') return success([{ id: runtimeId, status: 'online' }]);
    if (action === 'assignee.list') return success([{ id: ownerId, name: 'Owner', type: 'member' }, { id: agentId, name: 'Builder', type: 'agent' }]);
    if (action === 'issue.list') return success({ items: issues.map((issue) => ({ ...issue, latestRun: runs.find((run) => run.issueId === issue.id) ? { id: runs.find((run) => run.issueId === issue.id).id, status: runs.find((run) => run.issueId === issue.id).status, createdAt: now, updatedAt: now } : null })), total: controls.listTotal ?? issues.length, nextCursor: controls.nextCursor });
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
    if (action === 'run.list') return success(runs.filter((run) => !payload.issueId || run.issueId === payload.issueId));
    if (action === 'run.dispatch') {
      dispatchPayloads.push(payload);
      if (controls.manualOutcome === 'permission') return success({ status: 'blocked', reason: 'permission_confirmation_required' });
      const issue = issues.find((item) => item.id === payload.issueId);
      const active = runs.find((run) => run.issueId === issue.id && ['queued', 'dispatched', 'running'].includes(run.status));
      if (active) return success({ status: 'coalesced', runId: active.id, run: active });
      return success(addRun(issue, 'manual', payload.prompt));
    }
    if (action === 'run.events') return success([]);
    if (action === 'attachment.create') { controls.uploads = (controls.uploads ?? 0) + 1; return success({}); }
    if (action === 'issue.relation.add' && controls.failRelation) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'relation_failed', message: 'Synthetic relation failure', retryable: true } }) };
    if (action === 'issue.subscribe' && controls.failSubscribe) return { ok: true, status: 200, json: async () => ({ ok: false, error: { code: 'subscription_failed', message: 'Synthetic subscription failure', retryable: true } }) };
    if (action === 'issue.activity') return success(controls.activity);
    if (action === 'project.list' || action === 'attachment.list' || action === 'label.list') return success([]);
    if (action === 'events.pull') return success({ events: [], nextSeq: 0, reset: false, hasMore: false });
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
  return { dom, workspaceId, agentId, issues, runs, dispatchPayloads, controls, waitFor, click, button, field, setValue, createIssue };
}

test('issue list uses its available panel width at the 720px threshold', async (t) => {
  const { dom, waitFor, button } = await createHarness(t);
  const document = dom.window.document;
  await waitFor(() => Boolean(button('New issue')));
  const panel = document.querySelector<HTMLElement>('.multica-issue-list-panel')!;
  for (const [width, tag] of [[719, 'UL'], [720, 'TABLE'], [721, 'TABLE']] as const) {
    panel.getBoundingClientRect = () => new dom.window.DOMRect(0, 0, width, 500);
    await act(async () => dom.window.dispatchEvent(new dom.window.Event('resize')));
    assert.equal(document.querySelector('.multica-table-wrap')?.firstElementChild?.tagName, tag, `${width}px`);
    assert.equal(document.querySelector('.multica-table-wrap')?.childElementCount, 1);
  }
});

test('description draft survives unrelated revision, saves, and does not carry to another issue', async (t) => {
  const { dom, issues, waitFor, click, button, field, setValue, createIssue } = await createHarness(t);
  const description = () => dom.window.document.querySelector<HTMLTextAreaElement>('.multica-description textarea')!;
  await waitFor(() => Boolean(button('New issue')));
  await createIssue('First task', false);
  await waitFor(() => description()?.value === 'First task description');
  await createIssue('Second task', false);
  await waitFor(() => description()?.value === 'Second task description');
  await setValue(description(), 'Unsaved second task notes');
  await setValue(field('Priority')!, 'urgent');
  await waitFor(() => dom.window.document.querySelector('.multica-detail-header')?.textContent?.includes('2') === true);
  assert.equal(issues[1].priority, 'urgent');
  assert.equal(description().value, 'Unsaved second task notes');
  await click(dom.window.document.querySelector('.multica-description button')!);
  await waitFor(() => issues[1].description === 'Unsaved second task notes' && Boolean(dom.window.document.querySelector('.multica-description button:disabled')));
  await click(dom.window.document.querySelector('.multica-issue-link[aria-label*="First task"]')!);
  await waitFor(() => description()?.value === 'First task description');
});

test('unassigned creation shows execution guidance, assignment queues and repeat execution coalesces with board consistency', async (t) => {
  const fixture = await createHarness(t);
  const { dom, issues, runs, dispatchPayloads, waitFor, click, button, field, setValue, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Unassigned first', false);
  await waitFor(() => dom.window.document.querySelector('.multica-execution-log')?.textContent?.includes('Unassigned: no run will start automatically') === true, 'unassigned execution guidance');
  assert.match(dom.window.document.querySelector('.multica-execution-log')?.textContent ?? '', /Unassigned: no run will start automatically/);
  assert.equal((button('Run now') as HTMLButtonElement).disabled, true);
  assert.equal(issues.length, 1);
  assert.equal(runs.length, 0);

  await setValue(field('Assignee')!, `agent:${fixture.agentId}`);
  await waitFor(() => dom.window.document.querySelector('.multica-execution-log')?.textContent?.includes('Run queued') === true, 'queued after assignment');
  assert.equal(runs.length, 1);
  await click(button('Run now')!);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"]') !== null, 'coalesced transcript');
  assert.equal(runs.length, 1);
  assert.equal(dispatchPayloads.length, 1);
  assert.equal(dispatchPayloads[0].prompt, 'Unassigned first\n\nUnassigned first description');
  await click(dom.window.document.querySelector('[aria-label="Close run transcript"]')!);
  await click(button('Board')!);
  assert.match(dom.window.document.querySelector('.multica-issue-card')?.textContent ?? '', /Queued/);
  await click(button('List')!);
  const headers = Array.from(dom.window.document.querySelectorAll('.multica-issue-table th')).map((item) => item.textContent);
  assert.deepEqual(headers, ['Issue', 'Status', 'Priority', 'Assignee', 'Latest run']);
  assert.match(dom.window.document.querySelector('.multica-assignee-cell')?.textContent ?? '', /Builder/);
});

test('permission confirmation can cancel and only explicit confirmation authorizes execution', async (t) => {
  const fixture = await createHarness(t);
  const { dom, runs, dispatchPayloads, controls, waitFor, click, button, createIssue } = fixture;
  controls.createOutcome = 'permission';
  controls.manualOutcome = 'permission';
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Permission required', true);
  await waitFor(() => dom.window.document.querySelector('.multica-execution-log')?.textContent?.includes('Autonomous execution requires confirmation') === true, 'permission outcome');
  await click(button('Confirm execution permission')!);
  await click(button('Cancel')!);
  assert.equal(dispatchPayloads.length, 0);
  assert.equal(runs.length, 0);

  await click(button('Run now')!);
  await waitFor(() => Boolean(button('Confirm and run')), 'permission modal');
  controls.manualOutcome = 'queued';
  await click(button('Confirm and run')!);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"]') !== null, 'queued transcript');
  assert.equal(dispatchPayloads.length, 2);
  assert.equal(dispatchPayloads[0].authorized, undefined);
  assert.equal(dispatchPayloads[1].authorized, true);
  assert.equal(runs.length, 1);
});

test('create another preserves prior outcomes and opens a run without dispatching again', async (t) => {
  const fixture = await createHarness(t);
  const { dom, runs, dispatchPayloads, waitFor, click, button, field, setValue, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('First continuous', true, true);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"]')?.textContent?.includes('MUL-1') === true, 'first result');
  assert.match(dom.window.document.querySelector('[role="dialog"]')?.textContent ?? '', /Run queued/);
  assert.equal((field('Title') as HTMLInputElement).value, '');
  await setValue(field('Title')!, 'Second continuous');
  await setValue(field('Description')!, 'Second continuous description');
  await click(button('Create issue')!);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"]')?.textContent?.includes('MUL-2') === true, 'second result');
  assert.equal(runs.length, 2);
  const runIds = new Set(runs.map((run) => run.id));
  assert.equal(runIds.size, 2);
  await waitFor(() => dom.window.document.querySelector('.multica-run-open') !== null, 'mounted issue run list');
  const createDialog = Array.from(dom.window.document.querySelectorAll('[role="dialog"]')).find((dialog) => dialog.textContent?.includes('MUL-2'))!;
  const openRun = Array.from(createDialog.querySelectorAll('button')).find((item) => item.textContent?.trim() === 'Open run')!;
  await click(openRun);
  await waitFor(() => dom.window.document.querySelector('[aria-label="Close run transcript"]') !== null, 'prior transcript');
  assert.equal(dom.window.document.querySelector('[aria-label="Close create issue dialog"]'), null);
  assert.equal(dispatchPayloads.length, 0);
  assert.equal(runs.length, 2);
});


test('TEST-32a blocker failure only retries the relation, never issue creation', async (t) => {
  const fixture = await createHarness(t);
  const { dom, issues, controls, waitFor, click, button, field, setValue, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Existing parent', false);
  await click(button('New issue')!);
  await setValue(field('Title')!, 'Created once');
  await setValue(field('Blocked by')!, issues[0]!.id);
  controls.failRelation = true;
  await click(button('Create issue')!);
  await waitFor(() => document.querySelector('[role="dialog"] .multica-notice') !== null, 'relation failure visible');
  const submit = () => document.querySelector('.multica-modal-footer button[type="submit"]')!;
  await click(submit());
  await act(async () => { await delay(50); });
  assert.equal(issues.filter((issue) => issue.title === 'Created once').length, 1);
});

test('TEST-32b the current parent remains visible and selectable', async (t) => {
  const fixture = await createHarness(t);
  const { dom, issues, waitFor, click, button, field, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Parent task', false);
  await waitFor(() => Boolean(button('Add sub-issue')), 'parent detail');
  await click(button('Add sub-issue')!);
  const parent = field('Parent') as HTMLSelectElement;
  assert.equal(parent.selectedOptions[0]?.value, issues[0]!.id);
  assert.match(parent.selectedOptions[0]?.textContent ?? '', /MUL-1/);
});

test('TEST-32c switching issues clears a pending blocker selection', async (t) => {
  const fixture = await createHarness(t);
  const { dom, issues, waitFor, click, button, field, setValue, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('First state', false);
  await click(button('New issue')!);
  await setValue(field('Title')!, 'Second state');
  await click(button('Create issue')!);
  await click(button('New issue')!);
  await setValue(field('Title')!, 'Third state');
  await click(button('Create issue')!);
  await click(document.querySelector('[aria-label="MUL-1 First state"]')!);
  await waitFor(() => Boolean(document.querySelector('[aria-label="Add blocker"]')), 'first detail');
  await setValue(document.querySelector('[aria-label="Add blocker"]')!, issues[1]!.id);
  await click(document.querySelector('[aria-label="MUL-3 Third state"]')!);
  await waitFor(() => document.querySelector('.multica-issue-detail')?.textContent?.includes('Third state') === true, 'third detail');
  assert.equal((document.querySelector('[aria-label="Add blocker"]') as HTMLSelectElement).value, '');
});

test('TEST-32d comment authors resolve agent names', async (t) => {
  const fixture = await createHarness(t);
  const { dom, agentId, controls, waitFor, click, button, createIssue } = fixture;
  controls.activity = [{ id: crypto.randomUUID(), kind: 'comment', actorType: 'agent', actorId: agentId, text: 'Agent comment', createdAt: new Date().toISOString() }];
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Named author', true);
  await waitFor(() => document.querySelector('.multica-comment') !== null, 'comment activity');
  assert.match(document.querySelector('.multica-comment header')?.textContent ?? '', /Builder/);
});

test('TEST-32e more than 200 issues exposes pagination or truncation', async (t) => {
  const fixture = await createHarness(t);
  const { dom, controls, waitFor, button, createIssue } = fixture;
  controls.listTotal = 201;
  controls.nextCursor = 'next-page';
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Large result set', false);
  await waitFor(() => document.querySelector('.multica-issue-toolbar')?.textContent?.includes('201') === true, 'real total');
  assert.ok(button('Load more') || /truncated|limited/i.test(dom.window.document.querySelector('.multica-issue-list-panel')?.textContent ?? ''));
});

test('TEST-32f subscription failures are visible without unhandled rejection', async (t) => {
  const fixture = await createHarness(t);
  const { dom, controls, waitFor, click, button, createIssue } = fixture;
  const unhandled: unknown[] = [];
  const listener = (cause: unknown) => { unhandled.push(cause); };
  process.on('unhandledRejection', listener);
  t.after(() => process.off('unhandledRejection', listener));
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Visible write failure', false);
  await waitFor(() => Boolean(button('Unsubscribe')), 'issue subscription control');
  controls.failSubscribe = true;
  await click(button('Unsubscribe')!);
  await act(async () => { await delay(50); });
  assert.deepEqual(unhandled, []);
  assert.ok(document.querySelector('.multica-issue-detail [role="alert"]'));
});

test('attachment upload trigger is a keyboard-focusable button with the hidden input preserved', async (t) => {
  const fixture = await createHarness(t);
  const { waitFor, createIssue } = fixture;
  await waitFor(() => Boolean(document.querySelector('.multica-issue-filters')));
  await createIssue('Keyboard upload', false);
  await waitFor(() => document.querySelector('.multica-upload input[type="file"]') !== null, 'attachment input');
  const container = document.querySelector('.multica-upload')!;
  const input = container.querySelector('input[type="file"]');
  assert.ok(input, 'hidden file input remains targetable');
  const trigger = container.querySelector('button');
  assert.ok(trigger, 'upload trigger is a native button');
  assert.ok(trigger.tabIndex >= 0, 'upload button is reachable with Tab');
  trigger.focus();
  assert.equal(document.activeElement, trigger);
});

test('TEST-32g attachment input resets after a successful upload', async (t) => {
  const fixture = await createHarness(t);
  const { dom, controls, waitFor, click, button, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Repeat upload', false);
  await waitFor(() => document.querySelector('.multica-upload input[type="file"]') !== null, 'attachment input');
  const input = document.querySelector('.multica-upload input[type="file"]') as HTMLInputElement;
  const file = new File(['proof'], 'proof.txt', { type: 'text/plain' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  Object.defineProperty(input, 'value', { configurable: true, writable: true, value: 'proof.txt' });
  await act(async () => { input.dispatchEvent(new dom.window.Event('change', { bubbles: true })); });
  await waitFor(() => controls.uploads === 1, 'attachment upload');
  assert.equal(input.value, '');
});


test('TEST-32h board cards resolve agent names', async (t) => {
  const fixture = await createHarness(t);
  const { dom, waitFor, click, button, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Board assignee', true);
  await waitFor(() => Boolean(button('Board')), 'list layout');
  await click(button('Board')!);
  assert.match(document.querySelector('.multica-issue-card')?.textContent ?? '', /Builder/);
});
