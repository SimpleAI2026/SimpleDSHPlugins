import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ModelSpec } from '../domain/model-capabilities.ts';
import { emptyDraft, type MediaDraft } from '../domain/drafts.ts';
import type { Appearance } from '../storage/works-storage.ts';
import { AgentDrawer } from '../features/agent/AgentDrawer.tsx';
import type { MirrorSource } from '../features/agent/mirror.ts';
import { SettingsDialog } from '../features/channels/SettingsDialog.tsx';
import { GameWorkbench } from '../features/game/GameWorkbench.tsx';
import { InspirationView, type InspirationMediaType } from '../features/inspiration/InspirationView.tsx';
import { MediaStudio } from '../features/media/MediaStudio.tsx';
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
  /** 只读对话镜像来源 */
  mirror?: MirrorSource;
  sendToSession: (sessionId: string, prompt: string) => Promise<void>;
  subscribeCommand: (listener: (cmd: { mode?: CreatorMode; workspace?: string }) => void) => () => void;
  reportActiveState: (mode: CreatorMode, workspace: string, sessionId: string) => void;
  getThemeService?: () => any;
}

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
    const [workspace, setWorkspace] = useState<string>(() => handoff?.workspace || bridge.storage.loadWorkspace?.() || '');
    const [workspaceInput, setWorkspaceInput] = useState<string>(() => handoff?.workspace || bridge.storage.loadWorkspace?.() || '');
    const [workspaceRevision, setWorkspaceRevision] = useState(0);
    const [state, setState] = useState<any>(null);
    const [models, setModels] = useState<{ image: ModelSpec[]; video: ModelSpec[] }>({ image: [], video: [] });
    const mediaDraftsRef = useRef<{ image: MediaDraft; video: MediaDraft } | null>(null);
    if (mediaDraftsRef.current === null) {
      mediaDraftsRef.current = { image: emptyDraft(), video: emptyDraft() };
    }
    const syncMediaDrafts = useCallback((next: { image: MediaDraft; video: MediaDraft }) => {
      mediaDraftsRef.current = next;
    }, []);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [drawerPrompt, setDrawerPrompt] = useState('');
    const [selectedSessionId, setSelectedSessionId] = useState<string>(() => handoff?.sessionId || '');
    const [toast, setToast] = useState('');
    const [layoutWarning, setLayoutWarning] = useState('');
    const toastTimer = useRef<number | null>(null);
    const mounted = useRef(true);
    const wsInputRef = useRef<HTMLInputElement>(null);
    const guardRef = useRef<((reason: string) => boolean | Promise<boolean>) | null>(null);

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

    useEffect(() => {
      if (!selectedSessionId && sessionList.length > 0) {
        setSelectedSessionId(sessionList[0]!.id);
      }
    }, [sessionList, selectedSessionId]);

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
        if (toastTimer.current) window.clearTimeout(toastTimer.current);
      };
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
          return;
        }
        const [img, vid] = await Promise.all([
          bridge.call('models', { category: 'image' }).catch(() => ({ models: [] })),
          bridge.call('models', { category: 'video' }).catch(() => ({ models: [] })),
        ]);
        if (!mounted.current || gen !== catalogGen.current) return;
        setModels({ image: img.models || [], video: vid.models || [] });
      } catch (err: any) {
        if (!mounted.current || gen !== catalogGen.current) return;
        setState({ configured: false, channels: [] });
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
      bridge.reportActiveState(mode, workspace, selectedSessionId);
    }, [mode, workspace, selectedSessionId]);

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
        setWorkspace(next);
        setWorkspaceInput(next);
        setWorkspaceRevision((revision) => revision + 1);
        setLayoutWarning('');
        say(`${bridge.t('workspaceSwitched')}: ${next}`);
      });
    }, [attemptSwitch, say]);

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
          attemptSwitch('mode', () => setMode(nextMode));
        }
        if (cmd.workspace) applyWorkspace(cmd.workspace);
      });
    }, [applyWorkspace, attemptSwitch, modeVisibility]);

    const handleReturnToChat = () => attemptSwitch('close', () => {
      const persisted = bridge.storage.saveHandoff?.({ mode, workspace, sessionId: selectedSessionId }) !== false;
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

    const handleAskAgent = (promptText: string) => {
      setDrawerPrompt(promptText);
      setDrawerOpen(true);
    };

    const handleDispatchAgent = useCallback(async (promptText: string) => {
      setDrawerPrompt(promptText);
      setDrawerOpen(true);
      if (!selectedSessionId) throw new Error(bridge.t('agentNoSession'));
      await bridge.sendToSession(selectedSessionId, promptText);
    }, [selectedSessionId]);

    const showWorkspaceBar = mode === 'game' || mode === 'novel';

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
                onClick={() => attemptSwitch('mode', () => setMode(m.id))}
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
              className={`mc-btn${drawerOpen ? ' active' : ''}`}
              onClick={() => setDrawerOpen((v) => !v)}
            >
              {bridge.t('agentDrawer')}
            </button>

            <button
              type="button"
              className="mc-btn mc-icon-btn"
              title={bridge.t('settingsTitle')}
              aria-label={bridge.t('settingsTitle')}
              onClick={() => setSettingsOpen(true)}
            >
              ⚙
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
                t={bridge.t}
                getIdeas={bridge.getIdeas}
                kind={mode}
                onKindChange={(next) => setMode(next)}
                state={state}
                models={models}
                call={bridge.call}
                storage={bridge.storage}
                onOpenSettings={() => setSettingsOpen(true)}
                onAskAgent={handleAskAgent}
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
                onAskAgent={handleAskAgent}
                onDispatchAgent={handleDispatchAgent}
                say={say}
                onPickWorkspace={handlePickWorkspace}
              />
            ) : (
              <NovelWorkbench
                t={bridge.t}
                workspace={workspace}
                workspaceRevision={workspaceRevision}
                call={bridge.call}
                onAskAgent={handleAskAgent}
                say={say}
                onRegisterGuard={registerGuard}
                onPickWorkspace={handlePickWorkspace}
              />
            )}
          </main>

          {drawerOpen ? (
            <div className="mc-drawer-mask" role="presentation" onClick={() => setDrawerOpen(false)} />
          ) : null}

          {drawerOpen ? (
            <AgentDrawer
              t={bridge.t}
              mode={mode}
              activeWorkspace={workspace}
              sessions={sessionList}
              selectedSessionId={selectedSessionId}
              onSelectSession={setSelectedSessionId}
              draftPrompt={drawerPrompt}
              onDraftPromptChange={setDrawerPrompt}
              onSend={bridge.sendToSession}
              onReturnToChat={handleReturnToChat}
              onClose={() => setDrawerOpen(false)}
              mirror={bridge.mirror}
            />
          ) : null}
        </div>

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
