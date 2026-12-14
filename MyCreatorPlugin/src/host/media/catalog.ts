import type { NormalizedChannel } from '../types.ts';
import type { ConnectionProbeResult } from '../creator_api_sdk/types.ts';
import { trimBase } from '../config/store.ts';
import { IMAGE_ID_HINTS } from '../creator_api_sdk/providers/openai.ts';
import { messageOf, redact } from '../creator_api_sdk/core/request.ts';

const MODELS_TTL_MS = 5 * 60 * 1000;

export function createModelCatalog({
  registry,
  request,
  modelCache,
  listSdkModels,
  probeSdkConnection,
}: {
  registry: {
    channelById: (id: string) => NormalizedChannel | undefined;
    requireChannel: (ch: NormalizedChannel | undefined) => NormalizedChannel;
    enabledChannels: () => NormalizedChannel[];
  };
  request: (channel: NormalizedChannel, path: string, opts?: any) => Promise<any>;
  modelCache: Map<string, { at: number; rows: any[] }>;
  listSdkModels: (channel: NormalizedChannel) => any[];
  probeSdkConnection: (channel: NormalizedChannel, signal?: AbortSignal) => Promise<ConnectionProbeResult>;
}) {
  const { channelById, requireChannel, enabledChannels } = registry;

  async function listModels({ category, refresh = false, channelId, signal }: { category?: string; refresh?: boolean; channelId?: string; signal?: AbortSignal } = {}) {
    const rows: any[] = [];
    const targets = channelId ? [requireChannel(channelById(channelId))] : enabledChannels();
    for (const channel of targets) {
      signal?.throwIfAborted();
      if (channel.driver !== 'mote') {
        for (const model of listSdkModels(channel)) rows.push(model);
        continue;
      }
      const cached = modelCache.get(channel.id);
      const fresh = cached && Date.now() - cached.at < MODELS_TTL_MS;
      if (!fresh || refresh) {
        const data = await request(channel, '/media/v1/models', { signal });
        const list = data && Array.isArray(data.data) ? data.data : [];
        modelCache.set(channel.id, { at: Date.now(), rows: list });
      }
      const cachedRows = modelCache.get(channel.id);
      for (const row of (cachedRows ? cachedRows.rows : [])) {
        rows.push({
          id: row.id,
          channelId: channel.id,
          channelName: channel.name,
          driver: channel.driver,
          type: row.type,
          provider: row.provider,
          sync: row.sync === true,
          supportsCancel: row.supports_cancel === true,
          parameters: row.parameters && typeof row.parameters === 'object' ? row.parameters : {},
          references: Array.isArray(row.references) ? row.references : [],
          providerOptions: row.provider_options_schema ?? null,
        });
      }
    }
    return typeof category === 'string' && category !== '' ? rows.filter((row) => row.type === category) : rows;
  }

  function modelInfo(models: any[], modelId: string) {
    return models.find((row) => row.id === modelId) || null;
  }

  async function probeConnection({ driver, baseUrl, apiKey, channelId, signal }: { driver?: string; baseUrl?: string; apiKey?: string; channelId?: string; signal?: AbortSignal } = {}): Promise<ConnectionProbeResult> {
    const stored = channelId ? channelById(channelId) : undefined;
    const effectiveDriver = String(driver || stored?.driver || 'minimax') as NormalizedChannel['driver'];
    const effectiveBase = trimBase(baseUrl || '') || stored?.baseUrl || '';
    const effectiveKey = String(apiKey || '').trim() || stored?.apiKey || '';
    if (effectiveBase === '') throw new Error('base URL is required');
    if (effectiveKey === '') throw new Error('API key is required');
    const channel: NormalizedChannel = {
      id: stored?.id || channelId || effectiveDriver,
      name: stored?.name || effectiveDriver,
      driver: effectiveDriver,
      baseUrl: effectiveBase,
      apiKey: effectiveKey,
      models: stored?.models || [],
      enabled: true,
    };

    try {
      signal?.throwIfAborted();
      if (effectiveDriver !== 'mote') return await probeSdkConnection(channel, signal);
      const data = await request(channel, '/media/v1/models', { signal, timeoutMs: 20000, retries: 0 });
      const rows = Array.isArray(data?.data) ? data.data : [];
      return {
        provider: 'mote',
        models: rows.map((row: any) => {
          const id = String(row?.id || '').trim();
          return {
            id,
            type: typeof row?.type === 'string' ? row.type : IMAGE_ID_HINTS.test(id) ? 'image' : 'other',
          };
        }).filter((row: any) => row.id !== ''),
      };
    } catch (error) {
      signal?.throwIfAborted();
      throw Object.assign(new Error(redact(messageOf(error), effectiveKey)), {
        cause: error,
        code: (error as any)?.code,
      });
    }
  }

  return { listModels, modelInfo, probeConnection };
}
