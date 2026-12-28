#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { openDatabase } from '../src/host/db/database.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'chat-home-'));
const repository = path.join(home, 'fixture-repo');
mkdirSync(repository, { recursive: true });
const releaseFile = path.join(home, 'release-run');
const fakeLog = path.join(home, 'fake-claude-argv.jsonl');
const git = (...args) => {
  const result = spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8', shell: false });
  if (result.status !== 0) throw new Error(result.stderr);
};
git('init');
git('config', 'user.email', 'multica-test@example.invalid');
git('config', 'user.name', 'Multica Test');
writeFileSync(path.join(repository, 'tracked.txt'), 'base\n');
git('add', 'tracked.txt');
git('commit', '-m', 'Initial fixture');

const fixture = fileURLToPath(new URL('../test/fixtures/fake-claude-cli.ts', import.meta.url));
const fakeSource = readFileSync(fixture, 'utf8')
  .replace("import { existsSync, writeFileSync } from 'node:fs';", "import { appendFileSync, existsSync } from 'node:fs';")
  .replace('if (process.env.FAKE_CLAUDE_LOG) writeFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify(process.argv.slice(2)));',
    'if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify(process.argv.slice(2))}\\n`);');
const fakeSourceWithPaths = fakeSource
  .replaceAll('process.env.FAKE_CLAUDE_LOG', JSON.stringify(fakeLog))
  .replaceAll('process.env.FAKE_PROVIDER_RELEASE_FILE', JSON.stringify(releaseFile));
assert.match(fakeSourceWithPaths, /appendFileSync/, 'fake CLI logging fixture was transformed');
const fakeClaude = path.join(home, 'fake-claude.ts');
writeFileSync(fakeClaude, `#!${process.execPath}\n${fakeSourceWithPaths.replace(/^#!.*$/m, '')}`);
chmodSync(fakeClaude, 0o755);

const profileEnv = { ...process.env, DSH_HOME: home };
for (const args of [
  ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'],
  ['plugin', '--profile', 'multica-dev', 'add', root],
]) {
  const result = spawnSync(DSH, args, { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}`);
}
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Synthetic Chat E2E\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [claude]\n    providerPaths:\n      claude: ${JSON.stringify(fakeClaude)}\n    isolatedAutonomy: true\n    allowInPlace: false\n`);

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
  id,workspace_id,machine_id,machine_name,provider,executable_path,cli_version,status,capabilities_json,max_concurrent_tasks,created_at,updated_at
) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
  runtimeId, workspace.id, machineId, 'Local', 'claude', fakeClaude, 'fake-claude 1.0.0', 'online',
  JSON.stringify({ structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }), 4, now, now,
);
raw.prepare(`INSERT INTO agents (
  id,workspace_id,owner_member_id,name,instructions,runtime_id,workdir_mode,workdir_path,permission_mode,max_concurrent_tasks,created_at,updated_at
) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
  agentId, workspace.id, owner.id, 'Chat Builder', 'Answer the user.', runtimeId, 'worktree', repository, 'isolated-autonomous', 4, now, now,
);
await database.close();
writeFileSync(releaseFile, 'release');

let server = null;
let browser = null;
let serverUrl = '';
let serverErrors = '';
async function startServer() {
  serverErrors = '';
  const managed = spawnManagedProcess({
    executable: DSH,
    args: ['--profile', 'multica-dev', '--no-open', '--port', '0'],
    baseEnv: process.env,
    env: { DSH_HOME: home, FAKE_PROVIDER_RELEASE_FILE: releaseFile, FAKE_CLAUDE_LOG: fakeLog },
  });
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
  const current = server;
  server = null;
  await current.stop();
  await current.done;
}
let page = null;
async function hostCall(action, payload = {}, requestId = crypto.randomUUID()) {
  return page.evaluate(async ({ action, payload, workspaceId, requestId }) => {
    const response = await fetch('/api/multica', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId, requestId, payload }),
    });
    const body = await response.json();
    if (!response.ok || !body.ok) throw new Error(`${action} failed: HTTP ${response.status} ${JSON.stringify(body.error ?? body)}`);
    return body.result;
  }, { action, payload, workspaceId: workspace.id, requestId });
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitForRun(runId, predicate, description) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const run = await hostCall('run.get', { id: runId });
    if (predicate(run)) return run;
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${description}: ${runId}`);
}
const isTerminal = (run) => ['completed', 'failed', 'cancelled'].includes(run.status);
const argvLog = () => !existsSync(fakeLog) ? [] : readFileSync(fakeLog, 'utf8').trim().split('\n').filter(Boolean)
  .map((line) => JSON.parse(line)).filter((args) => args.includes('--include-partial-messages'));

const checks = [];
try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage();
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  const conversationId = crypto.randomUUID();

  const firstSend = await hostCall('chat.send', { agentId, conversationId, text: 'First direct question' });
  assert.equal(firstSend.status, 'queued');
  const first = await waitForRun(firstSend.runId, isTerminal, 'first chat completion');
  assert.equal(first.status, 'completed', first.error ?? 'first chat failed');
  const historyOne = await hostCall('chat.history', { conversationId, runLimit: 20 });
  assert.equal(historyOne.runs.length, 1);
  assert.equal(historyOne.runs[0].prompt, 'First direct question');
  assert.ok(historyOne.eventsByRun[firstSend.runId].events.some((item) => item.event.type === 'message'));
  checks.push('first-send-persisted-and-completed');

  const secondSend = await hostCall('chat.send', { agentId, conversationId, text: 'Second turn uses prior session' });
  const second = await waitForRun(secondSend.runId, isTerminal, 'second chat completion');
  assert.equal(second.status, 'completed');
  assert.equal(second.continuity, 'resumed');
  const secondArgs = argvLog()[1] ?? [];
  const resumeIndex = secondArgs.indexOf('--resume');
  assert.ok(resumeIndex >= 0, `second fake CLI argv has --resume: ${JSON.stringify(secondArgs)}`);
  assert.equal(secondArgs[resumeIndex + 1], first.providerSessionId);
  checks.push('second-turn-resume-at-claim');

  unlinkSync(releaseFile);
  const holdSend = await hostCall('chat.send', { agentId, conversationId, text: 'Hold current turn' });
  await waitForRun(holdSend.runId, (run) => run.status === 'running', 'hold run running');
  const cancelCandidate = await hostCall('chat.send', { agentId, conversationId, text: 'Cancel while queued' });
  const followUp = await hostCall('chat.send', { agentId, conversationId, text: 'Continue after hold' });
  assert.equal(cancelCandidate.status, 'queued');
  assert.equal(followUp.status, 'queued');
  await delay(300);
  assert.equal((await hostCall('run.get', { id: holdSend.runId })).status, 'running');
  assert.equal((await hostCall('run.get', { id: followUp.runId })).status, 'queued');

  const cancelled = await hostCall('run.cancel', { id: cancelCandidate.runId });
  assert.equal(cancelled.run.status, 'cancelled');
  assert.equal(argvLog().length, 3, 'only R1, R2 and hold H have spawned fake CLI processes; queued A never started');
  checks.push('queued-cancel-and-fifo-hold');

  writeFileSync(releaseFile, 'release');
  const holdFinal = await waitForRun(holdSend.runId, isTerminal, 'hold run completion');
  const followFinal = await waitForRun(followUp.runId, isTerminal, 'follow-up completion');
  assert.equal(holdFinal.status, 'completed');
  assert.equal(followFinal.status, 'completed');
  assert.equal(argvLog().length, 4, 'only hold H and follow-up B spawned after release, cancelled A still never executed');
  assert.equal((await hostCall('run.get', { id: cancelCandidate.runId })).status, 'cancelled');

  const threads = await hostCall('chat.threads', { agentId, limit: 20 });
  const thread = threads.threads.find((item) => item.conversationId === conversationId);
  assert.ok(thread);
  assert.equal(thread.runCount, 5);
  assert.equal(thread.lastStatus, 'completed');
  const finalHistory = await hostCall('chat.history', { conversationId, runLimit: 20 });
  assert.equal(finalHistory.runs.length, 5);
  assert.ok(finalHistory.runs.some((run) => run.id === cancelCandidate.runId && run.status === 'cancelled'));
  checks.push('threads-aggregate-and-follow-up-order');

  await stopServer();
  const verifyDb = openDatabase({ stateDir });
  const count = (table) => Number(verifyDb.prepare(`SELECT count(*) AS count FROM ${table}`).get().count);
  assert.equal(count('comments'), 0);
  assert.equal(count('issue_activities'), 0);
  assert.equal(count('inbox_items'), 0);
  assert.equal(count('issues'), 0);
  verifyDb.close();
  checks.push('no-issue-comment-activity-inbox-pollution');

  const evidence = { ok: true, conversationId, runIds: [firstSend.runId, secondSend.runId, holdSend.runId, cancelCandidate.runId, followUp.runId], checks, fakeCliInvocations: argvLog().length, evidenceDir: home };
  writeFileSync(path.join(output, 'chat-e2e-result.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Multica direct chat Host + fake CLI HTTP E2E passed (${checks.length} stages); evidence=${path.join(output, 'chat-e2e-result.json')}`);
} catch (cause) {
  writeFileSync(path.join(output, 'chat-e2e-failure.txt'), `${String(cause instanceof Error ? cause.stack : cause)}\n\n${serverErrors}`);
  throw cause;
} finally {
  if (browser) await browser.close();
  await stopServer();
}
