#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'team-home-'));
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
const fakeClaude = path.join(home, 'fake-bridge-claude.ts');
const fixture = fileURLToPath(new URL('../test/fixtures/fake-bridge-claude-cli.ts', import.meta.url));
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
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Multica Team E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n    globalMaxConcurrentRuns: 6\n    runtimeMaxConcurrentRuns: 3\n`);
const releaseFile = path.join(home, 'release-runs');
let server = null;
let serverUrl = '';
let serverErrors = '';
async function startServer() {
  serverErrors = '';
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
async function hostCall(page, action, payload = {}, workspaceId) {
  return page.evaluate(async ({ action, payload, workspaceId }) => {
    const targetWorkspace = workspaceId ?? (await (await fetch('/api/multica', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action: 'workspace.list', requestId: crypto.randomUUID(), payload: { clientId: 'web' } }),
    })).json()).result.currentWorkspaceId;
    const response = await fetch('/api/multica', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId: targetWorkspace, requestId: crypto.randomUUID(), payload }),
    });
    const body = await response.json();
    if (!response.ok || !body.ok) throw new Error(JSON.stringify(body.error ?? body));
    return body.result;
  }, { action, payload, workspaceId });
}
async function eventually(check, label, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${label}`);
}

let browser;
let page;
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => window.localStorage.setItem('multica.locale.v1', 'en'));
  page.on('dialog', (dialog) => void dialog.accept());
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  const workspace = await hostCall(page, 'workspace.list', { clientId: 'web' });
  const workspaceId = workspace.currentWorkspaceId;
  await page.locator('.multica-plugin button[aria-label="Team"]').click();
  await page.getByRole('tab', { name: 'Runtimes', exact: true }).click();
  await eventually(async () => (await hostCall(page, 'runtime.list', {}, workspaceId)).some((runtime) => runtime.status === 'online'), 'fake Runtime detection');
  const runtime = (await hostCall(page, 'runtime.list', {}, workspaceId))[0];
  await page.getByRole('tab', { name: 'Agents', exact: true }).click();
  await page.getByRole('button', { name: 'New agent', exact: true }).click();
  const createDialog = page.getByRole('dialog').last();
  await createDialog.getByLabel('Name', { exact: true }).fill('Leader');
  await createDialog.getByLabel('Instructions', { exact: true }).fill('Lead the synthetic squad.');
  await createDialog.getByLabel('Runtime', { exact: true }).selectOption(runtime.id);
  await createDialog.getByRole('button', { name: 'Model', exact: true }).click();
  await page.locator(`[data-model-id="synthetic-test-model"]`).click();
  await createDialog.getByLabel('Permission mode', { exact: true }).selectOption('isolated-autonomous');
  await createDialog.getByRole('button', { name: 'Save', exact: true }).click();
  await createDialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Edit', exact: true }).waitFor();
  const leader = (await hostCall(page, 'agent.list', { includeArchived: true }, workspaceId)).find((agent) => agent.name === 'Leader');
  if (leader?.model !== 'synthetic-test-model' || leader?.permissionMode !== 'isolated-autonomous' || leader?.runtimeId !== runtime.id) throw new Error(`Created Leader fields mismatch: ${JSON.stringify(leader)}`);
  const member = await hostCall(page, 'agent.create', {
    name: 'Member', instructions: 'Complete delegated synthetic work.', runtimeId: runtime.id, model: 'synthetic-test-model', permissionMode: 'isolated-autonomous',
  }, workspaceId);
  const memberId = member.agent.id;
  for (const [id, role] of [[leader.id, 'leader'], [memberId, 'member']]) {
    await hostCall(page, 'agent.environment.set', {
      id,
      values: { FAKE_AGENT_ROLE: role, FAKE_DELEGATE_AGENT_ID: memberId, FAKE_PROVIDER_RELEASE_FILE: releaseFile },
      persist: false,
      deleteKeys: [],
    }, workspaceId);
  }
  const squad = await hostCall(page, 'squad.create', { name: 'Delivery', leaderAgentId: leader.id, memberIds: [leader.id, memberId] }, workspaceId);
  const project = await hostCall(page, 'project.create', { name: 'Team fixture', localRoot: repository }, workspaceId);
  await page.locator('.multica-plugin button[aria-label="Issues"]').click();
  await page.getByRole('button', { name: 'New issue', exact: true }).click();
  await page.getByLabel('Title', { exact: true }).fill('Delegate through the real Host bridge');
  await page.getByLabel('Description', { exact: true }).fill('Synthetic leader and member Runs.');
  await page.getByLabel('Project', { exact: true }).selectOption(project.id);
  await page.getByRole('button', { name: 'Create issue', exact: true }).click();
  await page.locator('.multica-issue-detail h1').waitFor();
  await page.getByLabel('Assignee', { exact: true }).selectOption(`squad:${squad.id}`);
  const issue = (await hostCall(page, 'issue.list', { limit: 20 }, workspaceId)).items[0];
  await eventually(async () => (await hostCall(page, 'issue.get', { id: issue.id }, workspaceId)).assigneeId === squad.id, 'squad assignee persisted');
  const running = await eventually(async () => {
    const runs = await hostCall(page, 'run.list', { issueId: issue.id, limit: 20 }, workspaceId);
    return runs.length === 2 && runs.every((run) => run.status === 'running') ? runs : null;
  }, 'leader and member running');
  if (new Set(running.map((run) => run.agentId)).size !== 2 || running.some((run) => run.squadId !== squad.id)) throw new Error('Delegation Run attribution is incorrect');
  await page.locator('.multica-plugin button[aria-label="Team"]').click();
  await page.getByRole('tab', { name: 'Agents', exact: true }).click();
  await eventually(async () => {
    const agents = await hostCall(page, 'agent.list', { includeArchived: true }, workspaceId);
    return agents.filter((agent) => [leader.id, memberId].includes(agent.id)).every((agent) => agent.workload === 'working' && agent.activeRuns === 1) ? agents : null;
  }, 'Team workload');
  await page.screenshot({ path: path.join(output, 'team-workload.png') });
  writeFileSync(releaseFile, 'release\n');
  await eventually(async () => {
    const runs = await hostCall(page, 'run.list', { issueId: issue.id, limit: 20 }, workspaceId);
    return runs.length === 2 && runs.every((run) => run.status === 'completed') ? runs : null;
  }, 'leader and member completion');
  const activity = await hostCall(page, 'issue.activity', { issueId: issue.id }, workspaceId);
  if (!activity.some((entry) => entry.text === 'Member completed delegated work') || !activity.some((entry) => entry.text === 'Leader delegated synthetic work')) throw new Error('Delegated result comments are missing');
  if ((await hostCall(page, 'issue.get', { id: issue.id }, workspaceId)).status !== 'in_review') throw new Error('Issue did not enter In Review');
  const audit = activity.filter((entry) => entry.kind === 'squad.delegated');
  if (audit.length !== 1) throw new Error(`Squad delegation activity missing: ${JSON.stringify(audit)}`);

  await hostCall(page, 'agent.archive', { id: leader.id }, workspaceId);
  await page.getByLabel('Availability', { exact: true }).selectOption('archived');
  await page.locator('.multica-team-list-row').filter({ hasText: 'Leader' }).click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.getByLabel('Availability', { exact: true }).selectOption('active');
  await page.locator('.multica-team-list-row').filter({ hasText: 'Leader' }).waitFor();
  await page.getByRole('tab', { name: 'Squads', exact: true }).click();
  await page.locator('.multica-team-list-row').filter({ hasText: 'Delivery' }).waitFor();
  await page.screenshot({ path: path.join(output, 'team-final.png') });
  await stopServer();
  await startServer();
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-plugin button[aria-label="Team"]').click();
  await page.getByRole('tab', { name: 'Agents', exact: true }).click();
  await page.locator('.multica-team-list-row').filter({ hasText: 'Leader' }).waitFor();
  await page.locator('.multica-team-list-row').filter({ hasText: 'Member' }).waitFor();
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  writeFileSync(path.join(output, 'team-result.json'), `${JSON.stringify({ ok: true, checks: ['real-dsh', 'fake-runtime-probe', 'agent-create', 'squad-leader-delegation', 'independent-member-run', 'team-workload', 'archive-restore', 'restart-persistence'], errors }, null, 2)}\n`);
  console.log(`Multica real DSH Team E2E passed; evidence=${output}`);
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'team-failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'team-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  if (browser) await browser.close();
  await stopServer();
}
