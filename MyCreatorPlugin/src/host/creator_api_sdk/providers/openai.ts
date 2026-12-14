import { randomUUID } from 'node:crypto';
import type { CreatorAdapter, GenerateInput, MediaTask, ModelSpec, SDKChannel } from '../types.ts';
import { request, trimBase } from '../core/request.ts';
import { createTask, artifactFromUrl, dataArtifact } from '../core/tasks.ts';

export const IMAGE_ID_HINTS = /(image|dall-?e|flux|stable-?diffusion|sd3|sdxl|seedream|imagen|nano-?banana|gpt-image|midjourney|kolors|ideogram|recraft|playground|kling|seedance|wan|hunyuan)/i;

export function openAiImagesPath(baseUrl: string): string {
  return /\/v1$/i.test(trimBase(baseUrl)) ? '/images/generations' : '/v1/images/generations';
}

export function openAiModelsPath(baseUrl: string): string {
  return /\/v1$/i.test(trimBase(baseUrl)) ? '/models' : '/v1/models';
}

export function openAiCatalog(channel: SDKChannel): ModelSpec[] {
  const openAi = channel.provider !== 'siliconflow';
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
      n: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
      size: { type: 'string', default: '1024x1024', description: '1024x1024, 1536x1024, 1024x1536 or auto' },
      quality: { enum: ['auto', 'low', 'medium', 'high'], default: 'auto' },
    },
    references: openAi ? [{ role: 'reference', type: 'image', max_items: 4 }] : [],
    providerOptions: null,
  }));
}

async function imageBlob(url: string, signal?: AbortSignal): Promise<Blob> {
  if (url.startsWith('data:')) {
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(url);
    if (!match) throw new Error('参考图 Data URI 无效');
    const mime = match[1] || 'image/png';
    const payload = match[3] || '';
    const bytes = match[2]
      ? Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(payload));
    return new Blob([bytes], { type: mime });
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`参考图读取失败：HTTP ${response.status}`);
  return response.blob();
}

async function generateOpenAiImage(
  channel: SDKChannel,
  input: GenerateInput,
  localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>,
): Promise<MediaTask> {
  const references = Array.isArray(input.references) ? input.references : [];
  if (references.length > 0 && channel.provider === 'siliconflow') {
    throw new Error('SiliconFlow OpenAI 兼容生图不支持参考图');
  }
  const model = input.model || channel.models[0] || 'gpt-image-2.6-flare';
  let data: any;
  await input.onDispatch?.();
  if (references.length > 0) {
    const form = new FormData();
    form.set('model', model);
    form.set('prompt', input.prompt);
    for (const reference of references) {
      const url = typeof reference === 'string' ? reference : reference?.url;
      if (typeof url !== 'string' || !url) continue;
      const blob = await imageBlob(url, input.signal);
      form.append('image[]', blob, `reference-${Date.now()}.png`);
    }
    data = await request(channel, openAiImagesPath(channel.baseUrl).replace('/generations', '/edits'), {
      method: 'POST', body: form, timeoutMs: 600000, signal: input.signal,
    });
  } else {
    data = await request(channel, openAiImagesPath(channel.baseUrl), {
      method: 'POST',
      body: {
        model,
        prompt: input.prompt,
        ...(Number.isFinite(input.n) ? { n: input.n } : {}),
        ...(input.size ? { size: input.size } : {}),
        ...(input.quality ? { quality: input.quality } : {}),
        ...(input.providerOptions?.output_format ? { output_format: input.providerOptions.output_format } : {}),
      },
      timeoutMs: 600000,
      signal: input.signal,
    });
  }
  const items = Array.isArray(data?.data) ? data.data : [];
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
