import type { CreatorAdapter, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'qwen-image-3.0-pro', type: 'image' as const, parameters: { size: { default: '1024*1024' }, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: 'reference', type: 'image', max_items: 3 }] },
  { id: 'qwen-image-3.0', type: 'image' as const, parameters: { size: { default: '1024*1024' }, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: 'reference', type: 'image', max_items: 3 }] },
  { id: 'wan3.0-video', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480P', '720P', '1080P'], default: '720P' }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: 'adaptive' }, duration: { minimum: 2, maximum: 30, default: 5 }, audio: { default: true } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 20 }] },
  { id: 'happywan', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480P', '720P', '1080P'], default: '720P' }, duration: { minimum: 2, maximum: 45, default: 5 }, audio: { default: true } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 50 }] },
  { id: 'happywan-prime', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480P', '720P', '1080P'], default: '720P' }, duration: { minimum: 2, maximum: 45, default: 5 } } },
];

export function createAliyunAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      await input.onDispatch?.();
      const data = await request(channel, '/services/aigc/multimodal-generation/generation', {
        method: 'POST',
        body: {
          model: input.model,
          input: { messages: [{ role: 'user', content: [{ text: input.prompt }, ...references.map((ref) => ({ image: ref.url }))] }] },
          parameters: {
            size: input.size || '1024*1024',
            n: input.n || 1,
            ...(typeof input.providerOptions?.prompt_extend === 'boolean' ? { prompt_extend: input.providerOptions.prompt_extend } : {}),
            ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
          },
        },
        signal: input.signal,
        timeoutMs: 600000,
      });
      const content = data?.output?.choices?.flatMap((choice: any) => choice?.message?.content || []) || [];
      const artifacts = urlsToArtifacts(content, 'image');
      if (artifacts.length === 0) throw new Error('阿里云百炼未返回图片');
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ''), channel, model: input.model!, type: 'image', artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const media = referenceUrls(prepared.references).map((ref) => ({
        type: ref.type === 'video' ? 'reference_video' : ref.type === 'audio' ? 'reference_audio' : ref.role || 'reference_image',
        url: ref.url,
      }));
      await input.onDispatch?.();
      const data = await request(channel, '/services/aigc/video-generation/video-synthesis', {
        method: 'POST',
        headers: { 'X-DashScope-Async': 'enable' },
        body: {
          model: input.model,
          input: { prompt: input.prompt, ...(media.length > 0 ? { media } : {}) },
          parameters: {
            resolution: input.resolution || '720P',
            ratio: input.aspect_ratio || 'adaptive',
            duration: input.duration || 5,
            ...(typeof input.generateAudio === 'boolean' ? { audio: input.generateAudio } : {}),
            ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
          },
        },
        signal: input.signal,
      });
      const task = acceptedTask({ id: requireTaskId(data?.output || data, '阿里云视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const output = data?.output || data || {};
      const status = normalizeStatus(output.task_status || data?.task_status);
      const url = output.video_url || output.results?.video_url || output.videos?.[0]?.url;
      const artifacts = status === 'succeeded' ? urlsToArtifacts([url], 'video') : [];
      return createTask({
        id: taskId, provider: 'aliyun', channelId: channel.id, model: options.model || output.model || '', type: options.type || 'video', status, artifacts,
        error: status === 'failed' ? taskError(output, '阿里云视频生成失败') : null,
        requestId: data?.request_id || output.task_id || taskId, rawStatus: output.task_status,
      });
    },
  };
}
