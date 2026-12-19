import type { CreatorAdapter, GenerateInput, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { assertPublicReferenceUrl, referenceError } from '../core/references.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, prepareReferences, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'kling-4.0', type: 'image' as const, sync: false, parameters: { resolution: { enum: ['2k', '4k', '8k'], default: '2k' }, aspect_ratio: { enum: ['1:1', '16:9', '9:16', '4:3', '3:4', '21:9'], default: '1:1' }, n: { minimum: 1, maximum: 9, default: 1 }, result_type: { enum: ['single', 'series'], default: 'single' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'kling-4.0', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['720p', '1080p', '4k'], default: '1080p' }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: 'adaptive' }, duration: { minimum: 3, maximum: 30, default: 5 } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 10 }] },
];

async function contents(input: GenerateInput, video: boolean) {
  const { references = [] } = await prepareReferences(input);
  const first: { type: string; url: string }[] = [];
  const last: typeof first = [];
  const images: { type: string; url: string; id: string }[] = [];
  if (references.length > 10) {
    throw referenceError('reference_count_exceeded', '可灵 4.0 普通参考图和首尾帧合计最多 10 张');
  }
  for (const reference of references) {
    const { role, type, url } = reference;
    if (type !== 'image' || (role !== 'reference' && !(video && ['first_frame', 'last_frame'].includes(role)))) {
      throw referenceError('reference_role_unsupported', '可灵 4.0 当前路径不支持该素材角色');
    }
    if (!url || !/^https?:\/\//i.test(url)) {
      throw referenceError('reference_source_unsupported', '可灵 4.0 当前仅核实了公网图片 URL；如需本地图，请选择支持该格式的模型');
    }
    assertPublicReferenceUrl(url);
    if (role === 'first_frame') first.push({ type: role, url });
    else if (role === 'last_frame') last.push({ type: role, url });
    else images.push({ type: 'refer_image', url, id: `image_${images.length + 1}` });
  }
  if (first.length > 1 || last.length > 1) {
    throw referenceError('reference_count_exceeded', '可灵 4.0 首帧、尾帧各最多一张');
  }
  return [{ type: 'prompt', text: input.prompt }, ...first, ...images, ...last];
}

export function createKlingAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const rows = await contents(input, false);
      const data = await request(channel, '/image-generation/kling-4.0', {
        method: 'POST',
        body: {
          contents: rows,
          settings: {
            result_type: input.providerOptions?.result_type || 'single',
            n: input.n || 1,
            resolution: input.resolution || '2k',
            aspect_ratio: input.aspect_ratio || '1:1',
          },
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
      });
      const task = acceptedTask({ id: requireTaskId(data?.data?.id ? data.data : data, '可灵图片'), channel, model: input.model!, type: 'image' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const rows = await contents(input, true);
      const data = await request(channel, '/omni-video/kling-4.0', {
        method: 'POST',
        body: {
          contents: rows,
          settings: {
            resolution: input.resolution || '1080p',
            aspect_ratio: input.aspect_ratio || 'adaptive',
            duration: input.duration || 5,
            ...(input.providerOptions?.audio ? { audio: input.providerOptions.audio } : {}),
          },
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
      });
      const task = acceptedTask({ id: requireTaskId(data?.data?.id ? data.data : data, '可灵视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/tasks?task_ids=${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const raw = data?.task || data?.tasks?.[0] || data?.data?.[0] || data?.data || data || {};
      const status = normalizeStatus(raw.status || raw.state);
      const result = raw.result || raw.content || {};
      const type = options.type ?? localTasks.get(taskId)?.task.type ?? 'video';
      const items = Array.isArray(raw.outputs) ? raw.outputs.filter((item: any) => item?.type === type) : type === 'image'
        ? result.images || result.image || raw.images || result.url
        : result.videos || result.video || raw.videos || result.url;
      const artifacts = status === 'succeeded' ? urlsToArtifacts(Array.isArray(items) ? items : [items], type) : [];
      return createTask({
        id: taskId, provider: 'kling', channelId: channel.id, model: options.model || raw.model || '', type, status, artifacts,
        error: status === 'failed' ? taskError(raw, '可灵任务生成失败') : null,
        requestId: raw.task_id || raw.id || taskId, rawStatus: raw.status || raw.state,
      });
    },
  };
}
