import Schema from '@deepseek-ai/schemastery';
import type { ChannelConfig, MyCreatorPluginConfig } from '../types.ts';
import { listProviderPresets } from '../creator_api_sdk/presets.ts';

export const DEFAULT_CHANNELS: ChannelConfig[] = listProviderPresets().map((preset) => ({
  id: preset.id,
  name: preset.name,
  driver: (preset.provider === 'openai' || preset.provider === 'siliconflow' ? 'openai-images' : preset.id) as ChannelConfig['driver'],
  baseUrl: preset.baseUrl,
  apiKey: '',
  models: [...new Set(preset.models.map((model) => model.id))],
  enabled: preset.id === 'minimax',
}));

export const ChannelSchema: Schema<ChannelConfig> = Schema.object({
  id: Schema.string().required(),
  name: Schema.string(),
  driver: Schema.union(['minimax', 'minimax-cn', 'metaso', 'volcengine', 'aliyun', 'kling', 'zhipu', 'vidu', 'tencent', 'baidu', 'google', 'openai-images', 'mote']).default('minimax'),
  baseUrl: Schema.string(),
  apiKey: Schema.string().default(''),
  models: Schema.array(Schema.string()).default([]),
  enabled: Schema.boolean().default(true),
});

export const Config: Schema<MyCreatorPluginConfig> = Schema.object({
  channels: Schema.array(ChannelSchema).default(DEFAULT_CHANNELS),
  imageModel: Schema.string().default('image-01'),
  videoModel: Schema.string().default('MiniMax-Hailuo-2.3'),
  imageChannelId: Schema.string().default(''),
  videoChannelId: Schema.string().default(''),
  agentProvider: Schema.string().default(''),
  agentModel: Schema.string().default(''),
  agentReasoningEffort: Schema.string().default(''),
  autoSaveEnabled: Schema.boolean().default(true),
  outputDir: Schema.string().default(''),
  stateDir: Schema.string().default(''),
  pollIntervalMs: Schema.number().min(500).max(60000).default(3000),
  requestTimeoutMs: Schema.number().min(1000).max(600000).default(60000),
  allowNonLocalhostProxy: Schema.boolean().default(false),
  confirmSpending: Schema.boolean().default(false),
  trustedHosts: Schema.array(Schema.string()).default([]),
  baseUrl: Schema.string(),
  apiKey: Schema.string(),
});

export function assertValidConfig(raw: MyCreatorPluginConfig | undefined): void {
  if (!raw || typeof raw !== 'object') return;
  if (typeof raw.pollIntervalMs === 'number' && (!Number.isFinite(raw.pollIntervalMs) || raw.pollIntervalMs < 500)) {
    throw new Error(`Invalid MyCreatorPlugin config: pollIntervalMs must be >= 500 (got ${raw.pollIntervalMs})`);
  }
  if (typeof raw.requestTimeoutMs === 'number' && (!Number.isFinite(raw.requestTimeoutMs) || raw.requestTimeoutMs < 1000)) {
    throw new Error(`Invalid MyCreatorPlugin config: requestTimeoutMs must be >= 1000 (got ${raw.requestTimeoutMs})`);
  }
  if (typeof raw.baseUrl === 'string' && raw.baseUrl.trim() !== '') {
    assertHttpUrl(raw.baseUrl.trim(), 'baseUrl');
  }
  if (Array.isArray(raw.channels)) {
    for (const ch of raw.channels) {
      if (!ch || typeof ch !== 'object') throw new Error('Invalid MyCreatorPlugin config: channel entry must be an object');
      if (typeof ch.baseUrl === 'string' && ch.baseUrl.trim() !== '') {
        assertHttpUrl(ch.baseUrl.trim(), `channels[${ch.id || '?'}].baseUrl`);
      }
    }
  }
  if (Array.isArray(raw.trustedHosts)) {
    for (const entry of raw.trustedHosts) {
      if (typeof entry !== 'string' || !entry.trim() || /[\s/?#]/.test(entry.trim())) {
        throw new Error(`Invalid MyCreatorPlugin config: invalid trustedHosts entry "${String(entry)}"`);
      }
    }
  }
}

export function assertHttpUrl(value: string, field: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid MyCreatorPlugin config: ${field} must be a valid URL ("${value}")`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid MyCreatorPlugin config: ${field} must use http or https protocol`);
  }
}
