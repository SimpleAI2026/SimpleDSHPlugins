import type { CreatorAdapter, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'glm-image', type: 'image' as const, parameters: { size: { default: '1024x1024' }, quality: { enum: ['standard', 'hd'], default: 'standard' } } },
  { id: 'cogview-4-250304', type: 'image' as const, parameters: { size: { default: '1024x1024' } } },
  { id: 'cogview-4', type: 'image' as const, parameters: { size: { default: '1024x1024' } } },
  { id: 'cogview-3-flash', type: 'image' as const, parameters: { size: { default: '1024x1024' } } },
  { id: 'cogvideox-3', type: 'video' as const, sync: false, parameters: { size: { enum: ['1280x720', '1920x1080', '3840x2160'], default: '1920x1080' }, fps: { enum: [30, 60], default: 30 }, with_audio: { default: true } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }] },
  { id: 'cogvideox-2', type: 'video' as const, sync: false, parameters: { size: { default: '1920x1080' } } },
  { id: 'cogvideox-flash', type: 'video' as const, sync: false, parameters: { size: { default: '1280x720' } } },
  { id: 'viduq1-text', type: 'video' as const, sync: false, parameters: {} },
  { id: 'viduq1-image', type: 'video' as const, sync: false, parameters: {}, references: [{ role: 'first_frame', type: 'image', max_items: 1 }] },
  { id: 'vidu2-image', type: 'video' as const, sync: false, parameters: {}, references: [{ role: 'first_frame', type: 'image', max_items: 1 }] },
  { id: 'viduq1-start-end', type: 'video' as const, sync: false, parameters: {}, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }] },
  { id: 'vidu2-start-end', type: 'video' as const, sync: false, parameters: {}, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }] },
  { id: 'vidu2-reference', type: 'video' as const, sync: false, parameters: {}, references: [{ role: 'reference', type: 'image', max_items: 7 }] },
];

export function createZhipuAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      await input.onDispatch?.();
      const data = await request(channel, '/paas/v4/images/generations', {
        method: 'POST',
        body: { model: input.model, prompt: input.prompt, ...(input.size ? { size: input.size } : {}), ...(input.quality ? { quality: input.quality } : {}) },
        signal: input.signal,
        timeoutMs: 600000,
      });
      const artifacts = urlsToArtifacts(data?.data, 'image');
      if (artifacts.length === 0) throw new Error('智谱未返回图片');
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ''), channel, model: input.model!, type: 'image', artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const first = referenceUrls(prepared.references, 'first_frame')[0]?.url;
      const last = referenceUrls(prepared.references, 'last_frame')[0]?.url;
      const frames = [first, last].filter(Boolean);
      await input.onDispatch?.();
      const data = await request(channel, '/paas/v4/videos/generations', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(frames.length > 0 ? { image_url: frames.length === 1 ? frames[0] : frames } : {}),
          ...(input.quality ? { quality: input.quality } : {}),
          ...(input.size || input.resolution ? { size: input.size || input.resolution } : {}),
          ...(input.fps ? { fps: input.fps } : {}),
          ...(typeof input.generateAudio === 'boolean' ? { with_audio: input.generateAudio } : {}),
        },
        signal: input.signal,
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
