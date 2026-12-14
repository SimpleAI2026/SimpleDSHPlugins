import type { MediaArtifact, MediaKind, MediaStatus, MediaTask } from '../types.ts';

export const PENDING_STATUSES = new Set(['queued', 'running', 'reconciling']);

export function normalizeStatus(value: unknown): MediaStatus {
  const status = String(value || '').toLowerCase();
  if (['queued', 'submitted', 'created', 'preparing', 'pending', 'queueing', 'accepted'].includes(status)) return 'queued';
  if (['running', 'processing', 'reconciling'].includes(status)) return 'running';
  if (['success', 'succeeded', 'completed'].includes(status)) return 'succeeded';
  if (['fail', 'failed', 'error'].includes(status)) return 'failed';
  if (['cancelled', 'canceled', 'deleted'].includes(status)) return 'cancelled';
  return 'running';
}

export function createTask({
  id,
  provider,
  channelId,
  model,
  type,
  status = 'queued',
  artifacts = [],
  error = null,
  requestId = null,
  rawStatus,
}: {
  id: string;
  provider: string;
  channelId: string;
  model: string;
  type: MediaKind;
  status?: MediaStatus | string;
  artifacts?: MediaArtifact[];
  error?: { code: string; message: string } | null;
  requestId?: string | null;
  rawStatus?: string;
}): MediaTask {
  const now = Math.floor(Date.now() / 1000);
  return {
    id,
    object: 'media.task',
    provider,
    model,
    type,
    status,
    progress: status === 'succeeded' ? 100 : status === 'running' ? 50 : status === 'queued' ? 5 : 100,
    created_at: now,
    started_at: now,
    finished_at: ['succeeded', 'failed', 'cancelled'].includes(status) ? now : null,
    artifacts,
    error,
    billing: null,
    request_id: requestId || id,
    channel_id: channelId,
    ...(rawStatus ? { raw_status: rawStatus } : {}),
  };
}

export function artifactFromUrl({
  index = 0,
  kind,
  url,
  mimeType,
  fileId,
  filename,
}: {
  index?: number;
  kind: MediaKind;
  url: string;
  mimeType?: string;
  fileId?: string;
  filename?: string;
}): MediaArtifact {
  return {
    index,
    kind,
    mime_type: mimeType || (kind === 'video' ? 'video/mp4' : 'image/png'),
    state: 'available',
    url,
    url_type: url.startsWith('data:') ? 'inline' : 'upstream',
    expires_at: null,
    ...(fileId ? { file_id: fileId } : {}),
    ...(filename ? { filename } : {}),
  };
}

export function dataArtifact(data: string, kind: MediaKind, mimeType: string, index = 0): MediaArtifact {
  const url = data.startsWith('data:') ? data : `data:${mimeType};base64,${data}`;
  return artifactFromUrl({ index, kind, url, mimeType });
}

export function requireTaskId(data: any, provider: string): string {
  const id = String(data?.task_id || data?.task?.id || data?.id || '');
  if (!id) throw new Error(`${provider} 未返回任务 ID`);
  return id;
}

export function taskError(data: any, fallback: string): { code: string; message: string } {
  const error = data?.error || data?.task?.error || {};
  return {
    code: String(error.code || data?.code || data?.error_code || 'generation_failed'),
    message: String(error.message || data?.error_message || data?.message || fallback),
  };
}
