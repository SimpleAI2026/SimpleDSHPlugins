import type { CreatorAdapter, MediaTask, SDKChannel } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'viduq2', type: 'image' as const, sync: false, parameters: { resolution: { enum: ['1080p', '2K', '4K'], default: '2K' }, aspect_ratio: { enum: ['16:9', '9:16', '1:1', '4:3', '3:4'], default: '16:9' } }, references: [{ role: 'reference', type: 'image', max_items: 7 }] },
  { id: 'viduq1', type: 'image' as const, sync: false, parameters: { resolution: { enum: ['1080p'], default: '1080p' } }, references: [{ role: 'reference', type: 'image', max_items: 7 }] },
  { id: 'viduq3-pro', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['540p', '720p', '1080p'], default: '1080p' }, duration: { minimum: 1, maximum: 16, default: 5 }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1'], default: 'adaptive' } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 7 }] },
  { id: 'viduq3-turbo', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['540p', '720p', '1080p'], default: '1080p' }, duration: { minimum: 1, maximum: 16, default: 5 } } },
  { id: 'viduq4-preview', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['540p', '720p', '1080p', '2K', '4K'], default: '1080p' }, duration: { minimum: 3, maximum: 16, default: 5 } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 7 }] },
  { id: 'viduq2-pro', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['540p', '720p', '1080p'], default: '1080p' }, duration: { minimum: 1, maximum: 10, default: 5 } } },
  { id: 'viduq2-turbo', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['540p', '720p', '1080p'], default: '1080p' }, duration: { minimum: 1, maximum: 10, default: 5 } } },
  { id: 'viduq1-classic', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['1080p'], default: '1080p' }, duration: { enum: [5], default: 5 } } },
];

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
      const prepared = await prepareReferences(input);
      const images = referenceUrls(prepared.references).map((ref) => ref.url);
      await input.onDispatch?.();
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
      });
      const task = acceptedTask({ id: requireTaskId(data, 'Vidu 图片'), channel, model: input.model!, type: 'image' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const first = referenceUrls(prepared.references, 'first_frame')[0]?.url;
      const last = referenceUrls(prepared.references, 'last_frame')[0]?.url;
      const references = referenceUrls(prepared.references, 'reference').map((ref) => ref.url);
      const path = first && last ? '/ent/v2/start-end2video' : first ? '/ent/v2/img2video' : references.length > 0 ? '/ent/v2/reference2video' : '/ent/v2/text2video';
      const images = first && last ? [first, last] : first ? [first] : references;
      await input.onDispatch?.();
      const data = await request(channel, path, {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(images.length > 0 ? { images } : {}),
          duration: input.duration || 5,
          ...(input.resolution ? { resolution: input.resolution } : {}),
          ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}),
          ...(typeof input.generateAudio === 'boolean' ? { audio: input.generateAudio } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        },
        signal: input.signal,
      });
      const task = acceptedTask({ id: requireTaskId(data, 'Vidu 视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    getTask,
  };
}
