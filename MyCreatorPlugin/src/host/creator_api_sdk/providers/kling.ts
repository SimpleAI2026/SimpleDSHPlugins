import type { CreatorAdapter, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'kling-4.0', type: 'image' as const, sync: false, parameters: { resolution: { enum: ['2k', '4k', '8k'], default: '2k' }, aspect_ratio: { enum: ['1:1', '16:9', '9:16', '4:3', '3:4', '21:9'], default: '1:1' }, n: { minimum: 1, maximum: 9, default: 1 }, result_type: { enum: ['single', 'series'], default: 'single' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'kling-4.0', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['720p', '1080p', '4k'], default: '1080p' }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: 'adaptive' }, duration: { minimum: 3, maximum: 30, default: 5 } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 10 }] },
];

function contents(input: any, references: any[]) {
  const rows: any[] = [{ type: 'prompt', text: input.prompt }];
  for (const reference of references) {
    const role = reference.role === 'first_frame' ? 'first_frame' : reference.role === 'last_frame' ? 'last_frame' : reference.type === 'video' ? 'feature_video' : 'refer_image';
    rows.push({ type: role, url: reference.url });
  }
  return rows;
}

export function createKlingAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      await input.onDispatch?.();
      const data = await request(channel, '/image-generation/kling-4.0', {
        method: 'POST',
        body: {
          contents: contents(input, referenceUrls(prepared.references)),
          settings: {
            result_type: input.providerOptions?.result_type || 'single',
            n: input.n || 1,
            resolution: input.resolution || '2k',
            aspect_ratio: input.aspect_ratio || '1:1',
          },
        },
        signal: input.signal,
      });
      const task = acceptedTask({ id: requireTaskId(data, '可灵图片'), channel, model: input.model!, type: 'image' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      await input.onDispatch?.();
      const data = await request(channel, '/omni-video/kling-4.0', {
        method: 'POST',
        body: {
          contents: contents(input, referenceUrls(prepared.references)),
          settings: {
            resolution: input.resolution || '1080p',
            aspect_ratio: input.aspect_ratio || 'adaptive',
            duration: input.duration || 5,
            ...(input.providerOptions?.audio ? { audio: input.providerOptions.audio } : {}),
          },
        },
        signal: input.signal,
      });
      const task = acceptedTask({ id: requireTaskId(data, '可灵视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/tasks?task_ids=${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const raw = data?.task || data?.tasks?.[0] || data?.data?.[0] || data?.data || data || {};
      const status = normalizeStatus(raw.status || raw.state);
      const result = raw.result || raw.content || {};
      const items = options.type === 'image'
        ? result.images || result.image || raw.images || result.url
        : result.videos || result.video || raw.videos || result.url;
      const artifacts = status === 'succeeded' ? urlsToArtifacts(Array.isArray(items) ? items : [items], options.type || 'video') : [];
      return createTask({
        id: taskId, provider: 'kling', channelId: channel.id, model: options.model || raw.model || '', type: options.type || 'video', status, artifacts,
        error: status === 'failed' ? taskError(raw, '可灵任务生成失败') : null,
        requestId: raw.task_id || raw.id || taskId, rawStatus: raw.status || raw.state,
      });
    },
  };
}
