// No Host or browser imports: shared by the SDK, Host and Client bundle.
export type MediaKind = 'image' | 'video';
export type MediaScene = 'text' | 'reference' | 'first' | 'last' | 'pair' | 'mixed';
export type ImageRole = 'reference' | 'first_frame' | 'last_frame';
export type ReferenceCarrier = 'public_url' | 'data_url' | 'bytes' | 'provider_id';

interface ParameterRule {
  enum?: (string | number | boolean)[];
  default?: string | number | boolean;
  minimum?: number;
  maximum?: number;
}

export interface ImageLimits {
  acceptedMimeTypes?: readonly string[];
  maxBytes?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  minAspectRatio?: number;
  maxAspectRatio?: number;
}

export interface MediaContract {
  provider: string;
  docsUrl?: string;
  checkedOn?: string;
  route?: string;
  status: 'verified' | 'unverified' | 'requires_configuration';
  carrierStatus?: 'verified' | 'unverified';
  scenes?: MediaScene[];
  carriers: ReferenceCarrier[];
  pairCarriers?: ReferenceCarrier[];
  providerUri?: 'mm_file:' | 'asset:' | 'oss:' | 'gemini-files:';
  providerFileId?: boolean;
  permitAudioVideo?: boolean;
  maxImages?: number;
  maxBodyBytes?: number;
  image?: ImageLimits;
}

export interface CapabilityModel {
  id: string;
  type: string;
  channelId: string;
  provider?: string;
  driver?: string;
  parameters?: Record<string, ParameterRule>;
  references?: Array<{ role?: string; type?: string; max_items?: number }>;
  requiresAdvancedInput?: boolean;
  mediaContract?: MediaContract;
}

export interface MediaReferenceShape {
  role?: string;
  type?: string;
  url?: string;
  file_id?: string;
  asset_id?: string;
  stagedId?: string;
  sourceSubmissionId?: string;
}

export interface MediaIssue {
  code: string;
  key: string;
  count?: number;
  index?: number;
}

const CLASSIC = ['text', 'first', 'pair'] as MediaScene[];
const FRAMES = ['first', 'last', 'pair'] as MediaScene[];
const MB = 1_000_000;
const MiB = 1024 * 1024;
const JPG_PNG = ['image/jpeg', 'image/png'];
const WEBP = [...JPG_PNG, 'image/webp'];
const PHOTO = [...WEBP, 'image/bmp', 'image/tiff', 'image/gif', 'image/heic', 'image/heif'];
const MINIMAX = [...WEBP, 'image/heic', 'image/heif'];
const INLINE: ReferenceCarrier[] = ['public_url', 'data_url', 'bytes'];
const PUBLIC: ReferenceCarrier[] = ['public_url'];
const boundedImage = (acceptedMimeTypes: readonly string[], maxBytes?: number, min?: number, max?: number, ratio?: number): ImageLimits => ({
  acceptedMimeTypes, maxBytes, minWidth: min, minHeight: min, maxWidth: max, maxHeight: max,
  ...(ratio ? { minAspectRatio: 1 / ratio, maxAspectRatio: ratio } : {}),
});

/** Shared source of evidence and input restrictions; the adapter still owns the wire representation. */
export function mediaContractFor(model: CapabilityModel, context: { provider?: string; baseUrl?: string } = {}): MediaContract {
  if (model.mediaContract && !context.provider) return model.mediaContract;
  const provider = context.provider || model.provider || model.driver || '';
  const { id } = model;
  const video = model.type === 'video';
  const hasImages = Boolean(model.references?.some((r) => r.type === 'image'));
  const contract: MediaContract = { provider, status: 'verified', checkedOn: '2026-12-18', carriers: hasImages ? INLINE : [] };
  const add = (docsUrl: string, route: string, rest: Partial<MediaContract> = {}) => Object.assign(contract, { docsUrl, route }, rest);
  const framesAndRefs: MediaScene[] = ['text', 'first', 'pair', 'reference'];
  switch (provider) {
    case 'minimax':
    case 'minimax-cn': {
      const domain = provider === 'minimax-cn' ? 'platform.minimax.cn' : 'platform.minimax.io';
      const h3 = id.startsWith('MiniMax-H3');
      if (!video) return h3
        ? add(`https://${domain}/docs/api-reference/image-generation-h3-edits.md`, '/v1/images/generations | /v1/images/edits', { carriers: [...INLINE, 'provider_id'], providerUri: 'mm_file:', providerFileId: true, maxBodyBytes: 64 * MiB, image: boundedImage(MINIMAX, 64 * MiB, 128, 8192, 4) })
        : add(`https://${domain}/docs/api-reference/image-generation-i2i.md`, '/v1/image_generation', { image: boundedImage(JPG_PNG) });
      if (h3) return add(`https://${domain}/docs/api-reference/video-generation-v2-create.md`, '/v2/video_generation', {
        carriers: [...INLINE, 'provider_id'], providerUri: 'mm_file:', providerFileId: true, permitAudioVideo: true,
        scenes: provider === 'minimax-cn' && id === 'MiniMax-H3-Max' ? framesAndRefs : [...framesAndRefs, 'last'],
        maxImages: 9, maxBodyBytes: 64 * MB, image: boundedImage(MINIMAX, 30 * MB),
      });
      const scenes: MediaScene[] = id === 'MiniMax-Hailuo-02' ? ['text', ...FRAMES]
        : id === 'MiniMax-Hailuo-2.3' ? ['text', 'first']
          : /^(?:MiniMax-Hailuo-2\.3-Fast|I2V-01(?:-Director|-live)?)$/i.test(id) ? ['first'] : ['text'];
      return add(`https://${domain}/docs/api-reference/video-generation-${id === 'MiniMax-Hailuo-02' ? 'fl2v' : 'i2v'}.md`, '/v1/video_generation', { scenes, image: boundedImage(JPG_PNG, 20 * MB) });
    }
    case 'metaso':
      return add('https://metaso.cn/minimax-h3/api-docs', video ? '/api/minimax/v2/video_generation' : '/api/minimax/v2/image_generation', {
        carriers: [...INLINE, 'provider_id'], providerUri: 'mm_file:', permitAudioVideo: video,
        ...(video && { scenes: id === 'MiniMax-H3' ? ['text', ...FRAMES, 'reference', 'mixed'] : id === 'happywan' ? [...framesAndRefs, 'last'] : framesAndRefs }),
        maxImages: video && id === 'MiniMax-H3' ? 9 : undefined,
        image: video ? undefined : boundedImage(MINIMAX, 30 * MiB, 256, 5760, 2.5),
      });
    case 'volcengine':
      return video
        ? add('https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh', '/contents/generations/tasks', { scenes: framesAndRefs, carriers: [...INLINE, 'provider_id'], providerUri: 'asset:', permitAudioVideo: true, maxBodyBytes: 64 * MB, image: boundedImage(PHOTO, 30 * MB - 1, 300, 6000, 2.5) })
        : add('https://docs.volcengine.com/docs/ark/image-generation-api?lang=zh', '/images/generations', { image: boundedImage(PHOTO, 30 * MB, 15, undefined, 16) });
    case 'aliyun': {
      const happy = id.startsWith('happywan');
      const dedicated = !context.baseUrl || /^https:\/\/[a-z0-9-]+\.(?:cn-beijing|ap-southeast-1|ap-northeast-1|eu-central-1|us-east-1|cn-hongkong)\.maas\.aliyuncs\.com(?:\/|$)/i.test(context.baseUrl);
      return video
        ? add(`https://help.aliyun.com/zh/model-studio/${happy ? 'happywan' : 'wan3'}-video-generation-api-reference`, '/services/aigc/video-generation/video-synthesis', { status: dedicated ? 'verified' : 'requires_configuration', scenes: happy ? [...framesAndRefs, 'last'] : framesAndRefs, carriers: [...INLINE, 'provider_id'], providerUri: 'oss:', permitAudioVideo: true, image: boundedImage([...WEBP, 'image/bmp'], undefined, 240, 8000, 8) })
        : add('https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference', '/services/aigc/multimodal-generation/generation');
    }
    case 'kling':
      return add(`https://klingai.com/document-api/api/${video ? 'video/4-0/video-omni' : 'image/4-0/image-generation'}.md`, video ? '/omni-video/kling-4.0' : '/image-generation/kling-4.0', { carriers: PUBLIC, carrierStatus: 'unverified', scenes: video ? ['text', ...FRAMES, 'reference', 'mixed'] : undefined, maxImages: 10, image: boundedImage(JPG_PNG, 30 * MB, 300, undefined, 2.5) });
    case 'vidu': {
      const scenes: MediaScene[] | undefined = !video ? (id === 'viduq1' ? ['reference'] : undefined)
        : id === 'viduq3-pro' ? CLASSIC : id === 'viduq3-turbo' ? framesAndRefs
          : id === 'viduq4-preview' ? ['first', 'reference'] : id === 'viduq2-pro' ? ['first', 'pair', 'reference'] : ['first', 'pair'];
      return add(video ? 'https://platform.vidu.cn/docs/overview/model-map.md' : 'https://platform.vidu.cn/docs/api-reference/image-generation.md', video ? '/ent/v2/{text2video,img2video,start-end2video,reference2video}' : '/ent/v2/reference2image', { scenes, image: boundedImage(WEBP), maxBodyBytes: 20 * MB });
    }
    case 'zhipu': {
      const scenes: MediaScene[] | undefined = !video ? undefined : id === 'cogvideox-3' ? CLASSIC
        : id === 'vidu2-reference' ? ['reference'] : id.endsWith('-start-end') ? ['pair'] : id.endsWith('-image') ? ['first'] : undefined;
      return add(`https://docs.bigmodel.cn/api-reference/模型-api/${video ? '视频生成异步' : '图像生成'}.md`, `/paas/v4/${video ? 'videos' : 'images'}/generations`, {
        scenes, ...(id === 'cogvideox-3' && { pairCarriers: PUBLIC }),
        ...(video && /^cogvideox/.test(id) && { image: boundedImage(JPG_PNG, 5 * MB) }),
        ...(video && /^vidu/.test(id) && { image: boundedImage(WEBP, 50 * MB) }),
      });
    }
    case 'tencent':
      return add(`https://cloud.tencent.com/document/product/1823/${video ? '137202' : '135745'}`, `/v1/wand/hunyuan-${video ? 'video/generation' : 'image/v35-generation'}`, { image: boundedImage(JPG_PNG, (video ? 10 : 20) * MB) });
    case 'baidu':
      return add(`https://cloud.baidu.com/doc/qianfan-api/s/${video ? '8mwbylac7' : '8m7u6un8a'}`, video ? '/v2/mm/ernie/ernie-wizshot-me' : '/v2/musesteamer/images/generations', { carriers: [] });
    case 'google':
      return add(`https://aistudio.google.com/docs/${video ? 'omni' : 'image-generation'}.md`, '/v1beta/interactions', { scenes: video ? framesAndRefs : undefined, carriers: hasImages ? [...INLINE, 'provider_id'] : [], providerUri: 'gemini-files:', image: boundedImage(MINIMAX) });
    case 'openai':
      if (context.baseUrl && !/^https:\/\/api\.openai\.com(?:\/v1)?\/?$/i.test(context.baseUrl)) {
        return { ...contract, status: 'unverified', carriers: [], route: '/images/generations' };
      }
      return add('https://developers.openai.com/api/reference/resources/images/methods/edit.md', '/v1/images/generations | /v1/images/edits', { carriers: hasImages ? [...INLINE, 'provider_id'] : [], providerFileId: true, image: boundedImage(WEBP, 50 * MB) });
    case 'siliconflow':
      return add('https://docs.siliconflow.cn/docs/api/images-generations-post', '/v1/images/generations', { carriers: [] });
    case 'mote':
      return { ...contract, status: 'unverified', route: '/media/v1/{images,videos}', carriers: hasImages ? PUBLIC : [] };
    default:
      return { ...contract, status: 'unverified', carriers: hasImages ? PUBLIC : [] };
  }
}

export function sceneOf(references: readonly MediaReferenceShape[]): MediaScene {
  const first = references.some((r) => r.role === 'first_frame');
  const last = references.some((r) => r.role === 'last_frame');
  const ordinary = references.some((r) => !r.role || r.role === 'reference');
  if (first || last) return ordinary ? 'mixed' : first && last ? 'pair' : first ? 'first' : 'last';
  return ordinary ? 'reference' : 'text';
}

export function referenceControls(model: CapabilityModel | null) {
  const contract = model ? mediaContractFor(model) : null;
  const hasCarrier = Boolean(contract?.carriers.length);
  const count = (role: ImageRole) => hasCarrier && model?.references?.find((row) => row.type === 'image' && row.role === role)?.max_items || 0;
  return {
    maxRefs: count('reference'), first: count('first_frame') > 0, last: count('last_frame') > 0,
    maxImages: contract?.maxImages, image: contract?.image, maxBodyBytes: contract?.maxBodyBytes,
  };
}

function carrierOf(ref: MediaReferenceShape): ReferenceCarrier | undefined {
  if (ref.stagedId || ref.sourceSubmissionId || /^blob:|^\/api\/mycreator\/asset(?:\?|$)/i.test(ref.url || '')) return 'bytes';
  if (/^data:/i.test(ref.url || '')) return 'data_url';
  if (ref.file_id || ref.asset_id || /^(?:mm_file|asset|oss):/i.test(ref.url || '')) return 'provider_id';
  if (/^https?:\/\//i.test(ref.url || '')) return 'public_url';
  return undefined;
}

export function mediaInputIssue(model: CapabilityModel, references: readonly MediaReferenceShape[], { allowAdvanced = false }: { allowAdvanced?: boolean } = {}): MediaIssue | null {
  const contract = mediaContractFor(model);
  const roleError = (key: string, index?: number) => ({ code: 'reference_role_unsupported', key, index });
  const combination = (key: string) => ({ code: 'reference_combination_invalid', key });
  if (contract.status === 'requires_configuration') return { code: 'model_configuration_required', key: 'issueModelConfiguration' };
  if (model.requiresAdvancedInput && !allowAdvanced) return { code: 'advanced_input_required', key: 'issueAdvancedInput' };
  const scene = sceneOf(references);
  const counts = new Map<string, number>();
  const images = references.filter((reference) => !reference.type || reference.type === 'image').length;
  for (let index = 0; index < references.length; index += 1) {
    const ref = references[index]!;
    const role = ref.role || 'reference';
    const type = ref.type || 'image';
    const carrier = carrierOf(ref);
    const sourceError = { code: 'reference_source_unsupported', key: 'issueReferenceSource', index };
    if (type !== 'image') {
      if (!contract.permitAudioVideo || role !== 'reference' || (carrier !== 'public_url' && carrier !== 'provider_id')) return roleError('issueRefsUnsupported', index);
      if (scene === 'mixed') return combination('issueFramesAndRefs');
      continue;
    }
    const rule = model.references?.find((r) => r.role === role && r.type === type);
    if (!rule?.max_items || !contract.carriers.length) return roleError(role === 'reference' ? 'issueRefsUnsupported' : 'issueFramesUnsupported', index);
    const key = `${role}:${type}`;
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    if (count > rule.max_items) return { code: 'reference_limit', key: 'issueRefsLimit', count: rule.max_items, index };
    const allowed = scene === 'pair' && contract.pairCarriers ? contract.pairCarriers : contract.carriers;
    if (!carrier || !allowed.includes(carrier)) return sourceError;
    if (carrier === 'provider_id') {
      const valid = (ref.file_id && contract.providerFileId) || (ref.asset_id && contract.providerUri === 'asset:') ||
        (ref.url && contract.providerUri && ref.url.toLowerCase().startsWith(contract.providerUri));
      if (!valid) return sourceError;
    }
  }
  if (contract.maxImages !== undefined && images > contract.maxImages) return { code: 'reference_limit', key: 'issueRefsLimit', count: contract.maxImages };
  const scenes = contract.scenes ?? (model.type === 'video' ? ['text', 'reference', 'first', 'pair'] : ['text', 'reference']);
  if (scenes.includes(scene)) return null;
  if (scene === 'mixed') return combination('issueFramesAndRefs');
  if (scene === 'last') return combination('issueLastFrameNeedsFirst');
  if (scene === 'first' && scenes.includes('pair')) return combination('issueFirstFrameNeedsLast');
  return combination('issueReferenceRequired');
}

export const MEDIA_CONTROLS = ['aspectRatio', 'resolution', 'duration', 'generateAudio'] as const;
export type MediaControl = typeof MEDIA_CONTROLS[number];
type ParamValue = string | number | boolean;
export type MediaParameters = Partial<Record<MediaControl, ParamValue>>;
interface Control { field: string; options: ParamValue[]; defaultValue?: ParamValue; fixed?: ParamValue; automatic?: boolean }

function optionsFrom(rule?: ParameterRule): ParamValue[] {
  if (rule?.enum?.length) return [...rule.enum];
  if (Number.isSafeInteger(rule?.minimum) && Number.isSafeInteger(rule?.maximum) && rule!.maximum! - rule!.minimum! <= 120 && rule!.maximum! >= rule!.minimum!) {
    return Array.from({ length: rule!.maximum! - rule!.minimum! + 1 }, (_, i) => i + rule!.minimum!);
  }
  if (typeof rule?.default === 'boolean') return [false, true];
  return [];
}

export function canonicalValue<T extends ParamValue>(values: readonly T[], value: unknown): T | undefined {
  return values.find((entry) => typeof entry === 'string' && typeof value === 'string' ? entry.toLowerCase() === value.toLowerCase() : entry === value);
}

export function resolveMediaParameters(model: CapabilityModel | null, scene: MediaScene, desired: MediaParameters) {
  const controls: Partial<Record<MediaControl, Control>> = {};
  const values: MediaParameters = {};
  const params: Record<string, ParamValue> = {};
  if (!model) return { controls, values, params };
  const p = model.parameters || {};
  const provider = mediaContractFor(model).provider;
  const video = model.type === 'video';
  const frame = scene === 'first' || scene === 'last' || scene === 'pair' || scene === 'mixed';
  const h3 = /^(minimax|minimax-cn)$/.test(provider) && model.id.startsWith('MiniMax-H3') && video;
  const hailuo = /^(minimax|minimax-cn)$/.test(provider) && model.id === 'MiniMax-Hailuo-02' && scene !== 'first';
  function record(control: MediaControl, field: string, spec: ParameterRule | undefined, filter?: (value: ParamValue) => boolean) {
    const options = optionsFrom(spec).filter((value) => !filter || filter(value));
    if (!options.length) return;
    const adaptiveDefault = control === 'aspectRatio' && scene === 'reference' && (h3 || provider === 'metaso' && !model?.id.startsWith('happywan'));
    const defaultValue = (adaptiveDefault ? canonicalValue(options, 'adaptive') : undefined) ?? canonicalValue(options, spec?.default) ?? (control === 'aspectRatio' ? canonicalValue(options, '16:9') : undefined) ?? options[0];
    const choice = canonicalValue(options, desired[control]) ?? defaultValue;
    controls[control] = { field, options, defaultValue, ...(options.length === 1 ? { fixed: choice } : {}) };
    if (choice !== undefined) { values[control] = choice; params[field] = choice; }
  }
  const forceArkAdaptive = frame && provider === 'volcengine' && model.id.startsWith('doubao-seedance-2-5');
  if (forceArkAdaptive || (frame && (h3 || provider === 'tencent' || provider === 'vidu'))) {
    controls.aspectRatio = { field: 'aspect_ratio', options: [], automatic: true, ...(forceArkAdaptive ? { fixed: 'adaptive' } : {}) };
    if (forceArkAdaptive) params.aspect_ratio = 'adaptive';
  } else {
    const removeAdaptive = video && (h3 && (scene === 'text' || /-Lite$|-NC$/i.test(model.id)) ||
      scene === 'text' && (['volcengine', 'vidu'].includes(provider) || provider === 'metaso' && !model.id.startsWith('happywan')))
      || !video && provider === 'vidu' && scene === 'text';
    record('aspectRatio', 'aspect_ratio', p.aspect_ratio, (value) => !removeAdaptive || !/^(adaptive|auto)$/i.test(String(value)));
  }
  record('resolution', p.resolution ? 'resolution' : 'size', p.resolution || p.size, (value) => !hailuo || /^768p$|^1080p$/i.test(String(value)));
  record('duration', 'duration', video ? p.duration : undefined, (value) => {
    if (provider === 'google' && scene === 'pair') return Number(value) <= 10;
    if (provider === 'vidu' && model.id === 'viduq3-turbo' && scene === 'reference') return Number(value) >= 3;
    if (provider === 'metaso' && model.id === 'MiniMax-H3' && values.resolution === '2K') return Number(value) <= 15;
    if (video && /^(minimax|minimax-cn)$/.test(provider) && !h3 && /1080p/i.test(String(values.resolution))) return value === 6;
    return true;
  });
  const audio = p.generate_audio || p.audio || p.with_audio;
  if (video) record('generateAudio', 'generateAudio', audio);
  return { controls, values, params };
}
