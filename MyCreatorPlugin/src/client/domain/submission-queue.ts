import { editableOwnedImage, draftImageAsDataUrl, referenceStageIssue } from './media-reference-input.ts';
import { imageProcessingIssue, type ImageProcessingLimits } from './image-processing.ts';
import type { LocalImagePool } from './image-picker.ts';
import type { draftReferences } from './drafts.ts';
import { mergeSubmissionWorks, newId } from './works.ts';
import { observable } from './observable.ts';
import type { WorksRepository } from './works-repository.ts';

export interface GenerationRequest {
  kind: 'image' | 'video';
  channelId: string | undefined;
  model: string;
  prompt: string;
  params: Record<string, unknown>;
  references: ReturnType<typeof draftReferences>;
  count: number;
  localLimits: ImageProcessingLimits;
  ownedLimits: ImageProcessingLimits;
  maxBodyBytes?: number;
}

export interface QueueState {
  /** Reference images are still being read and staged; the author may cancel. */
  preparing: boolean;
  /** A batch is being submitted. */
  busy: boolean;
  error: string;
  /** Records this queue still has to send; they must not be sent a second time. */
  owned: ReadonlySet<string>;
}

const idle: QueueState = { preparing: false, busy: false, error: '', owned: new Set() };

/**
 * Sends a confirmed batch to completion whether or not the media page stays open.
 * Nothing is resent after a page reload: unsent records stay "prepared".
 */
export function createSubmissionQueue({ call, works, localImages, t }: {
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  works: WorksRepository;
  localImages: LocalImagePool;
  t: (key: string) => string;
}) {
  const state = observable<QueueState>(idle);
  const patch = (next: Partial<QueueState>) => state.set((current) => ({ ...current, ...next }));
  let preparation: AbortController | null = null;
  let disposed = false;

  const release = (id: string) => state.set((current) => {
    const owned = new Set(current.owned);
    owned.delete(id);
    return { ...current, owned };
  });

  async function submit(snapshot: any, resumeId?: string, count = 1): Promise<void> {
    if (state.get().busy || disposed) return;
    patch({ busy: true, error: '' });
    const created: string[] = [];
    try {
      const ids = resumeId ? [resumeId] : Array.from({ length: count }, () => newId());
      if (!resumeId) {
        if (snapshot.kind === 'image') {
          snapshot = { ...snapshot, params: { ...snapshot.params, n: 1, ...(count > 1 ? { waitSeconds: 0 } : {}) } };
        }
        for (let index = 0; index < ids.length; index += 1) {
          const id = ids[index]!;
          if (disposed) return;
          try {
            await call('prepare', { submissionId: id, snapshot });
          } catch (cause: any) {
            // 准备失败：不再创建后续占位，已创建的按正常流程继续（A9）
            patch({ error: `${t('prepareFailedAt').replace('{n}', String(index + 1))}: ${cause?.message || t('failed')}` });
            break;
          }
          if (disposed) return;
          created.push(id);
          state.set((current) => ({ ...current, owned: new Set([...current.owned, id]) }));
          works.commit((current) => [{
            id,
            submissionId: id,
            type: snapshot.kind,
            channelId: snapshot.channelId,
            model: snapshot.model,
            prompt: snapshot.prompt,
            params: snapshot.params,
            snapshotAvailable: true,
            status: 'prepared',
            createdAt: Date.now(),
            artifacts: [],
            error: null,
          }, ...current], true);
        }
      } else {
        state.set((current) => ({ ...current, owned: new Set([...current.owned, resumeId]) }));
      }
      for (const id of (resumeId ? ids : created)) {
        if (disposed) return;
        works.commit((current) => current.map((item) => (item.submissionId === id ? { ...item, status: 'submitting' } : item)));
        try {
          const result = await call('generate', { submissionId: id });
          works.commit((current) => mergeSubmissionWorks(current, result.submission));
          if (result.submission?.state === 'failed') patch({ error: result.submission.error?.message || t('failed') });
        } catch (cause: any) {
          works.commit((current) => current.map((item) => (item.submissionId === id && !item.taskId
            ? { ...item, status: cause.submissionUnknown === false ? 'failed' : 'submission_unknown', recoveryRequired: false, error: { code: cause.code, message: cause.message } }
            : item)));
          patch({ error: cause.message || t('failed') });
        }
        release(id);
      }
    } catch (cause: any) {
      const message = cause?.message === 'storageUnavailable' ? t('storageUnavailable') : cause?.message;
      patch({ error: message || t('failed') });
    } finally {
      patch({ busy: false, owned: new Set() });
    }
  }

  async function generate(request: GenerationRequest): Promise<void> {
    if (preparation || state.get().busy || disposed) return;
    const controller = new AbortController();
    preparation = controller;
    const { signal } = controller;
    let leaseId = '';
    let staged = false;
    let position = 0;
    let stagingReference = false;
    try {
      patch({ preparing: true, error: '' });
      const references: Record<string, unknown>[] = [];
      let encodedBytes = 0;
      for (const [index, ref] of request.references.entries()) {
        position = index + 1;
        stagingReference = false;
        signal.throwIfAborted();
        const entry = { role: ref.role, type: ref.type, name: ref.name };
        if (ref.source !== 'local' && !editableOwnedImage(ref.url) && !ref.url.startsWith('data:')) {
          references.push({ ...entry, url: ref.url });
          encodedBytes += new TextEncoder().encode(ref.url).length;
          continue;
        }
        const dataUrl = await draftImageAsDataUrl(ref, localImages,
          ref.source === 'local' ? request.localLimits : request.ownedLimits, signal);
        encodedBytes += dataUrl.length;
        if (request.maxBodyBytes && encodedBytes > request.maxBodyBytes) throw new Error('issueReferenceTotalSize');
        if (!leaseId) leaseId = globalThis.crypto.randomUUID();
        stagingReference = true;
        staged = true;
        const result = await call('media_stage_reference', { dataUrl, leaseId }, signal);
        if (typeof result?.assetId !== 'string' || !result.assetId) {
          throw Object.assign(new Error('Missing reference asset ID'), { code: 'reference_stage_invalid_response' });
        }
        references.push({ ...entry, stagedId: result.assetId, leaseId });
      }
      signal.throwIfAborted();
      stagingReference = false;
      patch({ preparing: false });
      position = 0;
      await submit({
        kind: request.kind, channelId: request.channelId, model: request.model,
        prompt: request.prompt, params: request.params, references,
      }, undefined, request.count);
    } catch (cause) {
      if (!signal.aborted && !disposed) {
        const key = stagingReference ? referenceStageIssue(cause)
          : cause instanceof Error && cause.message.startsWith('issueReference') ? cause.message : imageProcessingIssue(cause);
        patch({ error: `${position ? t('issueReferenceItem').replace('{n}', String(position)) + ' ' : ''}${t(key)}` });
      }
    } finally {
      if (staged) void call('media_discard_reference_lease', { leaseId }).catch(() => {});
      if (preparation === controller) preparation = null;
      patch({ preparing: false });
    }
  }

  return {
    state,
    submit,
    generate,
    cancelPreparation: () => preparation?.abort(),
    clearError: () => patch({ error: '' }),
    dispose() {
      disposed = true;
      preparation?.abort();
    },
  };
}

export type SubmissionQueue = ReturnType<typeof createSubmissionQueue>;
