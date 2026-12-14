import type { CreatorAdapter, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'hy-image-v3.5-preview', type: 'image' as const, parameters: { size: { enum: ['1024x1024', '2048x2048', '4096x4096'], default: '1024x1024' } }, references: [{ role: 'reference', type: 'image', max_items: 4 }] },
  { id: 'hy-video-v1.5', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['720p'], default: '720p' }, duration: { enum: [5], default: 5 }, aspect_ratio: { enum: ['16:9', '9:16', '1:1', '4:3', '3:4'], default: '16:9' } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }] },
];

export function createTencentAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      await input.onDispatch?.();
      const data = await request(channel, '/v1/wand/hunyuan-image/v35-generation', {
        method: 'POST',
        body: {
          model: input.model,
          size: input.size || '1024x1024',
          messages: [{ role: 'user', content: [{ type: 'text', text: input.prompt }, ...references.map((ref) => ({ type: 'image_url', image_url: { url: ref.url } }))] }],
        },
        signal: input.signal,
        timeoutMs: 600000,
      });
      const url = data?.choices?.[0]?.delta?.image?.url || data?.choices?.[0]?.message?.image?.url || data?.data?.[0]?.url;
      const artifacts = urlsToArtifacts([url], 'image');
      if (artifacts.length === 0) throw new Error('腾讯混元未返回图片');
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ''), channel, model: input.model!, type: 'image', artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const first = referenceUrls(prepared.references, 'first_frame')[0]?.url;
      await input.onDispatch?.();
      const data = await request(channel, '/v1/wand/hunyuan-video/generation', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(first ? { image_url: first } : {}),
          duration: 5,
          resolution: '720p',
          aspect_ratio: input.aspect_ratio || '16:9',
          ...(input.providerOptions?.negative_prompt ? { negative_prompt: input.providerOptions.negative_prompt } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        },
        signal: input.signal,
      });
      const task = acceptedTask({ id: requireTaskId(data, '腾讯视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/v1/wand/hunyuan-video/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === 'succeeded' ? urlsToArtifacts(data?.videos, 'video') : [];
      return createTask({
        id: taskId, provider: 'tencent', channelId: channel.id, model: options.model || data?.model || '', type: 'video', status, artifacts,
        error: status === 'failed' ? taskError(data, '腾讯视频生成失败') : null,
        requestId: data?.request_id || data?.task_id || taskId, rawStatus: data?.status,
      });
    },
  };
}
