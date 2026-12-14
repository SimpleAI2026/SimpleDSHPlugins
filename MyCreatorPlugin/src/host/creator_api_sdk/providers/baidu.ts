import type { CreatorAdapter, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'musesteamer-air-image', type: 'image' as const, parameters: { size: { enum: ['1024x1024', '1280x720', '720x1280', '1152x864', '864x1152', '1328x1328', '1664x928', '928x1664'], default: '1024x1024' } } },
  { id: 'ernie-wizshot-me', type: 'video' as const, sync: false, requiresAdvancedInput: true, parameters: { scene_type: { enum: ['podcast', 'film'], default: 'podcast' } }, providerOptions: { personas: { required: true, type: 'array' }, fragments: { required: true, type: 'array' } } },
];

export function createBaiduAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      await input.onDispatch?.();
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
      });
      const artifacts = urlsToArtifacts(data?.data, 'image');
      if (artifacts.length === 0) throw new Error('百度千帆未返回图片');
      const task = completedTask({ id: requireTaskId(data, '百度图片'), channel, model: input.model!, type: 'image', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const personas = input.providerOptions?.personas;
      const fragments = input.providerOptions?.fragments;
      if (!Array.isArray(personas) || personas.length === 0 || !Array.isArray(fragments) || fragments.length === 0) {
        throw new Error('百度 ernie-wizshot-me 需要 providerOptions.personas 与 fragments 结构化输入');
      }
      await input.onDispatch?.();
      const data = await request(channel, '/v2/mm/ernie/ernie-wizshot-me', {
        method: 'POST',
        body: {
          model: input.model,
          scene_type: input.providerOptions?.scene_type || 'podcast',
          personas,
          fragments,
        },
        signal: input.signal,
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
