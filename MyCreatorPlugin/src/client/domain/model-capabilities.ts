import type { CapabilityModel } from '../../host/creator_api_sdk/core/media-capabilities.ts';

export interface ModelSpec extends CapabilityModel {
  channelName?: string;
  providerOptions?: Record<string, any> | null;
}

/** 复合选项值：channelId::modelId（跨渠道同名模型可区分） */
export function modelOptionValue(m: Pick<ModelSpec, 'channelId' | 'id'>): string {
  return `${m.channelId}::${m.id}`;
}

export function parseModelOptionValue(value: string): { channelId: string; modelId: string } {
  const raw = String(value || '');
  const idx = raw.indexOf('::');
  if (idx < 0) return { channelId: '', modelId: raw };
  return { channelId: raw.slice(0, idx), modelId: raw.slice(idx + 2) };
}

export function modelById(models: { image: ModelSpec[]; video: ModelSpec[] }, type: 'image' | 'video', value: string | null): ModelSpec | null {
  const list = models?.[type] || [];
  if (!value) return null;
  if (value.includes('::')) return list.find((model) => modelOptionValue(model) === value) || null;
  const matches = list.filter((model) => model.id === value);
  return matches.length === 1 ? matches[0]! : null;
}

export function resolveModelChoice(models: { image: ModelSpec[]; video: ModelSpec[] }, kind: 'image' | 'video', draftId: string | null, recentId: string, config: Record<string, unknown> | null) {
  const preferred = draftId || recentId;
  const active = modelById(models, kind, preferred);
  if (active) return { model: active, fallback: false };
  const defaultId = config?.[`${kind}Model`];
  const defaultChannel = config?.[`${kind}ChannelId`];
  const configured = typeof defaultId === 'string' && defaultId
    ? modelById(models, kind, typeof defaultChannel === 'string' && defaultChannel ? `${defaultChannel}::${defaultId}` : defaultId) : null;
  const model = configured || models[kind][0] || null;
  return { model, fallback: Boolean(preferred && model) };
}
