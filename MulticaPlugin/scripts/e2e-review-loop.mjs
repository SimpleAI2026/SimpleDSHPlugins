#!/usr/bin/env node
/**
 * Real DSH Web + Chrome with a fake Claude CLI: deliver, read the changes, leave a line note, get a second
 * delivery in the same worktree and session, then approve. No real model is called.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { installPluginBundle, openMultica } from './e2e-helpers.mjs';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const output = path.join(root, '.cache/e2e/review');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'home-'));

const repository = path.join(home, 'fixture-repo');
mkdirSync(repository);
const git = (cwd, ...args) => {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', shell: false });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
};
git(repository, 'init');
git(repository, 'config', 'user.email', 'multica-test@example.invalid');
git(repository, 'config', 'user.name', 'Multica Test');
writeFileSync(path.join(repository, 'export.txt'), 'header\n');
git(repository, 'add', '.');
git(repository, 'commit', '-m', 'Initial fixture');
const headBefore = git(repository, 'rev-parse', 'HEAD').trim();

// The fake edits its working directory on every prompt and records what it was asked and how it was started.
const invocations = path.join(home, 'invocations.jsonl');
const fixture = readFileSync(fileURLToPath(new URL('../test/fixtures/fake-claude-cli.ts', import.meta.url)), 'utf8');
const marker = "  if (frame.type !== 'user') return;\n";
if (!fixture.includes(marker)) throw new Error('fake Claude fixture changed');
const fakeClaude = path.join(home, 'fake-claude.ts');
writeFileSync(fakeClaude, `#!${process.execPath}\n${fixture.replace(/^#!.*\n/, '').replace(marker, `${marker}  {
    const round = (existsSync('export.txt') ? readFileSync('export.txt', 'utf8').match(/round/g)?.length ?? 0 : 0) + 1;
    appendFileSync('export.txt', 'round ' + round + '\\n');
    writeFileSync('notes-' + round + '.md', '# Round ' + round + '\\n');
    appendFileSync(${JSON.stringify(invocations)}, JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(2), prompt: frame.message?.content?.[0]?.text }) + '\\n');
  }
`).replace("import { existsSync, writeFileSync } from 'node:fs';", "import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';")}`);
chmodSync(fakeClaude, 0o755);

const profileEnv = { ...process.env, DSH_HOME: home };
const dumped = spawnSync(DSH, ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'], { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
if (dumped.status !== 0) throw new Error(dumped.stderr);
installPluginBundle({ dsh: DSH, profile: 'multica-dev', bundle: root, env: profileEnv, cwd: root, version: manifest.version });
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic review loop E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n`);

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

let server = null;
let serverErrors = '';
async function startServer() {
  const managed = spawnManagedProcess({ executable: DSH, args: ['--profile', 'multica-dev', '--no-open', '--port', '0'], baseEnv: process.env, env: { DSH_HOME: home } });
  managed.child.stderr.setEncoding('utf8');
  managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
  managed.child.stdout.setEncoding('utf8');
  const url = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 30000);
    managed.child.stdout.on('data', (chunk) => {
      text += chunk;
      const match = text.match(/dsh web: (http\S+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    void managed.done.then(() => { clearTimeout(timer); reject(new Error(`DSH exited before startup: ${serverErrors}`)); });
  });
  server = managed;
  return url;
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

async function until(check, label) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out: ${label}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** DSH's own sidebar covers the plugin at phone widths, so it is closed while measuring. */
async function setWidth(page, width, height) {
  await page.setViewportSize({ width, height });
  if (width >= 600) return;
  const fills = () => page.evaluate(() => {
    const box = document.querySelector('section.multica-plugin').getBoundingClientRect();
    return box.left >= -1 && box.right <= window.innerWidth + 1 && box.width >= window.innerWidth - 64;
  });
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (!await fills()) await page.getByRole('button', { name: /^(打开|收起)侧边栏$/ }).first().click();
  await until(fills, 'plugin takes the narrow viewport');
}

const overflows = (page) => page.evaluate(() => {
  const plugin = document.querySelector('.multica-plugin:not(.multica-modal-backdrop)');
  const modal = document.querySelector('.multica-modal');
  return { page: document.documentElement.scrollWidth > window.innerWidth + 1, plugin: plugin ? plugin.scrollWidth > plugin.clientWidth + 1 : false, modal: modal ? modal.scrollWidth > modal.clientWidth + 1 : false };
});

let browser;
let page;
try {
  const url = await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-language-select').selectOption('en');

  const project = await hostCall(page, 'project.create', { name: 'Fixture project', localRoot: repository });
  const created = await hostCall(page, 'issue.create', { title: 'Export CSV', description: 'Quote commas.', assigneeType: 'agent', assigneeId: agentId, projectId: project.id });
  const issueId = created.issue.id;
  const issue = () => hostCall(page, 'issue.get', { id: issueId });
  const runs = () => hostCall(page, 'run.list', { issueId });
  await until(async () => (await issue()).status === 'in_review', 'first delivery');
  const [first] = await runs();
  // The list follows the event poll without a reload.
  await page.locator(`[data-issue-id="${issueId}"] .multica-latest-run`, { hasText: 'Completed' }).waitFor({ timeout: 10000 });

  await page.locator('.multica-issue-link', { hasText: 'Export CSV' }).click();
  const panel = page.locator('.multica-review');
  await panel.locator('.multica-review-changes', { hasText: '2 files, +2 −0' }).waitFor();
  assert(await page.locator('.multica-issue-detail .multica-btn-primary').count() === 1, 'the review panel must hold the only primary action');
  await page.screenshot({ path: path.join(output, 'review-panel-1280.png') });

  await panel.getByRole('button', { name: 'View changes', exact: true }).click();
  const changes = page.locator('.multica-changes');
  await changes.locator('.multica-changes-files button', { hasText: 'export.txt' }).click();
  await changes.locator('.multica-diff-code', { hasText: 'round 1' }).waitFor();
  await changes.getByRole('button', { name: 'Add a note on line 2', exact: true }).click();
  await changes.locator('.multica-diff-note textarea').fill('Say which round this is.');
  await changes.getByRole('button', { name: 'Save note', exact: true }).click();
  await page.screenshot({ path: path.join(output, 'changes-1280.png') });

  await setWidth(page, 375, 800);
  await page.screenshot({ path: path.join(output, 'changes-375.png') });
  const narrow = await overflows(page);
  assert(!narrow.page && !narrow.modal, `changes dialog overflows at 375px: ${JSON.stringify(narrow)}`);
  await changes.getByRole('button', { name: 'Back to files', exact: true }).click();
  assert(await changes.locator('.multica-changes-files').isVisible() && !await changes.locator('.multica-changes-diff').isVisible(), 'narrow layout must show one step at a time');
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.locator('.multica-modal-footer').getByRole('button', { name: 'Request changes · notes: 1', exact: true }).click();
  await page.getByRole('textbox', { name: 'Feedback', exact: true }).fill('Add one more row.');
  await page.screenshot({ path: path.join(output, 'request-1280.png') });
  await page.getByRole('button', { name: 'Submit changes request', exact: true }).click();

  await until(async () => (await runs()).length === 2 && (await runs())[0].status === 'completed' && (await issue()).status === 'in_review', 'second delivery');
  const [second] = await runs();
  assert(second.triggerType === 'review' && second.retryOf === first.id, 'the second run must follow the reviewed one');
  assert(second.workdirPath === first.workdirPath && second.branch === first.branch, 'the second run must reuse the worktree and branch');
  const [, again] = readFileSync(invocations, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert(again.argv.includes('--resume') && again.argv.includes('claude-session-1'), 'the second run must resume the session');
  assert(again.prompt.includes('Add one more row.') && again.prompt.includes('export.txt:2') && again.prompt.includes('> round 1'), `prompt lacks the review: ${again.prompt}`);
  assert(readFileSync(path.join(second.workdirPath, 'export.txt'), 'utf8') === 'header\nround 1\nround 2\n', 'both rounds must be in the same file');

  await panel.locator('.multica-review-changes', { hasText: '3 files, +4 −0' }).waitFor();
  await setWidth(page, 375, 800);
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(output, 'review-panel-375.png') });
  const panelNarrow = await overflows(page);
  assert(!panelNarrow.page && !panelNarrow.plugin, `review panel overflows at 375px: ${JSON.stringify(panelNarrow)}`);
  await page.setViewportSize({ width: 1280, height: 900 });

  await panel.getByRole('button', { name: 'Approve', exact: true }).click();
  await until(async () => (await issue()).status === 'done', 'approved');
  assert(git(repository, 'rev-parse', 'HEAD').trim() === headBefore && git(repository, 'status', '--porcelain') === '', 'approving must not touch the source repository');
  assert(existsSync(second.workdirPath), 'approving must keep the worktree');
  assert(!errors.length, `Browser errors: ${errors.join('\n')}`);

  writeFileSync(path.join(output, 'result.json'), `${JSON.stringify({ ok: true, checks: ['delivery', 'changes', 'line-note', 'same-worktree-and-session', 'second-delivery', 'approve-without-merge', 'narrow-375'] }, null, 2)}\n`);
  console.log(`Multica real DSH review loop E2E passed; evidence=${output}`);
} catch (cause) {
  if (page) await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {});
  writeFileSync(path.join(output, 'failure.txt'), `${cause instanceof Error ? cause.stack : cause}\n${serverErrors}`);
  throw cause;
} finally {
  if (browser) await browser.close();
  if (server) { await server.stop(); await server.done; }
  rmSync(home, { recursive: true, force: true });
}
