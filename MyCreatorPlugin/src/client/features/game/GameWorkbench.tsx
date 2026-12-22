import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeWorks, primaryMedia } from '../../domain/works.ts';
import type { AiDispatchAdmission, AiDispatchIntent, AiDispatchOutcome } from '../../domain/ai-dispatch.ts';
import templateCatalog from './game-templates.json';
import { AiWaitVeil } from '../../ui/AiWaitVeil.tsx';
import { JimengSelect } from '../../ui/JimengSelect.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';

interface Props {
  t: (key: string) => string;
  workspace: string;
  workspaceRevision: number;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  storage: any;
  onAiDispatch: (intent: AiDispatchIntent) => Promise<AiDispatchOutcome>;
  onOpenConversation: (sessionId: string) => void;
  say: (msg: string) => void;
  onPickWorkspace?: () => void;
}

const VIEWPORT_KEY = 'mycreator.game.viewport.v1';
const MAX_RUNTIME_ERRORS = 5;
const GAME_TEMPLATES = templateCatalog.templates;
const ARCADE_CATEGORIES = new Set(['反应街机', '跳跃跑酷', '竞速驾驶', '运动竞技', '塔防策略']);

type GameDifficulty = 'simple' | 'medium' | 'complex' | 'hard';
type ViewportPreset = 'auto' | 'desktop' | 'portrait';

function readViewport(): ViewportPreset {
  try {
    const raw = window.localStorage.getItem(VIEWPORT_KEY);
    return raw === 'desktop' || raw === 'portrait' ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

function uniqueProjectSlug(base: string, games: any[]): string {
  const existing = new Set(games.map((game) => game.dir));
  if (!existing.has(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base}-${index}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export function GameWorkbench({ t, workspace, workspaceRevision, call, storage, onAiDispatch, onOpenConversation, say, onPickWorkspace }: Props) {
  const [scan, setScan] = useState<any>(null);
  const [scanReason, setScanReason] = useState<'' | 'missing' | 'permission'>('');
  const [scanLoading, setScanLoading] = useState(false);
  const [selectedProject, setSelectedProject] = useState<string>('');
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [viewportPreset, setViewportPreset] = useState<ViewportPreset>(readViewport);
  const [telemetry, setTelemetry] = useState<{ phase?: string; score?: number } | null>(null);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [preflight, setPreflight] = useState<any>(null);
  const [buildInfo, setBuildInfo] = useState<{ buildId: string; bytes: number; outPath: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiAction, setAiAction] = useState<'fix' | 'upgrade' | null>(null);
  const [aiSession, setAiSession] = useState<AiDispatchAdmission | null>(null);
  const [createAgentPending, setCreateAgentPending] = useState(false);
  const [createAiSession, setCreateAiSession] = useState<AiDispatchAdmission | null>(null);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createDifficulty, setCreateDifficulty] = useState<GameDifficulty>('simple');
  const [createTemplateId, setCreateTemplateId] = useState(GAME_TEMPLATES[0]?.id || '');
  const [createTitle, setCreateTitle] = useState('');
  const [createName, setCreateName] = useState('my-game');
  const [createPrompt, setCreatePrompt] = useState('');
  const [createWorks, setCreateWorks] = useState<any[]>([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [detailsOpen, setDetailsOpen] = useState(false);

  const mounted = useRef(true);
  const scanGen = useRef(0);
  const opGen = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  const opAbort = useRef<AbortController | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const workspaceRef = useRef(workspace);
  const selectedRef = useRef(selectedProject);
  const gamesRef = useRef<any[]>([]);
  const createDialogRef = useDialogFocus(createOpen, () => { if (!busy) setCreateOpen(false); });
  const detailsDialogRef = useDialogFocus(detailsOpen, () => { if (!busy && !aiAction) setDetailsOpen(false); });
  workspaceRef.current = workspace;
  selectedRef.current = selectedProject;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      scanAbort.current?.abort();
      opAbort.current?.abort();
    };
  }, []);

  // 视口预设持久化（P9）
  useEffect(() => {
    try {
      window.localStorage.setItem(VIEWPORT_KEY, viewportPreset);
    } catch {
      /* 存储不可用时仅本次会话生效 */
    }
  }, [viewportPreset]);

  const describeFailure = useCallback((err: any, fallbackKey: string, contextPath: string) => {
    const code = String(err?.code || '');
    const message = String(err?.message || t(fallbackKey));
    if (code === 'EACCES' || code === 'EPERM') return `${t('gameErrorNoPermission')} · ${contextPath} · ${message}`;
    if (code === 'ENOENT' || /ENOENT|未找到|no such file/i.test(message)) {
      return `${t('gameErrorNotFound')} · ${contextPath} · ${message}`;
    }
    return `${t(fallbackKey)} · ${contextPath} · ${message}`;
  }, [t]);

  const loadScan = useCallback(async (opts: { keepSelection?: boolean; preferred?: string } = {}) => {
    const ws = workspaceRef.current;
    if (!ws) {
      setScan(null);
      setScanReason('');
      return;
    }
    const gen = ++scanGen.current;
    scanAbort.current?.abort();
    const ctrl = new AbortController();
    scanAbort.current = ctrl;
    setScanLoading(true);
    try {
      const res = await call('workspace_scan', { workspace: ws, mode: 'game' }, ctrl.signal);
      if (!mounted.current || gen !== scanGen.current) return;
      setScan(res);
      setScanReason(res?.reason === 'permission' ? 'permission' : res?.exists === false ? 'missing' : '');
      const games = Array.isArray(res?.games) ? res.games : [];
      const wanted = opts.preferred || selectedRef.current;
      if (opts.keepSelection && wanted) {
        // 新建/构建后以当前选择为准：扫描只刷新项目信息，不得回落到首个项目（P6）
        const found = games.find((g: any) => g.dir === wanted);
        if (!found) return;
        if (found.buildPath) {
          const built = await call('workspace_read', { workspace: ws, path: found.buildPath }, ctrl.signal);
          if (!mounted.current || gen !== scanGen.current) return;
          setPreviewHtml(built.content || '');
        } else {
          setPreviewHtml('');
        }
        return;
      }
      if (games.length === 0) {
        setSelectedProject('');
        setPreviewHtml('');
        return;
      }
      const target = games.find((g: any) => g.dir === wanted) || games[0];
      selectedRef.current = target.dir;
      setSelectedProject(target.dir);
      if (target.buildPath) {
        const built = await call('workspace_read', { workspace: ws, path: target.buildPath }, ctrl.signal);
        if (!mounted.current || gen !== scanGen.current) return;
        setPreviewHtml(built.content || '');
      } else {
        setPreviewHtml('');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!mounted.current || gen !== scanGen.current) return;
      // 扫描失败不改变当前选择（P6）
      setError(err?.message || t('gameScanFailed'));
    } finally {
      if (mounted.current && gen === scanGen.current) setScanLoading(false);
    }
  }, [call, t]);

  // 工作区切换：清空目录树、选中项目、预览、遥测与错误（P10）
  useEffect(() => {
    scanGen.current += 1;
    opGen.current += 1;
    scanAbort.current?.abort();
    opAbort.current?.abort();
    selectedRef.current = '';
    setScan(null);
    setScanReason('');
    setSelectedProject('');
    setPreviewHtml('');
    setTelemetry(null);
    setRuntimeErrors([]);
    setBuildInfo(null);
    setDetailsOpen(false);
    setError('');
    void loadScan();
    return () => {
      scanAbort.current?.abort();
      opAbort.current?.abort();
    };
  }, [workspace, workspaceRevision, loadScan]);

  useEffect(() => {
    let alive = true;
    call('preflight').then((res) => { if (alive) setPreflight(res.report); }).catch(() => {});
    return () => { alive = false; };
  }, [call]);

  // 预览消息：必须来自本插件的预览 iframe，外部伪造消息一律忽略（P7）
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || !frame.contentWindow || event.source !== frame.contentWindow) return;
      const data: any = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'mycreator-game-error' && typeof data.message === 'string') {
        // 去重并只保留最近若干条（P7）
        setRuntimeErrors((prev) => (prev.includes(data.message)
          ? prev
          : [...prev, data.message].slice(-MAX_RUNTIME_ERRORS)));
      } else if (data.source === 'mycreator-game' && data.type === 'state') {
        setTelemetry({ phase: data.phase, score: Number(data.score) || 0 });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const beginOp = () => {
    const gen = ++opGen.current;
    opAbort.current?.abort();
    const ctrl = new AbortController();
    opAbort.current = ctrl;
    return { gen, ctrl };
  };

  const handleScaffold = async (
    template: 'collector' | 'arcade',
    options: { title?: string; name?: string; assets?: any[]; prompt?: string; dispatch?: boolean; templateLabel?: string } = {},
  ) => {
    const ws = workspaceRef.current;
    if (!ws) {
      setError(t('workspaceMissing'));
      return;
    }
    const { gen, ctrl } = beginOp();
    setBusy(true);
    if (options.dispatch) {
      setCreateAgentPending(true);
      setCreateAiSession(null);
    }
    setError('');
    const baseSlug = options.name || (template === 'arcade' ? 'starlight-dodger' : 'lantern-meadow');
    const slug = uniqueProjectSlug(baseSlug, gamesRef.current);
    try {
      const title = options.title?.trim() || t(template === 'arcade' ? 'gameTemplateArcade' : 'gameTemplateCollector');
      const res = await call('workspace_scaffold', { workspace: ws, mode: 'game', name: slug, title, template }, ctrl.signal);
      if (!mounted.current || gen !== opGen.current) return;
      selectedRef.current = res.project;
      setSelectedProject(res.project);
      setPreviewHtml(res.built?.html || '');
      setTelemetry(null);
      setRuntimeErrors([]);
      setBuildInfo(res.built?.buildId
        ? { buildId: res.built.buildId, bytes: res.built.bytes || 0, outPath: res.built.outPath || '' }
        : null);

      const selectedAssets = options.assets || [];
      let imported: any[] = [];
      if (selectedAssets.length > 0) {
        const importedRes = await call('game_import_assets', {
          workspace: ws,
          project: res.project,
          assets: selectedAssets.map((item) => ({
            submissionId: item.submissionId,
            id: item.taskId,
            channelId: item.channelId,
            artifactIndex: item.artifacts.findIndex((artifact: any) => artifact?.state === 'available' && artifact?.url),
            kind: item.type,
          })),
        }, ctrl.signal);
        imported = importedRes.assets || [];
      }
      await loadScan({ keepSelection: true, preferred: res.project });

      if (options.dispatch) {
        const assetLines = imported.length > 0
          ? imported.map((asset, index) => `- ${asset.path} (${selectedAssets[index]?.type || asset.kind}): ${selectedAssets[index]?.prompt || ''}`).join('\n')
          : t('gameAgentNoAssets');
        const agentPrompt = [
          t('gameAgentCreateIntro'),
          `${t('gameAgentWorkspace')}: ${ws}`,
          `${t('gameAgentProject')}: ${res.project}`,
          `${t('gameAgentTemplate')}: ${options.templateLabel || template}`,
          `${t('gameAgentRequirements')}: ${options.prompt?.trim() || title}`,
          `${t('gameAgentAssets')}:\n${assetLines}`,
          t('gameAgentCreateTail'),
        ].join('\n');
        const outcome = await onAiDispatch({
          prompt: agentPrompt,
          cancelMessage: t('gameAgentCancelled'),
          onAdmitted: (admission) => {
            if (mounted.current) setCreateAiSession(admission);
          },
        });
        if (!mounted.current) return;
        setCreateOpen(false);
        if (outcome.status === 'completed') {
          if (workspaceRef.current === ws && selectedRef.current === res.project) {
            setTelemetry(null);
            await loadScan({ keepSelection: true, preferred: res.project });
          } else {
            say(t('gameAiTargetChanged'));
          }
        }
      } else {
        setCreateOpen(false);
        say(`${t('gameCreated')}: ${res.project}`);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (mounted.current && gen === opGen.current) {
        setError(describeFailure(err, 'gameCreateFailed', `${ws}/${slug}`));
      }
    } finally {
      if (mounted.current) {
        if (options.dispatch) {
          setCreateAgentPending(false);
          setCreateAiSession(null);
        }
        if (gen === opGen.current) setBusy(false);
      }
    }
  };

  const askGameAi = async (kind: 'fix' | 'upgrade', prompt: string, options: { closeDetails?: boolean } = {}) => {
    if (aiAction || busy) return;
    const targetWorkspace = workspaceRef.current;
    const targetDir = selectedRef.current;
    if (!targetWorkspace || !targetDir) return;
    setAiAction(kind);
    setAiSession(null);
    try {
      const outcome = await onAiDispatch({
        prompt,
        onAdmitted: (admission) => {
          if (mounted.current) setAiSession(admission);
        },
      });
      if (!mounted.current || outcome.status !== 'completed') return;
      if (workspaceRef.current !== targetWorkspace || selectedRef.current !== targetDir) {
        say(t('gameAiTargetChanged'));
        return;
      }
      setRuntimeErrors([]);
      setTelemetry(null);
      await loadScan({ keepSelection: true, preferred: targetDir });
    } catch {
      /* Host/controller errors are surfaced by ConsoleShell. */
    } finally {
      if (mounted.current) {
        setAiAction(null);
        setAiSession(null);
        if (options.closeDetails) setDetailsOpen(false);
      }
    }
  };

  const handleBuild = async () => {
    if (aiAction) return;
    const ws = workspaceRef.current;
    const project = selectedRef.current;
    if (!ws || !project) return;
    const { gen, ctrl } = beginOp();
    setBusy(true);
    setError('');
    setTelemetry(null);
    setRuntimeErrors([]);
    try {
      const res = await call('game_build', { workspace: ws, project }, ctrl.signal);
      if (!mounted.current || gen !== opGen.current) return;
      setPreviewHtml(res.html || '');
      setBuildInfo({ buildId: res.buildId || '', bytes: res.bytes || 0, outPath: res.outPath || '' });
      await loadScan({ keepSelection: true, preferred: project });
      say(`${t('gameBuildDone')} #${res.buildId} · ${Math.round((res.bytes || 0) / 1024)} KB · ${res.outPath || ''}`);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (mounted.current && gen === opGen.current) {
        setError(describeFailure(err, 'gameBuildFailed', `${ws}/${project}`));
      }
    } finally {
      if (mounted.current && gen === opGen.current) setBusy(false);
    }
  };

  // 单文件 HTML 导出与构建、ZIP 共用同一忙碌状态（P8）
  const handleExport = async () => {
    if (aiAction) return;
    if (!previewHtml) return;
    const { gen } = beginOp();
    setBusy(true);
    setError('');
    try {
      const blob = new Blob([previewHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const filename = `${(selectedRef.current || 'game').replace(/[^A-Za-z0-9_-]/g, '-')}.html`;
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      const buildId = buildInfo?.buildId || '';
      say(`${t('gameExportHtmlDone')} ${buildId ? `#${buildId} · ` : ''}${Math.max(1, Math.round(blob.size / 1024))} KB · ${buildInfo?.outPath || filename}`);
    } catch (err: any) {
      if (mounted.current && gen === opGen.current) {
        setError(describeFailure(err, 'gameExportHtmlFailed', selectedRef.current || 'game'));
      }
    } finally {
      if (mounted.current && gen === opGen.current) setBusy(false);
    }
  };

  const handleExportZip = async () => {
    if (aiAction) return;
    const ws = workspaceRef.current;
    const project = selectedRef.current;
    if (!ws || !project) return;
    const { gen, ctrl } = beginOp();
    setBusy(true);
    setError('');
    try {
      const res = await call('game_export_zip', { workspace: ws, project }, ctrl.signal);
      if (!mounted.current || gen !== opGen.current) return;
      const bin = atob(res.zipBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'game.zip';
      a.click();
      URL.revokeObjectURL(url);
      say(`${t('gameExportZipDone')} ${res.outPath} (${res.bytes} bytes)`);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (mounted.current && gen === opGen.current) {
        // 导出错误区分无权限与不存在，并带出路径（P8/P9）
        setError(describeFailure(err, 'gameExportZipFailed', `${ws}/${project}/export`));
      }
    } finally {
      if (mounted.current && gen === opGen.current) setBusy(false);
    }
  };

  const games = useMemo(() => (Array.isArray(scan?.games) ? scan.games : []), [scan]);
  gamesRef.current = games;

  const templateOptions = useMemo(() => GAME_TEMPLATES
    .filter((template) => template.difficulty === createDifficulty)
    .map((template) => ({
      value: template.id,
      label: template.title,
      description: `${template.difficultyLabel} · ${template.category}`,
    })), [createDifficulty]);

  const selectedGameTemplate = GAME_TEMPLATES.find((template) => template.id === createTemplateId) || GAME_TEMPLATES[0]!;

  const applyGameTemplate = (template: (typeof GAME_TEMPLATES)[number], difficulty = createDifficulty) => {
    setCreateDifficulty(difficulty);
    setCreateTemplateId(template.id);
    setCreateTitle(template.title);
    setCreateName(uniqueProjectSlug(template.projectName, gamesRef.current));
    setCreatePrompt(template.prompt);
  };

  const openCreate = () => {
    if (busy || aiAction) return;
    const available = normalizeWorks(storage.loadItems()).filter((item) => Boolean(primaryMedia(item)));
    setCreateWorks(available);
    setSelectedAssetIds(new Set());
    applyGameTemplate(GAME_TEMPLATES[0]!, 'simple');
    setError('');
    setCreateOpen(true);
  };

  const toggleAsset = (id: string) => {
    setSelectedAssetIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedAssets = createWorks.filter((item) => selectedAssetIds.has(item.id));
  const createProject = (dispatch: boolean) => {
    if (busy || aiAction) return;
    const name = createName.trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'my-game';
    const baseTemplate = ARCADE_CATEGORIES.has(selectedGameTemplate.category) ? 'arcade' : 'collector';
    void handleScaffold(baseTemplate, {
      title: createTitle,
      name,
      assets: selectedAssets,
      prompt: createPrompt,
      dispatch,
      templateLabel: `${selectedGameTemplate.title} · ${selectedGameTemplate.difficultyLabel} · ${selectedGameTemplate.category}`,
    });
  };

  const selectGame = (dir: string, openDetails = false) => {
    selectedRef.current = dir;
    setSelectedProject(dir);
    setTelemetry(null);
    setRuntimeErrors([]);
    if (openDetails) {
      setError('');
      setDetailsOpen(true);
    }
    void loadScan({ keepSelection: true, preferred: dir });
  };

  const activeGame = useMemo(() => {
    const found = games.find((g: any) => g.dir === selectedProject);
    if (found) return found;
    // 扫描结果尚未包含新项目时，仍以当前选择为准，避免回落首个项目（P6）
    if (selectedProject) {
      return {
        dir: selectedProject,
        title: selectedProject,
        orientation: 'landscape',
        slots: [],
        lastBuild: null,
        versionsCount: 0,
        hasBuild: Boolean(previewHtml),
        buildPath: undefined,
      };
    }
    return null;
  }, [games, selectedProject, previewHtml]);

  const projectOptions = useMemo(() => {
    const options = games.map((g: any) => ({ value: g.dir, label: g.title, description: g.dir }));
    if (selectedProject && !options.some((o: any) => o.value === selectedProject)) {
      options.unshift({ value: selectedProject, label: selectedProject, description: selectedProject });
    }
    return options;
  }, [games, selectedProject]);

  const errorSummary = runtimeErrors.join('\n');
  // An open dialog covers the page, so its failures are shown inside it.
  const dialogError = error && (createOpen || detailsOpen)
    ? <div className="mc-notice error mc-modal-error" role="alert">{error}</div> : null;

  return (
    <div className="mc-wrap">
      <div className="mc-workbench-bar">
        {projectOptions.length > 0 ? (
          <JimengSelect
            value={selectedProject}
            options={projectOptions}
            width={240}
            onChange={selectGame}
            ariaLabel={t('gameSelectProject')}
          />
        ) : null}
        <button type="button" className="mc-btn primary" disabled={busy || Boolean(aiAction) || !workspace} onClick={openCreate}>
          + {t('gameNewTitle')}
        </button>
        <span className="mc-spacer" />
        <button type="button" className="mc-btn primary" disabled={busy || Boolean(aiAction) || !activeGame} onClick={() => void handleBuild()}>
          {t('gameBuild')}
        </button>
        <button type="button" className="mc-btn" disabled={busy || Boolean(aiAction) || !previewHtml} onClick={() => void handleExport()}>
          {t('gameExportHtml')}
        </button>
        <button type="button" className="mc-btn" disabled={busy || Boolean(aiAction) || !activeGame} onClick={() => void handleExportZip()}>
          {t('gameExportZip')}
        </button>
      </div>

      {buildInfo ? (
        <div className="mc-notice info">
          #{buildInfo.buildId} · {Math.max(1, Math.round((buildInfo.bytes || 0) / 1024))} KB · {buildInfo.outPath}
        </div>
      ) : null}

      {!workspace ? (
        <div className="mc-empty">
          <strong>{t('workspaceMissing')}</strong>
          <span>{t('gameWorkspaceHint')}</span>
        </div>
      ) : error && !dialogError ? (
        <div className="mc-notice error">{error}</div>
      ) : null}

      {workspace && scanReason ? (
        <div className="mc-empty">
          <strong>{scanReason === 'permission' ? t('workspaceNoPermission') : t('workspaceNotFound')}</strong>
          <span>{workspace}</span>
          {onPickWorkspace ? (
            <button type="button" className="mc-btn" onClick={onPickWorkspace}>{t('workspaceReselect')}</button>
          ) : null}
        </div>
      ) : null}

      {workspace && !scanReason && !scan && scanLoading ? (
        <div className="mc-empty">
          <span>{t('workspaceLoading')}</span>
        </div>
      ) : null}

      {workspace && !scanReason && scan && games.length === 0 && !scanLoading ? (
        <div className="mc-empty">
          <strong>{t('gameEmptyTitle')}</strong>
          <span>{t('gameEmptyDesc')}</span>
          <button type="button" className="mc-btn primary" disabled={busy || Boolean(aiAction)} onClick={openCreate}>
            + {t('gameNewTitle')}
          </button>
        </div>
      ) : null}

      {games.length > 0 ? (
        <section className="mc-gallery mc-project-gallery">
          <div className="mc-gallery-head">
            <h2>{t('galleryTitle')} ({games.length})</h2>
          </div>
          <div className="mc-project-grid">
            {games.map((game: any) => {
              const cover = (game.slots || []).find((slot: any) => slot.previewDataUrl)?.previewDataUrl;
              const selected = game.dir === selectedProject;
              return (
                <button
                  key={game.dir}
                  type="button"
                  className={`mc-project-card${selected ? ' selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => selectGame(game.dir, true)}
                >
                  <span className="mc-project-cover">
                    {cover ? <img src={cover} alt={game.title} /> : <span className="mc-project-monogram">HTML5</span>}
                    <span className="mc-tile-badge">{t('modeGame')}</span>
                  </span>
                  <span className="mc-project-body">
                    <strong className="mc-ellipsis">{game.title}</strong>
                    <code className="mc-project-path">{game.dir}</code>
                    <span className={`mc-project-status${game.hasBuild || game.buildPath ? ' ready' : ''}`}>
                      {game.hasBuild || game.buildPath ? t('gameBuildReady') : t('gameBuildMissing')}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {activeGame ? (
        <div className="mc-split">
          <div className="mc-pane">
            <div className="mc-pane-head wrap">
              <div className="mc-row">
                <span>{t('gamePlaytest')} · {activeGame.title}</span>
                {telemetry ? (
                  <span className="mc-status-pill">
                    {t('gameTelemetryState')} {telemetry.phase || 'live'} · {t('gameTelemetryScore')} {telemetry.score ?? 0}
                  </span>
                ) : null}
              </div>

              <div className="mc-row tight">
                {(['auto', 'desktop', 'portrait'] as const).map((vp) => (
                  <button
                    key={vp}
                    type="button"
                    className={`mc-btn compact${viewportPreset === vp ? ' active' : ''}`}
                    onClick={() => setViewportPreset(vp)}
                  >
                    {vp === 'auto' ? t('gameViewportAuto') : vp === 'desktop' ? t('gameViewportDesktop') : t('gameViewportPortrait')}
                  </button>
                ))}
                {runtimeErrors.length > 0 ? (
                  <button
                    type="button"
                    className="mc-btn danger"
                    disabled={busy || Boolean(aiAction)}
                    aria-disabled={busy || Boolean(aiAction)}
                    onClick={() => void askGameAi('fix', `${t('gameFixAsk')} ${activeGame.dir}:\n${errorSummary}\n${t('gameFixAskTail')}`)}
                  >
                    {t('gameFixWithAi')}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mc-ai-host fill">
              <div className="mc-pane-body">
                {previewHtml ? (
                  <div className="mc-stage-wrap">
                    <iframe
                      ref={iframeRef}
                      title={`Playtest ${activeGame.title}`}
                      className={`mc-iframe-stage${viewportPreset === 'portrait' ? ' portrait' : viewportPreset === 'desktop' ? ' desktop' : ''}`}
                      sandbox="allow-scripts"
                      srcDoc={previewHtml}
                    />
                  </div>
                ) : (
                  <div className="mc-empty fill">
                    <span>{t('gameNoPreview')}</span>
                  </div>
                )}
                {runtimeErrors.length > 0 ? (
                  <div className="mc-notice error">
                    {t('gameRuntimeError')} ({runtimeErrors.length}): {runtimeErrors[runtimeErrors.length - 1]}
                  </div>
                ) : null}
              </div>
              {aiAction ? (
                <AiWaitVeil t={t} session={aiSession} onOpenConversation={onOpenConversation} />
              ) : null}
            </div>
          </div>

          <div className="mc-pane">
            <div className="mc-pane-head">
              <span>{t('gameAssetsTitle')}</span>
              {activeGame.lastBuild ? (
                <span className="mc-status-pill">
                  #{activeGame.lastBuild.buildId} · {Math.round((activeGame.lastBuild.bytes || 0) / 1024)} KB ({activeGame.versionsCount} {t('gameVersionsUnit')})
                </span>
              ) : null}
            </div>
            <div className="mc-pane-body">
              <div className="mc-meta">
                {t('gameProjectDir')}: <code className="mc-code">{activeGame.dir}</code> · {t('gameOrientation')}: {activeGame.orientation || 'landscape'}
              </div>

              <div className="mc-stack">
                <strong className="mc-lightbox-label">{t('gameSlotsTitle')}</strong>
                {(activeGame.slots || []).length === 0 ? (
                  <span className="mc-hint">{t('gameNoSlots')}</span>
                ) : (
                  <div className="mc-slot-grid">
                    {activeGame.slots.map((slot: any) => (
                      <div key={slot.id} className="mc-slot-card">
                        {slot.previewDataUrl ? (
                          <img className="mc-slot-thumb" src={slot.previewDataUrl} alt={slot.label} />
                        ) : (
                          <div className="mc-slot-thumb missing">
                            {slot.exists ? t('gameSlotPresent') : t('gameSlotAbsent')}
                          </div>
                        )}
                        <div className="mc-slot-label">{slot.label}</div>
                        <div className={`mc-slot-state${slot.exists ? ' ok' : ''}`}>
                          {slot.exists ? `${Math.max(1, Math.round((slot.bytes || 0) / 1024))} KB` : t('gameSlotMissing')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {preflight ? (
                <div className="mc-stack gap-6 mc-divider-top">
                  <strong className="mc-lightbox-label">{t('preflightTitle')}</strong>
                  {[
                    [t('preflightPlaywright'), preflight.playwright],
                    [t('preflightWechat'), preflight.wechatide],
                    [t('preflightGh'), preflight.gh],
                  ].map(([label, item]: any) => (
                    <div key={label} className="mc-preflight-row">
                      <span>{label}</span>
                      <span className={`mc-preflight-state${item?.ok ? ' ok' : ''}`}>
                        {item?.ok ? `${t('preflightAvailable')} (${item.version || item.command})` : t('preflightMissing')}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              <button
                type="button"
                className="mc-btn block"
                disabled={busy || Boolean(aiAction)}
                aria-disabled={busy || Boolean(aiAction)}
                onClick={() => void askGameAi('upgrade', `${t('gameUpgradeAsk')} ${workspace} / ${activeGame.dir}`)}
              >
                ✦ {t('gameAskUpgrade')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {detailsOpen && activeGame ? (
        <div
          className="mc-modal-backdrop"
          role="presentation"
          onClick={(event) => { if (event.target === event.currentTarget && !busy && !aiAction) setDetailsOpen(false); }}
        >
          <div className="mc-modal mc-work-modal" ref={detailsDialogRef} role="dialog" aria-modal="true" aria-label={`${t('workDetails')} · ${activeGame.title}`}>
            <div className="mc-modal-head">
              <span>{t('workDetails')} · {activeGame.title}</span>
              <button type="button" className="mc-btn" disabled={busy || Boolean(aiAction)} onClick={() => setDetailsOpen(false)}>{t('close')}</button>
            </div>
            <div className="mc-modal-body">
              <div className="mc-lightbox-grid">
                <div className="mc-lightbox-media mc-game-lightbox-media mc-ai-host">
                  {previewHtml ? (
                    <iframe
                      title={`${t('gamePlaytest')} ${activeGame.title}`}
                      className="mc-game-lightbox-frame"
                      sandbox="allow-scripts"
                      srcDoc={previewHtml}
                    />
                  ) : (
                    <span className="mc-meta">{t('gameNoPreview')}</span>
                  )}
                  {aiAction ? (
                    <AiWaitVeil t={t} session={aiSession} onOpenConversation={onOpenConversation} />
                  ) : null}
                </div>
                <div className="mc-stack mc-lightbox-meta">
                  <div>
                    <strong className="mc-lightbox-label">{activeGame.title}</strong>
                    <div className="mc-lightbox-prompt">
                      {t('gameProjectDir')}: <code className="mc-code">{activeGame.dir}</code>
                    </div>
                  </div>
                  <div className="mc-meta">
                    {t('gameOrientation')}: {activeGame.orientation || 'landscape'} · {activeGame.hasBuild || activeGame.buildPath || previewHtml ? t('gameBuildReady') : t('gameBuildMissing')}
                  </div>
                  <div className="mc-lightbox-actions">
                    <button
                      type="button"
                      className="mc-btn primary"
                      disabled={busy || Boolean(aiAction)}
                      aria-disabled={Boolean(aiAction)}
                      onClick={() => void askGameAi('upgrade', `${t('gameUpgradeAsk')} ${workspace} / ${activeGame.dir}`, { closeDetails: true })}
                    >
                      ✦ {t('gameAskUpgrade')}
                    </button>
                    <button type="button" className="mc-btn" disabled={busy || Boolean(aiAction) || !activeGame} onClick={() => void handleBuild()}>
                      {t('gameBuild')}
                    </button>
                    <button type="button" className="mc-btn" disabled={busy || Boolean(aiAction) || !previewHtml} onClick={() => void handleExport()}>
                      {t('gameExportHtml')}
                    </button>
                    <button type="button" className="mc-btn" disabled={busy || Boolean(aiAction) || !activeGame} onClick={() => void handleExportZip()}>
                      {t('gameExportZip')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            {dialogError}
          </div>
        </div>
      ) : null}

      {createOpen ? (
        <div
          className="mc-modal-backdrop"
          role="presentation"
          onClick={(event) => { if (event.target === event.currentTarget && !busy) setCreateOpen(false); }}
        >
          <div className="mc-modal mc-create-modal" ref={createDialogRef} role="dialog" aria-modal="true" aria-label={t('gameNewTitle')}>
            <div className="mc-modal-head">
              <span>{t('gameNewTitle')}</span>
              <button type="button" className="mc-btn" disabled={busy} onClick={() => setCreateOpen(false)}>{t('close')}</button>
            </div>
            <div className="mc-modal-body">
              <div className="mc-grid-2 mc-template-controls">
                <div className="mc-field-stack">
                  <span>{t('gameDifficultyLabel')}</span>
                  <JimengSelect
                    value={createDifficulty}
                    options={templateCatalog.difficulties.map((difficulty) => ({
                      value: difficulty.id,
                      label: difficulty.label,
                      description: `${difficulty.count}`,
                    }))}
                    onChange={(value) => {
                      const difficulty = value as GameDifficulty;
                      const first = GAME_TEMPLATES.find((template) => template.difficulty === difficulty);
                      if (first) applyGameTemplate(first, difficulty);
                    }}
                    ariaLabel={t('gameDifficultyLabel')}
                  />
                </div>
                <div className="mc-field-stack">
                  <span>{t('gameTemplateLabel')}</span>
                  <JimengSelect
                    value={selectedGameTemplate.id}
                    options={templateOptions}
                    searchable
                    searchPlaceholder={t('gameTemplateSearch')}
                    width={360}
                    onChange={(value) => {
                      const template = GAME_TEMPLATES.find((item) => item.id === value);
                      if (template) applyGameTemplate(template);
                    }}
                    ariaLabel={t('gameTemplateLabel')}
                  />
                </div>
              </div>
              <div className="mc-notice info mc-template-summary">
                <strong>{selectedGameTemplate.title} · {selectedGameTemplate.difficultyLabel} · {selectedGameTemplate.category}</strong>
                <span>{selectedGameTemplate.coreGameplay}</span>
              </div>
              <div className="mc-grid-2">
                <label className="mc-field-stack">
                  <span>{t('gameProjectTitle')}</span>
                  <input className="mc-input tall" value={createTitle} onChange={(event) => setCreateTitle(event.target.value)} placeholder={t('gameProjectTitlePlaceholder')} />
                </label>
                <label className="mc-field-stack">
                  <span>{t('gameProjectName')}</span>
                  <input className="mc-input tall" value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="my-game" />
                </label>
              </div>
              <div className="mc-field-stack">
                <label htmlFor="mc-game-requirements">{t('gameRequirementsLabel')}</label>
                <div className="mc-ai-input">
                  <textarea
                    id="mc-game-requirements"
                    className="mc-textarea mc-game-prompt"
                    value={createPrompt}
                    readOnly={createAgentPending}
                    aria-busy={createAgentPending}
                    onChange={(event) => setCreatePrompt(event.target.value)}
                    placeholder={t('gameRequirementsPlaceholder')}
                  />
                  {createAgentPending ? (
                    <AiWaitVeil t={t} session={createAiSession} onOpenConversation={onOpenConversation} />
                  ) : null}
                </div>
              </div>

              <section className="mc-asset-picker">
                <div className="mc-row between">
                  <strong>{t('gameAssetPickerTitle')}</strong>
                  <span className="mc-meta">{t('gameAssetSelected').replace('{n}', String(selectedAssetIds.size))}</span>
                </div>
                <p className="mc-hint">{t('gameAssetPickerHint')}</p>
                {createWorks.length === 0 ? (
                  <div className="mc-empty compact"><span>{t('gameNoMediaWorks')}</span></div>
                ) : (
                  <div className="mc-asset-picker-grid">
                    {createWorks.map((item) => {
                      const media = primaryMedia(item)!;
                      const checked = selectedAssetIds.has(item.id);
                      return (
                        <label key={item.id} className={`mc-asset-option${checked ? ' selected' : ''}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAsset(item.id)}
                            aria-label={`${t('gameSelectAsset')}: ${item.prompt || item.model || item.id}`}
                          />
                          <span className="mc-asset-thumb">
                            {media.video ? <video src={media.url} muted playsInline /> : <img src={media.url} alt={item.prompt || t('workPreviewAlt')} />}
                            <span className="mc-tile-badge">{item.type === 'video' ? t('kindVideo') : t('kindImage')}</span>
                          </span>
                          <span className="mc-asset-prompt">{item.prompt || item.model || item.id}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
            {dialogError}
            <div className="mc-modal-foot">
              <button type="button" className="mc-btn" disabled={busy} onClick={() => setCreateOpen(false)}>{t('cancel')}</button>
              <span className="mc-spacer" />
              <button type="button" className="mc-btn" disabled={busy || !workspace} aria-busy={busy && !createAgentPending} onClick={() => createProject(false)}>
                {busy && !createAgentPending ? <><span className="mc-spinner" aria-hidden="true" />{t('gameCreating')}</> : t('gameCreateTemplate')}
              </button>
              <button type="button" className="mc-btn primary" disabled={busy || !workspace || !createPrompt.trim()} aria-disabled={busy || !workspace || !createPrompt.trim()} onClick={() => createProject(true)}>
                ✦ {t('gameCreateWithAgent')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
