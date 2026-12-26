import { isAbsolute } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NormalizedChannel, NormalizedConfig } from '../types.ts';
import { createChannelRegistry } from '../channels/registry.ts';
import { request } from '../channels/request.ts';
import { createMoteDriver } from '../channels/mote.ts';
import { createCreatorClient } from '../creator_api_sdk/index.ts';
import type { CreatorClient, MediaKind, MediaTask } from '../creator_api_sdk/types.ts';
import { createModelCatalog } from './catalog.ts';
import { createMediaTasks } from './tasks.ts';
import { artifactUrlFor, downloadTaskArtifacts, extensionFor, sniffMime } from './artifacts.ts';

export function createMediaService(
  initialConfig: NormalizedConfig,
  getDefaultWorkspaceDir?: () => string | undefined,
  isChannelVerified?: (channelId: string) => boolean,
) {
  const modelCache = new Map<string, { at: number; rows: any[] }>();
  const clientCache = new Map<string, CreatorClient>();
  const localTasks = new Map<string, { task: any; channelId: string; at: number }>();
  const registry = createChannelRegistry(
    initialConfig,
    () => { modelCache.clear(); clientCache.clear(); },
    getDefaultWorkspaceDir,
    isChannelVerified,
  );
  const { configure, status, channels, channelById, requireChannel, channelForModel, resolveOutputDir, getConfig } = registry;

  function createSdkClient(channel: NormalizedChannel): CreatorClient {
    const provider = channel.driver === 'openai-images'
      ? (channel.id === 'siliconflow' ? 'siliconflow' : 'openai')
      : channel.driver === 'minimax' ? (channel.id === 'minimax-cn' ? 'minimax-cn' : 'minimax') : channel.driver;
    return createCreatorClient({
      provider,
      apiKey: channel.apiKey,
      baseUrl: channel.baseUrl,
      pollIntervalMs: getConfig().pollIntervalMs,
    });
  }

  function clientForChannel(channel: NormalizedChannel): CreatorClient {
    const cached = clientCache.get(channel.id);
    if (cached) return cached;
    const client = createSdkClient(channel);
    clientCache.set(channel.id, client);
    return client;
  }

  const { listModels, modelInfo, probeConnection } = createModelCatalog({
    registry, request, modelCache,
    listSdkModels: (channel) => clientForChannel(channel).listModels(),
    probeSdkConnection: (channel, signal) => createSdkClient(channel).probeConnection({ signal }),
  });
  const { getTask, getTasks, cancelTask, settle, localTask } = createMediaTasks({
    request,
    enabledChannels: registry.enabledChannels,
    localTasks,
    getPollIntervalMs: () => getConfig().pollIntervalMs,
    queryMinimaxVideo: (channel, taskId, signal, options) => clientForChannel(channel).getTask(taskId, { signal, ...options }),
    cancelSdkTask: (channel, taskId, signal) => clientForChannel(channel).cancelTask(taskId, { type: 'video', signal }),
  });
  const moteDriver = createMoteDriver({ request, settle });

  async function persistInlineArtifacts(task: MediaTask): Promise<MediaTask> {
    // 只有内联（data:）产物才需要落到产物目录；没有内联产物时不要触碰目录，
    // 否则输出目录不可写会在生成阶段报错，而不是在保存阶段记为保存失败。
    const inlineArtifacts = (task.artifacts || []).filter(
      (artifact) => typeof artifact.url === 'string' && artifact.url.startsWith('data:'),
    );
    if (inlineArtifacts.length === 0) return task;
    const dir = resolveOutputDir();
    await mkdir(dir, { recursive: true });
    for (const [index, artifact] of (task.artifacts || []).entries()) {
      if (typeof artifact.url !== 'string' || !artifact.url.startsWith('data:')) continue;
      const match = /^data:([^;,]+)?;base64,(.*)$/s.exec(artifact.url);
      if (!match) continue;
      const bytes = Buffer.from(match[2] || '', 'base64');
      const mimeType = artifact.mime_type || match[1] || sniffMime(bytes);
      const localPath = join(dir, `${task.id}-${index}.${extensionFor({ mime_type: mimeType })}`);
      await writeFile(localPath, bytes);
      artifact.mime_type = mimeType;
      artifact.local_path = localPath;
      artifact.url = artifactUrlFor(localPath, dir);
      artifact.url_type = 'local';
    }
    return task;
  }

  function sdkInput(input: any): any {
    return {
      ...input,
      onAccepted: async (task: MediaTask) => {
        await persistInlineArtifacts(task);
        localTasks.set(task.id, { task, channelId: task.channel_id, at: Date.now() });
        await input.onAccepted?.(task);
      },
    };
  }

  async function saveArtifacts(task: any, options: { artifactIndex?: number; outputDir?: string; signal?: AbortSignal } = {}) {
    const requestedDir = typeof options.outputDir === 'string' ? options.outputDir.trim() : '';
    if (requestedDir && !isAbsolute(requestedDir)) {
      throw Object.assign(new Error('保存目录必须是绝对路径'), { code: 'invalid_output_dir' });
    }
    return downloadTaskArtifacts(task, requestedDir || resolveOutputDir(), options);
  }

  async function generateImage(input: any) {
    if (input.n !== undefined && input.n !== 1) {
      throw Object.assign(new Error('每个图片任务只支持单图；多张图片请分别创建独立任务'), { code: 'single_image_required' });
    }
    const normalizedInput = { ...input, n: 1 };
    const catalog = normalizedInput.catalog || (await listModels({ category: 'image', signal: normalizedInput.signal }));
    const modelId = normalizedInput.model || getConfig().imageModel || (catalog[0] ? catalog[0].id : '');
    if (modelId === '') throw new Error('没有可用的图片模型，请先配置 MiniMax 或兼容渠道密钥');
    const selectedChannel = normalizedInput.channelId || (!normalizedInput.model ? getConfig().imageChannelId : '');
    const channel = selectedChannel
      ? requireChannel(channelById(selectedChannel))
      : channelForModel(modelId, catalog);

    if (channel.driver === 'mote') {
      return moteDriver.generateImage(channel, { ...normalizedInput, model: modelId });
    }
    return clientForChannel(channel).generateImage(sdkInput({ ...normalizedInput, model: modelId }));
  }

  async function generateVideo(input: any) {
    const catalog = input.catalog || (await listModels({ category: 'video', signal: input.signal }));
    const modelId = input.model || getConfig().videoModel || (catalog[0] ? catalog[0].id : '');
    if (modelId === '') throw new Error('没有可用的视频模型，请先配置 MiniMax 渠道密钥');
    const selectedChannel = input.channelId || (!input.model ? getConfig().videoChannelId : '');
    const channel = selectedChannel
      ? requireChannel(channelById(selectedChannel))
      : channelForModel(modelId, catalog);
    if (channel.driver === 'mote') {
      return moteDriver.generateVideo(channel, { ...input, model: modelId });
    }
    return clientForChannel(channel).generateVideo(sdkInput({ ...input, model: modelId }));
  }

  function validateGeneration(input: any, kind: MediaKind) {
    const channel = requireChannel(channelById(input.channelId));
    if (channel.driver !== 'mote') clientForChannel(channel).validateGeneration?.(kind, input);
  }

  return {
    configure,
    getConfig,
    status,
    channels,
    channelById,
    listModels,
    probeConnection,
    modelInfo,
    validateGeneration,
    generateImage,
    generateVideo,
    getTask,
    getTasks,
    cancelTask,
    settle,
    saveArtifacts,
    resolveOutputDir,
    localTask,
  };
}
