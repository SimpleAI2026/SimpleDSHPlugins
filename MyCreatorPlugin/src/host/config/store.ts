import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import type { ChannelConfig, ChannelDriver, MyCreatorPluginConfig, NormalizedChannel, NormalizedConfig } from '../types.ts';
import { assertHttpUrl, DEFAULT_CHANNELS } from './schema.ts';
import { getProviderPreset, listProviderPresets } from '../creator_api_sdk/presets.ts';
import type { createMediaService } from '../media/service.ts';
import { createConnectionVerificationStore } from './verification.ts';
import { agentModelPreference, assertAgentModelPreference } from '../llm/agent-model.ts';

export const PACKAGE_NAME = 'dsh-mycreator-plugin';
export const DEFAULT_MINIMAX_BASE_URL = 'https://api.minimax.io';
export const DEFAULT_IMAGE_MODEL = 'image-01';
export const DEFAULT_VIDEO_MODEL = 'MiniMax-Hailuo-2.3';
const CHANNEL_DRIVERS = new Set<ChannelDriver>(['minimax', 'minimax-cn', 'metaso', 'volcengine', 'aliyun', 'kling', 'zhipu', 'vidu', 'tencent', 'baidu', 'google', 'openai-images', 'mote']);
const PROVIDER_PRESET_IDS = new Set<string>(listProviderPresets().map((preset) => String(preset.id)));
const AGENT_MODEL_KEYS = ['agentProvider', 'agentModel', 'agentReasoningEffort'] as const;

export function trimBase(url: string): string {
  return String(url || '').trim().replace(/\/+$/, '');
}

export function resolveDefaultStateDir(environment: NodeJS.ProcessEnv = process.env): string {
  const dshHome = typeof environment.DSH_HOME === 'string' && environment.DSH_HOME.trim()
    ? environment.DSH_HOME.trim()
    : join(homedir(), '.dsh');
  return resolve(dshHome, 'plugins', PACKAGE_NAME);
}

export function normalizeChannel(raw: ChannelConfig | undefined, index = 0): NormalizedChannel | null {
  if (!raw || typeof raw !== 'object') return null;
  const driver: ChannelDriver = raw.driver && CHANNEL_DRIVERS.has(raw.driver) ? raw.driver : 'minimax';
  const defaultBase = driver === 'minimax' ? DEFAULT_MINIMAX_BASE_URL
    : driver === 'minimax-cn' ? 'https://api.minimax.cn'
      : driver !== 'mote' && driver !== 'openai-images' ? getProviderPreset(driver).baseUrl : '';
  const baseUrl = trimBase(typeof raw.baseUrl === 'string' && raw.baseUrl.trim() ? raw.baseUrl : defaultBase);
  if (baseUrl !== '') assertHttpUrl(baseUrl, `channels[${index}].baseUrl`);
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim()
    : `${driver}-${index + 1}`;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id;
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const models = Array.isArray(raw.models)
    ? [...new Set(raw.models.map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean))]
    : [];
  const enabled = raw.enabled !== false;
  return { id, name, driver, baseUrl, apiKey, models, enabled };
}

export function normalizeConfig(
  raw: MyCreatorPluginConfig | undefined,
  environment: NodeJS.ProcessEnv = process.env,
): NormalizedConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  let channels: NormalizedChannel[] = [];
  if (Array.isArray(src.channels)) {
    channels = src.channels
      .map((ch, idx) => normalizeChannel(ch, idx))
      .filter((ch): ch is NormalizedChannel => ch !== null);
  }
  if (channels.length === 0) {
    if (typeof src.baseUrl === 'string' && src.baseUrl.trim()) {
      const legacy = normalizeChannel({ id: 'custom', name: 'Custom', driver: 'minimax', baseUrl: src.baseUrl.trim(), apiKey: src.apiKey || '', enabled: true }, 0);
      if (legacy) channels.push(legacy);
    } else {
      channels = DEFAULT_CHANNELS
        .map((ch, idx) => normalizeChannel(ch, idx))
        .filter((ch): ch is NormalizedChannel => ch !== null);
    }
  } else if (typeof src.apiKey === 'string' && src.apiKey.trim() !== '' && channels[0] && !channels[0].apiKey) {
    channels[0] = { ...channels[0], apiKey: src.apiKey.trim() };
  }
  // Provider presets are usable as soon as they hold a complete credential;
  // the legacy `enabled` flag must not keep a configured provider hidden.
  channels = channels.map((ch) => (
    PROVIDER_PRESET_IDS.has(ch.id) && ch.apiKey !== '' && ch.baseUrl !== ''
      ? { ...ch, enabled: true }
      : ch
  ));

  const stateDir = typeof src.stateDir === 'string' && src.stateDir.trim()
    ? resolve(src.stateDir.trim())
    : resolveDefaultStateDir(environment);

  const pollIntervalMs = Number.isFinite(src.pollIntervalMs)
    ? Math.max(500, Math.min(60000, Math.trunc(src.pollIntervalMs as number)))
    : 3000;
  const requestTimeoutMs = Number.isFinite(src.requestTimeoutMs)
    ? Math.max(1000, Math.min(600000, Math.trunc(src.requestTimeoutMs as number)))
    : 60000;

  // AI 模型偏好：provider 与 model 同为空或同非空；等级只在两者都非空时保留。
  const agentProvider = typeof src.agentProvider === 'string' ? src.agentProvider.trim() : '';
  const agentModel = typeof src.agentModel === 'string' ? src.agentModel.trim() : '';
  const agentReasoningEffort = agentProvider && agentModel && typeof src.agentReasoningEffort === 'string'
    ? src.agentReasoningEffort.trim()
    : '';

  return {
    channels,
    imageModel: typeof src.imageModel === 'string' && src.imageModel.trim() ? src.imageModel.trim() : DEFAULT_IMAGE_MODEL,
    videoModel: typeof src.videoModel === 'string' && src.videoModel.trim() ? src.videoModel.trim() : DEFAULT_VIDEO_MODEL,
    imageChannelId: typeof src.imageChannelId === 'string' ? src.imageChannelId.trim() : '',
    videoChannelId: typeof src.videoChannelId === 'string' ? src.videoChannelId.trim() : '',
    agentProvider,
    agentModel,
    agentReasoningEffort,
    autoSaveEnabled: src.autoSaveEnabled !== false,
    outputDir: typeof src.outputDir === 'string' ? src.outputDir.trim() : '',
    stateDir,
    pollIntervalMs,
    requestTimeoutMs,
    allowNonLocalhostProxy: src.allowNonLocalhostProxy === true,
    confirmSpending: src.confirmSpending === true,
    trustedHosts: Array.isArray(src.trustedHosts)
      ? [...new Set(src.trustedHosts.map((h) => (typeof h === 'string' ? h.trim().toLowerCase() : '')).filter(Boolean))]
      : [],
  };
}

export interface ConfigStore {
  readonly stateDir: string;
  readonly overlayPath: string;
  readonly submissionsDir: string;
  resolveConfig(raw: MyCreatorPluginConfig | undefined, ctx?: any): Promise<NormalizedConfig>;
  canEditConfig(ctx: any): boolean;
  isChannelVerified(channelId: string): boolean;
  markChannelVerified(channelId: string): boolean;
  saveConfig(ctx: any, media: any, patch: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> }>;
}

/**
 * Writable runtime state lives under `$DSH_HOME/plugins/dsh-mycreator-plugin`
 * (or configured `stateDir`), NEVER inside the package installation directory.
 */
export function createConfigStore(
  initialStateDir?: string,
  environment: NodeJS.ProcessEnv = process.env,
): ConfigStore {
  const stateDir = initialStateDir && initialStateDir.trim()
    ? resolve(initialStateDir.trim())
    : resolveDefaultStateDir(environment);
  const overlayPath = join(stateDir, 'state.json');
  const submissionsDir = join(stateDir, 'submissions');
  const verification = createConnectionVerificationStore(stateDir);

  function readOverlay(): Record<string, unknown> {
    try {
      const parsed = JSON.parse(readFileSync(overlayPath, 'utf8'));
      return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  function writeOverlay(patch: Record<string, unknown>): Record<string, unknown> {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    const next = { ...readOverlay(), ...patch };
    writeFileSync(overlayPath, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    return next;
  }

  function findConfigEditorEntry(editor: any): any {
    try {
      const entries = editor?.entries?.();
      if (!Array.isArray(entries)) return undefined;
      return entries.find((entry: any) => {
        const name = entry?.name ?? entry?.options?.name ?? entry?.data?.name;
        return name === PACKAGE_NAME;
      });
    } catch {
      return undefined;
    }
  }

  function canEditConfig(ctx: any): boolean {
    const editor = ctx?.get?.('configEditor');
    return Boolean(editor && findConfigEditorEntry(editor));
  }

  async function resolveFromCredentials(ctx: any, keyName: string): Promise<string> {
    const creds = ctx?.get?.('credentials');
    if (creds) {
      try {
        if (typeof creds.resolve === 'function') {
          const hit = await creds.resolve(keyName);
          if (typeof hit?.value === 'string' && hit.value.trim()) return hit.value.trim();
        }
        if (typeof creds.get === 'function') {
          const value = await creds.get(keyName);
          if (typeof value === 'string' && value.trim()) return value.trim();
        }
      } catch {
        /* ignore unavailable credential */
      }
    }
    const envVal = environment[keyName];
    return typeof envVal === 'string' ? envVal.trim() : '';
  }

  async function resolveConfig(raw: MyCreatorPluginConfig | undefined, ctx?: any): Promise<NormalizedConfig> {
    const overlay = readOverlay();
    const base = normalizeConfig(raw, environment);
    const merged = normalizeConfig({ ...base, ...overlay, stateDir }, environment);
    if (merged.channels.every((ch) => ch.apiKey === '')) {
      const resolved = new Map<string, string>();
      for (const preset of listProviderPresets()) {
        const key = await resolveFromCredentials(ctx, preset.envVar);
        if (key) resolved.set(preset.id, key);
      }
      merged.channels = merged.channels.map((ch) => {
        const presetId = ch.id === 'minimax-cn' ? 'minimax-cn' : ch.id;
        const direct = resolved.get(presetId);
        if (direct) return { ...ch, apiKey: direct, enabled: true };
        if (ch.driver === 'minimax' && resolved.has('minimax')) return { ...ch, apiKey: resolved.get('minimax')! };
        if (ch.driver === 'openai-images' && ch.id !== 'siliconflow' && resolved.has('openai')) return { ...ch, apiKey: resolved.get('openai')!, enabled: true };
        return ch;
      });
    }
    return merged;
  }

  async function saveConfig(
    ctx: any,
    media: ReturnType<typeof createMediaService>,
    patch: Record<string, unknown>,
  ): Promise<{ status: number; data: Record<string, unknown> }> {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return { status: 400, data: { ok: false, error: { message: 'patch must be an object' } } };
    }
    const next: Record<string, unknown> = {};
    for (const key of ['imageModel', 'videoModel', 'imageChannelId', 'videoChannelId', 'outputDir']) {
      if (typeof patch[key] === 'string') next[key] = (patch[key] as string).trim();
    }
    for (const key of AGENT_MODEL_KEYS) {
      if (typeof patch[key] === 'string') next[key] = (patch[key] as string).trim();
    }
    if (typeof patch.autoSaveEnabled === 'boolean') next.autoSaveEnabled = patch.autoSaveEnabled;
    // 保存目录必须是绝对路径；拒绝时不做任何改动，原配置保持不变。
    if (typeof next.outputDir === 'string' && next.outputDir && !isAbsolute(next.outputDir)) {
      return {
        status: 400,
        data: { ok: false, error: { message: '保存目录必须是绝对路径', code: 'invalid_output_dir' } },
      };
    }
    if (typeof patch.allowNonLocalhostProxy === 'boolean') next.allowNonLocalhostProxy = patch.allowNonLocalhostProxy;
    if (typeof patch.confirmSpending === 'boolean') next.confirmSpending = patch.confirmSpending;
    if (Number.isFinite(patch.pollIntervalMs) && (patch.pollIntervalMs as number) >= 500) {
      next.pollIntervalMs = Math.trunc(patch.pollIntervalMs as number);
    }
    if (Array.isArray(patch.channels)) {
      const rejected: Array<{ index: number; reason: string }> = [];
      const rawList = patch.channels as ChannelConfig[];
      rawList.forEach((ch, idx) => {
        const rawId = typeof ch?.id === 'string' ? ch.id.trim() : '';
        if (!rawId) rejected.push({ index: idx, reason: 'channel id must be a non-empty string' });
      });
      if (rejected.length > 0) {
        return {
          status: 400,
          data: { ok: false, error: { message: 'invalid channels: id is required', details: rejected } },
        };
      }
      const current = media.channels({ includeSecrets: true }) as NormalizedChannel[];
      const seenIds = new Set<string>();
      const channels: NormalizedChannel[] = [];
      for (let idx = 0; idx < rawList.length; idx += 1) {
        const normalized = normalizeChannel(rawList[idx], idx);
        if (!normalized || seenIds.has(normalized.id)) continue;
        seenIds.add(normalized.id);
        channels.push(normalized.apiKey !== '' || !current.find((item) => item.id === normalized.id)?.apiKey
          ? normalized
          : { ...normalized, apiKey: current.find((item) => item.id === normalized.id)!.apiKey });
      }
      next.channels = channels.length > 0 ? channels : DEFAULT_CHANNELS.map((ch, idx) => normalizeChannel(ch, idx)).filter((ch): ch is NormalizedChannel => ch !== null);
    }
    // imageChannelId / videoChannelId 指向不存在的渠道时清空，避免悬空引用
    const currentConfig = media.getConfig();
    const channelIds = new Set(((next.channels as NormalizedChannel[] | undefined) ?? currentConfig.channels).map((ch) => ch.id));
    for (const key of ['imageChannelId', 'videoChannelId'] as const) {
      const id = next[key] ?? currentConfig[key];
      if (typeof id === 'string' && id && !channelIds.has(id)) next[key] = '';
    }
    const bindingChannels = (next.channels as NormalizedChannel[] | undefined) ?? currentConfig.channels;
    for (const [modelKey, channelKey, type] of [['imageModel', 'imageChannelId', 'image'], ['videoModel', 'videoChannelId', 'video']] as const) {
      const channelId = next[channelKey] ?? currentConfig[channelKey];
      const modelId = next[modelKey] ?? currentConfig[modelKey];
      if (!channelId || !modelId) continue;
      const channel = bindingChannels.find((item) => item.id === channelId);
      if (!channel || channel.driver === 'mote') continue;
      const provider = channel.driver === 'openai-images'
        ? (channel.id === 'siliconflow' ? 'siliconflow' : 'openai')
        : channel.driver === 'minimax' ? (channel.id === 'minimax-cn' ? 'minimax-cn' : 'minimax') : channel.driver;
      const models = getProviderPreset(provider).models;
      if (!models.some((model) => model.id === modelId && model.type === type)) {
        return {
          status: 400,
          data: { ok: false, error: { message: `${type === 'image' ? '图片' : '视频'}默认模型 "${modelId}" 不属于渠道 "${channelId}" 的可用目录` } },
        };
      }
    }
    if (Object.keys(next).length === 0) {
      return { status: 400, data: { ok: false, error: { message: 'nothing to save' } } };
    }
    // AI 模型偏好只在 patch 携带字段时按当前目录校验；未携带时不校验、不改动。
    if (AGENT_MODEL_KEYS.some((key) => Object.hasOwn(next, key))) {
      try {
        await assertAgentModelPreference(ctx, agentModelPreference({ ...media.getConfig(), ...next }));
      } catch (error: any) {
        return {
          status: 400,
          data: { ok: false, error: { message: error?.message || String(error), code: error?.code } },
        };
      }
    }
    media.configure(next);
    let mirrored = false;
    const editor = ctx?.get?.('configEditor');
    const entry = editor ? findConfigEditorEntry(editor) : undefined;
    if (editor && entry && typeof editor.edit === 'function') {
      try {
        await editor.edit(entry, (current: Record<string, unknown> | undefined) => ({ ...(current || {}), ...next }));
        mirrored = true;
      } catch {
        mirrored = false;
      }
    }
    if (mirrored) {
      try {
        rmSync(overlayPath, { force: true });
      } catch {
        /* ignore cleanup error */
      }
    } else {
      try {
        writeOverlay(next);
      } catch (err) {
        return {
          status: 500,
          data: {
            ok: false,
            error: { message: `cannot write ${overlayPath}: ${err instanceof Error ? err.message : String(err)}` },
          },
        };
      }
    }
    const verifiedHints = Array.isArray(patch.verifiedChannels)
      ? (patch.verifiedChannels as unknown[])
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter(Boolean)
      : [];
    const keyedChannelIds = new Set(
      media.getConfig().channels
        .filter((channel: NormalizedChannel) => channel.apiKey !== '')
        .map((channel: NormalizedChannel) => channel.id),
    );
    for (const id of verifiedHints) {
      if (keyedChannelIds.has(id)) verification.markVerified(id);
    }
    verification.prune(keyedChannelIds);
    return {
      status: 200,
      data: {
        ok: true,
        mirrored,
        canEditConfig: canEditConfig(ctx),
        ...media.status(),
      },
    };
  }

  return {
    stateDir,
    overlayPath,
    submissionsDir,
    resolveConfig,
    canEditConfig,
    isChannelVerified: (channelId: string) => verification.isVerified(channelId),
    markChannelVerified: (channelId: string) => verification.markVerified(channelId),
    saveConfig,
  };
}
