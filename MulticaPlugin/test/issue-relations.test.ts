import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('relations reject cycles, release dependents, and batch updates report partial failure', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-relations-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const raw = openDatabase({ stateDir });
  const db = new HostDatabase(raw);
  const workspaces = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' });
  const workspace = workspaces.initialize();
  const owner = workspaces.localMember(workspace.id)!;
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const now = new Date().toISOString();
  raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(runtimeId, workspace.id, 'machine', 'Local', 'claude', 'online', now, now);
  raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(agentId, workspace.id, owner.id, 'Builder', runtimeId, 'worktree', 'isolated-autonomous', now, now);
  const dispatched: string[] = [];
  const issues = new IssueService(db, workspaces, {
    dispatch: (input) => { dispatched.push(input.issueId); return { status: 'queued' };
    },
  });
  try {
    const a = (await issues.create(workspace.id, { title: 'Blocker A', requestId: 'a' })).issue;
    const b = (await issues.create(workspace.id, { title: 'Dependent B', requestId: 'b' })).issue;
    const c = (await issues.create(workspace.id, { title: 'Human C', assigneeType: 'member', assigneeId: owner.id, requestId: 'c' })).issue;
    await issues.addBlocker(workspace.id, b.id, a.id, 'relation-b-a');
    await issues.addBlocker(workspace.id, c.id, a.id, 'relation-c-a');
    await assert.rejects(issues.addBlocker(workspace.id, a.id, b.id, 'cycle'), /cycle/);
    await assert.rejects(issues.addBlocker(workspace.id, a.id, a.id, 'self'), /itself/);
    const assigned = await issues.update(workspace.id, b.id, { expectedRevision: 1, assigneeType: 'agent', assigneeId: agentId, requestId: 'assign-b' });
    assert.equal(assigned.runOutcome?.status, 'blocked');
    assert.equal(dispatched.length, 0);
    const completed = await issues.update(workspace.id, a.id, { expectedRevision: 1, status: 'done', requestId: 'complete-a' });
    assert.equal(completed.released.some((item) => item.issueId === b.id), true);
    assert.deepEqual(dispatched, [b.id]);
    const memberNotice = raw.prepare(`SELECT count(*) AS count FROM event_outbox WHERE type='issue.blockers_done' AND entity_id=?`).get(c.id) as { count: number };
    assert.equal(memberNotice.count, 1);

    const batch = await issues.batchUpdate(workspace.id, [b.id, c.id, crypto.randomUUID()], {
      status: 'in_progress',
      expectedRevisions: { [b.id]: 2, [c.id]: 1 },
      requestId: 'batch-1',
    });
    assert.equal(batch.succeeded, 2);
    assert.equal(batch.failed, 1);
    assert.equal(issues.get(workspace.id, b.id)?.status, 'in_progress');
    assert.equal(issues.get(workspace.id, c.id)?.status, 'in_progress');

    await issues.update(workspace.id, b.id, { expectedRevision: 3, parentIssueId: c.id, requestId: 'parent-b-c' });
    await assert.rejects(issues.update(workspace.id, c.id, { expectedRevision: 2, parentIssueId: b.id, requestId: 'parent-c-b' }), /cycle/);
    const removed = await issues.removeBlocker(workspace.id, b.id, a.id, 'remove-b-a');
    assert.equal(removed.removed, true);
    assert.equal(issues.get(workspace.id, b.id)?.blockedCount, 0);
  } finally {
    await db.close();
  }
});
