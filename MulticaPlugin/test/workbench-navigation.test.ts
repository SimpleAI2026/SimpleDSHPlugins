import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { act } from 'react';
import { createHarness } from './support/workbench.ts';

async function setup(t: TestContext, seed: Parameters<typeof createHarness>[1] = {}) {
  const fixture = await createHarness(t, seed);
  const { dom, waitFor, button, click } = fixture;
  const document = dom.window.document;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  const plugin = () => document.querySelector<HTMLElement>('section.multica-plugin')!;
  const dialog = () => Array.from(document.querySelectorAll('[role="dialog"]')).at(-1) ?? null;
  const press = async (target: EventTarget, init: KeyboardEventInit) => {
    const event = new dom.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, composed: true, ...init });
    await act(async () => { target.dispatchEvent(event); });
    return event;
  };
  const closeDialog = async () => { await click(dialog()!.querySelector('.multica-modal-header-actions .multica-btn-icon')!); };
  const seedIssue = (title: string, status: string) => {
    const number = fixture.issues.length + 1;
    const now = new Date().toISOString();
    const issue = { id: crypto.randomUUID(), workspaceId: fixture.workspaceId, number, identifier: `MUL-${number}`, title, description: '', status, priority: 'none', assigneeType: 'agent', assigneeId: fixture.agentId,
      creatorType: 'member', creatorId: fixture.ownerId, parentIssueId: null, projectId: null, revision: 1, createdAt: now, updatedAt: now, position: number, stage: null, labelIds: [], blockedCount: 0, blockedBy: [], subscriberIds: [], subIssueCount: 0, completedSubIssueCount: 0 };
    fixture.issues.push(issue);
    return issue;
  };
  const seedRun = (issue: { id: string }, status: string, extra: Record<string, unknown> = {}) => {
    const now = new Date().toISOString();
    const run = { id: crypto.randomUUID(), workspaceId: fixture.workspaceId, issueId: issue.id, issueIdentifier: 'MUL-1', agentId: fixture.agentId, runtimeId: 'runtime', status, triggerType: 'manual', attempt: 1, retryOf: null, providerSessionId: null, failureReason: null,
      createdAt: now, updatedAt: now, completedAt: null, startedAt: status === 'queued' ? null : now, workdirPath: '/tmp/multica-ui', workdirMode: 'worktree', branch: 'multica/test', permissionMode: 'default', continuity: 'new', output: null, error: null, usage: {}, revision: 1, prompt: 'work', ...extra };
    fixture.runs.unshift(run);
    return run;
  };
  const refresh = async () => { await click(button('Group')!); await click(button('Group')!); };
  return { ...fixture, document, plugin, dialog, press, closeDialog, seedIssue, seedRun, refresh };
}

const groupNames = (document: Document) => Array.from(document.querySelectorAll('.multica-group-heading')).map((item) => item.textContent?.trim());

test('the list is grouped by what needs the user, closed work is folded, and the choice is remembered', async (t) => {
  const fixture = await setup(t);
  const { document, issues, seedIssue, seedRun, refresh, click, button, waitFor, dom, workspaceId, calls, controls } = fixture;
  seedIssue('Plain task', 'todo');
  seedRun(seedIssue('Running task', 'in_progress'), 'running', { activity: 'Bash: pnpm test' });
  seedIssue('Waiting for review', 'in_review');
  seedIssue('Shipped', 'done');
  await refresh();
  await waitFor(() => groupNames(document).length === 4, 'groups');
  assert.deepEqual(groupNames(document), ['Needs you 1', 'In progress 1', 'Other 1', 'Closed 1']);
  const titles = () => Array.from(document.querySelectorAll('.multica-issue-title-text')).map((item) => item.textContent);
  assert.deepEqual(titles(), ['Waiting for review', 'Running task', 'Plain task']);
  assert.match(document.querySelector('.multica-run-progress')!.textContent ?? '', /\ds.*Bash: pnpm test/);
  const closed = button('Closed 1')!;
  assert.equal(closed.getAttribute('aria-expanded'), 'false');
  await click(closed);
  assert.equal(titles().includes('Shipped'), true);

  await click(button('Board')!);
  assert.match(document.querySelector('.multica-board')!.textContent ?? '', /Bash: pnpm test/);
  await click(button('List')!);

  await click(button('Group')!);
  await waitFor(() => groupNames(document).length === 0, 'flat list');
  assert.equal(titles().length, issues.length);
  assert.equal(dom.window.localStorage.getItem(`multica.issue.grouped.${workspaceId}`), 'off');
  assert.equal(calls.filter((call) => call.action === 'issue.list').at(-1)!.payload.sort, undefined);
  controls.listTotal = null;
});

test('loading more is offered only while unloaded issues would become visible', async (t) => {
  const fixture = await setup(t);
  const { seedIssue, refresh, button, controls, waitFor, document } = fixture;
  seedIssue('Plain task', 'todo');
  controls.nextCursor = 1;
  controls.unloaded = { closed: 30 };
  await refresh();
  await waitFor(() => groupNames(document).includes('Closed 30'), 'closed count');
  assert.equal(button('Load more'), undefined, 'only folded work is left');
  await fixture.click(button('Closed 30')!);
  await waitFor(() => Boolean(button('Load more')), 'load more once unfolded');
});

test('shortcuts work inside the workbench and never steal typing', async (t) => {
  const fixture = await setup(t);
  const { document, plugin, dialog, press, closeDialog, click, waitFor, dom } = fixture;
  assert.equal(plugin().tabIndex, -1, 'clicking the workbench background keeps focus inside');

  const search = document.querySelector<HTMLInputElement>('.multica-issue-filters input')!;
  await press(search, { key: 'c' });
  await press(document.querySelector('.multica-issue-filters select')!, { key: 'c' });
  assert.equal(dialog(), null);
  await press(plugin(), { key: 'c', isComposing: true });
  await press(plugin(), { key: 'c', metaKey: true });
  await press(plugin(), { key: 'c', repeat: true });
  assert.equal(dialog(), null);

  // A shadow tree retargets the event to its host, which is not itself editable.
  const host = document.createElement('div');
  plugin().appendChild(host);
  const inner = document.createElement('textarea');
  host.attachShadow({ mode: 'open' }).appendChild(inner);
  await press(inner, { key: 'c' });
  assert.equal(dialog(), null);

  const outside = document.createElement('button');
  document.body.appendChild(outside);
  assert.equal((await press(outside, { key: 'k', ctrlKey: true })).defaultPrevented, false);
  assert.equal(dialog(), null);

  assert.equal((await press(plugin(), { key: 'c' })).defaultPrevented, true);
  await waitFor(() => dialog()?.textContent?.includes('Create issue') === true, 'create dialog');
  await press(plugin(), { key: 'k', ctrlKey: true });
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1, 'no second overlay');
  await closeDialog();

  await click(document.querySelector('[data-area="team"]')!);
  await press(plugin(), { key: 'c' });
  await waitFor(() => dialog()?.textContent?.includes('Create issue') === true, 'create dialog from another area');
  assert.equal(document.querySelector('[data-area="issues"]')!.getAttribute('aria-pressed'), 'true');
  await closeDialog();
  assert.equal(dom.window.document.querySelector('[role="dialog"]'), null);
});

test('quick open finds issues, agents and actions with the keyboard', async (t) => {
  const fixture = await setup(t);
  const { document, plugin, dialog, press, seedIssue, waitFor, setValue } = fixture;
  seedIssue('Export CSV', 'todo');
  seedIssue('Import JSON', 'todo');
  const open = async () => {
    await press(plugin(), { key: 'k', metaKey: true });
    await waitFor(() => Boolean(dialog()?.querySelector('[role="combobox"]')), 'palette');
    return dialog()!.querySelector<HTMLInputElement>('[role="combobox"]')!;
  };
  const options = () => Array.from(dialog()?.querySelectorAll('[role="option"]') ?? []);
  const selected = () => options().find((item) => item.getAttribute('aria-selected') === 'true')?.textContent;

  let input = await open();
  await waitFor(() => options().some((item) => item.textContent?.includes('MUL-2')), 'actions and recent issues');
  assert.match(selected()!, /New issue/);
  await press(input, { key: 'ArrowUp' });
  assert.equal(selected(), options().at(-1)!.textContent);
  await setValue(input, 'MUL-2');
  // Enter pressed before the search answers must still open what was searched for.
  await press(input, { key: 'Enter' });
  await waitFor(() => document.querySelector('.multica-issue-detail h1')?.textContent === 'Import JSON', 'issue opened');
  assert.equal(dialog(), null);

  input = await open();
  await setValue(input, 'build');
  await waitFor(() => Boolean(selected()?.includes('Builder')), 'agent match');
  await press(input, { key: 'Enter' });
  await waitFor(() => document.querySelector('.multica-agent-detail-header h2')?.textContent === 'Builder', 'agent selected');

  input = await open();
  await setValue(input, 'go to runtimes');
  await waitFor(() => options().length === 1, 'action match');
  await press(input, { key: 'Enter' });
  await waitFor(() => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent === 'Runtimes', 'section');
  input = await open();
  await setValue(input, 'zzzz');
  await waitFor(() => dialog()?.textContent?.includes('No matches') === true, 'empty');
  await press(input, { key: 'Escape' });
  await waitFor(() => dialog() === null, 'closed');
});

test('the header lists running and queued work, opens a task run and confirms before stopping', async (t) => {
  const fixture = await setup(t);
  const { document, seedIssue, seedRun, click, button, waitFor, calls, runs, emit } = fixture;
  const pill = () => document.querySelector<HTMLButtonElement>('button.multica-status-pill')!;
  await waitFor(() => pill()?.getAttribute('data-state') === 'ready', 'status');
  assert.equal(pill().textContent, '1/1 Runtimes');
  await click(pill());
  assert.match(document.querySelector('.multica-activity-panel')!.textContent ?? '', /Nothing is running.*View runtimes/);
  await click(pill());

  const issue = seedIssue('Busy task', 'in_progress');
  seedRun(issue, 'queued', { queueReason: 'workdir_busy' });
  seedRun(issue, 'running', { activity: 'Read: src/export.ts' });
  emit('run.status');
  await click(document.querySelector('[data-area="team"]')!);
  await click(pill());
  await waitFor(() => document.querySelectorAll('.multica-activity-panel li').length === 2, 'two runs');
  const panel = () => document.querySelector('.multica-activity-panel')!;
  assert.match(panel().textContent ?? '', /Builder · MUL-1.*Read: src\/export\.ts/);
  assert.match(panel().textContent ?? '', /Waiting for the run that uses the same worktree/);
  assert.match(pill().textContent ?? '', /1 running · 1 queued/);

  await click(panel().querySelector('.multica-activity-actions button:last-child')!);
  await waitFor(() => Boolean(button('Confirm stop')), 'confirmation');
  assert.equal(calls.some((call) => call.action === 'run.cancel'), false);
  await click(button('Confirm stop')!);
  await waitFor(() => calls.some((call) => call.action === 'run.cancel'), 'stopped');
  await waitFor(() => !button('Confirm stop'), 'confirmation closed');

  await click(pill());
  await waitFor(() => document.querySelectorAll('.multica-activity-panel li').length === 1, 'one left');
  await click(panel().querySelector('.multica-activity-actions button')!);
  await waitFor(() => document.querySelector('[role="dialog"] [data-run-id]') !== null, 'transcript of the task run');
  assert.equal(document.querySelector('[data-area="issues"]')!.getAttribute('aria-pressed'), 'true');
  assert.equal(document.querySelector('.multica-issue-detail h1')!.textContent, 'Busy task');
  assert.equal(runs.length, 2);
});

test('a comment only wakes the assignee when switched on, and says why when it cannot', async (t) => {
  const fixture = await setup(t);
  const { document, seedIssue, refresh, click, button, waitFor, setValue, calls, controls } = fixture;
  const issue = seedIssue('Discuss me', 'todo');
  await refresh();
  await waitFor(() => Boolean(document.querySelector('.multica-issue-link')), 'row');
  await click(document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(document.querySelector('.multica-wake-option')), 'wake switch');
  const toggle = () => document.querySelector<HTMLInputElement>('.multica-wake-option input')!;
  const comment = async (text: string) => {
    await setValue(document.querySelector('.multica-comment-composer textarea')!, text);
    const count = calls.filter((call) => call.action === 'issue.comment').length;
    await click(document.querySelector('.multica-composer-actions button')!);
    await waitFor(() => calls.filter((call) => call.action === 'issue.comment').length === count + 1, 'sent');
    return calls.filter((call) => call.action === 'issue.comment').at(-1)!.payload;
  };
  assert.equal(toggle().checked, false);
  assert.match(document.querySelector('.multica-wake-option')!.textContent ?? '', /Wake Builder/);
  assert.equal((await comment('note to self')).wakeAssignee, undefined);

  await click(toggle());
  assert.equal((await comment('please continue')).wakeAssignee, true);
  await waitFor(() => toggle()?.checked === false, 'the switch resets after sending');

  controls.wakeOutcome = { status: 'blocked', reason: 'agent_unavailable' };
  await click(toggle());
  await comment('again');
  await waitFor(() => document.body.textContent?.includes('The comment was saved, but no agent was woken') === true, 'reason shown');

  controls.wakeOutcome = { status: 'blocked', reason: 'permission_confirmation_required' };
  controls.wakeNeedsBoth = true;
  await click(toggle());
  await comment('needs permission');
  for (let round = 0; round < 2; round += 1) {
    await waitFor(() => Boolean(button('Confirm and run')), `confirmation ${round + 1}`);
    await click(button('Confirm and run')!);
  }
  await waitFor(() => !button('Confirm and run'), 'closed');
  const wake = calls.filter((call) => call.action === 'issue.wake');
  assert.deepEqual(wake.map((call) => [call.payload.authorized, call.payload.inPlaceAuthorized]), [[true, undefined], [true, true]]);

  await setValue(document.querySelector('select[aria-label="Mention a member or agent"]')!, `agent:${fixture.agentId}`);
  await waitFor(() => document.querySelector('.multica-wake-preview')?.textContent?.includes('Will wake') === true, 'mention preview');
  assert.equal(document.querySelector('.multica-wake-option'), null, 'a mention replaces the switch');
  await click(document.querySelector('.multica-wake-chip')!);
  assert.ok(document.querySelector('.multica-wake-option'));

  Object.assign(issue, { status: 'done' });
  await click(document.querySelector('[aria-label="Close issue"]')!);
  await refresh();
  await click(button('Closed 1')!);
  await click(document.querySelector('.multica-issue-link')!);
  await waitFor(() => document.querySelector('.multica-wake-preview')?.textContent?.includes('closed') === true, 'closed explanation');
  assert.equal(document.querySelector('.multica-wake-option'), null);
});

test('worktrees are listed under runtimes, and discarding uncommitted work takes an explicit warning', async (t) => {
  const fixture = await setup(t);
  const { document, click, button, waitFor, calls, controls, dialog } = fixture;
  const item = (name: string, state: string, inUseBy: string[] = []) => ({ path: `/state/worktrees/${name}`, branch: `multica/${name}`, issueIdentifier: name, issueTitle: `Task ${name}`, agentName: 'Builder', lastUsedAt: new Date().toISOString(), state, sizeBytes: state === 'unknown' ? null : 2048, inUseBy });
  controls.workdirs = [item('MUL-1', 'dirty'), item('MUL-2', 'clean'), item('MUL-3', 'clean', ['abcdef0123'])];
  await click(document.querySelector('[data-area="team"]')!);
  await click(button('Runtimes')!);
  await waitFor(() => Boolean(button('Worktrees')), 'entry');
  assert.equal(calls.some((call) => call.action === 'workdir.list'), false, 'nothing is measured until asked');
  await click(button('Worktrees')!);
  await waitFor(() => document.querySelectorAll('.multica-workdirs li').length === 3, 'list');
  const row = (name: string) => Array.from(document.querySelectorAll('.multica-workdirs li')).find((entry) => entry.textContent?.includes(name))!;
  assert.match(row('MUL-1').textContent ?? '', /Uncommitted changes.*2\.0 KB/);
  assert.equal(row('MUL-3').querySelector('button')!.disabled, true);
  assert.match(row('MUL-3').textContent ?? '', /In use by run abcdef01/);

  await click(row('MUL-1').querySelector('button')!);
  await waitFor(() => Boolean(button('Discard changes and remove')), 'warning');
  assert.match(dialog()!.textContent ?? '', /lost permanently/);
  assert.equal(calls.some((call) => call.action === 'workdir.remove'), false);
  controls.removeFailure = 'workdir_in_use';
  await click(button('Discard changes and remove')!);
  await waitFor(() => dialog()!.textContent?.includes('cannot be removed') === true, 'refusal stays visible');
  controls.removeFailure = undefined;
  await click(button('Discard changes and remove')!);
  await waitFor(() => document.querySelectorAll('.multica-workdirs li').length === 2, 'removed');

  await click(row('MUL-2').querySelector('button')!);
  await waitFor(() => Boolean(button('Remove worktree')), 'clean confirmation');
  await click(button('Remove worktree')!);
  await waitFor(() => document.querySelectorAll('.multica-workdirs li').length === 1, 'removed');
  assert.deepEqual(calls.filter((call) => call.action === 'workdir.remove').map((call) => call.payload.discardChanges), [true, true, undefined]);
});

/** The inbox with one notification for each of two agent-assigned issues. */
async function inboxSetup(t: TestContext) {
  const fixture = await setup(t);
  const { document, controls, seedIssue, click, waitFor } = fixture;
  const now = new Date().toISOString();
  controls.inbox = [seedIssue('First task', 'todo'), seedIssue('Second task', 'todo')].map((issue) => ({
    id: crypto.randomUUID(), issueId: issue.id, identifier: issue.identifier, title: `Note ${issue.identifier}`, body: 'body', type: 'new_comment', severity: 'info',
    actorType: 'agent', actorId: fixture.agentId, read: true, createdAt: now, issueStatus: 'todo', priority: 'none', commentId: null,
  }));
  await click(document.querySelector('.multica-top-nav [data-area="inbox"]')!);
  const heading = () => document.querySelector('.multica-issue-detail h1')?.textContent ?? '';
  const open = async (title: string, identifier: string) => {
    const row = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.multica-inbox-open')).find((item) => item.textContent?.includes(`Note ${identifier}`));
    await waitFor(() => Boolean(row()), `row ${identifier}`);
    await click(row()!);
    await waitFor(() => heading() === title, `detail ${title}`);
  };
  const composer = () => document.querySelector<HTMLTextAreaElement>('.multica-comment-composer textarea')!;
  const wakeBox = () => document.querySelector<HTMLInputElement>('.multica-wake-option input');
  return { ...fixture, heading, open, composer, wakeBox };
}

test('the wake switch and an unsent comment do not follow the reader to another notification', async (t) => {
  const { open, composer, wakeBox, click, setValue, waitFor } = await inboxSetup(t);
  await open('First task', 'MUL-1');
  await open('Second task', 'MUL-2');
  await open('First task', 'MUL-1');
  await waitFor(() => Boolean(wakeBox()), 'wake switch');
  await click(wakeBox()!);
  await setValue(composer(), 'about the first task');
  await open('Second task', 'MUL-2');
  await waitFor(() => Boolean(wakeBox()), 'wake switch of the second task');
  assert.equal(wakeBox()!.checked, false);
  assert.equal(composer().value, '');
});

test('inbox keys do nothing while a dialog is open', async (t) => {
  const { open, document, press, click, button, waitFor, dialog, calls } = await inboxSetup(t);
  await open('First task', 'MUL-1');
  await click(document.querySelector('.multica-issue-detail [aria-label="More issue actions"]')!);
  await click(button('Delete')!);
  await waitFor(() => Boolean(dialog()), 'delete confirmation');
  await press(dialog()!.querySelector('button')!, { key: 'e' });
  assert.equal(calls.some((call) => call.action === 'inbox.archive'), false);
});

test('shortcuts leaving the inbox ask about an unsaved description, and keep working afterwards', async (t) => {
  const { open, document, dom, press, plugin, click, button, waitFor, dialog, closeDialog, setValue } = await inboxSetup(t);
  await open('First task', 'MUL-1');
  await click(document.querySelector('.multica-description button')!);
  await setValue(document.querySelector('.multica-description textarea')!, 'unsaved rewrite');
  const save = document.querySelector<HTMLButtonElement>('.multica-description-actions button')!;
  save.focus();
  await press(save, { key: 'c' });
  await waitFor(() => Boolean(dialog()), 'leave confirmation');
  assert.ok(document.querySelector('.multica-inbox-page'), 'still in the inbox');
  assert.equal(document.querySelector<HTMLTextAreaElement>('.multica-description textarea')!.value, 'unsaved rewrite');
  await closeDialog();

  // Without a draft the area changes, and focus stays where the shortcuts listen.
  await click(button('Discard draft')!);
  const archive = button('Archive')!;
  archive.focus();
  await press(archive, { key: 'k', metaKey: true });
  await waitFor(() => Boolean(dialog()), 'quick open');
  const input = () => dialog()!.querySelector<HTMLInputElement>('input')!;
  await setValue(input(), 'Go to Issues');
  await press(input(), { key: 'Enter' });
  await waitFor(() => !dialog() && Boolean(document.querySelector('.multica-issue-surface')), 'issues area');
  assert.ok(plugin().contains(dom.window.document.activeElement), `focus stayed inside, got ${dom.window.document.activeElement?.tagName}`);
});

test('the board asks for its own order, and a mention on a closed issue says it starts nothing', async (t) => {
  const fixture = await setup(t);
  const { document, calls, seedIssue, refresh, click, button, waitFor, setValue, agentId } = fixture;
  seedIssue('Shipped', 'done');
  await refresh();
  await click(button('Board')!);
  const lists = () => calls.filter((call) => call.action === 'issue.list' && !call.payload.parentId);
  await waitFor(() => lists().at(-1)!.payload.sort === undefined, 'board query');
  assert.match(document.querySelector('.multica-board')!.textContent ?? '', /Shipped/);
  await click(button('List')!);
  await click(button('Closed 1')!);
  await click(document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(document.querySelector('.multica-comment-composer')), 'detail');
  await setValue(document.querySelector('select[aria-label="Mention a member or agent"]')!, `agent:${agentId}`);
  assert.match(document.querySelector('.multica-wake-preview')!.textContent ?? '', /closed/i);
  assert.doesNotMatch(document.querySelector('.multica-wake-preview')!.textContent ?? '', /Will wake/);
});
