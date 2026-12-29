#!/usr/bin/env node
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMultica } from './e2e-helpers.mjs';

const baseUrl = process.env.DSH_WEB_URL;
if (!baseUrl) throw new Error('DSH_WEB_URL is required');
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const workspaceId = crypto.randomUUID();
const memberId = crypto.randomUUID();
const agentId = crypto.randomUUID();
const now = new Date().toISOString();
const issues = new Map();
const comments = new Map();
const snoozes = new Map();
const undo = new Map();
let notifications = [];
let preferences = new Map([
  ['comments', true], ['mentions', true], ['assignments', true], ['status_changes', false], ['properties', true], ['agent_failures', true], ['blockers_done', true],
]);

function addIssue(id, identifier, title, status = 'todo', priority = 'none') {
  issues.set(id, {
    id, workspaceId, number: Number(identifier.split('-')[1]), identifier, title, description: `${title} description`, status, priority,
    assigneeType: 'agent', assigneeId: agentId, creatorType: 'member', creatorId: memberId, parentIssueId: null, projectId: null,
    revision: 1, createdAt: now, updatedAt: now, position: 1, stage: null, labelIds: [], blockedCount: 0, blockedBy: [],
    subscriberIds: [memberId], subIssueCount: 0, completedSubIssueCount: 0,
  });
}
addIssue('issue-1', 'MUL-1', 'Review agent export');
addIssue('issue-2', 'MUL-2', 'Recover failed run', 'in_progress', 'high');
comments.set('issue-1', [{ id: 'comment-1', kind: 'comment', text: 'Agent completed the **export**.', createdAt: now, actorType: 'agent', actorId: agentId, runId: 'run-1' }]);
comments.set('issue-2', [{ id: 'comment-2', kind: 'comment', text: 'Provider quota exhausted. Retry after review.', createdAt: now, actorType: 'agent', actorId: agentId, runId: 'run-2' }, { id: 'run-2', kind: 'run', createdAt: now, status: 'failed', error: 'quota', agentId }]);
notifications = [
  { id: 'notice-1a', issueId: 'issue-1', type: 'issue_assigned', severity: 'attention', body: 'Assigned to you', read: false, archived: false, createdAt: now, actorType: 'agent', actorId: agentId, commentId: null },
  { id: 'notice-1b', issueId: 'issue-1', type: 'new_comment', severity: 'info', body: 'Agent completed the export', read: false, archived: false, createdAt: new Date(Date.now() + 1000).toISOString(), actorType: 'agent', actorId: agentId, commentId: 'comment-1' },
  { id: 'notice-2', issueId: 'issue-2', type: 'task_failed', severity: 'action_required', body: 'Provider quota exhausted', read: false, archived: false, createdAt: new Date(Date.now() + 2000).toISOString(), actorType: 'agent', actorId: agentId, commentId: 'comment-2' },
];

function visibleNotifications(view, filter) {
  return notifications.filter((item) => {
    const issue = issues.get(item.issueId);
    if (view === 'archived' ? !item.archived : item.archived) return false;
    if (view === 'snoozed' ? !snoozes.has(item.issueId) : snoozes.has(item.issueId)) return false;
    if (filter.types?.length && !filter.types.includes(item.type)) return false;
    if (filter.status && issue?.status !== filter.status) return false;
    if (filter.priority && issue?.priority !== filter.priority) return false;
    return true;
  });
}

function listInbox(filter) {
  const grouped = new Map();
  for (const item of visibleNotifications(filter.view, filter)) {
    const list = grouped.get(item.issueId) ?? [];
    list.push(item);
    grouped.set(item.issueId, list);
  }
  const items = [...grouped.values()].map((list) => {
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = list[0];
    const issue = issues.get(latest.issueId);
    return {
      ...latest,
      identifier: issue.identifier,
      title: issue.title,
      issueStatus: issue.status,
      issuePriority: issue.priority,
      updateCount: list.length,
      unreadCount: list.filter((item) => !item.read).length,
      snoozedUntil: snoozes.get(latest.issueId)?.until ?? null,
      updates: snoozes.get(latest.issueId)?.updates ?? 0,
    };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const cursor = filter.cursor ?? 0;
  const limit = filter.limit ?? 50;
  return { items: items.slice(cursor, cursor + limit), total: items.length, nextCursor: cursor + limit < items.length ? cursor + limit : null };
}

function unreadCount() {
  return { unread: notifications.filter((item) => !item.read && !item.archived && !snoozes.has(item.issueId)).length };
}

function snapshot() {
  return JSON.stringify({ notifications, snoozes: [...snoozes] });
}

function saveUndo() {
  const id = crypto.randomUUID();
  undo.set(id, snapshot());
  return id;
}

function archiveIssue(issueId, archived) {
  let changed = 0;
  for (const item of notifications) {
    if (item.issueId === issueId && item.archived !== archived) {
      item.archived = archived;
      changed += 1;
    }
  }
  if (archived) snoozes.delete(issueId);
  return changed;
}

function respond(route, action, result, requestId) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result, requestId }) });
}

async function mockApi(route) {
  const request = JSON.parse(route.request().postData() ?? '{}');
  const { action, payload = {}, workspaceId: requestWorkspace, requestId } = request;
  if (requestWorkspace && requestWorkspace !== workspaceId) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'forbidden', message: 'Wrong workspace', retryable: false } }) });
  if (action === 'workspace.list') return respond(route, action, { workspaces: [{ id: workspaceId, name: 'Multica', slug: 'multica', description: null, issuePrefix: 'MUL', createdAt: now, updatedAt: now }], currentWorkspaceId: workspaceId, member: { id: memberId, name: 'Local User', role: 'owner' } }, requestId);
  if (action === 'inbox.list') return respond(route, action, listInbox(payload), requestId);
  if (action === 'inbox.count') return respond(route, action, unreadCount(), requestId);
  if (action === 'events.pull') return respond(route, action, { events: [], nextSeq: 0, reset: false, hasMore: false }, requestId);
  if (action === 'issue.get') return respond(route, action, issues.get(payload.id), requestId);
  if (action === 'issue.list') return respond(route, action, { items: [...issues.values()], total: issues.size, nextCursor: null }, requestId);
  if (action === 'issue.activity') return respond(route, action, comments.get(payload.issueId) ?? [], requestId);
  if (action === 'assignee.list') return respond(route, action, [{ id: memberId, name: 'Local User', type: 'member' }, { id: agentId, name: 'Builder', type: 'agent' }], requestId);
  if (action === 'project.list' || action === 'label.list') return respond(route, action, [], requestId);
  if (action === 'attachment.list') return respond(route, action, [], requestId);
  if (action === 'issue.update') {
    const issue = issues.get(payload.id);
    for (const key of ['status', 'priority', 'description', 'title', 'assigneeType', 'assigneeId', 'projectId', 'parentIssueId']) if (key in payload) issue[key] = payload[key];
    issue.revision += 1;
    return respond(route, action, { issue }, requestId);
  }
  if (action === 'issue.comment') {
    const entry = { id: `comment-${crypto.randomUUID()}`, kind: 'comment', text: payload.content, createdAt: new Date().toISOString(), actorType: 'member', actorId: memberId };
    comments.set(payload.issueId, [...comments.get(payload.issueId) ?? [], entry]);
    return respond(route, action, { comment: entry, mentions: payload.mentions ?? [], runOutcomes: [] }, requestId);
  }
  if (action === 'issue.subscribe') return respond(route, action, { subscribed: payload.subscribed }, requestId);
  if (action === 'inbox.read' || action === 'inbox.unread') {
    const read = action === 'inbox.read';
    let changed = 0;
    for (const item of notifications) {
      if ((payload.id && item.id === payload.id) || (payload.issueId && item.issueId === payload.issueId)) {
        if (item.read !== read) changed += 1;
        item.read = read;
      }
    }
    return respond(route, action, { changed }, requestId);
  }
  if (action === 'inbox.archive' || action === 'inbox.restore') {
    const archived = action === 'inbox.archive';
    const item = notifications.find((entry) => entry.id === payload.id || entry.issueId === payload.issueId);
    const undoId = archived ? saveUndo() : null;
    const changed = item ? archiveIssue(item.issueId, archived) : 0;
    return respond(route, action, { changed, undoId }, requestId);
  }
  if (action === 'inbox.unsubscribe_archive') {
    const undoId = saveUndo();
    const changed = archiveIssue(payload.issueId, true);
    return respond(route, action, { changed, undoId }, requestId);
  }
  if (action === 'inbox.undo') {
    const state = JSON.parse(undo.get(payload.id));
    notifications = state.notifications;
    snoozes.clear();
    for (const [key, value] of state.snoozes) snoozes.set(key, value);
    undo.delete(payload.id);
    return respond(route, action, { undone: true }, requestId);
  }
  if (action === 'inbox.snooze') {
    snoozes.set(payload.issueId, { until: payload.until, updates: 0 });
    return respond(route, action, { snoozed: true, issueId: payload.issueId, until: payload.until, undoId: saveUndo() }, requestId);
  }
  if (action === 'inbox.unsnooze') {
    snoozes.delete(payload.issueId);
    return respond(route, action, { changed: 1 }, requestId);
  }
  if (action === 'inbox.bulk') {
    const undoId = saveUndo();
    const active = listInbox({ view: 'inbox' }).items;
    let changed = 0;
    if (payload.action === 'read_all') {
      for (const item of notifications) if (!item.archived && !snoozes.has(item.issueId) && !item.read) { item.read = true; changed += 1; }
    } else {
      const ids = payload.action === 'archive_all' ? active.map((item) => item.issueId) : payload.action === 'archive_completed' ? active.filter((item) => ['done', 'cancelled'].includes(item.issueStatus)).map((item) => item.issueId) : active.filter((item) => item.read).map((item) => item.issueId);
      for (const id of ids) changed += archiveIssue(id, true);
    }
    return respond(route, action, { changed, undoId }, requestId);
  }
  if (action === 'inbox.preferences.get') return respond(route, action, [...preferences].map(([kind, enabled]) => ({ kind, enabled })), requestId);
  if (action === 'inbox.preferences.set') {
    preferences.set(payload.kind, payload.enabled);
    return respond(route, action, { kind: payload.kind, enabled: payload.enabled }, requestId);
  }
  return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'unknown_action', message: action, retryable: false } }) });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.route('**/api/multica', mockApi);

async function inbox() {
  await page.locator('.multica-plugin button[aria-label="Inbox"]').click();
  await page.locator('.multica-inbox-page').waitFor();
}
async function undoLast() {
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.locator('.multica-undo-toast').waitFor({ state: 'detached' });
}

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await inbox();
  await page.locator('.multica-inbox-row').first().waitFor();
  if (await page.locator('.multica-inbox-row').count() !== 2) throw new Error('Expected two grouped issues');
  await page.getByRole('button', { name: 'Open notification MUL-1', exact: true }).click();
  await page.locator('#comment-comment-1').waitFor();
  if (unreadCount().unread !== 2) throw new Error('Opening did not mark only the selected notification read');
  await page.locator('.multica-inbox-page').focus();
  await page.keyboard.press('u');
  if (unreadCount().unread !== 3) throw new Error('U did not mark the notification unread');

  await page.locator('.multica-inbox-triage').getByRole('button', { name: 'Archive', exact: true }).click();
  await page.locator('#comment-comment-2').waitFor();
  await undoLast();
  await page.locator('#comment-comment-1').waitFor();
  await page.locator('.multica-inbox-triage').getByRole('button', { name: 'Snooze', exact: true }).click();
  await page.getByRole('menuitem', { name: 'In 1 hour', exact: true }).click();
  await page.getByRole('tab', { name: 'Snoozed', exact: true }).click();
  await page.getByRole('button', { name: 'Open notification MUL-1', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Restore MUL-1', exact: true }).click();
  await page.getByRole('tab', { name: /^Inbox/ }).click();
  await page.getByRole('button', { name: 'Open notification MUL-1', exact: true }).waitFor();

  await page.getByRole('button', { name: 'Open notification MUL-1', exact: true }).click();
  await page.locator('.multica-inbox-page').focus();
  await page.keyboard.press('e');
  await undoLast();
  await page.locator('#comment-comment-1').waitFor();
  await page.getByRole('button', { name: 'Done & archive', exact: true }).click();
  await page.getByText('Completed MUL-1', { exact: true }).waitFor();
  if (issues.get('issue-1').status !== 'done') throw new Error('Done & archive did not complete the issue');
  await undoLast();
  if (issues.get('issue-1').status !== 'todo') throw new Error('Undo did not restore issue status');

  await page.getByRole('button', { name: 'Mark all read', exact: true }).click();
  await page.getByRole('button', { name: 'More inbox actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Archive read', exact: true }).click();
  await page.getByText('Inbox is clear', { exact: true }).waitFor();
  await undoLast();
  await page.getByRole('button', { name: 'More inbox actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Archive all', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive all', exact: true }).click();
  await page.getByText('Inbox is clear', { exact: true }).waitFor();
  await undoLast();
  await page.getByRole('button', { name: 'Open notification MUL-1', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Archived', exact: true }).click();
  await page.getByText('No archived notifications', { exact: true }).waitFor();

  await page.getByRole('button', { name: 'More inbox actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Notifications', exact: true }).click();
  const commentsPreference = page.getByRole('checkbox', { name: 'comments', exact: true });
  await commentsPreference.uncheck();
  if (preferences.get('comments') !== false) throw new Error('Preference was not saved');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('tab', { name: /^Inbox/ }).click();
  await page.getByRole('button', { name: 'Open notification MUL-1', exact: true }).click();
  await page.setViewportSize({ width: 375, height: 720 });
  await page.screenshot({ path: path.join(output, 'inbox-375.png'), fullPage: true });
  await page.getByRole('button', { name: 'Close issue' }).click();
  await page.locator('.multica-inbox-list').waitFor();
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  writeFileSync(path.join(output, 'inbox-result.json'), `${JSON.stringify({ ok: true, checks: ['grouping', 'read-unread', 'comment-anchor', 'next', 'undo', 'snooze-restore', 'keyboard', 'done-undo', 'bulk', 'archive-confirm', 'preferences', 'responsive'], errors }, null, 2)}\n`);
  console.log(`Multica Inbox E2E passed; evidence=${output}`);
} catch (cause) {
  await page.screenshot({ path: path.join(output, 'inbox-failure.png'), fullPage: true }).catch(() => {});
  writeFileSync(path.join(output, 'inbox-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  await browser.close();
}
