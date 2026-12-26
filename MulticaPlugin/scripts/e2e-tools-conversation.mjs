#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { openMultica } from './e2e-helpers.mjs';

if (process.env.MULTICA_RUN_REAL_AGENT_SMOKE !== '1') {
  console.error('Real DSH conversation smoke is disabled. Set MULTICA_RUN_REAL_AGENT_SMOKE=1 only after explicit model-use authorization.');
  process.exit(2);
}
const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'tools-conversation-home-'));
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
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Multica tool conversation E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n`);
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
raw.prepare(`INSERT INTO projects (id,workspace_id,name,local_root,created_at,updated_at) VALUES (?,?,?,?,?,?)`)
  .run(projectId, workspace.id, 'Tool fixture', repository, now, now);
await database.close();
const releaseFile = path.join(home, 'release-fake-run');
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
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 15000);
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
const evidence = { status: 'not-tested', checks: {}, errors: [], startedAt: new Date().toISOString() };
let browser;
let page;
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => window.localStorage.setItem('multica.locale.v1', 'en'));
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const previewContinue = page.locator('button').filter({ hasText: '继续' }).last();
  if (await previewContinue.count()) await previewContinue.click();
  await page.waitForTimeout(200);
  const startupText = await page.locator('body').innerText();
  if (startupText.includes('添加 API Key') || startupText.includes('登录 DeepSeek 账号')) {
    throw new Error('No real model is configured in the isolated DSH profile');
  }
  const modelPicker = page.getByText('请选择模型', { exact: true });
  if (await modelPicker.count()) {
    await modelPicker.click();
    const option = page.getByRole('option').first();
    if (!await option.count()) throw new Error('No real model is available in the isolated DSH profile');
    await option.click();
  }
  await hostCall(page, 'agent.environment.set', { id: agentId, values: { FAKE_PROVIDER_RELEASE_FILE: releaseFile }, persist: false, deleteKeys: [] });
  const prompt = [
    'Use Multica tools in this exact order; do not use shell or other tools.',
    `1. multica_issue action=create title="Synthetic tool conversation" description="Verify DSH tools" assigneeType="agent" assigneeId="${agentId}" projectId="${projectId}".`,
    '2. multica_open area="issues".',
    '3. multica_inbox action="count".',
    '4. multica_run action="cancel" using the runId returned by the Issue creation runOutcome. Cancel immediately and do not wait for completion.',
    'After those calls, briefly summarize the Issue identifier and Run status.',
  ].join('\n');
  await page.keyboard.press('Escape');
  writeFileSync(path.join(output, 'tools-conversation-before-prompt.txt'), await page.locator('body').innerText());
  const composer = page.locator('textarea').first();
  await composer.fill(prompt);
  evidence.status = 'running';
  await composer.press('Enter');
  await page.locator('.multica-tool-view[data-tool="multica_run"]').waitFor({ timeout: 180000 });
  await page.locator('.multica-plugin').waitFor({ timeout: 30000 });
  const issues = await hostCall(page, 'issue.list', { query: 'Synthetic tool conversation', limit: 20 });
  if (issues.items.length !== 1) throw new Error(`Model did not create exactly one Issue: ${JSON.stringify(issues)}`);
  const issue = issues.items[0];
  const runs = await hostCall(page, 'run.list', { issueId: issue.id, limit: 20 });
  if (runs.length !== 1 || runs[0].status !== 'cancelled') throw new Error(`Run was not cancelled exactly once: ${JSON.stringify(runs)}`);
  evidence.checks.createIssue = true;
  evidence.checks.openWorkbench = true;
  evidence.checks.inboxCount = (await hostCall(page, 'inbox.count', {})).unread >= 0;
  evidence.checks.cancelRun = true;
  await page.getByRole('button', { name: 'Return to DSH conversation', exact: true }).click();
  for (const tool of ['multica_issue', 'multica_open', 'multica_inbox', 'multica_run']) {
    await page.locator(`.multica-tool-view[data-tool="${tool}"]`).waitFor({ timeout: 10000 });
  }
  evidence.checks.toolCards = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  if (await page.locator('.multica-plugin').count()) throw new Error('Historical tool cards reopened Multica during replay');
  if ((await hostCall(page, 'run.list', { issueId: issue.id, limit: 20 })).length !== 1) throw new Error('Historical tool replay created another Run');
  for (const tool of ['multica_issue', 'multica_open', 'multica_inbox', 'multica_run']) {
    await page.locator(`.multica-tool-view[data-tool="${tool}"]`).waitFor({ timeout: 10000 });
  }
  evidence.checks.historyReadOnly = true;
  await page.screenshot({ path: path.join(output, 'tools-conversation-history.png') });
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  evidence.status = 'passed';
  evidence.issue = { id: issue.id, identifier: issue.identifier };
  evidence.run = { id: runs[0].id, status: runs[0].status };
} catch (cause) {
  evidence.errors.push(cause instanceof Error ? cause.message : String(cause));
  evidence.status = evidence.status === 'running' ? 'failed' : 'not-tested';
  if (page) await page.screenshot({ path: path.join(output, 'tools-conversation-failure.png') }).catch(() => {});
} finally {
  if (browser) await browser.close();
  await stopServer();
  evidence.completedAt = new Date().toISOString();
  writeFileSync(path.join(output, 'tools-conversation-result.json'), `${JSON.stringify(evidence, null, 2)}\n`);
}
console.log(`Multica real DSH conversation: ${evidence.status}; evidence=${path.join(output, 'tools-conversation-result.json')}`);
if (evidence.status !== 'passed') process.exitCode = 2;
