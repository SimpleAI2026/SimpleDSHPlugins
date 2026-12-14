import type { CreatorAdapter, MediaTask, SDKChannel } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'doubao-seedream-5-5-261028', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedream-5-0-pro-260628', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedream-5-0-flash-260915', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedream-4-0-260415', type: 'image' as const, parameters: { size: { default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 10 }] },
  { id: 'doubao-seedance-2-5-260628', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480p', '720p', '1080p', '4K'], default: '720p' }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: 'adaptive' }, duration: { minimum: 4, maximum: 30, default: 5 }, generate_audio: { default: true } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 30 }] },
  { id: 'doubao-seedance-2-5-flash-261115', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480p', '720p'], default: '720p' }, duration: { minimum: 4, maximum: 30, default: 5 } } },
  { id: 'doubao-seedance-2-0-260128', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480p', '720p', '1080p', '4K'], default: '720p' }, duration: { minimum: 4, maximum: 15, default: 5 } } },
  { id: 'doubao-seedance-2-0-fast-260128', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480p', '720p'], default: '720p' }, duration: { minimum: 4, maximum: 15, default: 5 } } },
  { id: 'doubao-seedance-2-0-mini-260615', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['480p', '720p'], default: '720p' }, duration: { minimum: 4, maximum: 15, default: 5 } } },
];

function videoContent(input: any, references: any[]) {
  const content: any[] = [{ type: 'text', text: input.prompt }];
  for (const reference of references) {
    if (!reference.url) continue;
    if (reference.type === 'video') content.push({ type: 'video_url', video_url: { url: reference.url }, role: 'reference_video' });
    else if (reference.type === 'audio') content.push({ type: 'audio_url', audio_url: { url: reference.url }, role: 'reference_audio' });
    else content.push({ type: 'image_url', image_url: { url: reference.url }, role: reference.role || 'reference_image' });
  }
  return content;
}

export function createVolcengineAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      await input.onDispatch?.();
      const data = await request(channel, '/images/generations', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(references.length > 0 ? { image: references.map((ref) => ref.url) } : {}),
          size: input.size || input.resolution || '2K',
          response_format: 'url',
          ...(input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {}),
          ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
        },
        signal: input.signal,
        timeoutMs: 600000,
      });
      const artifacts = urlsToArtifacts(data?.data, 'image');
      if (artifacts.length === 0) throw new Error('火山方舟未返回图片');
      const task = completedTask({ id: requireTaskId(data, '火山方舟图片'), channel, model: input.model!, type: 'image', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      await input.onDispatch?.();
      const data = await request(channel, '/contents/generations/tasks', {
        method: 'POST',
        body: {
          model: input.model,
          content: videoContent(input, referenceUrls(prepared.references)),
          resolution: input.resolution || '720p',
          ratio: input.aspect_ratio || 'adaptive',
          duration: input.duration || 5,
          ...(typeof input.generateAudio === 'boolean' ? { generate_audio: input.generateAudio } : {}),
          ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
        },
        signal: input.signal,
      });
      const task = acceptedTask({ id: requireTaskId(data, '火山方舟视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const data = await request(channel, `/contents/generations/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
      const status = normalizeStatus(data?.status);
      const artifacts = status === 'succeeded' ? urlsToArtifacts([data?.content?.video_url], 'video') : [];
      return createTask({
        id: taskId, provider: 'volcengine', channelId: channel.id, model: options.model || data?.model || '', type: 'video', status, artifacts,
        error: status === 'failed' ? taskError(data, '火山方舟视频生成失败') : null,
        requestId: data?.id || taskId, rawStatus: data?.status,
      });
    },
  };
}
