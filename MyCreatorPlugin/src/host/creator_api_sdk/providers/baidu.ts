import type { CreatorAdapter, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { assertPublicReferenceUrl, referenceError } from '../core/references.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'musesteamer-air-image', type: 'image' as const, parameters: { size: { enum: ['1024x1024', '1280x720', '720x1280', '1152x864', '864x1152', '1328x1328', '1664x928', '928x1664'], default: '1024x1024' } } },
  { id: 'ernie-wizshot-me', type: 'video' as const, sync: false, requiresAdvancedInput: true, parameters: { scene_type: { enum: ['podcast', 'film'], default: 'podcast' } }, providerOptions: { personas: { required: true, type: 'object' }, fragments: { required: true, type: 'array' } } },
];

function advancedInputError(detail: string, code = 'advanced_input_required') {
  return referenceError(code, `百度 ernie-wizshot-me ${detail}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function requirePublicUrl(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim()) throw advancedInputError(`缺少 ${label} 公网 URL`);
  try { assertPublicReferenceUrl(value); }
  catch { throw advancedInputError(`${label} 需要公网 HTTP(S) URL，不接受本地预览或 Base64`, 'reference_source_unsupported'); }
}

function structuredVideoOptions(options: Record<string, any> | undefined) {
  const personas: unknown = options?.personas;
  const fragments: unknown = options?.fragments;
  if (!isRecord(personas) || !Array.isArray(fragments) || fragments.length !== 1) {
    throw advancedInputError('需要 providerOptions.personas 与 fragments 结构化输入：具名人物字典及一个分段');
  }
  const names = Object.keys(personas);
  if (names.length < 1 || names.length > 10) throw advancedInputError('需要 1 至 10 位人物');
  for (const [index, persona] of Object.values(personas).entries()) {
    if (!isRecord(persona)) throw advancedInputError(`人物 ${index + 1} 信息无效`);
    requirePublicUrl(persona.avatar_url, `人物 ${index + 1} avatar_url`);
    requirePublicUrl(persona.mid, `人物 ${index + 1} mid`);
  }
  const shots: unknown = fragments[0]?.shots;
  if (!Array.isArray(shots) || shots.length < 1 || shots.length > 10) throw advancedInputError('需要 1 至 10 个分镜');
  for (const [index, shot] of shots.entries()) {
    if (!isRecord(shot) || !isRecord(shot.camera_settings) || typeof shot.camera_settings.camera_movement !== 'string' || !shot.camera_settings.camera_movement.trim()) {
      throw advancedInputError(`分镜 ${index + 1} 缺少 camera_settings 或运镜内容`);
    }
    requirePublicUrl(shot.camera_settings.shot_image, `分镜 ${index + 1} shot_image`);
    if (!Array.isArray(shot.segments) || shot.segments.length < 1 || shot.segments.length > 10 || typeof shot.characters !== 'string' || !shot.characters.trim()) {
      throw advancedInputError(`分镜 ${index + 1} 缺少出场人物或 1 至 10 个台词片段`);
    }
    for (const segment of shot.segments) {
      if (!isRecord(segment) || typeof segment.character_speaker !== 'string' || !Object.hasOwn(personas, segment.character_speaker)
        || !isRecord(segment.production_elements) || typeof segment.production_elements.dialog !== 'string') {
        throw advancedInputError(`分镜 ${index + 1} 台词片段需包含已定义的说话人物与 dialog`);
      }
    }
  }
  return { personas, fragments };
}

export function createBaiduAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.length > 0) {
        throw referenceError('reference_role_unsupported', '百度 MuseSteamer 图片路径不支持普通参考图');
      }
      const data = await request(channel, '/v2/musesteamer/images/generations', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          size: input.size || '1024x1024',
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
          ...(typeof input.providerOptions?.prompt_extend === 'boolean' ? { prompt_extend: input.providerOptions.prompt_extend } : {}),
          ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
        },
        signal: input.signal,
        timeoutMs: 600000,
        onDispatch: input.onDispatch,
      });
      const artifacts = urlsToArtifacts(data?.data, 'image');
      if (artifacts.length === 0) throw new Error('百度千帆未返回图片');
      const task = completedTask({ id: requireTaskId(data, '百度图片'), channel, model: input.model!, type: 'image', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const { references = [] } = await prepareReferences(input);
      if (references.length > 0) {
        throw advancedInputError('普通参考图或首尾帧不能代替人物与分镜结构化输入', 'reference_role_unsupported');
      }
      const { personas, fragments } = structuredVideoOptions(input.providerOptions);
      const data = await request(channel, '/v2/mm/ernie/ernie-wizshot-me', {
        method: 'POST',
        body: {
          model: input.model,
          scene_type: input.providerOptions?.scene_type || 'podcast',
          personas,
          fragments,
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
      });
      const task = acceptedTask({ id: requireTaskId(data, '百度视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/v2/mm/ernie/tasks?task_id=${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === 'succeeded' ? urlsToArtifacts([data?.content?.video_url], 'video') : [];
      return createTask({
        id: taskId, provider: 'baidu', channelId: channel.id, model: options.model || data?.model || '', type: 'video', status, artifacts,
        error: status === 'failed' ? taskError(data, '百度视频生成失败') : null,
        requestId: data?.request_id || data?.task_id || taskId, rawStatus: data?.status,
      });
    },
  };
}
