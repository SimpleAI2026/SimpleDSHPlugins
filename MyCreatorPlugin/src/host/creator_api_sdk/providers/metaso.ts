import { randomUUID } from 'node:crypto';
import type { CreatorAdapter, GenerateInput, MediaTask, SDKChannel } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const VIDEO_REFERENCES = [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 9 }];
const DEFINITIONS = [
  { id: 'MiniMax-H3-Image', type: 'image' as const, sync: false, parameters: { size: { default: '2560x1440' }, output_format: { enum: ['jpeg', 'png', 'webp'], default: 'jpeg' }, enhance_prompt: { default: true } }, references: [{ role: 'reference', type: 'image', max_items: 3 }] },
  { id: 'MiniMax-H3', type: 'video' as const, sync: false, supportsCancel: true, parameters: { resolution: { enum: ['480p', '512p', '768P', '1080p', '2K'], default: '768P' }, duration: { minimum: 4, maximum: 30, default: 5 }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: 'adaptive' }, generate_audio: { default: true } }, references: VIDEO_REFERENCES },
  { id: 'happywan', type: 'video' as const, sync: false, supportsCancel: true, parameters: { resolution: { enum: ['480p', '720p', '1080p'], default: '720p' }, duration: { minimum: 2, maximum: 45, default: 5 }, aspect_ratio: { enum: ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'], default: 'adaptive' } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 50 }] },
  { id: 'seedance-2.0-mini', type: 'video' as const, sync: false, supportsCancel: true, parameters: { resolution: { enum: ['480p', '720p'], default: '720p' }, duration: { minimum: 4, maximum: 15, default: 5 } }, references: VIDEO_REFERENCES },
  { id: 'seedance-2.0-fast', type: 'video' as const, sync: false, supportsCancel: true, parameters: { resolution: { enum: ['480p', '720p'], default: '720p' }, duration: { minimum: 4, maximum: 15, default: 5 } }, references: VIDEO_REFERENCES },
  { id: 'seedance-2.0', type: 'video' as const, sync: false, supportsCancel: true, parameters: { resolution: { enum: ['480p', '720p', '1080p', '4k'], default: '720p' }, duration: { minimum: 4, maximum: 15, default: 5 } }, references: VIDEO_REFERENCES },
  { id: 'seedance-2.5', type: 'video' as const, sync: false, supportsCancel: true, parameters: { resolution: { enum: ['480p', '720p', '1080p'], default: '720p' }, duration: { minimum: 4, maximum: 30, default: 5 } }, references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: 30 }] },
];

function content(input: GenerateInput, references: any[]) {
  const rows: any[] = [{ type: 'text', text: input.prompt }];
  for (const reference of references) {
    if (reference.type === 'video') rows.push({ type: 'video_url', video_url: { url: reference.url }, role: 'reference_video' });
    else if (reference.type === 'audio') rows.push({ type: 'audio_url', audio_url: { url: reference.url }, role: 'reference_audio' });
    else rows.push({ type: 'image_url', image_url: { url: reference.url }, role: reference.role || 'reference_image' });
  }
  return rows;
}

async function listRemoteModels(channel: SDKChannel, signal?: AbortSignal) {
  const data = await request(channel, '/api/minimax/v1/models', {
    signal,
    timeoutMs: channel.timeoutMs ?? 20000,
  });
  return (Array.isArray(data?.data) ? data.data : []).map((row: any) => ({
    id: String(row?.id || ''),
    type: /image/i.test(String(row?.id || '')) ? 'image' : 'video',
  })).filter((row: any) => row.id);
}

export function createMetasoAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  const submissions = new Map<string, string>();

  function idempotency(input: GenerateInput, body: unknown): string {
    const key = input.idempotencyKey || randomUUID();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
      throw new Error('Metaso Idempotency-Key 必须是 UUID');
    }
    const fingerprint = JSON.stringify(body);
    const previous = submissions.get(key);
    if (previous && previous !== fingerprint) throw new Error('同一 Metaso Idempotency-Key 不能用于不同参数');
    submissions.set(key, fingerprint);
    return key;
  }

  return {
    catalog: (channel) => catalogFrom(channel, DEFINITIONS),
    discoverModels: (channel, signal) => listRemoteModels(channel, signal),
    async probeConnection(channel, signal) {
      return { provider: 'metaso', models: await listRemoteModels(channel, signal) };
    },
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      if (references.length > 3) throw new Error('Metaso 图片最多支持 3 张参考图');
      const body = {
        model: input.model,
        prompt: input.prompt,
        size: input.size || '2560x1440',
        output_format: input.providerOptions?.output_format || 'jpeg',
        ...(references.length > 0 ? { images: references.map((ref) => ({ image_url: ref.url })) } : {}),
        ...(typeof input.providerOptions?.enhance_prompt === 'boolean' ? { enhance_prompt: input.providerOptions.enhance_prompt } : {}),
      };
      const key = idempotency(input, body);
      await input.onDispatch?.();
      const data = await request(channel, '/api/minimax/v2/image_generation', { method: 'POST', body, idempotencyKey: key, signal: input.signal });
      const task = acceptedTask({ id: requireTaskId(data, 'Metaso 图片'), channel, model: input.model!, type: 'image' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      const happywan = input.model === 'happywan' || input.model === 'happywan-prime';
      const body = {
        model: input.model,
        content: content(input, references),
        resolution: input.resolution || (happywan ? '720p' : '768P'),
        duration: input.duration || 5,
        ratio: input.aspect_ratio || (references.length > 0 ? 'adaptive' : '16:9'),
        ...(input.model === 'MiniMax-H3' && typeof input.generateAudio === 'boolean' ? { generate_audio: input.generateAudio } : {}),
        ...(happywan ? { model_parameters: { ...(typeof input.generateAudio === 'boolean' ? { generate_audio: input.generateAudio } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}) } } : {}),
        ...(input.providerOptions?.fast_mode !== undefined && input.model === 'MiniMax-H3' ? { fast_mode: Boolean(input.providerOptions.fast_mode) } : {}),
      };
      const key = idempotency(input, body);
      await input.onDispatch?.();
      const data = await request(channel, '/api/minimax/v2/video_generation', { method: 'POST', body, idempotencyKey: key, signal: input.signal });
      const task = acceptedTask({ id: requireTaskId(data, 'Metaso 视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      const type = options.type || 'video';
      const path = type === 'image' ? `/api/minimax/v2/query/image_generation/${encodeURIComponent(taskId)}` : `/api/minimax/v2/query/video_generation/${encodeURIComponent(taskId)}`;
      const data = await request(channel, path, { signal: options.signal, retries: 2 });
      const raw = data?.task || data || {};
      const status = normalizeStatus(raw.status);
      const content = raw.content || {};
      const artifacts = status === 'succeeded' ? urlsToArtifacts([content.url], type).map((artifact) => ({
        ...artifact,
        ...(content.file_id ? { file_id: String(content.file_id) } : {}),
        ...(content.filename ? { filename: String(content.filename) } : {}),
      })) : [];
      return createTask({
        id: taskId, provider: 'metaso', channelId: channel.id, model: options.model || raw.model || '', type, status, artifacts,
        error: status === 'failed' ? taskError(raw, 'Metaso 任务生成失败') : null,
        requestId: raw.id || taskId, rawStatus: raw.status,
      });
    },
    async cancelTask(channel, taskId, options = {}) {
      if (options.type === 'image') throw new Error('Metaso 图片任务未提供已核实的远端取消接口');
      const data = await request(channel, `/api/minimax/v2/video_generation/${encodeURIComponent(taskId)}`, { method: 'DELETE', signal: options.signal });
      return createTask({
        id: taskId, provider: 'metaso', channelId: channel.id, model: options.model || '', type: 'video', status: 'cancelled',
        requestId: data?.task_id || taskId, rawStatus: data?.status || 'cancelled',
      });
    },
  };
}
