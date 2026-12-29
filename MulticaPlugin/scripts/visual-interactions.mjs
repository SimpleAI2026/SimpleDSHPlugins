import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { openMockedContextPage } from './visual-check.mjs';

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
/** The description is read-only until edited. */
const editDescription = async (page) => {
  if (!await description(page).isVisible().catch(() => false)) await detail(page).locator('.multica-description').getByRole('button', { name: /^(Edit|Add description)$/ }).click();
};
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

async function checkPrimary(page, expected, scope = shell(page)) {
  let snapshot;
  await expectSoon.poll(async () => {
    snapshot = await scope.evaluate((root) => {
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

const MATRIX_LOCALES = {
  en: JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8')),
  'zh-CN': JSON.parse(readFileSync(new URL('../locale/zh-CN.json', import.meta.url), 'utf8')),
};
const expectMatrix = expect.configure({ timeout: 10000 });

function matrixT(language) {
  return (key) => {
    const value = MATRIX_LOCALES[language]?.[key];
    if (!value) throw new Error(`Missing matrix locale key: ${language}/${key}`);
    return value;
  };
}

function pushFixtureEvent(state, type, entityId, entityVersion = 1) {
  const outbox = state.outbox ?? (state.outbox = []);
  const maxExisting = outbox.reduce((max, event) => Math.max(max, Number(event.seq) || 0), 0);
  state.outboxSeq = Math.max(state.outboxSeq ?? 0, maxExisting) + 1;
  outbox.push({ seq: state.outboxSeq, workspaceId: state.workspaceId, type, entityId, entityVersion, occurredAt: new Date().toISOString(), payload: {} });
}

function contrastSamplesInPage() {
  const ctx2d = document.createElement('canvas').getContext('2d');
  const toRgba = (value) => {
    ctx2d.fillStyle = '#000000';
    ctx2d.fillStyle = value || 'rgba(0,0,0,0)';
    const norm = ctx2d.fillStyle;
    if (norm.startsWith('#')) {
      const hex = norm.slice(1);
      const full = hex.length === 3 || hex.length === 4 ? [...hex].map((c) => c + c).join('') : hex;
      return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16), full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1];
    }
    const match = norm.match(/rgba?\(([^)]+)\)/);
    if (!match) return [0, 0, 0, 1];
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  };
  const compose = (top, bottom) => top[3] >= 1 ? top : [top[0] * top[3] + bottom[0] * (1 - top[3]), top[1] * top[3] + bottom[1] * (1 - top[3]), top[2] * top[3] + bottom[2] * (1 - top[3]), 1];
  const luminance = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const effectiveBg = (el) => {
    const chain = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement ?? node.getRootNode().host) chain.push(node);
    let bg = [255, 255, 255, 1];
    for (const node of chain.reverse()) bg = compose(toRgba(getComputedStyle(node).backgroundColor), bg);
    return bg;
  };
  const measure = (label, el) => {
    const style = getComputedStyle(el);
    const bg = effectiveBg(el);
    const fg = compose(toRgba(style.color), bg);
    const l1 = luminance(fg);
    const l2 = luminance(bg);
    return { label, ratio: Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100, color: style.color, background: `rgba(${bg.map((v) => Math.round(v)).join(',')})` };
  };
  const rootEl = document.querySelector('section.multica-plugin') ?? document.body;
  const samples = [];
  const scopes = [rootEl, ...Array.from(document.querySelectorAll('.multica-modal-backdrop, .multica-popover')), ...Array.from(document.querySelectorAll('multica-agent-chat'), (el) => el.shadowRoot)];
  const seen = new Set();
  const realSelectors = [
    '.multica-badge-info', '.multica-badge-warning', '.multica-badge-success', '.multica-badge-danger',
    '.multica-priority-indicator', '.sc-ext-user .sc-bubble', '.sc-ext-md', '.multica-notice .multica-notice-body',
    '.multica-btn-danger', '.multica-related-link',
  ];
  for (const selector of realSelectors) {
    let taken = 0;
    for (const scope of scopes) {
      for (const el of scope.querySelectorAll(selector)) {
        if (seen.has(el) || taken >= 2) continue;
        const visible = el.checkVisibility ? el.checkVisibility() : true;
        if (!visible) continue;
        seen.add(el);
        taken += 1;
        samples.push(measure(`real:${selector}`, el));
      }
    }
  }
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:400px;pointer-events:none;';
  try {
    const badgeProbes = [['info', 'Info badge'], ['warning', 'Warning badge'], ['success', 'Success badge'], ['danger', 'Danger badge'], ['neutral', 'Neutral badge']];
    for (const [tone, text] of badgeProbes) {
      const badge = document.createElement('span');
      badge.className = `multica-badge multica-badge-${tone}`;
      badge.textContent = text;
      host.appendChild(badge);
    }
    for (const priority of ['urgent', 'high', 'medium']) {
      const indicator = document.createElement('span');
      indicator.className = 'multica-priority-indicator';
      indicator.setAttribute('data-priority', priority);
      const label = document.createElement('span');
      label.textContent = `${priority} priority`;
      indicator.appendChild(label);
      host.appendChild(indicator);
    }
    for (const tone of ['info', 'warning', 'success', 'error']) {
      const notice = document.createElement('div');
      notice.className = `multica-notice multica-banner-${tone}`;
      const wrap = document.createElement('div');
      const body = document.createElement('div');
      body.className = 'multica-notice-body';
      body.textContent = `${tone} notice sample`;
      wrap.appendChild(body);
      notice.appendChild(wrap);
      host.appendChild(notice);
    }
    rootEl.appendChild(host);
    for (const badge of host.querySelectorAll('.multica-badge')) samples.push(measure(`probe:badge:${badge.className}`, badge));
    for (const indicator of host.querySelectorAll('.multica-priority-indicator')) samples.push(measure(`probe:priority:${indicator.getAttribute('data-priority')}`, indicator.querySelector('span')));
    for (const body of host.querySelectorAll('.multica-notice-body')) samples.push(measure(`probe:notice:${body.textContent.slice(0, 6)}`, body));
    const dangerBtn = document.createElement('button');
    dangerBtn.type = 'button';
    dangerBtn.className = 'multica-btn multica-btn-danger';
    dangerBtn.textContent = 'Danger action';
    host.appendChild(dangerBtn);
    const linkBtn = document.createElement('button');
    linkBtn.type = 'button';
    linkBtn.className = 'multica-related-link';
    linkBtn.textContent = 'Related action';
    host.appendChild(linkBtn);
    samples.push(measure('probe:btn-danger', dangerBtn));
    samples.push(measure('probe:related-link', linkBtn));
  } finally {
    host.remove();
  }
  return { count: samples.length, minRatio: samples.length ? Math.min(...samples.map((s) => s.ratio)) : null, failures: samples.filter((s) => s.ratio < 4.5), samples: samples.filter((s) => s.ratio < 4.6) };
}

async function assertContrast(page, context, ctx) {
  const result = await page.evaluate(contrastSamplesInPage);
  assert.ok(result.count >= 12, `${context}: expected contrast samples, got ${result.count}`);
  assert.deepEqual(result.failures, [], `${context}: text contrast below 4.5: ${JSON.stringify(result.failures)}`);
  if (result.minRatio !== null) ctx.minContrast = Math.min(ctx.minContrast, result.minRatio);
}

async function assertScenarioBasics(page, context, ctx) {
  const report = await page.evaluate(() => {
    const root = document.querySelector('section.multica-plugin');
    const scopes = [root, ...Array.from(document.querySelectorAll('.multica-modal-backdrop, .multica-popover'))].filter(Boolean);
    const unnamed = [];
    const seen = new Set();
    for (const scope of scopes) {
      for (const el of scope.querySelectorAll('button, [role="button"], [role="menuitem"]')) {
        if (seen.has(el)) continue;
        const visible = el.checkVisibility ? el.checkVisibility() : true;
        if (!visible) continue;
        seen.add(el);
        const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
        const name = (el.getAttribute('aria-label') || '').trim() || labelledBy || (el.textContent || '').trim() || (el.getAttribute('title') || '').trim();
        if (!name) unnamed.push(el.outerHTML.slice(0, 160));
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, unnamed };
  });
  assert.ok(report.scrollWidth <= report.innerWidth + 1, `${context}: document horizontal overflow ${report.scrollWidth} > ${report.innerWidth}`);
  assert.deepEqual(report.unnamed, [], `${context}: clickable controls missing accessible name: ${JSON.stringify(report.unnamed)}`);
  await assertContrast(page, context, ctx);
}

async function assertBoxInViewport(locator, label) {
  const info = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, vw: window.innerWidth, vh: window.innerHeight };
  });
  assert.ok(info.width > 0 && info.height > 0 && info.left >= -1 && info.top >= -1 && info.right <= info.vw + 1 && info.bottom <= info.vh + 1, `${label} outside viewport: ${JSON.stringify(info)}`);
  return info;
}

async function applyCombination(page, theme, language, width) {
  await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
  await page.evaluate((dark) => {
    document.body.toggleAttribute('data-ds-dark-theme', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, theme === 'dark');
  await page.locator('.multica-language-select').selectOption(language);
  await expectMatrix(page.locator('section.multica-plugin')).toHaveAttribute('lang', language);
  await render(page);
}

async function selectTeamTab(page, tabName) {
  const tab = page.locator('.multica-team-tabs').getByRole('tab', { name: tabName, exact: true });
  await tab.click();
  await expectMatrix(tab).toHaveAttribute('aria-selected', 'true');
}

async function ensureTeamListVisible(page) {
  const back = page.locator('.multica-team-panel:not([hidden]) .multica-team-mobile-back').first();
  if (await back.isVisible().catch(() => false)) await back.click();
}

async function openFixtureIssue(page, t) {
  const link = page.locator('.multica-issue-link').filter({ hasText: 'MUL-148' }).first();
  if (!(await link.isVisible().catch(() => false))) {
    const closeBtn = page.locator('.multica-issue-detail button[aria-label]').filter({ has: page.locator('svg') }).first();
    const labelledClose = page.locator(`.multica-issue-detail button[aria-label="${t('issues.detail.closeAria')}"]`).first();
    if (await labelledClose.isVisible().catch(() => false)) await labelledClose.click();
    else if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
  }
  await link.click();
  await expectMatrix(page.locator('.multica-issue-detail h1')).toBeVisible();
}

async function scenarioInboxUnselected(page, ctx) {
  const { t, width } = ctx;
  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await expectMatrix(page.locator('.multica-inbox-page')).toBeVisible();
  const detailClose = page.locator(`.multica-inbox-detail button[aria-label="${t('issues.detail.closeAria')}"]`).first();
  if (await detailClose.isVisible().catch(() => false)) {
    await detailClose.click();
  } else if (await page.locator('.multica-inbox-tabs [role="tab"]').first().isVisible().catch(() => false)) {
    await page.locator('.multica-inbox-tabs [role="tab"]').first().click();
  }
  await expectMatrix(page.locator('.multica-inbox-page.has-detail')).toHaveCount(0);
  const list = page.locator('.multica-inbox-list-panel');
  const empty = page.locator('.multica-inbox-detail-empty');
  await expectMatrix(list).toBeVisible();
  if (width >= 900) {
    await expectMatrix(empty).toBeVisible();
    const [l, e] = await Promise.all([list.boundingBox(), empty.boundingBox()]);
    assert.ok(e.x >= l.x + l.width - 2 && Math.min(l.y + l.height, e.y + e.height) - Math.max(l.y, e.y) > 0, `inbox unselected empty must occupy detail column at ${width}px: ${JSON.stringify({ l, e })}`);
  } else {
    await expectMatrix(empty).toBeHidden();
    assert.equal(await empty.evaluate((el) => getComputedStyle(el).display), 'none', `narrow inbox empty placeholder must be display:none at ${width}px`);
  }
}

async function scenarioMembersScroll(page, ctx) {
  const { t } = ctx;
  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.members'));
  const scroller = page.locator('.multica-member-scroll');
  await expectMatrix(scroller).toBeVisible();
  await expectMatrix(scroller.locator('.multica-member-card').first()).toBeVisible();
  const metrics = await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }; });
  assert.ok(metrics.scrollHeight > metrics.clientHeight, `Members list must scroll with many members: ${JSON.stringify(metrics)}`);
  await expectMatrix.poll(async () => scroller.evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight))).toBeLessThanOrEqual(2);
  const buttons = scroller.locator('.multica-member-guide .multica-detail-actions button');
  const count = await buttons.count();
  assert.ok(count >= 2, 'member guide bottom action buttons exist');
  const boxes = [];
  for (let i = 0; i < count; i += 1) {
    const btn = buttons.nth(i);
    await btn.scrollIntoViewIfNeeded();
    const check = await btn.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const c = el.closest('.multica-member-scroll').getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { r: r.toJSON(), c: c.toJSON(), vh: window.innerHeight, vw: window.innerWidth, hitOk: !!hit && (el === hit || el.contains(hit)) };
    });
    assert.ok(check.r.top >= check.c.top - 1 && check.r.bottom <= check.c.bottom + 1 && check.r.left >= check.c.left - 1 && check.r.right <= check.c.right + 1 && check.r.top >= -1 && check.r.bottom <= check.vh + 1 && check.hitOk, `bottom action button ${i} not fully visible/clickable in scroll container: ${JSON.stringify(check)}`);
    boxes.push(check.r);
  }
  return { ...metrics, bottomOffset: 0, buttonBoxes: boxes.length };
}

async function scenarioModalInset(page, ctx, state) {
  const { t, width } = ctx;
  state.workspaceCreateFailures = 1;
  await page.getByRole('button', { name: t('shell.workspace.create.action'), exact: true }).click();
  const modal = page.locator('.multica-modal[role="dialog"]').last();
  await expectMatrix(modal).toBeVisible();
  await modal.locator('#multica-workspace-create-name').fill(`Matrix workspace ${ctx.comboIndex}`);
  await page.locator('label[for="multica-workspace-create-name"]').click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'multica-workspace-create-name', 'clicking field label focuses input in real Chrome');
  await modal.locator('.multica-modal-footer button[type="submit"]').click();
  const notice = modal.locator('.multica-notice');
  await expectMatrix(notice).toBeVisible();
  await expectMatrix.poll(() => modal.evaluate((el) => el.getAttribute('data-busy') !== 'true')).toBe(true);
  const lefts = await modal.evaluate((el) => {
    const left = (selector) => el.querySelector(selector)?.getBoundingClientRect().left ?? null;
    return { title: left('.multica-modal-header h2'), label: left('.multica-field-label'), field: left('.multica-field'), notice: left('.multica-notice') };
  });
  for (const value of Object.values(lefts)) assert.notEqual(value, null, 'modal inset targets rendered');
  assert.ok(Math.max(...Object.values(lefts)) - Math.min(...Object.values(lefts)) <= 1, `modal title/label/field/notice left inset differs: ${JSON.stringify(lefts)}`);
  const rect = await modal.boundingBox();
  assert.ok(rect.x >= 15.9 && width - rect.x - rect.width >= 15.9, `confirm dialog must keep >=16px side margins: ${JSON.stringify({ rect, width })}`);
  await modal.locator('.multica-modal-footer').getByRole('button', { name: t('common.cancel'), exact: true }).click();
  await expectMatrix(page.locator('.multica-modal[role="dialog"]')).toHaveCount(0);
}

async function scenarioBordersAndIssueLayout(page, ctx, state) {
  const { t, width } = ctx;
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await openFixtureIssue(page, t);
  const related = page.locator('.multica-related-link');
  await expectMatrix(related.first()).toBeVisible();
  assert.ok(await related.count() >= 2, 'fixture renders at least two related links');
  const borders = await related.evaluateAll((items) => items.map((item) => ({ top: parseFloat(getComputedStyle(item).borderTopWidth), bottom: parseFloat(getComputedStyle(item).borderBottomWidth) })));
  for (let index = 1; index < borders.length; index += 1) {
    assert.ok(borders[index - 1].bottom + borders[index].top < 2, `adjacent related rows form a double border: ${JSON.stringify(borders)}`);
  }

  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.agents'));
  await ensureTeamListVisible(page);
  const selectedRow = page.locator('.multica-team-list-row[aria-pressed="true"]').first();
  await expectMatrix(selectedRow).toBeVisible();
  const rowBorders = await selectedRow.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth];
  });
  assert.deepEqual(rowBorders, ['0px', '0px', '0px', '0px'], `selected list row must not draw outer border: ${rowBorders}`);

  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await openFixtureIssue(page, t);
  if (width >= 900) {
    await expectMatrix(wrap(page).locator(':scope > ul > li').filter({ hasText: 'MUL-148' })).toBeVisible();
    await expectMatrix(detail(page).locator('h1')).toBeVisible();
    const [listBox, detailBox, wrapMetrics] = await Promise.all([
      panel(page).boundingBox(),
      detail(page).boundingBox(),
      wrap(page).evaluate((el) => ({ clientWidth: el.clientWidth, scrollWidth: el.scrollWidth })),
    ]);
    assert.ok(detailBox.x >= listBox.x + listBox.width - 2 && Math.min(listBox.y + listBox.height, detailBox.y + detailBox.height) - Math.max(listBox.y, detailBox.y) > 0, `900px+ tasks list and detail must sit side by side: ${JSON.stringify({ listBox, detailBox })}`);
    assert.ok(wrapMetrics.scrollWidth <= wrapMetrics.clientWidth + 1, `issue list overflows horizontally at ${width}px: ${JSON.stringify(wrapMetrics)}`);
    const row = wrap(page).locator(':scope > ul > li').filter({ hasText: 'MUL-148' });
    for (const field of [row.locator('.multica-issue-link'), row.locator('select').first(), row.locator('.multica-latest-run')]) {
      await horizontallyVisible(field, wrap(page));
    }
    assert.equal(await row.locator(':is(button,a,select) :is(button,a,select)').count(), 0, 'no nested interactive controls in compact issue row');
    const closeBtn = page.locator(`.multica-issue-detail button[aria-label="${t('issues.detail.closeAria')}"]`).first();
    await closeBtn.click();
    await expectMatrix(detail(page)).toHaveCount(0);
    const panelWidth = await panel(page).evaluate((el) => el.clientWidth);
    assert.ok(panelWidth >= 720, `list panel width must be >=720px for wide table: ${panelWidth}`);
    await checkWide(page);
  }
  return { relatedBorders: borders.length, selectedRowBorders: rowBorders };
}

async function scenarioArchiveRetry(page, ctx, state) {
  const { t } = ctx;
  const template = state.agents.find((agent) => !agent.archivedAt) ?? state.agents[0];
  const archiveTarget = { ...structuredClone(template), id: crypto.randomUUID(), name: `Matrix Archive Target ${ctx.comboIndex}`, archivedAt: null, workload: 'idle' };
  state.agents.push(archiveTarget);
  pushFixtureEvent(state, 'agent.created', archiveTarget.id, 1);

  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.agents'));
  await ensureTeamListVisible(page);
  const row = page.locator('.multica-team-list-row').filter({ hasText: archiveTarget.name }).first();
  await expectMatrix(row).toBeVisible();
  await row.click();
  const detailEl = page.locator('.multica-team-panel:not([hidden]) article.multica-team-detail').last();
  await expectMatrix(detailEl.locator('h2').first()).toHaveText(archiveTarget.name);

  state.agentArchiveFailures = 1;
  await detailEl.locator('.multica-detail-actions .multica-menu-trigger').click();
  await page.getByRole('menuitem', { name: t('team.archive'), exact: true }).click();
  const confirmDialog = page.locator('.multica-modal[role="dialog"]').last();
  await expectMatrix(confirmDialog).toBeVisible();
  const confirmButton = confirmDialog.locator('.multica-modal-footer').getByRole('button', { name: t('team.archive'), exact: true });
  await confirmButton.click();
  await expectMatrix(confirmDialog.locator('[role="alert"]')).toBeVisible();
  await expectMatrix.poll(() => confirmDialog.evaluate((el) => el.getAttribute('data-busy') !== 'true')).toBe(true);
  await expectMatrix(confirmButton).toBeEnabled();
  await assertContrast(page, `archive-alert-${ctx.comboIndex}`, ctx);
  await confirmButton.click();
  await expectMatrix(confirmDialog).toBeHidden();
  assert.ok(state.agents.find((agent) => agent.id === archiveTarget.id)?.archivedAt, 'retry archive mock success archives target agent');
}

async function scenarioAgentChat(page, ctx, state) {
  const { t, language, theme, width } = ctx;
  const targetAgent = state.agents.find((agent) => agent.id === state.agentId && !agent.archivedAt) ?? state.agents.find((agent) => !agent.archivedAt && agent.runtimeId);
  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.agents'));
  await ensureTeamListVisible(page);
  const row = page.locator('.multica-team-list-row').filter({ hasText: targetAgent.name }).first();
  await expectMatrix(row).toBeVisible();
  await row.click();
  const detailEl = page.locator('.multica-team-panel:not([hidden]) article.multica-team-detail').last();
  await expectMatrix(detailEl.locator('h2').first()).toHaveText(targetAgent.name);
  const panelLoc = detailEl.locator('.multica-chat-panel');
  await expectMatrix(panelLoc).toBeVisible();
  const panelRect = await panelLoc.boundingBox();
  assert.ok(panelRect.height >= 300 && panelRect.height <= 561, `inline chat panel height must be bounded: ${JSON.stringify(panelRect)}`);

  const tailHeading = detailEl.locator(':scope > section.multica-team-section').last().locator('h2').first();
  await tailHeading.scrollIntoViewIfNeeded();
  await expectMatrix(tailHeading).toBeVisible();
  const tailVisible = await tailHeading.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const c = el.closest('.multica-team-content').getBoundingClientRect();
    return r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.bottom <= window.innerHeight + 1;
  });
  assert.ok(tailVisible, 'sections below inline chat remain reachable by scrolling');

  await panelLoc.scrollIntoViewIfNeeded();
  await panelLoc.getByRole('button', { name: t('chat.newChat'), exact: true }).click();
  const composer = panelLoc.locator('multica-agent-chat textarea');
  await expectMatrix(composer).toBeEnabled();
  const userText = `Matrix chat ${ctx.comboIndex} ${language} ${theme} ${width}`;
  await composer.fill(userText);
  await expectMatrix(composer).toHaveValue(userText);
  await panelLoc.getByRole('button', { name: t('chat.openInDialog'), exact: true }).click();
  const dlg = page.locator('.multica-modal[role="dialog"]').last();
  await expectMatrix(dlg).toBeVisible();
  assert.equal(await page.locator('.multica-chat-panel').count(), 1, 'chat surface wrapper stays single-instance');
  assert.equal(await page.locator('.multica-chat-surface').count(), 1, 'only one chat surface mounted while dialog is open');
  assert.equal(await dlg.locator('.multica-chat-surface').count(), 1, 'mounted chat surface is inside dialog');
  assert.equal(await page.locator('multica-agent-chat textarea').count(), 1, 'only one composer textarea in DOM');
  await expectMatrix(page.locator('.multica-chat-inline-placeholder')).toBeVisible();
  const dlgComposer = dlg.locator('multica-agent-chat textarea');
  await expectMatrix(dlgComposer).toHaveValue(userText);

  const sendsBefore = state.chatSendRequests.length;
  await dlgComposer.focus();
  await dlgComposer.evaluate((el) => {
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: 'matrix' }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, which: 229, bubbles: true, cancelable: true, isComposing: true }));
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: el.value }));
  });
  assert.equal(state.chatSendRequests.length, sendsBefore, 'IME composition Enter must not send message');
  await expectMatrix(dlgComposer).toHaveValue(userText);

  await dlgComposer.press('Enter');
  await expectMatrix.poll(() => state.chatSendRequests.length).toBe(sendsBefore + 1);
  const sentRun = state.chatRuns.filter((run) => run.prompt === userText).at(-1);
  assert.ok(sentRun, 'mock chat run recorded');
  const expectedReply = `Mock reply to: ${userText}`;
  const turn = dlg.locator(`.sc-ext-turn[data-turn-id="${sentRun.id}"]`);
  await expectMatrix(turn.locator('.sc-ext-user .sc-bubble')).toHaveCount(1);
  await expectMatrix(turn.locator('.sc-ext-user .sc-bubble')).toHaveText(userText);
  const assistantBubbles = turn.locator('.sc-ext-md');
  await expectMatrix(assistantBubbles.first()).toHaveText(expectedReply, { timeout: 12000 });
  await expectMatrix(turn.locator('.sc-ext-turn-status')).toHaveAttribute('data-turn-status', 'done');
  assert.equal(await assistantBubbles.count(), 1, 'delta + final message must render a single assistant bubble');
  await assertContrast(page, `chat-bubbles-${ctx.comboIndex}`, ctx);

  // Tab 在弹窗内循环（含影子树内控件），输入框上的 Escape 冒泡给弹窗。
  const visited = new Set();
  await dlgComposer.focus();
  for (let step = 0; step < 14; step += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      let active = document.activeElement;
      const inDialog = Boolean(active?.closest('[role="dialog"]'));
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return { inDialog, name: `${active?.tagName}:${active?.getAttribute('aria-label') ?? active?.textContent?.trim().slice(0, 24) ?? ''}` };
    });
    assert.ok(focus.inDialog, `Tab escaped the chat dialog at ${focus.name}`);
    visited.add(focus.name);
  }
  assert.ok([...visited].some((name) => name.startsWith('TEXTAREA')), `Tab cycle reaches the composer: ${[...visited]}`);
  await dlgComposer.focus();
  await page.keyboard.press('Escape');
  await expectMatrix(page.locator('.multica-modal[role="dialog"]')).toHaveCount(0);
  await expectMatrix(panelLoc.locator('.multica-chat-surface')).toBeVisible();
  await expectMatrix(panelLoc.locator('multica-agent-chat textarea')).toHaveValue('');
  const inlineTurn = panelLoc.locator(`.sc-ext-turn[data-turn-id="${sentRun.id}"]`);
  await expectMatrix(inlineTurn.locator('.sc-ext-user .sc-bubble')).toHaveText(userText);
  await expectMatrix(inlineTurn.locator('.sc-ext-md')).toHaveText(expectedReply);
  assert.equal(await inlineTurn.locator('.sc-ext-md').count(), 1, 'inline assistant bubble not duplicated after closing dialog');
}

async function scenarioRuntimeChat(page, ctx, state) {
  const { t, language, width } = ctx;
  const freshRuntime = {
    ...structuredClone(state.runtimes[0]),
    id: crypto.randomUUID(), provider: 'claude', machineName: `MatrixRT${ctx.comboIndex}${crypto.randomUUID().slice(0, 6)}`,
    status: 'online', executablePath: '/fake/claude', cliVersion: '1.0.0', models: ['claude-model-1'],
    modelCatalog: { items: [{ id: 'claude-model-1', label: 'Claude Model 1', isDefault: true, efforts: [] }] }, modelCatalogStatus: 'ready',
  };
  state.runtimes.push(freshRuntime);
  pushFixtureEvent(state, 'runtime.updated', freshRuntime.id, 1);
  pushFixtureEvent(state, 'agent.updated', freshRuntime.id, 1);

  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.runtimes'));
  await ensureTeamListVisible(page);
  await page.locator('.multica-runtime-row').first().click();
  const section = page.locator('.multica-runtime-chat-section');
  await expectMatrix(section).toBeVisible();
  const reviewer = state.agents.find((agent) => agent.name === 'Reviewer' && agent.runtimeId === state.runtimeId && !agent.archivedAt);
  assert.ok(reviewer, 'Reviewer fixture agent exists on first runtime');
  const reviewerItem = section.locator('.multica-selectable-item').filter({ hasText: reviewer.name }).first();
  await expectMatrix(reviewerItem).toBeVisible();
  await reviewerItem.click();
  await expectMatrix(section.locator('.multica-selectable-item[data-selected="true"]')).toContainText(reviewer.name);
  await expectMatrix(section.locator('.sc-thread-name')).toContainText(reviewer.name);

  const rtText = `Runtime target ${ctx.comboIndex} ${language} ${width}`;
  const rtComposer = section.locator('multica-agent-chat textarea');
  await expectMatrix(rtComposer).toBeEnabled();
  const sendsBefore = state.chatSendRequests.length;
  await rtComposer.fill(rtText);
  await rtComposer.press('Enter');
  await expectMatrix.poll(() => state.chatSendRequests.length).toBe(sendsBefore + 1);
  const lastSend = state.chatSendRequests.at(-1);
  assert.equal(lastSend.agentId, reviewer.id, 'chat.send uses selected bound agent');
  assert.equal(lastSend.conversationId !== null && lastSend.conversationId.length > 0, true, 'chat.send carries conversationId');
  assert.equal(state.chatRuns.filter((run) => run.prompt === rtText).at(-1)?.agentId, reviewer.id, 'mock run created for selected agentId');

  await ensureTeamListVisible(page);
  const freshRow = page.locator('.multica-runtime-row').filter({ hasText: freshRuntime.machineName }).first();
  await expectMatrix(freshRow).toBeVisible();
  await freshRow.click();
  await expectMatrix(section).toBeVisible();
  await expectMatrix(section.getByText(t('chat.noRuntimeAgentsTitle'), { exact: true })).toBeVisible();
  assert.equal(await section.locator('.multica-chat-panel').count(), 0, 'no chat panel auto-mounted when runtime has no bound agents');

  const createCallsBefore = state.agentCreatePayloads.length;
  const openCreate = async () => {
    await section.getByRole('button', { name: t('chat.createAgentForRuntime'), exact: true }).first().click();
    const dialogs = page.locator('.multica-modal[role="dialog"]');
    await expectMatrix(dialogs).toHaveCount(1);
    await expectMatrix(dialogs.first()).toBeVisible();
    return dialogs.first();
  };

  const createDialog = await openCreate();
  const runtimeSelect = createDialog.getByRole('combobox', { name: t('team.runtime'), exact: true });
  await expectMatrix(runtimeSelect).toHaveValue(freshRuntime.id);
  await createDialog.locator('.multica-modal-footer').getByRole('button', { name: t('common.cancel'), exact: true }).click();
  await expectMatrix(page.locator('.multica-modal[role="dialog"]')).toHaveCount(0);
  assert.equal(state.agentCreatePayloads.length, createCallsBefore, 'cancel create dialog must not create an agent');

  const createDialog2 = await openCreate();
  const agentName = `RT Agent ${ctx.comboIndex}-${width}`;
  await createDialog2.getByRole('textbox', { name: t('team.name'), exact: true }).fill(agentName);
  await expectMatrix(createDialog2.getByRole('combobox', { name: t('team.runtime'), exact: true })).toHaveValue(freshRuntime.id);
  await createDialog2.locator('.multica-modal-footer').getByRole('button', { name: t('team.save'), exact: true }).click();
  await expectMatrix(page.locator('.multica-modal[role="dialog"]')).toHaveCount(0);
  await expectMatrix.poll(() => state.agentCreatePayloads.length).toBe(createCallsBefore + 1);
  assert.equal(state.agentCreatePayloads.at(-1).runtimeId, freshRuntime.id, 'created agent uses prefilled runtimeId');
  await expectMatrix(section.locator('.multica-selectable-item[data-selected="true"]')).toContainText(agentName);
  await expectMatrix(section.locator('.sc-thread-name')).toContainText(agentName);
}

async function scenarioPopovers(page, ctx) {
  const { t } = ctx;
  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.squads'));
  await page.getByRole('button', { name: t('team.newSquad'), exact: true }).first().click();
  const modal = page.locator('.multica-modal[role="dialog"]').last();
  await expectMatrix(modal).toBeVisible();
  const multiTrigger = modal.locator('.multica-multi-trigger');
  assert.equal(await multiTrigger.locator('svg path').first().getAttribute('d'), 'm5 7.5 5 5 5-5', 'MultiSelect trigger icon is downward chevron');
  await multiTrigger.click();
  const multiPopover = page.locator('.multica-multi-popover');
  await expectMatrix(multiPopover).toBeVisible();
  const multiBox = await assertBoxInViewport(multiPopover, 'MultiSelect popover');
  await page.keyboard.press('Escape');
  await expectMatrix(multiPopover).toBeHidden();
  await expectMatrix(modal).toBeVisible();
  await expectMatrix(multiTrigger).toBeFocused();
  await modal.locator('.multica-modal-footer').getByRole('button', { name: t('common.cancel'), exact: true }).click();
  await expectMatrix(page.locator('.multica-modal[role="dialog"]')).toHaveCount(0);

  await selectTeamTab(page, t('shell.team.agents'));
  await page.locator('.multica-team-page > .multica-page-header').getByRole('button', { name: t('team.newAgent'), exact: true }).click();
  await expectMatrix(modal).toBeVisible();
  const modelTrigger = modal.locator('.multica-model-trigger');
  assert.equal(await modelTrigger.locator('svg path').first().getAttribute('d'), 'm5 7.5 5 5 5-5', 'ModelPicker trigger icon is downward chevron');
  await modelTrigger.click();
  const modelPopover = page.locator('.multica-model-popover');
  await expectMatrix(modelPopover).toBeVisible();
  const modelBox = await assertBoxInViewport(modelPopover, 'ModelPicker popover');
  await page.keyboard.press('Escape');
  await expectMatrix(modelPopover).toBeHidden();
  await expectMatrix(modal).toBeVisible();
  await expectMatrix(modelTrigger).toBeFocused();
  await modal.locator('.multica-modal-footer').getByRole('button', { name: t('common.cancel'), exact: true }).click();
  await expectMatrix(page.locator('.multica-modal[role="dialog"]')).toHaveCount(0);

  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await expectMatrix(page.locator('.multica-inbox-page')).toBeVisible();
  if (!(await page.locator('.multica-inbox-triage').isVisible().catch(() => false))) {
    await page.locator('.multica-inbox-open').first().click();
  }
  const snoozeTrigger = page.locator('.multica-inbox-triage > button[aria-haspopup="menu"]:not(.multica-menu-trigger)');
  await expectMatrix(snoozeTrigger).toBeVisible();
  await snoozeTrigger.click();
  const snoozeMenu = page.locator('.multica-snooze-menu');
  await expectMatrix(snoozeMenu).toBeVisible();
  const snoozeBox = await assertBoxInViewport(snoozeMenu, 'Snooze menu');
  await page.keyboard.press('Escape');
  await expectMatrix(snoozeMenu).toBeHidden();
  await expectMatrix(snoozeTrigger).toBeFocused();
  await expectMatrix(page.locator('.multica-inbox-triage')).toBeVisible();
  const triageHeights = await page.locator('.multica-inbox-triage button').evaluateAll((items) => items.map((el) => el.getBoundingClientRect().height));
  assert.ok(triageHeights.length > 0 && triageHeights.every((h) => h > 0 && h <= 44), `Inbox triage buttons must stay single-line instead of wrapping into narrow columns: ${JSON.stringify(triageHeights)}`);
  return { multiBox, modelBox, snoozeBox };
}

function selectAuditInPage(opts) {
  const ctx2d = document.createElement('canvas').getContext('2d');
  const toRgba = (value) => {
    ctx2d.fillStyle = '#000000';
    ctx2d.fillStyle = value || 'rgba(0,0,0,0)';
    const norm = ctx2d.fillStyle;
    if (norm.startsWith('#')) {
      const hex = norm.slice(1);
      const full = hex.length === 3 || hex.length === 4 ? [...hex].map((c) => c + c).join('') : hex;
      return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16), full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1];
    }
    const match = norm.match(/rgba?\(([^)]+)\)/);
    if (!match) return [0, 0, 0, 1];
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  };
  const compose = (top, bottom) => top[3] >= 1 ? top : [top[0] * top[3] + bottom[0] * (1 - top[3]), top[1] * top[3] + bottom[1] * (1 - top[3]), top[2] * top[3] + bottom[2] * (1 - top[3]), 1];
  const luminance = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const effectiveBg = (el) => {
    const chain = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement ?? node.getRootNode().host) chain.push(node);
    let bg = [255, 255, 255, 1];
    for (const node of chain.reverse()) bg = compose(toRgba(getComputedStyle(node).backgroundColor), bg);
    return bg;
  };
  const contrast = (fgCss, bg) => {
    const fg = compose(toRgba(fgCss), bg);
    const l1 = luminance(fg);
    const l2 = luminance(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const nameOf = (el) => {
    const aria = (el.getAttribute('aria-label') || '').trim();
    if (aria) return aria;
    const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
    if (labelledBy) return labelledBy;
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) return (label.textContent || '').trim();
    }
    return '';
  };

  const failures = [];
  const context = opts.context;
  const coarse = Boolean(opts.coarse);
  let selectCount = 0;
  let minTextContrast = Infinity;
  let minChevronContrast = Infinity;
  let minOptionContrast = Infinity;
  let minDisabledOpacity = Infinity;

  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    failures.push(`document horizontal overflow: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${window.innerWidth}`);
  }
  if (document.querySelectorAll('label label').length) failures.push('nested <label label> found');
  for (const bare of document.querySelectorAll('select')) {
    if (!bare.classList.contains('multica-select') || bare.parentElement?.classList.contains('multica-select-control') !== true) {
      failures.push(`select bypasses shared Select wrapper: ${bare.outerHTML.slice(0, 120)}`);
    }
  }

  for (const el of document.querySelectorAll('select.multica-select')) {
    const r = el.getBoundingClientRect();
    if (!el.checkVisibility() || r.width < 1 || r.height < 1) continue;
    selectCount += 1;
    const cs = getComputedStyle(el);
    const labelName = nameOf(el) || el.getAttribute('aria-label') || el.id || 'select';
    const layout = el.closest('.multica-plugin[data-layout]')?.dataset.layout ?? 'wide';
    const narrowOrCompact = layout === 'narrow' || layout === 'compact';
    const isCompactDensity = el.classList.contains('multica-select-compact');
    const fontSize = parseFloat(cs.fontSize);

    if (coarse) {
      if (r.height < 43.99) failures.push(`${labelName}: coarse select height ${r.height} < 44px`);
    } else if (narrowOrCompact) {
      if (Math.abs(r.height - 40) > 1) failures.push(`${labelName}: ${layout} select height ${r.height} != 40±1px`);
      if (Math.abs(fontSize - 16) > 0.5) failures.push(`${labelName}: ${layout} select font-size ${fontSize} != 16px`);
    } else {
      const expectedH = isCompactDensity ? 28 : 32;
      if (Math.abs(r.height - expectedH) > 1) failures.push(`${labelName}: ${layout} ${isCompactDensity ? 'compact' : 'default'} select height ${r.height} != ${expectedH}±1px`);
      if (Math.abs(fontSize - 14) > 0.5) failures.push(`${labelName}: desktop select font-size ${fontSize} != 14px`);
    }

    const appearance = cs.appearance || cs.getPropertyValue('-webkit-appearance');
    if (appearance !== 'none') failures.push(`${labelName}: computed appearance=${appearance}, expected none`);
    if (cs.textOverflow !== 'ellipsis') failures.push(`${labelName}: textOverflow=${cs.textOverflow}`);

    const control = el.parentElement;
    const chevron = control.querySelector(':scope > svg');
    const selectBg = effectiveBg(el);
    if (!chevron) {
      failures.push(`${labelName}: missing sibling chevron svg in .multica-select-control`);
    } else {
      const cr = chevron.getBoundingClientRect();
      const pathD = chevron.querySelector('path')?.getAttribute('d');
      const padRight = parseFloat(cs.paddingRight);
      if (pathD !== 'm5 7.5 5 5 5-5') failures.push(`${labelName}: chevron path d=${pathD}`);
      if (cr.left < r.right - padRight) failures.push(`${labelName}: chevron left ${cr.left.toFixed(2)} intrudes into text area before select.right - paddingRight boundary ${(r.right - padRight).toFixed(2)}`);
      if (cr.right > r.right - 4) failures.push(`${labelName}: chevron right ${cr.right.toFixed(2)} > select.right - 4 (${(r.right - 4).toFixed(2)})`);
      if (Math.abs((cr.top + cr.height / 2) - (r.top + r.height / 2)) > 1) failures.push(`${labelName}: chevron not vertically centered (${cr.top + cr.height / 2} vs ${r.top + r.height / 2})`);
      if (getComputedStyle(chevron).pointerEvents !== 'none') failures.push(`${labelName}: chevron pointer-events != none`);
      const chevronRatio = contrast(getComputedStyle(chevron).color, selectBg);
      minChevronContrast = Math.min(minChevronContrast, chevronRatio);
      if (chevronRatio < 3) failures.push(`${labelName}: chevron contrast ${chevronRatio.toFixed(2)} < 3`);
      if (getComputedStyle(chevron).opacity !== '1') failures.push(`${labelName}: chevron has own opacity override ${getComputedStyle(chevron).opacity}`);
    }

    if (el.classList.contains('multica-select-has-prefix')) {
      const prefix = control.querySelector(':scope > .multica-select-prefix');
      if (!prefix || prefix.getAttribute('aria-hidden') !== 'true') {
        failures.push(`${labelName}: has-prefix select missing aria-hidden .multica-select-prefix`);
      } else {
        const pr = prefix.getBoundingClientRect();
        const textLeft = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
        if (pr.right > textLeft + 0.5) failures.push(`${labelName}: prefix icon right ${pr.right.toFixed(2)} overlaps text left ${textLeft.toFixed(2)}`);
        if (getComputedStyle(prefix).pointerEvents !== 'none') failures.push(`${labelName}: prefix pointer-events != none`);
      }
    }

    const textRatio = contrast(cs.color, selectBg);
    minTextContrast = Math.min(minTextContrast, textRatio);
    if (textRatio < 4.5) failures.push(`${labelName}: text contrast ${textRatio.toFixed(2)} < 4.5`);

    const option = el.querySelector('option');
    if (option) {
      const ocs = getComputedStyle(option);
      const obg = compose(toRgba(ocs.backgroundColor), selectBg);
      const optionRatio = contrast(ocs.color, obg);
      minOptionContrast = Math.min(minOptionContrast, optionRatio);
      if (optionRatio < 4.5) failures.push(`${labelName}: option contrast ${optionRatio.toFixed(2)} < 4.5`);
    }

    const accName = nameOf(el);
    if (!accName) failures.push(`${labelName}: select missing accessible name`);
    const field = el.closest('.multica-select-field');
    const explicitLabel = field?.querySelector(':scope > label');
    if (explicitLabel) {
      if (explicitLabel.getAttribute('for') !== el.id || explicitLabel.control !== el) failures.push(`${labelName}: label[for] does not match select id/control`);
      if (!explicitLabel.classList.contains('multica-sr-only') && explicitLabel.getBoundingClientRect().height < 1) failures.push(`${labelName}: visible label has zero height`);
    }

    if (el.disabled) {
      const wrapperOpacity = parseFloat(getComputedStyle(control).opacity);
      minDisabledOpacity = Math.min(minDisabledOpacity, wrapperOpacity);
      if (Math.abs(wrapperOpacity - 0.48) > 0.02) failures.push(`${labelName}: disabled control wrapper opacity ${wrapperOpacity} != 0.48±0.02`);
      if (cs.cursor !== 'not-allowed') failures.push(`${labelName}: disabled select cursor=${cs.cursor}`);
    }
    if (!el.disabled && cs.cursor === 'not-allowed') failures.push(`${labelName}: enabled select has not-allowed cursor`);
  }

  return {
    context, selectCount, failures,
    minTextContrast: Number.isFinite(minTextContrast) ? Math.round(minTextContrast * 100) / 100 : null,
    minChevronContrast: Number.isFinite(minChevronContrast) ? Math.round(minChevronContrast * 100) / 100 : null,
    minOptionContrast: Number.isFinite(minOptionContrast) ? Math.round(minOptionContrast * 100) / 100 : null,
    minDisabledOpacity: Number.isFinite(minDisabledOpacity) ? minDisabledOpacity : null,
  };
}

function rowPeersAuditInPage(opts) {
  const failures = [];
  let groupsChecked = 0;
  for (const selector of opts.selectors) {
    for (const container of document.querySelectorAll(selector)) {
      if (!container.checkVisibility()) continue;
      const cr = container.getBoundingClientRect();
      const ccs = getComputedStyle(container);
      const items = Array.from(container.querySelectorAll('select, input:not([type="checkbox"]):not([type="radio"]), button'))
        .filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0)
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { tag: el.tagName, label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24), top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, centerY: r.top + r.height / 2 };
        });
      const groups = [];
      for (const item of items.sort((a, b) => a.centerY - b.centerY)) {
        const group = groups.find((g) => {
          const overlap = Math.min(item.bottom, g.bottom) - Math.max(item.top, g.top);
          return overlap >= Math.min(item.height, g.height) * 0.5;
        });
        if (group) {
          group.items.push(item);
          group.top = Math.min(group.top, item.top);
          group.bottom = Math.max(group.bottom, item.bottom);
          group.height = group.bottom - group.top;
        } else {
          groups.push({ top: item.top, bottom: item.bottom, height: item.height, items: [item] });
        }
      }
      for (const group of groups) {
        if (group.items.length < 2) continue;
        groupsChecked += 1;
        for (let i = 0; i < group.items.length; i += 1) {
          for (let j = i + 1; j < group.items.length; j += 1) {
            const a = group.items[i], b = group.items[j];
            if (Math.abs(a.height - b.height) > 1) failures.push(`${opts.context} ${selector} same-row height diff: ${a.tag}(${a.label}) h=${a.height} vs ${b.tag}(${b.label}) h=${b.height}`);
            if (Math.abs(a.centerY - b.centerY) > 1) failures.push(`${opts.context} ${selector} same-row centerY diff: ${a.tag}(${a.label}) cy=${a.centerY} vs ${b.tag}(${b.label}) cy=${b.centerY}`);
          }
        }
      }
      if (selector === '.multica-issue-filters' || selector === '.multica-inbox-filters') {
        if (ccs.overflowX === 'auto' || ccs.overflowX === 'scroll') failures.push(`${opts.context} ${selector} has horizontal scroll overflow-x=${ccs.overflowX}`);
        for (const item of items) {
          if (item.right > cr.right + 1 || item.right > window.innerWidth + 1 || item.left < Math.max(cr.left, 0) - 1) {
            failures.push(`${opts.context} ${selector} item clipped horizontally: ${item.label} left=${item.left} right=${item.right} containerRight=${cr.right}`);
          }
        }
      }
    }
  }
  return { failures, groupsChecked };
}

function propertyBarAuditInPage(opts) {
  const failures = [];
  const context = opts.context;
  const bar = document.querySelector('.multica-property-bar');
  if (!bar || !bar.checkVisibility()) return { failures: [`${context}: property bar not visible`], skipped: true };
  const wrappers = Array.from(bar.children).filter((el) => el.classList.contains('multica-select-field'));
  const selects = Array.from(bar.querySelectorAll('select'));
  if (bar.children.length !== 3 || wrappers.length !== 3) failures.push(`${context}: property bar must have 3 .multica-select-field direct children, got children=${bar.children.length} wrappers=${wrappers.length}`);
  if (selects.length !== 3) failures.push(`${context}: property bar must contain 3 selects, got ${selects.length}`);
  if (bar.querySelectorAll(':scope > .multica-status-select').length !== 0) failures.push(`${context}: stray .multica-status-select wrapper in property bar`);
  const items = [];
  for (const wrapper of wrappers) {
    const label = wrapper.querySelector(':scope > label.multica-field-label');
    const select = wrapper.querySelector('select');
    if (!label || label.classList.contains('multica-sr-only') || !label.textContent.trim() || label.getBoundingClientRect().height < 1) {
      failures.push(`${context}: property item missing visible text label`);
      continue;
    }
    if (!select || label.control !== select) failures.push(`${context}: property label control mismatch for ${label.textContent.trim()}`);
    const lr = label.getBoundingClientRect();
    const sr = select.getBoundingClientRect();
    items.push({ text: label.textContent.trim(), labelTop: lr.top, selectTop: sr.top, height: sr.height, wrapper });
  }
  const rows = [];
  for (const item of items) {
    const row = rows.find((r) => Math.abs(r[0].selectTop - item.selectTop) <= 8);
    if (row) row.push(item); else rows.push([item]);
  }
  for (const row of rows) {
    for (let i = 0; i < row.length; i += 1) {
      for (let j = i + 1; j < row.length; j += 1) {
        if (Math.abs(row[i].labelTop - row[j].labelTop) > 1) failures.push(`${context}: property row label top diff ${row[i].text} vs ${row[j].text}: ${Math.abs(row[i].labelTop - row[j].labelTop)}`);
        if (Math.abs(row[i].selectTop - row[j].selectTop) > 1) failures.push(`${context}: property row select top diff ${row[i].text} vs ${row[j].text}: ${Math.abs(row[i].selectTop - row[j].selectTop)}`);
      }
    }
  }
  const heights = items.map((item) => item.height);
  if (heights.length && Math.max(...heights) - Math.min(...heights) > 1) failures.push(`${context}: property select heights differ: ${JSON.stringify(heights)}`);
  if (items.length >= 2) {
    const statusPrefix = document.querySelector('.multica-detail-status .multica-select-prefix');
    const prioPrefix = items[0].wrapper.querySelector('.multica-select-prefix');
    if (!statusPrefix || statusPrefix.textContent.trim() !== '') failures.push(`${context}: status prefix must be icon-only textless prefix`);
    if (!prioPrefix || prioPrefix.querySelector('svg') === null || prioPrefix.textContent.trim() !== '') failures.push(`${context}: priority prefix must be icon-only textless prefix (no repeated value text)`);
  }
  return { failures, labelTops: items.map((i) => Math.round(i.labelTop * 10) / 10), selectTops: items.map((i) => Math.round(i.selectTop * 10) / 10), heights, rows: rows.length };
}

function formAuditInPage(opts) {
  const failures = [];
  const context = opts.context;
  const modals = Array.from(document.querySelectorAll('.multica-modal')).filter((el) => el.checkVisibility());
  const modal = opts.modalIndex !== undefined ? modals[opts.modalIndex] : modals[modals.length - 1];
  if (!modal) return { failures: [`${context}: modal not visible`], fieldCount: 0 };
  const labelSizes = [];
  const gaps = [];
  let fieldCount = 0;
  for (const field of modal.querySelectorAll('.multica-field')) {
    if (!field.checkVisibility()) continue;
    const label = field.querySelector(':scope > label.multica-field-label');
    const controlBox = field.querySelector(':scope > .multica-select-control') || field.querySelector(':scope > input:not([type="checkbox"]):not([type="radio"]), :scope > textarea');
    if (!label || !controlBox || !controlBox.checkVisibility()) continue;
    fieldCount += 1;
    labelSizes.push(parseFloat(getComputedStyle(label).fontSize));
    const gap = controlBox.getBoundingClientRect().top - label.getBoundingClientRect().bottom;
    gaps.push(Math.round(gap * 100) / 100);
    if (Math.abs(gap - 4) > 1) failures.push(`${context}: field label gap ${gap} != 4±1px (label=${label.textContent.trim()})`);
  }
  if (labelSizes.length && Math.max(...labelSizes) - Math.min(...labelSizes) > 0.5) failures.push(`${context}: field label font sizes differ: ${JSON.stringify([...new Set(labelSizes)])}`);
  if (gaps.length && Math.max(...gaps) - Math.min(...gaps) > 1) failures.push(`${context}: field label gaps differ by more than 1px: min=${Math.min(...gaps)} max=${Math.max(...gaps)}`);

  for (const grid of modal.querySelectorAll('.multica-form-grid')) {
    if (!grid.checkVisibility()) continue;
    const entries = Array.from(grid.children)
      .filter((el) => el.classList.contains('multica-field') && el.checkVisibility())
      .map((field) => {
        const control = field.querySelector(':scope > .multica-select-control') || field.querySelector(':scope > input:not([type="checkbox"]):not([type="radio"])');
        return control && control.checkVisibility() ? { top: field.getBoundingClientRect().top, cr: control.getBoundingClientRect() } : null;
      })
      .filter(Boolean);
    const groups = [];
    for (const entry of entries) {
      const group = groups.find((g) => Math.abs(g[0].top - entry.top) <= 1);
      if (group) group.push(entry); else groups.push([entry]);
    }
    for (const group of groups) {
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const a = group[i].cr, b = group[j].cr;
          if (Math.abs(a.height - b.height) > 1) failures.push(`${context}: form row field height diff ${a.height} vs ${b.height}`);
          if (Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) > 1) failures.push(`${context}: form row field centerY diff ${a.top + a.height / 2} vs ${b.top + b.height / 2}`);
        }
      }
    }
    const insets = [];
    for (const el of grid.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]), select:not(.multica-select-compact):not(.multica-select-has-prefix), .multica-model-trigger, .multica-multi-trigger')) {
      if (!el.checkVisibility()) continue;
      const cs = getComputedStyle(el);
      insets.push(parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft));
    }
    if (insets.length >= 2 && Math.max(...insets) - Math.min(...insets) > 1) failures.push(`${context}: form-grid control text left inset differs: ${JSON.stringify(insets)}`);
  }

  let disabledEffortChecked = false;
  for (const mf of modal.querySelectorAll('.multica-model-field')) {
    if (!mf.checkVisibility()) continue;
    const trigger = mf.querySelector('.multica-model-trigger');
    // Forms may place the effort field right after the model field instead of inside it.
    const effort = mf.querySelector('.multica-select-control > select') ?? mf.nextElementSibling?.querySelector('.multica-select-control > select');
    if (!trigger || !effort) { failures.push(`${context}: model-field missing trigger or effort select`); continue; }
    const tr = trigger.getBoundingClientRect(), er = effort.getBoundingClientRect();
    if (Math.abs(tr.height - er.height) > 1) failures.push(`${context}: ModelPicker trigger height ${tr.height} != effort select height ${er.height}`);
    const tcs = getComputedStyle(trigger), ecs = getComputedStyle(effort);
    if (Math.abs(parseFloat(tcs.paddingLeft) - parseFloat(ecs.paddingLeft)) > 1) failures.push(`${context}: effort select paddingLeft ${ecs.paddingLeft} != trigger paddingLeft ${tcs.paddingLeft}`);
    if (trigger.querySelector('svg:last-child path')?.getAttribute('d') !== 'm5 7.5 5 5 5-5') failures.push(`${context}: ModelPicker trigger chevron path mismatch`);
    if (effort.disabled) {
      disabledEffortChecked = true;
      const opacity = parseFloat(getComputedStyle(effort.parentElement).opacity);
      if (Math.abs(opacity - 0.48) > 0.02) failures.push(`${context}: disabled effort wrapper opacity ${opacity} != 0.48±0.02`);
    }
  }
  return { failures, fieldCount, gapsCount: gaps.length, disabledEffortChecked };
}

function focusedSelectRingInPage() {
  const el = document.activeElement;
  if (!(el instanceof HTMLSelectElement)) return { isSelect: false, tag: el?.tagName ?? null };
  const ctx2d = document.createElement('canvas').getContext('2d');
  const toRgba = (value) => {
    ctx2d.fillStyle = '#000000';
    ctx2d.fillStyle = value || 'rgba(0,0,0,0)';
    const norm = ctx2d.fillStyle;
    const match = norm.match(/rgba?\(([^)]+)\)/);
    if (norm.startsWith('#')) {
      const hex = norm.slice(1);
      const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
      return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16), 1];
    }
    if (!match) return [0, 0, 0, 1];
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  };
  const compose = (top, bottom) => top[3] >= 1 ? top : [top[0] * top[3] + bottom[0] * (1 - top[3]), top[1] * top[3] + bottom[1] * (1 - top[3]), top[2] * top[3] + bottom[2] * (1 - top[3]), 1];
  const luminance = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const effectiveBg = (node) => {
    const chain = [];
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
    let bg = [255, 255, 255, 1];
    for (const item of chain.reverse()) bg = compose(toRgba(getComputedStyle(item).backgroundColor), bg);
    return bg;
  };
  const cs = getComputedStyle(el);
  const ringBg = effectiveBg(el.parentElement);
  const fg = compose(toRgba(cs.outlineColor), ringBg);
  const l1 = luminance(fg), l2 = luminance(ringBg);
  return {
    isSelect: true,
    focusVisible: el.matches(':focus-visible'),
    outlineWidth: parseFloat(cs.outlineWidth),
    outlineStyle: cs.outlineStyle,
    outlineColor: cs.outlineColor,
    contrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
    controlOverflow: getComputedStyle(el.parentElement).overflow,
    fieldOverflow: getComputedStyle(el.closest('.multica-select-field')).overflow,
  };
}

async function checkActiveSelectFocusRing(page, contextLabel) {
  const ring = await page.evaluate(focusedSelectRingInPage);
  assert.ok(ring.isSelect, `${contextLabel}: expected active element to be a <select>: ${JSON.stringify(ring)}`);
  assert.equal(ring.focusVisible, true, `${contextLabel}: select focused via Tab must match :focus-visible: ${JSON.stringify(ring)}`);
  assert.ok(ring.outlineWidth >= 2 && ring.outlineStyle !== 'none', `${contextLabel}: focus outline must be >=2px solid: ${JSON.stringify(ring)}`);
  assert.ok(ring.contrast >= 3, `${contextLabel}: focus ring contrast ${ring.contrast} < 3:1: ${JSON.stringify(ring)}`);
  assert.notEqual(ring.controlOverflow, 'hidden', `${contextLabel}: select-control clips focus ring`);
  assert.notEqual(ring.fieldOverflow, 'hidden', `${contextLabel}: select-field clips focus ring`);
  return ring;
}

async function settleSelectStyles(page) {
  await page.mouse.move(2, 2);
  await expectMatrix.poll(async () => page.evaluate(() => new Promise((resolve) => {
    const snapshot = () => Array.from(document.querySelectorAll('select.multica-select')).filter((el) => el.checkVisibility()).map((el) => `${getComputedStyle(el).backgroundColor}|${getComputedStyle(el).borderTopColor}|${el.getBoundingClientRect().top.toFixed(2)}`);
    requestAnimationFrame(() => {
      const first = snapshot();
      requestAnimationFrame(() => {
        const second = snapshot();
        const animating = Array.from(document.querySelectorAll('select.multica-select')).some((el) => el.getAnimations().length > 0 || el.matches(':hover'));
        resolve(!animating && first.length === second.length && first.every((value, index) => value === second[index]));
      });
    });
  }))).toBe(true);
}

async function assertSelectAudit(page, opts) {
  const result = await page.evaluate(selectAuditInPage, opts);
  assert.deepEqual(result.failures, [], `${opts.context}: Select audit failures:\n${result.failures.slice(0, 12).join('\n')}`);
  assert.ok(result.selectCount >= (opts.minSelectCount ?? 1), `${opts.context}: expected visible selects, got ${result.selectCount}`);
  return result;
}

async function assertRowPeers(page, selectors, contextLabel) {
  const result = await page.evaluate(rowPeersAuditInPage, { selectors, context: contextLabel });
  assert.deepEqual(result.failures, [], `${contextLabel}: same-row peer failures:\n${result.failures.slice(0, 12).join('\n')}`);
  return result;
}

async function selectGotoIssuesList(page, t) {
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  const closeBtn = page.locator(`.multica-issue-detail button[aria-label="${t('issues.detail.closeAria')}"]`).first();
  if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
  await expectMatrix(page.locator('.multica-issue-detail')).toHaveCount(0);
  await expectMatrix(page.locator('.multica-issue-filters select').first()).toBeVisible();
  await render(page);
}

async function selectGotoIssueDetail(page, t) {
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await openFixtureIssue(page, t);
  await expectMatrix(detail(page).locator('.multica-property-bar select')).toHaveCount(3);
  await expectMatrix(detail(page).locator('.multica-detail-status select')).toHaveCount(1);
  const addBlocker = detail(page).locator('.multica-detail-aside button.multica-add-entry').filter({ hasText: t('issues.detail.addBlocker') });
  if (await addBlocker.count()) await addBlocker.click();
  await expectMatrix(page.locator('.multica-add-relation select').first()).toBeAttached();
  await render(page);
}

async function selectGotoInbox(page, t) {
  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await expectMatrix(page.locator('.multica-inbox-page')).toBeVisible();
  const detailClose = page.locator(`.multica-inbox-detail button[aria-label="${t('issues.detail.closeAria')}"]`).first();
  if (await detailClose.isVisible().catch(() => false)) await detailClose.click();
  else if (!(await page.locator('.multica-inbox-filters select').first().isVisible().catch(() => false)) && await page.locator('.multica-inbox-tabs [role="tab"]').first().isVisible().catch(() => false)) {
    await page.locator('.multica-inbox-tabs [role="tab"]').first().click();
  }
  await expectMatrix(page.locator('.multica-inbox-filters select').first()).toBeVisible();
  await render(page);
}

async function selectGotoAgentsSidebar(page, t) {
  await page.locator('.multica-top-nav [data-area="team"]').click();
  await selectTeamTab(page, t('shell.team.agents'));
  await ensureTeamListVisible(page);
  await expectMatrix(page.locator('.multica-team-list-tools > .multica-select-field select')).toBeVisible();
  await render(page);
}

async function selectLabelGapsInScope(page, scopeSelector, contextLabel) {
  const gaps = await page.evaluate((sel) => {
    const out = [];
    for (const root of document.querySelectorAll(sel)) {
      if (!root.checkVisibility()) continue;
      for (const field of root.querySelectorAll('.multica-select-field')) {
        if (!field.checkVisibility()) continue;
        const label = field.querySelector(':scope > label');
        const control = field.querySelector(':scope > .multica-select-control');
        if (!label || label.classList.contains('multica-sr-only') || !label.getBoundingClientRect().height || !control) continue;
        out.push(Math.round((control.getBoundingClientRect().top - label.getBoundingClientRect().bottom) * 100) / 100);
      }
    }
    return out;
  }, scopeSelector);
  assert.ok(gaps.length >= 1, `${contextLabel}: expected labelled select fields in ${scopeSelector}`);
  assert.ok(gaps.every((gap) => Math.abs(gap - 4) <= 1), `${contextLabel}: select label gaps must all be 4±1px: ${JSON.stringify(gaps)}`);
  return gaps;
}

export const interactionChecks = {
  'polish-modal-inset': { kind: 'workspace-modal', setup(state) { state.workspaceCreateFailures = 1; }, async run(page) {
    const modal = dialog(page);
    await modal.locator('.multica-modal-footer button[type="submit"]').click();
    await expectSoon(modal.locator('.multica-notice')).toBeVisible();
    const positions = await modal.evaluate((el) => {
      const left = (selector) => el.querySelector(selector)?.getBoundingClientRect().left ?? null;
      return {
        title: left('.multica-modal-header h2'),
        field: left('.multica-field') ?? left('form label'),
        notice: left('.multica-notice'),
      };
    });
    for (const [key, value] of Object.entries(positions)) assert.notEqual(value, null, `${key} element is rendered`);
    assert.ok(Math.abs(positions.title - positions.field) <= 1 && Math.abs(positions.title - positions.notice) <= 1,
      `Modal title, field and Notice must share one left inset: ${JSON.stringify(positions)}`);
    return positions;
  } },
  'polish-agent-archive-failure': { kind: 'team', setup(state) { state.agentArchiveFailures = 1; }, async run(page) {
    const detail = page.locator('article.multica-team-detail').first();
    await detail.locator('.multica-detail-actions .multica-menu-trigger').click();
    await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
    await expectSoon(dialog(page)).toBeVisible();
    await dialog(page).locator('.multica-modal-footer').getByRole('button', { name: 'Archive', exact: true }).click();
    await expectSoon(dialog(page).locator('[role="alert"]')).toBeVisible();
    await expectSoon.poll(() => dialog(page).evaluate((el) => el.getAttribute('data-busy') !== 'true')).toBe(true);
    const error = await dialog(page).locator('[role="alert"]').innerText();
    await dialog(page).locator('.multica-modal-footer').getByRole('button', { name: 'Archive', exact: true }).click();
    await expectSoon(dialog(page)).toBeHidden();
    return { stayedOpen: true, closedAfterRetry: true, error };
  } },
  'polish-inbox-unselected-layout': { kind: 'inbox-list', async run(page) {
    await resize(page, 1280);
    const list = page.locator('.multica-inbox-list-panel').first();
    const empty = page.locator('.multica-inbox-detail-empty').first();
    await expectSoon(empty).toBeVisible();
    const geometry = await Promise.all([list.boundingBox(), empty.boundingBox()]);
    assert.ok(geometry.every(Boolean), 'inbox list and unselected detail empty state exist');
    const [left, right] = geometry;
    const verticalOverlap = Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y);
    assert.ok(right.x >= left.x + left.width - 1 && verticalOverlap > 0,
      `unselected empty state must occupy the desktop detail column, not stack below the list: ${JSON.stringify({ left, right })}`);
    return { list: left, empty: right };
  } },
  'polish-related-link-borders': { kind: 'issues', setup(state) {
    const first = { ...state.issue2, id: crypto.randomUUID(), number: 150, identifier: 'MUL-150', parentIssueId: state.issue.id, title: 'First child task' };
    const second = { ...state.issue2, id: crypto.randomUUID(), number: 151, identifier: 'MUL-151', parentIssueId: state.issue.id, title: 'Second child task' };
    state.childIssues = [first, second];
    state.issue.subIssueCount = 2;
  }, async run(page) {
    const links = page.locator('.multica-related-link');
    await expectSoon(links.first()).toBeVisible();
    assert.ok(await links.count() >= 2, 'fixture renders at least two related link rows');
    const borders = await links.evaluateAll((items) => items.map((item) => ({
      top: parseFloat(getComputedStyle(item).borderTopWidth),
      bottom: parseFloat(getComputedStyle(item).borderBottomWidth),
    })));
    for (let index = 1; index < borders.length; index += 1) {
      assert.ok(borders[index - 1].bottom + borders[index].top < 2, `adjacent related rows form a 2px double border: ${JSON.stringify(borders)}`);
    }
    return borders;
  } },
  'fixture-update': { kind: 'issues', async run(page, state) {
    const initial = state.issue.revision;
    const first = await setPriority(page, 'urgent');
    const second = await setPriority(page, 'medium');
    assert.deepEqual([first, second], [initial + 1, initial + 2]);
    return { initial, first, second, priority: await priority(page).inputValue() };
  } },
  'draft-priority': { kind: 'issues', async run(page) {
    await editDescription(page);
    await description(page).fill(draft);
    const revision = await setPriority(page, 'urgent');
    await expectSoon(description(page), 'unrelated priority revision overwrote the description draft').toHaveValue(draft);
    return { revision, draft: await description(page).inputValue() };
  } },
  'draft-refresh': { kind: 'issues', async run(page, state) {
    await editDescription(page);
    await expectSoon(description(page)).toHaveValue(state.issue.description);
    await description(page).fill(draft);
    const revision = ++state.issue.revision;
    const refetched = responseTo(page, 'issue.get');
    state.outbox = [{ seq: 1, workspaceId: state.workspaceId, type: 'issue.updated', entityId: state.issue.id, entityVersion: revision, occurredAt: new Date().toISOString() }];
    await refetched;
    await render(page);
    await expectSoon(description(page), 'background issue.updated event overwrote the description draft').toHaveValue(draft);
    await description(page).fill(`${draft} with an edit after the refresh`);
    const [response] = await Promise.all([responseTo(page, 'issue.update'), save(page).click()]);
    assert.equal(response.status(), 200);
    await expectSoon(save(page)).toBeHidden();
    assert.equal(state.issue.description, `${draft} with an edit after the refresh`);
    return { revision, saved: state.issue.description };
  } },
  'draft-switch': { kind: 'issues', async run(page, state) {
    await editDescription(page);
    await description(page).fill(draft);
    const other = state.issues[1];
    await wrap(page).locator('.multica-issue-link').filter({ hasText: other.identifier }).click();
    await expectSoon(dialog(page), 'switching tasks must not silently discard text').toBeVisible();
    await dialog(page).getByRole('button', { name: /discard/i }).click();
    await expectSoon(detail(page).getByRole('heading', { name: other.title, exact: true })).toBeVisible();
    await editDescription(page);
    await expectSoon(description(page)).toHaveValue(other.description);
    return { issue: other.identifier, description: other.description };
  } },
  'draft-conflict': { kind: 'issues', async run(page, state) {
    await editDescription(page);
    await description(page).fill(draft);
    state.issue.description = 'Remote description changed after draft editing began';
    const remoteRevision = ++state.issue.revision;
    const refetched = responseTo(page, 'issue.get');
    state.outbox = [{ seq: 1, workspaceId: state.workspaceId, type: 'issue.updated', entityId: state.issue.id, entityVersion: remoteRevision, occurredAt: new Date().toISOString() }];
    await refetched;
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
    await expectSoon(editor).toBeHidden();
    await editDescription(page);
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
    const headerScope = page.locator('.multica-team-page .multica-page-header').first();
    const headerResult = await checkPrimary(page, 'New agent', headerScope);
    const stray = await shell(page).locator('.multica-btn-primary').evaluateAll((items) => items.filter((el) => el.checkVisibility() && !el.closest('.multica-page-header') && !el.closest('.multica-chat-composer')).map((el) => el.textContent.trim()));
    assert.deepEqual(stray, [], `unexpected primary buttons outside page header and chat composer: ${stray}`);
    return headerResult;
  } },
  'confirm-workspace': { kind: 'issue-list', async run(page) {
    await resize(page, 375);
    await button(shell(page), 'Create Workspace').click();
    const result = await confirmMargins(page);
    await expectSoon(button(dialog(page), 'Close dialog')).toBeInViewport({ ratio: 1 });
    await button(dialog(page), 'Cancel').click();
    await expectSoon(dialog(page)).toBeHidden();
    return result;
  } },
  'confirm-delete': { kind: 'issues', async run(page) {
    await resize(page, 375);
    await button(detail(page), 'More issue actions').click();
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    const result = await confirmMargins(page);
    await expectSoon(dialog(page).locator('.multica-modal-body')).toBeInViewport({ ratio: 1 });
    await expectSoon(dialog(page).locator('.multica-modal-body')).not.toBeEmpty();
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
  'polish-complete-matrix': { kind: 'issues', setup(state) {
    const first = { ...state.issue2, id: crypto.randomUUID(), number: 150, identifier: 'MUL-150', parentIssueId: state.issue.id, title: 'First child task' };
    const second = { ...state.issue2, id: crypto.randomUUID(), number: 151, identifier: 'MUL-151', parentIssueId: state.issue.id, title: 'Second child task' };
    state.childIssues = [first, second];
    state.issue.subIssueCount = 2;
    state.members = Array.from({ length: 16 }, (_, memberIndex) => ({
      id: memberIndex === 0 ? state.ownerId : crypto.randomUUID(),
      workspaceId: state.workspaceId,
      userId: crypto.randomUUID(),
      role: memberIndex === 0 ? 'owner' : 'member',
      name: memberIndex === 0 ? 'Local User' : `Member ${memberIndex + 1}`,
      local: memberIndex === 0,
    }));
  }, async run(page, state) {
    page.setDefaultTimeout(8000);
    const scenarios = [
      ['inbox-unselected', scenarioInboxUnselected],
      ['members-scroll', scenarioMembersScroll],
      ['modal-inset', scenarioModalInset],
      ['borders-and-issue-layout', scenarioBordersAndIssueLayout],
      ['archive-retry', scenarioArchiveRetry],
      ['agent-chat', scenarioAgentChat],
      ['runtime-chat', scenarioRuntimeChat],
      ['popovers', scenarioPopovers],
    ];
    const combinations = [];
    let minContrast = Infinity;
    let index = 0;
    for (const theme of ['light', 'dark']) {
      for (const language of ['zh-CN', 'en']) {
        for (const width of [375, 520, 640, 900, 1280]) {
          index += 1;
          const ctx = { comboIndex: index, theme, language, width, t: matrixT(language), minContrast: Infinity };
          const tag = `${theme}/${language}/${width}`;
          let currentScenario = 'apply-combination';
          try {
            await applyCombination(page, theme, language, width);
            for (const [scenarioName, runScenario] of scenarios) {
              currentScenario = scenarioName;
              await runScenario(page, ctx, state);
              currentScenario = `${scenarioName}-basics`;
              await assertScenarioBasics(page, `${tag}#${scenarioName}`, ctx);
            }
            currentScenario = 'cleanup-check';
            assert.equal(await page.locator('.multica-modal').count(), 0, `${tag}: no mounted Multica modals at end of combination`);
          } catch (cause) {
            throw new Error(`polish-complete-matrix failed at ${tag} scenario ${currentScenario}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
          }
          minContrast = Math.min(minContrast, ctx.minContrast);
          combinations.push(`${tag}:ok(minContrast=${Math.round(ctx.minContrast * 100) / 100})`);
        }
      }
    }
    return { combinations: combinations.length, scenariosPerCombination: scenarios.length, scenarioRuns: combinations.length * scenarios.length, minContrast: Math.round(minContrast * 100) / 100, combinationResults: combinations };
  } },
  'polish-select-controls-matrix': { kind: 'issue-list', async run(page, state) {
    page.setDefaultTimeout(10000);
    const visualDir = fileURLToPath(new URL('../.cache/e2e/visual/', import.meta.url));
    mkdirSync(visualDir, { recursive: true });
    const screenshotSpecs = new Map([
      ['light/zh-CN/1280', 'select-controls-light-zh-CN-1280.png'],
      ['dark/zh-CN/1280', 'select-controls-dark-zh-CN-1280.png'],
      ['light/en/900', 'select-controls-light-en-900.png'],
      ['light/zh-CN/375', 'select-controls-light-zh-CN-375.png'],
    ]);
    const screenshots = [];
    const comboResults = [];
    let totalSelectAudits = 0;
    let minTextContrast = Infinity;
    let minChevronContrast = Infinity;
    let minOptionContrast = Infinity;
    let comboIndex = 0;

    const auditAll = async (contextLabel) => {
      await settleSelectStyles(page);
      const result = await assertSelectAudit(page, { context: contextLabel });
      totalSelectAudits += 1;
      if (result.minTextContrast !== null) minTextContrast = Math.min(minTextContrast, result.minTextContrast);
      if (result.minChevronContrast !== null) minChevronContrast = Math.min(minChevronContrast, result.minChevronContrast);
      if (result.minOptionContrast !== null) minOptionContrast = Math.min(minOptionContrast, result.minOptionContrast);
      return result;
    };

    const checkHeaderPair = async (contextLabel) => {
      const info = await page.evaluate(() => {
        const ws = document.querySelector('.multica-workspace');
        const lang = document.querySelector('.multica-language-select');
        if (!ws || !lang) return { missing: true };
        const a = getComputedStyle(ws), b = getComputedStyle(lang);
        return {
          borderColor: a.borderTopColor === b.borderTopColor,
          backgroundColor: a.backgroundColor === b.backgroundColor,
          fontWeight: a.fontWeight === b.fontWeight,
          borderRadius: a.borderTopLeftRadius === b.borderTopLeftRadius,
          values: { ws: [a.borderTopColor, a.backgroundColor, a.fontWeight, a.borderTopLeftRadius], lang: [b.borderTopColor, b.backgroundColor, b.fontWeight, b.borderTopLeftRadius] },
          langOptionValues: Array.from(lang.querySelectorAll('option')).map((o) => o.value),
        };
      });
      assert.ok(!info.missing, `${contextLabel}: header selects missing`);
      assert.deepEqual({ borderColor: info.borderColor, backgroundColor: info.backgroundColor, fontWeight: info.fontWeight, borderRadius: info.borderRadius }, { borderColor: true, backgroundColor: true, fontWeight: true, borderRadius: true }, `${contextLabel}: header selects must share border/bg/fontWeight/radius: ${JSON.stringify(info.values)}`);
      assert.deepEqual(info.langOptionValues, ['followDSH', 'zh-CN', 'en'], `${contextLabel}: language option values/order must not change with locale`);
    };

    for (const theme of ['light', 'dark']) {
      for (const language of ['zh-CN', 'en']) {
        for (const width of [375, 520, 640, 900, 1280]) {
          comboIndex += 1;
          const tag = `${theme}/${language}/${width}`;
          const t = matrixT(language);
          let stage = 'apply-combination';
          try {
            await applyCombination(page, theme, language, width);

            stage = 'issues-list';
            await selectGotoIssuesList(page, t);
            await auditAll(`${tag}/issues-list`);
            await settleSelectStyles(page);
            await checkHeaderPair(`${tag}/issues-list`);
            await assertRowPeers(page, ['.multica-workspace-controls', '.multica-header-actions', '.multica-issue-filters'], `${tag}/issues-list`);
            const tableCount = await page.locator('.multica-table-wrap > table').count();
            if (width >= 900) assert.ok(tableCount === 1, `${tag}: wide non-detail list at >=900px should render table with compact row selects`);
            if (tableCount) {
              await expectMatrix(page.locator('.multica-table-wrap tbody tr').first().locator('select.multica-select-compact').first()).toBeVisible();
            }

            stage = 'issues-detail';
            await selectGotoIssueDetail(page, t);
            await auditAll(`${tag}/issues-detail`);
            await settleSelectStyles(page);
            const prop = await page.evaluate(propertyBarAuditInPage, { context: `${tag}/property-bar` });
            assert.deepEqual(prop.failures, [], `${tag}: property bar failures: ${prop.failures.join('; ')}`);
            await assertRowPeers(page, ['.multica-composer-tools'], `${tag}/composer-tools`);
            await selectLabelGapsInScope(page, '.multica-issue-detail', `${tag}/detail-relation-select`);

            if (screenshotSpecs.has(tag)) {
              await page.locator('.multica-property-bar').evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
              await render(page);
              const fileName = screenshotSpecs.get(tag);
              await page.screenshot({ path: `${visualDir}${fileName}`, fullPage: false });
              assert.ok(statSync(`${visualDir}${fileName}`).size > 10000, `${tag}: screenshot must exist and be non-empty`);
              screenshots.push(fileName);
            }

            // Keyboard focus ring via Tab on page (outside modal)
            let tabRingChecked = false;
            for (let step = 0; step < 36 && !tabRingChecked; step += 1) {
              await page.keyboard.press('Tab');
              const activeTag = await page.evaluate(() => document.activeElement?.tagName);
              if (activeTag === 'SELECT') {
                await checkActiveSelectFocusRing(page, `${tag}/keyboard-focus-ring`);
                tabRingChecked = true;
              }
            }
            assert.ok(tabRingChecked, `${tag}: Tab navigation did not reach a select for focus-visible check`);

            stage = 'inbox-filters';
            await selectGotoInbox(page, t);
            const inboxFirstSelect = page.locator('.multica-inbox-filters select').first();
            const secondTypeValue = await inboxFirstSelect.locator('option').nth(1).getAttribute('value');
            assert.ok(secondTypeValue, `${tag}: inbox type filter must have a non-empty option value`);
            const listboxesBeforeInbox = await page.locator('[role="listbox"]').count();
            await inboxFirstSelect.selectOption(secondTypeValue);
            await expectMatrix(page.locator('.multica-inbox-filters button').first()).toBeVisible();
            await auditAll(`${tag}/inbox-active`);
            await assertRowPeers(page, ['.multica-inbox-filters'], `${tag}/inbox-active`);
            assert.equal(await page.locator('[role="listbox"]').count(), listboxesBeforeInbox, `${tag}: selectOption must not mount custom listbox`);

            // Native Arrow key interaction without custom listbox DOM
            await inboxFirstSelect.focus();
            await page.keyboard.press('Tab');
            assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'SELECT', `${tag}: Tab from first inbox filter reaches second filter select`);
            await checkActiveSelectFocusRing(page, `${tag}/inbox-arrow-tab`);
            await page.keyboard.press('ArrowDown');
            await page.waitForTimeout(60);
            assert.equal(await page.locator('[role="listbox"]').count(), listboxesBeforeInbox, `${tag}: ArrowDown on native select must not mount custom role=listbox`);
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('.multica-modal').count(), 0, `${tag}: Escape on filter select must not open modal`);

            await inboxFirstSelect.selectOption('');
            await expectMatrix(page.locator('.multica-inbox-filters button')).toHaveCount(0);

            stage = 'agents-sidebar';
            await selectGotoAgentsSidebar(page, t);
            await auditAll(`${tag}/agents-sidebar`);
            await assertRowPeers(page, ['.multica-team-list-tools'], `${tag}/agents-sidebar`);
            const agentTools = await page.evaluate(() => {
              const tools = document.querySelector('.multica-team-list-tools');
              const input = tools.querySelector('input');
              const select = tools.querySelector('select');
              const field = select.closest('.multica-select-field');
              return {
                fieldWidth: field.getBoundingClientRect().width,
                inputWidth: input.getBoundingClientRect().width,
                inputFont: parseFloat(getComputedStyle(input).fontSize),
                selectFont: parseFloat(getComputedStyle(select).fontSize),
              };
            });
            assert.ok(Math.abs(agentTools.fieldWidth - agentTools.inputWidth) <= 1, `${tag}: agents availability filter width ${agentTools.fieldWidth} != search width ${agentTools.inputWidth}`);
            const agentLayout = await page.locator('section.multica-plugin').getAttribute('data-layout');
            if (agentLayout === 'wide' || agentLayout === 'medium' || agentLayout === 'compact') {
              assert.ok(Math.abs(agentTools.inputFont - agentTools.selectFont) <= 0.5, `${tag}: agents input font ${agentTools.inputFont} != select font ${agentTools.selectFont}`);
            }

            stage = 'agent-create-modal';
            await button(shell(page), t('team.newAgent')).first().click();
            await expectMatrix(dialog(page)).toBeVisible();
            await expectMatrix(dialog(page).getByLabel(t('team.runtime'), { exact: true })).toBeVisible();
            await render(page);
            await settleSelectStyles(page);
            const agentForm = await page.evaluate(formAuditInPage, { context: `${tag}/agent-modal` });
            assert.deepEqual(agentForm.failures, [], `${tag}: agent modal form failures: ${agentForm.failures.join('; ')}`);
            assert.equal(agentForm.disabledEffortChecked, true, `${tag}: agent modal must verify disabled effort Select with ModelPicker`);
            await auditAll(`${tag}/agent-modal`);

            // Tab focus stays inside modal and reaches Select
            const agentModalScope = await page.evaluate(() => {
              const modals = Array.from(document.querySelectorAll('.multica-modal')).filter((el) => el.checkVisibility());
              const m = modals[modals.length - 1];
              m.querySelector('button')?.focus();
              return true;
            });
            assert.ok(agentModalScope);
            let agentSawSelect = false;
            let agentRingChecked = false;
            for (let step = 0; step < 18; step += 1) {
              await page.keyboard.press('Tab');
              const focusState = await page.evaluate(() => {
                const modals = Array.from(document.querySelectorAll('.multica-modal')).filter((el) => el.checkVisibility());
                const m = modals[modals.length - 1];
                const active = document.activeElement;
                const portal = active?.closest('[data-multica-owner]');
                const owner = m.getAttribute('data-multica-owner') ?? m.parentElement?.getAttribute('data-multica-owner');
                return { tag: active?.tagName, inside: m.contains(active) || (!!owner && portal?.getAttribute('data-multica-owner') === owner) };
              });
              assert.ok(focusState.inside, `${tag}: focus escaped Agent modal at Tab step ${step + 1}: ${JSON.stringify(focusState)}`);
              if (focusState.tag === 'SELECT') {
                agentSawSelect = true;
                if (!agentRingChecked) { await checkActiveSelectFocusRing(page, `${tag}/agent-modal-select-ring`); agentRingChecked = true; }
              }
            }
            assert.ok(agentSawSelect, `${tag}: Tab order in Agent modal must visit Select controls`);
            await page.keyboard.press('Escape');
            await expectMatrix(page.locator('.multica-modal')).toHaveCount(0);

            stage = 'create-issue-modal';
            await selectGotoIssuesList(page, t);
            await page.locator('.multica-issue-toolbar').getByRole('button', { name: t('issues.create'), exact: true }).first().click();
            await expectMatrix(dialog(page)).toBeVisible();
            await expectMatrix(dialog(page).getByLabel(t('create.name'), { exact: true })).toBeVisible();
            await expectMatrix(dialog(page).getByLabel(t('create.description'), { exact: true })).toBeVisible();
            await render(page);
            await settleSelectStyles(page);
            const createForm = await page.evaluate(formAuditInPage, { context: `${tag}/create-issue-modal` });
            assert.deepEqual(createForm.failures, [], `${tag}: create-issue modal form failures: ${createForm.failures.join('; ')}`);
            assert.ok(createForm.fieldCount >= 6, `${tag}: create-issue modal should audit core + relation select fields, got ${createForm.fieldCount}`);
            await auditAll(`${tag}/create-issue-modal`);

            const statusField = dialog(page).getByLabel(t('create.status'), { exact: true });
            const listboxesBeforeModal = await page.locator('[role="listbox"]').count();
            await statusField.selectOption('in_progress');
            await expectMatrix(statusField).toHaveValue('in_progress');
            assert.equal(await page.locator('[role="listbox"]').count(), listboxesBeforeModal, `${tag}: modal selectOption must not mount custom listbox`);
            assert.equal(await page.evaluate(() => {
              const modal = document.querySelector('.multica-modal:last-of-type') ?? Array.from(document.querySelectorAll('.multica-modal')).at(-1);
              return modal?.contains(document.activeElement) ?? false;
            }), true, `${tag}: selectOption keeps focus inside modal`);

            // Modal Tab containment
            await dialog(page).locator('.multica-modal-header button, button').first().focus();
            let modalSawSelect = false;
            for (let step = 0; step < 16; step += 1) {
              await page.keyboard.press('Tab');
              const focusState = await page.evaluate(() => {
                const modals = Array.from(document.querySelectorAll('.multica-modal')).filter((el) => el.checkVisibility());
                const m = modals[modals.length - 1];
                const active = document.activeElement;
                const portal = active?.closest('[data-multica-owner]');
                const owner = m.getAttribute('data-multica-owner') ?? m.parentElement?.getAttribute('data-multica-owner');
                return { tag: active?.tagName, inside: !!m && (m.contains(active) || (!!owner && portal?.getAttribute('data-multica-owner') === owner)) };
              });
              assert.ok(focusState.inside, `${tag}: focus escaped Create Issue modal at Tab step ${step + 1}`);
              if (focusState.tag === 'SELECT') modalSawSelect = true;
            }
            assert.ok(modalSawSelect, `${tag}: Tab order in Create Issue modal must visit Select`);
            await page.keyboard.press('Escape');
            await expectMatrix(page.locator('.multica-modal')).toHaveCount(0);

            stage = 'squad-modal';
            await page.locator('.multica-top-nav [data-area="team"]').click();
            await selectTeamTab(page, t('shell.team.squads'));
            await button(shell(page), t('team.newSquad')).first().click();
            await expectMatrix(dialog(page)).toBeVisible();
            await expectMatrix(dialog(page).locator('.multica-form-grid select')).toHaveCount(1);
            await render(page);
            await settleSelectStyles(page);
            const squadForm = await page.evaluate(formAuditInPage, { context: `${tag}/squad-modal` });
            assert.deepEqual(squadForm.failures, [], `${tag}: squad modal form failures: ${squadForm.failures.join('; ')}`);
            await auditAll(`${tag}/squad-modal`);
            const squadPair = await page.evaluate(() => {
              const modal = Array.from(document.querySelectorAll('.multica-modal')).filter((el) => el.checkVisibility()).at(-1);
              const leader = modal.querySelector('.multica-form-grid select');
              const multi = modal.querySelector('.multica-multi-trigger');
              return leader && multi ? { leaderH: leader.getBoundingClientRect().height, multiH: multi.getBoundingClientRect().height } : null;
            });
            assert.ok(squadPair, `${tag}: squad modal must show Leader select and MultiSelect trigger`);
            assert.ok(Math.abs(squadPair.leaderH - squadPair.multiH) <= 1, `${tag}: Leader select height ${squadPair.leaderH} vs MultiSelect trigger height ${squadPair.multiH}`);
            await page.keyboard.press('Escape');
            await expectMatrix(page.locator('.multica-modal')).toHaveCount(0);

            stage = 'cleanup-check';
            assert.equal(await page.locator('.multica-modal').count(), 0, `${tag}: no mounted Multica modals at end of combination`);
          } catch (cause) {
            throw new Error(`polish-select-controls-matrix failed at ${tag} stage ${stage}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
          }
          comboResults.push(`${tag}:ok`);
          console.log(`polish-select-controls-matrix ${comboResults.length}/20 ok: ${tag}`);
        }
      }
    }

    // Independent coarse-pointer touch context
    const browser = page.context().browser();
    assert.ok(browser, 'main page belongs to a browser instance');
    const coarseContext = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 375, height: 900 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    let coarseChecks = 0;
    try {
      const opened = await openMockedContextPage(coarseContext, page.url(), { theme: 'light', language: 'zh-CN' });
      const coarsePage = opened.page;
      coarsePage.setDefaultTimeout(10000);
      const coarseT = matrixT('zh-CN');
      assert.equal(await coarsePage.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'coarse context must match (pointer: coarse)');

      const runCoarse = async (label) => {
        const audit = await assertSelectAudit(coarsePage, { context: `coarse/${label}`, coarse: true, minSelectCount: 2 });
        assert.ok(audit.minChevronContrast === null || audit.minChevronContrast >= 3);
        coarseChecks += 1;
        return audit;
      };

      await selectGotoIssuesList(coarsePage, coarseT);
      await runCoarse('issues-list');
      const coarseHeader = await coarsePage.evaluate(rowPeersAuditInPage, { selectors: ['.multica-workspace-controls', '.multica-header-actions'], context: 'coarse/header' });
      assert.deepEqual(coarseHeader.failures, [], `coarse header touch rows: ${coarseHeader.failures.join('; ')}`);

      await selectGotoInbox(coarsePage, coarseT);
      const coarseType = coarsePage.locator('.multica-inbox-filters select').first();
      await coarseType.selectOption(await coarseType.locator('option').nth(1).getAttribute('value'));
      await expectMatrix(coarsePage.locator('.multica-inbox-filters button').first()).toBeVisible();
      await runCoarse('inbox-active');
      const coarseInbox = await coarsePage.evaluate(rowPeersAuditInPage, { selectors: ['.multica-inbox-filters'], context: 'coarse/inbox' });
      assert.deepEqual(coarseInbox.failures, [], `coarse inbox touch rows: ${coarseInbox.failures.join('; ')}`);
      const coarseInboxHeights = await coarsePage.locator('.multica-inbox-filters').evaluate((box) => Array.from(box.querySelectorAll('select, button')).filter((el) => el.checkVisibility()).map((el) => el.getBoundingClientRect().height));
      assert.ok(coarseInboxHeights.every((h) => h >= 43.99), `coarse inbox controls must all be >=44px: ${JSON.stringify(coarseInboxHeights)}`);

      await selectGotoAgentsSidebar(coarsePage, coarseT);
      await runCoarse('agents-sidebar');
      const coarseAgent = await coarsePage.evaluate(rowPeersAuditInPage, { selectors: ['.multica-team-list-tools'], context: 'coarse/agents' });
      assert.deepEqual(coarseAgent.failures, [], `coarse agents touch rows: ${coarseAgent.failures.join('; ')}`);

      await selectGotoIssueDetail(coarsePage, coarseT);
      await runCoarse('issue-detail');
      const coarseComposer = await coarsePage.evaluate(rowPeersAuditInPage, { selectors: ['.multica-composer-tools'], context: 'coarse/composer' });
      assert.deepEqual(coarseComposer.failures, [], `coarse composer touch rows: ${coarseComposer.failures.join('; ')}`);
      const coarseDetailHeights = await coarsePage.locator('.multica-property-bar').evaluate((bar) => Array.from(bar.querySelectorAll('select')).map((el) => el.getBoundingClientRect().height));
      assert.ok(coarseDetailHeights.length === 3 && coarseDetailHeights.every((h) => h >= 43.99), `coarse property bar selects >=44px: ${JSON.stringify(coarseDetailHeights)}`);
      assert.deepEqual(opened.state.pageErrors ?? [], [], 'coarse page must have no page errors');
    } finally {
      await coarseContext.close();
    }

    return {
      combinations: comboResults.length,
      totalSelectAudits,
      minTextContrast: Math.round(minTextContrast * 100) / 100,
      minChevronContrast: Math.round(minChevronContrast * 100) / 100,
      minOptionContrast: Math.round(minOptionContrast * 100) / 100,
      coarseScenesChecked: coarseChecks,
      coarseContextClosed: true,
      screenshots,
      combinationResults: comboResults,
    };
  } },
};
