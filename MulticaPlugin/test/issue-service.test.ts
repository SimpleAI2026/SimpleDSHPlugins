import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase, RevisionConflictError } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('Issue CRUD persists identifiers, validates assignments, and dispatches only eligible work', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-issue-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  let raw = openDatabase({ stateDir });
  let db = new HostDatabase(raw);
  let workspaces = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' });
  const workspace = workspaces.initialize();
  const owner = workspaces.localMember(workspace.id)!;
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const now = new Date().toISOString();
  raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(runtimeId, workspace.id, 'machine', 'Local', 'claude', 'online', now, now);
  raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(agentId, workspace.id, owner.id, 'Claude', runtimeId, 'worktree', 'isolated-autonomous', now, now);
  const dispatched: string[] = [];
  let cancelled = 0;
  let issues = new IssueService(db, workspaces, {
    dispatch: (input) => {
      dispatched.push(input.issueId);
      return { runId: crypto.randomUUID(), status: 'queued' };
    },
    cancelRuns: () => { cancelled += 1; },
  });
  try {
    await assert.rejects(issues.create(workspace.id, { requestId: 'empty' }), /title|description/i);
    const input = { title: '', description: 'Implement CSV export. Include filters.', requestId: 'create-1' };
    const created = await issues.create(workspace.id, input);
    assert.equal(created.issue.identifier, 'MUL-1');
    assert.equal(created.issue.title, 'Implement CSV export.');
    assert.equal(created.issue.status, 'todo');
    const repeated = await issues.create(workspace.id, input);
    assert.equal(repeated.issue.id, created.issue.id);
    assert.equal(issues.list(workspace.id).total, 1);

    const assigned = await issues.create(workspace.id, {
      title: 'Agent task', assigneeType: 'agent', assigneeId: agentId, requestId: 'create-agent',
    });
    assert.equal(assigned.runOutcome?.status, 'queued');
    assert.deepEqual(dispatched, [assigned.issue.id]);

    const terminal = await issues.create(workspace.id, {
      title: 'Already done', status: 'done', assigneeType: 'agent', assigneeId: agentId, requestId: 'create-done',
    });
    assert.equal(terminal.runOutcome?.status, 'blocked');
    assert.equal(dispatched.length, 1);

    await assert.rejects(issues.create(workspace.id, {
      title: 'Missing agent', assigneeType: 'agent', assigneeId: crypto.randomUUID(), requestId: 'create-missing',
    }), /not available/);

    const updated = await issues.update(workspace.id, created.issue.id, {
      expectedRevision: 1, status: 'in_progress', priority: 'high', requestId: 'update-1',
    });
    assert.equal(updated.issue.revision, 2);
    assert.equal(updated.issue.status, 'in_progress');
    await assert.rejects(issues.update(workspace.id, created.issue.id, {
      expectedRevision: 1, title: 'Lost update', requestId: 'update-stale',
    }), (error) => error instanceof RevisionConflictError && error.actualRevision === 2);

    await assert.rejects(issues.delete(workspace.id, terminal.issue.id, { confirm: false, requestId: 'delete-no' }), /confirmation/);
    const deleted = await issues.delete(workspace.id, terminal.issue.id, { confirm: true, requestId: 'delete-yes' });
    assert.equal(deleted.deleted, true);
    assert.equal(cancelled, 1);
    assert.equal(issues.get(workspace.id, terminal.issue.id), null);

    db.close();
    raw = openDatabase({ stateDir });
    db = new HostDatabase(raw);
    workspaces = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' });
    issues = new IssueService(db, workspaces);
    assert.equal(issues.get(workspace.id, 'MUL-1')?.title, 'Implement CSV export.');
    assert.equal(issues.list(workspace.id, { priorities: ['high'] }).items[0]?.id, created.issue.id);
  } finally {
    if (db.db.isOpen) await db.close();
  }
});
