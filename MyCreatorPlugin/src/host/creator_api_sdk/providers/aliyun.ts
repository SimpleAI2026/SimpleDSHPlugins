import type { CreatorAdapter, MediaTask, SDKChannel } from '../types.ts';
import { request } from '../core/request.ts';
import { createTask, normalizeStatus, requireTaskId, taskError } from '../core/tasks.ts';
import { acceptedTask, acceptTask, catalogFrom, completedTask, prepareReferences, referenceUrls, urlsToArtifacts } from './helpers.ts';

const IMAGE_DEFINITIONS = [
  { id: 'qwen-image-3.0-pro', type: 'image' as const, parameters: { size: {}, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: 'reference', type: 'image', max_items: 3 }] },
  { id: 'qwen-image-3.0', type: 'image' as const, parameters: { size: {}, n: { minimum: 1, maximum: 6, default: 1 } }, references: [{ role: 'reference', type: 'image', max_items: 3 }] },
];

const RATIOS = ['adaptive', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const RESOLUTIONS = ['480P', '720P', '1080P'];
const WORKSPACE_HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(cn-beijing|ap-southeast-1|ap-northeast-1|eu-central-1|us-east-1|cn-hongkong)\.maas\.aliyuncs\.com$/i;
const OSS_VIRTUAL_HOST = /^oss:\/\/dashscope-instant\/[^\s?#]+$/i;

function videoDefinition(id: string, maxImages: number, maxDuration: number, adaptiveDuration: boolean) {
  return {
    id, type: 'video' as const, sync: false,
    parameters: {
      resolution: { enum: RESOLUTIONS, default: '1080P' },
      aspect_ratio: { enum: RATIOS, default: 'adaptive' },
      duration: { enum: [...(adaptiveDuration ? [-1] : []), ...Array.from({ length: maxDuration - 1 }, (_, i) => i + 2)], default: adaptiveDuration ? -1 : 5 },
      generate_audio: { default: true },
    },
    references: [{ role: 'first_frame', type: 'image', max_items: 1 }, { role: 'last_frame', type: 'image', max_items: 1 }, { role: 'reference', type: 'image', max_items: maxImages }],
  };
}

const VIDEO_DEFINITIONS = [
  videoDefinition('wan3.0-video', 10, 30, false),
  videoDefinition('happywan', 50, 45, true),
  videoDefinition('happywan-prime', 50, 45, true),
];

function workspaceEndpoint(channel: SDKChannel, allowLegacyQuery = false): SDKChannel {
  let base: URL | undefined;
  try { base = new URL(channel.baseUrl); } catch { /* surface a configuration error without the input URL */ }
  const host = base?.hostname || '';
  if (base?.protocol !== 'https:' || base.username || base.password || base.port || base.search || base.hash
    || !['/', '/api/v1', '/api/v1/'].includes(base.pathname)
    || !(WORKSPACE_HOST.test(host) || (allowLegacyQuery && ['dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'].includes(host)))) {
    throw Object.assign(new Error('Wan3 / HappyWan 视频需要同地域的百炼业务空间地址：https://{WorkspaceId}.{region}.maas.aliyuncs.com/api/v1'), { code: 'channel_endpoint_required' });
  }
  return { ...channel, baseUrl: `${base.origin}/api/v1` };
}

type WireReference = { role?: string; type?: string; url?: string };

function referenceUrl(ref: WireReference): string {
  const url = ref.url || '';
  if (/^https?:\/\//i.test(url) || OSS_VIRTUAL_HOST.test(url)
    || (ref.type === 'image' && /^data:image\/[a-z0-9.+-]+;base64,/i.test(url))) return url;
  throw Object.assign(new Error('百炼当前素材需要公网 URL、合规内联图片或百炼临时 OSS URL'), { code: 'reference_source_unsupported' });
}

function ossHeaders(channel: SDKChannel, urls: string[]): Record<string, string> {
  if (!urls.some((url) => OSS_VIRTUAL_HOST.test(url))) return {};
  let host = '';
  try {
    const url = new URL(channel.baseUrl);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) host = url.hostname;
  } catch { /* rejected below */ }
  const workspaceRegion = WORKSPACE_HOST.exec(host)?.[1];
  if (!['dashscope.aliyuncs.com', 'dashscope-intl.aliyuncs.com'].includes(host)
    && !['cn-beijing', 'ap-southeast-1'].includes(workspaceRegion || '')) {
    throw Object.assign(new Error('临时 OSS URL 仅支持北京或新加坡，请使用同地域、同模型及同主账号的素材'), { code: 'reference_source_unsupported' });
  }
  return { 'X-DashScope-OssResourceResolve': 'enable' };
}

function videoMedia(references: WireReference[], happywan: boolean) {
  const first = references.filter((ref) => ref.role === 'first_frame' && ref.type === 'image');
  const last = references.filter((ref) => ref.role === 'last_frame' && ref.type === 'image');
  const ordinary = references.filter((ref) => (ref.role === 'reference' && ['image', 'video', 'audio'].includes(ref.type || ''))
    || (ref.role === 'reference_video' && ref.type === 'video') || (ref.role === 'reference_audio' && ref.type === 'audio'));
  if (first.length + last.length + ordinary.length !== references.length || first.length > 1 || last.length > 1
    || (!happywan && last.length > 0 && first.length === 0) || ((first.length || last.length) && ordinary.length > 0)) {
    throw Object.assign(new Error('百炼当前模型不能使用此首尾帧与参考素材组合'), { code: 'reference_combination_invalid' });
  }
  const maxImages = happywan ? 50 : 10;
  const maxClips = happywan ? 10 : 5;
  if (ordinary.filter((ref) => ref.type === 'image').length > maxImages
    || ordinary.filter((ref) => ref.type === 'video').length > maxClips
    || ordinary.filter((ref) => ref.type === 'audio').length > maxClips) {
    throw Object.assign(new Error(`该百炼视频模型最多支持 ${maxImages} 张普通参考图和各 ${maxClips} 个视频或音频素材`), { code: 'reference_count_exceeded' });
  }
  return [...first, ...last, ...ordinary].map((ref) => ({
    type: ref.type === 'video' ? 'reference_video' : ref.type === 'audio' ? 'reference_audio' : ref.role === 'reference' ? 'reference_image' : ref.role,
    url: referenceUrl(ref),
  }));
}

export function createAliyunAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: (channel) => catalogFrom(channel, [...IMAGE_DEFINITIONS, ...VIDEO_DEFINITIONS]),
    async generateImage(channel, input) {
      const prepared = await prepareReferences(input);
      const references = referenceUrls(prepared.references);
      if (references.length > 3 || references.some((ref) => ref.role !== 'reference' || ref.type !== 'image')) {
        throw Object.assign(new Error('百炼 Qwen Image 3.0 仅支持最多 3 张普通参考图'), { code: 'reference_role_unsupported' });
      }
      const images = references.map(referenceUrl);
      const data = await request(channel, '/services/aigc/multimodal-generation/generation', {
        method: 'POST',
        headers: ossHeaders(channel, images),
        body: {
          model: input.model,
          input: { messages: [{ role: 'user', content: [...images.map((image) => ({ image })), { text: input.prompt }] }] },
          parameters: {
            ...(input.size ? { size: input.size } : {}),
            n: input.n || 1,
            ...(typeof input.providerOptions?.prompt_extend === 'boolean' ? { prompt_extend: input.providerOptions.prompt_extend } : {}),
            ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
          },
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
        timeoutMs: 600000,
      });
      const content = data?.output?.choices?.flatMap((choice: any) => choice?.message?.content || []) || [];
      const artifacts = urlsToArtifacts(content, 'image');
      if (artifacts.length === 0) throw new Error('阿里云百炼未返回图片');
      const task = completedTask({ id: String(data?.task_id || data?.id || data?.request_id || ''), channel, model: input.model!, type: 'image', artifacts, requestId: data?.request_id || null });
      return acceptTask({ task, input, channel, localTasks });
    },
    async generateVideo(channel, input) {
      const endpoint = workspaceEndpoint(channel);
      const prepared = await prepareReferences(input);
      const definition = VIDEO_DEFINITIONS.find((row) => row.id === input.model);
      if (!definition) throw Object.assign(new Error('百炼没有核实该视频模型的请求契约'), { code: 'model_unavailable' });
      const media = videoMedia(referenceUrls(prepared.references), input.model !== 'wan3.0-video');
      const resolution = typeof input.resolution === 'string' ? input.resolution.toUpperCase() : definition.parameters.resolution.default;
      const ratio = input.aspect_ratio ?? definition.parameters.aspect_ratio.default;
      const duration = input.duration ?? definition.parameters.duration.default;
      if (!RESOLUTIONS.includes(resolution) || !RATIOS.includes(ratio) || !definition.parameters.duration.enum.includes(duration)) {
        throw Object.assign(new Error('百炼当前模型不支持所选分辨率、比例或时长'), { code: 'parameter_unsupported' });
      }
      const data = await request(endpoint, '/services/aigc/video-generation/video-synthesis', {
        method: 'POST',
        headers: { 'X-DashScope-Async': 'enable', ...ossHeaders(endpoint, media.map((item) => item.url)) },
        body: {
          model: input.model,
          input: { prompt: input.prompt, ...(media.length > 0 ? { media } : {}) },
          parameters: {
            resolution,
            ratio,
            duration,
            ...(typeof input.generateAudio === 'boolean' ? { audio: input.generateAudio } : {}),
            ...(typeof input.providerOptions?.watermark === 'boolean' ? { watermark: input.providerOptions.watermark } : {}),
          },
        },
        signal: input.signal,
        onDispatch: input.onDispatch,
      });
      const task = acceptedTask({ id: requireTaskId(data?.output || data, '阿里云视频'), channel, model: input.model!, type: 'video' });
      return acceptTask({ task, input, channel, localTasks });
    },
    async getTask(channel, taskId, options = {}) {
      // Older versions could create tasks using a legacy public endpoint. Keep it query-only.
      const endpoint = workspaceEndpoint(channel, true);
      const data = await request(endpoint, `/tasks/${encodeURIComponent(taskId)}`, { signal: options.signal, retries: 2 });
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
