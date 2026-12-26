import assert from 'node:assert/strict';
import test from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials';
import { createSecretStore, redactError, redactText } from '../src/host/secrets.ts';

function credentialContext(records = new Map<string, CredentialRecord>()) {
  const service = {
    readRecord: async (key: string) => records.get(key),
    modifyRecord: async (key: string, mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>) => {
      const next = await mutate(records.get(key));
      if (next) records.set(key, next);
      return next;
    },
    deleteRecord: async (key: string) => { records.delete(key); },
  };
  return { records, ctx: { get: (name: string) => name === 'credentials' ? service : undefined } as unknown as Context };
}

test('persists agent environment values through credentials without exposing them', async () => {
  const { ctx, records } = credentialContext();
  const store = createSecretStore(ctx);
  const agentId = crypto.randomUUID();
  const saved = await store.saveAgentEnv(agentId, { TOKEN: 'secret-token', REGION: 'local' }, { persist: true });
  assert.deepEqual(saved, { configured: true, keys: ['REGION', 'TOKEN'], persistent: true });
  assert.equal(records.size, 1);
  assert.deepEqual(await store.loadAgentEnv(agentId), { TOKEN: 'secret-token', REGION: 'local' });
  const summary = await store.describeAgentEnv(agentId);
  assert.equal(summary.persistent, true);
  assert.ok(!JSON.stringify(summary).includes('secret-token'));
  await store.saveAgentEnv(agentId, { TOKEN: '' }, { persist: true });
  assert.equal((await store.loadAgentEnv(agentId)).TOKEN, 'secret-token');
  assert.equal(await store.redactAgentText(agentId, 'provider failed: secret-token'), 'provider failed: [REDACTED]');
  await store.saveAgentEnv(agentId, {}, { persist: true, deleteKeys: ['TOKEN'] });
  assert.deepEqual(await store.loadAgentEnv(agentId), { REGION: 'local' });
  await store.deleteAgentEnv(agentId);
  assert.equal(records.size, 0);
});

test('requires credentials for persistence and supports explicit process-only secrets', async () => {
  const store = createSecretStore({ get: () => undefined } as unknown as Context);
  const agentId = crypto.randomUUID();
  await assert.rejects(store.saveAgentEnv(agentId, { TOKEN: 'must-not-persist' }, { persist: true }), /credentials service/);
  const result = await store.saveAgentEnv(agentId, { TOKEN: 'volatile-token' }, { persist: false });
  assert.equal(result.persistent, false);
  assert.equal((await store.describeAgentEnv(agentId)).persistent, false);
  assert.equal((await store.loadAgentEnv(agentId)).TOKEN, 'volatile-token');
  assert.equal(redactText('volatile-token failed', ['volatile-token']), '[REDACTED] failed');
  assert.equal(redactError(new Error('volatile-token'), ['volatile-token']).message, '[REDACTED]');
  assert.ok(!JSON.stringify(result).includes('volatile-token'));
});
