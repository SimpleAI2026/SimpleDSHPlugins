import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { CatalogService } from '../src/host/modules/issue/catalog-service.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('projects, labels, filters, built-in views, and pagination share the same issue data', async (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-catalog-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const raw = openDatabase({ stateDir });
  const db = new HostDatabase(raw);
  const workspaces = new WorkspaceService(db, { defaultName: 'Multica', issuePrefix: 'MUL' });
  const workspace = workspaces.initialize();
  const owner = workspaces.localMember(workspace.id)!;
  const issues = new IssueService(db, workspaces);
  const catalogs = new CatalogService(db);
  try {
    const projectInput = { workspaceId: workspace.id, name: 'Core', requestId: 'project-1' };
    const project = await catalogs.createProject(projectInput);
    await catalogs.createProject(projectInput);
    assert.equal(catalogs.listProjects(workspace.id).length, 1);
    const label = await catalogs.createLabel({ workspaceId: workspace.id, name: 'backend', color: '#2f5f45', requestId: 'label-1' });
    const first = (await issues.create(workspace.id, {
      title: 'Human issue', priority: 'high', projectId: project.id, labelIds: [label.id], requestId: 'issue-1',
    })).issue;
    const second = (await issues.create(workspace.id, { title: 'Agent issue', priority: 'low', requestId: 'issue-2' })).issue;
    const third = (await issues.create(workspace.id, { title: 'Running export', priority: 'urgent', requestId: 'issue-3' })).issue;
    const runtimeId = crypto.randomUUID();
    const agentId = crypto.randomUUID();
    const now = new Date().toISOString();
    raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(runtimeId, workspace.id, 'machine', 'Local', 'claude', 'online', now, now);
    raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(agentId, workspace.id, owner.id, 'Builder', runtimeId, 'worktree', 'isolated-autonomous', now, now);
    await issues.update(workspace.id, first.id, { expectedRevision: 1, assigneeType: 'member', assigneeId: owner.id, requestId: 'assign-1' });
    await issues.update(workspace.id, second.id, { expectedRevision: 1, assigneeType: 'agent', assigneeId: agentId, requestId: 'assign-2' });
    await issues.update(workspace.id, third.id, { expectedRevision: 1, assigneeType: 'agent', assigneeId: agentId, requestId: 'assign-3' });
    raw.prepare(`INSERT INTO runs (id,workspace_id,issue_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(crypto.randomUUID(), workspace.id, third.id, agentId, runtimeId, 'running', 'assigned', 'Run export', 'worktree', '/tmp/not-used', 'isolated-autonomous', now, now);

    assert.equal(issues.list(workspace.id, { statuses: ['todo'] }).total, 3);
    assert.equal(issues.list(workspace.id, { priorities: ['high'] }).items[0]?.id, first.id);
    assert.equal(issues.list(workspace.id, { projectId: project.id, labelIds: [label.id] }).items[0]?.id, first.id);
    assert.equal(issues.list(workspace.id, { assigneeType: 'agent' }).total, 2);
    assert.equal(issues.list(workspace.id, { query: 'MUL-1' }).items[0]?.id, first.id);
    assert.equal(issues.list(workspace.id, { view: 'working' }).items[0]?.id, third.id);
    assert.equal(issues.list(workspace.id, { view: 'my-work', memberId: owner.id }).total, 3);
    await issues.subscribe(workspace.id, second.id, owner.id, false);
    assert.deepEqual(issues.list(workspace.id, { view: 'subscribed', memberId: owner.id }).items.map((item) => item.id).sort(), [first.id, third.id].sort());
    const page = issues.list(workspace.id, { limit: 1, cursor: 0 });
    assert.equal(page.items.length, 1);
    assert.equal(page.nextCursor, 1);
    assert.equal(issues.list(workspace.id, { limit: 1, cursor: page.nextCursor! }).items[0]?.id === page.items[0]?.id, false);
  } finally {
    await db.close();
  }
});
