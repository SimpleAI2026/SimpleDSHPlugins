import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';
import { AttachmentService } from '../src/host/modules/issue/attachment-service.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('comments, replies, mentions, subscriptions, run history, and attachments persist together', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-discussion-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const raw = openDatabase({ stateDir });
  const db = new HostDatabase(raw);
  const workspaces = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' });
  const workspace = workspaces.initialize();
  const owner = workspaces.localMember(workspace.id)!;
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const now = new Date().toISOString();
  raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(runtimeId, workspace.id, 'machine', 'Local', 'claude', 'online', now, now);
  raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(agentId, workspace.id, owner.id, 'Builder', runtimeId, 'worktree', 'isolated-autonomous', now, now);
  const issues = new IssueService(db, workspaces, {
    dispatch: (input) => ({ status: 'queued', runId: input.triggerType === 'mentioned' ? runId : undefined }),
  });
  const comments = new CommentService(db, workspaces, issues);
  const attachments = new AttachmentService(db, stateDir);
  try {
    const issue = (await issues.create(workspace.id, { title: 'Discuss export', requestId: 'create' })).issue;
    raw.prepare(`INSERT INTO runs (id,workspace_id,issue_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(runId, workspace.id, issue.id, agentId, runtimeId, 'completed', 'assigned', 'Discuss export', 'worktree', '/tmp/not-used', 'isolated-autonomous', now, now);
    const firstInput = { issueId: issue.id, content: 'Please review @Builder', mentions: [{ type: 'agent' as const, id: agentId }], requestId: 'comment-1' };
    const first = await comments.add(workspace.id, firstInput);
    const repeated = await comments.add(workspace.id, firstInput);
    assert.equal(first.comment.id, repeated.comment.id);
    assert.equal(first.runOutcomes[0]?.agentId, agentId);
    const reply = await comments.add(workspace.id, {
      issueId: issue.id,
      parentId: first.comment.id,
      content: 'Completed the review',
      authorType: 'agent',
      authorId: agentId,
      sourceRunId: runId,
      mentions: [{ type: 'member', id: owner.id }],
      requestId: 'comment-2',
    });
    assert.equal(reply.comment.parentId, first.comment.id);
    assert.equal(comments.list(workspace.id, issue.id).length, 2);
    assert.equal((raw.prepare('SELECT count(*) AS count FROM subscriptions WHERE issue_id=? AND member_id=?').get(issue.id, owner.id) as { count: number }).count, 1);
    assert.equal((raw.prepare(`SELECT count(*) AS count FROM event_outbox WHERE type='issue.mentioned'`).get() as { count: number }).count, 1);
    const activity = comments.activity(workspace.id, issue.id);
    assert.ok(activity.some((entry) => entry.kind === 'issue.created'));
    assert.ok(activity.some((entry) => entry.kind === 'comment'));
    assert.ok(activity.some((entry) => entry.kind === 'run'));

    const attachment = await attachments.create({
      workspaceId: workspace.id,
      ownerType: 'issue',
      ownerId: issue.id,
      filename: 'notes.md',
      contentType: 'text/markdown',
      bytes: new TextEncoder().encode('# Notes\n'),
    });
    assert.equal(attachments.list(workspace.id, 'issue', issue.id).length, 1);
    const read = attachments.read(workspace.id, attachment.id);
    assert.equal(Buffer.from(read.bytes).toString('utf8'), '# Notes\n');
    await assert.rejects(attachments.create({
      workspaceId: workspace.id,
      ownerType: 'issue',
      ownerId: issue.id,
      filename: '../escape',
      contentType: 'text/plain',
      bytes: new TextEncoder().encode('no'),
    }), /must not contain a path/);
    await assert.rejects(comments.add(crypto.randomUUID(), { issueId: issue.id, content: 'wrong workspace', requestId: 'wrong' }), /Workspace|not found/);
  } finally {
    await db.close();
  }
});
