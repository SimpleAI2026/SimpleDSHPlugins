import { createMiniMaxDriver, probeMiniMaxConnection } from './providers/minimax.ts';
import { createMetasoAdapter } from './providers/metaso.ts';
import { createOpenAiAdapter } from './providers/openai.ts';
import { createVolcengineAdapter } from './providers/volcengine.ts';
import { createAliyunAdapter } from './providers/aliyun.ts';
import { createKlingAdapter } from './providers/kling.ts';
import { createZhipuAdapter } from './providers/zhipu.ts';
import { createViduAdapter } from './providers/vidu.ts';
import { createTencentAdapter } from './providers/tencent.ts';
import { createBaiduAdapter } from './providers/baidu.ts';
import { createGoogleAdapter } from './providers/google.ts';
import { getProviderPreset } from './presets.ts';
import { abortableSleep, messageOf, redact, request, trimBase } from './core/request.ts';
import { PENDING_STATUSES } from './core/tasks.ts';
import { prepareGenerationInput } from './core/input.ts';
import { mediaContractFor } from './core/media-capabilities.ts';
import type { CreatorAdapter, CreatorClient, CreatorClientConfig, GenerateInput, MediaKind, MediaTask, ModelSpec, SDKChannel } from './types.ts';

export function createCreatorClient(config: CreatorClientConfig): CreatorClient {
  const preset = getProviderPreset(config.provider);
  const apiKey = String(config.apiKey || '').trim();
  if (!apiKey) throw new Error(`${preset.name} 需要非空 API Key`);
  const channel: SDKChannel = {
    id: preset.id,
    name: preset.name,
    driver: preset.provider,
    baseUrl: trimBase(config.baseUrl || preset.baseUrl),
    apiKey,
    models: preset.models.map((model) => model.id),
    enabled: true,
    provider: preset.provider,
    authScheme: preset.authScheme,
    headers: { ...(preset.headers || {}), ...(config.headers || {}) },
    timeoutMs: config.timeoutMs,
    fetchImpl: config.fetch,
  };
  const localTasks = new Map<string, { task: MediaTask; channelId: string; at: number }>();
  const pollIntervalMs = Math.max(100, config.pollIntervalMs || 3000);
  let adapter: CreatorAdapter;

  async function getTask(taskId: string, options: { model?: string; type?: MediaKind; signal?: AbortSignal } = {}): Promise<MediaTask> {
    options.signal?.throwIfAborted();
    const id = String(taskId || '').trim();
    if (!id) throw new Error('任务 ID 不能为空');
    const local = localTasks.get(id)?.task;
    if (local && !PENDING_STATUSES.has(local.status)) return local;
    if (!adapter.getTask) {
      if (local) return local;
      throw new Error(`${preset.name} 不支持查询任务 ${id}`);
    }
    const task = await adapter.getTask(channel, id, options);
    localTasks.set(id, { task, channelId: channel.id, at: Date.now() });
    return task;
  }

  async function settle(task: MediaTask, waitSeconds: number, _channel: SDKChannel, signal?: AbortSignal): Promise<MediaTask> {
    if (!PENDING_STATUSES.has(task.status) || waitSeconds <= 0) return task;
    const deadline = Date.now() + waitSeconds * 1000;
    let current = task;
    let queryError: Record<string, unknown> | null = null;
    while (PENDING_STATUSES.has(current.status) && Date.now() < deadline) {
      await abortableSleep(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())), signal);
      try {
        current = await getTask(task.id, { model: task.model, type: task.type, signal });
        queryError = null;
      } catch (error) {
        signal?.throwIfAborted();
        queryError = { message: redact(messageOf(error), apiKey), code: (error as any)?.code, at: Date.now(), failures: 1 };
        break;
      }
    }
    return queryError ? { ...current, queryError } : current;
  }

  if (preset.provider === 'minimax') {
    const driver = createMiniMaxDriver({ request, settle, localTasks });
    adapter = {
      catalog: (current) => driverCatalog(current, preset.models),
      probeConnection: (current, signal) => probeMiniMaxConnection(current, signal),
      generateImage: async (current, input) => driver.generateImage(current, input) as Promise<MediaTask>,
      generateVideo: async (current, input) => driver.generateVideo(current, input) as Promise<MediaTask>,
      getTask: async (current, taskId, options) => driver.queryVideoTask(current, taskId, options?.signal, options?.model) as Promise<MediaTask>,
    };
  } else if (preset.provider === 'openai' || preset.provider === 'siliconflow') {
    adapter = createOpenAiAdapter(localTasks);
  } else {
    const factories = {
      metaso: createMetasoAdapter,
      volcengine: createVolcengineAdapter,
      aliyun: createAliyunAdapter,
      kling: createKlingAdapter,
      zhipu: createZhipuAdapter,
      vidu: createViduAdapter,
      tencent: createTencentAdapter,
      baidu: createBaiduAdapter,
      google: createGoogleAdapter,
    };
    const factory = factories[preset.provider as keyof typeof factories];
    if (!factory) throw new Error(`${preset.name} 的适配器尚未实现`);
    adapter = factory(localTasks);
  }

  function driverCatalog(current: SDKChannel, models: ModelSpec[]): ModelSpec[] {
    void current;
    return models.map((model: any) => ({ ...model, channelId: channel.id, channelName: channel.name, driver: channel.driver }));
  }

  function catalog(): ModelSpec[] {
    return adapter.catalog(channel).map((model) => {
      const mediaContract = mediaContractFor(model, { provider: preset.id, baseUrl: channel.baseUrl });
      return { ...model, mediaContract, references: mediaContract.carriers.length ? model.references : [] };
    });
  }

  function prepare(kind: MediaKind, input: GenerateInput): GenerateInput {
    const id = input.model || (kind === 'image' ? preset.imageModel : preset.videoModel);
    const model = catalog().find((item) => item.type === kind && item.id === id);
    if (!model) throw Object.assign(new Error('当前渠道未提供所选媒体模型'), { code: 'model_unavailable', submissionUnknown: false });
    return prepareGenerationInput(model, input);
  }

  async function generateImage(input: GenerateInput): Promise<MediaTask> {
    if (!adapter.generateImage || !preset.imageModel) throw new Error(`${preset.name} 不支持图片生成`);
    const task = await adapter.generateImage(channel, prepare('image', input));
    return preset.provider !== 'minimax' && (input.waitSeconds || 0) > 0
      ? settle(task, input.waitSeconds!, channel, input.signal)
      : task;
  }

  async function generateVideo(input: GenerateInput): Promise<MediaTask> {
    if (!adapter.generateVideo || !preset.videoModel) throw new Error(`${preset.name} 不支持视频生成，仅提供图片能力`);
    const task = await adapter.generateVideo(channel, prepare('video', input));
    return preset.provider !== 'minimax' && (input.waitSeconds || 0) > 0
      ? settle(task, input.waitSeconds!, channel, input.signal)
      : task;
  }

  return {
    provider: preset.id,
    preset,
    listModels(options = {}) {
      options.signal?.throwIfAborted();
      const rows = catalog();
      return options.type ? rows.filter((model) => model.type === options.type) : rows;
    },
    async discoverModels(options = {}) {
      options.signal?.throwIfAborted();
      if (adapter.discoverModels) return adapter.discoverModels(channel, options.signal);
      return adapter.catalog(channel).map((model) => ({ id: model.id, type: model.type }));
    },
    async probeConnection(options = {}) {
      options.signal?.throwIfAborted();
      if (!adapter.probeConnection) {
        throw Object.assign(new Error(`${preset.name} 暂不支持自动连接探测`), { code: 'probe_unsupported' });
      }
      const result = await adapter.probeConnection(channel, options.signal);
      return { ...result, provider: preset.id };
    },
    validateGeneration(kind, input) { prepare(kind, input); },
    generateImage,
    generateVideo,
    getTask,
    waitForTask: (taskId, options = {}) => settle(
      localTasks.get(taskId)?.task || {
        id: taskId, object: 'media.task', provider: preset.provider, model: options.model || '',
        type: options.type || 'video', status: 'running', progress: 0, created_at: Math.floor(Date.now() / 1000),
        finished_at: null, artifacts: [], error: null, request_id: taskId, channel_id: channel.id,
      },
      options.waitSeconds ?? 60,
      channel,
      options.signal,
    ),
    async cancelTask(taskId, options = {}) {
      if (!adapter.cancelTask) throw new Error(`${preset.name} 不支持远端取消，可中断本地等待`);
      const task = await adapter.cancelTask(channel, taskId, options);
      localTasks.set(taskId, { task, channelId: channel.id, at: Date.now() });
      return task;
    },
  };
}
