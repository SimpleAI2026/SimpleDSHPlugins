#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const build = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, encoding: 'utf8', shell: false });
if (build.status !== 0) throw new Error(`build failed: ${build.stderr}`);
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'workspace-home-'));
const stateDir = path.join(home, 'plugins', 'dsh-multica-plugin');
const profileEnv = { ...process.env, DSH_HOME: home };
for (const args of [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
]) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}`);
}
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Workspace E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: []\n`);

let server = null;
let serverErrors = '';
async function startServer() {
  serverErrors = '';
  const managed = spawnManagedProcess({ executable: DSH, args: ['--profile', 'multica-dev', '--no-open', '--port', '0'], baseEnv: process.env, env: { DSH_HOME: home } });
  managed.child.stderr.setEncoding('utf8');
  managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
  managed.child.stdout.setEncoding('utf8');
  const serverUrl = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 20000);
    managed.child.stdout.on('data', (chunk) => {
      text += chunk;
      const match = text.match(/dsh web: (http\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    managed.done.then(() => { clearTimeout(timer); reject(new Error(`DSH exited before startup: ${serverErrors}`)); });
  });
  server = managed;
  return serverUrl;
}
async function stopServer() {
  if (!server) return;
  await server.stop();
  await server.done;
  server = null;
}
async function hostCall(page, action, payload = {}, workspaceId) {
  return page.evaluate(async ({ action, payload, workspaceId }) => {
    const response = await fetch('/api/multica', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId, requestId: crypto.randomUUID(), payload }),
    });
    const body = await response.json();
    if (!response.ok || !body.ok) throw new Error(JSON.stringify(body.error ?? body));
    return body.result;
  }, { action, payload, workspaceId });
}
async function newPage(browser, serverUrl, errors, requests) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => window.localStorage.setItem('multica.locale.v1', 'en'));
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().endsWith('/api/multica')) return;
    try { requests.push(JSON.parse(request.postData() ?? '{}')); } catch { }
  });
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-workspace').waitFor();
  return page;
}

let browser;
let page;
let legacyIssueSnapshot;
try {
  let serverUrl = await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  const requests = [];
  page = await newPage(browser, serverUrl, errors, requests);
  const freshList = await hostCall(page, 'workspace.list', { clientId: 'web' });
  const defaultWorkspace = freshList.workspaces[0];
  assert.equal(freshList.workspaces.length, 1);
  assert.equal(defaultWorkspace.name, 'default');
  assert.equal(defaultWorkspace.slug, 'multica');
  assert.equal(freshList.currentWorkspaceId, defaultWorkspace.id);
  assert.equal(await page.locator('.multica-brand').count(), 0);
  const freshPreferences = await hostCall(page, 'inbox.preferences.get', {}, defaultWorkspace.id);
  assert.equal(freshPreferences.length, 7);
  await page.close();
  await stopServer();

  const legacy = openDatabase({ stateDir });
  legacy.exec('BEGIN IMMEDIATE');
  try {
    legacy.prepare('UPDATE workspaces SET name=? WHERE id=? AND slug=?').run('Multica', defaultWorkspace.id, 'multica');
    legacy.prepare('UPDATE workspace_counters SET next_issue_number=4 WHERE workspace_id=?').run(defaultWorkspace.id);
    legacy.prepare(`INSERT INTO issues (id,workspace_id,number,identifier,title,status,priority,creator_type,creator_id,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run('legacy-issue-id', defaultWorkspace.id, 3, 'MUL-3', 'Keep legacy issue', 'todo', 'medium', 'member', 'local-owner', new Date().toISOString(), new Date().toISOString());
    legacy.prepare(`INSERT INTO ui_preferences (workspace_id,client_id,key,value_json,updated_at) VALUES (?,?,?,?,?)`)
      .run(defaultWorkspace.id, 'web', 'legacy-draft', JSON.stringify({ title: 'Keep legacy draft' }), new Date().toISOString());
    legacy.prepare('UPDATE notification_preferences SET enabled=0 WHERE workspace_id=? AND kind=?').run(defaultWorkspace.id, 'comments');
    legacyIssueSnapshot = legacy.prepare('SELECT * FROM issues WHERE workspace_id=? AND id=?').get(defaultWorkspace.id, 'legacy-issue-id');
    legacy.exec('COMMIT');
  } catch (cause) {
    legacy.exec('ROLLBACK');
    throw cause;
  } finally {
    legacy.close();
  }

  serverUrl = await startServer();
  page = await newPage(browser, serverUrl, errors, requests);
  let listed = await hostCall(page, 'workspace.list', { clientId: 'web' });
  assert.equal(listed.workspaces[0].id, defaultWorkspace.id);
  assert.equal(listed.workspaces[0].name, 'default');
  assert.equal(listed.workspaces[0].slug, 'multica');
  assert.equal((await hostCall(page, 'inbox.preferences.get', {}, defaultWorkspace.id)).find((item) => item.kind === 'comments')?.enabled, false);
  await page.waitForFunction(() => (document.querySelector('.multica-workspace'))?.selectedOptions[0]?.textContent === 'default');

  let failNextSwitch = true;
  await page.route('**/api/multica', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}');
    if (body.action === 'workspace.switch' && failNextSwitch) {
      failNextSwitch = false;
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'host_unavailable', message: 'Synthetic switch failure', retryable: true } }) });
    }
    return route.fallback();
  });
  await page.getByRole('button', { name: 'Create Workspace', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Workspace name', { exact: true }).fill('Release');
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'was created' }).waitFor();
  assert.equal(await dialog.getByLabel('Workspace name', { exact: true }).isDisabled(), true);
  listed = await hostCall(page, 'workspace.list', { clientId: 'web' });
  const release = listed.workspaces.find((item) => item.name === 'Release');
  assert.ok(release, 'Created Workspace must exist after switching fails');
  assert.equal(listed.currentWorkspaceId, defaultWorkspace.id);
  assert.equal(requests.filter((request) => request.action === 'workspace.create').length, 1);
  await dialog.getByRole('button', { name: 'Retry switch', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction((id) => document.querySelector('.multica-workspace')?.value === id, release.id);
  assert.equal(requests.filter((request) => request.action === 'workspace.create').length, 1);
  assert.equal(requests.filter((request) => request.action === 'workspace.switch' && request.workspaceId === release.id).length, 2);
  listed = await hostCall(page, 'workspace.list', { clientId: 'web' });
  assert.equal(listed.currentWorkspaceId, release.id);

  const members = await hostCall(page, 'member.list', {}, release.id);
  assert.equal(members.length, 1);
  assert.equal(members[0].role, 'owner');
  assert.equal(members[0].userId, 'local-owner');
  const releasePreferences = await hostCall(page, 'inbox.preferences.get', {}, release.id);
  assert.deepEqual(releasePreferences, freshPreferences);
  const releaseIssue = await hostCall(page, 'issue.create', { title: 'Release counter probe' }, release.id);
  const defaultIssue = await hostCall(page, 'issue.create', { title: 'Default counter probe' }, defaultWorkspace.id);
  assert.equal(releaseIssue.issue.identifier, 'MUL-1');
  assert.equal(defaultIssue.issue.identifier, 'MUL-4');
  assert.deepEqual(await hostCall(page, 'run.list', {}, release.id), []);
  assert.deepEqual(await hostCall(page, 'run.list', {}, defaultWorkspace.id), []);

  await page.locator('.multica-workspace').selectOption(defaultWorkspace.id);
  await page.waitForFunction((id) => document.querySelector('.multica-workspace')?.value === id, defaultWorkspace.id);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.waitForFunction((id) => document.querySelector('.multica-workspace')?.value === id, defaultWorkspace.id);
  assert.equal(await page.locator('.multica-brand').count(), 0);
  assert.equal(await page.locator('.multica-workspace option').count(), 2);
  assert.equal((await hostCall(page, 'workspace.list', { clientId: 'web' })).currentWorkspaceId, defaultWorkspace.id);
  assert.equal(requests.filter((request) => request.action === 'workspace.create').length, 1);
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(output, 'workspace-smoke.png') });
  await browser.close();
  browser = undefined;
  await stopServer();

  const persisted = openDatabase({ stateDir });
  try {
    const defaultRow = persisted.prepare('SELECT id,name,slug FROM workspaces WHERE id=?').get(defaultWorkspace.id);
    assert.equal(defaultRow.name, 'default');
    assert.equal(defaultRow.slug, 'multica');
    assert.equal(persisted.prepare('SELECT next_issue_number FROM workspace_counters WHERE workspace_id=?').get(defaultWorkspace.id).next_issue_number, 5);
    assert.equal(persisted.prepare('SELECT next_issue_number FROM workspace_counters WHERE workspace_id=?').get(release.id).next_issue_number, 2);
    assert.equal(persisted.prepare('SELECT value_json FROM ui_preferences WHERE workspace_id=? AND client_id=? AND key=?').get(defaultWorkspace.id, 'web', 'legacy-draft').value_json, JSON.stringify({ title: 'Keep legacy draft' }));
    assert.deepEqual(persisted.prepare('SELECT * FROM issues WHERE workspace_id=? AND id=?').get(defaultWorkspace.id, 'legacy-issue-id'), legacyIssueSnapshot);
    assert.equal(persisted.prepare('SELECT COUNT(*) AS count FROM members WHERE workspace_id=? AND role=?').get(release.id, 'owner').count, 1);
    assert.equal(persisted.prepare('SELECT COUNT(*) AS count FROM notification_preferences WHERE workspace_id=?').get(release.id).count, 6);
    assert.ok(persisted.prepare('SELECT COUNT(*) AS count FROM event_outbox WHERE workspace_id=? AND type=?').get(defaultWorkspace.id, 'workspace.updated').count >= 1);
  } finally {
    persisted.close();
  }
  writeFileSync(path.join(output, 'workspace-result.json'), `${JSON.stringify({
    ok: true,
    checks: ['fresh-default', 'legacy-default-upgrade', 'ui-create', 'switch-failure-single-create', 'switch-retry', 'owner-and-preferences', 'independent-counters', 'return-default', 'reload-persistence', 'sqlite-persistence', 'no-browser-errors'],
    defaultWorkspaceId: defaultWorkspace.id,
    createdWorkspaceId: release.id,
    errors,
  }, null, 2)}\n`);
  console.log('Multica real DSH Workspace E2E passed: fresh/legacy default, create/switch retry, seed isolation, reload and SQLite persistence');
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'workspace-failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'workspace-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  if (browser) await browser.close();
  await stopServer();
  rmSync(home, { recursive: true, force: true });
}
