import type { CreatorAdapter, MediaTask, SDKChannel } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'doubao-seedream-5-5-261028', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedream-5-0-pro-260628', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedream-5-0-flash-260915', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedream-4-0-260415', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
];

const RATIOS = ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const MAX_VIDEO_BODY_BYTES = 64_000_000;
const SECOND_GENERATION = 'doubao-seedance-2-0';
const FIFTH_GENERATION = 'doubao-seedance-2-5';

function seedance(id: string, resolutions: string[], maxImages: number, maxVideos: number, maxAudios: number) {
  const is25 = id.startsWith(FIFTH_GENERATION);
  const maxDuration = is25 ? 30 : 15;
  return {
    id, type: 'video' as const, sync: false, is25, maxImages, maxVideos, maxAudios,
    parameters: {
      resolution: { enum: resolutions, default: '720p' },
      aspect_ratio: { enum: RATIOS, default: 'adaptive' },
      duration: { enum: [-1, ...Array.from({ length: maxDuration - 3 }, (_, i) => i + 4)], default: is25 ? -1 : 5 },
      generate_audio: { default: true },
    },
    references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: maxImages }],
  };
}

const VIDEO_DEFINITIONS = [
  seedance(`${FIFTH_GENERATION}-260628`, ['480p', '720p', '1080p', '4k'], 30, 10, 10),
  seedance(`${FIFTH_GENERATION}-flash-261115`, ['480p', '720p'], 10, 5, 5),
  seedance(`${SECOND_GENERATION}-260128`, ['480p', '720p', '1080p', '4k'], 9, 3, 3),
  seedance(`${SECOND_GENERATION}-fast-260128`, ['480p', '720p'], 9, 3, 3),
  seedance(`${SECOND_GENERATION}-mini-260615`, ['480p', '720p'], 9, 3, 3),
];

type WireReference = { role?: string; type?: string; url?: string };

function referenceUrl(ref: WireReference, video: boolean): string {
  const url = ref.url || '';
  if (/^https?:\/\//i.test(url) || (video && /^asset:\/\/[^\s?#]+$/i.test(url))
    || (ref.type === 'image' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(url))) return url;
  throw Object.assign(new Error('火山方舟当前素材需要公网 URL、合规内联图片或此接口支持的素材库 ID'), { code: 'reference_source_unsupported' });
}

function videoContent(input: any, references: WireReference[], definition: ReturnType<typeof seedance>) {
  const first = references.filter((ref) => ref.role === 'first_frame' && ref.type === 'image');
  const last = references.filter((ref) => ref.role === 'last_frame' && ref.type === 'image');
  const ordinary = references.filter((ref) => (ref.role === 'reference' && ['image', 'video', 'audio'].includes(ref.type || ''))
    || (ref.role === 'reference_video' && ref.type === 'video') || (ref.role === 'reference_audio' && ref.type === 'audio'));
  const hasFrames = first.length > 0 || last.length > 0;
  if (first.length + last.length + ordinary.length !== references.length || first.length > 1 || last.length > 1
    || (last.length > 0 && first.length === 0) || (hasFrames && ordinary.length > 0)) {
    throw Object.assign(new Error('火山方舟首帧、成对首尾帧与全模态参考为不同输入场景'), { code: 'reference_combination_invalid' });
  }
  if (ordinary.filter((ref) => ref.type === 'image').length > definition.maxImages
    || ordinary.filter((ref) => ref.type === 'video').length > definition.maxVideos
    || ordinary.filter((ref) => ref.type === 'audio').length > definition.maxAudios) {
    throw Object.assign(new Error(`该火山方舟型号最多支持 ${definition.maxImages} 张参考图、${definition.maxVideos} 个参考视频和 ${definition.maxAudios} 段参考音频`), { code: 'reference_count_exceeded' });
  }
  if (!definition.is25 && ordinary.length > 0 && ordinary.every((ref) => ref.type === 'audio')) {
    throw Object.assign(new Error('Seedance 2.0 使用参考音频时还需要至少一张参考图或一个参考视频'), { code: 'reference_combination_invalid' });
  }
  const content: any[] = [{ type: 'text', text: input.prompt }];
  for (const reference of [...first, ...last, ...ordinary]) {
    const url = referenceUrl(reference, true);
    if (reference.type === 'video') content.push({ type: 'video_url', video_url: { url }, role: 'reference_video' });
    else if (reference.type === 'audio') content.push({ type: 'audio_url', audio_url: { url }, role: 'reference_audio' });
    else content.push({ type: 'image_url', image_url: { url }, role: reference.role === 'reference' ? 'reference_image' : reference.role });
  }
  const ratio = input.aspect_ratio ?? definition.parameters.aspect_ratio.default;
  if (!RATIOS.includes(ratio) || (hasFrames && definition.is25 && ratio !== 'adaptive')) {
    throw Object.assign(new Error('火山方舟所选场景不支持该比例，Seedance 2.5 系列首尾帧只使用自适应'), { code: 'parameter_unsupported' });
  }
  return { content, ratio };
}

export function createVolcengineAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, [...DEFINITIONS, ...VIDEO_DEFINITIONS.map(({ id, type, sync, parameters, references }) => ({ id, type, sync, parameters, references }))]),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      if (references.length > 10 || references.some((ref) => ref.role !== 'reference' || ref.type !== 'image')) {
        throw Object.assign(new Error('火山方舟 Seedream 当前只接受最多 10 张普通参考图'), { code: 'reference_role_unsupported' });
      }
      const images = references.map((ref) => referenceUrl(ref, false));
      const data = await request(channel, '/images/generations', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(images.length > 0 ? { image: images.length === 1 ? images[0] : images } : {}),
          size: input.size || input.resolution || '2K',
          response_format: 'url',
          ...(input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {}),
          ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        timeoutMs: 600000,
      });
      const artifacts = urlsToArtifacts(data?.data, 'image');
      if (artifacts.length === 0) throw new Error('火山方舟未返回图片');
      const task = completedTask({ id: requireTaskId(data, '火山方舟图片'), channel, model: input.model!, type: 'image', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const definition = VIDEO_DEFINITIONS.find((row) => row.id === input.model);
      if (!definition) throw Object.assign(new Error('火山方舟没有核实该模型的视频契约'), { code: 'model_unavailable' });
      const references = referenceUrls(prepared.references?.map((ref) => ref.asset_id ? { ...ref, url: `asset://${ref.asset_id}` } : ref));
      const { content, ratio } = videoContent(input, references, definition);
      const resolution = typeof input.resolution === 'string'
        ? definition.parameters.resolution.enum.find((value) => value === input.resolution.toLowerCase())
        : definition.parameters.resolution.default;
      const duration = input.duration ?? definition.parameters.duration.default;
      if (!resolution || !definition.parameters.duration.enum.includes(duration)) {
        throw Object.assign(new Error('火山方舟所选模型不支持该分辨率或时长'), { code: 'parameter_unsupported' });
      }
      const data = await request(channel, '/contents/generations/tasks', {
        method: 'POST',
        body: {
          model: input.model,
          content,
          resolution,
          ratio,
          duration,
          ...(typeof input.generateAudio === 'boolean' ? { generate_audio: input.generateAudio } : {}),
          ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        maxBodyBytes: MAX_VIDEO_BODY_BYTES,
      });
      const task = acceptedTask({ id: requireTaskId(data, '火山方舟视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/contents/generations/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === 'succeeded' ? urlsToArtifacts([data?.content?.video_url], 'video') : [];
      return createTask({
        id: taskId, provider: 'volcengine', channelId: channel.id, model: options.model || data?.model || '', type: 'video', status, artifacts,
        error: status === 'failed' ? taskError(data, '火山方舟视频生成失败') : null,
        requestId: data?.id || taskId, rawStatus: data?.status,
      });
    },
  };
}
