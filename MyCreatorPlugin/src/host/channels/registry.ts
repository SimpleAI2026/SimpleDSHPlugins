import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { MyCreatorPluginConfig, NormalizedChannel, NormalizedConfig } from '../types.ts';
import { normalizeConfig } from '../config/store.ts';
import { listProviderPresets } from '../creator_api_sdk/presets.ts';

export function createChannelRegistry(
  initialConfig: NormalizedConfig,
  onClearCache: () => void,
  getDefaultWorkspaceDir?: () => string | undefined,
  isChannelVerified?: (channelId: string) => boolean,
) {
  let config: NormalizedConfig = initialConfig;

  function configure(patch: Partial<MyCreatorPluginConfig> | undefined): NormalizedConfig {
    if (!patch || typeof patch !== 'object') return config;
    config = normalizeConfig({ ...config, ...patch });
    onClearCache();
    return config;
  }

  function getConfig(): NormalizedConfig {
    return config;
  }

  function enabledChannels(): NormalizedChannel[] {
    return config.channels.filter((ch) => ch.enabled && ch.apiKey !== '' && ch.baseUrl !== '');
  }

  function channelById(id: string): NormalizedChannel | undefined {
    const key = String(id || '').trim();
    return config.channels.find((ch) => ch.id === key || ch.name === key);
  }

  function requireChannel(channel: NormalizedChannel | undefined): NormalizedChannel {
    if (!channel) throw new Error('channel not found');
    if (!channel.enabled) throw new Error(`channel "${channel.name}" is disabled`);
    if (!channel.apiKey) throw new Error(`channel "${channel.name}" has no API key`);
    if (!channel.baseUrl) throw new Error(`channel "${channel.name}" has no baseUrl`);
    return channel;
  }

  function channelForModel(modelId: string, catalog: Array<{ id: string; channelId: string }>): NormalizedChannel {
    const match = catalog.find((item) => item.id === modelId);
    if (match) {
      const ch = channelById(match.channelId);
      if (ch && ch.enabled && ch.apiKey) return ch;
    }
    const candidates = enabledChannels();
    if (candidates.length === 0) {
      throw new Error('尚未配置可用媒体渠道密钥，请在 MyCreator 渠道设置或 cordis.patch.yml 中配置');
    }
    return candidates[0]!;
  }

  function channels({ includeSecrets = false } = {}) {
    return config.channels.map((ch) => {
      const base = {
        id: ch.id,
        name: ch.name,
        driver: ch.driver,
        baseUrl: ch.baseUrl,
        models: ch.models,
        enabled: ch.enabled,
        configured: ch.apiKey !== '',
        verified: ch.apiKey !== '' && Boolean(isChannelVerified?.(ch.id)),
      };
      return includeSecrets ? { ...base, apiKey: ch.apiKey } : base;
    });
  }

  function status() {
    const active = enabledChannels();
    return {
      configured: active.length > 0,
      channels: channels({ includeSecrets: false }),
      imageModel: config.imageModel,
      videoModel: config.videoModel,
      imageChannelId: config.imageChannelId,
      videoChannelId: config.videoChannelId,
      agentProvider: config.agentProvider,
      agentModel: config.agentModel,
      agentReasoningEffort: config.agentReasoningEffort,
      autoSaveEnabled: config.autoSaveEnabled,
      outputDirConfigured: config.outputDir,
      outputDir: resolveOutputDir(),
      pollIntervalMs: config.pollIntervalMs,
      confirmSpending: config.confirmSpending,
      providerPresets: listProviderPresets(),
    };
  }

  function resolveOutputDir(): string {
    if (config.outputDir) return resolve(config.outputDir);
    const ws = getDefaultWorkspaceDir?.();
    if (ws && ws.trim()) return join(resolve(ws.trim()), 'mycreator-output');
    return join(config.stateDir || join(homedir(), '.dsh', 'plugins', 'dsh-mycreator-plugin'), 'output');
  }

  return {
    configure,
    getConfig,
    enabledChannels,
    channelById,
    requireChannel,
    channelForModel,
    channels,
    status,
    resolveOutputDir,
  };
}
