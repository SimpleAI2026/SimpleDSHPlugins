import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { InboxService } from '../src/host/modules/inbox/service.ts';
import { IssueService } from '../src/host/modules/issue/service.ts';
import { CommentService } from '../src/host/modules/issue/comment-service.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

export function createInboxFixture(t: TestContext) {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-inbox-'));
  const raw = openDatabase({ stateDir });
  const db = new HostDatabase(raw);
  t.after(async () => {
    await db.close();
    rmSync(stateDir, { recursive: true, force: true });
  });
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
  const inbox = new InboxService(db);
  const issues = new IssueService(db, workspaces, { notifications: inbox, stateDir });
  const comments = new CommentService(db, workspaces, issues, inbox);
  return {
    db, raw, stateDir, workspace, workspaces, owner, runtimeId, agentId, inbox, issues, comments,
    async issue(title: string) {
      return (await issues.create(workspace.id, { title, requestId: `create-${crypto.randomUUID()}` })).issue;
    },
    async agentComment(issueId: string, content = 'Agent update', mentionOwner = false) {
      return comments.add(workspace.id, {
        issueId,
        content,
        authorType: 'agent',
        authorId: agentId,
        mentions: mentionOwner ? [{ type: 'member', id: owner.id }] : [],
        requestId: `comment-${crypto.randomUUID()}`,
      });
    },
    run(issueId: string, status = 'running') {
      const runId = crypto.randomUUID();
      raw.prepare(`INSERT INTO runs (id,workspace_id,issue_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,trigger_member_id,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(runId, workspace.id, issueId, agentId, runtimeId, status, 'assigned', 'Fixture run', 'worktree', '/tmp/not-used', 'isolated-autonomous', owner.id, now, now);
      return runId;
    },
  };
}
