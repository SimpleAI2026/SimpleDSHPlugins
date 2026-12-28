import assert from 'node:assert/strict';
import test from 'node:test';
import { RunRepository } from '../src/host/modules/run/repository.ts';
import { createInboxFixture } from './inbox-fixture.ts';

test('run.list projects the owning issue identifier without changing other run queries', async (t) => {
  const fixture = createInboxFixture(t);
  const issue = await fixture.issue('Projected run');
  const runId = fixture.run(issue.id);
  const chatRunId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runs (id,workspace_id,issue_id,agent_id,runtime_id,status,trigger_type,trigger_id,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
    VALUES (?,?,NULL,?,?,'completed','chat',?,'Hello','worktree','/tmp/not-used','isolated-autonomous',?,?)`)
    .run(chatRunId, fixture.workspace.id, fixture.agentId, fixture.runtimeId, crypto.randomUUID(), now, now);
  const repository = new RunRepository(fixture.raw);
  const listed = repository.list(fixture.workspace.id);
  assert.equal(listed.find((run) => run.id === runId)?.issueIdentifier, issue.identifier);
  assert.equal(listed.find((run) => run.id === chatRunId)?.issueIdentifier, null);
  assert.equal(listed.find((run) => run.id === runId)?.prompt, 'Fixture run');
  const single = repository.get(fixture.workspace.id, runId);
  assert.equal(single?.issueIdentifier, undefined, 'single-run reads keep their existing shape');
  assert.deepEqual(repository.list(fixture.workspace.id, { agentId: fixture.agentId }).map((run) => run.id).sort(), [runId, chatRunId].sort());
  assert.deepEqual(repository.list(fixture.workspace.id, { issueId: issue.id }).map((run) => run.id), [runId]);
});
