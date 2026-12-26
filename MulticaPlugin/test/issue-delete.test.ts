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

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('delete waits for run cancellation and preserves all records when stopping or deletion fails', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-delete-'));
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
  let failCancellation = true;
  const issues = new IssueService(db, workspaces, {
    cancelRuns: () => {
      if (failCancellation) throw new Error('process still running');
      raw.prepare(`UPDATE runs SET status='cancelled',completed_at=? WHERE id=?`).run(now, runId);
    },
  });
  const comments = new CommentService(db, workspaces, issues);
  try {
    const issue = (await issues.create(workspace.id, { title: 'Delete active run', requestId: 'create' })).issue;
    raw.prepare(`INSERT INTO runs (id,workspace_id,issue_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(runId, workspace.id, issue.id, agentId, runtimeId, 'running', 'assigned', 'Delete active run', 'worktree', '/tmp/not-used', 'isolated-autonomous', now, now);
    await comments.add(workspace.id, { issueId: issue.id, content: 'Keep this until confirmed', requestId: 'comment' });
    await assert.rejects(issues.delete(workspace.id, issue.id, { confirm: true, requestId: 'delete-stop-fails' }), /still running/);
    assert.ok(issues.get(workspace.id, issue.id));
    assert.equal(comments.list(workspace.id, issue.id).length, 1);

    failCancellation = false;
    raw.exec(`CREATE TRIGGER reject_issue_delete BEFORE DELETE ON issues BEGIN SELECT RAISE(FAIL, 'delete failed'); END;`);
    await assert.rejects(issues.delete(workspace.id, issue.id, { confirm: true, requestId: 'delete-db-fails' }), /delete failed/);
    assert.ok(issues.get(workspace.id, issue.id));
    assert.equal(comments.list(workspace.id, issue.id).length, 1);
    raw.exec('DROP TRIGGER reject_issue_delete');
    const deleted = await issues.delete(workspace.id, issue.id, { confirm: true, requestId: 'delete-ok' });
    assert.equal(deleted.deleted, true);
    assert.equal(issues.get(workspace.id, issue.id), null);
    assert.equal((raw.prepare('SELECT count(*) AS count FROM runs WHERE issue_id=?').get(issue.id) as { count: number }).count, 0);
  } finally {
    await db.close();
  }
});

test('cancelled status retains issue history instead of deleting it', async (t: TestContext) => {
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-cancel-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const db = new HostDatabase(openDatabase({ stateDir }));
  const workspaces = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' });
  const workspace = workspaces.initialize();
  const issues = new IssueService(db, workspaces);
  const comments = new CommentService(db, workspaces, issues);
  try {
    const issue = (await issues.create(workspace.id, { title: 'Cancel work', requestId: 'create' })).issue;
    await comments.add(workspace.id, { issueId: issue.id, content: 'Historical context', requestId: 'comment' });
    await issues.update(workspace.id, issue.id, { expectedRevision: 1, status: 'cancelled', requestId: 'cancel' });
    assert.equal(issues.get(workspace.id, issue.id)?.status, 'cancelled');
    assert.equal(comments.list(workspace.id, issue.id).length, 1);
    assert.equal(comments.activity(workspace.id, issue.id).length >= 3, true);
  } finally {
    await db.close();
  }
});
