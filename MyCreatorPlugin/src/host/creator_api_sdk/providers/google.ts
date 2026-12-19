import { randomUUID } from 'node:crypto';
import type { CreatorAdapter, MediaArtifact, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { assertPublicReferenceUrl, parseImageDataUrl, referenceError as inputError, type MediaReference } from '../core/references.ts';
import { dataArtifact } from '../core/tasks.ts';
import { acceptTask, catalogFrom, completedTask, prepareReferences } from './helpers.ts';

const DEFINITIONS = [
  { id: 'gemini-nano-banana-3', type: 'image' as const, parameters: { aspect_ratio: { enum: ['1:1', '16:9', '9:16', '4:3', '3:4'], default: '16:9' }, resolution: { enum: ['1K', '2K', '4K', '8K'], default: '2K' } }, references: [{ role: 'reference', type: 'image', max_items: 6 }] },
  { id: 'gemini-nano-banana-2.1', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K', '4K'], default: '2K' } } },
  { id: 'gemini-3.1-flash-lite-image', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K'], default: '1K' } } },
  { id: 'gemini-3.1-flash-image', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K', '4K'], default: '2K' } } },
  { id: 'gemini-3-pro-image', type: 'image' as const, parameters: { resolution: { enum: ['1K', '2K', '4K'], default: '2K' } } },
  { id: 'gemini-omni-1.2-flash', type: 'video' as const, sync: true, parameters: { aspect_ratio: { enum: ['16:9', '9:16'], default: '16:9' }, resolution: { enum: ['360p', '720p', '1080p', '4k'], default: '720p' }, duration: { minimum: 3, maximum: 15, default: 10 } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 6 }] },
];

const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
};
const IMAGE_MIMES = new Set(Object.values(IMAGE_MIME_BY_EXTENSION));

function referenceError(code: string, detail: string) {
  return inputError(code, `Google Gemini ${detail}`);
}

function imageContent(ref: MediaReference) {
  if (ref.type !== 'image') throw referenceError('reference_role_unsupported', '当前创作路径只接收图片素材');
  if (!ref.url) throw referenceError('reference_source_unsupported', '图片需要 Data URL 或 HTTPS 图片/Files URI');
  if (/^data:/i.test(ref.url)) {
    const image = parseImageDataUrl(ref.url);
    if (!IMAGE_MIMES.has(image.mimeType)) throw referenceError('reference_source_unsupported', '不支持该图像 MIME 格式');
    return { type: 'image', data: image.base64, mime_type: image.mimeType };
  }
  const parsed = assertPublicReferenceUrl(ref.url);
  if (parsed.protocol !== 'https:') throw referenceError('reference_source_unsupported', '外部图片链接需要 HTTPS');
  const ext = /\.([a-z0-9]+)$/i.exec(parsed.pathname)?.[1]?.toLowerCase();
  const mime = ref.mime_type === 'image/jpg' ? 'image/jpeg' : ref.mime_type || (ext ? IMAGE_MIME_BY_EXTENSION[ext] : undefined);
  if (!mime || !IMAGE_MIMES.has(mime)) {
    throw referenceError('reference_source_unsupported', '无法确认 URI 图片格式，请提供 mime_type 或选择可解码的本地图');
  }
  return { type: 'image', uri: ref.url, mime_type: mime };
}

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
      const { references = [] } = await prepareReferences(input);
      if (references.some((ref) => ref.role !== 'reference') || (references.length > 0 && input.model !== 'gemini-nano-banana-3')) {
        throw referenceError('reference_role_unsupported', '此图片模型或路径未开放所选参考图角色');
      }
      if (references.length > 6) throw referenceError('reference_count_exceeded', '该图片选择器最多支持 6 张参考图');
      const contents = references.length > 0
        ? [...references.map(imageContent), { type: 'text', text: input.prompt }]
        : input.prompt;
      const data = await request(channel, '/v1beta/interactions', {
        method: 'POST',
        headers: { 'Api-Revision': '2026-05-20' },
        body: {
          model: input.model,
          input: contents,
          response_format: { type: 'image', ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}), ...(input.resolution ? { image_size: input.resolution } : {}) },
        },
        signal: input.signal,
        timeoutMs: 600000,
        onDispatch: input.onDispatch,
      });
      const artifacts = outputArtifacts(data, 'image');
      if (artifacts.length === 0) throw new Error('Google Gemini 未返回图片');
      const task = completedTask({ id: data?.id || `google_${randomUUID()}`, channel, model: input.model!, type: 'image', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const { references = [] } = await prepareReferences(input);
      const first = references.filter((ref) => ref.role === 'first_frame');
      const last = references.filter((ref) => ref.role === 'last_frame');
      const ordinary = references.filter((ref) => ref.role === 'reference');
      if (first.length + last.length + ordinary.length !== references.length) {
        throw referenceError('reference_role_unsupported', '当前视频路径不支持所选素材角色');
      }
      if (first.length > 1 || last.length > 1 || ordinary.length > 6) {
        throw referenceError('reference_count_exceeded', '首帧、尾帧各最多一张，普通参考图最多 6 张');
      }
      if ((!first.length && last.length) || (first.length && ordinary.length)) {
        throw referenceError('reference_combination_invalid', '尾帧需要首帧，且帧驱动不能混用普通参考图');
      }
      const duration = input.duration ?? 10;
      const durationMax = last.length ? 10 : 15;
      if (!Number.isInteger(duration) || duration < 3 || duration > durationMax) {
        throw referenceError('invalid_model_parameter', `当前视频场景使用 3 至 ${durationMax} 秒整数时长`);
      }
      const taskMode = first.length ? 'image_to_video' : ordinary.length ? 'reference_to_video' : undefined;
      const contents = taskMode
        ? [...(first.length ? [...first, ...last] : ordinary).map(imageContent), { type: 'text', text: input.prompt }]
        : input.prompt;
      const data = await request(channel, '/v1beta/interactions', {
        method: 'POST',
        headers: { 'Api-Revision': '2026-05-20' },
        body: {
          model: input.model,
          input: contents,
          response_format: { type: 'video', aspect_ratio: input.aspect_ratio || '16:9', resolution: input.resolution || '720p', duration: `${duration}s` },
          ...(taskMode ? { generation_config: { video_config: { task: taskMode } } } : {}),
        },
        signal: input.signal,
        timeoutMs: 600000,
        onDispatch: input.onDispatch,
      });
      const artifacts = outputArtifacts(data, 'video');
      if (artifacts.length === 0) throw new Error('Google Gemini 未返回视频');
      const task = completedTask({ id: data?.id || `google_${randomUUID()}`, channel, model: input.model!, type: 'video', artifacts, requestId: data?.id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
  };
}
