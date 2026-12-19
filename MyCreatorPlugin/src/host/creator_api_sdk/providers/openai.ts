import { randomUUID } from 'node:crypto';
import type { CreatorAdapter, GenerateInput, MediaTask, ModelSpec, SDKChannel } from '../types.ts';
import { assertPublicReferenceUrl, parseImageDataUrl, referenceError as editError } from '../core/references.ts';
import { request, trimBase } from '../core/request.ts';
import { createTask, artifactFromUrl, dataArtifact } from '../core/tasks.ts';
import { prepareReferences } from './helpers.ts';

export const IMAGE_ID_HINTS = /(image|dall-?e|flux|stable-?diffusion|sd3|sdxl|seedream|imagen|nano-?banana|gpt-image|midjourney|kolors|ideogram|recraft|playground|kling|seedance|wan|hunyuan)/i;
const EDIT_MAX_IMAGES = 4;
const EDIT_MAX_IMAGE_BYTES = 50_000_000;
const EDIT_MAX_REQUEST_BYTES = 64 * 1024 * 1024;
const EDIT_EXTENSIONS = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);

export function openAiImagesPath(baseUrl: string): string {
  return /\/v1$/i.test(trimBase(baseUrl)) ? '/images/generations' : '/v1/images/generations';
}

export function openAiModelsPath(baseUrl: string): string {
  return /\/v1$/i.test(trimBase(baseUrl)) ? '/models' : '/v1/models';
}

function isNativeOpenAi(channel: SDKChannel) {
  return channel.provider !== 'siliconflow' && /^https:\/\/api\.openai\.com(?:\/v1)?$/i.test(trimBase(channel.baseUrl));
}

function isNativeSiliconFlow(channel: SDKChannel) {
  return channel.provider === 'siliconflow' && /^https:\/\/api\.siliconflow\.cn(?:\/v1)?$/i.test(trimBase(channel.baseUrl));
}

function supportsNativeEdit(channel: SDKChannel, model: string) {
  return isNativeOpenAi(channel) && /^gpt-image-/i.test(model);
}

export function openAiCatalog(channel: SDKChannel): ModelSpec[] {
  const siliconFlow = isNativeSiliconFlow(channel);
  return channel.models.map((id) => ({
    id,
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    type: 'image',
    provider: channel.provider || 'openai',
    sync: true,
    supportsCancel: false,
    parameters: {
      prompt: { type: 'string', required: true },
      n: { type: 'integer', minimum: 1, maximum: siliconFlow ? 1 : 10, default: 1 },
      size: { type: 'string', default: '1024x1024', ...(!siliconFlow ? { description: '1024x1024, 1536x1024, 1024x1536 or auto' } : {}) },
      ...(!siliconFlow ? { quality: { enum: ['auto', 'low', 'medium', 'high'], default: 'auto' } } : {}),
    },
    references: supportsNativeEdit(channel, id) ? [{ role: 'reference', type: 'image', max_items: EDIT_MAX_IMAGES }] : [],
    providerOptions: null,
  }));
}

function imageOptions(input: GenerateInput) {
  return {
    ...(Number.isFinite(input.n) ? { n: input.n } : {}),
    ...(input.size ? { size: input.size } : {}),
    ...(input.quality ? { quality: input.quality } : {}),
    ...(input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {}),
  };
}

async function generateOpenAiImage(
  channel: SDKChannel,
  input: GenerateInput,
  localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>,
): Promise<MediaTask> {
  const { references = [] } = await prepareReferences(input);
  const model = input.model || channel.models[0] || 'gpt-image-2.6-flare';
  const siliconFlow = isNativeSiliconFlow(channel);
  const fields = { model, prompt: input.prompt, ...imageOptions(input) };
  let body: unknown;
  let path = openAiImagesPath(channel.baseUrl);
  if (references.length > 0) {
    if (!supportsNativeEdit(channel, model)) {
      throw editError('reference_role_unsupported', `${channel.name} 当前端点或模型没有验证过参考图编辑能力`);
    }
    if (references.length > EDIT_MAX_IMAGES) throw editError('reference_count_exceeded', `OpenAI 参考图最多 ${EDIT_MAX_IMAGES} 张`);
    const images = references.map((ref) => {
      input.signal?.throwIfAborted();
      if (ref.role !== 'reference' || ref.type !== 'image') throw editError('reference_role_unsupported', 'OpenAI Images 编辑只接受普通参考图');
      if (ref.url && /^data:/i.test(ref.url)) {
        const parsed = parseImageDataUrl(ref.url);
        const extension = EDIT_EXTENSIONS.get(parsed.mimeType);
        if (!extension) throw editError('reference_source_unsupported', 'OpenAI 编辑参考图需为 PNG、JPEG 或 WebP');
        if (parsed.byteLength >= EDIT_MAX_IMAGE_BYTES) throw editError('reference_too_large', 'OpenAI 编辑参考图单张需小于 50 MB');
        return { json: { image_url: `data:${parsed.mimeType};base64,${parsed.base64}` }, parsed, extension };
      }
      if (ref.url) {
        if (assertPublicReferenceUrl(ref.url).protocol !== 'https:') throw editError('reference_source_unsupported', 'OpenAI 编辑需要公网 HTTPS 图片 URL');
        return { json: { image_url: ref.url } };
      }
      if (ref.file_id && /^file-[a-zA-Z0-9_-]+$/.test(ref.file_id)) return { json: { file_id: ref.file_id } };
      throw editError('reference_source_unsupported', 'OpenAI 编辑需要已验证 Data URL、HTTPS URL 或原生 file_id');
    });
    path = path.replace('/generations', '/edits');
    if (images.every((image) => image.parsed)) {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
      images.forEach(({ parsed, extension }, index) => {
        input.signal?.throwIfAborted();
        const bytes = Buffer.from(parsed!.base64, 'base64');
        form.append('image[]', new Blob([bytes], { type: parsed!.mimeType }), `reference-${index + 1}.${extension}`);
      });
      body = form;
    } else {
      // A public URL or a provider file ID is native API input. It must never be fetched by the local Host.
      body = { ...fields, images: images.map((image) => image.json) };
    }
  } else if (siliconFlow) {
    if (input.n !== undefined && input.n !== 1) throw editError('invalid_model_parameter', 'SiliconFlow 每个请求仅支持一张输出图片');
    body = { model, prompt: input.prompt, image_size: input.size || '1024x1024' };
  } else {
    body = fields;
  }
  const data = await request(channel, path, {
    method: 'POST', body, timeoutMs: 600000, signal: input.signal, onDispatch: input.onDispatch,
    ...(references.length > 0 ? { maxBodyBytes: EDIT_MAX_REQUEST_BYTES } : {}),
  });
  const items = siliconFlow && Array.isArray(data?.images) ? data.images : Array.isArray(data?.data) ? data.data : [];
  const artifacts = items.flatMap((item: any, index: number) => {
    if (typeof item?.url === 'string' && item.url) return [artifactFromUrl({ index, kind: 'image', url: item.url, mimeType: 'image/png' })];
    if (typeof item?.b64_json === 'string' && item.b64_json) return [dataArtifact(item.b64_json, 'image', 'image/png', index)];
    return [];
  });
  if (artifacts.length === 0) throw new Error(`${channel.name} 未返回可用图片`);
  const task = createTask({
    id: `openai_img_${randomUUID().replace(/-/g, '').slice(0, 20)}`,
    provider: channel.provider || 'openai',
    channelId: channel.id,
    model,
    type: 'image',
    status: 'succeeded',
    artifacts,
    requestId: data?.created ? String(data.created) : null,
  });
  localTasks.set(task.id, { task, channelId: channel.id, at: Date.now() });
  await input.onAccepted?.(task);
  return task;
}

export function createOpenAiAdapter(localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>): CreatorAdapter {
  return {
    catalog: openAiCatalog,
    async probeConnection(channel, signal) {
      const data = await request(channel, openAiModelsPath(channel.baseUrl), {
        signal,
        timeoutMs: channel.timeoutMs ?? 20000,
      });
      const rows = Array.isArray(data?.data) ? data.data : [];
      return {
        provider: channel.provider || 'openai',
        models: rows.map((row: any) => {
          const id = String(row?.id || '').trim();
          return {
            id,
            type: typeof row?.type === 'string' ? row.type : IMAGE_ID_HINTS.test(id) ? 'image' : 'other',
          };
        }).filter((row: any) => row.id !== ''),
      };
    },
    generateImage: (channel, input) => generateOpenAiImage(channel, input, localTasks),
  };
}
