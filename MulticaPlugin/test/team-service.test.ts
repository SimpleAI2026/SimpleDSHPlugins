import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials';
import type { ProviderId } from '../src/shared/runtime-protocol/index.ts';
import { createSecretStore } from '../src/host/secrets.ts';
import { AgentService, type AgentInput } from '../src/host/modules/team/agent-service.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function credentials(records = new Map<string, CredentialRecord>()) {
  const service = {
    readRecord: async (key: string) => records.get(key),
    modifyRecord: async (key: string, mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>) => {
      const next = await mutate(records.get(key));
      if (next) records.set(key, next);
      return next;
    },
    deleteRecord: async (key: string) => { records.delete(key); },
  };
  return {
    records,
    ctx: { get: (name: string) => name === 'credentials' ? service : undefined } as unknown as Context,
  };
}

function setup(t: TestContext, withCredentials = true) {
  const fixture = createInboxFixture(t);
  const credential = credentials();
  const secrets = createSecretStore(withCredentials ? credential.ctx : { get: () => undefined } as unknown as Context);
  const cancelled: string[] = [];
  const agents = new AgentService(fixture.db, {
    secrets,
    cancelRuns: async (_workspaceId, agentId) => {
      cancelled.push(agentId);
      return 0;
    },
  });
  return { ...fixture, agents, secrets, credential, cancelled };
}

function input(name: string, runtimeId: string | null, overrides: Partial<AgentInput> = {}): AgentInput {
  return {
    name,
    description: null,
    instructions: 'Review the requested change.',
    runtimeId,
    model: null,
    customArgs: [],
    maxConcurrentTasks: 2,
    workdirMode: 'worktree',
    workdirPath: null,
    permissionMode: 'default',
    ...overrides,
  };
}

function runtime(fixture: ReturnType<typeof setup>, provider: ProviderId, status: 'online' | 'offline' | 'unavailable' = 'online', models: string[] = []) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runtimes (
    id,workspace_id,machine_id,machine_name,provider,status,capabilities_json,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
    id, fixture.workspace.id, 'machine', 'Local', provider, status,
    JSON.stringify({ models }), now, now,
  );
  return id;
}

test('Agent create, idempotency, editing, copying, model validation and protocol argument filtering', async (t) => {
  const fixture = setup(t);
  const requestId = crypto.randomUUID();
  const created = await fixture.agents.create(fixture.workspace.id, {
    ...input('Reviewer', fixture.runtimeId, {
      customArgs: ['--output-format', 'json', '--verbose'],
      maxConcurrentTasks: 4,
      workdirPath: process.cwd(),
    }),
    requestId,
  });
  assert.equal(created.agent.name, 'Reviewer');
  assert.deepEqual(created.agent.customArgs, ['--verbose']);
  assert.deepEqual(created.blockedArgs, ['--output-format']);
  assert.equal(created.agent.maxConcurrentTasks, 4);
  assert.equal(created.agent.workdirPath, process.cwd());
  const repeated = await fixture.agents.create(fixture.workspace.id, {
    ...input('Reviewer', fixture.runtimeId, { customArgs: ['--output-format', 'json', '--verbose'] }),
    requestId,
  });
  assert.equal(repeated.agent.id, created.agent.id);
  assert.equal((await fixture.agents.list(fixture.workspace.id)).filter((agent) => agent.name === 'Reviewer').length, 1);
  await assert.rejects(
    fixture.agents.create(fixture.workspace.id, { ...input('reviewer', fixture.runtimeId), requestId: crypto.randomUUID() }),
    /already exists/,
  );
  await assert.rejects(
    fixture.agents.create(fixture.workspace.id, { ...input('Relative path', fixture.runtimeId, { workdirPath: './relative' }), requestId: crypto.randomUUID() }),
    /must be absolute/,
  );

  const codexRuntime = runtime(fixture, 'codex', 'offline', ['codex-test']);
  await fixture.agents.update(fixture.workspace.id, created.agent.id, { model: 'claude-test', requestId: crypto.randomUUID() });
  const switched = await fixture.agents.update(fixture.workspace.id, created.agent.id, { runtimeId: codexRuntime, requestId: crypto.randomUUID() });
  assert.equal(switched.agent.runtimeStatus, 'offline');
  assert.equal(switched.agent.model, null);
  await assert.rejects(
    fixture.agents.update(fixture.workspace.id, created.agent.id, { model: 'not-in-catalog', requestId: crypto.randomUUID() }),
    /not in the detected Runtime catalog/,
  );
  const codexArgs = await fixture.agents.update(fixture.workspace.id, created.agent.id, {
    customArgs: ['app-server', '--listen', 'stdio://', '--no-alt-screen'],
    requestId: crypto.randomUUID(),
  });
  assert.deepEqual(codexArgs.agent.customArgs, ['--no-alt-screen']);
  assert.deepEqual(codexArgs.blockedArgs, ['--listen', 'app-server']);

  const antigravityRuntime = runtime(fixture, 'antigravity');
  const antigravity = await fixture.agents.create(fixture.workspace.id, {
    ...input('Gravity reviewer', antigravityRuntime, {
      customArgs: ['--conversation', 'other', '--output-format=json', '--sandbox'],
    }),
    requestId: crypto.randomUUID(),
  });
  assert.deepEqual(antigravity.agent.customArgs, ['--sandbox']);
  assert.deepEqual(antigravity.blockedArgs, ['--conversation', '--output-format']);

  await fixture.agents.setEnvironment(fixture.workspace.id, created.agent.id, {
    values: { API_TOKEN: 'copy-must-not-include-this' },
    persist: true,
  });
  const copied = await fixture.agents.copy(fixture.workspace.id, created.agent.id, 'Reviewer copy', crypto.randomUUID());
  assert.equal(copied.agent.instructions, 'Review the requested change.');
  assert.equal(copied.agent.environment.configured, false);
  assert.equal((await fixture.secrets.loadAgentEnv(copied.agent.id)).API_TOKEN, undefined);
  assert.throws(() => fixture.agents.get(crypto.randomUUID(), created.agent.id), /Agent not found/);
});

test('Agent environment stays masked, preserves empty submissions, deletes explicitly and supports process-only fallback', async (t) => {
  const fixture = setup(t);
  const agent = (await fixture.agents.create(fixture.workspace.id, {
    ...input('Secrets', fixture.runtimeId), requestId: crypto.randomUUID(),
  })).agent;
  const saved = await fixture.agents.setEnvironment(fixture.workspace.id, agent.id, {
    values: { API_TOKEN: 'sensitive-token', EMPTY_ON_SAVE: '' },
    persist: true,
  });
  assert.deepEqual(saved, { configured: true, keys: ['API_TOKEN'], persistent: true });
  assert.ok(!JSON.stringify(saved).includes('sensitive-token'));
  const reopened = await fixture.agents.get(fixture.workspace.id, agent.id);
  assert.deepEqual(reopened.environment, { configured: true, keys: ['API_TOKEN'], persistent: true });
  assert.ok(!JSON.stringify(reopened).includes('sensitive-token'));
  assert.ok(!JSON.stringify(fixture.raw.prepare('SELECT * FROM agents WHERE id=?').get(agent.id)).includes('sensitive-token'));

  await fixture.agents.setEnvironment(fixture.workspace.id, agent.id, { values: { API_TOKEN: '' }, persist: true });
  assert.equal((await fixture.secrets.loadAgentEnv(agent.id)).API_TOKEN, 'sensitive-token');
  const secretIssue = await fixture.issue('Redact provider stderr');
  const runId = fixture.run(secretIssue.id);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => process.cwd(),
    allowInPlace: false,
    isolatedAutonomy: false,
  });
  fixture.raw.prepare('UPDATE runs SET agent_id=?,issue_id=NULL WHERE id=?').run(agent.id, runId);
  await runs.appendEvent(fixture.workspace.id, runId, 'claude', 'stderr', {
    type: 'error', message: 'provider rejected sensitive-token',
  }, { secrets: Object.values(await fixture.secrets.loadAgentEnv(agent.id)) });
  const event = runs.events(fixture.workspace.id, runId)[0]!;
  assert.ok(!JSON.stringify(event).includes('sensitive-token'));
  assert.ok(JSON.stringify(event).includes('[REDACTED]'));
  assert.equal(await fixture.secrets.redactAgentText(agent.id, 'stderr: sensitive-token'), 'stderr: [REDACTED]');
  await fixture.agents.setEnvironment(fixture.workspace.id, agent.id, { values: {}, persist: true, deleteKeys: ['API_TOKEN'] });
  assert.equal((await fixture.agents.get(fixture.workspace.id, agent.id)).environment.configured, false);

  const volatile = setup(t, false);
  const volatileAgent = (await volatile.agents.create(volatile.workspace.id, {
    ...input('Volatile secrets', volatile.runtimeId), requestId: crypto.randomUUID(),
  })).agent;
  await assert.rejects(
    volatile.agents.setEnvironment(volatile.workspace.id, volatileAgent.id, { values: { TOKEN: 'must-not-persist' }, persist: true }),
    /credentials service/,
  );
  const processOnly = await volatile.agents.setEnvironment(volatile.workspace.id, volatileAgent.id, {
    values: { TOKEN: 'volatile-token' }, persist: false,
  });
  assert.equal(processOnly.persistent, false);
  assert.equal((await volatile.agents.get(volatile.workspace.id, volatileAgent.id)).environment.persistent, false);
  assert.equal((await volatile.secrets.loadAgentEnv(volatileAgent.id)).TOKEN, 'volatile-token');
});

test('Agent archive cancels active Runs, blocks dispatch, preserves history and validates restore', async (t) => {
  const fixture = setup(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => process.cwd(),
    allowInPlace: false,
    isolatedAutonomy: true,
  });
  const agents = new AgentService(fixture.db, {
    secrets: fixture.secrets,
    cancelRuns: async (workspaceId, agentId) => {
      const active = runs.list(workspaceId, { agentId, limit: 200 }).filter((run) => ['queued', 'dispatched', 'running'].includes(run.status));
      for (const run of active) await runs.cancel(workspaceId, run.id);
      return active.length;
    },
  });
  const issue = await fixture.issue('Archive an active Agent');
  const dispatched = runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'assigned',
    prompt: issue.title,
  });
  const archived = await agents.archive(fixture.workspace.id, fixture.agentId);
  assert.equal(archived.cancelledRuns, 1);
  assert.ok(archived.agent.archivedAt);
  assert.equal(runs.get(fixture.workspace.id, dispatched.runId!)?.status, 'cancelled');
  assert.equal(runs.dispatch({
    workspaceId: fixture.workspace.id,
    issueId: issue.id,
    assigneeType: 'agent',
    assigneeId: fixture.agentId,
    triggerType: 'manual',
    prompt: issue.title,
  }).status, 'blocked');
  assert.equal((await agents.list(fixture.workspace.id, true)).some((agent) => agent.id === fixture.agentId), true);

  await agents.create(fixture.workspace.id, { ...input('Builder', fixture.runtimeId), requestId: crypto.randomUUID() });
  await assert.rejects(agents.restore(fixture.workspace.id, fixture.agentId), /already exists/);
  const replacement = (await agents.list(fixture.workspace.id)).find((agent) => agent.name === 'Builder')!;
  await agents.archive(fixture.workspace.id, replacement.id);
  fixture.raw.prepare('UPDATE runtimes SET status=? WHERE id=?').run('offline', fixture.runtimeId);
  await assert.rejects(agents.restore(fixture.workspace.id, fixture.agentId), /online Runtime/);
  fixture.raw.prepare('UPDATE runtimes SET status=? WHERE id=?').run('online', fixture.runtimeId);
  const restored = await agents.restore(fixture.workspace.id, fixture.agentId);
  assert.equal(restored.agent.archivedAt, null);
});

test('archive refuses to report success while active Run cancellation is unavailable', async (t) => {
  const fixture = setup(t);
  const issue = await fixture.issue('Cancellation required');
  fixture.run(issue.id, 'queued');
  const agents = new AgentService(fixture.db, { secrets: fixture.secrets });
  await assert.rejects(agents.archive(fixture.workspace.id, fixture.agentId), /must stop before archiving/);
  assert.equal((await agents.get(fixture.workspace.id, fixture.agentId)).archivedAt, null);
});

test('reasoning effort persists, copies, clears on model/runtime changes and filters Kimi/DSH managed args', async (t) => {
  const fixture = setup(t);
  const now = new Date().toISOString();
  const runtimeId = crypto.randomUUID();
  const catalog = [
    { id: 'provider/model-a', label: 'Model A', isDefault: true, efforts: [{ id: 'low', label: 'Low' }, { id: 'high', label: 'High' }] },
    { id: 'provider/model-b', label: 'Model B', isDefault: false, efforts: [{ id: 'medium', label: 'Medium' }] },
  ];
  fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,capabilities_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(runtimeId, fixture.workspace.id, 'm', 'Local', 'kimi', 'online', JSON.stringify({ models: catalog.map((item) => item.id), modelCatalogState: { items: catalog, status: 'ready', updatedAt: now, checkedAt: now, error: null } }), now, now);

  const created = await fixture.agents.create(fixture.workspace.id, {
    ...input('Kimi Agent', runtimeId, { model: 'provider/model-a', reasoningEffort: 'high', customArgs: ['acp', '--model', 'override', '--safe', 'yes'] }),
    requestId: crypto.randomUUID(),
  });
  assert.equal(created.agent.reasoningEffort, 'high');
  assert.deepEqual(created.agent.customArgs, ['--safe', 'yes']);
  assert.deepEqual(created.blockedArgs, ['--model', 'acp']);

  const copied = await fixture.agents.copy(fixture.workspace.id, created.agent.id, 'Kimi Copy', crypto.randomUUID());
  assert.equal(copied.agent.model, 'provider/model-a');
  assert.equal(copied.agent.reasoningEffort, 'high');

  const switchedModel = await fixture.agents.update(fixture.workspace.id, created.agent.id, { model: 'provider/model-b', requestId: crypto.randomUUID() });
  assert.equal(switchedModel.agent.model, 'provider/model-b');
  assert.equal(switchedModel.agent.reasoningEffort, null);
  await assert.rejects(fixture.agents.update(fixture.workspace.id, created.agent.id, { model: 'provider/model-b', reasoningEffort: 'high', requestId: crypto.randomUUID() }), /not supported/);

  await fixture.agents.update(fixture.workspace.id, created.agent.id, { model: 'provider/model-a', reasoningEffort: 'low', requestId: crypto.randomUUID() });
  const switchedRuntime = await fixture.agents.update(fixture.workspace.id, created.agent.id, { runtimeId: fixture.runtimeId, requestId: crypto.randomUUID() });
  assert.equal(switchedRuntime.agent.model, null);
  assert.equal(switchedRuntime.agent.reasoningEffort, null);

  const dshRuntime = runtime(fixture, 'dsh', 'online');
  const dshAgent = await fixture.agents.create(fixture.workspace.id, { ...input('DSH Agent', dshRuntime, { customArgs: ['--profile', 'default', '--stdio', '--safe'] }), requestId: crypto.randomUUID() });
  assert.deepEqual(dshAgent.agent.customArgs, ['--safe']);
  assert.deepEqual(dshAgent.blockedArgs, ['--profile', '--stdio']);
});

test('Agent workdir strategy defaults to auto and round-trips fixed choices through update and copy', async (t) => {
  const fixture = setup(t);
  const { workdirMode: _omitted, ...withoutMode } = input('Auto default', fixture.runtimeId);
  const created = await fixture.agents.create(fixture.workspace.id, { ...withoutMode, requestId: crypto.randomUUID() } as never);
  assert.equal(created.agent.workdirMode, 'auto');
  const columns = () => ({ ...fixture.raw.prepare('SELECT workdir_mode,workdir_auto FROM agents WHERE id=?').get(created.agent.id) as object });
  assert.deepEqual(columns(), { workdir_mode: 'worktree', workdir_auto: 1 });

  for (const workdirMode of ['in_place', 'auto', 'worktree'] as const) {
    const updated = await fixture.agents.update(fixture.workspace.id, created.agent.id, { workdirMode, requestId: crypto.randomUUID() });
    assert.equal(updated.agent.workdirMode, workdirMode);
    const copied = await fixture.agents.copy(fixture.workspace.id, created.agent.id, `Copy ${workdirMode}`, crypto.randomUUID());
    assert.equal(copied.agent.workdirMode, workdirMode);
  }
  await fixture.agents.update(fixture.workspace.id, created.agent.id, { workdirMode: 'auto', requestId: crypto.randomUUID() });
  const renamed = await fixture.agents.update(fixture.workspace.id, created.agent.id, { name: 'Renamed', requestId: crypto.randomUUID() });
  assert.equal(renamed.agent.workdirMode, 'auto', 'an update without workdirMode keeps the strategy');
});
