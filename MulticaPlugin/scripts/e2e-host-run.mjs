#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'host-run-home-'));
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
const fakeClaude = path.join(home, 'fake-claude.ts');
const fixture = fileURLToPath(new URL('../test/fixtures/fake-claude-cli.ts', import.meta.url));
writeFileSync(fakeClaude, `#!${process.execPath}\n${readFileSync(fixture, 'utf8').replace(/^#!.*$/m, '')}`);
chmodSync(fakeClaude, 0o755);
const profileEnv = { ...process.env, DSH_HOME: home };
for (const args of [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
]) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}`);
}
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Multica Host E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n`);
const stateDir = path.join(home, 'plugins', 'dsh-multica-plugin');
const raw = openDatabase({ stateDir });
const database = new HostDatabase(raw);
const workspaces = new WorkspaceService(database, { defaultName: 'Multica', issuePrefix: 'MUL' });
const workspace = workspaces.initialize();
const owner = workspaces.localMember(workspace.id);
const runtimeId = crypto.randomUUID();
const agentId = crypto.randomUUID();
const machineId = createHash('sha256').update(`${hostname()}|${process.platform}|${process.arch}`).digest('hex').slice(0, 32);
const now = new Date().toISOString();
raw.prepare(`INSERT INTO runtimes (
  id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,created_at,updated_at
) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
  runtimeId, workspace.id, machineId, 'Local', 'claude', fakeClaude, 'fake-claude 1.0.0', 'online',
  JSON.stringify({ structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }), now, now,
);
raw.prepare(`INSERT INTO agents (
  id,workspace_id,owner_member_id,name,instructions,runtime_id,workdir_mode,permission_mode,created_at,updated_at
) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
  agentId, workspace.id, owner.id, 'Builder', 'Complete the synthetic issue.', runtimeId, 'worktree', 'isolated-autonomous', now, now,
);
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
  });
  managed.child.stderr.setEncoding('utf8');
  managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
  managed.child.stdout.setEncoding('utf8');
  serverUrl = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 15000);
    managed.child.stdout.on('data', (chunk) => {
      text += chunk;
      const match = text.match(/dsh web: (http\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    managed.done.then((result) => {
      if (!serverUrl) {
        clearTimeout(timer);
        reject(new Error(`DSH exited before startup: ${serverErrors}`));
      }
    });
  });
  server = managed;
}
async function stopServer() {
  if (!server) return;
  await server.stop();
  await server.done;
  server = null;
  serverUrl = '';
}
async function hostCall(page, action, payload = {}) {
  return page.evaluate(async ({ action, payload, workspaceId }) => {
    const response = await fetch('/api/multica', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId, requestId: crypto.randomUUID(), payload }),
    });
    const body = await response.json();
    if (!response.ok || !body.ok) throw new Error(JSON.stringify(body.error ?? body));
    return body.result;
  }, { action, payload, workspaceId: workspace.id });
}

let browser;
let page;
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-language-select').selectOption('en');
  const project = await hostCall(page, 'project.create', { name: 'Fixture project', localRoot: repository });
  await page.getByRole('button', { name: 'New issue', exact: true }).first().click();
  await page.getByLabel('Title', { exact: true }).fill('Run the real Host fixture');
  await page.getByLabel('Description', { exact: true }).fill('Dispatch the fake CLI through the actual DSH Host.');
  const dialog = page.locator('[role="dialog"]').last();
  await dialog.locator('select').filter({ has: page.locator('option', { hasText: project.name }) }).first().selectOption(project.id);
  await page.getByRole('button', { name: 'Create issue', exact: true }).click();
  await page.locator('.multica-issue-detail h1').waitFor();
  await page.locator('.multica-issue-detail select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) }).first().selectOption(`agent:${agentId}`);
  await page.locator('.multica-run-open').filter({ hasText: /completed/i }).waitFor({ timeout: 15000 });
  await page.locator('.multica-comment').filter({ hasText: 'Implemented by fake Claude' }).waitFor();
  const issues = await hostCall(page, 'issue.list', { limit: 20 });
  if (issues.items[0]?.status !== 'in_review') throw new Error(`Issue did not enter In Review: ${JSON.stringify(issues)}`);
  const runList = await hostCall(page, 'run.list', { issueId: issues.items[0].id });
  const runEvents = await hostCall(page, 'run.events', { runId: runList[0].id });
  if (!runEvents.some((entry) => entry.event.type === 'tool_use') || !runEvents.some((entry) => entry.event.type === 'tool_result')) throw new Error('Run tool events are missing');
  const inboxCount = await hostCall(page, 'inbox.count', {});
  if (inboxCount.unread < 1) throw new Error('Run completion did not create an unread Inbox notification');
  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await page.getByRole('button', { name: /Open notification MUL-/ }).click();
  await page.locator('.multica-inbox-triage').getByRole('button', { name: 'Snooze', exact: true }).click();
  await page.getByRole('menuitem', { name: 'In 1 hour', exact: true }).click();
  await page.getByRole('tab', { name: 'Snoozed', exact: true }).click();
  await page.getByRole('button', { name: /Restore MUL-/ }).click();
  await page.getByRole('tab', { name: /^Inbox/ }).click();
  await page.getByRole('button', { name: /Open notification MUL-/ }).click();
  await page.locator('.multica-inbox-triage').getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: /Open notification MUL-/ }).waitFor();
  await page.screenshot({ path: path.join(output, 'host-run-inbox.png') });
  await stopServer();
  await startServer();
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-language-select').selectOption('en');
  await page.locator('.multica-issue-link').click();
  await page.locator('.multica-comment').filter({ hasText: 'Implemented by fake Claude' }).waitFor();
  await page.locator('.multica-run-open').filter({ hasText: 'completed' }).waitFor();
  await page.locator('.multica-plugin button[aria-label="Inbox"]').click();
  await page.getByRole('button', { name: /Open notification MUL-/ }).waitFor();
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  writeFileSync(path.join(output, 'host-run-result.json'), `${JSON.stringify({ ok: true, checks: ['real-dsh', 'fake-cli', 'issue-run-comment-inbox', 'snooze', 'archive-undo', 'restart-persistence'], errors }, null, 2)}\n`);
  console.log(`Multica real DSH Host Run E2E passed; evidence=${output}`);
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'host-run-failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'host-run-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  if (browser) await browser.close();
  await stopServer();
}
