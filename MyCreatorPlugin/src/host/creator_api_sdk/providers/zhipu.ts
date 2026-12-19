import type { CreatorAdapter, GenerateInput, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { assertPublicReferenceUrl, parseImageDataUrl, referenceError as inputError } from '../core/references.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, urlsToArtifacts } from './helpers.ts';

const FIRST_FRAME = [{ role: 'first_frame', type: 'image', max_items: 1 }];
const FRAME_PAIR = [...FIRST_FRAME, { role: 'last_frame', type: 'image', max_items: 1 }];
const COGVIDEO_OPTIONS = { fps: { enum: [30, 60], default: 30 }, with_audio: { default: false } };
const COGVIDEO_LEGACY_SIZES = ['720x480', '1024x1024', '1280x960', '960x1280', '1920x1080', '1080x1920', '2048x1080', '3840x2160'];
const Q1_DURATION = { enum: [5], default: 5 };
const VIDU2_DURATION = { enum: [4], default: 4 };
const Q1_SIZE = { enum: ['1920x1080'], default: '1920x1080' };
const VIDU2_SIZE = { enum: ['1280x720'], default: '1280x720' };
const RATIOS = { enum: ['16:9', '9:16', '1:1'], default: '16:9' };

const DEFINITIONS = [
  { id: 'glm-image', type: 'image' as const, parameters: { size: { default: '1024x1024' }, quality: { enum: ['standard', 'hd'], default: 'standard' } } },
  { id: 'cogview-4-250304', type: 'image' as const, parameters: { size: { default: '1024x1024' } } },
  { id: 'cogview-4', type: 'image' as const, parameters: { size: { default: '1024x1024' } } },
  { id: 'cogview-3-flash', type: 'image' as const, parameters: { size: { default: '1024x1024' } } },
  { id: 'cogvideox-3', type: 'video' as const, sync: false, parameters: { ...COGVIDEO_OPTIONS, size: { enum: ['1280x720', '720x1280', '1024x1024', '1920x1080', '1080x1920', '2048x1080', '3840x2160'], default: '1920x1080' }, duration: { enum: [5, 10], default: 5 } }, references: FRAME_PAIR },
  { id: 'cogvideox-2', type: 'video' as const, sync: false, parameters: { ...COGVIDEO_OPTIONS, size: { enum: COGVIDEO_LEGACY_SIZES, default: '1920x1080' } }, references: FIRST_FRAME },
  { id: 'cogvideox-flash', type: 'video' as const, sync: false, parameters: { ...COGVIDEO_OPTIONS, size: { enum: COGVIDEO_LEGACY_SIZES, default: '1920x1080' } }, references: FIRST_FRAME },
  { id: 'viduq1-text', type: 'video' as const, sync: false, parameters: { size: Q1_SIZE, aspect_ratio: RATIOS, duration: Q1_DURATION } },
  { id: 'viduq1-image', type: 'video' as const, sync: false, parameters: { size: Q1_SIZE, duration: Q1_DURATION }, references: FIRST_FRAME },
  { id: 'vidu2-image', type: 'video' as const, sync: false, parameters: { size: VIDU2_SIZE, duration: VIDU2_DURATION, with_audio: { default: false } }, references: FIRST_FRAME },
  { id: 'viduq1-start-end', type: 'video' as const, sync: false, parameters: { size: Q1_SIZE, duration: Q1_DURATION, with_audio: { default: false } }, references: FRAME_PAIR },
  { id: 'vidu2-start-end', type: 'video' as const, sync: false, parameters: { size: { enum: ['1280x720', '480x360'], default: '1280x720' }, duration: VIDU2_DURATION, with_audio: { default: false } }, references: FRAME_PAIR },
  { id: 'vidu2-reference', type: 'video' as const, sync: false, parameters: { size: VIDU2_SIZE, aspect_ratio: RATIOS, duration: VIDU2_DURATION, with_audio: { default: false } }, references: [{ role: 'reference', type: 'image', max_items: 3 }] },
];

function referenceError(code: string, detail: string) {
  return inputError(code, `智谱 ${detail}`);
}

async function videoImages(input: GenerateInput): Promise<string | string[] | undefined> {
  const { references = [] } = await prepareReferences(input);
  const model = input.model || '';
  const rules = DEFINITIONS.find((row) => row.type === 'video' && row.id === model)?.references || [];
  const groups: Record<'reference' | 'first_frame' | 'last_frame', string[]> = { reference: [], first_frame: [], last_frame: [] };
  const isVidu = model.startsWith('vidu');
  const publicOnly = model === 'cogvideox-3' && references.some((ref) => ref.role === 'last_frame');
  for (const ref of references) {
    const rule = rules.find((row) => row.role === ref.role && row.type === ref.type);
    if (!rule) throw referenceError('reference_role_unsupported', '此视频模型不支持所选素材角色');
    const group = groups[rule.role as keyof typeof groups];
    if (group.length >= rule.max_items) throw referenceError('reference_count_exceeded', `该角色最多 ${rule.max_items} 张图片`);
    const source = ref.url;
    if (!source) throw referenceError('reference_source_unsupported', '该图片角色不支持文件 ID');
    if (/^data:/i.test(source) && !publicOnly) {
      const image = parseImageDataUrl(source);
      const allowed = isVidu ? ['image/jpeg', 'image/png', 'image/webp'] : ['image/jpeg', 'image/png'];
      if (!allowed.includes(image.mimeType)) throw referenceError('reference_source_unsupported', '此模型不支持该图片格式');
      if (image.byteLength > (isVidu ? 50_000_000 : 5_000_000)) throw referenceError('reference_too_large', '图片超过该角色的大小限制');
      group.push(`data:${image.mimeType};base64,${image.base64}`);
    } else {
      if (/^data:/i.test(source)) throw referenceError('reference_source_unsupported', 'CogVideoX-3 首尾帧需使用公网图片 URL');
      assertPublicReferenceUrl(source);
      group.push(source);
    }
  }
  const { reference, first_frame: [first], last_frame: [last] } = groups;
  if (model === 'vidu2-reference') {
    if (reference.length === 0) throw referenceError('reference_required', 'vidu2-reference 需要 1 至 3 张普通参考图');
    return reference;
  }
  if ((last && !first) || (model.endsWith('-start-end') && !(first && last))) {
    throw referenceError('reference_combination_invalid', '此场景需要同时提供首帧与尾帧');
  }
  if (isVidu && model.endsWith('-image') && !first) {
    throw referenceError('reference_required', '此模型需要首帧图片');
  }
  return first && last ? [first, last] : first;
}

export function createZhipuAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.length > 0) throw referenceError('reference_role_unsupported', '图像生成不支持参考图');
      const data = await request(channel, '/paas/v4/images/generations', {
        method: 'POST',
        body: { model: input.model, prompt: input.prompt, ...(input.size ? { size: input.size } : {}), ...(input.quality ? { quality: input.quality } : {}) },
        signal: input.signal,
        timeoutMs: 600000,
        onDispatch: input.onDispatch,
      });
      const artifacts = urlsToArtifacts(data?.data, 'image');
      if (artifacts.length === 0) throw new Error('智谱未返回图片');
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ''), channel, model: input.model!, type: 'image', artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const images = await videoImages(input);
      const data = await request(channel, '/paas/v4/videos/generations', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(images ? { image_url: images } : {}),
          ...(input.quality ? { quality: input.quality } : {}),
          ...(input.size || input.resolution ? { size: input.size || input.resolution } : {}),
          ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}),
          ...(input.duration !== undefined ? { duration: input.duration } : {}),
          ...(input.fps ? { fps: input.fps } : {}),
          ...(typeof input.generateAudio === 'boolean' ? { with_audio: input.generateAudio } : {}),
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
      });
      const task = acceptedTask({ id: requireTaskId(data, '智谱视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/paas/v4/async-result/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.task_status || data?.status);
      const artifacts = status === 'succeeded' ? urlsToArtifacts(data?.video_result || data?.data, options.type || 'video') : [];
      return createTask({
        id: taskId, provider: 'zhipu', channelId: channel.id, model: options.model || data?.model || '', type: options.type || 'video', status, artifacts,
        error: status === 'failed' ? taskError(data, '智谱任务生成失败') : null,
        requestId: data?.request_id || data?.id || taskId, rawStatus: data?.task_status || data?.status,
      });
    },
  };
}
