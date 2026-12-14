import { randomUUID } from 'node:crypto';
import type { ConnectionProbeResult, SDKChannel as NormalizedChannel, ModelSpec } from '../types.ts';
import { compact, redact, request } from '../core/request.ts';
import { inlineReferences, toReferences } from '../core/references.ts';

export const MINIMAX_CN_BASE = 'https://api.minimaxi.com';
export const MINIMAX_GLOBAL_BASE = 'https://api.minimax.io';

export const MINIMAX_IMAGE_MODELS = [
  {
    id: 'image-01',
    type: 'image',
    parameters: {
      aspect_ratio: { enum: ['1:1', '16:9', '4:3', '3:2', '2:3', '3:4', '9:16', '21:9'], default: '16:9' },
      resolution: { enum: ['1K', '2K'], default: '2K' },
    },
    references: [{ role: 'reference', type: 'image', max_items: 1 }],
  },
  {
    id: 'image-01-live',
    type: 'image',
    parameters: {
      aspect_ratio: { enum: ['1:1', '16:9', '4:3', '3:2', '2:3', '3:4', '9:16', '21:9'], default: '16:9' },
      resolution: { enum: ['1K', '2K'], default: '2K' },
    },
    references: [{ role: 'reference', type: 'image', max_items: 1 }],
  },
];

const H3_IMAGE_RATIOS = ['1:1', '16:9', '4:3', '3:2', '2:3', '3:4', '9:16', '21:9'];

/** MiniMax-H3-Image：/v1/images/generations 与 /v1/images/edits */
export const MINIMAX_H3_IMAGE_MODELS = [
  {
    id: 'MiniMax-H3-Image',
    type: 'image',
    parameters: {
      aspect_ratio: { enum: H3_IMAGE_RATIOS, default: '16:9' },
      resolution: { enum: ['1K', '2K', '4K'], default: '2K' },
    },
    references: [{ role: 'reference', type: 'image', max_items: 16 }],
  },
  {
    id: 'MiniMax-H3-Image-Highspeed',
    type: 'image',
    parameters: {
      aspect_ratio: { enum: H3_IMAGE_RATIOS, default: '16:9' },
      resolution: { enum: ['1K', '2K', '4K'], default: '2K' },
    },
    references: [{ role: 'reference', type: 'image', max_items: 16 }],
  },
];

const H3_VIDEO_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const hourRange = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

function h3VideoModel(id: string, resolutions: string[], durations: number[]) {
  return {
    id,
    type: 'video',
    parameters: {
      aspect_ratio: { enum: H3_VIDEO_RATIOS, default: '16:9' },
      resolution: { enum: resolutions, default: resolutions[0] },
      duration: { enum: durations, default: durations[0] },
      generate_audio: { default: true },
    },
    references: [
      { role: 'first_frame', type: 'image', max_items: 1 },
      { role: 'last_frame', type: 'image', max_items: 1 },
      { role: 'reference', type: 'image', max_items: 9 },
    ],
  };
}

/** MiniMax-H3 视频：/v2/video_generation 与 /v2/query/video_generation/{task_id} */
export const MINIMAX_H3_VIDEO_MODELS = [
  h3VideoModel('MiniMax-H3', ['768P', '2K'], hourRange(4, 15)),
  h3VideoModel('MiniMax-H3-Highspeed', ['480P', '768P'], hourRange(4, 15)),
  h3VideoModel('MiniMax-H3-Lite', ['480P', '768P'], hourRange(4, 15)),
  h3VideoModel('MiniMax-H3-Max', ['480P', '768P'], hourRange(5, 15)),
];

export const MINIMAX_VIDEO_MODELS = [
  {
    id: 'MiniMax-Hailuo-2.3',
    type: 'video',
    parameters: {
      aspect_ratio: { enum: ['16:9', '9:16', '1:1'], default: '16:9' },
      resolution: { enum: ['768P', '1080P'], default: '1080P' },
      duration: { enum: [6, 10], default: 6 },
    },
    references: [
      { role: 'first_frame', type: 'image', max_items: 1 },
      { role: 'last_frame', type: 'image', max_items: 1 },
    ],
  },
  {
    id: 'MiniMax-Hailuo-2.3-Fast',
    type: 'video',
    parameters: {
      aspect_ratio: { enum: ['16:9', '9:16', '1:1'], default: '16:9' },
      resolution: { enum: ['768P', '1080P'], default: '768P' },
      duration: { enum: [6, 10], default: 6 },
    },
    references: [
      { role: 'first_frame', type: 'image', max_items: 1 },
    ],
  },
  {
    id: 'MiniMax-Hailuo-02',
    type: 'video',
    parameters: {
      aspect_ratio: { enum: ['16:9', '9:16', '1:1'], default: '16:9' },
      resolution: { enum: ['512P', '768P', '1080P'], default: '768P' },
      duration: { enum: [6, 10], default: 6 },
    },
    references: [
      { role: 'first_frame', type: 'image', max_items: 1 },
      { role: 'last_frame', type: 'image', max_items: 1 },
    ],
  },
  {
    id: 'T2V-01',
    type: 'video',
    parameters: {
      aspect_ratio: { enum: ['16:9'], default: '16:9' },
      resolution: { enum: ['720P'], default: '720P' },
      duration: { enum: [6], default: 6 },
    },
    references: [],
  },
  {
    id: 'I2V-01',
    type: 'video',
    parameters: {
      aspect_ratio: { enum: ['16:9'], default: '16:9' },
      resolution: { enum: ['720P'], default: '720P' },
      duration: { enum: [6], default: 6 },
    },
    references: [{ role: 'first_frame', type: 'image', max_items: 1 }],
  },
];

export function minimaxCatalog(channel: NormalizedChannel): ModelSpec[] {
  const custom = Array.isArray(channel.models) && channel.models.length > 0 ? channel.models : null;
  const builtins = [...MINIMAX_IMAGE_MODELS, ...MINIMAX_H3_IMAGE_MODELS, ...MINIMAX_VIDEO_MODELS, ...MINIMAX_H3_VIDEO_MODELS].map((m) => ({
    id: m.id,
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    type: m.type as 'image' | 'video',
    provider: 'minimax',
    sync: m.type === 'image',
    supportsCancel: false,
    parameters: m.parameters,
    references: m.references,
    providerOptions: null,
  }));
  if (!custom) return builtins;
  const existingIds = new Set(builtins.map((b) => b.id));
  const extra = custom
    .filter((id) => !existingIds.has(id))
    .map((id) => ({
      id,
      channelId: channel.id,
      channelName: channel.name,
      driver: channel.driver,
      type: /hailuo|t2v|i2v|s2v|video/i.test(id) ? 'video' as const : 'image' as const,
      provider: 'minimax',
      sync: !/hailuo|t2v|i2v|s2v|video/i.test(id),
      supportsCancel: false,
      parameters: {},
      references: [],
      providerOptions: null,
    }));
  return [...builtins, ...extra];
}

function assertBaseResp(data: any, action: string) {
  const code = data?.base_resp?.status_code;
  if (typeof code === 'number' && code !== 0) {
    const msg = data?.base_resp?.status_msg || `status_code ${code}`;
    throw Object.assign(new Error(`MiniMax ${action} 失败 (${code}): ${msg}`), { code: String(code) });
  }
}

function mapVideoStatus(rawStatus: string): string {
  switch (rawStatus) {
    case 'Preparing':
    case 'Queueing':
      return 'queued';
    case 'Processing':
      return 'running';
    case 'Success':
      return 'succeeded';
    case 'Fail':
      return 'failed';
    default:
      return 'running';
  }
}

export async function probeMiniMaxConnection(channel: NormalizedChannel, signal?: AbortSignal): Promise<ConnectionProbeResult> {
  const data = await request(channel, '/v1/files/list?purpose=video_generation', {
    signal,
    timeoutMs: channel.timeoutMs ?? 15000,
  });
  const status = data?.base_resp?.status_code;
  if (typeof status === 'number' && status !== 0) {
    const reason = data.base_resp.status_msg || '请检查 API Key';
    throw Object.assign(new Error(redact(`MiniMax 鉴权失败 (${status}): ${reason}`, channel.apiKey)), { code: String(status) });
  }
  return {
    provider: channel.provider || 'minimax',
    models: minimaxCatalog(channel).map((model) => ({ id: model.id, type: model.type })),
  };
}

export function createMiniMaxDriver({
  request,
  settle,
  localTasks,
}: {
  request: (channel: NormalizedChannel, path: string, opts?: any) => Promise<any>;
  settle: (task: any, waitSeconds: number, channel: NormalizedChannel, signal?: AbortSignal) => Promise<any>;
  localTasks: Map<string, { task: any; channelId: string; at: number }>;
}) {
  const H3_IMAGE_RE = /^MiniMax-H3-Image/;
  const H3_VIDEO_RE = /^MiniMax-H3(-|$)/;

  function normalizeArea(value: unknown): string {
    const raw = typeof value === 'string' ? value.trim().toUpperCase() : '';
    return ['1K', '2K', '4K'].includes(raw) ? raw : '';
  }

  async function generateH3Image(channel: NormalizedChannel, input: any, prepared: { references?: any[]; inlined?: number }) {
    const refs = (prepared.references || []).filter((r) => typeof r.url === 'string' && r.url);
    if (refs.length > 16) throw new Error('MiniMax H3 图片编辑最多支持 16 张参考图');
    const body: Record<string, unknown> = compact({
      model: input.model,
      prompt: input.prompt,
      n: Number.isFinite(input.n) ? input.n : 1,
      size: 'auto',
      aspect_ratio: input.aspect_ratio,
      area: normalizeArea(input.resolution),
      response_format: 'url',
      aigc_watermark: typeof input.providerOptions?.watermark === 'boolean' ? input.providerOptions.watermark : undefined,
    });
    if (refs.length > 0) body.images = refs.map((r) => ({ image_url: r.url }));
    await input.onDispatch?.();
    const data = await request(channel, refs.length > 0 ? '/v1/images/edits' : '/v1/images/generations', {
      method: 'POST',
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 600000,
    });

    const outputFormat = typeof data?.output_format === 'string' ? data.output_format : 'jpeg';
    const mime = outputFormat === 'png' ? 'image/png' : outputFormat === 'webp' ? 'image/webp' : 'image/jpeg';
    const artifacts: any[] = [];
    const warnings: Array<Record<string, unknown>> = [];
    const items = Array.isArray(data?.data) ? data.data : [];
    items.forEach((item: any, index: number) => {
      if (item?.error) {
        warnings.push({
          index,
          code: item.error.code === undefined ? 'image_failed' : String(item.error.code),
          message: typeof item.error.message === 'string' ? item.error.message : '图片生成失败',
        });
        return;
      }
      if (typeof item?.url === 'string' && item.url) {
        artifacts.push({ index, kind: 'image', mime_type: mime, state: 'available', url: item.url, url_type: 'upstream', expires_at: null });
        return;
      }
      if (typeof item?.b64_json === 'string' && item.b64_json) {
        artifacts.push({ index, kind: 'image', mime_type: mime, state: 'available', url: `data:${mime};base64,${item.b64_json}`, url_type: 'inline', expires_at: null });
      }
    });
    if (artifacts.length === 0) {
      const first = warnings[0];
      throw Object.assign(
        new Error(`MiniMax 图片生成全部失败${first ? ` (${first.code}): ${first.message}` : ''}`),
        { code: first?.code ? String(first.code) : undefined },
      );
    }

    const taskId = `mm_img_${data?.request_id || randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = Math.floor(Date.now() / 1000);
    const task = {
      id: taskId,
      object: 'media.task',
      model: input.model,
      type: 'image',
      status: 'succeeded',
      progress: 100,
      created_at: now,
      finished_at: now,
      artifacts,
      error: null,
      billing: null,
      request_id: data?.request_id || null,
      channel_id: channel.id,
      ...(warnings.length > 0 ? { warnings } : {}),
      ...((prepared.inlined || 0) > 0 ? { inlined: prepared.inlined } : {}),
    };
    localTasks.set(taskId, { task, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(task);
    return task;
  }

  async function generateImage(channel: NormalizedChannel, input: any) {
    const modelId = input.model || 'image-01';
    if (H3_IMAGE_RE.test(modelId)) {
      const prepared = await inlineReferences(toReferences(input.references), input.signal);
      return generateH3Image(channel, { ...input, model: modelId }, prepared);
    }
    const prepared = await inlineReferences(toReferences(input.references), input.signal);
    const subjectRef = prepared.references?.find((r) => r.url);
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      aspect_ratio: input.aspect_ratio,
      n: Number.isFinite(input.n) ? input.n : 1,
      response_format: 'url',
      prompt_optimizer: true,
      aigc_watermark: typeof input.providerOptions?.watermark === 'boolean' ? input.providerOptions.watermark : undefined,
      subject_reference: subjectRef?.url
        ? [{ type: 'character', image_file: subjectRef.url }]
        : undefined,
    });
    await input.onDispatch?.();
    const data = await request(channel, '/v1/image_generation', {
      method: 'POST',
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 120000,
    });
    assertBaseResp(data, 'image_generation');

    const urls: string[] = Array.isArray(data?.data?.image_urls)
      ? data.data.image_urls
      : Array.isArray(data?.data)
        ? data.data.map((d: any) => d?.url).filter(Boolean)
        : [];
    const b64s: string[] = Array.isArray(data?.data?.image_base64) ? data.data.image_base64 : [];

    const artifacts: any[] = [];
    urls.forEach((url, index) => {
      if (typeof url === 'string' && url) {
        artifacts.push({
          index,
          kind: 'image',
          mime_type: 'image/jpeg',
          state: 'available',
          url,
          url_type: 'upstream',
          expires_at: null,
        });
      }
    });
    if (artifacts.length === 0 && b64s.length > 0) {
      b64s.forEach((b64, index) => {
        if (typeof b64 === 'string' && b64) {
          artifacts.push({
            index,
            kind: 'image',
            mime_type: 'image/png',
            state: 'available',
            url: `data:image/png;base64,${b64}`,
            url_type: 'inline',
            expires_at: null,
          });
        }
      });
    }
    if (artifacts.length === 0) throw new Error('MiniMax image_generation 未返回图片结果');

    const taskId = `mm_img_${data?.id || randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = Math.floor(Date.now() / 1000);
    const task = {
      id: taskId,
      object: 'media.task',
      model: modelId,
      type: 'image',
      status: 'succeeded',
      progress: 100,
      created_at: now,
      finished_at: now,
      artifacts,
      error: null,
      billing: null,
      request_id: data?.id || null,
      channel_id: channel.id,
      ...(prepared.inlined > 0 ? { inlined: prepared.inlined } : {}),
    };
    localTasks.set(taskId, { task, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(task);
    return task;
  }

  function videoTaskFromQuery(data: any, channel: NormalizedChannel, taskId: string, options: { model?: string; status: string; url?: string; error?: any }) {
    const status = options.status;
    const artifacts: any[] = [];
    if (status === 'succeeded' && typeof options.url === 'string' && options.url) {
      artifacts.push({
        index: 0,
        kind: 'video',
        mime_type: 'video/mp4',
        state: 'available',
        url: options.url,
        url_type: 'upstream',
        expires_at: null,
      });
    }
    return {
      id: String(data?.task_id || data?.task?.id || data?.id || taskId),
      object: 'media.task',
      model: options.model || data?.model || 'MiniMax-Hailuo-2.3',
      type: 'video',
      status,
      progress: status === 'succeeded' ? 100 : status === 'running' ? 50 : 10,
      created_at: Number(data?.created_at) || Math.floor(Date.now() / 1000),
      finished_at: status === 'succeeded' || status === 'failed' ? Math.floor(Date.now() / 1000) : null,
      artifacts,
      error: options.error && status === 'failed'
        ? { code: String(options.error.code || 'failed'), message: String(options.error.message || 'MiniMax 视频生成失败') }
        : null,
      billing: null,
      request_id: String(data?.request_id || data?.task_id || data?.task?.id || taskId),
      channel_id: channel.id,
    };
  }

  const VERSION_CACHE_LIMIT = 200;
  const versions = new Map<string, 'v1' | 'v2'>();

  function rememberVersion(taskId: string, version: 'v1' | 'v2') {
    versions.set(taskId, version);
    if (versions.size > VERSION_CACHE_LIMIT) {
      const oldest = versions.keys().next().value;
      if (oldest !== undefined) versions.delete(oldest);
    }
  }

  async function queryVideoV2Task(channel: NormalizedChannel, taskId: string, signal?: AbortSignal) {
    const data = await request(channel, `/v2/query/video_generation/${encodeURIComponent(taskId)}`, {
      method: 'GET',
      signal,
    });
    // 上游业务失败必须映射为 failed，而不是当成「仍在生成」（A4）
    const baseResp = data?.base_resp;
    if (baseResp && typeof baseResp.status_code === 'number' && baseResp.status_code !== 0) {
      return videoTaskFromQuery(data?.task || data || {}, channel, taskId, {
        status: 'failed',
        error: { code: baseResp.status_code, message: baseResp.status_msg || `status_code ${baseResp.status_code}` },
      });
    }
    const task = data?.task || data || {};
    const rawStatus = String(task.status || 'queued');
    const status = ['queued', 'running', 'succeeded', 'failed', 'cancelled'].includes(rawStatus)
      ? rawStatus
      : mapVideoStatus(rawStatus);
    return videoTaskFromQuery(task, channel, taskId, {
      model: typeof task.model === 'string' ? task.model : undefined,
      status,
      url: task.content?.url,
      error: task.error,
    });
  }

  async function queryVideoV1Task(channel: NormalizedChannel, taskId: string, signal?: AbortSignal) {
    const data = await request(channel, `/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`, {
      method: 'GET',
      signal,
    });
    assertBaseResp(data, 'query/video_generation');
    const status = mapVideoStatus(String(data?.status || 'Processing'));
    let url: string | undefined;
    if (status === 'succeeded' && data?.file_id) {
      const fileData = await request(channel, `/v1/files/retrieve?file_id=${encodeURIComponent(String(data.file_id))}`, {
        method: 'GET',
        signal,
      });
      assertBaseResp(fileData, 'files/retrieve');
      url = typeof fileData?.file?.download_url === 'string' ? fileData.file.download_url : undefined;
    }
    return videoTaskFromQuery(data, channel, taskId, {
      status,
      url,
      error: { code: data?.base_resp?.status_code, message: data?.base_resp?.status_msg },
    });
  }

  async function queryVideoTask(channel: NormalizedChannel, taskId: string, signal?: AbortSignal) {
    // 登记模型直选版本，避免每次轮询先打错误版本再回落（A3）
    const knownModel = localTasks.get(taskId)?.task?.model;
    if (typeof knownModel === 'string') {
      const version = H3_VIDEO_RE.test(knownModel) ? 'v2' : 'v1';
      rememberVersion(taskId, version);
      return version === 'v2' ? queryVideoV2Task(channel, taskId, signal) : queryVideoV1Task(channel, taskId, signal);
    }
    const cached = versions.get(taskId);
    if (cached) {
      return cached === 'v2' ? queryVideoV2Task(channel, taskId, signal) : queryVideoV1Task(channel, taskId, signal);
    }
    try {
      const task = await queryVideoV2Task(channel, taskId, signal);
      rememberVersion(taskId, 'v2');
      return task;
    } catch (error) {
      signal?.throwIfAborted();
      void error;
      const task = await queryVideoV1Task(channel, taskId, signal);
      rememberVersion(taskId, 'v1');
      return task;
    }
  }

  function h3VideoContent(input: any, refs: any[]) {
    const text = typeof input.prompt === 'string' ? input.prompt.trim() : '';
    if (!text) throw new Error('MiniMax H3 视频需要非空 prompt');
    const first = refs.find((r) => r.role === 'first_frame' && r.url)?.url;
    const last = refs.find((r) => r.role === 'last_frame' && r.url)?.url;
    const referenceImages = refs.filter((r) => r.role === 'reference' && r.url);
    if (referenceImages.length > 0 && (first || last)) {
      throw new Error('图生视频与多模态参考生视频不能混用，请移除参考图或首尾帧');
    }
    if (referenceImages.length > 9) throw new Error('MiniMax H3 参考图最多 9 张');
    const content: any[] = [{ type: 'text', text }];
    if (first) content.push({ type: 'image_url', image_url: { url: first }, role: 'first_frame' });
    if (last) content.push({ type: 'image_url', image_url: { url: last }, role: 'last_frame' });
    for (const ref of referenceImages) {
      content.push({ type: 'image_url', image_url: { url: ref.url }, role: 'reference_image' });
    }
    return content;
  }

  async function generateH3Video(channel: NormalizedChannel, input: any, prepared: { inlined?: number }, refs: any[]) {
    const body = compact({
      model: input.model,
      content: h3VideoContent(input, refs),
      resolution: typeof input.resolution === 'string' ? input.resolution.toUpperCase() : '768P',
      duration: Number.isFinite(input.duration) ? input.duration : 5,
      ratio: typeof input.aspect_ratio === 'string' && input.aspect_ratio !== 'adaptive' ? input.aspect_ratio : '16:9',
      generate_audio: typeof input.generateAudio === 'boolean' ? input.generateAudio : undefined,
      aigc_watermark: typeof input.providerOptions?.watermark === 'boolean' ? input.providerOptions.watermark : undefined,
    });
    await input.onDispatch?.();
    const data = await request(channel, '/v2/video_generation', {
      method: 'POST',
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 90000,
    });
    const taskId = String(data?.task_id || data?.task?.id || '');
    if (!taskId) throw new Error('MiniMax H3 video_generation 未返回 task_id');
    const initialTask = {
      id: taskId,
      object: 'media.task',
      model: input.model,
      type: 'video',
      status: 'queued',
      progress: 5,
      created_at: Math.floor(Date.now() / 1000),
      finished_at: null,
      artifacts: [],
      error: null,
      billing: null,
      request_id: taskId,
      channel_id: channel.id,
      ...((prepared.inlined || 0) > 0 ? { inlined: prepared.inlined } : {}),
    };
    localTasks.set(taskId, { task: initialTask, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(initialTask);
    return settle(initialTask, input.waitSeconds ?? 0, channel, input.signal);
  }

  async function generateVideo(channel: NormalizedChannel, input: any) {
    const modelId = input.model || 'MiniMax-Hailuo-2.3';
    const prepared = await inlineReferences(toReferences(input.references), input.signal);
    const refs = prepared.references || [];
    if (H3_VIDEO_RE.test(modelId)) {
      return generateH3Video(channel, { ...input, model: modelId }, prepared, refs);
    }
    const firstFrame = refs.find((r) => r.role === 'first_frame')?.url;
    const lastFrame = refs.find((r) => r.role === 'last_frame')?.url;
    const subjectRef = refs.find((r) => r.role === 'reference')?.url;
    const rawRes = typeof input.resolution === 'string' ? input.resolution.toUpperCase() : undefined;
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      duration: Number.isFinite(input.duration) ? input.duration : 6,
      resolution: rawRes,
      first_frame_image: firstFrame,
      last_frame_image: lastFrame,
      subject_reference: subjectRef ? [{ type: 'character', image_file: subjectRef }] : undefined,
      prompt_optimizer: true,
    });
    await input.onDispatch?.();
    const data = await request(channel, '/v1/video_generation', {
      method: 'POST',
      body,
      retries: 0,
      signal: input.signal,
      timeoutMs: 90000,
    });
    assertBaseResp(data, 'video_generation');
    const taskId = String(data?.task_id || '');
    if (!taskId) throw new Error('MiniMax video_generation 未返回 task_id');
    const initialTask = {
      id: taskId,
      object: 'media.task',
      model: modelId,
      type: 'video',
      status: 'queued',
      progress: 5,
      created_at: Math.floor(Date.now() / 1000),
      finished_at: null,
      artifacts: [],
      error: null,
      billing: null,
      request_id: taskId,
      channel_id: channel.id,
      ...(prepared.inlined > 0 ? { inlined: prepared.inlined } : {}),
    };
    localTasks.set(taskId, { task: initialTask, channelId: channel.id, at: Date.now() });
    await input.onAccepted?.(initialTask);
    return settle(initialTask, input.waitSeconds ?? 0, channel, input.signal);
  }

  return { generateImage, generateVideo, queryVideoTask };
}
