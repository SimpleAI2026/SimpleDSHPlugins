import type { CreatorAdapter, GenerateInput, MediaTask, SDKChannel } from '../types.ts';
import { request } from '../core/request.ts';
import { assertPublicReferenceUrl, parseImageDataUrl, referenceError as inputError } from '../core/references.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, prepareReferences, urlsToArtifacts } from './helpers.ts';

const VIDU_IMAGE_LIMIT = 7;
const VIDU_MAX_REQUEST_BYTES = 20_000_000;
const IMAGE_REFERENCES = [{ role: 'reference', type: 'image', max_items: VIDU_IMAGE_LIMIT }];
const FIRST_FRAME = [{ role: 'first_frame', type: 'image', max_items: 1 }];
const FRAME_PAIR = [...FIRST_FRAME, { role: 'last_frame', type: 'image', max_items: 1 }];
const RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4'];
const COMMON_VIDEO_RESOLUTION = { enum: ['540p', '720p', '1080p'], default: '720p' };
const TEXT_MODELS = new Set(['viduq3-pro', 'viduq3-turbo']);

const DEFINITIONS = [
  { id: 'viduq2', type: 'image' as const, sync: false, parameters: { resolution: { enum: ['1080p', '2K', '4K'], default: '1080p' }, aspect_ratio: { enum: [...RATIOS, '21:9', '2:3', '3:2', 'auto'], default: '16:9' } }, references: IMAGE_REFERENCES },
  { id: 'viduq1', type: 'image' as const, sync: false, parameters: { resolution: { enum: ['1080p'], default: '1080p' }, aspect_ratio: { enum: RATIOS, default: '16:9' } }, references: IMAGE_REFERENCES },
  { id: 'viduq3-pro', type: 'video' as const, sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 16, default: 5 }, aspect_ratio: { enum: RATIOS, default: '16:9' }, generate_audio: { default: true } }, references: FRAME_PAIR },
  { id: 'viduq3-turbo', type: 'video' as const, sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 16, default: 5 }, aspect_ratio: { enum: [...RATIOS, 'auto'], default: '16:9' }, generate_audio: { default: true } }, references: [...FRAME_PAIR, ...IMAGE_REFERENCES] },
  { id: 'viduq4-preview', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['540p', '720p', '1080p', '2K', '4K'], default: '720p' }, duration: { minimum: 3, maximum: 16, default: 5 }, aspect_ratio: { enum: RATIOS, default: '16:9' }, generate_audio: { default: true } }, references: [...FIRST_FRAME, ...IMAGE_REFERENCES] },
  { id: 'viduq2-pro', type: 'video' as const, sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 10, default: 5 }, aspect_ratio: { enum: [...RATIOS, 'auto'], default: '16:9' } }, references: [...FRAME_PAIR, ...IMAGE_REFERENCES] },
  { id: 'viduq2-turbo', type: 'video' as const, sync: false, parameters: { resolution: COMMON_VIDEO_RESOLUTION, duration: { minimum: 1, maximum: 10, default: 5 } }, references: FRAME_PAIR },
  { id: 'viduq1-classic', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['1080p'], default: '1080p' }, duration: { enum: [5], default: 5 } }, references: FRAME_PAIR },
];

function referenceError(code: string, detail: string) {
  return inputError(code, `Vidu ${detail}`);
}

async function mediaImages(input: GenerateInput, kind: 'image' | 'video') {
  const definition = DEFINITIONS.find((row) => row.type === kind && row.id === input.model);
  const { references = [] } = await prepareReferences(input);
  const result: Record<'reference' | 'first_frame' | 'last_frame', string[]> = { reference: [], first_frame: [], last_frame: [] };
  for (const ref of references) {
    const rule = definition?.references.find((row) => row.role === ref.role && row.type === ref.type);
    if (!rule) throw referenceError('reference_role_unsupported', '此模型不支持所选素材角色');
    const group = result[rule.role as keyof typeof result];
    if (group.length >= rule.max_items) throw referenceError('reference_count_exceeded', `每种角色最多 ${rule.max_items} 张图`);
    const source = ref.url;
    if (!source) throw referenceError('reference_source_unsupported', '图片需要使用公网 URL 或 Data URL');
    if (/^data:/i.test(source)) {
      const parsed = parseImageDataUrl(source);
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(parsed.mimeType)) {
        throw referenceError('reference_source_unsupported', '图片只支持 PNG/JPEG/WebP');
      }
      group.push(`data:${parsed.mimeType};base64,${parsed.base64}`);
    } else {
      assertPublicReferenceUrl(source);
      group.push(source);
    }
  }
  return result;
}

export function createViduAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  async function getTask(channel: SDKChannel, taskId: string, options: { model?: string; type?: 'image' | 'video'; signal?: AbortSignal } = {}) {
    const data = await request(channel, `/ent/v2/tasks/${encodeURIComponent(taskId)}/creations`, { signal: options.signal, retries: 2 });
    const status = normalizeStatus(data?.state || data?.status);
    const artifacts = status === 'succeeded' ? urlsToArtifacts(data?.creations, options.type || 'video') : [];
    return createTask({
      id: taskId, provider: 'vidu', channelId: channel.id, model: options.model || data?.model || '', type: options.type || 'video', status, artifacts,
      error: status === 'failed' ? taskError(data, 'Vidu 任务生成失败') : null,
      requestId: data?.id || taskId, rawStatus: data?.state || data?.status,
    });
  }

  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const { reference: images } = await mediaImages(input, 'image');
      if (input.model === 'viduq1' && images.length === 0) {
        throw referenceError('reference_required', 'viduq1 至少需要一张参考图');
      }
      if (input.aspect_ratio === 'auto' && images.length === 0) {
        throw referenceError('invalid_model_parameter', '图片自适应比例需要首张参考图');
      }
      const data = await request(channel, '/ent/v2/reference2image', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(images.length > 0 ? { images } : {}),
          ...(input.resolution ? { resolution: input.resolution } : {}),
          ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        maxBodyBytes: VIDU_MAX_REQUEST_BYTES,
      });
      const task = acceptedTask({ id: requireTaskId(data, 'Vidu 图片'), channel, model: input.model!, type: 'image' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const { first_frame: [first], last_frame: [last], reference: references } = await mediaImages(input, 'video');
      if ((last && !first) || (first && references.length > 0)) {
        throw referenceError('reference_combination_invalid', '尾帧需要首帧，且帧驱动不能混用普通参考图');
      }
      if (!first && references.length === 0 && !TEXT_MODELS.has(input.model!)) {
        throw referenceError('reference_required', '此视频模型不支持纯文生，需要选择相应图片');
      }
      const path = first && last ? 'start-end2video' : first ? 'img2video' : references.length > 0 ? 'reference2video' : 'text2video';
      const images = first && last ? [first, last] : first ? [first] : references;
      const isReference = path === 'reference2video';
      const isText = path === 'text2video';
      const usesAudio = input.model?.startsWith('viduq3-') || input.model === 'viduq4-preview';
      if (input.aspect_ratio !== undefined && (first || (input.aspect_ratio === 'auto' && (isText || input.model === 'viduq4-preview')))) {
        throw referenceError('invalid_model_parameter', '当前视频输入场景不支持指定该比例');
      }
      if (typeof input.generateAudio === 'boolean' && !usesAudio) {
        throw referenceError('invalid_model_parameter', '此视频模型不支持音画同出开关');
      }
      if (isReference && input.model === 'viduq3-turbo' && input.duration !== undefined && input.duration < 3) {
        throw referenceError('invalid_model_parameter', 'Q3 Turbo 参考生视频时长至少 3 秒');
      }
      const data = await request(channel, `/ent/v2/${path}`, {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(images.length > 0 ? { images } : {}),
          duration: input.duration ?? 5,
          ...(input.resolution ? { resolution: input.resolution } : {}),
          ...((isReference || isText) && input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}),
          ...(typeof input.generateAudio === 'boolean' ? { audio: input.generateAudio } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        maxBodyBytes: VIDU_MAX_REQUEST_BYTES,
      });
      const task = acceptedTask({ id: requireTaskId(data, 'Vidu 视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    getTask,
  };
}
