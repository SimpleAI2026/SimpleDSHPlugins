export interface ModelSpec {
  id: string;
  channelId: string;
  channelName?: string;
  driver?: string;
  type: string;
  parameters?: Record<string, any>;
  references?: Array<{ role?: string; type?: string; max_items?: number }>;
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
  if (!value) return list[0] || null;
  const { channelId, modelId } = parseModelOptionValue(value);
  if (channelId) {
    const exact = list.find((m) => m.channelId === channelId && m.id === modelId);
    if (exact) return exact;
  }
  return list.find((m) => m.id === modelId) || null;
}

/** 枚举匹配大小写不敏感，命中后返回选项字面量；未命中返回空串 */
export function resolveEnum(options: readonly string[], value: unknown): string {
  if (typeof value !== 'string' || value === '') return '';
  const hit = options.find((o) => o.toLowerCase() === value.toLowerCase());
  return hit ?? '';
}

/** 参数枚举单一来源：比例 / 分辨率 / 时长 / 张数 */
export function capabilityOptions(model: ModelSpec | null, type: 'image' | 'video') {
  const p = model?.parameters || {};
  const ratios: string[] = p.aspect_ratio?.enum || ['1:1', '16:9', '9:16', '3:4', '4:3', '21:9'];
  const resolutions: string[] = p.resolution?.enum || (type === 'video' ? ['768P', '1080P'] : ['1K', '2K']);
  const durations: number[] = p.duration?.enum || [6, 10];
  return { ratios, resolutions, durations };
}

export function defaultParams(model: ModelSpec | null) {
  if (!model) {
    return { aspectRatio: '16:9', resolution: '2K', duration: 5, generateAudio: false, watermark: false };
  }
  const p = model.parameters || {};
  const ratios = p.aspect_ratio?.enum || ['1:1', '16:9', '9:16', '3:4', '4:3'];
  const resolutions = p.resolution?.enum || (model.type === 'video' ? ['768P', '1080P'] : ['1K', '2K']);
  return {
    aspectRatio: resolveEnum(ratios, p.aspect_ratio?.default) || ratios[0] || '16:9',
    resolution: resolveEnum(resolutions, p.resolution?.default) || resolutions[0] || (model.type === 'video' ? '768P' : '2K'),
    duration: p.duration?.default || durationsDefault(model),
    generateAudio: Boolean(p.generate_audio?.default),
    watermark: false,
  };
}

function durationsDefault(model: ModelSpec | null): number {
  const list = model?.parameters?.duration?.enum;
  return Array.isArray(list) && list.length > 0 ? list[0] : 6;
}

export function paramsForModel(model: ModelSpec | null, params: Record<string, any>) {
  const out: Record<string, any> = {};
  const spec = model?.parameters || {};
  // 枚举值必须归一为选项字面量：不支持的旧值直接丢弃，不静默提交（A11/3.10）
  if (params.aspectRatio) {
    const list = spec.aspect_ratio?.enum;
    if (Array.isArray(list) && list.length > 0) {
      const canonical = resolveEnum(list, params.aspectRatio);
      if (canonical) out.aspect_ratio = canonical;
    } else {
      out.aspect_ratio = params.aspectRatio;
    }
  }
  if (params.resolution) {
    const list = spec.resolution?.enum;
    if (Array.isArray(list) && list.length > 0) {
      const canonical = resolveEnum(list, params.resolution);
      if (canonical) out.resolution = canonical;
    } else {
      out.resolution = params.resolution;
    }
  }
  if (model?.type === 'video') {
    if (Number.isFinite(params.duration)) {
      const list = spec.duration?.enum;
      if (Array.isArray(list) && list.length > 0) {
        const hit = list.find((d: any) => Number(d) === Number(params.duration));
        if (hit !== undefined) out.duration = Number(hit);
      } else {
        out.duration = params.duration;
      }
    }
    if (spec.generate_audio !== undefined) out.generateAudio = Boolean(params.generateAudio);
  }
  if (typeof params.watermark === 'boolean') {
    out.providerOptions = { watermark: params.watermark };
  }
  return out;
}

export function referenceLimits(model: ModelSpec | null, type: 'image' | 'video') {
  if (model?.driver === 'openai-images') return { maxRefs: 0, supportsFrames: false };
  const refs = Array.isArray(model?.references) ? model!.references : [];
  if (refs.length === 0) {
    return { maxRefs: type === 'image' ? 4 : 3, supportsFrames: type === 'video' };
  }
  const refRule = refs.find((r) => r.role === 'reference');
  const firstRule = refs.find((r) => r.role === 'first_frame');
  return {
    maxRefs: refRule?.max_items ?? 4,
    supportsFrames: type === 'video' && Boolean(firstRule || refs.length > 0),
  };
}
