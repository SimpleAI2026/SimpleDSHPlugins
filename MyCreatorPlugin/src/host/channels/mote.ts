import { randomUUID } from 'node:crypto';
import type { NormalizedChannel } from '../types.ts';
import { compact } from './request.ts';
import { inlineReferences, referenceError } from '../creator_api_sdk/core/references.ts';

const IMAGE_PATH = '/media/v1/images/generations';
const VIDEO_PATH = '/media/v1/videos/generations';

function clampWait(value: unknown, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(50, Math.max(0, Math.trunc(value as number)));
}

async function moteReferences(input: any, kind: 'image' | 'video') {
  const { references } = await inlineReferences(input.references, input.signal);
  for (const reference of references || []) {
    if (kind === 'image' && (reference.type !== 'image' || reference.role !== 'reference')) {
      throw referenceError('reference_role_unsupported', '遗留图片渠道只接受普通图片参考');
    }
    if (reference.url && !/^(?:data:|https?:\/\/)/i.test(reference.url)) {
      throw referenceError('reference_source_unsupported', '遗留渠道不支持其他厂商的素材 URI');
    }
  }
  return references;
}

export function createMoteDriver({
  request,
  settle,
}: {
  request: (channel: NormalizedChannel, path: string, opts?: any) => Promise<any>;
  settle: (task: any, waitSeconds: number, channel: NormalizedChannel, signal?: AbortSignal) => Promise<any>;
}) {
  async function generateImage(channel: NormalizedChannel, input: any) {
    const modelId = input.model;
    const references = await moteReferences(input, 'image');
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      n: input.n,
      resolution: input.resolution,
      aspect_ratio: input.aspect_ratio,
      size: input.size,
      output_format: input.output_format,
      provider_options: input.providerOptions,
      metadata: input.metadata,
      references,
      wait: clampWait(input.waitSeconds, 50),
    });
    const task = await request(channel, IMAGE_PATH, {
      method: 'POST',
      body,
      idempotencyKey: input.idempotencyKey || randomUUID(),
      retries: 0,
      signal: input.signal,
      timeoutMs: 90000,
      onDispatch: input.onDispatch,
    });
    await input.onAccepted?.(task);
    return settle(task, input.waitSeconds ?? 60, channel, input.signal);
  }

  async function generateVideo(channel: NormalizedChannel, input: any) {
    const modelId = input.model;
    const references = await moteReferences(input, 'video');
    const body = compact({
      model: modelId,
      prompt: input.prompt,
      duration: input.duration,
      resolution: input.resolution,
      aspect_ratio: input.aspect_ratio,
      generate_audio: input.generateAudio,
      seed: input.seed,
      provider_options: input.providerOptions,
      metadata: input.metadata,
      references,
      wait: clampWait(input.waitSeconds, 0),
    });
    const task = await request(channel, VIDEO_PATH, {
      method: 'POST',
      body,
      idempotencyKey: input.idempotencyKey || randomUUID(),
      retries: 0,
      signal: input.signal,
      timeoutMs: 90000,
      onDispatch: input.onDispatch,
    });
    await input.onAccepted?.(task);
    return settle(task, input.waitSeconds ?? 0, channel, input.signal);
  }

  return { generateImage, generateVideo };
}
