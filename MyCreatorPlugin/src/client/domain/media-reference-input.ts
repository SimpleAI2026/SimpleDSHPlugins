import type { DraftImage } from './drafts.ts';
import { readImageFileAsDataUrl, type LocalImagePool } from './image-picker.ts';
import { prepareImageBlob, type ImageProcessingLimits } from './image-processing.ts';

export const CLIENT_STAGED_IMAGE_LIMIT = 3 * 1024 * 1024 - 1024;
const MAX_SOURCE_BYTES = 32 * 1024 * 1024;

/** Keep local decode errors separate from Host staging and do not echo response bodies. */
export function referenceStageIssue(error: unknown): string {
  const { code, httpStatus, message } = (error ?? {}) as { code?: unknown; httpStatus?: unknown; message?: unknown };
  if (httpStatus === 401 || httpStatus === 403) return 'issueReferenceStageAuth';
  if (httpStatus === 413 || code === 'reference_too_large' || code === 'media_request_too_large') return 'issueReferenceStageSize';
  if (code === 'invalid_reference') return 'issueReferenceStageFormat';
  if (code === 'reference_quota_exceeded') return 'issueReferenceStageQuota';
  if (code === 'reference_expired') return 'issueReferenceExpired';
  if (code === 'reference_source_unsupported') return 'issueReferenceSource';
  if (httpStatus === 404 || code === 'unknown_action' || message === 'unknown action: media_stage_reference' || code === 'reference_stage_invalid_response') {
    return 'issueReferenceStageUnavailable';
  }
  return 'issueReferenceStageFailed';
}

export function editableOwnedImage(url: string): boolean {
  if (!/^\/api\/mycreator\/asset\?/.test(url)) return false;
  const parsed = new URL(url, 'http://mycreator-owned.invalid');
  const fields = [...parsed.searchParams];
  const path = fields[0]?.[1] || '';
  // The preview route also supports workspace and LAN proxy actions; they are
  // not generation inputs and must not be read by this bridge.
  return !parsed.hash && fields.length === 1 && fields[0]?.[0] === 'path'
    && path !== '' && !/^[/\\]|^[A-Za-z]:/.test(path) && !path.split(/[/\\]/).includes('..');
}

async function readOwnedImage(url: string, signal: AbortSignal): Promise<Blob> {
  const response = await window.fetch(url, { credentials: 'same-origin', redirect: 'error', signal });
  if (!response.ok || !response.body) throw new Error('issueReferenceExpired');
  if (Number(response.headers.get('content-length')) > MAX_SOURCE_BYTES) throw new Error('imagePickerUnsafeSize');
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_SOURCE_BYTES) throw new Error('imagePickerUnsafeSize');
      chunks.push(Uint8Array.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return new Blob(chunks, { type: response.headers.get('content-type')?.split(';')[0] });
}

export async function draftImageAsDataUrl(entry: DraftImage, pool: LocalImagePool, limits: ImageProcessingLimits, signal: AbortSignal): Promise<string> {
  if (entry.key && entry.source === 'local') {
    const prepared = await pool.prepare(entry.key, limits, signal);
    return readImageFileAsDataUrl(prepared.blob, signal);
  }
  if (editableOwnedImage(entry.url)) {
    const prepared = await prepareImageBlob(await readOwnedImage(entry.url, signal), limits, signal);
    return readImageFileAsDataUrl(prepared.blob, signal);
  }
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=]+)$/i.exec(entry.url);
  if (match && match[2]!.length <= Math.ceil(MAX_SOURCE_BYTES / 3) * 4) {
    const bytes = Uint8Array.from(atob(match[2]!), (value) => value.charCodeAt(0));
    const prepared = await prepareImageBlob(new Blob([bytes], { type: match[1] }), limits, signal);
    return readImageFileAsDataUrl(prepared.blob, signal);
  }
  throw new Error('issueReferenceExpired');
}
