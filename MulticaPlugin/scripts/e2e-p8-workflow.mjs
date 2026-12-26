#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transformSync } from 'esbuild';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const outDir = path.join(root, '.cache', 'e2e', 'p8-web');
mkdirSync(outDir, { recursive: true });
const home = mkdtempSync(path.join(outDir, 'dsh-home-'));
const repository = path.join(home, 'fixture-repo');
mkdirSync(repository, { recursive: true });

function git(...args) {
  const result = spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8', shell: false });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
}
git('init');
git('config', 'user.email', 'multica-test@example.invalid');
git('config', 'user.name', 'Multica Test');
writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
git('add', 'tracked.txt');
git('commit', '-m', 'Initial fixture');

const buildResult = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, encoding: 'utf8', shell: false });
if (buildResult.status !== 0) throw new Error(`build failed: ${buildResult.stderr}`);

const fakeBin = path.join(home, 'fake-provider-bin');
mkdirSync(fakeBin, { recursive: true });
const providerFixtures = {
  claude: 'fake-claude-cli.ts',
  codex: 'fake-codex-app-server.ts',
  antigravity: 'fake-antigravity-cli.ts',
  kimi: 'fake-kimi-acp.ts',
  dsh: 'fake-dsh-stdio.ts',
};
const commandNames = { claude: 'claude', codex: 'codex', antigravity: 'agy', kimi: 'kimi', dsh: 'dsh' };
const providerPaths = {};
for (const [provider, file] of Object.entries(providerFixtures)) {
  const source = readFileSync(path.join(root, 'test', 'fixtures', file), 'utf8');
  const js = transformSync(source.replace(/^#!.*$/m, ''), { loader: 'ts', format: 'esm', target: 'node24' }).code;
  const target = path.join(fakeBin, commandNames[provider]);
  writeFileSync(target, `#!${process.execPath}\n${js}`);
  chmodSync(target, 0o755);
  providerPaths[provider] = target;
}
writeFileSync(`${providerPaths.kimi}.config.json`, JSON.stringify({
  mode: 'deliverable',
  configOptions: [
    { id: 'thinking', category: 'thought_level', currentValue: 'low', options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }, { value: 'max', name: 'Max' }] },
  ],
}));
writeFileSync(`${providerPaths.dsh}.config.json`, JSON.stringify({ scenario: 'normal', finalText: 'DSH completed deliverable' }));

const profileEnv = { ...process.env, DSH_HOME: home };
const installSteps = [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
];
const installLog = [];
for (const args of installSteps) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 4 * 1024 * 1024 });
  installLog.push({ args, status: result.status });
  if (result.status !== 0) throw new Error(`dsh ${args.join(' ')} failed: ${result.stderr}`);
}
// Minimal manifest for fake dsh probe classification only (never used by real dsh).
mkdirSync(path.join(home, 'profiles', 'multica'), { recursive: true });
writeFileSync(path.join(home, 'profiles', 'multica', 'package.json'), JSON.stringify({
  dependencies: { '@multica-ai/dsh-runtime': '1.0.0' },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@multica-ai/dsh-runtime'] } },
}, null, 2));

writeFileSync(path.join(home, 'profiles', 'multica-dev', 'cordis.patch.yml'), [
  '# Synthetic Multica P8 E2E',
  '- id: multica',
  '  name: dsh-multica-plugin',
  '  config:',
  '    enabledProviders: [claude, codex, antigravity, kimi, dsh]',
  '    providerPaths:',
  ...Object.entries(providerPaths).map(([provider, p]) => `      ${provider}: ${JSON.stringify(p)}`),
  "    dshProfileBundle: ''",
  '    isolatedAutonomy: true',
  '    allowInPlace: false',
  '    runtimeProbeIntervalMs: 60000',
  '',
].join('\n'));

const stateDir = path.join(home, 'plugins', 'dsh-multica-plugin');
const raw = openDatabase({ stateDir });
const database = new HostDatabase(raw);
const workspaces = new WorkspaceService(database, { defaultName: 'Multica', issuePrefix: 'MUL' });
const workspace = workspaces.initialize();
await database.close();

let server = null;
let serverUrl = '';
let serverErrors = '';
async function startServer() {
  serverErrors = '';
  const managed = spawnManagedProcess({
    executable: DSH,
    args: ['--profile', 'multica-dev', '--no-open', '--port', '0'],
    baseEnv: process.env,
    env: { DSH_HOME: home },
    terminateGraceMs: 3000,
    cleanupConfirmMs: 10000,
  });
  managed.child.stderr.setEncoding('utf8');
  managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
  managed.child.stdout.setEncoding('utf8');
  serverUrl = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 30000);
    managed.child.stdout.on('data', (chunk) => {
      text += chunk;
      const match = text.match(/dsh web: (http\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    managed.done.then(() => {
      if (!serverUrl) { clearTimeout(timer); reject(new Error(`DSH exited before startup: ${serverErrors}`)); }
    });
  });
  server = managed;
  return serverUrl;
}
async function stopServer() {
  if (!server) return;
  await server.stop();
  await server.done;
  server = null;
  serverUrl = '';
}

async function hostCall(page, action, payload = {}, workspaceId = workspace.id) {
  return page.evaluate(async ({ action, payload, workspaceId }) => {
    const response = await fetch('/api/multica', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId, requestId: crypto.randomUUID(), payload }),
    });
    const body = await response.json();
    if (!response.ok || !body.ok) throw new Error(`${action} failed: ${JSON.stringify(body.error ?? body)}`);
    return body.result;
  }, { action, payload, workspaceId });
}

async function ensureMulticaOpen(page) {
  if (await page.locator('section.multica-plugin').isVisible().catch(() => false)) return;
  await openMultica(page);
}

const zh = JSON.parse(readFileSync(path.join(root, 'locale/zh-CN.json'), 'utf8'));
const en = JSON.parse(readFileSync(path.join(root, 'locale/en.json'), 'utf8'));
const dicts = { 'zh-CN': zh, en };

async function buildGalleryModuleCode() {
  const result = await build({
    stdin: {
      resolveDir: root,
      contents: [
        "import React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        `import { MulticaToolView } from ${JSON.stringify(path.join(root, 'src/client/ui/MulticaToolView.tsx'))};`,
        `import { LocaleProvider, MulticaLocaleRuntime } from ${JSON.stringify(path.join(root, 'src/client/app/locale.ts'))};`,
        'export function renderGallery(el, lang) {',
        '  const runtime = new MulticaLocaleRuntime();',
        "  runtime.setPreference(lang);",
        '  const cards = [',
        "    ['multica_open', { args: { action: 'open' }, meta: { ok: true } }],",
        "    ['multica_workspace', { args: { action: 'list' }, meta: { ok: true } }],",
        "    ['multica_issue', { args: { action: 'create' }, meta: { ok: true } }],",
        "    ['multica_issue', { args: { action: 'delete' }, meta: { ok: false } }],",
        "    ['multica_inbox', { args: { action: 'list' }, meta: { ok: true } }],",
        "    ['multica_team', { args: { action: 'agent.list' }, meta: { ok: true } }],",
        "    ['multica_run', { args: { action: 'list' }, meta: { ok: true } }],",
        '  ];',
        '  let intentCalls = 0;',
        '  const root = createRoot(el);',
        '  el.__multicaGalleryRoot = root;',
        '  el.__multicaGalleryIntentCalls = () => intentCalls;',
        '  root.render(React.createElement(LocaleProvider, { runtime }, cards.map(([toolName, block], index) => React.createElement(MulticaToolView, { key: `${toolName}-${index}`, phase: \'result\', toolName, block, onIntentMetadata: () => { intentCalls += 1; } }))));',
        '}',
        'export function unmountGallery(el) {',
        '  if (el.__multicaGalleryRoot) el.__multicaGalleryRoot.unmount();',
        '  delete el.__multicaGalleryRoot;',
        '}',
      ].join('\n'),
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' },
    absWorkingDir: root,
  });
  return result.outputFiles[0].text;
}

const report = {
  ok: false,
  dshCli: DSH,
  installLog,
  profileName: 'multica-dev',
  isolatedDshHome: home,
  realProviderCliUsed: false,
  runtimes: [],
  loops: [],
  toolviewChecks: [],
  replayAndRestart: null,
  failures: [],
  pageErrors: [],
};

async function setTheme(page, theme) {
  await page.evaluate((dark) => {
    document.body.toggleAttribute('data-ds-dark-theme', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, theme === 'dark');
  await page.waitForTimeout(60);
}

async function setLanguage(page, lang) {
  await page.locator('.multica-language-select').selectOption(lang);
  await page.waitForFunction((expected) => document.querySelector('section.multica-plugin')?.getAttribute('lang') === expected, lang, { timeout: 5000 });
  await page.waitForTimeout(60);
}

async function assertShellGeometry(page, label) {
  const geometry = await page.evaluate(() => {
    const section = document.querySelector('section.multica-plugin');
    const nav = document.querySelector('.multica-top-nav');
    const rect = section?.getBoundingClientRect();
    const navRect = nav?.getBoundingClientRect();
    return {
      viewportWidth: window.innerWidth,
      sectionWidth: rect?.width ?? 0,
      navRight: navRect ? navRect.right : 0,
      navOverflow: nav ? nav.scrollWidth > nav.clientWidth + 1 : true,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      topNavCount: document.querySelectorAll('.multica-top-nav [data-area]').length,
      legacySideNavCount: document.querySelectorAll('.multica-body > .multica-nav, .multica-body > nav').length,
    };
  });
  if (geometry.topNavCount !== 3 || geometry.legacySideNavCount !== 0 || geometry.pageOverflow || geometry.navOverflow || geometry.navRight > geometry.viewportWidth + 1) {
    throw new Error(`${label} shell geometry failed: ${JSON.stringify(geometry)}`);
  }
  return geometry;
}

async function createAgentWithModelPicker(page, combo) {
  const d = dicts[combo.language];
  await page.locator('.multica-top-nav [data-area="team"]').click();
  await page.locator('.multica-team-tabs [role="tab"]').first().click();
  const newAgentBtn = page.locator('button', { hasText: d['team.newAgent'] }).first();
  await newAgentBtn.waitFor({ timeout: 8000 });
  await newAgentBtn.click();

  const form = page.locator('.multica-agent-form');
  await form.waitFor({ timeout: 5000 });
  const agentName = `Builder ${combo.language} ${combo.theme} ${combo.provider}`;
  await form.locator(`input[aria-label="${d['team.name']}"]`).fill(agentName);
  await form.locator(`textarea[aria-label="${d['team.instructions']}"]`).fill(`Synthetic ${combo.provider} agent instruction`);

  const runtimeList = await hostCall(page, 'runtime.list', {});
  const targetRuntime = runtimeList.find((r) => r.provider === combo.provider);
  if (!targetRuntime) throw new Error(`Runtime ${combo.provider} not found`);
  await form.locator(`select[aria-label="${d['team.runtime']}"]`).selectOption(targetRuntime.id);

  await form.locator('.multica-model-label-row button').click();
  const modelRefreshDeadline = Date.now() + 15000;
  while (Date.now() < modelRefreshDeadline) {
    const fresh = await hostCall(page, 'runtime.list', {});
    const row = fresh.find((r) => r.id === targetRuntime.id);
    if (row?.modelCatalogStatus === 'ready') break;
    await page.waitForTimeout(200);
  }

  await form.locator('.multica-model-trigger').click();
  const listbox = page.locator('[role="listbox"]').last();
  await listbox.waitFor({ state: 'visible', timeout: 5000 });
  const modelOption = listbox.locator(`[data-model-id="${combo.model}"]`);
  await modelOption.waitFor({ state: 'visible', timeout: 5000 });
  await page.screenshot({ path: path.join(outDir, `model-picker-${combo.name}.png`) });
  await modelOption.click();

  if (combo.effort) {
    const effortSelect = form.locator(`select[aria-label="${d['team.modelEffort']}"]`);
    await effortSelect.waitFor({ state: 'visible', timeout: 3000 });
    await effortSelect.selectOption(combo.effort);
  }

  await form.locator(`select[aria-label="${d['team.permission']}"]`).selectOption('isolated-autonomous');
  await form.locator('.multica-form-footer button[type="submit"]').click();
  await page.waitForFunction((name) => document.body.textContent?.includes(name), agentName, { timeout: 10000 });
  const savedAgents = await hostCall(page, 'agent.list', { includeArchived: false });
  const saved = savedAgents.find((a) => a.name === agentName);
  if (!saved || saved.model !== combo.model || saved.reasoningEffort !== combo.effort) {
    throw new Error(`Saved agent model mismatch for ${combo.name}: ${JSON.stringify(saved)}`);
  }
  await page.screenshot({ path: path.join(outDir, `agent-saved-${combo.name}.png`) });
  return saved;
}

async function runBusinessLoop(page, combo, repository) {
  const d = dicts[combo.language];
  await setLanguage(page, combo.language);
  await setTheme(page, combo.theme);
  await assertShellGeometry(page, `${combo.name} initial 1280px`);

  const agent = await createAgentWithModelPicker(page, combo);
  const project = await hostCall(page, 'project.create', { name: `P8 project ${combo.name}`, localRoot: repository });

  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await page.getByRole('button', { name: d['issues.create'], exact: true }).first().click();
  const dialog = page.locator('[role="dialog"]').last();
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  const dialogBox = await dialog.boundingBox();
  const viewport = page.viewportSize();
  if (!dialogBox || dialogBox.width > viewport.width + 1 || dialogBox.x < -1) throw new Error(`Create dialog out of viewport: ${JSON.stringify(dialogBox)}`);

  const title = `P8 ${combo.name} 用户标题 unchanged 任务`;
  await dialog.locator('form input').first().fill(title);
  await dialog.locator('form textarea').first().fill(`Synthetic business description ${combo.name}`);
  const projectSelect = dialog.locator('select').filter({ has: page.locator('option', { hasText: project.name }) });
  if (await projectSelect.count()) await projectSelect.first().selectOption(project.id);
  await page.screenshot({ path: path.join(outDir, `create-dialog-${combo.name}.png`) });
  await dialog.locator('button[type="submit"]').click();
  await page.locator('.multica-issue-detail h1').filter({ hasText: title }).waitFor({ timeout: 8000 });

  const detailAssignee = page.locator('.multica-issue-detail select').filter({ has: page.locator(`option[value="agent:${agent.id}"]`) });
  await detailAssignee.first().selectOption(`agent:${agent.id}`);

  const composer = page.locator('.multica-comment-composer');
  await composer.waitFor({ timeout: 5000 });
  const userComment = `用户评论-${combo.name} should stay untranslated`;
  await composer.locator('textarea').fill(userComment);
  await composer.locator('button[type="submit"]').click();
  await page.locator('.multica-comment').filter({ hasText: userComment }).waitFor({ timeout: 10000 });

  // Wait until Host records a completed Run for this agent/issue and its auto comment is rendered.
  const issues = await hostCall(page, 'issue.list', { limit: 100 });
  const issueRow = issues.items.find((item) => item.title === title);
  if (!issueRow) throw new Error(`${combo.name}: created issue not found via issue.list`);
  const runDeadline = Date.now() + 35000;
  let completedRun = null;
  while (Date.now() < runDeadline) {
    const runList = await hostCall(page, 'run.list', { issueId: issueRow.id, limit: 50 });
    completedRun = runList.find((r) => r.status === 'completed');
    if (completedRun) break;
    await page.waitForTimeout(200);
  }
  if (!completedRun) {
    const allRuns = await hostCall(page, 'run.list', { issueId: issueRow.id, limit: 50 });
    throw new Error(`${combo.name}: no completed Run: ${JSON.stringify(allRuns.map((r) => ({ id: r.id, status: r.status, error: r.error, failureReason: r.failureReason })))}`);
  }
  if (completedRun.model !== combo.model || completedRun.reasoningEffort !== combo.effort) {
    throw new Error(`${combo.name}: Run model snapshot mismatch ${JSON.stringify({ model: completedRun.model, effort: completedRun.reasoningEffort })}`);
  }
  await page.locator('.multica-comment').filter({ hasText: combo.provider === 'dsh' ? 'DSH completed deliverable' : 'Final answer' }).first().waitFor({ timeout: 15000 });

  const runEvents = await hostCall(page, 'run.events', { runId: completedRun.id });
  const hasToolUse = runEvents.some((entry) => entry.event?.type === 'tool_use');
  const hasToolResult = runEvents.some((entry) => entry.event?.type === 'tool_result');
  if (!hasToolUse || !hasToolResult) throw new Error(`${combo.name}: Run missing tool events`);

  await page.locator('.multica-run-open').first().click();
  const transcript = page.locator('.multica-transcript').last();
  await transcript.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(200);
  if (!(await transcript.innerText()).trim()) throw new Error(`${combo.name}: transcript empty`);
  await page.screenshot({ path: path.join(outDir, `run-transcript-${combo.name}.png`) });
  await page.locator('.multica-transcript-footer button').last().click();
  await page.locator('.multica-transcript').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('.multica-issue-detail, .multica-main, .multica-body')) el.scrollTop = 0;
  });
  await page.waitForTimeout(120);
  const h1Geometry = await page.locator('.multica-issue-detail h1').first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const section = el.closest('section.multica-plugin').getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, sectionTop: section.top, text: el.textContent };
  });
  if (h1Geometry.top < h1Geometry.sectionTop + 30 || h1Geometry.bottom <= h1Geometry.top) throw new Error('Issue h1 clipped at top: ' + JSON.stringify(h1Geometry));
  await page.screenshot({ path: path.join(outDir, `issue-detail-${combo.name}.png`) });

  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await page.locator('.multica-inbox-open').first().waitFor({ timeout: 8000 });
  await page.locator('.multica-inbox-open').first().click();
  await page.waitForTimeout(300);
  const inboxCount = await hostCall(page, 'inbox.count', {});
  await page.screenshot({ path: path.join(outDir, `inbox-${combo.name}.png`) });

  const otherLang = combo.language === 'zh-CN' ? 'en' : 'zh-CN';
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await page.locator('.multica-issue-link').filter({ hasText: title }).first().click();
  await page.locator('.multica-issue-detail h1').filter({ hasText: title }).waitFor();
  await setLanguage(page, otherLang);
  if ((await page.locator('.multica-issue-detail h1').first().innerText()) !== title) throw new Error(`${combo.name}: user issue title changed on language switch`);
  const otherText = await page.locator('section.multica-plugin').innerText();
  if (otherLang === 'en' && !otherText.includes('Inbox')) throw new Error(`${combo.name}: English chrome missing`);
  if (otherLang === 'zh-CN' && !otherText.includes('收件箱')) throw new Error(`${combo.name}: Chinese chrome missing`);
  await setLanguage(page, combo.language);
  await assertShellGeometry(page, `${combo.name} after language switch`);

  // Narrow 375px and 640px geometry check on populated pages.
  const narrowChecks = [];
  for (const width of [375, 640]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(120);
    narrowChecks.push(await assertShellGeometry(page, `${combo.name} ${width}px`));
    await page.screenshot({ path: path.join(outDir, `issue-narrow-${combo.name}-${width}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(100);

  return {
    combo: combo.name,
    language: combo.language,
    theme: combo.theme,
    provider: combo.provider,
    issueId: issueRow.id,
    title,
    userComment,
    agentId: agent.id,
    model: completedRun.model,
    reasoningEffort: completedRun.reasoningEffort,
    effectiveModel: completedRun.effectiveModel ?? null,
    runId: completedRun.id,
    runStatus: completedRun.status,
    continuity: completedRun.continuity,
    toolUseCount: runEvents.filter((entry) => entry.event?.type === 'tool_use').length,
    toolResultCount: runEvents.filter((entry) => entry.event?.type === 'tool_result').length,
    autoCommentPresent: true,
    userCommentPresent: true,
    inboxUnread: inboxCount.unread,
    narrowChecks: narrowChecks.map((n) => ({ viewportWidth: n.viewportWidth, pageOverflow: n.pageOverflow })),
  };
}

async function runGalleryInPage(page, code, lang, theme) {
  return page.evaluate(async ({ code, lang }) => {
    if (!window.__multicaGalleryModule) {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      try {
        window.__multicaGalleryModule = await import(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const section = document.querySelector('section.multica-plugin');
    let host = document.getElementById('multica-toolview-gallery-e2e');
    if (!host) {
      host = document.createElement('div');
      host.id = 'multica-toolview-gallery-e2e';
      host.style.padding = '16px';
      section.appendChild(host);
    }
    if (host.__multicaGalleryRoot) window.__multicaGalleryModule.unmountGallery(host);
    window.__multicaGalleryModule.renderGallery(host, lang);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const cards = Array.from(host.querySelectorAll('.multica-tool-view')).map((el) => ({
      tool: el.getAttribute('data-tool'),
      status: el.getAttribute('data-status'),
      text: el.textContent ?? '',
    }));
    return { cards, intentCallbacks: host.__multicaGalleryIntentCalls() };
  }, { code, lang });
}

let browser;
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (error) => report.pageErrors.push(error.message));
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);

  // Populate five runtime rows through real Host probe action with pinned fake providerPaths.
  await hostCall(page, 'runtime.probe', {});
  const runtimeRows = await hostCall(page, 'runtime.list', {});
  for (const r of runtimeRows) {
    if (!r.executablePath || !r.executablePath.startsWith(fakeBin)) {
      report.failures.push(`Runtime ${r.provider} resolved non-fake executable: ${r.executablePath}`);
      report.realProviderCliUsed = true;
    }
  }
  const kimiRuntime = runtimeRows.find((r) => r.provider === 'kimi');
  const dshRuntime = runtimeRows.find((r) => r.provider === 'dsh');
  if (kimiRuntime?.status !== 'online' || dshRuntime?.status !== 'online') {
    report.failures.push(`Kimi/DSH runtimes expected online: ${JSON.stringify(runtimeRows.map((r) => ({ p: r.provider, s: r.status, e: r.modelError })))}`);
  }
  await hostCall(page, 'runtime.models', { id: dshRuntime.id });
  report.runtimes = (await hostCall(page, 'runtime.list', {})).map((r) => ({
    provider: r.provider, status: r.status, executablePath: r.executablePath,
    modelCatalogStatus: r.modelCatalogStatus, modelCount: r.modelCatalogItems?.length ?? 0,
  }));

  const combos = [
    { name: 'zh-light-kimi', language: 'zh-CN', theme: 'light', provider: 'kimi', model: 'kimi-code/k3', effort: 'high' },
    { name: 'zh-dark-kimi', language: 'zh-CN', theme: 'dark', provider: 'kimi', model: 'kimi-code/k3', effort: 'high' },
    { name: 'en-light-kimi', language: 'en', theme: 'light', provider: 'kimi', model: 'kimi-code/k3', effort: 'high' },
    { name: 'en-dark-dsh', language: 'en', theme: 'dark', provider: 'dsh', model: 'deepseek-official/deepseek-v4-flash', effort: 'high' },
  ];
  for (const combo of combos) {
    try {
      report.loops.push(await runBusinessLoop(page, combo, repository));
    } catch (cause) {
      report.failures.push(`${combo.name}: ${cause instanceof Error ? cause.message : String(cause)}`);
      await page.screenshot({ path: path.join(outDir, `failure-${combo.name}.png`) }).catch(() => {});
    }
  }

  const galleryCode = await buildGalleryModuleCode();
  for (const { language, theme } of [
    { language: 'zh-CN', theme: 'light' }, { language: 'zh-CN', theme: 'dark' },
    { language: 'en', theme: 'light' }, { language: 'en', theme: 'dark' },
  ]) {
    try {
      await page.locator('.multica-top-nav [data-area="issues"]').click();
      await setLanguage(page, language);
      await setTheme(page, theme);
      const result = await runGalleryInPage(page, galleryCode, language, theme);
      const expectedDone = dicts[language]['toolview.done'];
      const doneCards = result.cards.filter((c) => c.status === 'done');
      const failedCards = result.cards.filter((c) => c.status === 'failed');
      const checks = {
        count: result.cards.length,
        intentCallbacks: result.intentCallbacks,
        doneLocalized: doneCards.every((c) => c.text.includes(expectedDone)),
        failedPresent: failedCards.length >= 1,
        technicalToolNamesPreserved: result.cards.every((c) => c.text.includes(c.tool)),
      };
      if (checks.count !== 7 || checks.intentCallbacks !== 0 || !checks.doneLocalized || !checks.failedPresent || !checks.technicalToolNamesPreserved) {
        throw new Error(`ToolView gallery checks failed: ${JSON.stringify({ checks, result })}`);
      }
      await page.locator('#multica-toolview-gallery-e2e').screenshot({ path: path.join(outDir, `toolview-gallery-${language}-${theme}.png`) });
      await page.evaluate(() => {
        const host = document.getElementById('multica-toolview-gallery-e2e');
        if (host) {
          window.__multicaGalleryModule?.unmountGallery(host);
          host.remove();
        }
      });
      report.toolviewChecks.push({ language, theme, ...checks, sampleText: result.cards[0]?.text });
    } catch (cause) {
      report.failures.push(`toolview ${language}/${theme}: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  // History replay: reload browser, verify no new Runs created and transcripts/comments/models preserved.
  try {
    const runIdsBefore = {};
    for (const loop of report.loops) {
      runIdsBefore[loop.issueId] = (await hostCall(page, 'run.list', { issueId: loop.issueId, limit: 50 })).map((r) => r.id).sort();
    }
    await setTheme(page, 'light');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ensureMulticaOpen(page);
    await page.locator('.multica-top-nav [data-area="issues"]').click();
    let replayOk = true;
    for (const loop of report.loops) {
      const idsAfter = (await hostCall(page, 'run.list', { issueId: loop.issueId, limit: 50 })).map((r) => r.id).sort();
      if (JSON.stringify(idsAfter) !== JSON.stringify(runIdsBefore[loop.issueId])) replayOk = false;
    }
    report.replayAndRestart = { reloadNoNewRuns: replayOk };
    if (!replayOk) report.failures.push('History replay after reload created duplicate Runs');

    // Full Host restart on same DSH_HOME.
    await stopServer();
    await startServer();
    await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
    await ensureMulticaOpen(page);
    await page.locator('.multica-top-nav [data-area="issues"]').click();
    let restartOk = true;
    const restartIssues = [];
    for (const loop of report.loops) {
      const runs = await hostCall(page, 'run.list', { issueId: loop.issueId, limit: 50 });
      const match = runs.find((r) => r.id === loop.runId);
      const preserved = match && match.status === 'completed' && match.model === loop.model && match.reasoningEffort === loop.reasoningEffort;
      if (!preserved) restartOk = false;
      restartIssues.push({ issueId: loop.issueId, runId: loop.runId, preserved: Boolean(preserved), model: match?.model, reasoningEffort: match?.reasoningEffort });
    }
    // Open first issue via UI after restart and verify user + auto comments visible.
    await page.locator('.multica-issue-link').first().waitFor({ timeout: 10000 });
    await page.locator('.multica-issue-link').first().click();
    await page.locator('.multica-issue-detail h1').waitFor({ timeout: 8000 });
    const commentsAfterRestart = await page.locator('.multica-comment').count();
    await page.screenshot({ path: path.join(outDir, 'after-host-restart.png') });
    report.replayAndRestart = {
      ...report.replayAndRestart,
      hostRestartRunPersistence: restartOk,
      restartIssues,
      commentsVisibleAfterRestart: commentsAfterRestart,
      topNavCountAfterRestart: await page.locator('.multica-top-nav [data-area]').count(),
    };
    if (!restartOk || commentsAfterRestart < 1) report.failures.push('Host restart persistence check failed');

    // Confirm zero profile installs by fake dsh and default profile untouched.
    const dshCallsPath = `${providerPaths.dsh}.calls.jsonl`;
    const dshCalls = existsSync(dshCallsPath) ? readFileSync(dshCallsPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
    report.fakeDshAudit = {
      pluginAddCalls: dshCalls.filter((call) => call.kind === 'plugin-add').length,
      defaultProfileTouches: dshCalls.filter((call) => call.kind === 'default-profile-touched').length,
      profileVerdict: 'online runtime via isolated multica profile fixture',
    };
    if (report.fakeDshAudit.pluginAddCalls !== 0 || report.fakeDshAudit.defaultProfileTouches !== 0) {
      report.failures.push(`Unexpected DSH profile side effects: ${JSON.stringify(report.fakeDshAudit)}`);
    }
  } catch (cause) {
    report.failures.push(`replay/restart failed: ${cause instanceof Error ? cause.message : String(cause)}`);
    await page.screenshot({ path: path.join(outDir, 'restart-failure.png') }).catch(() => {});
  }

  await browser.close();
  browser = null;
} catch (cause) {
  report.failures.push(`unexpected: ${cause instanceof Error ? cause.stack ?? cause.message : String(cause)}`);
  if (browser) await browser.close().catch(() => undefined);
} finally {
  await stopServer();
}

report.ok = report.failures.length === 0 && report.pageErrors.length === 0 && report.loops.length === 4 && report.toolviewChecks.length === 4;
writeFileSync(path.join(outDir, 'p8-web-workflow.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({
  ok: report.ok,
  failures: report.failures,
  pageErrors: report.pageErrors,
  loops: report.loops.length,
  toolviewChecks: report.toolviewChecks.length,
  replayAndRestart: report.replayAndRestart,
  evidence: path.join(outDir, 'p8-web-workflow.json'),
}, null, 2));
if (!report.ok) process.exitCode = 1;
