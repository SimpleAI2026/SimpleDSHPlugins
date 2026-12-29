#!/usr/bin/env node
// Alignment audit: real DSH Web + Chrome + fixed API fixtures, no model calls.
// Measures page and modal geometry at 1280 / 640 / 375 and fails on drift > 1px.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { openMockedContextPage, startHarness } from './visual-check.mjs';
import { collectSurface, SURFACE_VARIANTS, surfaceChecks, surfaceFixture, surfaceScenarios } from './alignment-surfaces.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputRoot = path.join(root, '.cache/e2e/alignment');
const widths = (process.env.ALIGNMENT_WIDTHS ?? '1280,640,375').split(',').map(Number);
const only = process.env.ALIGNMENT_ONLY?.split(',').filter(Boolean);
const TOL = 1;

function collectPage() {
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width || r.height ? { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } : null; };
  const q = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().width > 0);
  const chat = document.querySelector('.multica-team-detail multica-agent-chat')?.shadowRoot;
  return {
    viewport: { w: innerWidth, h: innerHeight },
    root: rect(q('section.multica-plugin:not(.multica-modal-backdrop)')),
    headerControls: all('.multica-header .multica-workspace, .multica-header .multica-top-nav-item, .multica-header .multica-btn, .multica-header .multica-status-pill, .multica-header .multica-language-select').map(rect),
    pageTitle: rect(q('.multica-page-title')),
    teamTabs: all('.multica-team-tab').map(rect),
    pageButtons: all('.multica-page-header-actions .multica-btn').map(rect),
    toolsInput: rect(q('.multica-team-list-tools > input')),
    toolsSelect: rect(q('.multica-team-list-tools .multica-select')),
    sidebar: rect(q('.multica-team-sidebar')),
    listRows: all('.multica-team-list-row').map((row) => ({ row: rect(row), text: rect(row.querySelector('strong')) })),
    detailHead: rect(q('.multica-agent-detail-header h2')),
    detailHeader: rect(q('.multica-agent-detail-header')),
    sections: all('.multica-team-detail .multica-team-section').map(rect),
    sectionTitles: all('.multica-team-detail .multica-team-section > h2').map(rect),
    teamContent: rect(q('.multica-team-content')),
    chatPanel: rect(q('.multica-team-detail .multica-chat-panel')),
    chatTitle: rect(chat?.querySelector('.sc-header .sc-title')),
    chatToolbarButtons: [...(chat?.querySelectorAll('.sc-header .sc-icon-btn') ?? [])].filter((el) => el.checkVisibility()).map(rect),
    composer: rect(chat?.querySelector('.sc-composer-card')),
    memberCards: all('.multica-member-card').map(rect),
    memberList: rect(q('.multica-member-list')),
    issueFilters: all('.multica-issue-filters > input, .multica-issue-filters .multica-select').map(rect),
    issueRows: all('.multica-issue-link').map(rect),
    listPanel: rect(q('.multica-issue-list-panel, .multica-inbox-list-panel')),
    inboxToolbar: rect(q('.multica-inbox-toolbar')),
    inboxTabs: all('.multica-inbox-tabs button').map(rect),
    inboxFilters: all('.multica-inbox-filters .multica-select').map(rect),
    inboxRows: all('.multica-inbox-row').map((row) => ({ row: rect(row), text: rect(row.querySelector('strong')) })),
    detailTitle: rect(q('.multica-issue-detail h1')),
    detailSections: all('.multica-issue-detail .multica-description, .multica-issue-detail .multica-detail-section').map(rect),
    propertyBar: rect(q('.multica-property-bar')),
    asideSections: all('.multica-detail-aside .multica-detail-section').map(rect),
    detailMain: rect(q('.multica-detail-main')),
    detailAside: rect(q('.multica-detail-aside')),
    execHeading: rect(q('.multica-execution-log .multica-section-heading > button')),
    execButtons: all('.multica-execution-log .multica-section-heading .multica-btn').map(rect),
    horizontalOverflow: document.documentElement.scrollWidth - innerWidth,
  };
}

function collectModal() {
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width || r.height ? { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom } : null; };
  const dialogs = [...document.querySelectorAll('.multica-modal[role="dialog"]')];
  const d = dialogs.at(-1);
  const body = d.querySelector('.multica-modal-body');
  const title = d.querySelector('.multica-modal-title');
  const close = d.querySelector('.multica-modal-header-actions > .multica-btn-icon');
  const chat = d.querySelector('multica-agent-chat')?.shadowRoot;
  const lineHeight = parseFloat(getComputedStyle(title).lineHeight) || 30;
  const text = (el) => (el?.textContent ?? el?.getAttribute?.('aria-label') ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
  const control = (el) => ({ tag: el.tagName.toLowerCase(), cls: String(el.className), text: text(el), ...rect(el) });
  return {
    viewport: { w: innerWidth, h: innerHeight },
    backdrop: rect(d.parentElement),
    modal: rect(d),
    title: rect(title),
    titleLines: Math.round(title.getBoundingClientRect().height / lineHeight),
    heading: rect(d.querySelector('.multica-modal-heading')),
    close: rect(close),
    header: rect(d.querySelector('.multica-modal-header')),
    body: rect(body),
    bodyOverflowX: body.scrollWidth - body.clientWidth,
    footer: rect(d.querySelector('.multica-modal-footer')),
    footerButtons: [...d.querySelectorAll('.multica-modal-footer > .multica-btn, .multica-modal-footer > * > .multica-btn')].map(control),
    headerItems: [...d.querySelectorAll('.multica-modal-header-actions > *, .multica-transcript-header-actions > *')].filter((el) => getComputedStyle(el).display !== 'contents').map(control),
    firstContent: (() => { const el = body.querySelector('.multica-field-label, .multica-model-label-row .multica-model-label, p, .multica-member-guide h2, .multica-preference-row, .multica-notice, .multica-run-history-row, .multica-transcript-actions'); return el ? rect(el) : null; })(),
    fields: [...body.querySelectorAll('.multica-form-grid > *')].map((cell) => {
      const label = cell.querySelector('.multica-field-label, .multica-model-label-row, label');
      const ctl = cell.querySelector('input, textarea, select, .multica-model-trigger, .multica-multi-trigger');
      return { label: rect(label), labelText: text(label), control: rect(ctl), controlTag: ctl?.tagName.toLowerCase() ?? null };
    }),
    checkboxes: [...body.querySelectorAll('input[type="checkbox"]')].map((box) => ({ box: rect(box), row: rect(box.closest('label')) })),
    toolbar: [...body.querySelectorAll('.multica-transcript-toolbar input, .multica-transcript-toolbar button')].map(control),
    relationCells: [...body.querySelectorAll('.multica-relation-candidate')].map((cell) => ({
      label: rect(cell.querySelector('.multica-field-label')), select: rect(cell.querySelector('.multica-select')), search: rect(cell.querySelector('input[type="search"]')),
    })),
    chat: {
      title: rect(body.querySelector('.multica-modal-title')),
      toolbarButtons: [...(chat?.querySelectorAll('.sc-header .sc-icon-btn') ?? [])].filter((el) => el.checkVisibility()).map(control),
      composer: rect(chat?.querySelector('.sc-composer-card')),
      textarea: rect(chat?.querySelector('textarea')),
      send: rect(chat?.querySelector('.sc-send')),
    },
    modalTitle: rect(d.querySelector('.multica-modal-heading h2')),
  };
}

function fixtureExtras(state) {
  for (const item of state.runtimes) item.workspaceId = state.workspaceId;
  state.agents[0].environment = { configured: true, keys: ['API_BASE_URL', 'A_VERY_LONG_ENVIRONMENT_VARIABLE_NAME'], persistent: true };
}

async function main() {
  mkdirSync(outputRoot, { recursive: true });
  const harness = await startHarness();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const checks = [];
  const screenshots = [];
  const check = (width, scenario, name, pass, detail) => checks.push({ width, scenario, name, pass: Boolean(pass), detail });
  const near = (a, b, tol = TOL) => a !== null && b !== null && Math.abs(a - b) <= tol;
  const sameHeight = (a, b) => a && b && near(a.h, b.h) && near(a.y + a.h / 2, b.y + b.h / 2);
  const centerY = (r) => r.y + r.h / 2;
  const centerRows = (rects) => { const rows = []; for (const r of rects) { const row = rows.find((g) => Math.abs(centerY(g[0]) - centerY(r)) < 20); if (row) row.push(r); else rows.push([r]); } return rows; };

  try {
    for (const width of widths) {
      for (const scenario of [...pageScenarios, ...modalScenarios]) {
        if (only && !only.includes(scenario.name)) continue;
        const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
        try {
          const seed = await context.newPage();
          await seed.goto(harness.serverUrl, { waitUntil: 'load' });
          await seed.waitForTimeout(400);
          await seed.close();
          const { page } = await openMockedContextPage(context, harness.serverUrl, { setupFixture: fixtureExtras });
          const now = new Date().toISOString();
          await page.route('**/api/multica', (route) => {
            const { action } = JSON.parse(route.request().postData() ?? '{}');
            const ok = (result) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
            if (action === 'label.list') return ok([{ id: crypto.randomUUID(), name: 'bug', color: '#f00' }, { id: crypto.randomUUID(), name: '需要设计评审', color: '#0f0' }]);
            if (action === 'project.list') return ok([{ id: crypto.randomUUID(), name: 'Billing', createdAt: now }]);
            if (action === 'inbox.preferences.get') return ok(['comments', 'mentions', 'assignments', 'status_changes', 'properties', 'agent_failures', 'blockers_done'].map((kind) => ({ kind, enabled: kind !== 'status_changes' })));
            return route.fallback();
          });
          await scenario.open(page);
          await page.waitForTimeout(350);
          const data = await page.evaluate(scenario.modal ? collectModal : collectPage);
          const shot = path.join(outputRoot, `${scenario.name}-${width}.png`);
          await page.screenshot({ path: shot });
          screenshots.push(shot);
          if (scenario.modal) modalChecks(scenario.name, width, data, check, near, centerY, centerRows);
          else pageChecks(scenario.name, width, data, check, near, centerY, sameHeight, centerRows);
          if (data.viewport && data.horizontalOverflow !== undefined) check(width, scenario.name, 'no horizontal page overflow', data.horizontalOverflow <= 1, `overflow=${data.horizontalOverflow}`);
        } catch (error) {
          check(width, scenario.name, 'scenario executed', false, String(error).split('\n')[0].slice(0, 200));
          await context.pages().at(-1)?.screenshot({ path: path.join(outputRoot, `${scenario.name}-${width}-error.png`) }).catch(() => {});
        } finally {
          await context.close();
        }
      }
    }
    for (const width of widths) {
      for (const variant of SURFACE_VARIANTS) {
        for (const scenario of surfaceScenarios) {
          if (only && !only.includes(scenario.name)) continue;
          const name = `${scenario.name}-${variant.theme}-${variant.language}`;
          const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
          try {
            const seed = await context.newPage();
            await seed.goto(harness.serverUrl, { waitUntil: 'load' });
            await seed.waitForTimeout(400);
            await seed.close();
            const { page } = await openMockedContextPage(context, harness.serverUrl, { ...variant, setupFixture: surfaceFixture });
            await scenario.open(page, { ...variant, width });
            await page.waitForTimeout(350);
            const data = await page.evaluate(collectSurface, scenario.surface);
            const shot = path.join(outputRoot, `${name}-${width}.png`);
            await page.screenshot({ path: shot });
            screenshots.push(shot);
            surfaceChecks(name, scenario, { ...variant, width }, data, check);
          } catch (error) {
            check(width, name, 'scenario executed', false, String(error).split('\n').slice(0, 3).join(' ').slice(0, 300));
            await context.pages().at(-1)?.screenshot({ path: path.join(outputRoot, `${name}-${width}-error.png`) }).catch(() => {});
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
    await harness.stop();
  }
  const failures = checks.filter((item) => !item.pass);
  const report = { generatedAt: new Date().toISOString(), widths, tolerancePx: TOL, total: checks.length, failed: failures.length, failures, checks };
  writeFileSync(path.join(outputRoot, 'alignment.json'), `${JSON.stringify(report, null, 2)}\n`);
  for (const failure of failures) console.error(`FAIL ${failure.width}px ${failure.scenario} · ${failure.name} · ${failure.detail}`);
  console.log(`Alignment audit: ${checks.length - failures.length}/${checks.length} checks passed, ${failures.length} failed. report=${path.join(outputRoot, 'alignment.json')}`);
  if (failures.length) process.exitCode = 1;
}

function modalChecks(name, width, m, check, near, centerY, centerRows) {
  const t = (label, pass, detail) => check(width, name, label, pass, detail);
  t('backdrop equals viewport', near(m.backdrop.x, 0, 0.5) && near(m.backdrop.y, 0, 0.5) && near(m.backdrop.w, m.viewport.w, 0.5) && near(m.backdrop.h, m.viewport.h, 0.5), `backdrop=${JSON.stringify(m.backdrop)} viewport=${JSON.stringify(m.viewport)}`);
  t('modal stays inside viewport', m.modal.x >= -0.5 && m.modal.y >= -0.5 && m.modal.right <= m.viewport.w + 0.5 && m.modal.bottom <= m.viewport.h + 0.5, `modal=${JSON.stringify(m.modal)}`);
  t('body has no horizontal overflow', m.bodyOverflowX <= 1, `overflowX=${m.bodyOverflowX}`);
  if (m.firstContent && !m.chat.composer) t('title and body share the left inset', near(m.title.x, m.firstContent.x), `title.x=${m.title.x} body.x=${m.firstContent.x}`);
  if (m.footerButtons.length) {
    const last = m.footerButtons.at(-1);
    t('close and footer share the right inset', near(m.close.right, last.right), `close.right=${m.close.right} footer.right=${last.right}`);
    t('footer buttons share one height', m.footerButtons.every((b) => near(b.h, m.footerButtons[0].h)), m.footerButtons.map((b) => `${b.text}:${b.h}`).join(','));
  } else if (m.chat.composer) {
    t('chat composer shares title insets', near(m.chat.composer.x, m.title.x) && near(m.chat.composer.right, m.close.right), `composer=${JSON.stringify(m.chat.composer)} title.x=${m.title.x} close.right=${m.close.right}`);
  }
  if (m.chat.toolbarButtons.length) {
    const closeH = m.close.h;
    t('chat toolbar buttons match control height', m.chat.toolbarButtons.every((b) => near(b.h, closeH)), m.chat.toolbarButtons.map((b) => `${b.text}:${b.h}`).join(',') + ` close:${closeH}`);
    t('chat send matches toolbar height', near(m.chat.send.h, closeH), `send:${m.chat.send.h} close:${closeH}`);
  }
  if (m.headerItems.length > 1) {
    const ref = m.headerItems.find((item) => item.cls.includes('multica-btn-icon')) ?? m.headerItems[0];
    t('header actions share one center line per row', centerRows(m.headerItems).every((row) => row.every((item) => near(centerY(item), centerY(row[0])))), m.headerItems.map((item) => `${item.text || item.tag}:${centerY(item).toFixed(1)}`).join(','));
    t('header action buttons share one height', m.headerItems.filter((item) => item.cls.includes('multica-btn')).every((item) => near(item.h, ref.h)), m.headerItems.map((item) => `${item.text}:${item.h}`).join(','));
  }
  if (name === 'transcript' && width <= 500) {
    t('compact transcript title uses at most two lines', m.titleLines <= 2, `lines=${m.titleLines} title=${JSON.stringify(m.title)}`);
    const actions = m.headerItems.filter((item) => !item.cls.includes('multica-btn-icon'));
    t('compact transcript actions move below the title', actions.every((item) => item.y >= m.title.bottom - 0.5), `title.bottom=${m.title.bottom} actions=${actions.map((a) => a.y).join(',')}`);
  }
  if (name === 'transcript') {
    const heights = new Set(m.toolbar.map((item) => Math.round(item.h)));
    t('transcript toolbar controls share one height', heights.size === 1, `heights=${[...heights].join(',')}`);
    t('transcript toolbar controls share one center line per row', centerRows(m.toolbar).every((row) => row.every((item) => near(centerY(item), centerY(row[0])))), m.toolbar.map((item) => centerY(item).toFixed(1)).join(','));
  }
  if (name === 'inbox-preferences') {
    t('preference checkboxes are 16px square', m.checkboxes.length > 0 && m.checkboxes.every((c) => near(c.box.w, 16, 0.5) && near(c.box.h, 16, 0.5)), m.checkboxes.map((c) => `${c.box.w}x${c.box.h}`).join(','));
    t('preference rows share one height', m.checkboxes.every((c) => near(c.row.h, m.checkboxes[0].row.h)), m.checkboxes.map((c) => c.row.h).join(','));
    t('preference checkboxes center with their row', m.checkboxes.every((c) => near(centerY(c.box), centerY(c.row))), m.checkboxes.map((c) => `${centerY(c.box).toFixed(1)}/${centerY(c.row).toFixed(1)}`).join(','));
  }
  if (name === 'agent-create') {
    const fields = m.fields.filter((f) => f.label && f.control);
    t('every agent field puts its label above the control', fields.every((f) => f.label.bottom <= f.control.y + 0.5), fields.map((f) => `${f.labelText}:${f.label.bottom}/${f.control.y}`).join(' '));
    const rows = [];
    for (const field of m.fields.filter((item) => item.label)) { const row = rows.find((r) => near(r[0].label.y, field.label.y)); if (row) row.push(field); else rows.push([field]); }
    for (const row of rows) {
      const withControl = row.filter((f) => f.control);
      if (withControl.length < 2) continue;
      t('side-by-side fields share one label top', withControl.every((f) => near(f.label.y, withControl[0].label.y)), withControl.map((f) => `${f.labelText}:${f.label.y}`).join(','));
      t('side-by-side fields share one control top', withControl.every((f) => near(f.control.y, withControl[0].control.y)), withControl.map((f) => `${f.labelText}:${f.control.y}`).join(','));
    }
  }
  if (name === 'create-issue') {
    const cells = m.relationCells;
    t('relation label sits above its select', cells.length === 2 && cells.every((c) => c.label.bottom <= c.select.y + 0.5), cells.map((c) => `${c.label.bottom}/${c.select.y}`).join(' '));
    t('relation search sits below the label', cells.length === 2 && cells.every((c) => c.search.y >= c.select.bottom - 0.5), cells.map((c) => `${c.search.y}/${c.select.bottom}`).join(' '));
    t('relation columns share label and select tops', cells.length === 2 && near(cells[0].label.y, cells[1].label.y) && near(cells[0].select.y, cells[1].select.y), cells.map((c) => `${c.label.y}/${c.select.y}`).join(' '));
  }
}

function pageChecks(name, width, p, check, near, centerY, sameHeight, centerRows) {
  const t = (label, pass, detail) => check(width, name, label, pass, detail);
  if (p.headerControls.length) {
    const h = p.headerControls.map((c) => Math.round(c.h));
    t('header controls share one height', new Set(h).size === 1, `heights=${h.join(',')}`);
    t('header controls share one center line per row', centerRows(p.headerControls).every((row) => row.every((c) => near(centerY(c), centerY(row[0])))), p.headerControls.map((c) => centerY(c).toFixed(1)).join(','));
  }
  if (name === 'page-agents') {
    t('page title aligns with the first team tab', near(p.pageTitle.x, p.teamTabs[0].x), `title=${p.pageTitle.x} tab=${p.teamTabs[0].x}`);
    t('page header action right edge aligns with detail sections', near(p.pageButtons.at(-1).right, p.sections[0].right), `action.right=${p.pageButtons.at(-1).right} section.right=${p.sections[0].right}`);
    if (p.toolsInput && p.toolsSelect && p.listRows[0]) t('sidebar search, filter and row text share a left edge', near(p.toolsInput.x, p.toolsSelect.x) && near(p.toolsInput.x, p.listRows[0].text.x), `input=${p.toolsInput.x} select=${p.toolsSelect.x} row=${p.listRows[0].text.x}`);
    if (p.sidebar && p.listRows[0]) t('selected list row spans the sidebar width', near(p.listRows[0].row.w, p.sidebar.w) && near(p.listRows[0].row.x, p.sidebar.x), `row=${p.listRows[0].row.w}@${p.listRows[0].row.x} sidebar=${p.sidebar.w}@${p.sidebar.x}`);
    t('detail header and sections share the left inset', near(p.detailHead.x, p.sectionTitles[0].x), `head=${p.detailHead.x} section=${p.sectionTitles[0].x}`);
    t('chat panel spans the detail column without inset', near(p.chatPanel.x, p.teamContent.x) && near(p.chatPanel.right, p.teamContent.right), `chat=${p.chatPanel.x}-${p.chatPanel.right} column=${p.teamContent.x}-${p.teamContent.right}`);
    t('chat title aligns with section titles', near(p.chatTitle.x, p.sectionTitles[0].x), `chat=${p.chatTitle.x} section=${p.sectionTitles[0].x}`);
    t('chat composer shares section left and right edges', near(p.composer.x, p.sectionTitles[0].x) && near(p.composer.right, p.sections[0].right), `composer=${p.composer.x}-${p.composer.right} section=${p.sectionTitles[0].x}-${p.sections[0].right}`);
  }
  if (name === 'page-runtimes') {
    t('runtime chat panel spans the detail column', p.chatPanel && near(p.chatPanel.x, p.teamContent.x) && near(p.chatPanel.right, p.teamContent.right), `chat=${p.chatPanel?.x}-${p.chatPanel?.right} column=${p.teamContent.x}-${p.teamContent.right}`);
    if (p.chatTitle && p.sectionTitles.length) t('runtime chat title aligns with section titles', near(p.chatTitle.x, p.sectionTitles[0].x), `chat=${p.chatTitle.x} section=${p.sectionTitles[0].x}`);
    t('runtime chat section appears before the protocol section', Boolean(p.chatPanel) && p.sections.length >= 3 && p.chatPanel.y < p.sections[2].y, `chat.y=${p.chatPanel?.y} sections=${p.sections.map((s) => Math.round(s.y)).join(',')}`);
  }
  if (name === 'page-members') {
    t('members page title aligns with member cards', near(p.pageTitle.x, p.memberCards[0].x), `title=${p.pageTitle.x} card=${p.memberCards[0].x}`);
  }
  if (name === 'page-issues') {
    t('issue filter controls align with row text', near(p.issueFilters[0].x, p.issueRows[0].x), `filter=${p.issueFilters[0].x} row=${p.issueRows[0].x}`);
  }
  if (name === 'page-issue-detail') {
    t('execution log heading centers with its actions', p.execButtons.length > 0 && near(centerY(p.execHeading), centerY(p.execButtons[0])), `heading=${centerY(p.execHeading)} actions=${centerY(p.execButtons[0])}`);
    t('detail title aligns with the first section', near(p.detailTitle.x, p.detailSections[0].x), `title=${p.detailTitle.x} section=${p.detailSections[0].x}`);
    t('property bar and relation sections share the right edge', near(p.propertyBar.right, p.asideSections[0].right), `property=${p.propertyBar.right} section=${p.asideSections[0].right}`);
    const sideBySide = p.detailAside.x >= p.detailMain.right - 0.5;
    if (width >= 1280) t('properties sit in a side column on wide screens', sideBySide, `main=${JSON.stringify(p.detailMain)} aside=${JSON.stringify(p.detailAside)}`);
    if (width <= 640) t('properties follow the main column on narrow screens', !sideBySide && p.detailAside.y >= p.detailMain.bottom - 0.5, `main.bottom=${p.detailMain.bottom} aside.y=${p.detailAside.y}`);
  }
  if (name === 'page-inbox') {
    t('inbox tabs, filters and row text share a left edge', near(p.inboxTabs[0].x, p.inboxFilters[0].x) && near(p.inboxFilters[0].x, p.inboxRows[0].text.x), `tabs=${p.inboxTabs[0].x} filters=${p.inboxFilters[0].x} row=${p.inboxRows[0].text.x}`);
    t('inbox row highlight spans the list column', near(p.inboxRows[0].row.w, p.listPanel.w) && near(p.inboxRows[0].row.x, p.listPanel.x), `row=${p.inboxRows[0].row.w}@${p.inboxRows[0].row.x} panel=${p.listPanel.w}@${p.listPanel.x}`);
  }
}

const nav = (page, area) => page.locator(`.multica-top-nav [data-area="${area}"]`).click();
const tab = (page, name) => page.getByRole('tab', { name, exact: true }).click();
const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first().click();
const openIssue = async (page) => { await nav(page, 'issues'); await page.locator('.multica-issue-link').first().click(); await page.locator('.multica-issue-detail h1').waitFor(); };

const pageScenarios = [
  { name: 'page-agents', open: async (page) => { await nav(page, 'team'); await page.locator('.multica-team-list-row').first().waitFor(); if (page.viewportSize().width < 780) { await page.locator('.multica-team-list-row').first().click(); await page.locator('.multica-team-detail .multica-chat-panel').waitFor(); } } },
  { name: 'page-runtimes', open: async (page) => { await nav(page, 'team'); await tab(page, '运行时'); await page.locator('.multica-team-list-row').first().waitFor(); if (page.viewportSize().width < 780) await page.locator('.multica-team-list-row').first().click(); await page.locator('.multica-runtime-chat-section').waitFor(); } },
  { name: 'page-squads', open: async (page) => { await nav(page, 'team'); await tab(page, '小队'); } },
  { name: 'page-members', open: async (page) => { await nav(page, 'team'); await tab(page, '成员'); await page.locator('.multica-member-card').waitFor(); } },
  { name: 'page-issues', open: async (page) => { await nav(page, 'issues'); await page.locator('.multica-issue-link').first().waitFor(); } },
  { name: 'page-issue-detail', open: openIssue },
  { name: 'page-inbox', open: async (page) => { await nav(page, 'inbox'); await page.locator('.multica-inbox-row').first().waitFor(); } },
];

const modalScenarios = [
  { name: 'workspace-create', modal: true, open: async (page) => { await button(page, '新建工作区'); await page.locator('.multica-modal').waitFor(); } },
  { name: 'agent-create', modal: true, open: async (page) => { await nav(page, 'team'); await button(page, '新建智能体'); await page.locator('.multica-modal').waitFor(); } },
  { name: 'squad-create', modal: true, open: async (page) => { await nav(page, 'team'); await tab(page, '小队'); await button(page, '新建小队'); await page.locator('.multica-modal').waitFor(); } },
  { name: 'inbox-preferences', modal: true, open: async (page) => { await nav(page, 'inbox'); await button(page, '收件箱的更多操作'); await page.getByRole('menuitem', { name: /偏好|通知设置|通知偏好/ }).first().click(); await page.locator('.multica-preference-row').first().waitFor(); } },
  { name: 'issue-delete', modal: true, open: async (page) => { await openIssue(page); await button(page, '任务的更多操作'); await page.getByRole('menuitem', { name: '删除', exact: true }).click(); await page.locator('.multica-modal').waitFor(); } },
  { name: 'issue-runs', modal: true, open: async (page) => { await openIssue(page); await button(page, '查看全部运行'); await page.locator('.multica-run-history-row').first().waitFor(); } },
  { name: 'transcript', modal: true, open: async (page) => { await openIssue(page); await page.locator('.multica-run-open').first().click(); await page.locator('.multica-transcript').waitFor(); } },
  { name: 'chat-dialog', modal: true, open: async (page) => { await nav(page, 'team'); await page.locator('.multica-team-list-row').first().waitFor(); if (page.viewportSize().width < 780) await page.locator('.multica-team-list-row').first().click(); const open = page.getByRole('button', { name: '在弹窗中打开', exact: true }).first(); await open.waitFor(); await open.click(); await page.locator('.multica-modal multica-agent-chat textarea').waitFor(); } },
];

await main();
