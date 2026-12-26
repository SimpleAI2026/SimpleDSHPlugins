import assert from 'node:assert/strict';
import test from 'node:test';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { ProviderAdapter, ProviderExecutionInput } from '../src/host/agent/providers/types.ts';
import type { ModelDescriptor } from '../src/shared/runtime-protocol/index.ts';
import { createInboxFixture } from './inbox-fixture.ts';

test('Run model snapshot survives Agent edits and retries; stale catalog blocks prompt before adapter start', async (t) => {
  const fixture = createInboxFixture(t);
  const now = new Date().toISOString();
  const items: ModelDescriptor[] = [{ id: 'model-a', label: 'Model A', isDefault: true, efforts: [{ id: 'high', label: 'High' }] }];
  const runtimeId = crypto.randomUUID();
  fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,capabilities_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(runtimeId, fixture.workspace.id, 'snapshot-machine', 'Local', 'kimi', 'online', JSON.stringify({ modelCatalogState: { items, status: 'ready', updatedAt: now, checkedAt: now, error: null } }), now, now);
  const agentId = crypto.randomUUID();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,instructions,runtime_id,model,reasoning_effort,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(agentId, fixture.workspace.id, fixture.owner.id, 'Snapshot Agent', '', runtimeId, 'model-a', 'high', 'in_place', process.cwd(), 'default', now, now);
  const issue = await fixture.issue('Snapshot issue');
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => process.cwd(), allowInPlace: true, isolatedAutonomy: true,
  });

  const firstResult = await runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: agentId, prompt: 'first', triggerType: 'assigned', inPlaceAuthorized: true, allowConcurrent: true });
  assert.equal(firstResult.status, 'queued');
  const firstRun = firstResult.run!;
  assert.equal(firstRun.model, 'model-a');
  assert.equal(firstRun.reasoningEffort, 'high');

  fixture.raw.prepare('UPDATE agents SET model=?,reasoning_effort=? WHERE id=?').run('model-new', 'low', agentId);

  const calls: ProviderExecutionInput[] = [];
  const adapter: ProviderAdapter = {
    id: 'kimi',
    async execute(input) {
      calls.push(input);
      return {
        pid: null, processStartedAt: null,
        events: (async function* () { yield { type: 'message' as const, content: 'done', delta: false }; })(),
        result: Promise.resolve({ status: 'completed', output: 'done', error: null, durationMs: 1, sessionId: 'session-a', continuity: input.sessionId ? 'resumed' : 'new', usage: { 'model-a': { inputTokens: 1, outputTokens: 1 } }, effectiveModel: 'model-a', effectiveReasoningEffort: input.reasoningEffort }),
        steer: async () => ({ accepted: false }), interrupt: async () => ({ accepted: true }), stop: async () => ({ confirmed: true, forced: false, diagnostics: [] }),
      };
    },
  };
  const permissions = new RunPermissionService(fixture.db, runs, { allowInPlace: true, isolatedAutonomy: true, confirm: async () => true });
  const supervisor = new AgentSupervisor(fixture.db, runs, {
    prepare: async () => ({ actualPath: process.cwd() }), existing: () => null, release: () => {}, summarize: async () => ({}),
  } as any, permissions, {
    stateDir: fixture.stateDir, eventMaxBytes: 65536, resolveAdapter: () => adapter, loadSecrets: async () => ({}),
  });

  const claimed = (await runs.transition(fixture.workspace.id, firstRun.id, 'dispatched', { lease: `lease-${firstRun.id}` })).run;
  await supervisor.execute(claimed);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.model, 'model-a');
  assert.equal(calls[0]!.reasoningEffort, 'high');
  const finished = runs.get(fixture.workspace.id, firstRun.id)!;
  assert.equal(finished.status, 'completed');
  assert.equal(finished.model, 'model-a');
  assert.equal(finished.effectiveModel, 'model-a');

  const retryRun = await runs.retry(fixture.workspace.id, firstRun.id, { inPlaceAuthorized: true });
  assert.equal(retryRun.model, 'model-a', 'retry uses immutable original snapshot instead of edited Agent model');
  assert.equal(retryRun.reasoningEffort, 'high');
  await runs.cancel(fixture.workspace.id, retryRun.id);

  const currentCatalog = JSON.parse((fixture.raw.prepare('SELECT capabilities_json FROM runtimes WHERE id=?').get(runtimeId) as { capabilities_json: string }).capabilities_json);
  currentCatalog.modelCatalogState.items = [{ id: 'other-model', label: 'Other', isDefault: true, efforts: [] }];
  fixture.raw.prepare('UPDATE runtimes SET capabilities_json=? WHERE id=?').run(JSON.stringify(currentCatalog), runtimeId);
  const stale = await runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: agentId, prompt: 'second', triggerType: 'assigned', inPlaceAuthorized: true, allowConcurrent: true });
  assert.equal(stale.status, 'queued');
  const staleClaimed = (await runs.transition(fixture.workspace.id, stale.run!.id, 'dispatched', { lease: `lease-${stale.run!.id}` })).run;
  await supervisor.execute(staleClaimed);
  assert.equal(calls.length, 1, 'adapter and prompt must not start when verified catalog rejects snapshot model');
  const failed = runs.get(fixture.workspace.id, stale.run!.id)!;
  assert.equal(failed.status, 'failed');
  assert.equal(failed.failureReason, 'model_error');
});
