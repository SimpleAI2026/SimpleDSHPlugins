import type { ProviderId } from './creator_api_sdk/types.ts';

export type CreatorMode = 'image' | 'video' | 'inspiration' | 'game' | 'novel';

export type ChannelDriver = Exclude<ProviderId, 'openai' | 'siliconflow'> | 'openai-images' | 'mote';

export interface ChannelConfig {
  id: string;
  name?: string;
  driver?: ChannelDriver;
  baseUrl?: string;
  apiKey?: string;
  models?: string[];
  enabled?: boolean;
}

export interface MyCreatorPluginConfig {
  channels?: ChannelConfig[];
  imageModel?: string;
  videoModel?: string;
  imageChannelId?: string;
  videoChannelId?: string;
  /** AI 会话派发所用模型：DeepSeek 路由 id；空表示跟随 DSH 默认。 */
  agentProvider?: string;
  /** AI 会话派发所用模型 id；空表示跟随 DSH 默认。 */
  agentModel?: string;
  /** AI 会话派发所用推理等级；空表示跟随模型默认。 */
  agentReasoningEffort?: string;
  /** 控制台生成结果是否由 Host 后台自动保存；缺省与历史配置均为开启。 */
  autoSaveEnabled?: boolean;
  outputDir?: string;
  stateDir?: string;
  pollIntervalMs?: number;
  requestTimeoutMs?: number;
  allowNonLocalhostProxy?: boolean;
  confirmSpending?: boolean;
  trustedHosts?: string[];
  baseUrl?: string;
  apiKey?: string;
}

export interface NormalizedChannel {
  id: string;
  name: string;
  driver: ChannelDriver;
  baseUrl: string;
  apiKey: string;
  models: string[];
  enabled: boolean;
}

export interface NormalizedConfig {
  channels: NormalizedChannel[];
  imageModel: string;
  videoModel: string;
  imageChannelId: string;
  videoChannelId: string;
  agentProvider: string;
  agentModel: string;
  agentReasoningEffort: string;
  autoSaveEnabled: boolean;
  outputDir: string;
  stateDir: string;
  pollIntervalMs: number;
  requestTimeoutMs: number;
  allowNonLocalhostProxy: boolean;
  confirmSpending: boolean;
  trustedHosts: string[];
}

export interface UiCommand {
  seq: number;
  action: 'open' | 'close';
  mode?: CreatorMode;
  workspace?: string;
  updatedAt: number;
}

export interface ClientHeartbeat {
  clientId: string;
  mainSlotReady: boolean;
  layoutAvailable: boolean;
  activePanelId: string | null;
  activeMode: CreatorMode;
  activeWorkspace: string;
  activeSessionId: string;
  lastSeenAt: number;
}
