import type { GenerateInput, MediaArtifact, MediaKind, MediaTask, ModelSpec, SDKChannel } from '../types.ts';
import { createTask } from '../core/tasks.ts';
import { inlineReferences, referenceError, type MediaReference } from '../core/references.ts';

export function modelDefinition(channel: SDKChannel, definition: Partial<ModelSpec> & { id: string; type: 'image' | 'video' }): ModelSpec {
  return {
    channelId: channel.id,
    channelName: channel.name,
    driver: channel.driver,
    provider: channel.provider || channel.driver,
    sync: definition.type === 'image',
    supportsCancel: false,
    parameters: {},
    references: [],
    providerOptions: null,
    ...definition,
  };
}

export function catalogFrom(channel: SDKChannel, definitions: Array<Partial<ModelSpec> & { id: string; type: 'image' | 'video' }>): ModelSpec[] {
  const allowed = new Set(channel.models);
  return definitions
    .filter((definition) => allowed.size === 0 || allowed.has(definition.id))
    .map((definition) => modelDefinition(channel, definition));
}

export async function prepareReferences(input: GenerateInput) {
  return inlineReferences(input.references, input.signal);
}

export function referenceUrls(references: MediaReference[] | undefined, role?: string): Array<MediaReference & { url: string }> {
  return (references || []).flatMap((reference, index) => {
    if (role && reference.role !== role) return [];
    if (!reference.url) {
      throw referenceError('reference_source_unsupported', `参考素材 #${index + 1} 需要此模型支持的 URL；不接受当前文件或资产标识`);
    }
    return [{ ...reference, url: reference.url }];
  });
}

export async function acceptTask({
  task,
  input,
  channel,
  localTasks,
}: {
  task: MediaTask;
  input: GenerateInput;
  channel: SDKChannel;
  localTasks: Map<string, { task: MediaTask; channelId: string; at: number }>;
}): Promise<MediaTask> {
  localTasks.set(task.id, { task, channelId: channel.id, at: Date.now() });
  await input.onAccepted?.(task);
  return task;
}

export function completedTask({
  id,
  channel,
  model,
  type,
  artifacts,
  requestId,
  warnings,
}: {
  id: string;
  channel: SDKChannel;
  model: string;
  type: MediaKind;
  artifacts: MediaArtifact[];
  requestId?: string | null;
  warnings?: Array<Record<string, unknown>>;
}): MediaTask {
  return createTask({
    id,
    provider: channel.provider || channel.driver,
    channelId: channel.id,
    model,
    type,
    status: 'succeeded',
    artifacts,
    requestId,
    ...(warnings && warnings.length > 0 ? { warnings } : {}),
  });
}

export function acceptedTask({
  id,
  channel,
  model,
  type,
}: {
  id: string;
  channel: SDKChannel;
  model: string;
  type: MediaKind;
}): MediaTask {
  return createTask({ id, provider: channel.provider || channel.driver, channelId: channel.id, model, type, status: 'queued' });
}

export function urlsToArtifacts(items: unknown, kind: MediaKind, mimeType?: string): MediaArtifact[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item, index) => {
    const url = typeof item === 'string' ? item : item?.url || item?.image || item?.video_url;
    if (typeof url !== 'string' || !url) return [];
    return [{
      index,
      kind,
      mime_type: mimeType || (kind === 'video' ? 'video/mp4' : 'image/png'),
      state: 'available',
      url,
      url_type: 'upstream' as const,
      expires_at: null,
    }];
  });
}
