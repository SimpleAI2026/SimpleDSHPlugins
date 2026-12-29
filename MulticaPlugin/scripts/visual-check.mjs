#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { buildArtifacts } from './build.mjs';
import { dismissOnboarding, dismissPreviewNotice, installPluginBundle, openMultica } from './e2e-helpers.mjs';
import { interactionChecks } from './visual-interactions.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputRoot = path.join(root, '.cache/e2e/visual');
const VISUAL_KINDS = ['issues', 'inbox', 'inbox-modal', 'team', 'team-runtimes', 'team-squads', 'team-members', 'team-agent-modal', 'team-nested-confirm', 'team-squad-modal', 'team-squad-popover', 'run', 'workspace-modal'];

function fixtureState() {
  const now = new Date().toISOString();
  const workspaceId = crypto.randomUUID();
  const ownerId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const runtimeId = crypto.randomUUID();
  const issue = {
    id: crypto.randomUUID(), workspaceId, number: 148, identifier: 'MUL-148',
    title: 'Add CSV export to invoices table with a sufficiently descriptive title 包含中文长标题',
    description: 'Customers need a reliable export with quoted commas.\n\n包含一段中文描述用于检查中英文混排与 Markdown。',
    status: 'in_progress', priority: 'high', assigneeType: 'agent', assigneeId: agentId,
    creatorType: 'member', creatorId: ownerId, parentIssueId: null, projectId: null, revision: 3, createdAt: now, updatedAt: now,
    position: 1, stage: null, labelIds: [], blockedCount: 0, blockedBy: [], subscriberIds: [ownerId], subIssueCount: 0, completedSubIssueCount: 0,
  };
  const issue2 = { ...issue, id: crypto.randomUUID(), number: 149, identifier: 'MUL-149', title: 'Second fixture task', description: 'A separate description for the second fixture task.', status: 'todo', position: 2 };
  const inbox = [inboxItem(issue, now), { ...inboxItem(issue2, now), id: crypto.randomUUID(), type: 'mentioned', title: issue2.title, read: true }];
  const run = {
    id: crypto.randomUUID(), workspaceId, issueId: issue.id, agentId, runtimeId, status: 'running', attempt: 2, retryOf: null,
    providerSessionId: 'visual-session-123', failureReason: null, createdAt: now, updatedAt: now, completedAt: null,
    triggerType: 'assigned', workdirPath: '/synthetic/MUL-148', branch: 'multica/MUL-148/run', permissionMode: 'isolated-autonomous',
    continuity: 'new', output: null, error: null, usage: {}, revision: 2, startedAt: now,
    model: 'sonnet-test', reasoningEffort: null, effectiveModel: 'sonnet-test', modelSnapshotSource: 'agent',
  };
  const runtimes = [
    runtime('claude', 'Claude Code', true), runtime('codex', 'Codex', true), runtime('kimi', 'Kimi', false), runtime('dsh', 'DeepSeek Harness', false), runtime('antigravity', 'Antigravity', false),
  ].map((item, index) => ({ ...item, id: index === 0 ? runtimeId : item.id }));
  const agents = [
    { id: agentId, workspaceId, name: 'Builder with a very long agent name 很长的智能体名称', description: 'A long description for checking wrapping in forms and details 用于检查表单和长标题换行', instructions: 'Complete export tasks.', runtimeId, model: 'sonnet-test', reasoningEffort: null, customArgs: [], maxConcurrentTasks: 2, workdirMode: 'worktree', workdirPath: null, permissionMode: 'isolated-autonomous', archivedAt: null, runtimeStatus: 'online', workload: 'working', queuedRuns: 1, activeRuns: 1, environment: { configured: false, keys: [], persistent: true } },
    { id: crypto.randomUUID(), workspaceId, name: 'Reviewer', description: 'Review tasks.', instructions: 'Review and test.', runtimeId, model: 'sonnet-test', reasoningEffort: 'high', customArgs: [], maxConcurrentTasks: 2, workdirMode: 'worktree', workdirPath: null, permissionMode: 'default', archivedAt: null, runtimeStatus: 'online', workload: 'idle', queuedRuns: 0, activeRuns: 0, environment: { configured: false, keys: [], persistent: true } },
    { id: crypto.randomUUID(), workspaceId, name: 'Debugger', description: 'Debug tasks.', instructions: 'Inspect failures.', runtimeId, model: 'sonnet-test', reasoningEffort: null, customArgs: [], maxConcurrentTasks: 1, workdirMode: 'worktree', workdirPath: null, permissionMode: 'default', archivedAt: null, runtimeStatus: 'online', workload: 'idle', queuedRuns: 0, activeRuns: 0, environment: { configured: false, keys: [], persistent: true } },
  ];
  const squads = [{ id: crypto.randomUUID(), workspaceId, name: 'Delivery squad', leaderAgentId: agentId, memberIds: agents.map((agent) => agent.id), members: agents.map((agent) => ({ id: agent.id, name: agent.name, archivedAt: null, runtimeStatus: 'online', leader: agent.id === agentId })), archivedAt: null, leaderAvailable: true, leaderUnavailableReason: null }];
  const events = [
    { type: 'message', content: 'Inspecting the export handler.', delta: false },
    { type: 'tool_use', callId: 'visual-call', tool: 'Bash', input: { command: 'pnpm test -- export' } },
    { type: 'tool_result', callId: 'visual-call', tool: 'Bash', output: 'PASS visual export tests' },
  ].map((event, index) => ({ id: crypto.randomUUID(), runId: run.id, sequence: index + 1, provider: 'claude', providerType: event.type, event, truncated: index === 2, omittedBytes: index === 2 ? 128 : 0, createdAt: now }));
  issue.latestRun = { id: run.id, status: run.status, createdAt: run.createdAt, updatedAt: run.updatedAt };
  issue2.latestRun = null;
  return { workspaceId, ownerId, agentId, runtimeId, issue, issues: [issue, issue2], inbox, run, runs: [run], runtimes, agents, squads, events, chatRuns: [], chatEventsByRun: {}, chatSendRequests: [], agentCreatePayloads: [] };
}

function inboxItem(issue, now) {
  return { id: crypto.randomUUID(), issueId: issue.id, identifier: issue.identifier, title: issue.title, body: 'Review the CSV export and check quoted commas.', type: 'new_comment', severity: 'action_required', actorType: 'agent', actorId: null, read: false, archived: false, issueStatus: issue.status, issuePriority: issue.priority, commentId: null, createdAt: now, updateCount: 1, unreadCount: 1, snoozedUntil: null, updates: 0 };
}

function runtime(provider, label, online) {
  const id = crypto.randomUUID();
  return { id, workspaceId: '', machineId: 'visual-machine', machineName: 'Visual Mac', provider, executablePath: online ? `/fake/${provider}` : null, cliVersion: online ? '1.0.0' : null, status: online ? 'online' : 'unavailable', capabilities: { structuredEvents: online, resume: online, steering: online, modelCatalog: online, interrupt: online }, models: online ? [`${provider}-model-1`, `${provider}-model-2`] : [], modelCatalog: { items: online ? [{ id: `${provider}-model-1`, label: `${label} Model 1`, isDefault: true, efforts: [] }, { id: `${provider}-model-2`, label: `${label} Model 2`, isDefault: false, efforts: [] }] : [] }, modelError: null, modelCatalogStatus: online ? 'ready' : 'unavailable', queuedRuns: 1, activeRuns: online ? 1 : 0, workload: online ? 'working' : 'idle' };
}

function respond(route, result) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
}

function reject(route, status, code, message, options = {}) {
  return route.fulfill({ status, json: { ok: false, error: { code, message, retryable: false, ...options } } });
}

function emitOutbox(state, type, entityId, entityVersion) {
  const outbox = state.outbox ?? (state.outbox = []);
  const maxExisting = outbox.reduce((max, event) => Math.max(max, Number(event.seq) || 0), 0);
  const seq = Math.max(state.outboxSeq ?? 0, maxExisting) + 1;
  state.outboxSeq = seq;
  outbox.push({ seq, workspaceId: state.workspaceId, type, entityId, entityVersion: entityVersion ?? null, occurredAt: new Date().toISOString(), payload: {} });
}

async function mockApi(state) {
  const alternateWorkspaceId = crypto.randomUUID();
  state.currentWorkspaceId = state.workspaceId;
  return async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}');
    const { action, payload = {} } = body;
    // A fixture may answer an action itself; it applies from the first request of the page.
    const answer = state.respond?.(action, payload);
    if (answer !== undefined) return respond(route, answer);
    switch (action) {
      case 'workspace.list': return respond(route, { workspaces: [
        { id: state.workspaceId, name: 'default', slug: 'multica', description: null, issuePrefix: 'MUL', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        { id: alternateWorkspaceId, name: 'Beta', slug: 'beta', description: null, issuePrefix: 'MUL', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ], currentWorkspaceId: state.currentWorkspaceId, member: { id: state.ownerId, name: 'Local User', role: 'owner' }, locale: 'followDSH' });
      case 'workspace.switch': {
        state.currentWorkspaceId = body.workspaceId;
        return respond(route, { id: body.workspaceId });
      }
      case 'inbox.count': return respond(route, { unread: state.inbox.filter((item) => !item.read && !item.archived && !item.snoozedUntil).length });
      case 'inbox.list': return respond(route, { items: state.inbox, total: state.inbox.length, nextCursor: null });
      case 'inbox.read': { const item = state.inbox.find((entry) => entry.id === payload.id); if (item) item.read = true; return respond(route, { changed: 1 }); }
      case 'inbox.unread': { const item = state.inbox.find((entry) => entry.id === payload.id); if (item) item.read = false; return respond(route, { changed: 1 }); }
      case 'inbox.archive': { const item = state.inbox.find((entry) => entry.id === payload.id); if (item) item.archived = true; return respond(route, { changed: 1 }); }
      case 'inbox.restore': { const item = state.inbox.find((entry) => entry.id === payload.id); if (item) item.archived = false; return respond(route, { changed: 1 }); }
      case 'issue.list': {
        const source = payload.parentId ? (state.childIssues ?? []) : state.issues;
        const items = payload.parentId ? source.filter((item) => item.parentIssueId === payload.parentId) : source;
        return respond(route, { items, total: items.length, nextCursor: null });
      }
      case 'workspace.create': {
        if (state.workspaceCreateFailures > 0) {
          state.workspaceCreateFailures -= 1;
          return reject(route, 409, 'workspace_slug_conflict', 'Workspace slug already exists', { field: 'name' });
        }
        const now = new Date().toISOString();
        return respond(route, { id: crypto.randomUUID(), name: payload.name, slug: String(payload.name).toLowerCase().replaceAll(/[^a-z0-9]+/g, '-'), description: null, issuePrefix: 'MUL', createdAt: now, updatedAt: now });
      }
      case 'issue.get': {
        const item = state.issues.find((entry) => entry.id === payload.id);
        return item ? respond(route, item) : reject(route, 404, 'issue_not_found', 'The requested resource was not found');
      }
      case 'issue.update': {
        const { id, expectedRevision, ...patch } = payload;
        const item = state.issues.find((entry) => entry.id === id);
        if (!item) return reject(route, 404, 'issue_not_found', 'The requested resource was not found');
        if (!Number.isInteger(expectedRevision) || expectedRevision < 0) return reject(route, 400, 'invalid_payload', 'Invalid action payload');
        if (expectedRevision !== item.revision) return reject(route, 409, 'revision_conflict', 'The resource changed; refresh and retry', { retryable: true, revision: item.revision });
        Object.assign(item, patch, { revision: item.revision + 1, updatedAt: new Date().toISOString() });
        return respond(route, { issue: item, runOutcome: null });
      }
      case 'issue.activity': return respond(route, [{ id: crypto.randomUUID(), kind: 'comment', createdAt: new Date().toISOString(), text: 'Please check quoted commas.', actorType: 'member', actorId: state.ownerId }]);
      case 'attachment.list': case 'project.list': case 'label.list': return respond(route, []);
      case 'squad.list': return respond(route, state.squads);
      case 'events.pull': {
        const events = (state.outbox ?? []).filter((event) => event.seq > payload.afterSeq);
        return respond(route, { events, nextSeq: events.at(-1)?.seq ?? payload.afterSeq, reset: false, hasMore: false, pollMs: 200, hiddenPollMs: 1000 });
      }
      case 'assignee.list': return respond(route, [{ id: state.agentId, name: 'Builder', type: 'agent' }]);
      case 'run.list': return respond(route, payload.agentId ? state.runs.filter((item) => item.agentId === payload.agentId) : payload.issueId ? state.runs.filter((item) => item.issueId === payload.issueId) : state.runs);
      case 'run.get': {
        const target = [...(state.chatRuns ?? []), ...state.runs].find((item) => item.id === (payload.id ?? payload.runId));
        return target ? respond(route, target) : reject(route, 404, 'run_not_found', 'Run not found');
      }
      case 'run.events': {
        const source = state.chatEventsByRun?.[payload.runId] ?? state.events.filter((event) => !payload.runId || event.runId === payload.runId);
        const limit = Math.min(Math.max(1, Number(payload.limit ?? 500)), 500);
        const events = source.filter((event) => event.sequence > Number(payload.afterSequence ?? 0)).sort((a, b) => a.sequence - b.sequence).slice(0, limit);
        return respond(route, events);
      }
      case 'run.cancel': {
        const target = [...(state.chatRuns ?? []), ...state.runs].find((item) => item.id === payload.id);
        if (!target) return reject(route, 404, 'run_not_found', 'Run not found');
        if (['completed', 'failed', 'cancelled'].includes(target.status)) return respond(route, { run: target, unchanged: true });
        target.status = 'cancelled';
        target.completedAt = new Date().toISOString();
        target.updatedAt = target.completedAt;
        target.revision = (target.revision ?? 1) + 1;
        emitOutbox(state, 'run.cancelled', target.id, target.revision);
        return respond(route, { run: target, unchanged: false });
      }
      case 'chat.threads': {
        const limit = Math.min(50, Math.max(1, Number(payload.limit ?? 20)));
        const filtered = (state.chatRuns ?? []).filter((run) => run.triggerId && (!payload.agentId || run.agentId === payload.agentId) && (!payload.runtimeId || run.runtimeId === payload.runtimeId));
        const groups = new Map();
        for (const run of filtered) groups.set(run.triggerId, [...(groups.get(run.triggerId) ?? []), run]);
        const threads = [...groups.entries()].map(([conversationId, runs]) => {
          const ordered = [...runs].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
          const last = ordered.at(-1);
          return {
            conversationId,
            agentId: last.agentId,
            runtimeId: last.runtimeId,
            title: ordered[0].prompt.replace(/\s+/g, ' ').trim().slice(0, 40),
            createdAt: ordered[0].createdAt,
            updatedAt: ordered.map((run) => run.updatedAt).sort().at(-1),
            runCount: ordered.length,
            lastStatus: last.status,
          };
        }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.conversationId.localeCompare(a.conversationId)).slice(0, limit);
        return respond(route, { threads });
      }
      case 'chat.history': {
        const runLimit = Math.min(100, Math.max(1, Number(payload.runLimit ?? 50)));
        const ordered = (state.chatRuns ?? []).filter((run) => run.triggerId === payload.conversationId)
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        const runs = ordered.slice(-runLimit);
        const eventsByRun = {};
        for (const run of runs) {
          const all = [...(state.chatEventsByRun?.[run.id] ?? [])].sort((a, b) => a.sequence - b.sequence);
          eventsByRun[run.id] = { events: all.slice(-500), omittedEvents: Math.max(0, all.length - 500) };
        }
        return respond(route, { conversationId: payload.conversationId, runs, eventsByRun });
      }
      case 'chat.send': {
        const chatRuns = state.chatRuns ?? (state.chatRuns = []);
        const byRun = state.chatEventsByRun ?? (state.chatEventsByRun = {});
        const sends = state.chatSendRequests ?? (state.chatSendRequests = []);
        sends.push({ agentId: payload.agentId, conversationId: payload.conversationId, text: payload.text, requestId: body.requestId, inPlaceAuthorized: payload.inPlaceAuthorized === true, authorized: payload.authorized === true });
        if (state.chatPermissionReason && !payload.authorized) return respond(route, { status: 'blocked', reason: state.chatPermissionReason });
        const agent = state.agents.find((item) => item.id === payload.agentId);
        const now = new Date().toISOString();
        const runId = crypto.randomUUID();
        const run = {
          ...state.run,
          id: runId, workspaceId: state.workspaceId, issueId: null, agentId: payload.agentId, runtimeId: agent?.runtimeId ?? state.runtimeId,
          status: 'queued', attempt: 1, retryOf: null, providerSessionId: `chat-${runId.slice(0, 8)}`, failureReason: null,
          createdAt: now, updatedAt: now, completedAt: null, startedAt: null, triggerType: 'chat', triggerId: payload.conversationId,
          prompt: String(payload.text ?? ''), output: null, error: null, continuity: 'new', revision: 1,
        };
        chatRuns.push(run);
        byRun[runId] = [];
        emitOutbox(state, 'run.queued', runId, run.revision);
        const fullReply = `Mock reply to: ${run.prompt}`;
        const splitAt = Math.max(1, Math.ceil(fullReply.length / 2));
        const pushEvent = (event) => {
          const list = byRun[runId];
          list.push({ id: crypto.randomUUID(), runId, sequence: list.length + 1, provider: 'claude', providerType: event.type, event, truncated: false, omittedBytes: 0, createdAt: new Date().toISOString() });
        };
        const later = (delay, action) => {
          const timer = setTimeout(() => {
            if (run.status === 'cancelled') return;
            action();
          }, delay);
          timer.unref?.();
        };
        later(50, () => {
          run.status = 'running';
          run.startedAt = new Date().toISOString();
          run.updatedAt = run.startedAt;
          run.revision += 1;
          pushEvent({ type: 'message', content: fullReply.slice(0, splitAt), delta: true });
          emitOutbox(state, 'run.event', runId, run.revision);
        });
        later(110, () => {
          pushEvent({ type: 'message', content: fullReply.slice(splitAt), delta: true });
          emitOutbox(state, 'run.event', runId, run.revision);
        });
        later(170, () => {
          pushEvent({ type: 'message', content: fullReply, delta: false });
          run.output = fullReply;
          emitOutbox(state, 'run.event', runId, run.revision);
        });
        later(220, () => {
          run.status = 'completed';
          run.completedAt = new Date().toISOString();
          run.updatedAt = run.completedAt;
          run.revision += 1;
          emitOutbox(state, 'run.completed', runId, run.revision);
        });
        return respond(route, { status: 'queued', runId, run: { id: runId, status: run.status, createdAt: run.createdAt, updatedAt: run.updatedAt } });
      }
      case 'agent.list': return respond(route, state.agents);
      case 'agent.create': {
        const creates = state.agentCreatePayloads ?? (state.agentCreatePayloads = []);
        creates.push(payload);
        const now = new Date().toISOString();
        const created = {
          ...state.agents[1],
          id: crypto.randomUUID(), name: String(payload.name ?? ''), description: payload.description ?? '', instructions: payload.instructions ?? '',
          runtimeId: payload.runtimeId ?? null, model: payload.model ?? null, reasoningEffort: payload.reasoningEffort ?? null,
          customArgs: Array.isArray(payload.customArgs) ? payload.customArgs : [], maxConcurrentTasks: payload.maxConcurrentTasks ?? 2,
          workdirMode: payload.workdirMode ?? 'worktree', workdirPath: payload.workdirPath ?? null, permissionMode: payload.permissionMode ?? 'default',
          archivedAt: null, workload: 'idle', queuedRuns: 0, activeRuns: 0, createdAt: now, updatedAt: now,
        };
        state.agents.push(created);
        return respond(route, { agent: created, blockedArgs: [] });
      }
      case 'agent.update': {
        const target = state.agents.find((item) => item.id === payload.id);
        if (!target) return reject(route, 404, 'agent_not_found', 'Agent not found');
        const { id, ...patch } = payload;
        Object.assign(target, patch, { updatedAt: new Date().toISOString() });
        return respond(route, { agent: target, blockedArgs: [] });
      }
      case 'agent.archive': {
        const agent = state.agents.find((item) => item.id === payload.id);
        if (!agent) return reject(route, 404, 'agent_not_found', 'Agent not found');
        if (state.agentArchiveFailures > 0) {
          state.agentArchiveFailures -= 1;
          return reject(route, 409, 'agent_archive_conflict', 'Archive failed in fixture', { retryable: true });
        }
        agent.archivedAt = new Date().toISOString();
        return respond(route, { agent, cancelledRuns: 0, unchanged: false });
      }
      case 'agent.restore': {
        const agent = state.agents.find((item) => item.id === payload.id);
        if (!agent) return reject(route, 404, 'agent_not_found', 'Agent not found');
        agent.archivedAt = null;
        return respond(route, { agent, unchanged: false });
      }
      case 'runtime.list': {
        state.runtimeRequests = (state.runtimeRequests ?? 0) + 1;
        const mode = await state.runtimeGate?.promise;
        return mode === 'reject'
          ? reject(route, 503, 'host_unavailable', 'Fixture runtime query failed', { retryable: true })
          : respond(route, state.runtimes);
      }
      case 'member.list': return respond(route, state.members ?? [{ id: state.ownerId, workspaceId: state.workspaceId, userId: state.ownerId, role: 'owner', name: 'Local User', local: true }]);
      default: return respond(route, {});
    }
  };
}

async function openPageFor(browser, serverUrl, kind, theme, language, setupFixture) {
  const state = fixtureState();
  for (const item of state.runtimes) item.workspaceId = state.workspaceId;
  setupFixture?.(state);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const origin = new URL(serverUrl).origin;
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  page.on('pageerror', (error) => {
    (state.pageErrors ??= []).push(error.message);
    console.error(`Visual client error ${kind}/${theme}/${language}: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      if (/slot entry crashed|(?:Type|Reference|Syntax)Error:/.test(message.text())) (state.pageErrors ??= []).push(message.text().split('\n')[0]);
      console.error(`Visual console error ${kind}/${theme}/${language}: ${message.text()}`);
    }
  });
  await page.route('**/api/multica', await mockApi(state));
  await page.addInitScript((lang) => { window.localStorage.setItem('multica.locale.v1', lang); }, language);
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  const sidebarToggle = page.getByRole('button', { name: /^(打开|收起)侧边栏$/ }).first();
  const needsSidebarToggle = await sidebarToggle.count() && await page.evaluate(() => {
    const root = document.querySelector('section.multica-plugin')?.getBoundingClientRect();
    return root && (root.left < -1 || root.right > window.innerWidth + 1 || root.width < window.innerWidth - 64);
  });
  if (needsSidebarToggle) {
    await sidebarToggle.click();
    const rootVisible = await page.locator('section.multica-plugin').waitFor({ state: 'visible', timeout: 1000 }).then(() => true).catch(() => false);
    if (!rootVisible) {
      await sidebarToggle.click();
      const restored = await page.locator('section.multica-plugin').waitFor({ state: 'visible', timeout: 1000 }).then(() => true).catch(() => false);
      if (!restored) await openMultica(page);
    }
    await page.waitForFunction(() => {
      const root = document.querySelector('section.multica-plugin')?.getBoundingClientRect();
      return root && root.left >= -1 && root.right <= window.innerWidth + 1 && root.width >= window.innerWidth - 64;
    }, undefined, { timeout: 10000 });
  }
  await page.evaluate(({ dark, lang }) => {
    document.body.toggleAttribute('data-ds-dark-theme', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.lang = lang;
  }, { dark: theme === 'dark', lang: language });
  const select = page.locator('.multica-language-select');
  if (await select.count()) await select.selectOption(language);
  const textOf = (zh, en) => language === 'zh-CN' ? zh : en;
  if (kind === 'workspace-modal') {
    await page.getByRole('button', { name: textOf('新建工作区', 'Create Workspace'), exact: true }).click();
    await page.locator('.multica-modal').waitFor();
    await page.getByLabel(textOf('工作区名称', 'Workspace name'), { exact: true }).fill('Release workspace');
  } else if (kind === 'inbox-list') {
    await page.locator('.multica-top-nav [data-area="inbox"]').click();
    await page.locator('.multica-inbox-filters select').first().waitFor();
  } else if (kind === 'inbox' || kind === 'inbox-modal') {
    await page.locator('.multica-top-nav [data-area="inbox"]').click();
    const openButton = page.locator('.multica-inbox-open').first();
    await openButton.waitFor();
    await openButton.click();
    if (kind === 'inbox-modal') {
      await page.getByRole('button', { name: textOf('收件箱的更多操作', 'More inbox actions'), exact: true }).click();
      await page.getByRole('menuitem', { name: textOf('全部归档', 'Archive all'), exact: true }).click();
      await page.locator('.multica-modal').waitFor();
    }
  } else if (kind.startsWith('team')) {
    await page.locator('.multica-top-nav [data-area="team"]').click();
    if (kind === 'team-runtimes') await page.getByRole('tab', { name: textOf('运行时', 'Runtimes'), exact: true }).click();
    if (kind === 'team-squads' || kind === 'team-squad-modal' || kind === 'team-squad-popover') await page.getByRole('tab', { name: textOf('小队', 'Squads'), exact: true }).click();
    if (kind === 'team-members') await page.getByRole('tab', { name: textOf('成员', 'Members'), exact: true }).click();
    if (kind === 'team-agent-modal' || kind === 'team-nested-confirm') await page.getByRole('button', { name: textOf('新建智能体', 'New agent'), exact: true }).click();
    if (kind === 'team-squad-modal' || kind === 'team-squad-popover') await page.getByRole('button', { name: textOf('新建小队', 'New squad'), exact: true }).click();
    if (kind === 'team-squad-popover') await page.locator('.multica-multi-trigger').click();
    if (kind === 'team-nested-confirm') {
      await page.getByLabel(textOf('名称', 'Name'), { exact: true }).fill('Visual agent');
      await page.getByRole('button', { name: textOf('取消', 'Cancel'), exact: true }).click();
    }
    if (kind === 'team' || kind === 'team-runtimes' || kind === 'team-squads') await page.locator('.multica-team-list-row').first().waitFor();
    if (kind === 'team-members') await page.locator('.multica-member-card').waitFor();
    if (kind === 'team-agent-modal' || kind === 'team-squad-modal' || kind === 'team-squad-popover') await page.locator('.multica-modal').waitFor();
    if (kind === 'team-squad-popover') await page.locator('.multica-multi-popover').waitFor();
    if (kind === 'team-nested-confirm') await page.locator('[role="dialog"]').nth(1).waitFor();
  } else if (kind === 'issue-list') {
    await page.locator('.multica-top-nav [data-area="issues"]').click();
    await page.locator('.multica-issue-filters input[type="search"]').waitFor();
  } else if (kind === 'issues' || kind === 'run') {
    await page.locator('.multica-top-nav [data-area="issues"]').click();
    await page.locator('.multica-issue-link').first().click();
    await page.locator('.multica-issue-detail h1').waitFor();
    if (kind === 'run') {
      await page.locator('.multica-run-open').first().click();
      await page.locator('.multica-transcript').waitFor();
    }
  }
  return setupFixture ? { page, state } : page;
}

export async function openMockedContextPage(context, serverUrl, { theme = 'light', language = 'zh-CN', setupFixture } = {}) {
  const state = fixtureState();
  for (const item of state.runtimes) item.workspaceId = state.workspaceId;
  setupFixture?.(state);
  const page = await context.newPage();
  const origin = new URL(serverUrl).origin;
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  page.on('pageerror', (error) => {
    (state.pageErrors ??= []).push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && /slot entry crashed|(?:Type|Reference|Syntax)Error:/.test(message.text())) (state.pageErrors ??= []).push(message.text().split('\n')[0]);
  });
  await page.route('**/api/multica', await mockApi(state));
  await page.addInitScript((lang) => { window.localStorage.setItem('multica.locale.v1', lang); }, language);
  const rootUrl = `${new URL(serverUrl).origin}/`;
  await page.goto(rootUrl, { waitUntil: 'domcontentloaded' });
  await dismissPreviewNotice(page);
  await dismissOnboarding(page);
  const entryDeadline = Date.now() + 15000;
  let entryClicked = false;
  while (Date.now() < entryDeadline) {
    if (await page.locator('section.multica-plugin').count() > 0) { entryClicked = true; break; }
    const entry = page.locator('button[aria-label="Multica"]').first();
    if (await entry.count() > 0) {
      await entry.evaluate((el) => el.click());
      entryClicked = true;
      break;
    }
    await page.waitForTimeout(300);
  }
  if (!entryClicked) {
    const debug = await page.evaluate(() => ({ url: location.href, title: document.title, readyState: document.readyState, text: document.body.innerText.slice(0, 900), buttons: Array.from(document.querySelectorAll('button, [role="button"]')).slice(0, 25).map((el) => `${el.getAttribute('aria-label') || ''}|${(el.textContent || '').trim().slice(0, 30)}`), htmlHead: document.body.innerHTML.slice(0, 1200) })).catch((e) => ({ error: String(e) }));
    await page.screenshot({ path: new URL('../.cache/e2e/visual/coarse-entry-debug.png', import.meta.url).pathname }).catch(() => {});
    throw new Error(`openMockedContextPage: Multica entry not found within 15s: ${JSON.stringify(debug)}`);
  }
  await page.locator('section.multica-plugin').waitFor({ state: 'attached', timeout: 10000 });
  if (!(await page.locator('section.multica-plugin').isVisible())) {
    const entry = page.locator('button[aria-label="Multica"]').first();
    if (await entry.count() > 0) await entry.evaluate((el) => el.click());
  }
  await page.locator('section.multica-plugin').waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(300);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const rootOk = await page.evaluate(() => {
      const root = document.querySelector('section.multica-plugin')?.getBoundingClientRect();
      return !!root && root.width > 0 && root.left >= -1 && root.right <= window.innerWidth + 1 && root.width >= window.innerWidth - 64;
    });
    if (rootOk) break;
    const closeToggle = page.locator('button[aria-label="收起侧边栏"]');
    const clicked = await closeToggle.evaluateAll((els) => {
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width > 0) { el.click(); return true; }
      }
      return false;
    });
    if (!clicked) break;
    await page.waitForTimeout(300);
  }
  await openMulticaDismissOnly(page);
  await page.evaluate(({ dark, lang }) => {
    document.body.toggleAttribute('data-ds-dark-theme', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.lang = lang;
  }, { dark: theme === 'dark', lang: language });
  const langSelect = page.locator('.multica-language-select');
  if (await langSelect.count()) await langSelect.selectOption(language);
  return { page, state };
}

async function openMulticaDismissOnly(page) {
  await dismissPreviewNotice(page);
  await dismissOnboarding(page);
}

async function exerciseHeaderControls(page) {
  const select = page.locator('.multica-workspace');
  const initial = await select.inputValue();
  const target = await select.locator('option').evaluateAll((options, current) => options.find((option) => option.value !== current)?.value, initial);
  if (!target) throw new Error('Workspace interaction requires a second Workspace');
  await select.focus();
  const workspaceFocused = await select.evaluate((element) => document.activeElement === element);
  const selectWorkspace = async (value) => {
    const switched = page.waitForResponse((response) => {
      if (!response.ok() || !response.url().endsWith('/api/multica')) return false;
      try { const body = JSON.parse(response.request().postData() ?? '{}'); return body.action === 'workspace.switch' && body.workspaceId === value; } catch { return false; }
    });
    const listed = page.waitForResponse((response) => {
      if (!response.ok() || !response.url().endsWith('/api/multica')) return false;
      try { return JSON.parse(response.request().postData() ?? '{}').action === 'workspace.list'; } catch { return false; }
    });
    await select.selectOption(value);
    await switched;
    await listed;
    await page.waitForFunction((expected) => document.querySelector('.multica-workspace')?.value === expected, value);
  };
  await selectWorkspace(target);
  await selectWorkspace(initial);
  const issues = page.locator('.multica-top-nav [data-area="issues"]');
  const team = page.locator('.multica-top-nav [data-area="team"]');
  await issues.focus();
  await page.keyboard.press('ArrowRight');
  const forward = await team.getAttribute('aria-pressed') === 'true';
  await page.keyboard.press('ArrowLeft');
  const backward = await issues.getAttribute('aria-pressed') === 'true';
  const opener = page.locator('.multica-workspace-controls button');
  await opener.click();
  const modal = page.locator('.multica-modal');
  await modal.waitFor();
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  const focusReturned = await opener.evaluate((element) => document.activeElement === element);
  return { workspaceFocused, selectionWorked: true, keyboardWorked: forward && backward, modalWorked: true, focusReturned };
}

async function measureCoarsePointer(page) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    return await page.evaluate(() => {
      const element = document.querySelector('.multica-workspace-controls .multica-btn-icon');
      if (!element) return { square: false, width: 0, height: 0 };
      const rect = element.getBoundingClientRect();
      return { square: Math.abs(rect.width - rect.height) <= 1, width: rect.width, height: rect.height, coarse: matchMedia('(pointer: coarse)').matches, touchToken: getComputedStyle(element).getPropertyValue('--multica-control-h-touch') };
    });
  } finally {
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  }
}

function measurePage() {
  const parseColor = (value) => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return [0, 0, 0, 1];
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  };
  const luminance = ([r, g, b]) => [r, g, b].map((value) => { const channel = value / 255; return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const toRgba = (value) => Array.isArray(value) ? value : parseColor(value);
  const compose = (top, bottom) => top[3] >= 1 ? top : [0, 1, 2].map((index) => top[index] * top[3] + bottom[index] * (1 - top[3]));
  const contrast = (foreground, background) => {
    const bg = compose(toRgba(background), [255, 255, 255, 1]);
    const mixed = compose(toRgba(foreground), bg);
    const a = luminance(mixed); const b = luminance(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const rootEl = document.querySelector('.multica-plugin');
  const rootStyle = getComputedStyle(rootEl);
  const resolveColor = (token) => { const probe = document.createElement('span'); probe.style.backgroundColor = `var(${token})`; probe.style.display = 'none'; rootEl.appendChild(probe); const value = getComputedStyle(probe).backgroundColor; probe.remove(); return value; };
  const ctaFrom = resolveColor('--multica-accent');
  const ctaTo = resolveColor('--multica-accent');
  const ctaText = resolveColor('--multica-on-accent');
  const brandExists = Boolean(rootEl.querySelector('.multica-brand'));
  const header = rootEl.querySelector('.multica-header')?.getBoundingClientRect();
  const rectMetrics = (element) => {
    const rect = element?.getBoundingClientRect();
    if (!rect) return null;
    const style = getComputedStyle(element);
    return {
      left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, centerY: rect.top + rect.height / 2,
      width: rect.width, height: rect.height,
      visible: style.display !== 'none' && style.visibility !== 'hidden' && rect.width >= 1 && rect.height >= 1,
      enabled: element.disabled !== true,
    };
  };
  const reachable = (rect) => Boolean(rect && rect.visible && rect.enabled && rect.left >= -1 && rect.top >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1);
  const workspaceControls = rectMetrics(rootEl.querySelector('.multica-workspace-controls'));
  const workspaceSelect = rectMetrics(rootEl.querySelector('.multica-workspace'));
  const workspaceCreateButton = rootEl.querySelector('.multica-workspace-controls button');
  const workspaceCreate = rectMetrics(workspaceCreateButton);
  const navigation = rectMetrics(rootEl.querySelector('.multica-top-nav'));
  const actions = rectMetrics(rootEl.querySelector('.multica-header-actions'));
  const controlCenters = [workspaceControls, navigation, actions].filter(Boolean).map((rect) => rect.centerY);
  const headerControlsSameRow = controlCenters.length === 3 && Math.max(...controlCenters) - Math.min(...controlCenters) <= 1;
  const primary = rootEl.querySelector('.multica-btn-primary');
  const primaryStyle = primary ? getComputedStyle(primary) : null;
  const placeholder = rootEl.querySelector('input[placeholder], textarea[placeholder]');
  const placeholderStyle = placeholder ? getComputedStyle(placeholder, '::placeholder') : null;
  const placeholderBackground = placeholder ? getComputedStyle(placeholder).backgroundColor : rootStyle.backgroundColor;
  const mutedTargets = [...rootEl.querySelectorAll('.multica-property-grid dt, .multica-inbox-summary, .multica-card-meta')].filter((el) => el.getBoundingClientRect().width > 0).slice(0, 8);
  const mutedSamples = mutedTargets.map((el) => { const style = getComputedStyle(el); let parent = el.parentElement; let background = style.backgroundColor; while (parent && parent !== rootEl.parentElement && (background === 'rgba(0, 0, 0, 0)' || background === 'transparent')) { background = getComputedStyle(parent).backgroundColor; parent = parent.parentElement; } const effectiveBackground = compose(parseColor(background === 'rgba(0, 0, 0, 0)' ? rootStyle.backgroundColor : background), parseColor(rootStyle.backgroundColor)); return { tag: el.tagName, className: el.className, text: el.textContent?.slice(0, 30), color: style.color, background: effectiveBackground.join(','), ratio: contrast(style.color, effectiveBackground) }; });
  const mutedContrast = mutedSamples.length ? Math.min(...mutedSamples.map((item) => item.ratio)) : null;
  const detail = rootEl.querySelector('.multica-issue-detail');
  const filters = rootEl.querySelector('.multica-issue-filters');
  const listPanel = rootEl.querySelector('.multica-issue-list-panel');
  const filterOverflow = filters && listPanel && !['auto', 'scroll'].includes(getComputedStyle(filters).overflowX) ? Array.from(filters.children).some((child) => child.getBoundingClientRect().right > listPanel.getBoundingClientRect().right + 1) : false;
  const issueWrap = listPanel?.querySelector('.multica-table-wrap');
  const issueRowCells = [...(issueWrap?.querySelectorAll('.multica-issue-table tbody tr:first-child > td') ?? [])];
  const issueCellTops = issueRowCells.map((cell) => cell.getBoundingClientRect().top);
  const issueCellWidths = issueRowCells.map((cell) => cell.getBoundingClientRect().width);
  const issueTableMetrics = issueRowCells.length && issueCellWidths[0] > 0 ? {
    columns: issueRowCells.length,
    sameRow: issueCellTops.every((top) => Math.abs(top - issueCellTops[0]) <= 1),
    titleWidest: issueCellWidths[0] > Math.max(...issueCellWidths.slice(1)),
  } : null;
  const issueListMetrics = issueWrap?.clientWidth > 0 ? {
    width: issueWrap.clientWidth,
    panelWidth: listPanel.clientWidth,
    scrollWidth: issueWrap.scrollWidth,
    table: Boolean(issueWrap.querySelector(':scope > table')),
    compact: Boolean(issueWrap.querySelector(':scope > ul')),
  } : null;
  const issueFiltersSameRow = filters?.children.length ? Array.from(filters.children).every((child) => Math.abs(child.getBoundingClientRect().top - filters.children[0].getBoundingClientRect().top) <= 1) : null;
  const footerExists = Boolean(rootEl.querySelector('.multica-footer'));
  const aboutAbsent = ![...rootEl.querySelectorAll('.multica-header-actions button')].some((button) => /About Multica|关于 Multica/.test(`${button.textContent ?? ''} ${button.getAttribute('aria-label') ?? ''}`));
  const inboxFilterSelects = [...document.querySelectorAll('.multica-inbox-filters > .multica-select-field select')];
  const inboxFiltersSameRow = inboxFilterSelects.length ? inboxFilterSelects.every((select) => Math.abs(select.getBoundingClientRect().top - inboxFilterSelects[0].getBoundingClientRect().top) <= 1) : null;
  const popover = document.querySelector('.multica-multi-popover')?.getBoundingClientRect();
  const popoverInside = popover ? popover.left >= -1 && popover.top >= -1 && popover.right <= window.innerWidth + 1 && popover.bottom <= window.innerHeight + 1 : null;
  const modal = document.querySelector('.multica-modal');
  const modalRect = modal?.getBoundingClientRect();
  const modalFooter = modal?.querySelector('.multica-modal-footer')?.getBoundingClientRect();
  const modalGeometry = modalRect ? {
    insideViewport: modalRect.left >= -1 && modalRect.top >= -1 && modalRect.right <= window.innerWidth + 1 && modalRect.bottom <= window.innerHeight + 1,
    footerVisible: !modalFooter || (modalFooter.top >= modalRect.top - 1 && modalFooter.bottom <= modalRect.bottom + 1),
  } : null;
  return {
    viewport: window.innerWidth,
    teamColumns: rootEl.querySelector('.multica-team-split') ? getComputedStyle(rootEl.querySelector('.multica-team-split')).gridTemplateColumns : null,
    formColumns: document.querySelector('.multica-form-grid') ? getComputedStyle(document.querySelector('.multica-form-grid')).gridTemplateColumns : null,
    detailColumns: rootEl.querySelector('.multica-issue-surface.has-detail') ? getComputedStyle(rootEl.querySelector('.multica-issue-surface.has-detail')).gridTemplateColumns : null,
    documentWidth: document.documentElement.scrollWidth,
    rootWidth: Math.round(rootEl.getBoundingClientRect().width),
    rootBounds: { left: Math.round(rootEl.getBoundingClientRect().left), right: Math.round(rootEl.getBoundingClientRect().right) },
    dataLayout: rootEl.dataset.layout,
    footerExists,
    aboutAbsent,
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    header: header ? { top: Math.round(header.top), height: Math.round(header.height) } : null,
    brandExists,
    workspaceControls,
    navigation,
    actions,
    headerControlsSameRow,
    workspaceCreateAvailable: Boolean(workspaceCreateButton && !workspaceCreateButton.disabled),
    workspaceControlsReachable: reachable(workspaceControls) && reachable(workspaceSelect) && reachable(workspaceCreate),
    navigationReachable: reachable(navigation),
    actionsReachable: reachable(actions),
    detailTop: detail ? Math.round(detail.getBoundingClientRect().top) : null,
    detailVisibleTop: detail ? detail.getBoundingClientRect().top >= (header?.bottom ?? 0) - 1 : true,
    filterOverflow,
    issueTableMetrics,
    issueListMetrics,
    issueFiltersSameRow,
    rootBackground: rootStyle.backgroundColor,
    textContrast: contrast(rootStyle.color, rootStyle.backgroundColor),
    placeholderContrast: placeholderStyle ? contrast(placeholderStyle.color, placeholderBackground) : null,
    placeholderDebug: placeholderStyle ? { color: placeholderStyle.color, opacity: placeholderStyle.opacity, background: placeholderBackground, matched: placeholder.className } : null,
    mutedContrast,
    mutedSamples,
    modalGeometry,
    popoverInside,
    inboxFiltersSameRow,
    buttonContrast: contrast(ctaText, ctaFrom),
    buttonEndContrast: contrast(ctaText, ctaTo),
    buttonColor: primaryStyle?.color ?? null,
    buttonBackground: primaryStyle?.backgroundColor ?? null,
    visibleText: document.body.innerText.slice(0, 20000),
  };
}

export async function startHarness({ usePrebuilt = false } = {}) {
  const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
  mkdirSync(outputRoot, { recursive: true });
  const home = mkdtempSync(path.join(outputRoot, 'visual-home-'));
  let managed;
  const stop = async () => {
    if (managed) {
      const active = managed;
      managed = null;
      await active.stop();
      await Promise.race([active.done, new Promise((resolve) => setTimeout(resolve, 10000))]);
      if (active.child.exitCode === null && active.child.signalCode === null) active.child.kill('SIGKILL');
    }
    const resolvedHome = realpathSync(home);
    if (path.dirname(resolvedHome) !== realpathSync(outputRoot) || !path.basename(resolvedHome).startsWith('visual-home-')) {
      throw new Error(`Refusing to remove unexpected visual harness directory: ${resolvedHome}`);
    }
    rmSync(resolvedHome, { recursive: true, force: true });
  };
  try {
    // DSH may run npm lifecycle scripts on installation; stage a bundle rather than
    // letting the visual harness rebuild or replace lib/ in the source checkout.
    const bundle = path.join(home, 'bundle');
    const lib = path.join(bundle, 'lib');
    mkdirSync(lib, { recursive: true });
    const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    delete manifest.scripts;
    for (const file of manifest.files.filter((name) => name !== 'lib/')) {
      mkdirSync(path.dirname(path.join(bundle, file)), { recursive: true });
      cpSync(path.join(root, file), path.join(bundle, file), { recursive: true });
    }
    writeFileSync(path.join(bundle, 'package.json'), JSON.stringify(manifest));
    if (usePrebuilt) {
      cpSync(path.join(root, 'lib'), lib, { recursive: true });
    } else {
      const artifacts = await buildArtifacts({ write: false });
      for (const [name, code] of Object.entries({ index: artifacts.hostCode, client: artifacts.clientCode, 'bridge-cli': artifacts.bridgeCliCode, ...artifacts.shared })) {
        writeFileSync(path.join(lib, `${name}.js`), code);
      }
    }
    const isolatedEnv = { DSH_HOME: home };
    const env = { ...process.env, ...isolatedEnv };
    const init = spawnSync(DSH, ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'], { cwd: home, env, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
    if (init.status !== 0) throw new Error(`DSH profile init failed: ${init.error ?? init.stderr}`);
    installPluginBundle({ dsh: DSH, profile: 'multica-dev', bundle, env, cwd: home, version: manifest.version });
    managed = spawnManagedProcess({ executable: DSH, args: ['--profile', 'multica-dev', '--no-open', '--port', '0'], baseEnv: process.env, env: isolatedEnv, cwd: home });
    managed.child.stderr.setEncoding('utf8');
    let serverErrors = '';
    managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
    const serverUrl = await new Promise((resolve, reject) => {
      let text = '';
      const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors}`)), 20000);
      managed.child.stdout.setEncoding('utf8');
      managed.child.stdout.on('data', (chunk) => { text += chunk; const match = text.match(/dsh web: (http\S+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
      managed.done.then(() => { clearTimeout(timer); reject(new Error(`DSH exited: ${serverErrors}`)); });
    });
    return { serverUrl, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function runVisualCheck({ requireMatrixPass = false, reportName = 'visual-check', kinds = VISUAL_KINDS, themes = ['light', 'dark'], languages = requireMatrixPass ? ['zh-CN', 'en'] : ['zh-CN'], widths = [375, 520, 640, 900, 1280], interactions = requireMatrixPass, interactionNames, usePrebuilt = false } = {}) {
  mkdirSync(outputRoot, { recursive: true });
  const harness = await startHarness({ usePrebuilt });
  let browser;
  const results = [];
  const interactionResults = [];
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    if (interactions) {
      const selected = interactionNames ?? Object.keys(interactionChecks);
      for (const name of selected) {
        if (!Object.hasOwn(interactionChecks, name)) throw new Error(`Unknown interaction: ${name}`);
        const { kind, setup, run } = interactionChecks[name];
        let page, state;
        try {
          const opened = await openPageFor(browser, harness.serverUrl, kind, 'light', 'en', setup ?? (() => {}));
          page = opened.page;
          state = opened.state;
          page.setDefaultTimeout(3000);
          const evidence = await run(page, opened.state);
          if (opened.state.pageErrors?.length) throw new Error(`page errors: ${opened.state.pageErrors.join('; ')}`);
          interactionResults.push({ name, ok: true, evidence });
        } catch (error) {
          const screenshot = `${reportName}-interaction-${name}.png`;
          const captured = page && await page.screenshot({ path: path.join(outputRoot, screenshot), timeout: 2000 }).then(() => true).catch(() => false);
          interactionResults.push({ name, ok: false, error: error.message, screenshot: captured ? screenshot : undefined });
        } finally {
          state?.runtimeGate?.release('reject');
          if (page) await page.context().close();
          else await Promise.all(browser.contexts().map((context) => context.close()));
        }
      }
    }
    for (const kind of kinds) for (const theme of themes) for (const language of languages) {
      let page;
      try {
        page = await openPageFor(browser, harness.serverUrl, kind, theme, language);
        let keyboardOk = true;
        for (const width of widths) {
          await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          const headerInteraction = kind === 'issues' && (width === 375 || width === 520) ? await exerciseHeaderControls(page) : null;
          const file = `${reportName}-${kind}-${theme}-${language}-${width}.png`;
          await page.screenshot({ path: path.join(outputRoot, file), fullPage: false });
          const coarsePointer = kind === 'issues' && width === 375 ? await measureCoarsePointer(page) : null;
          results.push({ kind, theme, language, width, screenshot: file, headerInteraction, coarsePointer, ...await page.evaluate(measurePage) });
        }
        if (kind === 'issues' && themes.length === 1 || (kind === 'issues' && theme === 'light' && language === languages[0])) {
          await page.locator('.multica-top-nav [data-area="issues"]').focus();
          await page.keyboard.press('ArrowRight');
          keyboardOk = await page.locator('.multica-top-nav [data-area="team"]').getAttribute('aria-pressed') === 'true';
          await page.keyboard.press('ArrowLeft');
          keyboardOk = keyboardOk && await page.locator('.multica-top-nav [data-area="issues"]').getAttribute('aria-pressed') === 'true';
          const result = results.findLast((item) => item.kind === kind && item.theme === theme && item.language === language);
          if (result) result.keyboardOk = keyboardOk;
        }
      } catch (cause) {
        const failedPage = page ?? browser.contexts().flatMap((context) => context.pages()).at(-1);
        const scenario = `${kind}/${theme}/${language}`;
        if (failedPage) {
          await failedPage.screenshot({ path: path.join(outputRoot, `${reportName}-failure-${kind}-${theme}-${language}.png`), fullPage: false }).catch(() => {});
          const body = await failedPage.locator('body').innerText().catch(() => '');
          writeFileSync(path.join(outputRoot, `${reportName}-failure-${kind}-${theme}-${language}.txt`), `${scenario}\n${String(cause instanceof Error ? cause.stack : cause)}\n\n${body.slice(0, 10000)}\n`);
        }
        throw new Error(`Visual scenario ${scenario} failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
      } finally {
        if (page) await page.close();
      }
    }
  } finally {
    if (browser) await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 15000))]);
    await Promise.race([harness.stop(), new Promise((resolve) => setTimeout(resolve, 30000))]);
  }
  const failures = interactionResults.filter((result) => !result.ok).map(({ name, error }) => `interaction/${name}: ${error}`);
  for (const result of results) {
    if (result.keyboardOk === false) failures.push(`${result.kind}/${result.theme}/${result.language}: keyboard navigation failed`);
    if (result.overflowX) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: horizontal overflow`);
    if (result.rootBounds && (result.rootBounds.left < -1 || result.rootBounds.right > result.viewport + 1)) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: plugin root outside viewport`);
    if (result.footerExists) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: global footer still exists`);
    if (!result.aboutAbsent) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: about entry should be removed from the header`);
    if (result.brandExists) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: header brand still exists`);
    if (!result.workspaceCreateAvailable) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: Workspace create entry missing`);
    if (!result.workspaceControlsReachable) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: Workspace controls outside viewport`);
    if (!result.navigationReachable) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: navigation outside viewport`);
    if (!result.actionsReachable) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: header actions outside viewport`);
    for (const [check, passed] of Object.entries(result.headerInteraction ?? {})) {
      if (!passed) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: header interaction ${check} failed`);
    }
    if (!result.detailVisibleTop) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: detail top clipped`);
    if (result.filterOverflow) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: filters clipped by detail`);
    if (result.kind === 'issues' && result.issueTableMetrics) {
      if (result.issueTableMetrics.columns !== 5) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: expected five issue columns`);
      if (!result.issueTableMetrics.sameRow) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: issue cells are not in one row`);
      if (!result.issueTableMetrics.titleWidest) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: title is not the widest column`);
    }
    if (result.kind === 'issues' && result.issueListMetrics) {
      const { width, panelWidth, scrollWidth, table, compact } = result.issueListMetrics;
      const context = `${result.kind}/${result.theme}/${result.language}/${result.width}`;
      if (scrollWidth > width + 1) failures.push(`${context}: issue list horizontal overflow`);
      if (compact !== (panelWidth < 720) || table === compact) failures.push(`${context}: wrong issue list representation for ${panelWidth}px panel`);
      if (result.width === 1280 && result.issueFiltersSameRow === false) failures.push(`${context}: issue filters are not in one row`);
    }
    if (result.modalGeometry && (!result.modalGeometry.insideViewport || !result.modalGeometry.footerVisible)) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: modal or footer outside viewport`);
    if (result.popoverInside === false) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: multi-select popover outside viewport`);
    if (result.kind.startsWith('inbox') && result.width === 1280 && result.inboxFiltersSameRow === false) failures.push(`${result.kind}/${result.theme}/${result.language}/1280: inbox filters are not in one row`);
    if (result.textContrast < 4.5) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: text contrast ${result.textContrast.toFixed(2)}`);
    if (result.placeholderContrast !== null && result.placeholderContrast < 4.5) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: placeholder contrast ${result.placeholderContrast.toFixed(2)}`);
    if (result.mutedContrast !== null && result.mutedContrast < 4.5) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: muted contrast ${result.mutedContrast.toFixed(2)}`);
    if (result.buttonContrast < 4.5 || result.buttonEndContrast < 4.5) failures.push(`${result.kind}/${result.theme}/${result.language}/${result.width}: CTA contrast below 4.5`);
    if (result.width === 1280 && (!result.headerControlsSameRow || result.header.height > 70)) {
      failures.push(`${result.kind}/${result.theme}/${result.language}/1280: header is not a compact single row`);
    }
    if (result.coarsePointer && (!result.coarsePointer.square || result.coarsePointer.width < 44 || result.coarsePointer.height < 44)) failures.push(`${result.kind}/${result.theme}/${result.language}/375: coarse icon button is not a 44px square`);
    if (result.width === 520 && result.teamColumns && result.teamColumns.trim().split(/\s+/).length !== 1) failures.push(`${result.kind}/${result.theme}/${result.language}/520: team split did not collapse`);
    if (result.width === 520 && result.formColumns && result.formColumns.trim().split(/\s+/).length !== 1) failures.push(`${result.kind}/${result.theme}/${result.language}/520: form grid did not collapse`);
    if (result.width === 520 && result.detailColumns && result.detailColumns.trim().split(/\s+/).length !== 1) failures.push(`${result.kind}/${result.theme}/${result.language}/520: issue detail did not collapse`);
    if (result.kind === 'issues' && result.width === 375 && !['compact', 'narrow'].includes(result.dataLayout)) failures.push('375px is not compact/narrow');
  }
  const lightTeam = results.find((item) => item.kind === 'team' && item.theme === 'light' && item.width === 1280);
  const darkTeam = results.find((item) => item.kind === 'team' && item.theme === 'dark' && item.width === 1280);
  const themeSwitchWorks = !lightTeam || !darkTeam || lightTeam.rootBackground !== darkTeam.rootBackground;
  if (!themeSwitchWorks) failures.push('dark theme root background did not change');
  const report = { ok: (requireMatrixPass ? failures.length === 0 : interactionResults.every((result) => result.ok)), failures, themeSwitchWorks, results, interactionResults };
  writeFileSync(path.join(outputRoot, `${reportName}.json`), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

export async function runBilingualVisualCheck(reportName = 'bilingual-13-6') {
  mkdirSync(outputRoot, { recursive: true });
  const harness = await startHarness();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const forbiddenZh = ['New issue', 'Create issue', 'All statuses', 'Priority', 'Assignee', 'Description', 'Sub-issues', 'Blocked by', 'Attachments', 'Snooze', 'Done & archive', 'Archive all', 'Mark all read', 'Notifications', 'Search this run', 'Newest first', 'Fresh retry', 'Execution log', 'View all runs', 'Runtime & model', 'Search agents', 'Install help'];
  const expectedEn = { issues: 'New issue', inbox: 'Snooze', team: 'New agent', run: 'Newest first' };
  const expectedZh = { issues: '新建任务', inbox: '暂缓', team: '新建智能体', run: '最新优先' };
  const pages = [];
  const failures = [];
  try {
    for (const kind of ['issues', 'inbox', 'team', 'run']) {
      for (const theme of ['light', 'dark']) {
        const page = await openPageFor(browser, harness.serverUrl, kind, theme, 'en');
        const urlBefore = page.url();
        const capture = async (stage) => {
          const file = `${reportName}-${kind}-${theme}-${stage}.png`;
          await page.screenshot({ path: path.join(outputRoot, file), fullPage: false });
          return { file, text: await page.evaluate(() => [document.querySelector('section.multica-plugin')?.innerText ?? '', ...Array.from(document.querySelectorAll('[role="dialog"]')).map((el) => el.textContent ?? '')].join('\n')), title: (await page.locator('section.multica-plugin .multica-issue-detail h1').count()) ? await page.locator('section.multica-plugin .multica-issue-detail h1').first().innerText() : null, language: await page.locator('section.multica-plugin').getAttribute('lang'), overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) };
        };
        const enBefore = await capture('en-before');
        await page.locator('.multica-language-select').selectOption('zh-CN');
        await page.waitForTimeout(100);
        const zh = await capture('zh');
        await page.locator('.multica-language-select').selectOption('en');
        await page.waitForTimeout(100);
        const enAfter = await capture('en-after');
        if (page.url() !== urlBefore) failures.push(`${kind}/${theme}: navigation occurred during locale switch`);
        if (zh.language !== 'zh-CN' || enAfter.language !== 'en') failures.push(`${kind}/${theme}: lang attribute did not follow switch`);
        if (!enBefore.text.includes(expectedEn[kind]) || !zh.text.includes(expectedZh[kind]) || !enAfter.text.includes(expectedEn[kind])) failures.push(`${kind}/${theme}: expected localized controls missing`);
        const leaked = forbiddenZh.filter((marker) => zh.text.includes(marker));
        if (leaked.length) failures.push(`${kind}/${theme}: English chrome leaked: ${leaked.join(', ')}`);
        if (enBefore.title !== zh.title || zh.title !== enAfter.title) failures.push(`${kind}/${theme}: user title changed across languages`);
        if (zh.overflow) failures.push(`${kind}/${theme}: horizontal overflow in Chinese`);
        pages.push({ kind, theme, enBefore, zh, enAfter, leaked });
        await page.close();
      }
    }
  } finally {
    await browser.close();
    await harness.stop();
  }
  const report = { ok: failures.length === 0, failures, pages };
  writeFileSync(path.join(outputRoot, `${reportName}.json`), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [mode, ...args] = process.argv.slice(2);
  const interactionOnly = mode === '--interactions';
  const report = await runVisualCheck(interactionOnly ? {
    requireMatrixPass: true, reportName: 'visual-interactions', kinds: [],
    interactionNames: args.some((arg) => !arg.startsWith('--')) ? args.filter((arg) => !arg.startsWith('--')) : undefined,
    usePrebuilt: args.includes('--prebuilt'),
  } : { reportName: mode ?? 'visual-check' });
  console.log(JSON.stringify({ ok: report.ok, failures: report.failures, themeSwitchWorks: report.themeSwitchWorks, count: report.results.length, interactionResults: report.interactionResults }, null, 2));
  if (!report.ok) process.exitCode = 1;
}
