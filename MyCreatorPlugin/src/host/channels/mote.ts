import { randomUUID } from 'node:crypto';
import type { NormalizedChannel } from '../types.ts';
import { compact } from './request.ts';
import { toReferences, inlineReferences } from '../media/references.ts';

const IMAGE_PATH = '/media/v1/images/generations';
const VIDEO_PATH = '/media/v1/videos/generations';

function clampWait(value: unknown, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(50, Math.max(0, Math.trunc(value as number)));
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
    const prepared = await inlineReferences(toReferences(input.references), input.signal);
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
      references: prepared.references,
      wait: clampWait(input.waitSeconds, 50),
    });
    await input.onDispatch?.();
    const task = await request(channel, IMAGE_PATH, {
      method: 'POST',
      body,
      idempotencyKey: input.idempotencyKey || randomUUID(),
      retries: 0,
      signal: input.signal,
      timeoutMs: 90000,
    });
    await input.onAccepted?.(task);
    const settled = await settle(task, input.waitSeconds ?? 60, channel, input.signal);
    if (settled && prepared.inlined > 0) settled.inlined = prepared.inlined;
    return settled;
  }

  async function generateVideo(channel: NormalizedChannel, input: any) {
    const modelId = input.model;
    const prepared = await inlineReferences(toReferences(input.references), input.signal);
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
      references: prepared.references,
      wait: clampWait(input.waitSeconds, 0),
    });
    await input.onDispatch?.();
    const task = await request(channel, VIDEO_PATH, {
      method: 'POST',
      body,
      idempotencyKey: input.idempotencyKey || randomUUID(),
      retries: 0,
      signal: input.signal,
      timeoutMs: 90000,
    });
    await input.onAccepted?.(task);
    const settled = await settle(task, input.waitSeconds ?? 0, channel, input.signal);
    if (settled && prepared.inlined > 0) settled.inlined = prepared.inlined;
    return settled;
  }

  return { generateImage, generateVideo };
}
