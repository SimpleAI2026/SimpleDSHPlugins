#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { InboxService } from '../src/host/modules/inbox/service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'inbox-polish-home-'));
const profileEnv = { ...process.env, DSH_HOME: home };
for (const args of [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
]) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}`);
}
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), '# Synthetic Inbox polish E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: []\n');

const stateDir = path.join(home, 'plugins', 'dsh-multica-plugin');
const raw = openDatabase({ stateDir });
const database = new HostDatabase(raw);
const workspaces = new WorkspaceService(database, { defaultName: 'Multica', issuePrefix: 'MUL' });
const workspace = workspaces.initialize();
const owner = workspaces.localMember(workspace.id);
const inbox = new InboxService(database);
const issues = new IssueService(database, workspaces, { notifications: inbox });
const comments = new CommentService(database, workspaces, issues, inbox);
const agentId = crypto.randomUUID();
raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,instructions,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?)`).run(agentId, workspace.id, owner.id, 'Builder', 'Produce synthetic inbox updates.', null, 'worktree', 'default', new Date().toISOString(), new Date().toISOString());
for (let number = 1; number <= 55; number += 1) {
  const issue = (await issues.create(workspace.id, { title: `Smoke notification ${number}`, description: 'Real Host pagination fixture.', requestId: `create-${number}-${crypto.randomUUID()}` })).issue;
  await comments.add(workspace.id, {
    issueId: issue.id,
    content: `Synthetic Agent result ${number}`,
    authorType: 'agent',
    authorId: agentId,
    requestId: `comment-${number}-${crypto.randomUUID()}`,
  });
}
await database.close();

let server = null;
let serverUrl = '';
let serverErrors = '';
async function startServer() {
  const managed = spawnManagedProcess({ executable: DSH, args: ['--profile', 'multica-dev', '--no-open', '--port', '0'], baseEnv: process.env, env: { DSH_HOME: home } });
  managed.child.stderr.setEncoding('utf8');
  managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
  managed.child.stdout.setEncoding('utf8');
  serverUrl = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 20000);
    managed.child.stdout.on('data', (chunk) => {
      text += chunk;
      const match = text.match(/dsh web: (http\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    managed.done.then(() => { if (!serverUrl) { clearTimeout(timer); reject(new Error(`DSH exited before startup: ${serverErrors}`)); } });
  });
  server = managed;
}
async function stopServer() {
  if (!server) return;
  await server.stop();
  await server.done;
  server = null;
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
let readOnly;
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-language-select').selectOption('en');
  await page.locator('.multica-top-nav [data-area="inbox"]').click();
  await page.locator('.multica-inbox-row').first().waitFor();
  if (await page.locator('.multica-inbox-row').count() !== 50) throw new Error('Expected 50 rows on the first page');
  await page.getByRole('button', { name: 'Load more', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.multica-inbox-row').length === 55);
  const titles = await page.locator('.multica-inbox-open strong').allTextContents();
  if (new Set(titles).size !== 55) throw new Error('Pagination contains duplicate rows');

  await page.locator('.multica-inbox-open').nth(49).click();
  await page.locator('.multica-inbox-detail h1').filter({ hasText: titles[49] }).waitFor();
  await page.locator('.multica-inbox-detail').evaluate((element) => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true })));
  await page.locator('.multica-inbox-detail h1').filter({ hasText: titles[50] }).waitFor();
  await page.locator('.multica-inbox-detail').evaluate((element) => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true })));
  await page.locator('.multica-inbox-detail h1').filter({ hasText: titles[51] }).waitFor();

  const matchingIssues = await hostCall(page, 'issue.list', { query: titles[51], limit: 200 });
  const current = matchingIssues.items.find((item) => item.title === titles[51]);
  if (!current) throw new Error(`Unable to locate exact Issue for ${titles[51]}`);
  if (current.status !== 'todo') throw new Error(`Unexpected pre-triage status: ${current.status}`);
  await page.getByRole('button', { name: 'Done & archive', exact: true }).click();
  await page.waitForFunction((title) => !document.querySelector('.multica-inbox-detail h1')?.textContent?.includes(title), current.title);
  const completed = await hostCall(page, 'issue.get', { id: current.id });
  if (completed.status !== 'done') throw new Error('done_archive did not complete the real Issue');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.locator('.multica-inbox-open[aria-current="true"] strong').filter({ hasText: current.title }).waitFor();
  await page.locator('.multica-inbox-detail h1').filter({ hasText: current.title }).waitFor();
  const restored = await hostCall(page, 'issue.get', { id: current.id });
  if (restored.status !== 'todo') throw new Error('Joint undo did not restore the real Issue');
  const activeInbox = await hostCall(page, 'inbox.list', { view: 'inbox', limit: 100, cursor: 0 });
  if (!activeInbox.items.some((item) => item.issueId === current.id)) throw new Error('Joint undo did not restore the notification');

  let failGet = true;
  let failSet = false;
  page.on('request', (request) => { if (request.url().includes('/api/multica') && request.postData()?.includes('preferences')) console.log(`preference request: ${request.postData()}`); });
  page.on('response', (response) => { if (response.url().includes('/api/multica') && response.request().postData()?.includes('preferences')) console.log(`preference response: ${response.status()}`); });
  await page.route('**/api/multica', async (route) => {
    const request = JSON.parse(route.request().postData() ?? '{}');
    if (request.action?.includes('preferences')) console.log(`preference route: ${request.action} failGet=${failGet} failSet=${failSet}`);
    if (request.action === 'inbox.preferences.get' && failGet) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'synthetic_read_failure', message: 'Injected read failure', retryable: true } }) });
    if (request.action === 'inbox.preferences.set' && failSet) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'synthetic_write_failure', message: 'Injected write failure', retryable: true } }) });
    return route.continue();
  });
  await page.getByRole('button', { name: 'More inbox actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Notifications', exact: true }).click();
  await page.getByRole('dialog').getByText('Injected read failure', { exact: true }).waitFor();
  failGet = false;
  await page.getByRole('dialog').getByRole('button', { name: 'Retry', exact: true }).click();
  const commentsPreference = page.getByRole('checkbox', { name: 'Comments', exact: true });
  await commentsPreference.waitFor();
  failSet = true;
  await commentsPreference.uncheck();
  await page.getByRole('dialog').getByText('Injected write failure', { exact: true }).waitFor();
  if (!(await commentsPreference.isChecked())) throw new Error('Failed preference was not rolled back');
  failSet = false;
  await page.getByRole('dialog').getByRole('button', { name: 'Retry', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.multica-preference-row input')?.checked);
  const savedPreferences = await hostCall(page, 'inbox.preferences.get', {});
  if (savedPreferences.find((item) => item.kind === 'comments')?.enabled !== false) throw new Error('Preference retry did not persist');

  readOnly = new DatabaseSync(path.join(stateDir, 'state.sqlite3'), { readOnly: true });
  const jointUndoEvents = readOnly.prepare(`SELECT count(*) AS count FROM event_outbox WHERE type='inbox.undo' AND json_extract(payload_json,'$.kind')='issue_done_archive'`).get();
  if (jointUndoEvents.count !== 1) throw new Error(`Expected one joint undo event, found ${jointUndoEvents.count}`);
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  await page.screenshot({ path: path.join(output, 'inbox-polish-smoke.png') });
  writeFileSync(path.join(output, 'inbox-polish-result.json'), `${JSON.stringify({ ok: true, checks: ['real-dsh-sqlite', '55-pagination', 'cross-page-keyboard', 'done-archive-undo', 'undo-selection-detail', 'preference-read-write-recovery', 'localized-errors', 'joint-outbox'], errors }, null, 2)}\n`);
  console.log(`Multica real DSH Inbox polish E2E passed; evidence=${output}`);
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'inbox-polish-failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'inbox-polish-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  readOnly?.close();
  if (browser) await browser.close();
  await stopServer();
  rmSync(home, { recursive: true, force: true });
}
