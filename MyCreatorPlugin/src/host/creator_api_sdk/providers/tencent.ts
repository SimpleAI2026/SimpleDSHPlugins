import type { CreatorAdapter, GenerateInput, MediaTask } from '../types.ts';
import { request } from '../core/request.ts';
import { assertPublicReferenceUrl, parseImageDataUrl, referenceError as inputError } from '../core/references.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, urlsToArtifacts } from './helpers.ts';

const DEFINITIONS = [
  { id: 'hy-image-v3.5-preview', type: 'image' as const, parameters: { size: { enum: ['1024x1024', '2048x2048', '4096x4096'], default: '1024x1024' } }, references: [{ role: 'reference', type: 'image', max_items: 4 }] },
  { id: 'hy-video-v1.5', type: 'video' as const, sync: false, parameters: { resolution: { enum: ['720p'], default: '720p' }, duration: { enum: [5], default: 5 }, aspect_ratio: { enum: ['16:9', '9:16', '1:1', '4:3', '3:4'], default: '16:9' } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }] },
];

function referenceError(code: string, detail: string) {
  return inputError(code, `腾讯混元 ${detail}`);
}

async function imageSources(input: GenerateInput, video: boolean) {
  const { references = [] } = await prepareReferences(input);
  if (references.length > (video ? 1 : 4)) throw referenceError('reference_count_exceeded', video ? '图生视频仅支持一张首帧' : '最多支持四张参考图');
  return references.map((ref) => {
    if (ref.type !== 'image' || ref.role !== (video ? 'first_frame' : 'reference')) {
      throw referenceError('reference_role_unsupported', '当前接口不支持所选素材角色');
    }
    if (!ref.url) throw referenceError('reference_source_unsupported', '图片需要公网 URL 或 Data URL');
    if (!/^data:/i.test(ref.url)) {
      assertPublicReferenceUrl(ref.url);
      return { source: ref.url, inline: false };
    }
    const image = parseImageDataUrl(ref.url);
    if (!['image/jpeg', 'image/png'].includes(image.mimeType)) throw referenceError('reference_source_unsupported', '图片需要 JPEG 或 PNG');
    if (image.byteLength > (video ? 10_000_000 : 20_000_000)) throw referenceError('reference_too_large', `图片不超过 ${video ? 10 : 20} MB`);
    return { source: `data:${image.mimeType};base64,${image.base64}`, inline: true };
  });
}

export function createTencentAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    async generateImage(channel, input) {
      const references = await imageSources(input, false);
      const data = await request(channel, '/v1/wand/hunyuan-image/v35-generation', {
        method: 'POST',
        body: {
          model: input.model,
          size: input.size || '1024x1024',
          messages: [{ role: 'user', content: [{ type: 'text', text: input.prompt }, ...references.map((ref) => ({ type: 'image_url', image_url: { url: ref.source } }))] }],
        },
        signal: input.signal,
        timeoutMs: 600000,
        onDispatch: input.onDispatch,
      });
      const url = data?.choices?.[0]?.delta?.image?.url || data?.choices?.[0]?.message?.image?.url || data?.data?.[0]?.url;
      const artifacts = urlsToArtifacts([url], 'image');
      if (artifacts.length === 0) throw new Error('腾讯混元未返回图片');
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ''), channel, model: input.model!, type: 'image', artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const [first] = await imageSources(input, true);
      if (first && input.aspect_ratio !== undefined) {
        throw referenceError('invalid_model_parameter', '图生视频比例由首帧决定，不支持指定比例');
      }
      const data = await request(channel, '/v1/wand/hunyuan-video/generation', {
        method: 'POST',
        body: {
          model: input.model,
          prompt: input.prompt,
          ...(first ? first.inline ? { image: first.source } : { image_url: first.source } : { aspect_ratio: input.aspect_ratio || '16:9' }),
          duration: 5,
          resolution: '720p',
          ...(input.providerOptions?.negative_prompt ? { negative_prompt: input.providerOptions.negative_prompt } : {}),
          ...(input.seed !== undefined ? { seed: input.seed } : {}),
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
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
