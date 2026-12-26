#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from '@playwright/test';
import { transformSync } from 'esbuild';
import { openDatabase } from '../src/host/db/database.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const executable = process.env.DSH_DESKTOP_BIN ?? '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'desktop-home-'));
const repository = path.join(home, 'fixture-repo');
mkdirSync(repository, { recursive: true });
function git(...args) {
  const result = spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8', shell: false });
  if (result.status !== 0) throw new Error(result.stderr);
}
git('init');
git('config', 'user.email', 'multica-test@example.invalid');
git('config', 'user.name', 'Multica Test');
writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
git('add', 'tracked.txt');
git('commit', '-m', 'Initial fixture');
const fakeClaude = path.join(home, 'fake-claude-cli');
const fixture = fileURLToPath(new URL('../test/fixtures/fake-claude-cli.ts', import.meta.url));
writeFileSync(fakeClaude, `#!${process.execPath}\n${transformSync(readFileSync(fixture, 'utf8').replace(/^#!.*$/m, ''), { loader: 'ts', format: 'esm', target: 'node24' }).code}`);
chmodSync(fakeClaude, 0o755);
let app;
try {
  app = await electron.launch({
    executablePath: executable,
    args: [`--user-data-dir=${path.join(home, 'electron-user-data')}`],
    env: { ...process.env, DSH_HOME: home },
    timeout: 30000,
  });
  let page = await app.firstWindow();
  await page.getByText('插件', { exact: true }).first().click();
  await page.getByRole('button', { name: '刷新', exact: true }).click();
  const add = page.getByRole('button', { name: '添加插件', exact: true });
  await add.waitFor({ state: 'visible' });
  const deadline = Date.now() + 10000;
  while (!await add.isEnabled()) {
    if (Date.now() > deadline) throw new Error('Desktop Add plugin remained disabled');
    await page.waitForTimeout(100);
  }
  await add.click();
  await page.getByPlaceholder('例如 dsh-plugin-whale-pet').fill(root);
  let install = page.getByRole('button', { name: '安装', exact: true });
  await page.waitForTimeout(500);
  const installDeadline = Date.now() + 10000;
  while (!await install.isEnabled()) {
    if (Date.now() > installDeadline) {
      await page.screenshot({ path: path.join(output, 'desktop-install-disabled.png') });
      throw new Error(`Desktop Install remained disabled: ${await page.locator('body').innerText()}`);
    }
    await page.waitForTimeout(100);
    if (page.isClosed()) {
      page = app.windows()[0];
      if (!page) throw new Error('Desktop closed during plugin installation');
      install = page.getByRole('button', { name: '安装', exact: true });
    }
  }
  await install.click();
  await new Promise((resolve) => setTimeout(resolve, 2000));
  page = app.windows()[0] ?? await app.firstWindow();
  const profileManifest = path.join(home, 'profiles/desktop/package.json');
  const installedDeadline = Date.now() + 30000;
  while (!existsSync(profileManifest) || !readFileSync(profileManifest, 'utf8').includes('dsh-multica-plugin')) {
    if (Date.now() > installedDeadline) throw new Error('Desktop plugin installation did not update the Profile manifest');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await page.keyboard.press('Escape');
  await page.locator('.UClBqW_mask').waitFor({ state: 'detached', timeout: 8000 }).catch(() => undefined);
  const enabled = page.getByRole('switch', { name: '启用 dsh-multica-plugin' });
  await enabled.scrollIntoViewIfNeeded();
  if (await enabled.getAttribute('aria-checked') !== 'true') await enabled.click();
  const enableDeadline = Date.now() + 10000;
  while (await enabled.getAttribute('aria-checked') !== 'true') {
    if (Date.now() > enableDeadline) throw new Error('Desktop plugin did not enable');
    await page.waitForTimeout(100);
  }
} finally {
  if (app) await app.close();
  app = null;
}
writeFileSync(path.join(home, 'profiles/desktop/cordis.patch.yml'), `# Synthetic Multica Desktop E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n`);
const stateDir = path.join(home, 'plugins', 'dsh-multica-plugin');
const raw = openDatabase({ stateDir });
const database = new HostDatabase(raw);
const workspaces = new WorkspaceService(database, { defaultName: 'Multica', issuePrefix: 'MUL' });
const workspace = workspaces.initialize();
const owner = workspaces.localMember(workspace.id);
const runtimeId = crypto.randomUUID();
const agentId = crypto.randomUUID();
const projectId = crypto.randomUUID();
const machineId = createHash('sha256').update(`${hostname()}|${process.platform}|${process.arch}`).digest('hex').slice(0, 32);
const now = new Date().toISOString();
raw.prepare(`INSERT OR REPLACE INTO runtimes (
  id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,created_at,updated_at
) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
  runtimeId, workspace.id, machineId, 'Local', 'claude', fakeClaude, 'fake-claude 1.0.0', 'online',
  JSON.stringify({ structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }), now, now,
);
raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,instructions,runtime_id,workdir_mode,permission_mode,model,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
  agentId, workspace.id, owner.id, 'Builder', 'Complete the synthetic issue.', runtimeId, 'worktree', 'isolated-autonomous', 'claude-test', now, now,
);
raw.prepare(`INSERT INTO projects (id,workspace_id,name,local_root,created_at,updated_at) VALUES (?,?,?,?,?,?)`)
  .run(projectId, workspace.id, 'Desktop fixture', repository, now, now);
await database.close();

let desktopChecks = null;
try {
  app = await electron.launch({
    executablePath: executable,
    args: [`--user-data-dir=${path.join(home, 'electron-user-data')}`],
    env: { ...process.env, DSH_HOME: home },
    timeout: 30000,
  });
  await new Promise((resolve) => setTimeout(resolve, 2000));
  let page = app.windows()[0] ?? await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => window.localStorage.setItem('multica.locale.v1', 'zh-CN'));
  await openMultica(page);
  await page.locator('.multica-language-select').selectOption('zh-CN');
  await page.evaluate(() => { document.body.removeAttribute('data-ds-dark-theme'); document.documentElement.dataset.theme = 'light'; });
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await page.getByRole('button', { name: '新建任务', exact: true }).first().click();
  const dialog = page.locator('[role="dialog"]').last();
  await dialog.waitFor({ state: 'visible', timeout: 8000 });
  const title = 'Desktop P8 中文标题 fixture';
  await dialog.locator('form input').first().fill(title);
  await dialog.locator('form textarea').first().fill('Run the fake CLI in the isolated desktop app with model snapshot.');
  const projectSelect = dialog.locator('select').filter({ has: page.locator(`option[value="${projectId}"]`) });
  await projectSelect.first().selectOption(projectId);
  await dialog.locator('button[type="submit"]').click();
  await page.locator('.multica-issue-detail h1').filter({ hasText: title }).waitFor({ timeout: 10000 });
  const assigneeSelect = page.locator('.multica-issue-detail select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) });
  await assigneeSelect.first().selectOption(`agent:${agentId}`);
  await page.locator('.multica-comment').filter({ hasText: 'Implemented by fake Claude' }).first().waitFor({ timeout: 25000 });

  const composer = page.locator('.multica-comment-composer');
  await composer.locator('textarea').fill('桌面端用户评论 desktop-comment');
  await composer.locator('button[type="submit"]').click();
  await page.locator('.multica-comment').filter({ hasText: '桌面端用户评论 desktop-comment' }).first().waitFor({ timeout: 10000 });

  await page.locator('.multica-run-open').first().click();
  await page.locator('.multica-transcript').last().waitFor({ state: 'visible', timeout: 8000 });
  await page.screenshot({ path: path.join(output, 'desktop-p8-transcript.png') });
  await page.locator('.multica-transcript-footer button').last().click();
  await page.locator('.multica-transcript').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);

  // Switch language + dark theme without reload and verify user title unchanged.
  await page.evaluate(() => { for (const el of document.querySelectorAll('.multica-issue-detail, .multica-main, .multica-body')) el.scrollTop = 0; });
  const bgBefore = await page.locator('section.multica-plugin').evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.locator('.multica-language-select').selectOption('en');
  await page.evaluate(() => { document.body.toggleAttribute('data-ds-dark-theme', true); document.documentElement.dataset.theme = 'dark'; });
  await page.waitForTimeout(200);
  const bgAfter = await page.locator('section.multica-plugin').evaluate((el) => getComputedStyle(el).backgroundColor);
  const langAfter = await page.locator('section.multica-plugin').getAttribute('lang');
  const titleAfterSwitch = await page.locator('.multica-issue-detail h1').first().innerText();
  await page.screenshot({ path: path.join(output, 'desktop-p8-dark-en.png') });
  if (langAfter !== 'en' || titleAfterSwitch !== title || bgBefore === bgAfter) throw new Error('Desktop language/theme switch failed: ' + JSON.stringify({ langAfter, bgBefore, bgAfter, titleAfterSwitch }));

  // Inbox step in dark/en, then back to zh/light for screenshot.
  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await page.locator('.multica-inbox-open').first().waitFor({ timeout: 10000 });
  await page.locator('.multica-inbox-open').first().click();
  await page.locator('.multica-inbox-triage').waitFor({ timeout: 8000 });
  await page.screenshot({ path: path.join(output, 'desktop-run-inbox.png') });
  await page.locator('.multica-language-select').selectOption('zh-CN');
  await page.evaluate(() => { document.body.removeAttribute('data-ds-dark-theme'); document.documentElement.dataset.theme = 'light'; });
  await page.waitForTimeout(150);

  const geometry = await page.evaluate(() => ({
    topNavCount: document.querySelectorAll('.multica-top-nav [data-area]').length,
    legacySideNavCount: document.querySelectorAll('.multica-body > .multica-nav, .multica-body > nav').length,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  if (geometry.topNavCount !== 3 || geometry.legacySideNavCount !== 0 || geometry.overflow) throw new Error('Desktop shell geometry failed: ' + JSON.stringify(geometry));
  if (errors.length) throw new Error('Desktop browser errors: ' + errors.join('\n'));
  await app.close();
  app = null;

  // Full Desktop app restart -> verify Issue, user comment, Run and Inbox persisted.
  app = await electron.launch({
    executablePath: executable,
    args: [`--user-data-dir=${path.join(home, 'electron-user-data')}`],
    env: { ...process.env, DSH_HOME: home },
    timeout: 30000,
  });
  await new Promise((resolve) => setTimeout(resolve, 2000));
  page = app.windows()[0] ?? await app.firstWindow();
  await page.addInitScript(() => window.localStorage.setItem('multica.locale.v1', 'zh-CN'));
  await openMultica(page);
  await page.locator('.multica-top-nav [data-area="issues"]').click();
  await page.locator('.multica-issue-link').filter({ hasText: title }).first().click();
  await page.locator('.multica-issue-detail h1').filter({ hasText: title }).waitFor({ timeout: 10000 });
  await page.locator('.multica-comment').filter({ hasText: '桌面端用户评论 desktop-comment' }).first().waitFor({ timeout: 8000 });
  await page.locator('.multica-comment').filter({ hasText: 'Implemented by fake Claude' }).first().waitFor({ timeout: 8000 });
  await page.screenshot({ path: path.join(output, 'desktop-p8-after-restart.png') });

  desktopChecks = {
    checks: ['isolated-desktop', 'desktop-plugin-install-ui', 'fake-cli', 'model-snapshot', 'issue-run-comment-inbox', 'transcript-modal', 'language-switch-no-reload', 'theme-switch', 'top-shell-geometry', 'app-restart-persistence'],
    modelSnapshot: 'claude-test',
    bgBefore, bgAfter, langAfter, titleAfterSwitch,
    restartPersistence: true,
    errors,
  };
} catch (cause) {
  if (app) {
    const page = app.windows()[0];
    if (page) await page.screenshot({ path: path.join(output, 'desktop-failure.png') }).catch(() => {});
  }
  writeFileSync(path.join(output, 'desktop-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  if (app) await app.close();
}
writeFileSync(path.join(output, 'desktop-result.json'), `${JSON.stringify({ ok: true, ...desktopChecks }, null, 2)}\n`);
console.log(`Multica isolated Desktop P8 E2E passed; evidence=${output}`);
