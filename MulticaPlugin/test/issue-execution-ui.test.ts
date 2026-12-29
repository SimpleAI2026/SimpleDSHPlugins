import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { act } from 'react';
import { createHarness } from './support/workbench.ts';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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
  const reading = () => dom.window.document.querySelector('.multica-description .multica-markdown')?.textContent?.trim();
  await createIssue('First task', false);
  await waitFor(() => reading() === 'First task description');
  await createIssue('Second task', false);
  await waitFor(() => reading() === 'Second task description');
  assert.equal(description(), null, 'the description is shown once until editing');
  assert.equal(dom.window.document.querySelectorAll('.multica-description .multica-markdown').length, 1);
  assert.equal(dom.window.document.querySelector('.multica-detail-header')!.textContent?.includes('Revision'), false);
  await click(button('Edit')!);
  assert.equal(description().value, 'Second task description');
  await setValue(description(), 'Unsaved second task notes');
  await setValue(field('Priority')!, 'urgent');
  await waitFor(() => issues[1].revision === 2);
  assert.equal(issues[1].priority, 'urgent');
  assert.equal(description().value, 'Unsaved second task notes');
  await click(button('Save description')!);
  await waitFor(() => issues[1].description === 'Unsaved second task notes' && !description(), 'saved and back to reading');
  await click(dom.window.document.querySelector('.multica-issue-link[aria-label*="First task"]')!);
  await waitFor(() => reading() === 'First task description');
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
  await waitFor(() => Boolean(button('Add blocker')), 'first detail');
  assert.equal(document.querySelector('[aria-label="Add blocker"]'), null, 'empty sections only offer to add');
  await click(button('Add blocker')!);
  await setValue(document.querySelector('[aria-label="Add blocker"]')!, issues[1]!.id);
  await click(document.querySelector('[aria-label="MUL-3 Third state"]')!);
  await waitFor(() => document.querySelector('.multica-issue-detail')?.textContent?.includes('Third state') === true, 'third detail');
  assert.equal(document.querySelector('[aria-label="Add blocker"]'), null);
  await click(button('Add blocker')!);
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

test('start over is offered once a worktree exists, survives the permission prompt, and explains queued and lost runs', async (t) => {
  const fixture = await createHarness(t);
  const { dom, issues, runs, dispatchPayloads, retryPayloads, controls, waitFor, click, button, createIssue } = fixture;
  const startOver = () => dom.window.document.querySelector<HTMLInputElement>('.multica-execution-actions .multica-start-over input');
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  controls.createOutcome = 'none';
  await createIssue('Start over', true);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-execution-log')), 'detail');
  assert.equal(startOver(), null, 'nothing to start over from yet');

  controls.manualOutcome = 'queued';
  await click(button('Run now')!);
  await waitFor(() => dom.window.document.querySelector('[role="dialog"]') !== null, 'transcript');
  assert.equal(dispatchPayloads.at(-1).workdir, undefined);
  await click(dom.window.document.querySelector('[aria-label="Close run transcript"]')!);
  Object.assign(runs[0], { status: 'failed', failureReason: 'workdir_missing', completedAt: new Date().toISOString() });
  await click(button('Board')!);
  await click(button('List')!);
  await click(button('View all runs')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-history-row')), 'history');
  await click(dom.window.document.querySelector('.multica-run-history-row')!);
  await waitFor(() => Boolean(button('Retry from scratch')), 'lost worktree notice');
  await click(button('Retry from scratch')!);
  await waitFor(() => retryPayloads.length === 1, 'retry from scratch');
  assert.equal(retryPayloads[0].workdir, 'new');
  assert.equal(retryPayloads[0].fresh, false);
  await click(dom.window.document.querySelector('[aria-label="Close run transcript"]')!);

  await waitFor(() => Boolean(startOver()), 'start over option');
  await click(startOver()!);
  controls.manualOutcome = 'permission';
  await click(button('Run now')!);
  await waitFor(() => Boolean(button('Confirm and run')), 'permission modal');
  controls.manualOutcome = 'queued';
  await click(button('Confirm and run')!);
  await waitFor(() => dispatchPayloads.length === 3, 'confirmed dispatch');
  assert.deepEqual(dispatchPayloads.slice(1).map((payload: any) => [payload.workdir, payload.authorized]), [['new', undefined], ['new', true]]);
  assert.equal(issues.length, 1);
});

/** Creates an assigned issue whose run delivered, and opens it in review. */
async function inReview(t: TestContext) {
  const fixture = await createHarness(t);
  const { dom, issues, runs, waitFor, click, button, createIssue } = fixture;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Review me', true);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-execution-log')), 'detail');
  Object.assign(runs[0], { status: 'completed', output: 'Implemented the export.', completedAt: new Date().toISOString() });
  Object.assign(issues[0], { status: 'in_review', revision: 2 });
  // Reopen the issue so that it is read again.
  await click(dom.window.document.querySelector('[aria-label="Close issue"]')!);
  await click(button('Board')!);
  await click(button('List')!);
  await click(dom.window.document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-review-output')), 'review panel');
  const panel = () => dom.window.document.querySelector('.multica-review');
  const dialog = () => Array.from(dom.window.document.querySelectorAll('[role="dialog"]')).at(-1) ?? null;
  const inDialog = (text: string) => Array.from(dialog()?.querySelectorAll('button') ?? []).find((item) => item.textContent?.trim().startsWith(text));
  const addNote = async (line: number, body: string) => {
    await waitFor(() => Boolean(dom.window.document.querySelector(`[aria-label="Add a note on line ${line}"]`)), `line ${line}`);
    await click(Array.from(dom.window.document.querySelectorAll(`[aria-label="Add a note on line ${line}"]`)).at(-1)!);
    await fixture.setValue(dom.window.document.querySelector('.multica-diff-note textarea')!, body);
    await click(inDialog('Save note')!);
  };
  return { ...fixture, panel, dialog, inDialog, addNote };
}

test('review shows the delivery, keeps a single primary action, and approving only marks the issue done', async (t) => {
  const fixture = await inReview(t);
  const { dom, issues, calls, panel, waitFor, click, button } = fixture;
  await waitFor(() => panel()?.textContent?.includes('2 files, +3 −1') === true, 'change totals');
  assert.match(panel()!.textContent ?? '', /Implemented the export\./);
  const primaries = dom.window.document.querySelectorAll('.multica-issue-detail .multica-btn-primary');
  assert.deepEqual(Array.from(primaries).map((item) => item.textContent?.trim()), ['Approve']);
  await click(button('Approve')!);
  await waitFor(() => issues[0].status === 'done' && !panel(), 'approved');
  const update = calls.filter((call) => call.action === 'issue.update').at(-1)!;
  assert.deepEqual(update.payload, { id: issues[0].id, expectedRevision: 2, status: 'done' });
  assert.equal(calls.some((call) => call.action === 'issue.requestChanges'), false);
});

test('line notes survive closing, are sent in one request, and a resent request keeps its id', async (t) => {
  const fixture = await inReview(t);
  const { dom, calls, controls, panel, dialog, inDialog, addNote, waitFor, click, button, setValue } = fixture;
  await click(button('View changes')!);
  await addNote(3, 'Quote this value.');
  await click(Array.from(dom.window.document.querySelectorAll('.multica-changes-files button'))[1]!);
  await addNote(1, 'Expand this.');
  await click(inDialog('Close')!);
  await click(dom.window.document.querySelector('[aria-label="Close issue"]')!);
  await click(dom.window.document.querySelector('.multica-issue-link')!);
  await waitFor(() => Boolean(button('Request changes · notes: 2')), 'drafts kept');

  controls.reviewFailures = 1;
  await click(button('Request changes · notes: 2')!);
  await setValue(dialog()!.querySelector('textarea')!, 'Also test empty values.');
  await click(inDialog('Submit changes request')!);
  await waitFor(() => Boolean(dialog()?.querySelector('[role="alert"]')), 'failure shown');
  assert.equal(dialog()!.querySelectorAll('.multica-review-notes li').length, 2, 'the draft is kept');
  controls.continuity = 'new';
  await click(inDialog('Submit changes request')!);
  await waitFor(() => !dialog() && !panel(), 'sent');
  const sent = calls.filter((call) => call.action === 'issue.requestChanges');
  assert.equal(sent.length, 2);
  assert.equal(sent[0]!.requestId, sent[1]!.requestId);
  assert.equal(sent[1]!.payload.feedback, 'Also test empty values.');
  assert.deepEqual(sent[1]!.payload.notes, [
    { path: 'src/export.ts', line: 3, side: 'new', quote: 'return row;', body: 'Quote this value.' },
    { path: 'docs/notes.md', line: 1, side: 'new', quote: '# Notes', body: 'Expand this.' },
  ]);
  await waitFor(() => dom.window.document.body.textContent?.includes('these changes run in a new session') === true, 'downgrade is announced');
});

test('a change request that needs permission is only sent authorized after confirmation', async (t) => {
  const fixture = await inReview(t);
  const { calls, issues, controls, dialog, inDialog, waitFor, click, button, setValue } = fixture;
  controls.reviewBlocked = 'permission_confirmation_required';
  await click(button('Request changes')!);
  await setValue(dialog()!.querySelector('textarea')!, 'Add a test.');
  await click(inDialog('Submit changes request')!);
  await waitFor(() => Boolean(button('Confirm and run')), 'confirmation');
  await click(Array.from(dialog()!.querySelectorAll('button')).find((item) => item.textContent === 'Cancel')!);
  assert.equal(issues[0].status, 'in_review');
  await click(inDialog('Submit changes request')!);
  await waitFor(() => Boolean(button('Confirm and run')), 'confirmation again');
  await click(button('Confirm and run')!);
  await waitFor(() => issues[0].status === 'in_progress', 'sent');
  assert.deepEqual(calls.filter((call) => call.action === 'issue.requestChanges').map((call) => call.payload.authorized), [undefined, undefined, true]);
});

test('follow-ups can be queued and withdrawn; steering is offered only when the provider supports it', async (t) => {
  const fixture = await createHarness(t);
  const { dom, runs, calls, controls, waitFor, click, button, createIssue, setValue } = fixture;
  const composer = () => dom.window.document.querySelector('.multica-follow-up');
  const textarea = () => composer()!.querySelector('textarea')!;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Follow up', true);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-open')), 'run row');
  Object.assign(runs[0], { status: 'running', startedAt: new Date().toISOString() });
  await click(button('View all runs')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-history-row')), 'history');
  await click(dom.window.document.querySelector('.multica-run-history-row')!);
  await waitFor(() => Boolean(composer()), 'composer');
  assert.equal(button('Steer now'), undefined);
  await setValue(textarea(), 'also add docs');
  await click(button('Queue for next turn')!);
  await waitFor(() => Boolean(button('Withdraw')), 'queued item');
  assert.equal(textarea().value, '');
  await click(button('Withdraw')!);
  await waitFor(() => textarea().value === 'also add docs', 'text returned');
  assert.equal(calls.filter((call) => call.action === 'run.steer')[0]!.payload.mode, 'queue');

  const source = runs.find((run) => run.triggerType !== 'follow_up')!;
  const cancelled = runs.find((run) => run.triggerType === 'follow_up')!;
  Object.assign(cancelled, { failureReason: 'source_run_failed' });
  Object.assign(source, { status: 'failed' });
  await click(dom.window.document.querySelector('[aria-label="Close run transcript"]')!);
  await click(button('View all runs')!);
  await click(Array.from(dom.window.document.querySelectorAll('.multica-run-history-row')).at(-1)!);
  await waitFor(() => Boolean(button('Send again')), 'skipped follow-up');
  await click(button('Send again')!);
  await waitFor(() => calls.filter((call) => call.action === 'run.steer').length === 2 && !button('Send again'), 'resent');
});

test('steering is offered for a running provider that supports it, and an unacknowledged steer says it was queued', async (t) => {
  const fixture = await createHarness(t);
  const { dom, runs, calls, controls, waitFor, click, button, createIssue, setValue } = fixture;
  controls.steering = true;
  await waitFor(() => Boolean(button('New issue')), 'issue surface');
  await createIssue('Steer', true);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-open')), 'run row');
  Object.assign(runs[0], { status: 'running', startedAt: new Date().toISOString() });
  await click(button('View all runs')!);
  await waitFor(() => Boolean(dom.window.document.querySelector('.multica-run-history-row')), 'history');
  await click(dom.window.document.querySelector('.multica-run-history-row')!);
  await waitFor(() => Boolean(button('Steer now')), 'steering offered');
  await setValue(dom.window.document.querySelector('.multica-follow-up textarea')!, 'use tabs');
  await click(button('Steer now')!);
  await waitFor(() => dom.window.document.body.textContent?.includes('queued for the next turn') === true, 'fallback announced');
  assert.equal(calls.filter((call) => call.action === 'run.steer')[0]!.payload.mode, 'steer');
});

test('a change request that needs both confirmations keeps the first one when asking for the second', async (t) => {
  const fixture = await inReview(t);
  const { calls, issues, controls, dialog, inDialog, waitFor, click, button, setValue } = fixture;
  controls.reviewNeedsBoth = true;
  await click(button('Request changes')!);
  await setValue(dialog()!.querySelector('textarea')!, 'Add a test.');
  await click(inDialog('Submit changes request')!);
  for (let round = 0; round < 2; round += 1) {
    await waitFor(() => Boolean(button('Confirm and run')), `confirmation ${round + 1}`);
    await click(button('Confirm and run')!);
  }
  await waitFor(() => issues[0].status === 'in_progress', 'sent with both');
  const last = calls.filter((call) => call.action === 'issue.requestChanges').at(-1)!;
  assert.deepEqual([last.payload.inPlaceAuthorized, last.payload.authorized], [true, true]);
});
