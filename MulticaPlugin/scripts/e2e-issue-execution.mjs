#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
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
const home = mkdtempSync(path.join(output, 'issue-execution-home-'));
const repository = path.join(home, 'fixture-repo');
mkdirSync(repository, { recursive: true });
const releaseFile = path.join(home, 'release-run');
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
const intentDriver = path.join(home, 'intent-driver');
mkdirSync(intentDriver, { recursive: true });
writeFileSync(path.join(intentDriver, 'package.json'), `${JSON.stringify({ name: 'multica-intent-e2e-driver', version: '0.0.0', private: true, type: 'module', main: 'index.mjs', dsh: { bundle: { patch: './cordis.patch.yml' } } }, null, 2)}\n`);
writeFileSync(path.join(intentDriver, 'cordis.patch.yml'), '- insert:\n    - id: intent-driver\n      name: multica-intent-e2e-driver\n');
writeFileSync(path.join(intentDriver, 'index.mjs'), `export const name = 'multica-intent-e2e-driver';
export const inject = ['tools', 'connection'];
export function apply(ctx) {
  const remove = ctx.get('connection').fetch.register({
    path: '/api/multica-intent-e2e', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      try {
        const input = await request.json();
        const result = await ctx.tools.execute({ calls: [{ type: 'tool-call', id: crypto.randomUUID(), name: 'multica_open', arguments: JSON.stringify(input) }], signal: request.signal });
        return Response.json({ ok: true, result });
      } catch (cause) {
        return Response.json({ ok: false, error: { message: cause instanceof Error ? cause.message : String(cause) } }, { status: 500 });
      }
    },
  });
  ctx.effect(() => async () => { await remove(); }, 'intent-e2e-driver: route');
}
`);
for (const args of [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
  ['plugin', '--profile', 'multica-dev', 'add', intentDriver],
]) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}`);
}
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Issue execution E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n`);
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
raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(runtimeId, workspace.id, machineId, 'Local', 'claude', fakeClaude, 'fake-claude 1.0.0', 'online', JSON.stringify({ structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }), now, now);
raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,instructions,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?)`).run(agentId, workspace.id, owner.id, 'Builder', 'Complete the synthetic issue.', runtimeId, 'worktree', 'isolated-autonomous', now, now);
await database.close();
writeFileSync(releaseFile, 'release');

let server = null;
let serverUrl = '';
let serverErrors = '';
async function startServer() {
  const managed = spawnManagedProcess({ executable: DSH, args: ['--profile', 'multica-dev', '--no-open', '--port', '0'], baseEnv: process.env, env: { DSH_HOME: home, FAKE_PROVIDER_RELEASE_FILE: releaseFile } });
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
async function createIssue(page, title, assigned, projectId, blockerId) {
  await page.getByRole('button', { name: 'New issue', exact: true }).first().click();
  const dialog = page.locator('[role="dialog"]').last();
  await dialog.getByLabel('Title', { exact: true }).fill(title);
  await dialog.getByLabel('Description', { exact: true }).fill(`${title} description`);
  if (assigned) await dialog.locator('select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) }).first().selectOption(`agent:${agentId}`);
  if (blockerId) await dialog.getByLabel('Blocked by', { exact: true }).selectOption(blockerId);
  await dialog.locator('select').filter({ has: page.locator('option', { hasText: 'Fixture project' }) }).first().selectOption(projectId);
  await dialog.getByRole('button', { name: 'Create issue', exact: true }).click();
  await page.locator('.multica-issue-detail h1').filter({ hasText: title }).waitFor();
}

let browser;
let page;
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const heartbeatRequests = [];
  page.on('request', (request) => {
    if (!request.url().endsWith('/api/multica')) return;
    try {
      const body = JSON.parse(request.postData() ?? '{}');
      if (body.action === 'ui.heartbeat') heartbeatRequests.push(body.payload);
    } catch { }
  });
  await page.addInitScript(() => {
    const selections = [];
    Object.defineProperty(window, '__intentSelections', { value: selections });
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('multica.issue.selected.')) selections.push([key, value]);
      if (key.startsWith('multica.run.intent.')) throw new Error('Run intent must not use localStorage');
      return setItem.call(this, key, value);
    };
  });
  let failNextAck = true;
  await page.route('**/api/multica', async (route) => {
    const request = JSON.parse(route.request().postData() ?? '{}');
    if (request.action === 'ui.heartbeat' && request.payload.ackSeq && failNextAck) {
      failNextAck = false;
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'host_unavailable', message: 'Synthetic ack failure', retryable: true } }) });
    }
    return route.continue();
  });
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  for (let attempt = 0; attempt < 100 && heartbeatRequests.length === 0; attempt += 1) await page.waitForTimeout(20);
  if (!heartbeatRequests.length) throw new Error('Multica Client did not register a heartbeat before the intent');
  const earlyIssue = await hostCall(page, 'issue.create', { title: 'Early intent target' });
  const invocation = await page.evaluate(async (input) => {
    const response = await fetch('/api/multica-intent-e2e', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
    return response.json();
  }, { area: 'issues', workspaceId: workspace.id, issueId: earlyIssue.issue.id });
  if (!invocation.ok || !JSON.stringify(invocation.result).includes('"clientReady":true')) throw new Error(`multica_open failed: ${JSON.stringify(invocation)}`);
  await openMultica(page);
  await page.locator('.multica-issue-detail h1').filter({ hasText: 'Early intent target' }).waitFor();
  for (let attempt = 0; attempt < 100 && heartbeatRequests.filter((payload) => payload.ackSeq).length < 2; attempt += 1) await page.waitForTimeout(20);
  if (heartbeatRequests.filter((payload) => payload.ackSeq).length < 2) throw new Error('Failed intent acknowledgement was not retried');
  const intentSelections = await page.evaluate(() => window.__intentSelections);
  if (intentSelections.length !== 1 || intentSelections[0][0] !== `multica.issue.selected.${workspace.id}` || intentSelections[0][1] !== earlyIssue.issue.id) throw new Error(`Early intent was replayed or selected the wrong Issue: ${JSON.stringify(intentSelections)}`);
  const pendingHeartbeat = await hostCall(page, 'ui.heartbeat', { clientId: 'intent-e2e-check', mainSlotReady: true, layoutAvailable: true });
  if (pendingHeartbeat.intent !== null) throw new Error(`Host intent was not acknowledged: ${JSON.stringify(pendingHeartbeat)}`);
  await page.unroute('**/api/multica');
  await page.locator('.multica-language-select').selectOption('en');
  const project = await hostCall(page, 'project.create', { name: 'Fixture project', localRoot: repository });

  const autoTitle = 'Auto assigned execution';
  await createIssue(page, autoTitle, true, project.id);
  await page.locator('.multica-run-open').filter({ hasText: /completed/i }).waitFor({ timeout: 15000 });
  await page.locator('.multica-comment').filter({ hasText: 'Implemented by fake Claude' }).waitFor();
  const autoIssues = await hostCall(page, 'issue.list', { query: autoTitle, limit: 10 });
  const autoIssue = autoIssues.items.find((item) => item.title === autoTitle);
  if (autoIssue.status !== 'in_review') throw new Error(`Auto issue did not complete: ${autoIssue.status}`);
  if (!autoIssue.latestRun) throw new Error('Auto issue is missing latestRun');
  const autoRuns = await hostCall(page, 'run.list', { issueId: autoIssue.id });
  if (autoRuns.length !== 1) throw new Error(`Expected one automatic Run, got ${autoRuns.length}`);
  if (!autoRuns[0].prompt.includes(`${autoTitle}\n\n${autoTitle} description`)) throw new Error('Automatic Run prompt is incomplete');
  if (autoRuns[0].modelSnapshotSource !== 'agent') throw new Error('Run model snapshot source is not agent');
  const autoEvents = await hostCall(page, 'run.events', { runId: autoRuns[0].id });
  if (!autoEvents.some((entry) => entry.event.type === 'tool_use') || !autoEvents.some((entry) => entry.event.type === 'tool_result')) throw new Error('Automatic Run tool events are missing');
  const compactIssue = page.locator(`.multica-issue-compact [data-issue-id="${autoIssue.id}"]`);
  await compactIssue.getByRole('button', { name: new RegExp(autoTitle) }).waitFor();
  await compactIssue.getByRole('button', { name: 'Completed', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close issue', exact: true }).click();
  await page.locator('.multica-issue-table th').first().waitFor();
  const headers = await page.locator('.multica-issue-table th').allTextContents();
  if (headers.join('|') !== 'Issue|Status|Priority|Assignee|Latest run') throw new Error(`Unexpected issue columns: ${headers.join('|')}`);

  rmSync(releaseFile, { force: true });
  const manualTitle = 'Manual coalesced execution';
  await createIssue(page, manualTitle, false, project.id);
  await page.locator('.multica-execution-log').filter({ hasText: 'Unassigned: no run will start automatically' }).waitFor();
  if (!(await page.getByRole('button', { name: 'Run now', exact: true }).isDisabled())) throw new Error('Unassigned Run now should be disabled');
  await page.locator('.multica-issue-detail select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) }).first().selectOption(`agent:${agentId}`);
  await page.locator('.multica-execution-log').filter({ hasText: 'Run queued' }).waitFor();
  await page.getByRole('button', { name: 'Run now', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  const manualIssues = await hostCall(page, 'issue.list', { query: manualTitle, limit: 10 });
  const manualIssue = manualIssues.items.find((item) => item.title === manualTitle);
  const manualRuns = await hostCall(page, 'run.list', { issueId: manualIssue.id });
  if (manualRuns.length !== 1) throw new Error(`Expected coalesced single Run, got ${manualRuns.length}`);
  if (!manualRuns[0].prompt.includes(`${manualTitle}\n\n${manualTitle} description`)) throw new Error('Manual Run prompt is incomplete');
  await page.getByRole('button', { name: 'Close run transcript' }).click();
  writeFileSync(releaseFile, 'release');
  await page.locator('.multica-run-open').filter({ hasText: /completed/i }).waitFor({ timeout: 15000 });

  const partialBlocker = await hostCall(page, 'issue.create', { title: 'Partial relation blocker' });
  const partialTitle = 'Created once relation recovery';
  await page.route('**/api/multica', async (route) => {
    const request = JSON.parse(route.request().postData() ?? '{}');
    if (request.action === 'issue.relation.add' && request.payload.blockerId === partialBlocker.issue.id) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'relation_failed', message: 'Synthetic relation failure', retryable: true } }) });
    }
    return route.continue();
  });
  await createIssue(page, partialTitle, false, project.id, partialBlocker.issue.id);
  let partialDialog = page.getByRole('dialog').last();
  await partialDialog.getByRole('alert').filter({ hasText: 'was created' }).waitFor();
  await page.unroute('**/api/multica');
  await partialDialog.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const partialIssues = await hostCall(page, 'issue.list', { query: partialTitle, limit: 10 });
  if (partialIssues.items.length !== 1) throw new Error(`Partial creation duplicated the Issue: ${partialIssues.items.length}`);
  if (partialIssues.items[0].blockedCount !== 1) throw new Error('Retry did not persist the blocker relation');

  const terminal = await hostCall(page, 'issue.create', { title: 'Terminal rejected', status: 'done', assigneeType: 'agent', assigneeId: agentId, projectId: project.id });
  const terminalDispatch = await hostCall(page, 'run.dispatch', { issueId: terminal.issue.id, assigneeType: 'agent', assigneeId: agentId });
  if (terminalDispatch.status !== 'blocked' || terminalDispatch.reason !== 'status_or_dependencies') throw new Error(`Terminal dispatch was not rejected: ${JSON.stringify(terminalDispatch)}`);
  const blocker = await hostCall(page, 'issue.create', { title: 'Blocker dependency' });
  const blocked = await hostCall(page, 'issue.create', { title: 'Blocked dependency', assigneeType: 'agent', assigneeId: agentId, projectId: project.id });
  await hostCall(page, 'issue.relation.add', { issueId: blocked.issue.id, blockerId: blocker.issue.id });
  const blockedDispatch = await hostCall(page, 'run.dispatch', { issueId: blocked.issue.id, assigneeType: 'agent', assigneeId: agentId });
  if (blockedDispatch.status !== 'blocked' || blockedDispatch.reason !== 'status_or_dependencies') throw new Error(`Blocked dispatch was not rejected: ${JSON.stringify(blockedDispatch)}`);

  const liveDb = new DatabaseSync(path.join(stateDir, 'state.sqlite3'));
  liveDb.prepare('UPDATE runtimes SET status=? WHERE id=?').run('offline', runtimeId);
  liveDb.close();
  const offline = await hostCall(page, 'issue.create', { title: 'Offline queued recovery', assigneeType: 'agent', assigneeId: agentId, projectId: project.id });
  if (offline.runOutcome?.status !== 'queued') throw new Error(`Offline run was not queued: ${JSON.stringify(offline.runOutcome)}`);
  const liveDbOnline = new DatabaseSync(path.join(stateDir, 'state.sqlite3'));
  liveDbOnline.prepare('UPDATE runtimes SET status=? WHERE id=?').run('online', runtimeId);
  liveDbOnline.close();
  await page.waitForFunction(async ({ workspaceId, issueId }) => {
    const response = await fetch('/api/multica', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contractVersion: 1, action: 'run.list', workspaceId, requestId: crypto.randomUUID(), payload: { issueId } }) });
    const body = await response.json();
    return body.result?.[0]?.status === 'completed';
  }, { workspaceId: workspace.id, issueId: offline.issue.id }, { timeout: 15000 });
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  await page.screenshot({ path: path.join(output, 'issue-execution-smoke.png') });
  writeFileSync(path.join(output, 'issue-execution-result.json'), `${JSON.stringify({ ok: true, checks: ['early-intent-ack-retry', 'auto-run-no-reload', 'latestRun-five-columns', 'manual-coalesced', 'mounted-run-transcript', 'partial-relation-retry', 'terminal-blocked', 'offline-recovery', 'prompt-model-events'], errors }, null, 2)}\n`);
  console.log(`Multica real DSH Issue execution E2E passed; evidence=${output}`);
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'issue-execution-failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'issue-execution-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  if (browser) await browser.close();
  await stopServer();
  rmSync(home, { recursive: true, force: true });
}
