import type { Context } from '@deepseek-ai/cordis';
import { credentialKey, type ApiKeyRecord, type CredentialProvider } from '@deepseek-ai/dsh-credentials';

export class SecretStoreError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function redactText(text: string, secrets: Iterable<string>): string {
  const values = [...new Set([...secrets].filter((value) => value.length >= 4))].sort((a, b) => b.length - a.length);
  let result = text;
  for (const value of values) result = result.replaceAll(value, '[REDACTED]');
  return result;
}

export function redactError(cause: unknown, secrets: Iterable<string>): Error {
  const message = cause instanceof Error ? cause.message : String(cause);
  const error = new Error(redactText(message, secrets));
  error.name = cause instanceof Error ? cause.name : 'Error';
  return error;
}

export interface SecretSummary {
  configured: boolean;
  keys: string[];
  persistent: boolean;
}

export function createSecretStore(ctx: Context) {
  const volatile = new Map<string, Record<string, string>>();

  function credentials(): CredentialProvider | undefined {
    return ctx.get('credentials') as unknown as CredentialProvider | undefined;
  }

  function key(agentId: string) {
    return credentialKey('multica', `agent-${agentId}`);
  }

  async function persisted(agentId: string): Promise<Record<string, string> | undefined> {
    const service = credentials();
    if (!service) return undefined;
    const record = await service.readRecord(key(agentId));
    if (record?.kind !== 'api-key' || !record.env) return undefined;
    return { ...record.env };
  }

  return {
    async saveAgentEnv(
      agentId: string,
      values: Record<string, string>,
      options: { persist: boolean; deleteKeys?: string[] },
    ): Promise<SecretSummary> {
      const existing = (await persisted(agentId)) ?? volatile.get(agentId) ?? {};
      const next = { ...existing };
      for (const [name, value] of Object.entries(values)) {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new SecretStoreError('invalid_env_name', `Invalid environment variable name: ${name}`);
        if (value === '') continue;
        next[name] = value;
      }
      for (const name of options.deleteKeys ?? []) delete next[name];
      if (options.persist) {
        const service = credentials();
        if (!service) throw new SecretStoreError('credentials_unavailable', 'Persistent secrets require the DSH credentials service');
        await service.modifyRecord(key(agentId), async () => ({
          kind: 'api-key',
          ...(Object.keys(next).length ? { env: next } : {}),
        }));
        volatile.delete(agentId);
      } else {
        volatile.set(agentId, next);
      }
      return { configured: Object.keys(next).length > 0, keys: Object.keys(next).sort(), persistent: options.persist };
    },

    async loadAgentEnv(agentId: string): Promise<Record<string, string>> {
      const stored = await persisted(agentId);
      return { ...(volatile.get(agentId) ?? stored ?? {}) };
    },

    async describeAgentEnv(agentId: string): Promise<SecretSummary> {
      const stored = await persisted(agentId);
      const persistent = !volatile.has(agentId) && stored !== undefined;
      const value = volatile.get(agentId) ?? stored;
      return { configured: Boolean(value && Object.keys(value).length), keys: Object.keys(value ?? {}).sort(), persistent };
    },

    async deleteAgentEnv(agentId: string): Promise<void> {
      volatile.delete(agentId);
      await credentials()?.deleteRecord(key(agentId));
    },

    async redactAgentText(agentId: string, text: string): Promise<string> {
      const env = await this.loadAgentEnv(agentId);
      return redactText(text, Object.values(env));
    },
  };
}

export type SecretStore = ReturnType<typeof createSecretStore>;
export type { ApiKeyRecord };
