import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

const detail = (page) => page.locator('.multica-issue-detail');
const description = (page) => detail(page).getByRole('textbox', { name: 'Description', exact: true });
const priority = (page) => detail(page).getByRole('combobox', { name: 'Priority', exact: true });
const shell = (page) => page.locator('section.multica-plugin');
const dialog = (page) => page.locator('.multica-modal[role="dialog"]').last();
const button = (root, name) => root.getByRole('button', { name, exact: true });
const search = (page) => page.locator('.multica-issue-filters input[type="search"]');
const wrap = (page) => page.locator('.multica-table-wrap');
const panel = (page) => page.locator('.multica-issue-list-panel');
const exactTab = (page, name) => page.getByRole('tab', { name, exact: true });
const save = (page) => button(detail(page), 'Save description');
const draft = 'Unsaved description from a real browser';
const responseTo = (page, action) => page.waitForResponse((response) => response.url().endsWith('/api/multica') && response.request().postDataJSON()?.action === action, { timeout: 4000 });
const expectSoon = expect.configure({ timeout: 2200 });
const render = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const resize = async (page, width) => {
  await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
  await render(page);
};

async function setPriority(page, value) {
  const [response] = await Promise.all([responseTo(page, 'issue.update'), priority(page).selectOption(value)]);
  const envelope = await response.json();
  assert.equal(response.status(), 200, `fixture priority update rejected: ${JSON.stringify(envelope)}`);
  assert.equal(envelope.result?.issue?.priority, value, 'issue.update needs the Host { issue, runOutcome } shape');
  assert.equal(envelope.result.runOutcome, null);
  await expectSoon(priority(page)).toHaveValue(value);
  await render(page);
  return envelope.result.issue.revision;
}

async function horizontallyVisible(locator, container) {
  await expectSoon(locator).toBeVisible();
  const [item, bounds] = await Promise.all([locator.boundingBox(), container.boundingBox()]);
  const right = bounds.x + bounds.width;
  assert.ok(item.x >= bounds.x - 1 && item.x + item.width <= right + 1,
    `field ${await locator.innerText()} is clipped horizontally: ${JSON.stringify({ item, bounds })}`);
}

async function checkWide(page) {
  const table = wrap(page).locator(':scope > table');
  await expectSoon(table).toBeVisible();
  await expectSoon(wrap(page).locator(':scope > ul')).toHaveCount(0);
  const cells = table.locator('tbody tr').first().locator('td');
  assert.equal(await cells.count(), 5, 'the wide representation must show all five columns');
  for (const cell of await cells.all()) await horizontallyVisible(cell, wrap(page));
  const columnWidths = await cells.evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().width));
  assert.ok(columnWidths[0] > Math.max(...columnWidths.slice(1)), `title must be widest: ${columnWidths}`);
  return { columnWidths };
}

async function checkCompact(page, width, withDetail) {
  await resize(page, width);
  if (withDetail) await expectSoon(detail(page).locator('h1')).toBeVisible();
  else await expectSoon(detail(page)).toHaveCount(0);
  const widths = await wrap(page).evaluate((el) => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
  assert.ok(widths.width < 720, `expected narrow list panel at ${width}px: ${JSON.stringify(widths)}`);
  assert.ok(widths.scrollWidth <= widths.width + 1, `issue list requires horizontal scrolling at ${width}px: ${JSON.stringify(widths)}`);
  const row = wrap(page).locator(':scope > ul > li').filter({ hasText: 'MUL-148' });
  await expectSoon(row).toBeVisible();
  await expectSoon(wrap(page).locator(':scope > table')).toHaveCount(0);
  const fields = [row.locator('.multica-issue-link'), row.getByRole('combobox', { name: /Status/ }), row.getByText('High', { exact: true }), row.getByText('Builder', { exact: true }), row.locator('.multica-latest-run')];
  await expectSoon(fields[1]).toHaveValue('in_progress');
  for (const field of fields) await horizontallyVisible(field, wrap(page));
  assert.equal(await row.locator(':is(button,a,select) :is(button,a,select)').count(), 0, 'nested interactive descendants in compact issue row');
  const doc = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  assert.ok(doc.scrollWidth <= doc.width + 1, `page overflows: ${JSON.stringify(doc)}`);
  return { ...widths, viewport: width, fields: await Promise.all(fields.map((field) => field.evaluate((el) => el instanceof HTMLSelectElement ? el.selectedOptions[0].text : el.innerText))) };
}

async function checkPrimary(page, expected) {
  let snapshot;
  await expectSoon.poll(async () => {
    snapshot = await shell(page).evaluate((root) => {
    const primary = Array.from(root.querySelectorAll('.multica-btn-primary')).filter((el) => el.checkVisibility());
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--multica-accent)';
    root.appendChild(probe);
    const accent = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { accent, primary: primary.map((el) => ({ label: el.textContent.trim(), background: getComputedStyle(el).backgroundColor })) };
    });
    return { accentApplied: snapshot.accent !== 'rgba(0, 0, 0, 0)' && snapshot.primary.every(({ background }) => background === snapshot.accent), labels: snapshot.primary.map(({ label }) => label) };
  }, { message: 'only the current context action should be filled with the accent color' }).toEqual({ accentApplied: true, labels: [expected] });
  await expectSoon(button(shell(page), 'Back to DSH chat')).not.toHaveClass(/\bmultica-btn-primary\b/);
  return snapshot;
}

async function confirmMargins(page) {
  const rect = await dialog(page).boundingBox();
  const viewport = page.viewportSize();
  assert.ok(rect, 'confirmation dialog not rendered');
  const margins = [rect.x, rect.y, viewport.width - rect.x - rect.width, viewport.height - rect.y - rect.height];
  assert.ok(Math.min(...margins) >= 15.9, `confirmation dialog must leave 16px on each side: ${JSON.stringify({ rect, margins })}`);
  await expectSoon(dialog(page).locator('.multica-modal-footer')).toBeInViewport({ ratio: 1 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'dialog overflows page');
  return { rect, margins };
}

async function checkTabScope(page, triggerClass, popoverClass, keys) {
  const activeTrace = [];
  const trigger = dialog(page).locator(triggerClass);
  const popover = page.locator(popoverClass);
  for (const key of keys) {
    await trigger.click();
    const field = popover.getByRole('searchbox');
    await expectSoon(field).toBeFocused();
    for (let step = 0; step < 9; step++) {
      await page.keyboard.press(key);
      const focus = await dialog(page).evaluate((el) => {
        const active = document.activeElement;
        const portal = active?.closest('[data-multica-owner]');
        const owner = el.getAttribute('data-multica-owner') ?? el.parentElement?.getAttribute('data-multica-owner') ?? el.getAttribute('aria-labelledby');
        return { inside: el.contains(active), owned: !!owner && portal?.getAttribute('data-multica-owner') === owner && !!portal?.checkVisibility(), active: active?.tagName, label: active?.getAttribute('aria-label'), className: String(active?.className) };
      });
      activeTrace.push({ key, step: step + 1, ...focus });
      assert.ok(focus.inside || focus.owned, `${key} escaped the active dialog/owned portal: ${JSON.stringify(activeTrace)}`);
    }
    // A Tab path may either retain the popover or dismiss it into its dialog.
    // Reset at its own trigger in either case; verify Escape separately below.
    if (await popover.isVisible()) await trigger.click();
    await expectSoon(popover).toBeHidden();
  }
  await trigger.click();
  await expectSoon(popover.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expectSoon(popover).toBeHidden();
  await expectSoon(dialog(page)).toBeVisible();
  await expectSoon(trigger).toBeFocused();
  return activeTrace;
}

async function font(locator, size) {
  await expectSoon(locator).toBeVisible();
  const actual = await locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  assert.equal(actual, size, `unexpected font size for ${await locator.evaluate((el) => el.getAttribute('aria-label') ?? el.textContent.trim() ?? el.tagName)}`);
  return actual;
}

async function compactFocus(locator, minSize = 16) {
  const read = () => locator.evaluate((el) => ({ font: parseFloat(getComputedStyle(el).fontSize), width: innerWidth, scroll: document.documentElement.scrollWidth, bounds: el.getBoundingClientRect().toJSON() }));
  const before = await read();
  await locator.focus();
  await expectSoon(locator).toBeFocused();
  const after = await read();
  for (const result of [before, after]) {
    assert.ok(result.font >= minSize, `expected compact input ≥${minSize}px: ${JSON.stringify(result)}`);
    assert.ok(result.scroll <= result.width + 1 && result.bounds.left >= -1 && result.bounds.right <= result.width + 1, `input or page overflows: ${JSON.stringify(result)}`);
  }
  assert.equal(after.bounds.width, before.bounds.width, 'focusing moved or resized the input');
  return { before, after };
}

async function verifyTeamSelection(page, selected) {
  const chosen = exactTab(page, selected);
  assert.equal(await chosen.getAttribute('aria-selected'), 'true', `${selected} not selected after keyboard navigation`);
  await expectSoon(chosen).toBeFocused();
  const tabs = page.locator('.multica-team-tabs').getByRole('tab');
  const props = await tabs.evaluateAll((items) => items.map((el) => ({ id: el.id, controls: el.getAttribute('aria-controls'), index: el.tabIndex, selected: el.getAttribute('aria-selected') === 'true' })));
  assert.ok(props.every(({ id, controls, index, selected: active }) => id && controls && index === (active ? 0 : -1)), `invalid Team roving tabindex/relationships: ${JSON.stringify(props)}`);
  assert.equal(new Set(props.map(({ controls }) => controls)).size, props.length, 'Team tabs share a tabpanel id');
  const selectedPanel = page.getByRole('tabpanel', { name: selected, exact: true });
  await expectSoon(selectedPanel).toBeVisible();
  await expectSoon(selectedPanel).toHaveAttribute('id', await chosen.getAttribute('aria-controls'));
  await expectSoon(selectedPanel).toHaveAttribute('aria-labelledby', await chosen.getAttribute('id'));
  return props;
}

function holdRuntime(state) {
  const { promise, resolve } = Promise.withResolvers();
  state.runtimeGate = { promise, release: resolve };
}

export const interactionChecks = {
  'fixture-update': { kind: 'issues', async run(page, state) {
    const initial = state.issue.revision;
    const first = await setPriority(page, 'urgent');
    const second = await setPriority(page, 'medium');
    assert.deepEqual([first, second], [initial + 1, initial + 2]);
    return { initial, first, second, priority: await priority(page).inputValue() };
  } },
  'draft-priority': { kind: 'issues', async run(page) {
    await description(page).fill(draft);
    const revision = await setPriority(page, 'urgent');
    await expectSoon(description(page), 'unrelated priority revision overwrote the description draft').toHaveValue(draft);
    return { revision, draft: await description(page).inputValue() };
  } },
  'draft-refresh': { kind: 'issues', async run(page, state) {
    await expectSoon(description(page)).toHaveValue(state.issue.description);
    await description(page).fill(draft);
    const revision = ++state.issue.revision;
    state.outbox = [{ seq: 1, workspaceId: state.workspaceId, type: 'issue.updated', entityId: state.issue.id, entityVersion: revision, occurredAt: new Date().toISOString() }];
    await expectSoon(detail(page).getByText(`Revision ${revision}`, { exact: true })).toBeVisible({ timeout: 6000 });
    await render(page);
    await expectSoon(description(page), 'background issue.updated event overwrote the description draft').toHaveValue(draft);
    await description(page).fill(`${draft} with an edit after the refresh`);
    const [response] = await Promise.all([responseTo(page, 'issue.update'), save(page).click()]);
    assert.equal(response.status(), 200);
    await expectSoon(save(page)).toBeDisabled();
    assert.equal(state.issue.description, `${draft} with an edit after the refresh`);
    return { revision, saved: state.issue.description };
  } },
  'draft-switch': { kind: 'issues', async run(page, state) {
    await description(page).fill(draft);
    const other = state.issues[1];
    await wrap(page).locator('.multica-issue-link').filter({ hasText: other.identifier }).click();
    await expectSoon(dialog(page), 'switching tasks must not silently discard text').toBeVisible();
    await dialog(page).getByRole('button', { name: /discard/i }).click();
    await expectSoon(detail(page).getByRole('heading', { name: other.title, exact: true })).toBeVisible();
    await expectSoon(description(page)).toHaveValue(other.description);
    return { issue: other.identifier, description: other.description };
  } },
  'draft-conflict': { kind: 'issues', async run(page, state) {
    await description(page).fill(draft);
    state.issue.description = 'Remote description changed after draft editing began';
    const remoteRevision = ++state.issue.revision;
    state.outbox = [{ seq: 1, workspaceId: state.workspaceId, type: 'issue.updated', entityId: state.issue.id, entityVersion: remoteRevision, occurredAt: new Date().toISOString() }];
    await expectSoon(detail(page).getByText(`Revision ${remoteRevision}`, { exact: true })).toBeVisible({ timeout: 6000 });
    await render(page);
    const editor = description(page);
    await expectSoon(editor).toHaveValue(draft);
    await expectSoon(detail(page).getByText(/description.*(?:changed|updated).*elsewhere/i)).toBeVisible();
    const [response] = await Promise.all([responseTo(page, 'issue.update'), save(page).click()]);
    assert.equal(response.status(), 409, 'saving an old draft must use the revision that was edited');
    assert.equal((await response.json()).error?.code, 'revision_conflict');
    await expectSoon(detail(page).getByText('This item changed elsewhere. Refresh and try again.', { exact: true })).toBeVisible();
    await expectSoon(editor).toHaveValue(draft);
    await detail(page).getByRole('button', { name: /discard/i }).click();
    await expectSoon(editor).toHaveValue(state.issue.description);
    return { remoteRevision, description: await editor.inputValue() };
  } },
  'layout-detail-1280': { kind: 'issues', run: (page) => checkCompact(page, 1280, true) },
  'layout-detail-900': { kind: 'issues', run: (page) => checkCompact(page, 900, true) },
  'layout-narrow-375': { kind: 'issue-list', run: (page) => checkCompact(page, 375, false) },
  'layout-wide': { kind: 'issue-list', run: checkWide },
  'layout-boundary': { kind: 'issue-list', async run(page) {
    await expectSoon(wrap(page).locator('.multica-issue-link').first()).toBeVisible();
    const samples = [];
    // Constrain the panel, not the viewport: this exercises the real ResizeObserver.
    for (const width of [721, 720, 719, 720]) {
      const actual = await panel(page).evaluate((el, width) => {
        Object.assign(el.style, { width: `${width}px`, minWidth: '0', maxWidth: 'none', boxSizing: 'content-box' });
        return new Promise((resolve) => {
          const observer = new ResizeObserver(([entry]) => { observer.disconnect(); resolve(entry.contentRect.width); });
          observer.observe(el);
        });
      }, width);
      assert.equal(actual, width, 'boundary fixture did not produce the requested panel width');
      const shape = width < 720 ? 'ul' : 'table';
      await expectSoon(wrap(page).locator(`:scope > ${shape}`), `${width}px panel requires ${shape}`).toBeVisible();
      await expectSoon(wrap(page).locator(`:scope > ${shape === 'ul' ? 'table' : 'ul'}`)).toHaveCount(0);
      samples.push({ width: actual, shape });
    }
    return samples;
  } },
  'layout-compact-actions': { kind: 'issue-list', async run(page) {
    await resize(page, 375);
    const row = wrap(page).locator(':scope > ul > li').filter({ hasText: 'MUL-148' });
    const status = row.getByRole('combobox', { name: /Status/ });
    const [response] = await Promise.all([responseTo(page, 'issue.update'), status.selectOption('in_review')]);
    assert.equal(response.status(), 200);
    await expectSoon(status).toHaveValue('in_review');
    await row.locator('.multica-issue-link').click();
    await expectSoon(detail(page).locator('h1')).toBeVisible();
    await button(detail(page), 'Close issue').click();
    await row.locator('.multica-latest-run').click();
    await expectSoon(page.locator('.multica-transcript')).toBeVisible();
    return { updated: true, openedDetail: true, openedRun: true };
  } },
  'primary-runnable': { kind: 'issues', async run(page) {
    await expectSoon(button(detail(page), 'Run now')).toBeEnabled();
    await detail(page).getByRole('textbox', { name: 'Leave a comment' }).fill('A ready comment competing with run');
    return checkPrimary(page, 'Run now');
  } },
  'primary-comment': { kind: 'issues', setup(state) { state.issue.assigneeId = null; state.issue.assigneeType = null; }, async run(page) {
    await expectSoon(button(detail(page), 'Run now')).toBeDisabled();
    await detail(page).getByRole('textbox', { name: 'Leave a comment' }).fill('A ready comment as the only available action');
    return checkPrimary(page, 'Comment');
  } },
  'primary-empty': { kind: 'issue-list', setup(state) { state.issues = []; }, async run(page) {
    await expectSoon(page.getByText('No issues in this workspace', { exact: true })).toBeVisible();
    return checkPrimary(page, 'New issue');
  } },
  'primary-team': { kind: 'team', async run(page) {
    return checkPrimary(page, 'New agent');
  } },
  'confirm-about': { kind: 'issue-list', async run(page) {
    await resize(page, 375);
    await button(shell(page), 'About Multica').click();
    const result = await confirmMargins(page);
    await expectSoon(button(dialog(page), 'Close dialog')).toBeInViewport({ ratio: 1 });
    await button(dialog(page), 'Close').click();
    await expectSoon(dialog(page)).toBeHidden();
    return result;
  } },
  'confirm-delete': { kind: 'issues', async run(page) {
    await resize(page, 375);
    await button(detail(page), 'Delete').click();
    const result = await confirmMargins(page);
    await expectSoon(dialog(page).locator('.multica-delete-confirm')).toBeInViewport({ ratio: 1 });
    await expectSoon(button(dialog(page), 'Delete permanently')).toBeInViewport({ ratio: 1 });
    return result;
  } },
  'confirm-discard': { kind: 'team-nested-confirm', async run(page) {
    await resize(page, 375);
    const result = await confirmMargins(page);
    await expectSoon(button(dialog(page), 'Discard changes')).toBeInViewport({ ratio: 1 });
    return result;
  } },
  'confirm-agent-fullscreen': { kind: 'team-agent-modal', async run(page) {
    await resize(page, 375);
    const rect = await dialog(page).boundingBox();
    assert.ok(rect && rect.width >= 374 && rect.height >= 799, `complex agent form should still be fullscreen: ${JSON.stringify(rect)}`);
    await expectSoon(dialog(page).locator('.multica-modal-footer')).toBeInViewport({ ratio: 1 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'fullscreen form overflows page');
    return { rect };
  } },
  'focus-model': { kind: 'team-agent-modal', run: (page) => checkTabScope(page, '.multica-model-trigger', '.multica-model-popover', ['Tab', 'Shift+Tab']) },
  'focus-members': { kind: 'team-squad-modal', run: (page) => checkTabScope(page, '.multica-multi-trigger', '.multica-multi-popover', ['Tab', 'Shift+Tab']) },
  'focus-nested-escape': { kind: 'team-nested-confirm', async run(page) {
    await expectSoon(page.locator('.multica-modal')).toHaveCount(2);
    for (const key of ['Tab', 'Shift+Tab', 'Shift+Tab', 'Tab']) {
      await page.keyboard.press(key);
      assert.equal(await dialog(page).evaluate((element) => element.contains(document.activeElement)), true, 'focus left the topmost confirmation');
    }
    await page.keyboard.press('Escape');
    await expectSoon(page.locator('.multica-modal')).toHaveCount(1);
    await expectSoon(button(dialog(page), 'Cancel')).toBeFocused();
    // The underlying dirty form remains editable; another Escape requests
    // cancellation (and the user still has to confirm losing changes).
    await dialog(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Still editing');
    await page.keyboard.press('Escape');
    await expectSoon(page.locator('.multica-modal')).toHaveCount(2);
    await button(dialog(page), 'Discard changes').click();
    await expectSoon(page.locator('.multica-modal')).toHaveCount(0);
    await expectSoon(button(shell(page), 'New agent')).toBeFocused();
    return { focusReturned: true };
  } },
  'fonts-desktop': { kind: 'issue-list', async run(page) {
    const sizes = [await font(button(shell(page), 'New issue'), 14), await font(search(page), 14), await font(page.locator('.multica-issue-filters select').first(), 14)];
    await button(shell(page), 'New issue').click();
    sizes.push(await font(dialog(page).locator('input:not([type="hidden"])').first(), 14));
    const elements = await page.locator('section.multica-plugin *, .multica-modal *').evaluateAll((items) => items.filter((el) => el.checkVisibility() && [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim())).map((el) => ({ font: parseFloat(getComputedStyle(el).fontSize), text: el.textContent.trim().slice(0, 60) })));
    assert.ok(elements.length);
    assert.deepEqual(elements.filter(({ font }) => font < 12), [], 'visible desktop text under 12px');
    return { sizes, minimum: Math.min(...elements.map(({ font }) => font)) };
  } },
  'fonts-compact-search': { kind: 'issue-list', async run(page) { await resize(page, 375); return compactFocus(search(page)); } },
  'fonts-compact-inbox': { kind: 'inbox-list', async run(page) {
    await resize(page, 375);
    // Inbox has choice-only filters; the 16px text-entry rule doesn't apply to selects.
    return compactFocus(page.locator('.multica-inbox-filters select').first(), 12);
  } },
  'fonts-compact-comment': { kind: 'issues', async run(page) {
    await resize(page, 375);
    return compactFocus(detail(page).getByRole('textbox', { name: 'Leave a comment' }));
  } },
  'team-arrow': { kind: 'team', async run(page) {
    await exactTab(page, 'Agents').focus();
    await page.keyboard.press('ArrowRight');
    const runtimeTabs = await verifyTeamSelection(page, 'Runtimes');
    await page.keyboard.press('ArrowLeft');
    await verifyTeamSelection(page, 'Agents');
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'tab', 'Tab stopped on a second Team tab');
    return runtimeTabs;
  } },
  'team-home-end': { kind: 'team', async run(page) {
    await exactTab(page, 'Agents').focus();
    await page.keyboard.press('End');
    const last = await page.locator('.multica-team-tabs').getByRole('tab').last().innerText();
    const end = await verifyTeamSelection(page, last);
    await page.keyboard.press('Home');
    const home = await verifyTeamSelection(page, 'Agents');
    return { end, home };
  } },
  'runtime-pending': { kind: 'issue-list', setup: holdRuntime, async run(page, state) {
    await expectSoon.poll(() => state.runtimeRequests).toBeGreaterThan(0);
    const indicator = shell(page).locator('.multica-status-pill');
    const text = await indicator.innerText();
    assert.match(text, /(?:detect|load|check).*(?:runtime)/i, `an unresolved query must say it is loading, got: ${text}`);
    assert.doesNotMatch(text, /\d+\s*\/\s*\d+/);
    await expectSoon(shell(page).getByRole('status').filter({ hasText: text })).toBeVisible();
    state.runtimeGate.release('online');
    await expectSoon(indicator).toContainText('2/5');
    return { pending: text, success: await indicator.innerText() };
  } },
  'runtime-error': { kind: 'issue-list', setup: holdRuntime, async run(page, state) {
    await expectSoon.poll(() => state.runtimeRequests).toBeGreaterThan(0);
    state.runtimeGate.release('reject');
    const indicator = shell(page).locator('.multica-status-pill');
    // React Query can perform retries at 1, 2, then 4 seconds before surfacing the error.
    await expectSoon(indicator, 'rejected runtime.list must not look like 0/0 offline').toContainText(/unavailable/i, { timeout: 10000 });
    const text = await indicator.innerText();
    assert.doesNotMatch(text, /\d+\s*\/\s*\d+/);
    await resize(page, 375);
    await expectSoon(indicator).toBeInViewport({ ratio: 1 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'runtime recovery overflowed the compact header');
    await shell(page).getByRole('button', { name: /runtime.*unavailable|unavailable.*runtime/i }).click();
    await expectSoon(exactTab(page, 'Runtimes')).toHaveAttribute('aria-selected', 'true');
    return { text, enteredTeamRuntime: true };
  } },
  'runtime-success': { kind: 'issue-list', async run(page) {
    const indicator = shell(page).locator('.multica-status-pill');
    await expectSoon(indicator).toContainText('2/5');
    await resize(page, 375);
    await expectSoon(indicator).toBeInViewport({ ratio: 1 });
    return { status: await indicator.innerText() };
  } },
};
