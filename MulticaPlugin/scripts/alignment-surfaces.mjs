// Review, diff, activity, quick-open and worktree surfaces for alignment-check.mjs.
// Each runs at every width in both themes and both languages.

export const SURFACE_VARIANTS = ['light', 'dark'].flatMap((theme) => ['zh-CN', 'en'].map((language) => ({ theme, language })));

const DIFF = [
  'diff --git a/src/export.ts b/src/export.ts',
  '--- a/src/export.ts',
  '+++ b/src/export.ts',
  '@@ -1,3 +1,4 @@',
  ' export function toCsv(rows: string[][]): string {',
  "-  return rows.map((row) => row.join(',')).join('\\n');",
  '+  const quote = (value: string) => /[",\\n]/.test(value) ? `"${value.replaceAll(\'"\', \'""\')}"` : value;',
  "+  return rows.map((row) => row.map(quote).join(',')).join('\\r\\n');",
  ' }',
  '',
].join('\n');

const LONG_PATH = 'src/features/invoices/export/a-rather-long-directory-name/csv-export-formatting.test.ts';

export function surfaceFixture(state) {
  for (const item of state.runtimes) item.workspaceId = state.workspaceId;
  Object.assign(state.issue, { status: 'in_review' });
  Object.assign(state.run, { status: 'completed', completedAt: state.run.createdAt, workdirMode: 'worktree', output: 'Added quoted CSV export and tests. 已补充带引号的 CSV 导出与测试。' });
  state.issue.latestRun = { ...state.issue.latestRun, status: 'completed', changes: { files: 3, additions: 42, deletions: 7 } };
  state.respond = surfaceResponder(state);
}

function surfaceResponder(state) {
  const now = new Date().toISOString();
  const active = [
    { ...state.run, id: crypto.randomUUID(), status: 'running', completedAt: null, output: null, startedAt: now, issueIdentifier: state.issue.identifier, activity: 'Bash: pnpm test -- export --reporter verbose --a-very-long-flag-that-has-to-be-truncated-somewhere' },
    { ...state.run, id: crypto.randomUUID(), status: 'queued', completedAt: null, output: null, startedAt: null, issueIdentifier: 'MUL-149', issueId: state.issues[1].id, queueReason: 'waiting_previous' },
  ];
  return (action, payload) => {
    if (action === 'run.list' && payload.active) return (active);
    if (action === 'issue.list' && payload.sort === 'attention') {
      const items = state.issues.map((item, index) => ({ ...item, attentionGroup: index === 0 ? 'needs_you' : 'active' }));
      return ({ items, total: items.length, nextCursor: null, groups: { needs_you: 1, active: 1, other: 0, closed: 12 } });
    }
    if (action === 'run.changes') return ({
      available: true, baseCommit: 'a'.repeat(40), branch: 'multica/MUL-148/run', path: '/synthetic/MUL-148', omittedFiles: 0, incomplete: false,
      files: [
        { path: 'src/export.ts', status: 'modified', additions: 30, deletions: 7, binary: false },
        { path: LONG_PATH, status: 'added', additions: 12, deletions: 0, binary: false },
        { path: 'docs/导出说明.md', status: 'untracked', additions: null, deletions: null, binary: false },
      ],
      totals: { files: 3, additions: 42, deletions: 7 },
    });
    if (action === 'run.changes.file') return ({ path: payload.path, diff: DIFF, truncated: false, binary: false });
    if (action === 'workdir.list') return ({ items: [
      { path: '/Users/someone/.dsh/plugins/dsh-multica-plugin/worktrees/0c2f1c5e/MUL-148-a-very-long-directory-name/repository', branch: 'multica/MUL-148/builder', issueIdentifier: 'MUL-148', issueTitle: state.issue.title, agentName: state.agents[0].name, lastUsedAt: now, state: 'dirty', sizeBytes: 48_300_000, inUseBy: [] },
      { path: '/synthetic/MUL-149', branch: 'multica/MUL-149/reviewer', issueIdentifier: 'MUL-149', issueTitle: 'Second fixture task', agentName: 'Reviewer', lastUsedAt: now, state: 'clean', sizeBytes: null, inUseBy: [active[1].id] },
    ] });
    return undefined;
  };
}

const openReviewIssue = async (page) => {
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await page.locator('.multica-issue-link').first().click();
  await page.locator('.multica-review-changes').filter({ hasText: '42' }).waitFor();
};

export const surfaceScenarios = [
  { name: 'attention-list', surface: '.multica-issue-list-panel', open: async (page) => {
    await page.locator('.multica-top-nav [data-area="issues"]').click();
    await page.locator('.multica-issue-link').nth(1).waitFor();
  } },
  { name: 'review-section', surface: '.multica-review', open: openReviewIssue },
  { name: 'review-diff', surface: '.multica-modal', modal: true, open: async (page, { language, width }) => {
    await openReviewIssue(page);
    await page.locator('.multica-review').getByRole('button', { name: language === 'en' ? 'View changes' : '查看改动', exact: true }).click();
    await page.locator('.multica-changes-files button').first().waitFor();
    if (width <= 640) await page.locator('.multica-changes-files button').first().click();
    await page.locator('.multica-diff').waitFor();
  } },
  { name: 'activity-list', surface: '.multica-popover', modal: true, open: async (page) => {
    await page.locator('.multica-status-counts').first().click();
    await page.locator('.multica-activity-panel li').nth(1).waitFor();
  } },
  { name: 'quick-open', surface: '.multica-modal', modal: true, open: async (page) => {
    await page.locator('.multica-top-nav [data-area="issues"]').click();
    await page.locator('.multica-issue-link').first().waitFor();
    await page.locator('.multica-top-nav [data-area="issues"]').press('Control+k');
    await page.locator('.multica-quick-open [role="option"]').first().waitFor();
    await page.locator('.multica-quick-open input').fill('MUL');
    await page.locator('.multica-quick-open [role="option"]').filter({ hasText: 'MUL-148' }).first().waitFor();
  } },
  { name: 'workdirs', surface: '.multica-modal', modal: true, open: async (page, { language }) => {
    await page.locator('.multica-top-nav [data-area="team"]').click();
    await page.getByRole('tab', { name: language === 'en' ? 'Runtimes' : '运行时', exact: true }).click();
    await page.getByRole('button', { name: language === 'en' ? 'Worktrees' : '工作目录', exact: true }).click();
    await page.locator('.multica-workdirs li').nth(1).waitFor();
  } },
];

export function collectSurface(selector) {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const surface = [...document.querySelectorAll(selector)].at(-1);
  const box = rect(surface);
  const scrolls = (el) => { for (let node = el.parentElement; node && node !== surface; node = node.parentElement) { if (getComputedStyle(node).overflowX !== 'visible') return true; } return false; };
  const visible = [...surface.querySelectorAll('button, input, select, textarea, p, h2, h3, li, code, span, strong')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 0 && !el.closest('.multica-sr-only'));
  const escaped = visible.filter((el) => !scrolls(el) && (el.getBoundingClientRect().right > box.right + 1 || el.getBoundingClientRect().x < box.x - 1))
    .map((el) => `${el.tagName.toLowerCase()}.${String(el.className)}:${el.textContent.trim().slice(0, 30)}`);
  // A control whose label no longer fits its own box is unreadable even without page overflow.
  const squeezed = [...surface.querySelectorAll('button, select, input[type="search"]')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 0 && !el.closest('.multica-sr-only, .multica-diff-add-note'))
    .filter((el) => el.getBoundingClientRect().width < 24 || (el.tagName === 'BUTTON' && el.classList.contains('multica-btn') && el.scrollWidth > el.clientWidth + 1))
    .map((el) => `${el.tagName.toLowerCase()}:${el.textContent.trim().slice(0, 30)}@${Math.round(el.getBoundingClientRect().width)}`);
  const rows = new Map();
  for (const button of surface.querySelectorAll('.multica-btn')) {
    if (!button.checkVisibility() || !button.getBoundingClientRect().height) continue;
    const list = rows.get(button.parentElement) ?? [];
    list.push(rect(button));
    rows.set(button.parentElement, list);
  }
  const unevenRows = [...rows.values()].filter((list) => list.some((a) => list.some((b) => Math.abs((a.y + a.h / 2) - (b.y + b.h / 2)) < 8 && Math.abs(a.h - b.h) > 1)))
    .map((list) => list.map((item) => item.h).join('/'));
  let background = null;
  for (let node = surface; node && !background; node = node.parentElement ?? node.getRootNode().host) {
    const match = getComputedStyle(node).backgroundColor.match(/[\d.]+/g);
    if (match && (match[3] === undefined || Number(match[3]) > 0.5)) background = match.slice(0, 3).map(Number);
  }
  const shown = (query) => { const el = surface.querySelector(query); return el && el.checkVisibility() && el.getBoundingClientRect().width > 0 ? rect(el) : null; };
  return {
    viewport: { w: innerWidth, h: innerHeight },
    box,
    pageOverflow: document.documentElement.scrollWidth - innerWidth,
    surfaceOverflow: surface.scrollWidth - surface.clientWidth,
    escaped: escaped.slice(0, 5),
    squeezed: squeezed.slice(0, 5),
    unevenRows,
    rawKeys: surface.innerText.match(/未翻译文本|Untranslated text/g) ?? surface.innerText.match(/\b(?:review|changes|activity|quick|workdirs|issues|run|shell)\.[a-zA-Z]+\.?[a-zA-Z]*(?=\s|$)|\{\{\w+\}\}/g),
    luminance: background ? (0.2126 * background[0] + 0.7152 * background[1] + 0.0722 * background[2]) / 255 : null,
    files: shown('.multica-changes-files'),
    diff: shown('.multica-changes-diff'),
    body: (() => { const el = surface.querySelector('.multica-modal-body'); return el ? { overflow: el.scrollWidth - el.clientWidth } : null; })(),
  };
}

export function surfaceChecks(name, scenario, { width, theme }, m, check) {
  const t = (label, pass, detail) => check(width, name, label, pass, detail);
  t('surface stays inside the viewport horizontally', m.box.x >= -0.5 && m.box.right <= m.viewport.w + 0.5, JSON.stringify(m.box));
  if (scenario.modal) t('overlay stays inside the viewport vertically', m.box.y >= -0.5 && m.box.bottom <= m.viewport.h + 0.5, JSON.stringify(m.box));
  t('no horizontal page overflow', m.pageOverflow <= 1, `overflow=${m.pageOverflow}`);
  t('no horizontal overflow in the surface', m.surfaceOverflow <= 1 && (!m.body || m.body.overflow <= 1), `surface=${m.surfaceOverflow} body=${m.body?.overflow}`);
  t('nothing sticks out of the surface', m.escaped.length === 0, m.escaped.join(' | '));
  t('no control is squeezed or clips its label', m.squeezed.length === 0, m.squeezed.join(' | '));
  t('buttons in one row share one height', m.unevenRows.length === 0, m.unevenRows.join(' '));
  t('every string is translated', !m.rawKeys, String(m.rawKeys));
  t('surface follows the theme', m.luminance !== null && (theme === 'dark' ? m.luminance < 0.4 : m.luminance > 0.6), `luminance=${m.luminance}`);
  if (scenario.name === 'review-section' && width >= 1280) t('the verdict and change totals are on the first screen', m.box.bottom <= m.viewport.h, `bottom=${m.box.bottom} viewport=${m.viewport.h}`);
  if (scenario.name === 'review-diff') {
    if (width >= 1280) t('files and diff sit side by side', m.files && m.diff && m.diff.x >= m.files.right - 0.5, `files=${JSON.stringify(m.files)} diff=${JSON.stringify(m.diff)}`);
    if (width <= 640) t('a narrow dialog shows the diff alone', !m.files && m.diff, `files=${JSON.stringify(m.files)} diff=${JSON.stringify(m.diff)}`);
  }
}
