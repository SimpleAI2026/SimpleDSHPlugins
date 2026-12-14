import type { NormalizedChannel } from '../types.ts';
import { trimBase } from '../config/store.ts';
import { minimaxCatalog } from '../channels/minimax.ts';
import { openAiCatalog, openAiModelsPath, IMAGE_ID_HINTS } from '../channels/openai-images.ts';
import { parseBody, platformError, messageOf } from '../channels/request.ts';

const MODELS_TTL_MS = 5 * 60 * 1000;

export function createModelCatalog({
  registry,
  request,
  modelCache,
}: {
  registry: {
    channelById: (id: string) => NormalizedChannel | undefined;
    requireChannel: (ch: NormalizedChannel | undefined) => NormalizedChannel;
    enabledChannels: () => NormalizedChannel[];
  };
  request: (channel: NormalizedChannel, path: string, opts?: any) => Promise<any>;
  modelCache: Map<string, { at: number; rows: any[] }>;
}) {
  const { channelById, requireChannel, enabledChannels } = registry;

  async function listModels({ category, refresh = false, channelId, signal }: { category?: string; refresh?: boolean; channelId?: string; signal?: AbortSignal } = {}) {
    const rows: any[] = [];
    const targets = channelId ? [requireChannel(channelById(channelId))] : enabledChannels();
    for (const channel of targets) {
      signal?.throwIfAborted();
      if (channel.driver === 'minimax') {
        for (const model of minimaxCatalog(channel)) rows.push(model);
        continue;
      }
      if (channel.driver === 'openai-images') {
        for (const model of openAiCatalog(channel)) rows.push(model);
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

  async function discoverModels({ driver, baseUrl, apiKey, channelId }: { driver?: string; baseUrl?: string; apiKey?: string; channelId?: string } = {}) {
    const stored = channelId ? channelById(channelId) : undefined;
    const effectiveDriver = driver === 'minimax' || driver === 'openai-images' || driver === 'mote'
      ? driver
      : stored?.driver || 'minimax';
    const effectiveBase = trimBase(baseUrl || '') || stored?.baseUrl || '';
    const effectiveKey = String(apiKey || '').trim() || stored?.apiKey || '';
    if (effectiveBase === '') throw new Error('base URL is required');
    if (effectiveKey === '') throw new Error('API key is required');

    if (effectiveDriver === 'minimax') {
      // Probe MiniMax API connectivity via video_generation query (non-billable invalid/probe check or files endpoint)
      const probeUrl = `${effectiveBase}/v1/files/list?purpose=video_generation`;
      let response: Response;
      try {
        response = await fetch(probeUrl, {
          headers: { Authorization: `Bearer ${effectiveKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(15000),
        });
      } catch (error) {
        throw new Error(`${probeUrl} · ${messageOf(error)}`);
      }
      const text = await response.text();
      const data = parseBody(text);
      if (!response.ok) throw platformError(response.status, data);
      if (typeof data?.base_resp?.status_code === 'number' && data.base_resp.status_code !== 0) {
        throw new Error(`MiniMax 鉴权失败 (${data.base_resp.status_code}): ${data.base_resp.status_msg || '请检查 API Key'}`);
      }
      const models = minimaxCatalog({ id: stored?.id || 'minimax', name: stored?.name || 'MiniMax', driver: 'minimax', baseUrl: effectiveBase, apiKey: '', models: stored?.models || [], enabled: true });
      return {
        url: probeUrl,
        models: models.map((m) => ({ id: m.id, type: m.type })),
        image: models.filter((m) => m.type === 'image').map((m) => m.id),
        video: models.filter((m) => m.type === 'video').map((m) => m.id),
      };
    }

    const url = effectiveDriver === 'mote' ? `${effectiveBase}/media/v1/models` : effectiveBase + openAiModelsPath(effectiveBase);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${effectiveKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      throw new Error(`${url} · ${messageOf(error)}`);
    }
    const text = await response.text();
    const data = parseBody(text);
    if (!response.ok) throw platformError(response.status, data);
    const rows = data && Array.isArray(data.data) ? data.data : [];
    const models = rows
      .map((row: any) => {
        const id = String((row && row.id) || '').trim();
        if (id === '') return null;
        const type = row && typeof row.type === 'string' ? row.type : IMAGE_ID_HINTS.test(id) ? 'image' : 'other';
        return { id, type };
      })
      .filter(Boolean);
    return {
      url,
      models,
      image: models.filter((row: any) => row.type === 'image').map((row: any) => row.id),
      video: models.filter((row: any) => row.type === 'video').map((row: any) => row.id),
    };
  }

  return { listModels, modelInfo, discoverModels };
}
