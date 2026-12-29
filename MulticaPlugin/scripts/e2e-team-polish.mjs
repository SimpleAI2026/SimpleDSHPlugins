#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
const build = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, encoding: 'utf8', shell: false });
if (build.status !== 0) throw new Error(`build failed: ${build.stderr}`);
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'team-polish-home-'));
const profileEnv = { ...process.env, DSH_HOME: home };
for (const args of [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
]) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}`);
}
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Team polish E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: []\n`);
const raw = openDatabase({ stateDir: path.join(home, 'plugins', 'dsh-multica-plugin') });
const database = new HostDatabase(raw);
const workspace = new WorkspaceService(database, { defaultName: 'Multica', issuePrefix: 'MUL' }).initialize();
const runtimeId = crypto.randomUUID();
const machineId = createHash('sha256').update(`${hostname()}|${process.platform}|${process.arch}`).digest('hex').slice(0, 32);
const now = new Date().toISOString();
const model = {
  id: 'synthetic-test-model',
  label: 'Synthetic Test Model',
  isDefault: true,
  defaultEffort: 'low',
  efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }],
};
raw.prepare(`INSERT INTO runtimes (
  id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,max_concurrent_tasks,last_seen_at,created_at,updated_at
) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(runtimeId, workspace.id, machineId, 'Synthetic Mac', 'claude', '/fake/claude', 'synthetic-1.0.0', 'online', JSON.stringify({
  structuredEvents: true,
  resume: true,
  steering: true,
  modelCatalog: true,
  interrupt: true,
  models: [model.id],
  modelError: null,
  modelCatalogState: { items: [model], status: 'ready', updatedAt: now, checkedAt: now, error: null },
}), 3, now, now, now);
await database.close();

let server = null;
let serverErrors = '';
async function startServer() {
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
async function selectModel(page, id) {
  const dialog = page.getByRole('dialog').last();
  await dialog.getByRole('button', { name: 'Model', exact: true }).click();
  await page.locator(`[data-model-id="${id}"]`).click();
}
async function closeMultiSelect(page) {
  await page.locator('.multica-multi-trigger').click();
  await page.locator('.multica-multi-popover').waitFor({ state: 'hidden' });
}

let browser;
let page;
try {
  const serverUrl = await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => window.localStorage.setItem('multica.locale.v1', 'en'));
  const errors = [];
  const nativeDialogs = [];
  const actions = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => { nativeDialogs.push(dialog.message()); void dialog.dismiss(); });
  page.on('request', (request) => {
    if (!request.url().endsWith('/api/multica')) return;
    try { actions.push(JSON.parse(request.postData() ?? '{}').action); } catch { }
  });
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-plugin button[aria-label="Team"]').click();
  await page.getByRole('tab', { name: 'Agents', exact: true }).click();

  await page.getByRole('button', { name: 'New agent', exact: true }).click();
  let dialog = page.getByRole('dialog').last();
  await dialog.getByLabel('Name', { exact: true }).fill('Lead builder');
  await dialog.getByLabel('Instructions', { exact: true }).fill('Build and test the synthetic fixture.');
  await dialog.getByLabel(/^Runtime/).selectOption(runtimeId);
  await selectModel(page, model.id);
  await dialog.getByLabel('Reasoning effort', { exact: true }).selectOption('high');
  assert.equal(await page.locator('.multica-team-list-tools').count(), 1, 'Agent Modal must preserve the page behind it');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.multica-team-detail h2').filter({ hasText: /^Lead builder$/ }).waitFor();
  let agents = await hostCall(page, 'agent.list', { includeArchived: true });
  const leader = agents.find((agent) => agent.name === 'Lead builder');
  assert.ok(leader, 'Created Agent is missing from Host');
  assert.equal(leader.runtimeId, runtimeId);
  assert.equal(leader.model, model.id);
  assert.equal(leader.reasoningEffort, 'high');

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  dialog = page.getByRole('dialog').last();
  assert.equal(await dialog.getByLabel('Reasoning effort', { exact: true }).inputValue(), 'high');
  await dialog.getByLabel('Name', { exact: true }).fill('Lead builder updated');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.multica-team-detail h2').filter({ hasText: /^Lead builder updated$/ }).waitFor();
  agents = await hostCall(page, 'agent.list', { includeArchived: true });
  assert.equal(agents.find((agent) => agent.id === leader.id)?.reasoningEffort, 'high');

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  dialog = page.getByRole('dialog').last();
  await dialog.getByLabel('Name', { exact: true }).fill('Discarded name');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 2, 'Dirty close must open a nested confirmation');
  await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
  assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Discarded name');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.multica-modal').length === 0);
  agents = await hostCall(page, 'agent.list', { includeArchived: true });
  assert.equal(agents.find((agent) => agent.id === leader.id)?.name, 'Lead builder updated');

  await page.locator('.multica-team-detail').getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  agents = await hostCall(page, 'agent.list', { includeArchived: true });
  assert.equal(agents.find((agent) => agent.id === leader.id)?.archivedAt, null, 'Cancel must not archive');
  await page.locator('.multica-team-detail').getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  dialog = page.getByRole('dialog').last();
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await page.getByLabel(/^Availability/).selectOption('archived');
  await page.locator('.multica-team-list-row').filter({ hasText: 'Lead builder updated' }).click();
  await page.locator('.multica-team-detail h2').filter({ hasText: /^Lead builder updated$/ }).waitFor();
  agents = await hostCall(page, 'agent.list', { includeArchived: true });
  assert.ok(agents.find((agent) => agent.id === leader.id)?.archivedAt, 'Confirmed archive was not persisted');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.getByLabel(/^Availability/).selectOption('active');
  await page.locator('.multica-team-list-row').filter({ hasText: 'Lead builder updated' }).waitFor();
  agents = await hostCall(page, 'agent.list', { includeArchived: true });
  assert.equal(agents.find((agent) => agent.id === leader.id)?.archivedAt, null);

  const reviewer = (await hostCall(page, 'agent.create', {
    name: 'Reviewer', instructions: 'Review synthetic changes.', runtimeId, model: model.id, reasoningEffort: 'low', permissionMode: 'default',
  })).agent;
  const debuggerAgent = (await hostCall(page, 'agent.create', {
    name: 'Debugger', instructions: 'Debug synthetic failures.', runtimeId, model: model.id, permissionMode: 'default',
  })).agent;
  await page.getByRole('tab', { name: 'Squads', exact: true }).click();
  await page.getByRole('button', { name: 'New squad', exact: true }).click();
  dialog = page.getByRole('dialog').last();
  await dialog.getByLabel('Name', { exact: true }).fill('Delivery squad');
  await dialog.getByLabel(/^Leader/).selectOption(leader.id);
  await page.locator('.multica-multi-trigger').click();
  await page.keyboard.press('Escape');
  await page.locator('.multica-multi-popover').waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('dialog').count(), 1, 'Closing the member popover must not close the Squad Modal');
  await page.locator('.multica-multi-trigger').click();
  await page.locator('.multica-multi-popover').getByRole('button', { name: 'Clear', exact: true }).click();
  await page.locator(`[data-value="${reviewer.id}"]`).click();
  await page.locator(`[data-value="${debuggerAgent.id}"]`).click();
  assert.equal(await page.locator('.multica-multi-option[aria-selected="true"]').count(), 3);
  await closeMultiSelect(page);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.multica-team-detail h2').filter({ hasText: /^Delivery squad$/ }).waitFor();
  let squads = await hostCall(page, 'squad.list');
  let squad = squads.find((item) => item.name === 'Delivery squad');
  assert.ok(squad, 'Created Squad is missing from Host');
  assert.equal(squad.leaderAgentId, leader.id);
  assert.deepEqual(new Set(squad.memberIds), new Set([leader.id, reviewer.id, debuggerAgent.id]));
  assert.equal(await page.locator('.multica-team-detail .multica-run-summary-list li').count(), 3);

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  dialog = page.getByRole('dialog').last();
  await dialog.getByLabel(/^Leader/).selectOption(reviewer.id);
  await page.locator('.multica-multi-trigger').click();
  await page.locator(`[data-value="${debuggerAgent.id}"]`).click();
  assert.equal(await page.locator('.multica-multi-option[aria-selected="true"]').count(), 2);
  await closeMultiSelect(page);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('.multica-team-detail .multica-run-summary-list li').filter({ hasText: 'Debugger' }).waitFor({ state: 'hidden' });
  squads = await hostCall(page, 'squad.list');
  squad = squads.find((item) => item.id === squad.id);
  assert.equal(squad.leaderAgentId, reviewer.id);
  assert.deepEqual(new Set(squad.memberIds), new Set([leader.id, reviewer.id]));

  let failSquadArchive = true;
  await page.route('**/api/multica', async (route) => {
    const request = JSON.parse(route.request().postData() ?? '{}');
    if (request.action === 'squad.archive' && failSquadArchive) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'squad_unavailable', message: 'Synthetic squad archive failure', retryable: true } }) });
    }
    return route.continue();
  });
  await page.locator('.multica-team-detail').getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  dialog = page.getByRole('dialog').last();
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Synthetic squad archive failure' }).waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Archive', exact: true }).isDisabled(), false, 'Archive failure must restore the confirmation action');
  failSquadArchive = false;
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  const archivedSquads = await hostCall(page, 'squad.list', { includeArchived: true });
  assert.ok(archivedSquads.find((item) => item.id === squad.id)?.archivedAt, 'Squad archive retry must persist');

  await page.getByRole('tab', { name: 'Members', exact: true }).click();
  await page.locator('.multica-member-guide').first().waitFor();
  assert.match(await page.locator('.multica-member-boundary').innerText(), /other machines/i);
  await page.locator('.multica-member-guide').first().getByRole('button', { name: 'Local runtimes', exact: true }).click();
  assert.equal(await page.evaluate(() => window.localStorage.getItem('multica.team-section.v1')), 'runtimes');
  await page.getByRole('tab', { name: 'Runtimes', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Members', exact: true }).click();
  await page.locator('.multica-member-guide').first().getByRole('button', { name: 'Agents', exact: true }).click();
  assert.equal(await page.evaluate(() => window.localStorage.getItem('multica.team-section.v1')), 'agents');
  await page.locator('.multica-team-list-row').filter({ hasText: 'Lead builder updated' }).waitFor();
  assert.equal(actions.includes('runtime.installProfile'), false, 'Members navigation must not install a Runtime');
  assert.deepEqual(nativeDialogs, [], 'Team interactions must not use native dialogs');
  assert.deepEqual(errors, [], 'Browser errors must be empty');

  await page.screenshot({ path: path.join(output, 'team-polish-smoke.png') });
  writeFileSync(path.join(output, 'team-polish-result.json'), `${JSON.stringify({
    ok: true,
    checks: ['agent-modal-create', 'reasoning-effort-persisted', 'agent-update', 'dirty-close-keep-discard', 'archive-cancel-confirm-restore', 'three-agent-squad', 'popover-escape-preserves-modal', 'leader-change-and-member-removal', 'squad-archive-failure-visible-retry', 'members-navigation', 'no-runtime-install', 'no-browser-errors'],
    agent: { id: leader.id, model: leader.model, reasoningEffort: leader.reasoningEffort },
    squad: { id: squad.id, leaderAgentId: squad.leaderAgentId, memberIds: squad.memberIds },
    errors,
  }, null, 2)}\n`);
  console.log('Multica real DSH Team polish E2E passed: Agent reasoning/update/dirty-close/archive, three-member Squad, Members navigation');
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'team-polish-failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'team-polish-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  if (browser) await browser.close();
  await stopServer();
  rmSync(home, { recursive: true, force: true });
}
