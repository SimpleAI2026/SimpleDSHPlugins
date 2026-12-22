import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { draftIssueOf, draftIssueText, draftReferences, emptyDraft, type DraftImage, type MediaDraft } from '../../domain/drafts.ts';
import type { ImagePickerRole, LocalImagePool, PickedImage } from '../../domain/image-picker.ts';
import { CLIENT_STAGED_IMAGE_LIMIT, draftImageAsDataUrl, editableOwnedImage, referenceStageIssue } from '../../domain/media-reference-input.ts';
import { imageProcessingIssue, type ImageProcessingLimits } from '../../domain/image-processing.ts';
import { mediaContractFor, referenceControls, resolveMediaParameters, sceneOf, type MediaControl } from '../../../host/creator_api_sdk/core/media-capabilities.ts';
import { savedMediaParameters, type MediaPreferencePatch, type MediaPreferences, type SavedMediaParameters } from '../../../shared/media-preferences.ts';
import { MAX_SESSION_UPLOAD_IMAGE_BYTES } from '../../../shared/media-image-limits.ts';
import {
  modelById,
  modelOptionValue,
  resolveModelChoice,
  type ModelSpec,
} from '../../domain/model-capabilities.ts';
import { collectMediaPolishImages, type AiDispatchAdmission, type AiDispatchIntent, type AiDispatchOutcome } from '../../domain/ai-dispatch.ts';
import {
  diagnosticsOf,
  downloadOutcome,
  isPending,
  mergeChatWorks,
  mergeSubmissionWorks,
  mergeWorkTask,
  newId,
  normalizeWorks,
  normalizeWorkStatus,
  PENDING_STATES,
  primaryMedia,
  removeWork,
  waterfallColumnCount,
  WORK_CARD_WIDTH,
} from '../../domain/works.ts';
import { RatioBoxIcon } from '../../ui/Icons.tsx';
import { AiWaitVeil } from '../../ui/AiWaitVeil.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';
import { DirectoryPickerDialog } from './DirectoryPickerDialog.tsx';
import { ImagePickerDialog } from './ImagePickerDialog.tsx';

interface Props {
  t: (key: string) => string;
  getIdeas: (kind: 'image' | 'video') => string[];
  kind: 'image' | 'video';
  onKindChange: (next: 'image' | 'video') => void;
  state: any;
  models: { image: ModelSpec[]; video: ModelSpec[] };
  catalogStatus: 'loading' | 'ready' | 'failed';
  onReloadCatalog: () => void;
  preferences: MediaPreferences;
  preferencesReady: boolean;
  preferencesError: boolean;
  onMediaPreference: (patch: MediaPreferencePatch) => void;
  localImages: LocalImagePool;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  onOpenSettings: () => void;
  onAiDispatch: (intent: AiDispatchIntent) => Promise<AiDispatchOutcome>;
  onOpenConversation: (sessionId: string) => void;
  say: (msg: string) => void;
  initialDrafts?: { image: MediaDraft; video: MediaDraft };
  onDraftsChange?: (next: { image: MediaDraft; video: MediaDraft }) => void;
}

type Removal = { mode: 'one'; item: any } | { mode: 'finished'; items: any[] };

/** Bulk clearing only touches records with a final outcome; an unknown one may still produce work. */
const isFinished = (item: any) => !PENDING_STATES.has(normalizeWorkStatus(item.status));

function RemoveWorksDialog({ t, removal, onCancel, onConfirm }: {
  t: (key: string) => string;
  removal: Removal;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useDialogFocus(true, onCancel);
  const title = t(removal.mode === 'one' ? 'removeRecordTitle' : 'clearRecordsTitle');
  let detail: string;
  if (removal.mode === 'one') {
    detail = t('removeRecordDesc');
  } else {
    const done = removal.items.filter((item) => item.status === 'succeeded').length;
    const cancelled = removal.items.filter((item) => item.status === 'cancelled' || item.status === 'canceled').length;
    detail = t('clearRecordsDesc')
      .replace('{n}', String(removal.items.length))
      .replace('{done}', String(done))
      .replace('{failed}', String(removal.items.length - done - cancelled))
      .replace('{cancelled}', String(cancelled));
  }
  return (
    <div className="mc-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className="mc-modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="mc-modal-head"><span>{title}</span></div>
        <div className="mc-modal-body">
          <p className="mc-hint">{detail}</p>
          {removal.mode === 'one' && !isFinished(removal.item) ? <p className="mc-notice warning">{t('removeRecordPending')}</p> : null}
        </div>
        <div className="mc-modal-foot">
          <button type="button" className="mc-btn" onClick={onCancel}>{t('cancel')}</button>
          <button type="button" className="mc-btn danger" onClick={onConfirm}>{t('removeRecordConfirm')}</button>
        </div>
      </div>
    </div>
  );
}

const STATUS_KEYS: Record<string, string> = {
  succeeded: 'statusSucceeded', failed: 'statusFailed', cancelled: 'statusCancelled', canceled: 'statusCancelled',
  prepared: 'prepared', submitting: 'submitting', queued: 'workQueued', running: 'workRunning',
  reconciling: 'workReconciling', submission_unknown: 'statusUnknown',
};

/** The outcome is unknown: not running, and not to be presented as such. */
const isUnknownOutcome = (item: any) => item.status === 'submission_unknown';

/** 运行环境可能缺少全局 AbortController（例如受限沙箱），缺失时退化为不可中止 */
function createAbortController(): AbortController | null {
  const Ctor = typeof AbortController !== 'undefined'
    ? AbortController
    : (typeof window !== 'undefined' ? (window as any).AbortController : undefined);
  return typeof Ctor === 'function' ? new Ctor() : null;
}

export function MediaStudio({
  t,
  getIdeas,
  kind,
  onKindChange,
  state,
  models,
  catalogStatus,
  onReloadCatalog,
  preferences,
  preferencesReady,
  preferencesError,
  onMediaPreference,
  localImages,
  call,
  storage,
  onOpenSettings,
  onAiDispatch,
  onOpenConversation,
  say,
  initialDrafts,
  onDraftsChange,
}: Props) {
  const [drafts, setDrafts] = useState<{ image: MediaDraft; video: MediaDraft }>(() => ({
    image: initialDrafts?.image ?? emptyDraft(),
    video: initialDrafts?.video ?? emptyDraft(),
  }));
  const [items, setItems] = useState<any[]>(() => normalizeWorks(storage.loadItems()));
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'succeeded' | 'pending' | 'failed'>('all');
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [aiPending, setAiPending] = useState(false);
  const [aiSession, setAiSession] = useState<AiDispatchAdmission | null>(null);
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [confirmRetryId, setConfirmRetryId] = useState('');
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [browseSaveItem, setBrowseSaveItem] = useState<any>(null);
  const [savingId, setSavingId] = useState('');
  const [waterfallColumns, setWaterfallColumns] = useState(4);
  const [imagePickerRole, setImagePickerRole] = useState<ImagePickerRole | null>(null);
  // A quick card asks for a picker before the target mode's model is known.
  const [quickPicker, setQuickPicker] = useState<{ kind: 'image' | 'video'; role: 'reference' | 'first' } | null>(null);

  useEffect(() => {
    onDraftsChange?.(drafts);
  }, [drafts, onDraftsChange]);

  const itemsRef = useRef(items);
  const modelsRef = useRef(models);
  const mounted = useRef(true);
  const polling = useRef(false);
  const submitting = useRef(false);
  const preparation = useRef<AbortController | null>(null);
  const saveTimer = useRef<number | null>(null);
  const hiddenChat = useRef<Set<string>>(new Set(storage.loadHiddenChat?.() || []));
  const chatSignature = useRef('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const waterfallRef = useRef<HTMLDivElement>(null);

  itemsRef.current = items;
  modelsRef.current = models;

  const draft = drafts[kind];
  const selection = resolveModelChoice(models, kind, draft.modelId, preferences[kind].lastModelKey, state);
  const activeModel = preferencesReady ? selection.model : null;
  const modelKey = activeModel ? modelOptionValue(activeModel) : '';
  const draftMedia = draftReferences(draft, kind);
  const scene = sceneOf(draftMedia);
  const desired = { ...savedMediaParameters(preferences, kind, modelKey, scene), ...(draft.modelId === modelKey ? draft.params : {}) };
  const effective = resolveMediaParameters(activeModel, scene, desired);
  const effectiveImageCount = desired.imageCount ?? draft.imageCount;
  const limits = referenceControls(activeModel);
  const currentContract = activeModel ? mediaContractFor(activeModel) : null;
  const generationImageMaxBytes = Math.min(CLIENT_STAGED_IMAGE_LIMIT, limits.image?.maxBytes ?? CLIENT_STAGED_IMAGE_LIMIT);
  const generationImageLimits: ImageProcessingLimits = {
    ...limits.image,
    maxBytes: generationImageMaxBytes,
    ...(currentContract?.provider === 'aliyun' && kind === 'video' ? { allowAlpha: false } : {}),
  };
  // A local pick is shared by generation and DeepSeek polish. Prepare it once
  // to the stricter route/model budget, and use the same pool cache key in both flows.
  const pickerImageLimits: ImageProcessingLimits = {
    ...generationImageLimits,
    maxBytes: Math.min(MAX_SESSION_UPLOAD_IMAGE_BYTES, generationImageMaxBytes),
  };

  const changeParameter = (key: MediaControl | 'imageCount', value: string | number | boolean) => {
    if (!modelKey) return;
    if (draft.modelId) patchDraft(kind, (current) => {
      const params = { ...current.params };
      delete params[key];
      return { params };
    });
    onMediaPreference({ kind, modelKey, scene, params: { [key]: value } });
  };

  const patchDraft = useCallback((targetKind: 'image' | 'video', updater: Partial<MediaDraft> | ((d: MediaDraft) => Partial<MediaDraft>)) => {
    setDrafts((prev) => {
      const cur = prev[targetKind];
      const patch = typeof updater === 'function' ? updater(cur) : updater;
      return { ...prev, [targetKind]: { ...cur, ...patch } };
    });
  }, []);

  const startWithImage = (target: 'image' | 'video', role: 'reference' | 'first') => {
    if (blocked || (catalogStatus === 'ready' && (models[target] || []).length === 0)) {
      onOpenSettings();
      say(t('quickCardNeedsChannel'));
      return;
    }
    onKindChange(target);
    setQuickPicker({ kind: target, role });
  };

  const handleAiPolish = async () => {
    if (busy || aiPending || preparation.current) return;
    const targetKind = kind;
    setAiPending(true);
    setAiSession(null);
    try {
      const images = collectMediaPolishImages(draft);
      const controller = new AbortController();
      for (const [index, ref] of draftMedia.entries()) {
        if (ref.source === 'local' && images[index]) {
          images[index]!.url = await draftImageAsDataUrl(ref, localImages, pickerImageLimits, controller.signal);
        }
      }
      if (!mounted.current) return;
      const intent: AiDispatchIntent = {
        prompt: `${t(kind === 'video' ? 'polishAskVideo' : 'polishAskImage')}\n${draft.prompt}`,
        imagePrompt: draft.prompt, images, finalInstruction: t('polishOutputOnly'),
        onAdmitted: (admission) => { if (mounted.current) setAiSession(admission); },
      };
      const outcome = await onAiDispatch(intent);
      if (mounted.current && outcome.status === 'completed' && outcome.text) {
        patchDraft(targetKind, { prompt: outcome.text });
      }
    } catch (cause) {
      if (mounted.current && cause instanceof Error) setError(t(cause.message));
    } finally {
      if (mounted.current) {
        setAiPending(false);
        setAiSession(null);
      }
    }
  };

  useEffect(() => () => { preparation.current?.abort(); }, [kind, modelKey]);

  const commitWorks = useCallback((updater: (cur: any[]) => any[], durable = false) => {
    if (!mounted.current) return;
    const next = updater(itemsRef.current);
    if (durable && storage.saveItems(next) === false) {
      throw new Error(t('storageUnavailable'));
    }
    itemsRef.current = next;
    setItems(next);
  }, [storage]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const updateColumns = () => {
      const element = waterfallRef.current;
      const width = element?.parentElement?.clientWidth
        || element?.getBoundingClientRect().width
        || window.innerWidth;
      setWaterfallColumns(waterfallColumnCount(width));
    };
    updateColumns();
    const observer = typeof window.ResizeObserver === 'function'
      ? new window.ResizeObserver(updateColumns)
      : null;
    if (waterfallRef.current?.parentElement) observer?.observe(waterfallRef.current.parentElement);
    window.addEventListener('resize', updateColumns);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateColumns);
    };
  }, []);

  // 灯箱对话框契约：焦点移入 / Tab 循环 / Escape 关闭 / 关闭后回焦
  const lightboxRef = useDialogFocus(Boolean(preview), () => setPreview(null));

  const persistNow = useCallback(() => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const ok = storage.saveItems(itemsRef.current);
    if (mounted.current) setSaveWarning(ok === false ? t('worksNotSaved') : '');
  }, [storage, t]);

  // 防抖保存
  useEffect(() => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      if (storage.saveItems(itemsRef.current) === false) setSaveWarning(t('worksNotSaved'));
    }, 300);
  }, [items, storage, t]);

  // 卸载与页面隐藏时同步写一次，切走面板不丢作品（A6）
  useEffect(() => {
    const onVisibility = () => { if (document.hidden) persistNow(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      persistNow();
    };
  }, [persistNow]);

  const syncChat = useCallback(async () => {
    try {
      const result = await call('chat_works');
      if (!mounted.current || !Array.isArray(result.submissions)) return;
      const sig = result.submissions
        .map((s: any) => `${s.id}:${s.updatedAt ?? s.createdAt ?? ''}:${s.state ?? ''}`)
        .join('|');
      if (sig === chatSignature.current) return;
      chatSignature.current = sig;
      commitWorks((cur) => mergeChatWorks(cur, result.submissions, hiddenChat.current));
    } catch {
      /* ignore transient host unavailability */
    }
  }, [call, commitWorks]);

  useEffect(() => { void syncChat(); }, [syncChat]);

  // 单实例轮询调度器：批量刷新 + 退避 + 页面隐藏暂停 + 可中止 + 卸载清理（A5）
  useEffect(() => {
    const BASE = 3000;
    const MAX = 30000;
    let disposed = false;
    let timer: number | null = null;
    let controller: AbortController | null = null;
    let failures = 0;

    const clearTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };
    const schedule = (ms: number) => {
      if (disposed) return;
      clearTimer();
      timer = window.setTimeout(() => { void tick(); }, ms);
    };

    async function tick() {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.hidden) {
        schedule(BASE);
        return;
      }
      controller?.abort();
      controller = createAbortController();
      const signal = controller?.signal;
      try {
        await syncChat();
        if (disposed) return;
        const cur = itemsRef.current;
        const ids = [...new Set(cur
          .filter((i) => i.submissionId && isPending(i) && i.status !== 'prepared' && !i.recoveryRequired && !hiddenChat.current.has(i.submissionId))
          .map((i) => i.submissionId))];
        const legacyIds = [...new Set(cur.filter((i) => !i.submissionId && isPending(i) && i.taskId).map((i) => i.taskId))];
        const pending = ids.length + legacyIds.length;
        if (pending === 0) {
          failures = 0;
          schedule(BASE);
          return;
        }
        if (ids.length > 0) {
          const res = await call('submissions', { ids }, signal);
          if (disposed) return;
          for (const row of res.submissions || []) {
            // 已删除的对话作品不得被批量刷新插回（A7）
            if (hiddenChat.current.has(row.id)) continue;
            if (row.submission) commitWorks((records) => mergeSubmissionWorks(records, row.submission));
            else if (row.error) {
              commitWorks((records) => records.map((it) => (it.submissionId === row.id
                ? {
                    ...it,
                    status: 'submission_unknown',
                    recoveryRequired: true,
                    error: row.error,
                    queryError: { message: row.error?.message || String(row.error), at: Date.now(), failures: 1 },
                  }
                : it)));
            }
          }
        }
        if (legacyIds.length > 0) {
          const res = await call('tasks', { ids: legacyIds }, signal);
          if (disposed) return;
          for (const row of res.tasks || []) {
            if (row.task) commitWorks((records) => mergeWorkTask(records, row.id, row.task));
            else if (row.error) {
              commitWorks((records) => records.map((it) => (it.taskId === row.id
                ? { ...it, recoveryRequired: true, queryError: { message: row.error, at: Date.now(), failures: 1 } }
                : it)));
            }
          }
        }
        failures = 0;
        schedule(Math.min(BASE * Math.pow(1.5, Math.max(0, pending - 1)), MAX));
      } catch (cause: any) {
        if (disposed || signal?.aborted) return;
        failures += 1;
        schedule(Math.min(BASE * Math.pow(1.5, failures), MAX));
      }
    }

    const onVisibility = () => {
      if (disposed) return;
      clearTimer();
      if (document.hidden) return;
      void tick();
    };

    document.addEventListener('visibilitychange', onVisibility);
    void tick();
    return () => {
      disposed = true;
      clearTimer();
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [call, commitWorks, syncChat]);

  const blocked = Boolean(state && !state.configured);
  const draftIssue = draftIssueText(t, draftIssueOf(draft, activeModel, kind));
  const generationLocked = busy || aiPending || preparing;

  const submitSnapshot = async (snapshot: any, resumeId?: string, count = 1) => {
    if (submitting.current) return;
    if (aiPending) return;
    if (blocked) {
      onOpenSettings();
      setError(t('needKey'));
      return;
    }
    if (resumeId) {
      // 继续提交只对 prepared 生效，避免对已受理的提交再次触发上游调用（A10）
      const target = itemsRef.current.find((it) => it.submissionId === resumeId);
      if (!target || target.status !== 'prepared') {
        setError(t('continueOnlyPrepared'));
        return;
      }
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    const created: string[] = [];
    try {
      const ids = resumeId ? [resumeId] : Array.from({ length: count }, () => newId());
      if (!resumeId) {
        if (snapshot.kind === 'image') {
          snapshot = { ...snapshot, params: { ...snapshot.params, n: 1, ...(count > 1 ? { waitSeconds: 0 } : {}) } };
        }
        for (let index = 0; index < ids.length; index += 1) {
          const id = ids[index]!;
          if (!mounted.current) return;
          try {
            await call('prepare', { submissionId: id, snapshot });
          } catch (cause: any) {
            // 准备失败：不再创建后续占位，已创建的按正常流程继续（A9）
            setError(`${t('prepareFailedAt').replace('{n}', String(index + 1))}: ${cause?.message || t('failed')}`);
            break;
          }
          if (!mounted.current) return;
          created.push(id);
          commitWorks((cur) => [{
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
          }, ...cur], true);
        }
      }
      for (const id of (resumeId ? ids : created)) {
        if (!mounted.current) return;
        commitWorks((cur) => cur.map((it) => (it.submissionId === id ? { ...it, status: 'submitting' } : it)));
        try {
          const res = await call('generate', { submissionId: id });
          commitWorks((cur) => mergeSubmissionWorks(cur, res.submission));
          if (res.submission?.state === 'failed' && mounted.current) {
            setError(res.submission.error?.message || t('failed'));
          }
        } catch (cause: any) {
          commitWorks((cur) => cur.map((it) => (it.submissionId === id && !it.taskId
            ? { ...it, status: cause.submissionUnknown === false ? 'failed' : 'submission_unknown', recoveryRequired: false, error: { code: cause.code, message: cause.message } }
            : it)));
          if (mounted.current) setError(cause.message || t('failed'));
        }
      }
    } catch (cause: any) {
      if (mounted.current) setError(cause?.message || t('failed'));
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const handleRun = async () => {
    if (busy || aiPending || preparation.current || catalogStatus !== 'ready') return;
    const model = activeModel;
    if (!model || !draft.prompt.trim()) return;
    if (draftIssue) {
      setError(draftIssue);
      return;
    }
    const controller = new AbortController();
    preparation.current = controller;
    const { signal } = controller;
    let leaseId = '';
    let staged = false;
    let position = 0;
    let stagingReference = false;
    try {
      setPreparing(true);
      setError('');
      const references: Record<string, unknown>[] = [];
      let encodedBytes = 0;
      for (const [index, ref] of draftMedia.entries()) {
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
          ref.source === 'local' ? pickerImageLimits : generationImageLimits, signal);
        encodedBytes += dataUrl.length;
        if (limits.maxBodyBytes && encodedBytes > limits.maxBodyBytes) throw new Error('issueReferenceTotalSize');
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
      setPreparing(false);
      position = 0;
      await submitSnapshot({ kind, channelId: model.channelId, model: model.id, prompt: draft.prompt.trim(), params: effective.params, references }, undefined, kind === 'image' ? effectiveImageCount : 1);
    } catch (cause) {
      if (!signal.aborted && mounted.current) {
        const key = stagingReference ? referenceStageIssue(cause)
          : cause instanceof Error && cause.message.startsWith('issueReference') ? cause.message : imageProcessingIssue(cause);
        setError(`${position ? t('issueReferenceItem').replace('{n}', String(position)) + ' ' : ''}${t(key)}`);
      }
    } finally {
      if (staged) void call('media_discard_reference_lease', { leaseId }).catch(() => {});
      if (preparation.current === controller) preparation.current = null;
      if (mounted.current) setPreparing(false);
    }
  };

  const applyImagePicker = (picked: PickedImage[]) => {
    const role = imagePickerRole;
    if (!role || picked.length === 0) return;
    if (role === 'reference') {
      patchDraft(kind, (cur) => {
        const room = Math.max(0, limits.maxRefs - cur.refs.length);
        const additions = picked.slice(0, room).map((image) => ({ ...image, type: 'image' }));
        return additions.length > 0 ? { refs: [...cur.refs, ...additions] } : {};
      });
    } else {
      const first = picked[0];
      if (!first) return;
      const frame = { ...first };
      patchDraft('video', (cur) => ({
        frames: { ...cur.frames, [role === 'first' ? 'first' : 'last']: frame },
      }));
    }
    setImagePickerRole(null);
  };

  const recoverOne = async (item: any) => {
    try {
      const res = await call('submission', { submissionId: item.submissionId });
      commitWorks((cur) => mergeSubmissionWorks(cur, res.submission));
    } catch (cause: any) {
      setError(cause?.message || t('recoverFailed'));
    }
  };

  const retryOne = async (item: any) => {
    if (!item.submissionId) return;
    // 首次点击只进入确认态，第二次才真正重新提交（A10）
    if (confirmRetryId !== item.id) {
      setConfirmRetryId(item.id);
      return;
    }
    setConfirmRetryId('');
    try {
      const res = await call('submission', { submissionId: item.submissionId, includeSnapshot: true });
      if (!res.submission?.snapshot) throw new Error(t('snapshotMissing'));
      // 以新 submissionId 重新提交，绝不复用已受理的提交标识
      await submitSnapshot(res.submission.snapshot);
    } catch (cause: any) {
      setError(cause?.message || t('retryFailed'));
    }
  };

  const editOne = async (item: any) => {
    const targetKind = item.type === 'video' ? 'video' : 'image';
    const restored = modelById(modelsRef.current, targetKind, item.channelId ? `${item.channelId}::${item.model}` : item.model);
    let snapshot: any = null;
    let refs: MediaDraft['refs'] = [];
    const frames: MediaDraft['frames'] = { first: null, last: null };
    if (item.snapshotAvailable && item.submissionId) {
      try {
        const result = await call('submission', { submissionId: item.submissionId, includeSnapshot: true });
        snapshot = result.submission?.snapshot;
        for (const [index, row] of (snapshot?.references || []).entries()) {
          let url = typeof row.url === 'string' ? row.url : '';
          if (row.sourceSubmissionId) {
            const result = await call('media_submission_reference', { submissionId: row.sourceSubmissionId, referenceIndex: row.referenceIndex });
            url = typeof result.dataUrl === 'string' ? result.dataUrl : '';
          }
          if (!url || row.type !== 'image') throw new Error(t('issueReferenceExpired'));
          const picked: DraftImage = { name: row.name || `${t('addRef')} ${index + 1}`, url, key: `submission:${item.submissionId}:${index}` };
          if (row.role === 'first_frame') frames.first = picked;
          else if (row.role === 'last_frame') frames.last = picked;
          else refs.push({ ...picked, type: 'image' });
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('snapshotMissing'));
        return;
      }
    }
    if (!mounted.current) return;
    onKindChange(targetKind);
    const params = snapshot?.params;
    const historyParams: SavedMediaParameters = params ? {
      ...(params.aspect_ratio !== undefined && { aspectRatio: params.aspect_ratio }),
      ...((params.resolution ?? params.size) !== undefined && { resolution: params.resolution ?? params.size }),
      ...(params.duration !== undefined && { duration: params.duration }),
      ...(params.generateAudio !== undefined && { generateAudio: params.generateAudio }),
    } : {};
    patchDraft(targetKind, {
      prompt: snapshot?.prompt || item.prompt || '',
      modelId: restored ? modelOptionValue(restored) : (item.channelId && item.model ? `${item.channelId}::${item.model}` : null),
      params: historyParams,
      ...(snapshot && { refs, frames }),
    });
    setPreview(null);
    textareaRef.current?.focus();
    say(t('promptRestored'));
  };

  const saveToDirectory = async (item: any, outputDir: string) => {
    setSavingId(item.id);
    setError('');
    try {
      const res = await call('download', {
        id: item.taskId,
        submissionId: item.submissionId,
        channelId: item.channelId,
        outputDir,
        reveal: true,
      });
      const out = downloadOutcome(res);
      say(`${t('saveFilesDone')} ${out.succeeded} · ${res.dir}`);
      if (!res.revealed) setError(`${t('revealDirectoryFailed')}: ${res.revealError || res.dir}`);
    } catch (cause: any) {
      setError(cause?.message || t('saveFailed'));
      throw cause;
    } finally {
      setSavingId('');
    }
  };

  const downloadOne = async (item: any) => {
    setError('');
    try {
      const picked = await call('pick_output_directory');
      if (picked.cancelled) return;
      if (picked.kind === 'browse') {
        setPreview(null);
        setBrowseSaveItem(item);
        return;
      }
      if (picked.kind !== 'native' || !picked.path) throw new Error(t('directoryPickerUnavailable'));
      await saveToDirectory(item, picked.path);
    } catch (cause: any) {
      setError(cause?.message || t('saveFailed'));
    }
  };

  const useAsRef = (item: any) => {
    const media = primaryMedia(item);
    if (!media || media.video) return;
    patchDraft(kind, (cur) => {
      if (kind === 'video' && !cur.frames.first) {
        return { frames: { ...cur.frames, first: { url: media.url, name: item.model || 'frame' } } };
      }
      if (kind === 'video' && !cur.frames.last) {
        return { frames: { ...cur.frames, last: { url: media.url, name: item.model || 'frame' } } };
      }
      return { refs: [...cur.refs, { url: media.url, name: item.model || 'ref', type: 'image' }] };
    });
    setPreview(null);
    say(t('refAdded'));
  };

  const matchesKind = (item: any) => (kind === 'video' ? item.type === 'video' : item.type !== 'video');
  const statusLabel = (status: string) => (STATUS_KEYS[status] ? t(STATUS_KEYS[status]!) : status);
  const channelLabel = (channelId: string): string => {
    if (!channelId) return '';
    const channel = (Array.isArray(state?.channels) ? state.channels : []).find((entry: any) => entry?.id === channelId);
    return channel?.name || [...models.image, ...models.video].find((model) => model.channelId === channelId)?.channelName || channelId;
  };

  // The one way records leave the list: chat records must be remembered or the next sync restores them.
  const removeRecords = (targets: any[]) => {
    for (const item of targets) {
      if (item.source === 'chat' && item.submissionId) hiddenChat.current.add(item.submissionId);
    }
    storage.saveHiddenChat?.([...hiddenChat.current]);
    commitWorks((cur) => targets.reduce((rest: any[], item) => removeWork(rest, item), cur));
  };

  const copyDiagnostics = async (item: any) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(diagnosticsOf(item));
      say(t('diagCopied'));
    } catch {
      say(t('diagCopyFailed'));
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (!matchesKind(item)) return false;
        if (statusFilter === 'succeeded' && item.status !== 'succeeded') return false;
        if (statusFilter === 'pending' && (!isPending(item) || isUnknownOutcome(item))) return false;
        if (statusFilter === 'failed' && item.status !== 'failed' && item.status !== 'submission_unknown') return false;
        if (!q) return true;
        return `${item.prompt || ''} ${item.model || ''} ${item.channelId || ''} ${channelLabel(item.channelId)}`.toLowerCase().includes(q);
      })
      // 网格按创建时间倒序：左→右、上→下与时间一致（V6）
      .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  }, [items, searchQuery, statusFilter, kind, state, models]);

  const waterfallItems = useMemo(() => {
    const columns = Array.from({ length: waterfallColumns }, () => [] as any[]);
    filteredItems.forEach((item, index) => {
      columns[index % waterfallColumns]!.push(item);
    });
    return columns;
  }, [filteredItems, waterfallColumns]);

  const ratios = (effective.controls.aspectRatio?.options || []).map(String);
  const resolutions = (effective.controls.resolution?.options || []).map(String);
  const durations = (effective.controls.duration?.options || []).map(Number);
  const hasWorks = items.some(matchesKind);
  const finishedItems = items.filter((item) => matchesKind(item) && isFinished(item));
  const noModels = (models[kind] || []).length === 0;
  const previewItem = preview ? items.find((i) => i.id === preview.id) || preview : null;
  const pickerExistingUrls = imagePickerRole === 'reference'
    ? draft.refs.map((ref) => ref.url)
    : imagePickerRole === 'first' && draft.frames.first
      ? [draft.frames.first.url]
      : imagePickerRole === 'last' && draft.frames.last
        ? [draft.frames.last.url]
        : [];
  const pickerExistingKeys = (imagePickerRole === 'reference' ? draft.refs : [imagePickerRole === 'first' ? draft.frames.first : draft.frames.last])
    .map((ref) => ref?.key).filter((key): key is string => Boolean(key));
  const frameCount = Number(Boolean(draft.frames.first)) + Number(Boolean(draft.frames.last));
  const maxRefs = Math.min(limits.maxRefs, (limits.maxImages ?? Infinity) - frameCount);
  const frameSlotAvailable = limits.maxImages === undefined || draft.refs.length + frameCount < limits.maxImages;
  const pickerRemaining = imagePickerRole === 'reference'
    ? Math.max(0, maxRefs - draft.refs.length)
    : 1;
  const pickerWillUsePair = (imagePickerRole === 'first' && Boolean(draft.frames.last)) || (imagePickerRole === 'last' && Boolean(draft.frames.first));
  const pickerCarriers = pickerWillUsePair ? currentContract?.pairCarriers || currentContract?.carriers : currentContract?.carriers;

  const supportsReference = maxRefs > 0;
  const supportsFirstFrame = Boolean(limits.first);
  useEffect(() => {
    if (!quickPicker) return;
    // The author moved to the other mode while we were waiting: drop the request.
    if (quickPicker.kind !== kind) {
      setQuickPicker(null);
      return;
    }
    if (catalogStatus === 'loading' || !preferencesReady) return;
    setQuickPicker(null);
    if (catalogStatus === 'failed') say(t('mediaCatalogFailed'));
    else if (!activeModel) {
      onOpenSettings();
      say(t('quickCardNeedsChannel'));
    } else if (quickPicker.role === 'reference' ? supportsReference : supportsFirstFrame) setImagePickerRole(quickPicker.role);
    else say(t(quickPicker.role === 'reference' ? 'quickCardNoReference' : 'quickCardNoFirstFrame'));
  }, [quickPicker, kind, catalogStatus, preferencesReady, activeModel, supportsReference, supportsFirstFrame]);

  // Build grouped options for JimengSelect
  const typeOptions: SelectOption[] = [
    { value: 'image', label: t('kindImage'), description: t('typeImageDesc') },
    { value: 'video', label: t('kindVideo'), description: t('typeVideoDesc') },
  ];

  const modelOptions = useMemo<SelectOption[]>(() => {
    const list = models[kind] || [];
    if (list.length === 0) return [];
    const byChannel = new Map<string, { label: string; rows: ModelSpec[] }>();
    for (const m of list) {
      const channelId = String(m.channelId || 'unknown');
      const entry = byChannel.get(channelId);
      if (entry) {
        entry.rows.push(m);
      } else {
        byChannel.set(channelId, {
          label: m.channelName || t('unnamedProvider'),
          rows: [m],
        });
      }
    }
    const out: SelectOption[] = [];
    for (const [channelId, group] of byChannel.entries()) {
      out.push({ value: `hdr:${channelId}`, label: group.label, header: true });
      for (const m of group.rows) {
        const typeLabel = m.type === 'video' ? t('kindVideo') : t('kindImage');
        out.push({ value: modelOptionValue(m), label: m.id, description: `${m.driver || 'api'} · ${typeLabel}` });
      }
    }
    return out;
  }, [models, kind, t]);

  const ratioOptions: SelectOption[] = ratios.map((r) => ({
    value: r,
    label: /^(adaptive|auto)$/i.test(r) ? t('ratioAdaptive') : r,
    icon: <RatioBoxIcon ratio={r} />,
  }));

  const resolutionOptions: SelectOption[] = resolutions.map((r) => ({ value: r, label: r }));
  const countOptions: SelectOption[] = [1, 2, 4].map((n) => ({ value: String(n), label: `${n} ${t('countUnit')}` }));
  const durationOptions: SelectOption[] = durations.map((sec) => ({ value: String(sec), label: sec === -1 ? t('durationAuto') : `${sec}${t('durationUnit')}` }));

  const selectedRatio = String(effective.values.aspectRatio ?? '');
  const selectedResolution = String(effective.values.resolution ?? '');
  const selectedDuration = String(effective.values.duration ?? '');

  return (
    <div className="mc-wrap">
      <section className={`mc-hero${hasWorks ? ' compact' : ''}`}>
        <h1>{t('greeting')}</h1>
        <p>{t('greetingSubtitle')}</p>
      </section>

      <section className="mc-composer">
        <div className="mc-composer-top mc-composer-input">
          <div className="mc-ref-strip">
            {kind === 'video' ? (
              <>
                {draft.frames.first ? (
                  <div className="mc-ref-slot filled" data-slot-role="first">
                    <button
                      type="button"
                      className="mc-ref-replace"
                      aria-label={t('replaceFirstFrame')}
                      title={t('replaceFirstFrame')}
                      disabled={preparing || !limits.first}
                      onClick={() => setImagePickerRole('first')}
                    >
                      <img src={draft.frames.first.url} alt="" />
                    </button>
                    <button
                      type="button"
                      className="mc-ref-remove"
                      aria-label={t('removeFirstFrame')}
                      title={t('removeFirstFrame')}
                      disabled={preparing}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        patchDraft('video', (d) => ({ frames: { ...d.frames, first: null } }));
                      }}
                    >×</button>
                  </div>
                ) : limits.first && frameSlotAvailable ? (
                  <button
                    type="button"
                    className="mc-ref-slot mc-ref-add"
                    data-slot-role="first"
                    disabled={preparing}
                    onClick={() => setImagePickerRole('first')}
                  >
                    <span>+ {t('firstFrame')}</span>
                  </button>
                ) : null}
                {draft.frames.last ? (
                  <div className="mc-ref-slot filled" data-slot-role="last">
                    <button
                      type="button"
                      className="mc-ref-replace"
                      aria-label={t('replaceLastFrame')}
                      title={t('replaceLastFrame')}
                      disabled={preparing || !limits.last}
                      onClick={() => setImagePickerRole('last')}
                    >
                      <img src={draft.frames.last.url} alt="" />
                    </button>
                    <button
                      type="button"
                      className="mc-ref-remove"
                      aria-label={t('removeLastFrame')}
                      title={t('removeLastFrame')}
                      disabled={preparing}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        patchDraft('video', (d) => ({ frames: { ...d.frames, last: null } }));
                      }}
                    >×</button>
                  </div>
                ) : limits.last && frameSlotAvailable ? (
                  <button
                    type="button"
                    className="mc-ref-slot mc-ref-add"
                    data-slot-role="last"
                    disabled={preparing}
                    onClick={() => setImagePickerRole('last')}
                  >
                    <span>+ {t('lastFrame')}</span>
                  </button>
                ) : null}
              </>
            ) : null}

            {draft.refs.map((ref, idx) => (
              <div key={ref.key || `${ref.url.slice(0, 48)}-${idx}`} className="mc-ref-slot filled" data-slot-role="reference">
                <img src={ref.url} alt={ref.name} />
                <button
                  type="button"
                  className="mc-ref-remove"
                  aria-label={`${t('removeReference')} ${idx + 1}`}
                  title={t('removeReference')}
                  disabled={preparing}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    patchDraft(kind, (d) => ({ refs: d.refs.filter((_, i) => i !== idx) }));
                  }}
                >×</button>
              </div>
            ))}

            {maxRefs > 0 && draft.refs.length < maxRefs ? (
              <button
                type="button"
                className="mc-ref-slot mc-ref-add"
                data-slot-role="reference"
                disabled={preparing}
                onClick={() => setImagePickerRole('reference')}
              >
                <span>+ {t('addRef')}</span>
              </button>
            ) : null}
          </div>

          <div className="mc-ai-input">
            <textarea
              ref={textareaRef}
              className="mc-textarea"
              value={draft.prompt}
              readOnly={aiPending || preparing}
              aria-busy={aiPending || preparing}
              onChange={(e) => patchDraft(kind, { prompt: e.target.value })}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleRun();
                }
              }}
              placeholder={t('promptPlaceholder')}
            />
            {aiPending ? (
              <AiWaitVeil t={t} session={aiSession} onOpenConversation={onOpenConversation} />
            ) : null}
          </div>
        </div>

        {error ? <div className="mc-notice error">{error}</div> : null}
        {draftIssue ? <div className="mc-notice warning">{draftIssue}</div> : null}
        {catalogStatus === 'failed' ? <div className="mc-notice warning" role="status">{t('mediaCatalogFailed')} <button type="button" className="mc-btn" onClick={onReloadCatalog}>{t('retry')}</button></div> : null}
        {catalogStatus === 'ready' && selection.fallback ? <div className="mc-notice warning" role="status">{t('mediaModelFallback')}</div> : null}
        {preferencesError ? <div className="mc-notice warning" role="status">{t('mediaPreferencesUnavailable')}</div> : null}
        {preparing ? <div className="mc-notice" role="status">{t('imagePickerProcessing')} <progress aria-label={t('imagePickerProcessing')} /> <button type="button" className="mc-btn" onClick={() => preparation.current?.abort()}>{t('cancel')}</button></div> : null}

        <div className="mc-composer-bar">
          <JimengSelect
            label={t('typeLabel')}
            disabled={preparing}
            hideLabel
            value={kind}
            options={typeOptions}
            width={220}
            onChange={(val) => onKindChange(val === 'video' ? 'video' : 'image')}
            ariaLabel={t('typeLabel')}
          />

          {!preferencesReady || catalogStatus === 'loading' ? <span role="status">{t('mediaCatalogLoading')}</span> : noModels ? (
            <button
              type="button"
              className="mc-select-trigger mc-select-trigger--unknown"
              aria-label={t('notConfigured')}
              onClick={onOpenSettings}
              title={t('needKey')}
            >
              <span className="mc-select-value">{t('notConfigured')}</span>
              <svg className="mc-select-chevron" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : (
            <JimengSelect
              label={t('modelLabel')}
              disabled={preparing}
              hideLabel
              value={modelKey}
              options={modelOptions}
              searchable
              collapsibleGroups
              searchPlaceholder={t('searchModels')}
              emptyText={t('noMatchingModels')}
              width={260}
              onChange={(id) => {
                const picked = modelById(models, kind, id);
                if (!picked) return;
                onMediaPreference({ kind, modelKey: modelOptionValue(picked), select: true });
                patchDraft(kind, { modelId: null, params: {} });
              }}
              ariaLabel={t('modelLabel')}
            />
          )}

          {ratios.length > 1 ? <JimengSelect
            label={t('ratioLabel')}
            disabled={preparing}
            hideLabel
            value={selectedRatio}
            options={ratioOptions}
            width={150}
            icon={<RatioBoxIcon ratio={selectedRatio} />}
            onChange={(val) => changeParameter('aspectRatio', val)}
            ariaLabel={t('ratioLabel')}
          /> : effective.controls.aspectRatio?.automatic ? <span className="mc-select-trigger">{t('ratioFollowsImage')}</span> : ratios.length === 1 ? <span className="mc-select-trigger">{ratioOptions[0]?.label}</span> : null}

          {resolutions.length > 1 ? <JimengSelect
            label={t('qualityLabel')}
            disabled={preparing}
            hideLabel
            value={selectedResolution}
            options={resolutionOptions}
            width={130}
            onChange={(val) => changeParameter('resolution', val)}
            ariaLabel={t('qualityLabel')}
          /> : resolutions.length === 1 ? <span className="mc-select-trigger">{selectedResolution}</span> : null}

          {kind === 'image' ? (
            <JimengSelect
              label={t('countLabel')}
              disabled={preparing}
              hideLabel
              value={String(effectiveImageCount)}
              options={countOptions}
              width={120}
              onChange={(val) => changeParameter('imageCount', Number(val) || 1)}
              ariaLabel={t('countLabel')}
            />
          ) : (
            <>
              {durations.length > 1 ? <JimengSelect
                label={t('durationLabel')}
                disabled={preparing}
                hideLabel
                value={selectedDuration}
                options={durationOptions}
                width={120}
                onChange={(val) => changeParameter('duration', Number(val))}
                ariaLabel={t('durationLabel')}
              /> : durations.length === 1 ? <span className="mc-select-trigger">{durationOptions[0]?.label}</span> : null}
              {effective.controls.generateAudio?.options.length === 2 ? (
                <button
                  type="button"
                  className={`mc-btn${effective.values.generateAudio ? ' active' : ''}`}
                  disabled={preparing}
                  aria-pressed={Boolean(effective.values.generateAudio)}
                  onClick={() => changeParameter('generateAudio', !effective.values.generateAudio)}
                >
                  {effective.values.generateAudio ? t('audioOn') : t('audioOff')}
                </button>
              ) : null}
            </>
          )}

          <button
            type="button"
            className="mc-btn"
            disabled={generationLocked || !draft.prompt.trim()}
            aria-disabled={generationLocked || !draft.prompt.trim()}
            onClick={() => void handleAiPolish()}
          >
            ✦ {t('polishButton')}
          </button>

          <button
            type="button"
            className="mc-send-circle"
            disabled={generationLocked || !activeModel || catalogStatus !== 'ready' || Boolean(draftIssue) || !draft.prompt.trim()}
            onClick={() => void handleRun()}
          >
            {busy ? t('generating') : t('generate')}
          </button>
        </div>
      </section>

      <section className="mc-ideas">
        <span className="mc-section-label">{t('inspirationTitle')}:</span>
        {getIdeas(kind).map((idea, idx) => (
          <button key={idx} type="button" className="mc-idea" title={idea} onClick={() => patchDraft(kind, { prompt: idea })}>
            {idea}
          </button>
        ))}
      </section>

      {!hasWorks ? (
        <section className="mc-cards-grid">
          <button type="button" className="mc-quick-card" onClick={() => { onKindChange('image'); textareaRef.current?.focus(); }}>
            <span className="mc-quick-title">{t('cardTextToImage')}</span>
            <span className="mc-quick-desc">{t('cardTextToImageDesc')}</span>
          </button>
          <button type="button" className="mc-quick-card" onClick={() => startWithImage('image', 'reference')}>
            <span className="mc-quick-title">{t('cardImageToImage')}</span>
            <span className="mc-quick-desc">{t('cardImageToImageDesc')}</span>
          </button>
          <button type="button" className="mc-quick-card" onClick={() => { onKindChange('video'); textareaRef.current?.focus(); }}>
            <span className="mc-quick-title">{t('cardTextToVideo')}</span>
            <span className="mc-quick-desc">{t('cardTextToVideoDesc')}</span>
          </button>
          <button type="button" className="mc-quick-card" onClick={() => startWithImage('video', 'first')}>
            <span className="mc-quick-title">{t('cardFrames')}</span>
            <span className="mc-quick-desc">{t('cardFramesDesc')}</span>
          </button>
        </section>
      ) : null}

      <section className="mc-gallery">
        {saveWarning ? <div className="mc-notice warning">{saveWarning}</div> : null}
        <div className="mc-gallery-head">
          <h2>{t('galleryTitle')} ({filteredItems.length})</h2>
          <span className="mc-spacer" />
          <input
            className="mc-input mc-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchWorksPlaceholder')}
          />
          {(['all', 'succeeded', 'pending', 'failed'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`mc-btn${statusFilter === f ? ' active' : ''}`}
              onClick={() => setStatusFilter(f)}
            >
              {t(f === 'all' ? 'filterAll' : f === 'succeeded' ? 'filterSucceeded' : f === 'pending' ? 'filterPending' : 'filterFailed')}
            </button>
          ))}
          {hasWorks ? (
            <button
              type="button"
              className="mc-btn"
              disabled={finishedItems.length === 0}
              onClick={() => setRemoval({ mode: 'finished', items: finishedItems })}
            >
              {t('clearFinished')}
            </button>
          ) : null}
        </div>

        {filteredItems.length === 0 ? (
          <div className="mc-empty">
            <strong>{t('emptyWorksTitle')}</strong>
            <span>{t('emptyWorksDesc')}</span>
          </div>
        ) : (
          <div
            ref={waterfallRef}
            className="mc-grid"
            style={{ gridTemplateColumns: `repeat(${waterfallColumns}, minmax(0, ${WORK_CARD_WIDTH}px))` }}
          >
            {waterfallItems.map((column, columnIndex) => (
              <div className="mc-waterfall-column" key={columnIndex}>
                {column.map((item) => {
              const media = primaryMedia(item);
              return (
                <article key={item.id} className="mc-tile">
                  <div
                    className={`mc-tile-media${media ? '' : ' empty'}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${t('workDetails')}: ${item.prompt || item.model || item.id}`}
                    onClick={(event) => { event.currentTarget.focus(); setPreview(item); }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
                      event.preventDefault();
                      setPreview(item);
                    }}
                  >
                    {media ? (
                      media.video ? (
                        <video
                          src={media.url}
                          muted
                          loop
                          playsInline
                          onMouseEnter={(e) => { void e.currentTarget.play().catch(() => {}); }}
                          onMouseLeave={(e) => e.currentTarget.pause()}
                        />
                      ) : (
                        <img src={media.url} alt={item.prompt || 'work'} loading="lazy" />
                      )
                    ) : isPending(item) && !isUnknownOutcome(item) ? (
                      <div className="mc-tile-loading" role="status" aria-live="polite">
                        <span className="mc-loading-spinner" aria-hidden="true" />
                        <span>{t(
                          item.status === 'prepared'
                            ? 'prepared'
                            : item.status === 'submitting'
                              ? 'submitting'
                              : item.status === 'queued'
                                ? 'workQueued'
                                : item.status === 'reconciling'
                                  ? 'workReconciling'
                                  : 'workRunning',
                        )}</span>
                      </div>
                    ) : (
                      <div className="mc-tile-fallback">
                        {isUnknownOutcome(item) ? <strong>{statusLabel(item.status)}</strong> : null}
                        {item.error?.message || (isUnknownOutcome(item) ? null : statusLabel(item.status))}
                      </div>
                    )}
                    <span className="mc-tile-badge mc-work-badge">
                      <span
                        className={`mc-tile-status-dot${item.status === 'failed' || item.status === 'submission_unknown' || item.status === 'cancelled' || item.status === 'canceled' || item.recoveryRequired || item.error || item.queryError ? ' failed' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                  <div className="mc-tile-body">
                    {item.queryError ? (
                      <div className="mc-notice warning">
                        <span>{t('queryFailed')}: {item.queryError.message}</span>
                        <button type="button" className="mc-btn mini" onClick={() => void recoverOne(item)}>{t('retryQuery')}</button>
                      </div>
                    ) : null}
                    <div className="mc-tile-prompt">{item.prompt || '(no prompt)'}</div>
                    <div className="mc-tile-meta">
                      <span>{item.model || '-'}</span>
                      <span>{channelLabel(item.channelId)}</span>
                    </div>
                    <div className="mc-tile-actions">
                      {item.status === 'prepared' ? (
                        <button type="button" className="mc-btn" disabled={generationLocked} onClick={() => void submitSnapshot(null, item.submissionId)}>{t('continueSubmission')}</button>
                      ) : null}
                      {item.status === 'submission_unknown' ? (
                        <button type="button" className="mc-btn" onClick={() => void recoverOne(item)}>{t('recover')}</button>
                      ) : null}
                      {item.status === 'failed' ? (
                        <button type="button" className={`mc-btn${confirmRetryId === item.id ? ' primary' : ''}`} disabled={generationLocked} onClick={() => void retryOne(item)}>
                          {confirmRetryId === item.id ? t('retryConfirm') : t('retry')}
                        </button>
                      ) : null}
                      {media && !media.video ? (
                        <button type="button" className="mc-btn" onClick={() => useAsRef(item)}>{t('reuse')}</button>
                      ) : null}
                      <button type="button" className="mc-btn" onClick={() => void editOne(item)}>{t('editAgain')}</button>
                      {media ? (
                        <button type="button" className="mc-btn" disabled={savingId === item.id} onClick={() => void downloadOne(item)}>
                          {savingId === item.id ? t('savingFiles') : t('download')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="mc-btn danger"
                        onClick={() => setRemoval({ mode: 'one', item })}
                      >
                        {t('delete')}
                      </button>
                    </div>
                  </div>
                </article>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </section>

      {imagePickerRole ? (
        <ImagePickerDialog
          key={`${kind}:${imagePickerRole}`}
          t={t}
          role={imagePickerRole}
          works={items}
          existingUrls={pickerExistingUrls}
          existingKeys={pickerExistingKeys}
          localPool={localImages}
          imageLimits={pickerImageLimits}
          allowLocal={pickerCarriers?.includes('bytes') === true}
          contextKey={`${kind}:${modelKey}`}
          remaining={pickerRemaining}
          onConfirm={applyImagePicker}
          onCancel={() => setImagePickerRole(null)}
          restoreFocus={() => textareaRef.current}
        />
      ) : null}

      {removal ? (
        <RemoveWorksDialog t={t} removal={removal} onCancel={() => setRemoval(null)} onConfirm={() => {
          removeRecords(removal.mode === 'one' ? [removal.item] : removal.items);
          setRemoval(null);
        }} />
      ) : null}

      {browseSaveItem ? (
        <DirectoryPickerDialog
          t={t}
          call={call}
          onClose={() => setBrowseSaveItem(null)}
          onSelect={async (path) => {
            await saveToDirectory(browseSaveItem, path);
            setBrowseSaveItem(null);
          }}
        />
      ) : null}

      {previewItem ? (
        <div
          className="mc-modal-backdrop"
          role="presentation"
          onClick={(e) => { if (e.target === e.currentTarget) setPreview(null); }}
        >
          <div className="mc-modal mc-work-modal" ref={lightboxRef} role="dialog" aria-modal="true" aria-label={t('workDetails')}>
            <div className="mc-modal-head">
              <span>{t('workDetails')}</span>
              <button type="button" className="mc-btn" onClick={() => setPreview(null)}>{t('close')}</button>
            </div>
            <div className="mc-modal-body">
              <div className="mc-lightbox-grid">
                <div className="mc-lightbox-media">
                  {(() => {
                    const m = primaryMedia(previewItem);
                    if (!m) return <span className="mc-meta">{previewItem.error?.message || statusLabel(previewItem.status)}</span>;
                    return m.video
                      ? <video src={m.url} controls autoPlay />
                      : <img src={m.url} alt={previewItem.prompt || t('workPreviewAlt')} />;
                  })()}
                </div>
                <div className="mc-stack mc-lightbox-meta">
                  <div>
                    <strong className="mc-lightbox-label">{t('promptLabel')}</strong>
                    <div className="mc-lightbox-prompt">{previewItem.prompt}</div>
                  </div>
                  <div className="mc-meta">
                    {t('lightboxModel')}: {previewItem.model || '-'} · {t('lightboxChannel')}: {channelLabel(previewItem.channelId) || '-'} · {t('lightboxStatus')}: {statusLabel(previewItem.status)}
                  </div>
                  {previewItem.error?.message ? (
                    <div className="mc-notice error">{previewItem.error.message}</div>
                  ) : null}
                  <div className="mc-lightbox-actions">
                    <button type="button" className="mc-btn primary" onClick={() => void editOne(previewItem)}>{t('editAgain')}</button>
                    {primaryMedia(previewItem) ? (
                      <button type="button" className="mc-btn" disabled={savingId === previewItem.id} onClick={() => void downloadOne(previewItem)}>
                        {savingId === previewItem.id ? t('savingFiles') : t('download')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="mc-btn"
                      onClick={() => void copyDiagnostics(previewItem)}
                    >
                      {t('copyDiag')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
