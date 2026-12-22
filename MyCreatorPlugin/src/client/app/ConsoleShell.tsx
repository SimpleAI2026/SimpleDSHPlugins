import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ModelSpec } from '../domain/model-capabilities.ts';
import type { NovelTemplateOption } from '../../shared/novel-template.ts';
import { emptyDraft, type MediaDraft } from '../domain/drafts.ts';
import { createLocalImagePool } from '../domain/image-picker.ts';
import { emptyMediaPreferences, mergeMediaPreference, normalizeMediaPreferences, type MediaPreferencePatch } from '../../shared/media-preferences.ts';
import { composeAiDispatchPrompt, createDispatchRequestId, NEW_SESSION_TARGET, type AiDispatchIntent, type AiDispatchOutcome } from '../domain/ai-dispatch.ts';
import type { Appearance } from '../storage/works-storage.ts';
import { SessionDispatchDialog } from '../features/ai/SessionDispatchDialog.tsx';
import { SettingsDialog } from '../features/channels/SettingsDialog.tsx';
import { GameWorkbench } from '../features/game/GameWorkbench.tsx';
import { InspirationView, type InspirationMediaType } from '../features/inspiration/InspirationView.tsx';
import { MediaStudio } from '../features/media/MediaStudio.tsx';
import { NovelLibrary, type NovelWorkCard } from '../features/narrative/NovelLibrary.tsx';
import { NovelTemplateLaunch } from '../features/narrative/NovelTemplateLaunch.tsx';
import { NovelWorkbench } from '../features/narrative/NovelWorkbench.tsx';
import consoleCss from '../styles/style.css';
import { CREATOR_MODES, DEFAULT_MODE_VISIBILITY, normalizeModeVisibility, resolveVisibleMode, type CreatorMode, type ModeVisibility } from '../types.ts';
import { ModeIcon } from '../ui/Icons.tsx';
import { JimengSelect } from '../ui/JimengSelect.tsx';
import { useConsoleTheme } from './useConsoleTheme.ts';

export interface ConsoleBridge {
  t: (key: string) => string;
  getIdeas: () => string[];
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  isLayoutAvailable: () => boolean;
  returnToChat: () => boolean;
  openSession: (sessionId: string) => 'opened' | 'fallback' | 'unavailable';
  subscribeCommand: (listener: (cmd: { mode?: CreatorMode; workspace?: string }) => void) => () => void;
  reportActiveState: (mode: CreatorMode, workspace: string, sessionId: string) => void;
  getThemeService?: () => any;
}

type NovelPage = { kind: 'work'; work: NovelWorkCard } | { kind: 'template'; template: NovelTemplateOption };

export function createConsoleShell(bridge: ConsoleBridge) {
  function MyCreatorWorkbench(props: any) {
    const rootRef = useRef<HTMLDivElement>(null);
    const [layoutSize, setLayoutSize] = useState<'compact' | 'narrow' | 'medium' | 'wide'>('wide');
    // 工作台挂载优先用交接快照恢复（5.1）
    const handoff = useMemo(() => bridge.storage.loadHandoff?.() || null, [bridge.storage]);
    const [modeVisibility, setModeVisibility] = useState<ModeVisibility>(() => normalizeModeVisibility(
      bridge.storage.loadModeVisibility?.() || DEFAULT_MODE_VISIBILITY,
    ));
    const [mode, setMode] = useState<CreatorMode>(() => resolveVisibleMode(
      handoff?.mode || bridge.storage.loadMode?.(),
      modeVisibility,
    ));
    const initialWorkspace = () => (handoff?.mode === 'novel' ? '' : handoff?.workspace) || bridge.storage.loadWorkspace?.() || '';
    const [workspace, setWorkspace] = useState<string>(initialWorkspace);
    const [workspaceInput, setWorkspaceInput] = useState<string>(initialWorkspace);
    const [workspaceRevision, setWorkspaceRevision] = useState(0);
    const [novelPage, setNovelPage] = useState<NovelPage | null>(null);
    const novelWork = novelPage?.kind === 'work' ? novelPage.work : null;
    const [focusNovelLibrary, setFocusNovelLibrary] = useState(false);
    const novelDetailHeading = useRef<HTMLHeadingElement>(null);
    const novelHandoffAbort = useRef<AbortController | null>(null);
    const pendingNovelHandoff = useRef<string | null | undefined>(undefined);
    const [state, setState] = useState<any>(null);
    const [models, setModels] = useState<{ image: ModelSpec[]; video: ModelSpec[] }>({ image: [], video: [] });
    const [catalogStatus, setCatalogStatus] = useState<{ image: 'loading' | 'ready' | 'failed'; video: 'loading' | 'ready' | 'failed' }>({ image: 'loading', video: 'loading' });
    const [preferences, setPreferences] = useState(emptyMediaPreferences);
    const [preferencesReady, setPreferencesReady] = useState(false);
    const [preferencesError, setPreferencesError] = useState(false);
    const preferenceWrites = useRef<Promise<void>>(Promise.resolve());
    const pendingPreferencePatches = useRef<MediaPreferencePatch[]>([]);
    const [localImages] = useState(createLocalImagePool);
    const mediaDraftsRef = useRef<{ image: MediaDraft; video: MediaDraft } | null>(null);
    if (mediaDraftsRef.current === null) {
      mediaDraftsRef.current = { image: emptyDraft(), video: emptyDraft() };
    }
    const syncMediaDrafts = useCallback((next: { image: MediaDraft; video: MediaDraft }) => {
      mediaDraftsRef.current = next;
    }, []);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [handoffSessionId, setHandoffSessionId] = useState<string>(() => handoff?.sessionId || '');
    const [dispatchIntent, setDispatchIntent] = useState<AiDispatchIntent | null>(null);
    const [dispatchTarget, setDispatchTarget] = useState('');
    const [dispatchBusy, setDispatchBusy] = useState(false);
    const [dispatchError, setDispatchError] = useState('');
    const [dispatchSuccess, setDispatchSuccess] = useState<{ sessionId: string; label: string } | null>(null);
    const [dispatchIncomplete, setDispatchIncomplete] = useState<{ sessionId: string; label: string; reason: string } | null>(null);
    const [novelPickerOpen, setNovelPickerOpen] = useState(false);
    const [novelPickerRequested, setNovelPickerRequested] = useState('');
    const [novelPickerBusy, setNovelPickerBusy] = useState(false);
    const [novelPickerError, setNovelPickerError] = useState('');
    const [novelPickerPurpose, setNovelPickerPurpose] = useState<'generate' | 'choose' | undefined>();
    const [novelPickerIds, setNovelPickerIds] = useState<string[]>([]);
    const novelPickerAbort = useRef<AbortController | null>(null);
    const [toast, setToast] = useState('');
    const [layoutWarning, setLayoutWarning] = useState('');
    const toastTimer = useRef<number | null>(null);
    const mounted = useRef(true);
    const wsInputRef = useRef<HTMLInputElement>(null);
    const guardRef = useRef<((reason: string) => boolean | Promise<boolean>) | null>(null);
    const dispatchAbortRef = useRef<AbortController | null>(null);
    const dispatchAttemptRef = useRef(0);
    const dispatchInFlightRef = useRef(false);
    const dispatchResolveRef = useRef<((outcome: AiDispatchOutcome) => void) | null>(null);
    const preparedImagePathsRef = useRef<string[] | null>(null);
    const createdSessionRef = useRef('');
    const dispatchRequestIdRef = useRef('');
    const novelPickerResolveRef = useRef<((sessionId: string | null) => void) | null>(null);

    const themeBridge = useMemo(() => ({
      loadAppearance: () => bridge.storage.loadAppearance?.() ?? 'auto',
      saveAppearance: (next: Appearance) => bridge.storage.saveAppearance?.(next),
      getThemeService: bridge.getThemeService,
    }), [bridge]);
    const theme = useConsoleTheme(themeBridge);
    const visibleModes = useMemo(() => CREATOR_MODES.filter((item) => (
      item.id === 'image' || item.id === 'video' || item.id === 'inspiration' || modeVisibility[item.id]
    )), [modeVisibility]);

    const wsSnapshot = typeof props?.useWorkspaces === 'function' ? props.useWorkspaces((s: any) => s) : null;
    const sessSnapshot = typeof props?.useSessions === 'function' ? props.useSessions((s: any) => s) : null;

    const workspaceChoices = useMemo<Array<{ path: string; name: string }>>(() => {
      const items = Array.isArray(wsSnapshot?.items) ? wsSnapshot.items : [];
      return items
        .map((w: any) => ({
          path: w?.cwd || w?.path || w?.root || '',
          name: w?.name || (w?.cwd || w?.path || '').split(/[\\/]/).pop() || '',
        }))
        .filter((w: any) => w.path);
    }, [wsSnapshot]);

    const workspaceOptions = useMemo(
      () => workspaceChoices.map((w) => ({ value: w.path, label: w.name, description: w.path })),
      [workspaceChoices],
    );

    const sessionList = useMemo<Array<{ id: string; title?: string; cwd?: string }>>(() => {
      const byId = sessSnapshot?.byId && typeof sessSnapshot.byId === 'object' ? sessSnapshot.byId : {};
      return Object.values(byId).map((s: any) => ({
        id: String(s?.id || ''),
        title: s?.title || s?.name,
        cwd: s?.cwd || s?.workingDirectory,
      })).filter((s) => s.id);
    }, [sessSnapshot]);

    const say = useCallback((message: string) => {
      if (!mounted.current) return;
      setToast(message);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(''), 4200);
    }, []);

    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
        localImages.clear();
        dispatchAttemptRef.current += 1;
        const resolve = dispatchResolveRef.current;
        dispatchResolveRef.current = null;
        resolve?.({ status: 'cancelled' });
        dispatchAbortRef.current?.abort();
        dispatchAbortRef.current = null;
        dispatchInFlightRef.current = false;
        const pendingPicker = novelPickerResolveRef.current;
        novelPickerResolveRef.current = null;
        novelPickerAbort.current?.abort();
        novelHandoffAbort.current?.abort();
        pendingPicker?.(null);
        if (toastTimer.current) window.clearTimeout(toastTimer.current);
      };
    }, [localImages]);

    useEffect(() => {
      const controller = new AbortController();
      void bridge.call('media_preferences', undefined, controller.signal).then((result) => {
        if (!controller.signal.aborted) setPreferences(normalizeMediaPreferences(result.preferences));
      }).catch(() => {
        if (!controller.signal.aborted) setPreferencesError(true);
      }).finally(() => {
        if (!controller.signal.aborted) setPreferencesReady(true);
      });
      return () => controller.abort();
    }, []);

    const saveMediaPreference = useCallback((patch: MediaPreferencePatch) => {
      setPreferences((current) => mergeMediaPreference(current, patch));
      pendingPreferencePatches.current.push(patch);
      preferenceWrites.current = preferenceWrites.current.then(async () => {
        while (pendingPreferencePatches.current.length) {
          const pending = pendingPreferencePatches.current[0]!;
          try {
            await bridge.call('media_preferences_write', pending as unknown as Record<string, unknown>);
            pendingPreferencePatches.current.shift();
          } catch (cause: any) {
            if (mounted.current) setPreferencesError(true);
            // A bad schema value will not be fixed by replay; a transport/storage failure can be.
            if (cause?.code !== 'media_preferences_invalid') return;
            pendingPreferencePatches.current.shift();
            return;
          }
        }
        if (mounted.current) setPreferencesError(false);
      });
    }, []);

    useEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const update = (w: number) => setLayoutSize(w < 500 ? 'compact' : w < 780 ? 'narrow' : w < 1140 ? 'medium' : 'wide');
      update(el.getBoundingClientRect().width || window.innerWidth);
      if (typeof window.ResizeObserver === 'function') {
        const obs = new window.ResizeObserver((entries) => {
          const w = entries[0]?.contentRect?.width;
          if (w) update(w);
        });
        obs.observe(el);
        return () => obs.disconnect();
      }
      return undefined;
    }, []);

    // 代次守卫：只有最新一次目录加载可以写状态；切工作区不再全量重载（A12）
    const catalogGen = useRef(0);
    const workspaceRef = useRef(workspace);
    workspaceRef.current = workspace;

    const loadCatalog = useCallback(async () => {
      const gen = ++catalogGen.current;
      setCatalogStatus({ image: 'loading', video: 'loading' });
      try {
        const res = await bridge.call('state');
        if (!mounted.current || gen !== catalogGen.current) return;
        setState(res);
        if (!workspaceRef.current && res.defaultWorkspace) {
          setWorkspace(res.defaultWorkspace);
          setWorkspaceInput(res.defaultWorkspace);
        }
        if (!res.configured) {
          setModels({ image: [], video: [] });
          setCatalogStatus({ image: 'ready', video: 'ready' });
          return;
        }
        await Promise.all((['image', 'video'] as const).map(async (category) => {
          try {
            const result = await bridge.call('models', { category });
            if (!Array.isArray(result.models)) throw new Error('Invalid model catalogue');
            if (!mounted.current || gen !== catalogGen.current) return;
            setModels((current) => ({ ...current, [category]: result.models }));
            setCatalogStatus((current) => ({ ...current, [category]: 'ready' }));
          } catch {
            if (mounted.current && gen === catalogGen.current) setCatalogStatus((current) => ({ ...current, [category]: 'failed' }));
          }
        }));
      } catch (err: any) {
        if (!mounted.current || gen !== catalogGen.current) return;
        setCatalogStatus({ image: 'failed', video: 'failed' });
        say(err?.message || bridge.t('hostStateFailed'));
      }
    }, [say]);

    useEffect(() => { void loadCatalog(); }, [loadCatalog]);

    useEffect(() => {
      if (!workspace && workspaceChoices.length > 0) {
        setWorkspace(workspaceChoices[0]!.path);
        setWorkspaceInput(workspaceChoices[0]!.path);
      }
    }, [workspace, workspaceChoices]);

    const handleModeVisibilityChange = useCallback((next: ModeVisibility) => {
      const normalized = normalizeModeVisibility(next);
      bridge.storage.saveModeVisibility?.(normalized);
      setModeVisibility(normalized);
    }, []);

    useEffect(() => {
      setMode((current) => resolveVisibleMode(current, modeVisibility));
    }, [modeVisibility]);

    useEffect(() => {
      bridge.storage.saveMode?.(mode);
      bridge.storage.saveWorkspace?.(workspace);
      bridge.reportActiveState(mode, mode === 'novel' ? '' : workspace, handoffSessionId);
    }, [mode, workspace, handoffSessionId]);

    useEffect(() => {
      if (mode !== 'novel') return;
      if (pendingNovelHandoff.current === undefined) pendingNovelHandoff.current = bridge.storage.takeNovelHandoff?.() || null;
      const novelId = pendingNovelHandoff.current;
      if (!novelId) return;
      const controller = new AbortController();
      novelHandoffAbort.current = controller;
      void bridge.call('novel_library_list', undefined, controller.signal).then(({ works }) => {
        if (!controller.signal.aborted && Array.isArray(works)) {
          pendingNovelHandoff.current = null;
          const work = works.find((item) => item.novelId === novelId && item.available);
          if (work) setNovelPage((current) => current || { kind: 'work', work });
        }
      }).catch(() => { /* The library shows its own retryable status. */ });
      return () => controller.abort();
    }, [mode]);

    useLayoutEffect(() => {
      if (mode === 'novel' && novelPage) novelDetailHeading.current?.focus({ preventScroll: true });
    }, [mode, novelPage]);

    const openTemplateWork = useCallback((work: NovelWorkCard) => {
      setNovelPage((current) => current?.kind === 'template' && current.template.id === work.templateId ? { kind: 'work', work } : current);
    }, []);

    /** 离开前确认：工作台登记守卫后，切模式/切工作区/关闭工作台都要先放行（P2） */
    const attemptSwitch = useCallback((reason: string, apply: () => void) => {
      const guard = guardRef.current;
      if (!guard) {
        apply();
        return;
      }
      const result = guard(reason);
      if (result === true) {
        apply();
        return;
      }
      if (result === false) return;
      void result.then((ok) => { if (ok) apply(); });
    }, []);

    const handleUsePrompt = useCallback((prompt: string, mediaType: InspirationMediaType) => {
      const current = mediaDraftsRef.current!;
      mediaDraftsRef.current = {
        ...current,
        [mediaType]: { ...current[mediaType], prompt },
      };
      attemptSwitch('mode', () => setMode(mediaType));
    }, [attemptSwitch]);

    const applyWorkspace = useCallback((rawPath: string) => {
      const next = rawPath.trim();
      if (!next) {
        setLayoutWarning(bridge.t('workspacePathRequired'));
        wsInputRef.current?.focus();
        return;
      }
      attemptSwitch('workspace', () => {
        if (next !== workspaceRef.current) {
          localImages.clear();
          const current = mediaDraftsRef.current!;
          mediaDraftsRef.current = {
            image: { ...current.image, refs: [], frames: { first: null, last: null } },
            video: { ...current.video, refs: [], frames: { first: null, last: null } },
          };
        }
        setWorkspace(next);
        setWorkspaceInput(next);
        setWorkspaceRevision((revision) => revision + 1);
        setLayoutWarning('');
        say(`${bridge.t('workspaceSwitched')}: ${next}`);
      });
    }, [attemptSwitch, localImages, say]);

    const registerGuard = useCallback((guard: ((reason: string) => boolean | Promise<boolean>) | null) => {
      guardRef.current = guard;
    }, []);

    const handlePickWorkspace = useCallback(() => {
      setWorkspaceInput('');
      wsInputRef.current?.focus();
    }, []);

    useEffect(() => {
      return bridge.subscribeCommand((cmd) => {
        if (cmd.mode && CREATOR_MODES.some((m) => m.id === cmd.mode)) {
          const nextMode = resolveVisibleMode(cmd.mode, modeVisibility);
          attemptSwitch('mode', () => {
            novelHandoffAbort.current?.abort();
            if (cmd.mode === 'novel') {
              pendingNovelHandoff.current = null;
              bridge.storage.takeNovelHandoff?.();
            }
            setNovelPage(null);
            setMode(nextMode);
          });
        }
        if (cmd.workspace && cmd.mode !== 'novel' && (cmd.mode || mode !== 'novel')) applyWorkspace(cmd.workspace);
      });
    }, [applyWorkspace, attemptSwitch, mode, modeVisibility]);

    const handleReturnToChat = () => attemptSwitch('close', () => {
      const persisted = bridge.storage.saveHandoff?.({ mode, workspace: mode === 'novel' ? '' : workspace, sessionId: handoffSessionId }) !== false;
      const left = bridge.returnToChat();
      if (!left) {
        setLayoutWarning(bridge.t('layoutUnavailable'));
        return;
      }
      const target = sessionList.find((s) => (s.cwd || '') === workspace && workspace) || null;
      if (!persisted) {
        setLayoutWarning(bridge.t('handoffSaveFailed'));
      } else if (!target) {
        setLayoutWarning(bridge.t('returnNoSession'));
      } else {
        setLayoutWarning(bridge.t('returnSelectManual'));
      }
    });

    const settleDispatch = useCallback((outcome: AiDispatchOutcome) => {
      const resolve = dispatchResolveRef.current;
      dispatchResolveRef.current = null;
      dispatchAbortRef.current = null;
      dispatchInFlightRef.current = false;
      preparedImagePathsRef.current = null;
      createdSessionRef.current = '';
      dispatchRequestIdRef.current = '';
      resolve?.(outcome);
    }, []);

    const openAiDispatch = useCallback((intent: AiDispatchIntent) => {
      if (dispatchResolveRef.current) {
        say(bridge.t('aiDispatchBusy'));
        return Promise.resolve({ status: 'busy' } as AiDispatchOutcome);
      }
      dispatchAttemptRef.current += 1;
      dispatchAbortRef.current?.abort();
      dispatchAbortRef.current = null;
      dispatchInFlightRef.current = false;
      preparedImagePathsRef.current = null;
      createdSessionRef.current = '';
      dispatchRequestIdRef.current = '';
      const pending = new Promise<AiDispatchOutcome>((resolve) => {
        dispatchResolveRef.current = resolve;
      });
      setDispatchIntent(intent);
      setDispatchTarget('');
      setDispatchBusy(false);
      setDispatchError('');
      setDispatchSuccess(null);
      setDispatchIncomplete(null);
      return pending;
    }, [bridge, say]);

    const selectDispatchTarget = useCallback((value: string) => {
      if (dispatchInFlightRef.current) return;
      setDispatchTarget(value);
      setDispatchError('');
    }, []);

    const cancelAiDispatch = useCallback(() => {
      if (!dispatchIntent) return;
      dispatchAttemptRef.current += 1;
      dispatchAbortRef.current?.abort();
      const message = dispatchIntent?.cancelMessage || bridge.t('aiDispatchCancelled');
      setDispatchIntent(null);
      setDispatchTarget('');
      setDispatchBusy(false);
      setDispatchError('');
      setDispatchIncomplete(null);
      say(message);
      settleDispatch({ status: 'cancelled' });
    }, [bridge, dispatchIntent, say, settleDispatch]);

    const confirmAiDispatch = useCallback(async () => {
      if (!dispatchIntent || !dispatchTarget || dispatchInFlightRef.current) return;
      const intent = dispatchIntent;
      const target = dispatchTarget;
      const controller = new AbortController();
      const attempt = ++dispatchAttemptRef.current;
      dispatchAbortRef.current = controller;
      dispatchInFlightRef.current = true;
      setDispatchBusy(true);
      setDispatchError('');
      let admitted = false;
      let sessionId = '';
      let requestId = '';
      let beforeSeq: number | null = null;
      let label = '';
      try {
        let paths = preparedImagePathsRef.current;
        if (intent.images && intent.images.length > 0 && paths === null) {
          const prepared = await bridge.call(
            'session_prepare_images',
            { workspace: workspaceRef.current || undefined, images: intent.images },
            controller.signal,
          );
          if (attempt !== dispatchAttemptRef.current) return;
          const nextPaths = Array.isArray(prepared?.images)
            ? prepared.images
              .map((image: any) => (typeof image?.path === 'string' ? image.path : ''))
              .filter(Boolean)
            : [];
          if (nextPaths.length !== intent.images.length) throw new Error(bridge.t('aiDispatchFailed'));
          preparedImagePathsRef.current = nextPaths;
          paths = nextPaths;
        }

        sessionId = target === NEW_SESSION_TARGET ? createdSessionRef.current : target;
        if (target === NEW_SESSION_TARGET && !sessionId) {
          const created = await bridge.call(
            'session_create',
            { workspace: workspaceRef.current || undefined },
            controller.signal,
          );
          if (attempt !== dispatchAttemptRef.current) return;
          sessionId = typeof created?.sessionId === 'string' ? created.sessionId.trim() : '';
          if (!sessionId) throw new Error(bridge.t('aiDispatchFailed'));
          createdSessionRef.current = sessionId;
        }

        if (!dispatchRequestIdRef.current) dispatchRequestIdRef.current = createDispatchRequestId();
        requestId = dispatchRequestIdRef.current;
        const prompt = composeAiDispatchPrompt(intent, paths ?? []);
        const result = await bridge.call(
          'session_prompt',
          { sessionId, prompt, requestId },
          controller.signal,
        );
        if (attempt !== dispatchAttemptRef.current) return;
        if (result?.accepted !== true) throw new Error(bridge.t('aiDispatchFailed'));
        const seq = result?.beforeSeq;
        if (!Number.isSafeInteger(seq)) throw new Error(bridge.t('aiDispatchFailed'));
        beforeSeq = seq;
        admitted = true;

        label = sessionList.find((session) => session.id === sessionId)?.title || sessionId.slice(0, 12);
        try {
          intent.onAdmitted?.({ sessionId, requestId, label });
        } catch {
          /* 发起组件的遮罩更新失败不应中断已经受理的等待。 */
        }
        setHandoffSessionId(sessionId);
        setDispatchIntent(null);
        setDispatchTarget('');
        setDispatchBusy(false);
        setDispatchError('');
        setDispatchSuccess(null);
        setDispatchIncomplete(null);

        const waited = await bridge.call(
          'session_wait',
          { sessionId, afterSeq: beforeSeq },
          controller.signal,
        );
        if (attempt !== dispatchAttemptRef.current) return;
        if (waited?.completed === true) {
          const text = typeof waited?.text === 'string' ? waited.text.trim() : '';
          if (text) {
            setDispatchSuccess({ sessionId, label });
            settleDispatch({ status: 'completed', sessionId, requestId, text });
            return;
          }
          setDispatchIncomplete({ sessionId, label, reason: 'empty' });
          settleDispatch({ status: 'incomplete', sessionId, requestId, reason: 'empty' });
          return;
        }
        const reason = typeof waited?.reason === 'string' && waited.reason ? waited.reason : 'incomplete';
        setDispatchIncomplete({ sessionId, label, reason });
        settleDispatch({ status: 'incomplete', sessionId, requestId, reason });
      } catch (error: any) {
        if (attempt !== dispatchAttemptRef.current) return;
        if (!admitted) {
          dispatchAbortRef.current = null;
          dispatchInFlightRef.current = false;
          setDispatchBusy(false);
          if (!controller.signal.aborted) {
            setDispatchError(error?.message || bridge.t('aiDispatchFailed'));
          }
          return;
        }
        setDispatchIncomplete({ sessionId, label, reason: 'error' });
        settleDispatch({ status: 'incomplete', sessionId, requestId, reason: 'error', message: error?.message });
      }
    }, [bridge, dispatchIntent, dispatchTarget, sessionList, settleDispatch]);

    const handleOpenConversation = useCallback((sessionId: string) => {
      const status = bridge.openSession(sessionId);
      if (status === 'opened') return;
      const key = status === 'fallback' ? 'aiDispatchOpenFallback' : 'aiDispatchOpenUnavailable';
      setLayoutWarning(`${bridge.t(key)} ${sessionId}`);
    }, [bridge]);

    const handleNovelConversation = (sessionId: string) => attemptSwitch('close', () => {
      if (novelWork) {
        bridge.storage.saveHandoff?.({ mode: 'novel', workspace: '', sessionId });
        bridge.storage.saveNovelHandoff?.(novelWork.novelId);
      }
      handleOpenConversation(sessionId);
    });

    const pickNovelSession = useCallback((purpose?: 'generate' | 'choose') => {
      if (!novelWork) return Promise.resolve(null);
      if (novelPickerResolveRef.current || novelPickerAbort.current) {
        say(bridge.t('aiDispatchBusy'));
        return Promise.resolve(null);
      }
      const controller = new AbortController();
      novelPickerAbort.current = controller;
      return bridge.call('novel_session_choices', { novelId: novelWork.novelId }, controller.signal).then(({ sessionIds }) => {
        if (controller.signal.aborted) return null;
        setNovelPickerIds(Array.isArray(sessionIds) ? sessionIds.filter((id): id is string => typeof id === 'string') : []);
        return new Promise<string | null>((resolve) => {
          novelPickerResolveRef.current = resolve;
          setNovelPickerPurpose(purpose);
          setNovelPickerRequested('');
          setNovelPickerBusy(false);
          setNovelPickerError('');
          setNovelPickerOpen(true);
        });
      }, (error) => {
        if (!controller.signal.aborted) say(error?.message || bridge.t('aiDispatchFailed'));
        return null;
      }).finally(() => {
        if (novelPickerAbort.current === controller) novelPickerAbort.current = null;
      });
    }, [novelWork, say]);

    const cancelNovelSession = useCallback(() => {
      novelPickerAbort.current?.abort();
      novelPickerAbort.current = null;
      const resolve = novelPickerResolveRef.current;
      novelPickerResolveRef.current = null;
      setNovelPickerOpen(false);
      setNovelPickerRequested('');
      setNovelPickerBusy(false);
      setNovelPickerError('');
      resolve?.(null);
    }, []);

    useEffect(() => {
      if (mode !== 'novel' || !novelWork) cancelNovelSession();
    }, [mode, novelWork, cancelNovelSession]);

    const confirmNovelSession = useCallback(async () => {
      if (!novelWork || !novelPickerRequested || novelPickerBusy) return;
      const pending = novelPickerResolveRef.current;
      if (!pending) return;
      setNovelPickerBusy(true);
      setNovelPickerError('');
      try {
        let sessionId = novelPickerRequested;
        if (sessionId === NEW_SESSION_TARGET) {
          const created = await bridge.call('novel_session_create', { novelId: novelWork.novelId });
          sessionId = typeof created?.sessionId === 'string' ? created.sessionId.trim() : '';
          if (!sessionId) throw new Error(bridge.t('aiDispatchFailed'));
        }
        if (novelPickerResolveRef.current !== pending) return;
        novelPickerResolveRef.current = null;
        setNovelPickerOpen(false);
        setNovelPickerRequested('');
        setNovelPickerBusy(false);
        setNovelPickerError('');
        setHandoffSessionId(sessionId);
        pending(sessionId);
      } catch (error: any) {
        if (novelPickerResolveRef.current !== pending) return;
        setNovelPickerError(error?.message || bridge.t('aiDispatchFailed'));
        setNovelPickerBusy(false);
      }
    }, [novelWork, novelPickerRequested, novelPickerBusy]);

    const showWorkspaceBar = mode === 'game';

    return (
      <div
        className="mc-root"
        ref={rootRef}
        data-layout={layoutSize}
        data-mc-scheme={theme.dataScheme}
        style={{ colorScheme: theme.scheme }}
      >
        <style data-plugin="dsh-mycreator-plugin">{consoleCss}</style>

        <header className="mc-header">
          <div className="mc-brand">
            <span className="mc-logo">✦</span>
            <span>{bridge.t('brand')}</span>
          </div>

          <nav className="mc-modes" aria-label={bridge.t('modesAria')}>
            {visibleModes.map((m) => (
              <button
                key={m.id}
                type="button"
                className="mc-mode-pill"
                aria-pressed={mode === m.id}
                onClick={() => attemptSwitch('mode', () => {
                  if (m.id !== mode) setNovelPage(null);
                  setMode(m.id);
                })}
              >
                <ModeIcon mode={m.id} size={13} />
                <span>{bridge.t(m.labelKey)}</span>
              </button>
            ))}
          </nav>

          <span className="mc-spacer" />

          <div className="mc-header-actions">
            <span className="mc-status-pill">
              <span className={`mc-dot ${state?.configured ? 'ok' : 'bad'}`} />
              <span>{state?.configured ? bridge.t('connected') : bridge.t('notConfigured')}</span>
            </span>

            <button
              type="button"
              className="mc-btn"
              title={bridge.t('settingsTitle')}
              aria-label={bridge.t('settingsTitle')}
              onClick={() => setSettingsOpen(true)}
            >
              {bridge.t('settings')}
            </button>

            <button
              type="button"
              className="mc-btn primary"
              onClick={handleReturnToChat}
            >
              {bridge.t('returnToChat')}
            </button>
          </div>
        </header>

        {layoutWarning ? (
          <div className="mc-banner">
            <span>{layoutWarning}</span>
            <button type="button" className="mc-btn" onClick={() => setLayoutWarning('')}>{bridge.t('close')}</button>
          </div>
        ) : null}

        {dispatchIncomplete ? (
          <div className="mc-banner mc-dispatch-incomplete" role="status">
            <span>
              {bridge.t(
                dispatchIncomplete.reason === 'input-required'
                  ? 'aiDispatchWaitInput'
                  : dispatchIncomplete.reason === 'timeout'
                    ? 'aiDispatchWaitTimeout'
                    : dispatchIncomplete.reason === 'empty'
                      ? 'aiDispatchWaitEmpty'
                      : 'aiDispatchWaitFailed',
              )}: {dispatchIncomplete.label}
            </span>
            <div className="mc-row tight">
              <button
                type="button"
                className="mc-btn compact"
                onClick={() => handleOpenConversation(dispatchIncomplete.sessionId)}
              >
                {bridge.t('aiDispatchViewConversation')}
              </button>
              <button
                type="button"
                className="mc-btn compact"
                onClick={() => setDispatchIncomplete(null)}
              >
                {bridge.t('close')}
              </button>
            </div>
          </div>
        ) : null}

        {dispatchSuccess ? (
          <div className="mc-banner success mc-dispatch-success" role="status">
            <span>{bridge.t('aiDispatchSuccess')}: {dispatchSuccess.label}</span>
            <div className="mc-row tight">
              <button
                type="button"
                className="mc-btn compact"
                onClick={() => handleOpenConversation(dispatchSuccess.sessionId)}
              >
                {bridge.t('aiDispatchViewConversation')}
              </button>
              <button
                type="button"
                className="mc-btn compact"
                onClick={() => setDispatchSuccess(null)}
              >
                {bridge.t('close')}
              </button>
            </div>
          </div>
        ) : null}

        {showWorkspaceBar ? (
          <div className="mc-banner workspace">
            <div className="mc-workspace-bar">
              <span className="mc-workspace-label">{bridge.t('workspaceLabel')}</span>
              {workspaceOptions.length > 0 ? (
                <JimengSelect
                  value={workspace}
                  options={workspaceOptions}
                  width={260}
                  searchable={workspaceOptions.length > 5}
                  onChange={applyWorkspace}
                  ariaLabel={bridge.t('workspaceLabel')}
                />
              ) : null}
              <input
                ref={wsInputRef}
                className="mc-input"
                value={workspaceInput}
                onChange={(e) => setWorkspaceInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyWorkspace(workspaceInput);
                  }
                }}
                placeholder="/path/to/workspace"
              />
              <button
                type="button"
                className="mc-btn"
                onClick={() => applyWorkspace(workspaceInput)}
              >
                {bridge.t('workspaceApply')}
              </button>
            </div>
          </div>
        ) : null}

        <div className="mc-body-wrap">
          <main className="mc-scroll">
            {mode === 'image' || mode === 'video' ? (
              <MediaStudio
                key={workspace}
                t={bridge.t}
                getIdeas={bridge.getIdeas}
                kind={mode}
                onKindChange={(next) => setMode(next)}
                state={state}
                models={models}
                catalogStatus={catalogStatus[mode]}
                onReloadCatalog={loadCatalog}
                preferences={preferences}
                preferencesReady={preferencesReady}
                preferencesError={preferencesError}
                onMediaPreference={saveMediaPreference}
                localImages={localImages}
                call={bridge.call}
                storage={bridge.storage}
                onOpenSettings={() => setSettingsOpen(true)}
                onAiDispatch={openAiDispatch}
                onOpenConversation={handleOpenConversation}
                say={say}
                initialDrafts={mediaDraftsRef.current ?? undefined}
                onDraftsChange={syncMediaDrafts}
              />
            ) : mode === 'inspiration' ? (
              <InspirationView
                t={bridge.t}
                call={bridge.call}
                storage={bridge.storage}
                onUsePrompt={handleUsePrompt}
              />
            ) : mode === 'game' ? (
              <GameWorkbench
                t={bridge.t}
                workspace={workspace}
                workspaceRevision={workspaceRevision}
                call={bridge.call}
                storage={bridge.storage}
                onAiDispatch={openAiDispatch}
                onOpenConversation={handleOpenConversation}
                say={say}
                onPickWorkspace={handlePickWorkspace}
              />
            ) : novelPage ? (
              <>
                <div className="mc-wrap mc-novel-detail-head">
                  <button type="button" className="mc-btn" onClick={() => attemptSwitch('works', () => {
                    cancelNovelSession();
                    novelHandoffAbort.current?.abort();
                    setFocusNovelLibrary(true);
                    setNovelPage(null);
                  })}>← {bridge.t('novelLibraryTitle')}</button>
                  <h1 ref={novelDetailHeading} tabIndex={-1}>{novelPage.kind === 'work' ? novelPage.work.title : bridge.t(novelPage.template.labelKey)}</h1>
                </div>
                {novelPage.kind === 'work' ? (
                  <NovelWorkbench
                    key={novelPage.work.novelId}
                    t={bridge.t}
                    novelId={novelPage.work.novelId}
                    title={novelPage.work.title}
                    call={bridge.call}
                    onPickSession={pickNovelSession}
                    onOpenConversation={handleNovelConversation}
                    say={say}
                    onRegisterGuard={registerGuard}
                  />
                ) : (
                  <NovelTemplateLaunch key={novelPage.template.id} t={bridge.t} call={bridge.call} template={novelPage.template} onOpenWork={openTemplateWork} />
                )}
              </>
            ) : (
              <NovelLibrary t={bridge.t} call={bridge.call} focusOnMount={focusNovelLibrary} onOpenWork={(work) => {
                novelHandoffAbort.current?.abort();
                setFocusNovelLibrary(false);
                setNovelPage({ kind: 'work', work });
              }} onOpenTemplate={(template) => {
                novelHandoffAbort.current?.abort();
                setFocusNovelLibrary(false);
                setNovelPage({ kind: 'template', template });
              }} />
            )}
          </main>
        </div>

        <SessionDispatchDialog
          t={bridge.t}
          open={Boolean(dispatchIntent)}
          sessions={sessionList}
          requested={dispatchTarget}
          busy={dispatchBusy}
          error={dispatchError}
          onSelect={selectDispatchTarget}
          onConfirm={() => void confirmAiDispatch()}
          onCancel={cancelAiDispatch}
        />

        <SessionDispatchDialog
          t={bridge.t}
          open={novelPickerOpen}
          sessions={novelPickerIds.map((id) => sessionList.find((session) => session.id === id) || { id })}
          requested={novelPickerRequested}
          busy={novelPickerBusy}
          error={novelPickerError}
          titleKey="novelSessionTitle"
          hintKey="novelSessionHint"
          confirmLabelKey={novelPickerPurpose === 'choose' ? 'novelQuickUseSession' : novelPickerPurpose === 'generate' ? 'novelQuickUseSessionAndGenerate' : undefined}
          busyLabelKey={novelPickerPurpose ? 'novelQuickPreparingSession' : undefined}
          onSelect={(value) => { if (!novelPickerBusy) { setNovelPickerRequested(value); setNovelPickerError(''); } }}
          onConfirm={() => void confirmNovelSession()}
          onCancel={cancelNovelSession}
        />

        {settingsOpen ? (
          <SettingsDialog
            t={bridge.t}
            state={state || {}}
            call={bridge.call}
            appearance={theme.preference}
            onAppearanceChange={theme.setPreference}
            modeVisibility={modeVisibility}
            onModeVisibilityChange={handleModeVisibilityChange}
            onClose={() => setSettingsOpen(false)}
            onUpdated={async (saved) => {
              setState(saved);
              await loadCatalog();
            }}
          />
        ) : null}

        {toast ? <div className="mc-toast">{toast}</div> : null}
      </div>
    );
  }

  return MyCreatorWorkbench;
}
