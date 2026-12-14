import { isAbsolute } from 'node:path';
import type { NormalizedConfig } from '../types.ts';
import { createChannelRegistry } from '../channels/registry.ts';
import { request } from '../channels/request.ts';
import { createMiniMaxDriver } from '../channels/minimax.ts';
import { createOpenAiImages } from '../channels/openai-images.ts';
import { createMoteDriver } from '../channels/mote.ts';
import { createModelCatalog } from './catalog.ts';
import { createMediaTasks } from './tasks.ts';
import { downloadTaskArtifacts } from './artifacts.ts';

export function createMediaService(
  initialConfig: NormalizedConfig,
  getDefaultWorkspaceDir?: () => string | undefined,
) {
  const modelCache = new Map<string, { at: number; rows: any[] }>();
  const localTasks = new Map<string, { task: any; channelId: string; at: number }>();
  const registry = createChannelRegistry(initialConfig, () => modelCache.clear(), getDefaultWorkspaceDir);
  const { configure, status, channels, channelById, requireChannel, channelForModel, resolveOutputDir, getConfig } = registry;
  const { listModels, modelInfo, discoverModels } = createModelCatalog({ registry, request, modelCache });

  let minimaxDriver: ReturnType<typeof createMiniMaxDriver>;
  const { getTask, getTasks, cancelTask, settle, localTask } = createMediaTasks({
    request,
    enabledChannels: registry.enabledChannels,
    localTasks,
    getPollIntervalMs: () => getConfig().pollIntervalMs,
    queryMinimaxVideo: (channel, taskId, signal) => minimaxDriver.queryVideoTask(channel, taskId, signal),
  });

  minimaxDriver = createMiniMaxDriver({ request, settle, localTasks });
  const openAi = createOpenAiImages({ request, resolveOutputDir, localTasks });
  const moteDriver = createMoteDriver({ request, settle });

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

    if (channel.driver === 'minimax') {
      return minimaxDriver.generateImage(channel, { ...normalizedInput, model: modelId });
    }
    if (channel.driver === 'openai-images') {
      if (normalizedInput.references?.length) {
        throw new Error(`渠道 "${channel.name}" 的 OpenAI Images 驱动不支持参考图`);
      }
      return openAi.generateImage(channel, { ...normalizedInput, model: modelId });
    }
    return moteDriver.generateImage(channel, { ...normalizedInput, model: modelId });
  }

  async function generateVideo(input: any) {
    const catalog = input.catalog || (await listModels({ category: 'video', signal: input.signal }));
    const modelId = input.model || getConfig().videoModel || (catalog[0] ? catalog[0].id : '');
    if (modelId === '') throw new Error('没有可用的视频模型，请先配置 MiniMax 渠道密钥');
    const selectedChannel = input.channelId || (!input.model ? getConfig().videoChannelId : '');
    const channel = selectedChannel
      ? requireChannel(channelById(selectedChannel))
      : channelForModel(modelId, catalog);
    if (channel.driver === 'minimax') {
      return minimaxDriver.generateVideo(channel, { ...input, model: modelId });
    }
    if (channel.driver === 'mote') {
      return moteDriver.generateVideo(channel, { ...input, model: modelId });
    }
    throw new Error(`渠道 "${channel.name}" 不支持视频生成`);
  }

  return {
    configure,
    getConfig,
    status,
    channels,
    channelById,
    listModels,
    discoverModels,
    modelInfo,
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
