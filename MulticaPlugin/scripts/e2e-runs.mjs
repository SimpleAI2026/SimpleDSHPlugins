#!/usr/bin/env node
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMultica } from './e2e-helpers.mjs';
import { startHarness } from './visual-check.mjs';

let harness = null;
let baseUrl = process.env.DSH_WEB_URL;
if (!baseUrl) {
  harness = await startHarness();
  baseUrl = harness.serverUrl;
}
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const workspaceId = crypto.randomUUID();
const issueId = crypto.randomUUID();
const ownerId = crypto.randomUUID();
const runId = crypto.randomUUID();
const agentId = crypto.randomUUID();
const runtimeId = crypto.randomUUID();
const now = new Date().toISOString();
const issue = {
  id: issueId, workspaceId, number: 1, identifier: 'MUL-1', title: 'Review the agent execution', description: 'Synthetic visual fixture',
  status: 'in_progress', priority: 'high', assigneeType: 'agent', assigneeId: agentId, creatorType: 'member', creatorId: ownerId,
  parentIssueId: null, projectId: null, revision: 1, createdAt: now, updatedAt: now,
  position: 1, stage: null, labelIds: [], blockedCount: 0, blockedBy: [], subscriberIds: [ownerId], subIssueCount: 0, completedSubIssueCount: 0,
};
const run = {
  id: runId, workspaceId, issueId, agentId, runtimeId, status: 'running', attempt: 1, retryOf: null,
  providerSessionId: 'synthetic-session', failureReason: null, createdAt: now, updatedAt: now, completedAt: null,
  triggerType: 'assigned', workdirPath: '/synthetic/MUL-1', branch: 'multica/MUL-1/run', permissionMode: 'isolated-autonomous',
  continuity: 'new', output: null, error: null, usage: {}, revision: 2, startedAt: now,
};
const events = [
  { type: 'message', content: 'I found the export handler and will run its focused tests.', delta: false },
  { type: 'tool_use', callId: 'call-1', tool: 'Bash', input: { command: "bash -lc 'pnpm test -- export'" } },
  { type: 'tool_result', callId: 'call-1', tool: 'Bash', output: 'PASS synthetic export tests' },
].map((event, index) => ({
  id: crypto.randomUUID(), runId, sequence: index + 1, provider: 'claude', providerType: event.type,
  event, truncated: index === 2, omittedBytes: index === 2 ? 128 : 0,
  createdAt: new Date(Date.now() + index * 1000).toISOString(),
}));
const cancelCalls = [];

function respond(route, result) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
}

async function mockApi(route) {
  const { action, payload = {}, workspaceId: requestedWorkspace } = JSON.parse(route.request().postData() ?? '{}');
  if (requestedWorkspace && requestedWorkspace !== workspaceId) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'forbidden', message: 'Wrong workspace', retryable: false } }) });
  if (action === 'workspace.list') return respond(route, { workspaces: [{ id: workspaceId, name: 'Multica', slug: 'multica', description: null, issuePrefix: 'MUL', createdAt: now, updatedAt: now }], currentWorkspaceId: workspaceId, member: { id: ownerId, name: 'Local User', role: 'owner' } });
  if (action === 'issue.list') return respond(route, { items: [issue], total: 1, nextCursor: null });
  if (action === 'issue.get') return respond(route, issue);
  if (action === 'issue.activity' || action === 'attachment.list' || action === 'project.list' || action === 'label.list') return respond(route, []);
  if (action === 'assignee.list') return respond(route, [{ id: agentId, name: 'Builder', type: 'agent' }]);
  if (action === 'inbox.count') return respond(route, { unread: 0 });
  if (action === 'inbox.list') return respond(route, { items: [], total: 0, nextCursor: null });
  if (action === 'runtime.list') return respond(route, [{ id: runtimeId, workspaceId, machineId: 'synthetic-machine', machineName: 'Synthetic Mac', provider: 'claude', executablePath: '/fake/claude', cliVersion: '1.0.0', status: 'online', capabilities: { structuredEvents: true, resume: true, steering: true, modelCatalog: true, interrupt: true }, models: [], modelCatalog: { items: [] }, modelError: null, modelCatalogStatus: 'ready', queuedRuns: 0, activeRuns: 1, workload: 'working' }]);
  if (action === 'squad.list' || action === 'member.list') return respond(route, []);
  if (action === 'chat.threads') return respond(route, { threads: [] });
  if (action === 'chat.history') return respond(route, { conversationId: payload.conversationId, runs: [], eventsByRun: {} });
  if (action === 'run.list') return respond(route, [run]);
  if (action === 'run.events') return respond(route, events.filter((event) => event.sequence > Number(payload.afterSequence ?? 0)));
  if (action === 'events.pull') return respond(route, { events: [], nextSeq: 0, reset: false, hasMore: false });
  if (action === 'run.cancel') { cancelCalls.push(payload); return respond(route, { run, unchanged: false }); }
  return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'unknown_action', message: action, retryable: false } }) });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.route('**/api/multica', mockApi);
await page.addInitScript(() => {
  window.localStorage.setItem('multica.locale.v1', 'en');
  window.localStorage.setItem('multica.area.v1', 'issues');
});
const cdp = await page.context().newCDPSession(page);
const screenshots = [];
const layouts = [];
try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-issue-link').click();
  await page.locator('.multica-run-open').click();
  await page.locator('.multica-transcript').waitFor();
  await page.locator('.multica-transcript-row').filter({ hasText: 'Bash' }).locator('button').click();
  await page.getByText('Truncated · 128 bytes omitted', { exact: true }).waitFor();
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 720 : 900 });
    const layout = await page.evaluate(() => {
      const modal = document.querySelector('.multica-modal')?.getBoundingClientRect();
      const footer = document.querySelector('.multica-modal-footer')?.getBoundingClientRect();
      return {
        viewport: window.innerWidth,
        height: window.innerHeight,
        document: document.documentElement.scrollWidth,
        dialogs: document.querySelectorAll('.multica-modal').length,
        headers: document.querySelectorAll('.multica-modal-header').length,
        modal: modal ? { top: modal.top, bottom: modal.bottom } : null,
        footer: footer ? { top: footer.top, bottom: footer.bottom } : null,
      };
    });
    layouts.push({ width, ...layout });
    if (layout.document > layout.viewport + 1) throw new Error(`Horizontal overflow at ${width}: ${JSON.stringify(layout)}`);
    if (layout.dialogs !== 1 || layout.headers !== 1 || !layout.footer || layout.footer.bottom > layout.height + 1) throw new Error(`Invalid modal layout at ${width}: ${JSON.stringify(layout)}`);
    const screenshot = `run-transcript-${width}.png`;
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await page.screenshot({ path: path.join(output, screenshot) });
    screenshots.push(screenshot);
  }
  await page.locator('.multica-modal-footer').getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.multica-transcript').waitFor({ state: 'detached' });
  if (cancelCalls.length !== 0) throw new Error('Closing the transcript cancelled the Run');
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  writeFileSync(path.join(output, 'runs-result.json'), `${JSON.stringify({ ok: true, screenshots, layouts, checks: ['execution-log', 'tool-details', 'truncation', '1280', '375', 'close-does-not-cancel'], errors }, null, 2)}\n`);
  console.log(`Multica Run UI E2E passed; evidence=${output}`);
} catch (cause) {
  await page.screenshot({ path: path.join(output, 'runs-failure.png'), fullPage: true }).catch(() => {});
  writeFileSync(path.join(output, 'runs-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  await browser.close();
  if (harness) await harness.stop();
}
