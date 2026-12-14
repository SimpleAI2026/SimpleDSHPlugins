import { randomUUID } from 'node:crypto';
import type { CreatorAdapter, MediaArtifact, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { dataArtifact } from '../core/tasks.ts';
import { acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls } from './helpers.ts';

const DEFINITIONS = [
  { id: 'gemini-nano-banana-3', type: 'image' as const, parameters: { aspect_ratio: { enum: ['1:1', '16:9', '9:16', '4:3', '3:4'], default: '16:9' }, resolution: { enum: ['1K', '2K', '4K', '8K'], default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 6 }] },
  { id: 'gemini-nano-banana-2.1', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K', '4K'], default: '2K' } } },
  { id: 'gemini-3.1-flash-lite-image', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K'], default: '1K' } } },
  { id: 'gemini-3.1-flash-image', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K', '4K'], default: '2K' } } },
  { id: 'gemini-3-pro-image', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K', '4K'], default: '2K' } } },
  { id: 'gemini-omni-1.2-flash', type: 'video' as const, sync: false, parameters: { aspect_ratio: { enum: ['16:9', '9:16'], default: '16:9' }, resolution: { enum: ['360p', '720p', '1080p'], default: '720p' }, duration: { minimum: 3, maximum: 15, default: 10 } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 6 }] },
];

function outputArtifacts(data: any, type: 'image' | 'video'): MediaArtifact[] {
  const content = (data?.steps || []).filter((step: any) => step?.type === 'model_output').flatMap((step: any) => step?.content || []);
  return content.flatMap((item: any, index: number) => {
    if (item?.type !== type || typeof item?.data !== 'string' || !item.data) return [];
    const mime = item.mime_type || (type === 'video' ? 'video/mp4' : 'image/png');
    return [dataArtifact(item.data, type, mime, index)];
  });
}

export function createGoogleAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const contents = references.length > 0
        ? [{ type: 'text', text: input.prompt }, ...references.map((ref) => {
            const url = String(ref.url || '');
            return { type: 'image', data: url.startsWith('data:') ? url.split(',')[1] : undefined, url: url.startsWith('data:') ? undefined : url };
          })]
        : input.prompt;
      await input.onDispatch?.();
      const data = await request(channel, '/v1beta/interactions', {
        method: 'POST',
        headers: { 'Api-Revision': '2026-05-20' },
        body: {
          model: input.model,
          input: contents,
          response_format: { type: 'image', aspect_ratio: input.aspect_ratio || '16:9', image_size: input.resolution || '2K' },
        },
        signal: input.signal,
        timeoutMs: 600000,
      });
      const artifacts = outputArtifacts(data, 'image');
      if (artifacts.length === 0) throw new Error('Google Gemini 未返回图片');
      const task = completedTask({ id: data?.id || `google_${randomUUID()}`, channel, model: input.model!, type: 'image', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const contents = references.length > 0
        ? [{ type: 'text', text: input.prompt }, ...references.map((ref) => ({ type: ref.type === 'video' ? 'video' : 'image', url: ref.url }))]
        : input.prompt;
      await input.onDispatch?.();
      const data = await request(channel, '/v1beta/interactions', {
        method: 'POST',
        headers: { 'Api-Revision': '2026-05-20' },
        body: {
          model: input.model,
          input: contents,
          response_format: { aspect_ratio: input.aspect_ratio || '16:9', resolution: input.resolution || '720p', duration: `${input.duration || 10}s` },
        },
        signal: input.signal,
        timeoutMs: 600000,
      });
      const artifacts = outputArtifacts(data, 'video');
      if (artifacts.length === 0) throw new Error('Google Gemini 未返回视频');
      const task = completedTask({ id: data?.id || `google_${randomUUID()}`, channel, model: input.model!, type: 'video', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
  };
}
