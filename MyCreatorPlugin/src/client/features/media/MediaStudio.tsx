import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { draftIssueOf, draftIssueText, emptyDraft, type MediaDraft } from '../../domain/drafts.ts';
import type { ImagePickerRole, PickedImage } from '../../domain/image-picker.ts';
import {
  capabilityOptions,
  defaultParams,
  modelById,
  modelOptionValue,
  paramsForModel,
  referenceLimits,
  resolveEnum,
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
  primaryMedia,
  removeWork,
  waterfallColumnCount,
  waterfallWidth,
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
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  onOpenSettings: () => void;
  onAiDispatch: (intent: AiDispatchIntent) => Promise<AiDispatchOutcome>;
  onOpenConversation: (sessionId: string) => void;
  say: (msg: string) => void;
  initialDrafts?: { image: MediaDraft; video: MediaDraft };
  onDraftsChange?: (next: { image: MediaDraft; video: MediaDraft }) => void;
}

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
  const [aiPending, setAiPending] = useState(false);
  const [aiSession, setAiSession] = useState<AiDispatchAdmission | null>(null);
  const [error, setError] = useState('');
  const [saveWarning, setSaveWarning] = useState('');
  const [confirmRetryId, setConfirmRetryId] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [browseSaveItem, setBrowseSaveItem] = useState<any>(null);
  const [savingId, setSavingId] = useState('');
  const [waterfallColumns, setWaterfallColumns] = useState(4);
  const [imagePickerRole, setImagePickerRole] = useState<ImagePickerRole | null>(null);

  useEffect(() => {
    onDraftsChange?.(drafts);
  }, [drafts, onDraftsChange]);

  const itemsRef = useRef(items);
  const modelsRef = useRef(models);
  const mounted = useRef(true);
  const polling = useRef(false);
  const submitting = useRef(false);
  const saveTimer = useRef<number | null>(null);
  const hiddenChat = useRef<Set<string>>(new Set(storage.loadHiddenChat?.() || []));
  const chatSignature = useRef('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const waterfallRef = useRef<HTMLDivElement>(null);

  itemsRef.current = items;
  modelsRef.current = models;

  const draft = drafts[kind];

  const patchDraft = useCallback((targetKind: 'image' | 'video', updater: Partial<MediaDraft> | ((d: MediaDraft) => Partial<MediaDraft>)) => {
    setDrafts((prev) => {
      const cur = prev[targetKind];
      const patch = typeof updater === 'function' ? updater(cur) : updater;
      return { ...prev, [targetKind]: { ...cur, ...patch } };
    });
  }, []);

  const handleAiPolish = async () => {
    if (busy || aiPending) return;
    const targetKind = kind;
    const intent: AiDispatchIntent = {
      prompt: `${t(kind === 'video' ? 'polishAskVideo' : 'polishAskImage')}\n${draft.prompt}`,
      imagePrompt: draft.prompt,
      images: collectMediaPolishImages(draft),
      finalInstruction: t('polishOutputOnly'),
      onAdmitted: (admission) => {
        if (mounted.current) setAiSession(admission);
      },
    };
    setAiPending(true);
    setAiSession(null);
    try {
      const outcome = await onAiDispatch(intent);
      if (mounted.current && outcome.status === 'completed' && outcome.text) {
        patchDraft(targetKind, { prompt: outcome.text });
      }
    } catch {
      /* Host/controller errors are surfaced by ConsoleShell. */
    } finally {
      if (mounted.current) {
        setAiPending(false);
        setAiSession(null);
      }
    }
  };

  useEffect(() => {
    setDrafts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const k of ['image', 'video'] as const) {
        const currentModel = modelById(models, k, next[k].modelId);
        if (next[k].modelId && !currentModel && models[k].length === 0) continue;
        if (!next[k].modelId || (next[k].modelId && !currentModel)) {
          if (models[k].length === 0) continue;
          const preferredId = k === 'image' ? state?.imageModel : state?.videoModel;
          const preferred = modelById(models, k, preferredId);
          const picked = preferred || models[k][0]!;
          next[k] = { ...next[k], modelId: modelOptionValue(picked), params: defaultParams(picked) };
          changed = true;
        } else if (currentModel && next[k].modelId !== modelOptionValue(currentModel)) {
          // 旧草稿保存的是裸模型 id，升级为复合键
          next[k] = { ...next[k], modelId: modelOptionValue(currentModel) };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [models, state]);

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

  const activeModel = modelById(models, kind, draft.modelId);
  const blocked = Boolean(state && !state.configured);
  const draftIssue = draftIssueText(t, draftIssueOf(draft, activeModel, kind));
  const generationLocked = busy || aiPending;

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
    if (busy || aiPending) return;
    const model = modelById(modelsRef.current, kind, draft.modelId);
    if (!model || !draft.prompt.trim()) return;
    if (draftIssue) {
      setError(draftIssue);
      return;
    }
    const references: any[] = [];
    for (const ref of draft.refs) references.push({ role: 'reference', type: 'image', url: ref.url, name: ref.name });
    if (kind === 'video') {
      if (draft.frames.first) references.push({ role: 'first_frame', type: 'image', url: draft.frames.first.url, name: draft.frames.first.name });
      if (draft.frames.last) references.push({ role: 'last_frame', type: 'image', url: draft.frames.last.url, name: draft.frames.last.name });
    }
    // 提交值必须是选项字面量：不支持的旧枚举值回落到模型支持的选项（3.10）
    const { ratios, resolutions, durations } = capabilityOptions(model, kind);
    const resolvedParams = {
      ...draft.params,
      aspectRatio: resolveEnum(ratios, draft.params.aspectRatio) || ratios[0],
      resolution: resolveEnum(resolutions, draft.params.resolution) || resolutions[0],
      duration: durations.find((d) => String(d) === String(draft.params.duration)) ?? durations[0],
    };
    await submitSnapshot(
      {
        kind,
        channelId: model.channelId,
        model: model.id,
        prompt: draft.prompt.trim(),
        params: paramsForModel(model, resolvedParams),
        references,
      },
      undefined,
      kind === 'image' ? draft.imageCount : 1,
    );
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
      const frame = { url: first.url, name: first.name };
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
    onKindChange(targetKind);
    const restored = modelById(modelsRef.current, targetKind, item.channelId ? `${item.channelId}::${item.model}` : item.model);
    patchDraft(targetKind, {
      prompt: item.prompt || '',
      ...(restored ? { modelId: modelOptionValue(restored), params: defaultParams(restored) } : {}),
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

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (!matchesKind(item)) return false;
        if (statusFilter === 'succeeded' && item.status !== 'succeeded') return false;
        if (statusFilter === 'pending' && !isPending(item)) return false;
        if (statusFilter === 'failed' && item.status !== 'failed' && item.status !== 'submission_unknown') return false;
        if (!q) return true;
        return `${item.prompt || ''} ${item.model || ''} ${item.channelId || ''}`.toLowerCase().includes(q);
      })
      // 网格按创建时间倒序：左→右、上→下与时间一致（V6）
      .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  }, [items, searchQuery, statusFilter, kind]);

  const waterfallItems = useMemo(() => {
    const columns = Array.from({ length: waterfallColumns }, () => [] as any[]);
    filteredItems.forEach((item, index) => {
      columns[index % waterfallColumns]!.push(item);
    });
    return columns;
  }, [filteredItems, waterfallColumns]);

  const limits = referenceLimits(activeModel, kind);
  const { ratios, resolutions, durations } = capabilityOptions(activeModel, kind);
  const hasWorks = items.some(matchesKind);
  const noModels = (models[kind] || []).length === 0;
  const previewItem = preview ? items.find((i) => i.id === preview.id) || preview : null;
  const pickerExistingUrls = imagePickerRole === 'reference'
    ? draft.refs.map((ref) => ref.url)
    : imagePickerRole === 'first' && draft.frames.first
      ? [draft.frames.first.url]
      : imagePickerRole === 'last' && draft.frames.last
        ? [draft.frames.last.url]
        : [];
  const pickerRemaining = imagePickerRole === 'reference'
    ? Math.max(0, limits.maxRefs - draft.refs.length)
    : 1;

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
    label: r.toLowerCase() === 'adaptive' ? t('ratioAdaptive') : r,
    icon: <RatioBoxIcon ratio={r} />,
  }));

  const resolutionOptions: SelectOption[] = resolutions.map((r) => ({ value: r, label: r }));
  const countOptions: SelectOption[] = [1, 2, 4].map((n) => ({ value: String(n), label: `${n} ${t('countUnit')}` }));
  const durationOptions: SelectOption[] = durations.map((sec) => ({ value: String(sec), label: `${sec}${t('durationUnit')}` }));

  const selectedRatio = resolveEnum(ratios, draft.params.aspectRatio) || ratios[0] || '16:9';
  const selectedResolution = resolveEnum(resolutions, draft.params.resolution) || resolutions[0] || (kind === 'video' ? '768P' : '2K');
  const selectedDuration = String(
    durations.find((d) => String(d) === String(draft.params.duration)) ?? durations[0] ?? 6,
  );

  return (
    <div className="mc-wrap">
      <section className={`mc-hero${hasWorks ? ' compact' : ''}`}>
        <h1>{t('greeting')}</h1>
        <p>{t('greetingSubtitle')}</p>
      </section>

      <section className="mc-composer">
        <div className="mc-composer-top">
          <div className="mc-ref-strip">
            {kind === 'video' && limits.supportsFrames ? (
              <>
                {draft.frames.first ? (
                  <div className="mc-ref-slot filled" data-slot-role="first">
                    <button
                      type="button"
                      className="mc-ref-replace"
                      aria-label={t('replaceFirstFrame')}
                      title={t('replaceFirstFrame')}
                      onClick={() => setImagePickerRole('first')}
                    >
                      <img src={draft.frames.first.url} alt="" />
                    </button>
                    <button
                      type="button"
                      className="mc-ref-remove"
                      aria-label={t('removeFirstFrame')}
                      title={t('removeFirstFrame')}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        patchDraft('video', (d) => ({ frames: { ...d.frames, first: null } }));
                      }}
                    >×</button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mc-ref-slot mc-ref-add"
                    data-slot-role="first"
                    onClick={() => setImagePickerRole('first')}
                  >
                    <span>+ {t('firstFrame')}</span>
                  </button>
                )}
                {draft.frames.last ? (
                  <div className="mc-ref-slot filled" data-slot-role="last">
                    <button
                      type="button"
                      className="mc-ref-replace"
                      aria-label={t('replaceLastFrame')}
                      title={t('replaceLastFrame')}
                      onClick={() => setImagePickerRole('last')}
                    >
                      <img src={draft.frames.last.url} alt="" />
                    </button>
                    <button
                      type="button"
                      className="mc-ref-remove"
                      aria-label={t('removeLastFrame')}
                      title={t('removeLastFrame')}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        patchDraft('video', (d) => ({ frames: { ...d.frames, last: null } }));
                      }}
                    >×</button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mc-ref-slot mc-ref-add"
                    data-slot-role="last"
                    onClick={() => setImagePickerRole('last')}
                  >
                    <span>+ {t('lastFrame')}</span>
                  </button>
                )}
              </>
            ) : null}

            {draft.refs.map((ref, idx) => (
              <div key={`${ref.url.slice(0, 48)}-${idx}`} className="mc-ref-slot filled" data-slot-role="reference">
                <img src={ref.url} alt={ref.name} />
                <button
                  type="button"
                  className="mc-ref-remove"
                  aria-label={`${t('removeReference')} ${idx + 1}`}
                  title={t('removeReference')}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    patchDraft(kind, (d) => ({ refs: d.refs.filter((_, i) => i !== idx) }));
                  }}
                >×</button>
              </div>
            ))}

            {limits.maxRefs > 0 && draft.refs.length < limits.maxRefs ? (
              <button
                type="button"
                className="mc-ref-slot mc-ref-add"
                data-slot-role="reference"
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
              readOnly={aiPending}
              aria-busy={aiPending}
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

        <div className="mc-composer-bar">
          <JimengSelect
            label={t('typeLabel')}
            hideLabel
            value={kind}
            options={typeOptions}
            width={220}
            onChange={(val) => onKindChange(val === 'video' ? 'video' : 'image')}
            ariaLabel={t('typeLabel')}
          />

          {noModels ? (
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
              hideLabel
              value={draft.modelId || ''}
              options={modelOptions}
              searchable
              collapsibleGroups
              searchPlaceholder={t('searchModels')}
              emptyText={t('noMatchingModels')}
              width={260}
              onChange={(id) => {
                const picked = modelById(models, kind, id);
                patchDraft(kind, { modelId: id, params: defaultParams(picked) });
              }}
              ariaLabel={t('modelLabel')}
            />
          )}

          <JimengSelect
            label={t('ratioLabel')}
            hideLabel
            value={selectedRatio}
            options={ratioOptions}
            width={150}
            icon={<RatioBoxIcon ratio={selectedRatio} />}
            onChange={(val) => patchDraft(kind, { params: { ...draft.params, aspectRatio: val } })}
            ariaLabel={t('ratioLabel')}
          />

          <JimengSelect
            label={t('qualityLabel')}
            hideLabel
            value={selectedResolution}
            options={resolutionOptions}
            width={130}
            onChange={(val) => patchDraft(kind, { params: { ...draft.params, resolution: val } })}
            ariaLabel={t('qualityLabel')}
          />

          {kind === 'image' ? (
            <JimengSelect
              label={t('countLabel')}
              hideLabel
              value={String(draft.imageCount)}
              options={countOptions}
              width={120}
              onChange={(val) => patchDraft('image', { imageCount: Number(val) || 1 })}
              ariaLabel={t('countLabel')}
            />
          ) : (
            <>
              <JimengSelect
                label={t('durationLabel')}
                hideLabel
                value={selectedDuration}
                options={durationOptions}
                width={120}
                onChange={(val) => patchDraft('video', { params: { ...draft.params, duration: Number(val) || 6 } })}
                ariaLabel={t('durationLabel')}
              />
              {activeModel?.parameters?.generate_audio !== undefined ? (
                <button
                  type="button"
                  className={`mc-btn${draft.params.generateAudio ? ' active' : ''}`}
                  onClick={() => patchDraft('video', { params: { ...draft.params, generateAudio: !draft.params.generateAudio } })}
                >
                  {draft.params.generateAudio ? t('audioOn') : t('audioOff')}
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
            disabled={generationLocked || Boolean(draftIssue) || !draft.prompt.trim()}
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
          <button type="button" className="mc-quick-card" onClick={() => { onKindChange('image'); textareaRef.current?.focus(); }}>
            <span className="mc-quick-title">{t('cardImageToImage')}</span>
            <span className="mc-quick-desc">{t('cardImageToImageDesc')}</span>
          </button>
          <button type="button" className="mc-quick-card" onClick={() => { onKindChange('video'); textareaRef.current?.focus(); }}>
            <span className="mc-quick-title">{t('cardTextToVideo')}</span>
            <span className="mc-quick-desc">{t('cardTextToVideoDesc')}</span>
          </button>
          <button type="button" className="mc-quick-card" onClick={() => { onKindChange('video'); textareaRef.current?.focus(); }}>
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
              onClick={() => commitWorks((cur) => cur.filter((it) => !matchesKind(it) || isPending(it)))}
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
            style={{
              gridTemplateColumns: `repeat(${waterfallColumns}, minmax(0, 1fr))`,
              width: `${waterfallWidth(waterfallColumns)}px`,
            }}
          >
            {waterfallItems.map((column, columnIndex) => (
              <div className="mc-waterfall-column" key={columnIndex}>
                {column.map((item) => {
              const media = primaryMedia(item);
              return (
                <article key={item.id} className="mc-tile">
                  <div className={`mc-tile-media${media ? '' : ' empty'}`} onClick={() => setPreview(item)}>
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
                    ) : isPending(item) ? (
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
                        {item.error?.message || item.status}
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
                      <span>{item.channelId || ''}</span>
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
                        onClick={() => {
                          if (item.source === 'chat' && item.submissionId) {
                            hiddenChat.current.add(item.submissionId);
                            storage.saveHiddenChat?.([...hiddenChat.current]);
                          }
                          commitWorks((cur) => removeWork(cur, item));
                        }}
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
          remaining={pickerRemaining}
          onConfirm={applyImagePicker}
          onCancel={() => setImagePickerRole(null)}
        />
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
                    if (!m) return <span className="mc-meta">{previewItem.error?.message || previewItem.status}</span>;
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
                    {t('lightboxModel')}: {previewItem.model || '-'} · {t('lightboxChannel')}: {previewItem.channelId || '-'} · {t('lightboxStatus')}: {previewItem.status}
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
                      onClick={() => {
                        navigator.clipboard?.writeText(diagnosticsOf(previewItem)).catch(() => {});
                        say(t('diagCopied'));
                      }}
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
