import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { ModelCatalogResult, ModelDescriptor } from '../src/shared/runtime-protocol/index.ts';
import { ProviderRegistry, RuntimeService } from '../src/host/agent/providers/registry.ts';
import { discoverBuiltInModels, parseAntigravityCatalog, parseClaudeCatalog, parseCodexCatalog } from '../src/host/agent/providers/models.ts';
import type { ProviderAdapter } from '../src/host/agent/providers/types.ts';
import { createTeamActions } from '../src/host/modules/team/actions.ts';
import { createInboxFixture } from './inbox-fixture.ts';

test('runtime.models discovers and persists ModelDescriptors, keeps legacy values on failure and exposes a Host action', async (t: TestContext) => {
  const fixture = createInboxFixture(t);
  const registry = new ProviderRegistry({ machineId: 'm', enabledProviders: [] });
  let catalog: ModelCatalogResult = {
    status: 'ready',
    items: [
      { id: 'route-a/kimi-k2', label: 'Kimi K2 A', provider: 'route-a', isDefault: true, efforts: [{ id: 'high', label: 'High' }], defaultEffort: 'high' },
      { id: 'route-b/kimi-k2', label: 'Kimi K2 B', provider: 'route-b', isDefault: false, efforts: [] },
    ],
    error: null,
  };
  const adapter: ProviderAdapter = {
    id: 'kimi',
    execute: () => { throw new Error('not used'); },
    models: async () => {
      if (catalog.status === 'error') throw new Error(catalog.error ?? 'login expired');
      return catalog;
    },
  };
  registry.register(adapter);
  const runtimes = new RuntimeService(fixture.db, registry);
  const runtimeId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,capabilities_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(runtimeId, fixture.workspace.id, 'm', 'Local', 'kimi', 'online', JSON.stringify({ models: ['legacy-model'], modelCatalogState: { items: [{ id: 'legacy-model', label: 'legacy-model', isDefault: false, efforts: [] }], status: 'unavailable', updatedAt: null, checkedAt: null, error: null } }), now, now);

  const initial = runtimes.list(fixture.workspace.id).find((item) => item.id === runtimeId)!;
  assert.equal(initial.modelCatalogStatus, 'unavailable');
  assert.deepEqual(initial.models, ['legacy-model']);

  const updated = await runtimes.models(fixture.workspace.id, runtimeId);
  assert.equal(updated.modelCatalogStatus, 'ready');
  assert.deepEqual(updated.models, ['route-a/kimi-k2', 'route-b/kimi-k2']);
  assert.equal(updated.modelCatalogItems?.[0]?.id, 'route-a/kimi-k2');
  const firstUpdatedAt = updated.modelCatalogUpdatedAt;
  assert.ok(firstUpdatedAt);

  catalog = { status: 'error', items: [], error: 'login expired token=secret-should-not-be-logged' };
  const failed = await runtimes.models(fixture.workspace.id, runtimeId);
  assert.equal(failed.modelCatalogStatus, 'error');
  assert.equal(failed.modelCatalogUpdatedAt, firstUpdatedAt, 'failed discovery must not refresh catalog verification time');
  assert.equal(failed.models[0], 'route-a/kimi-k2');
  assert.equal(failed.modelCatalogItems?.length, 2);

  const actions = createTeamActions({} as any, runtimes, { localMember: () => null } as any, {} as any);
  const response = await actions['runtime.models']!.handle({ id: runtimeId }, { workspaceId: fixture.workspace.id, requestId: crypto.randomUUID() } as any);
  assert.equal((response as { id: string }).id, runtimeId);
});

test('dedicated built-in model parsers preserve defaults and per-model reasoning levels', async () => {
  const claude = parseClaudeCatalog([
    JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: 'other', response: { models: [{ value: 'wrong' }] } } }),
    JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: 'multica-list-models', response: { models: [
      { value: 'default', resolvedModel: 'claude-sonnet-5', displayName: 'Sonnet', supportsEffort: true, supportedEffortLevels: ['low', 'high'] },
      { value: 'opus', resolvedModel: 'claude-opus-5', displayName: 'Opus', supportsEffort: true, supportedEffortLevels: ['max'] },
      { value: 'disabled', displayName: 'Disabled', disabled: true },
    ] } } }),
  ].join('\n'));
  assert.deepEqual(claude.map((item) => item.id), ['claude-sonnet-5', 'claude-opus-5']);
  assert.equal(claude[0]?.isDefault, true);
  assert.deepEqual(claude[0]?.efforts.map((item) => item.id), ['low', 'high']);

  const codex = parseCodexCatalog(JSON.stringify({ models: [
    { slug: 'gpt-a', display_name: 'GPT A', default_reasoning_level: 'medium', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] },
    { slug: 'gpt-hidden', visibility: 'hide' },
  ] }));
  assert.equal(codex.length, 1);
  assert.equal(codex[0]?.defaultEffort, 'medium');

  const antigravity = parseAntigravityCatalog('gemini-pro\tGemini Pro\ngemini-pro\tDuplicate\ngemini-flash\tGemini Flash\n');
  assert.deepEqual(antigravity.map((item) => item.id), ['gemini-pro', 'gemini-flash']);
});

test('discoverBuiltInModels uses provider-specific protocol arguments rather than --models', async () => {
  const calls: Array<{ args: string[]; stdin?: string }> = [];
  const run = async (options: { args: string[]; stdin?: string }) => {
    calls.push({ args: options.args, stdin: options.stdin });
    if (options.args[0] === '--version') return { code: 0, stdout: 'codex 0.130.0\n', stderr: '', timedOut: false, cleanupConfirmed: true };
    if (options.args[0] === 'debug') return { code: 0, stdout: JSON.stringify({ models: [{ slug: 'codex-live', display_name: 'Codex Live' }] }), stderr: '', timedOut: false, cleanupConfirmed: true };
    return { code: 0, stdout: '', stderr: '', timedOut: false, cleanupConfirmed: true };
  };
  const result = await discoverBuiltInModels('codex', '/fake/codex', { run: run as any });
  assert.equal(result.status, 'ready');
  assert.deepEqual(calls[1]?.args, ['debug', 'models']);
  assert.ok(calls.every((call) => !call.args.includes('--models')));
});
