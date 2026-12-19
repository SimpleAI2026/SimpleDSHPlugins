import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MarkdownReader } from '../../ui/MarkdownReader.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';
import { NovelRunPanel } from './NovelRunPanel.tsx';

interface Props {
  t: (key: string) => string;
  novelId: string;
  title: string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  onPickSession?: () => Promise<string | null>;
  onOpenConversation: (sessionId: string) => void;
  say: (msg: string) => void;
  onRegisterGuard?: (guard: ((reason: string) => boolean | Promise<boolean>) | null) => void;
}

const GROUP_LABELS: Array<{ view: string; titleKey: string }> = [
  { view: 'settings', titleKey: 'novelGroupSettings' },
  { view: 'outline', titleKey: 'novelGroupOutline' },
  { view: 'body', titleKey: 'novelGroupBody' },
  { view: 'tracking', titleKey: 'novelGroupTracking' },
  { view: 'runs', titleKey: 'novelGroupRuns' },
  { view: 'other', titleKey: 'novelGroupOther' },
];

const NATURAL = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });
const DRAFT_PREFIX = 'mycreator.novel.draft.v1';
const PROMPT_PREFIX = 'mycreator.novel.prompt.v1';
const PROMPT_IDEAS = [
  { key: 'novelIdeaNext', promptKey: 'novelIdeaNextPrompt' },
  { key: 'novelIdeaReview', promptKey: 'novelIdeaReviewPrompt' },
  { key: 'novelIdeaConflict', promptKey: 'novelIdeaConflictPrompt' },
  { key: 'novelIdeaDeai', promptKey: 'novelIdeaDeaiPrompt' },
  { key: 'novelIdeaOutline', promptKey: 'novelIdeaOutlinePrompt' },
];

interface DraftRecord {
  content: string;
  savedAt: number;
}

function draftKey(workspace: string, rel: string): string {
  return `${DRAFT_PREFIX}:${workspace}:${rel}`;
}

function promptKey(workspace: string): string {
  return `${PROMPT_PREFIX}:${workspace}`;
}

function readLocalPrompt(workspace: string): string {
  try {
    return window.localStorage.getItem(promptKey(workspace)) || '';
  } catch {
    return '';
  }
}

function writeLocalPrompt(workspace: string, value: string): void {
  try {
    if (value) window.localStorage.setItem(promptKey(workspace), value);
    else window.localStorage.removeItem(promptKey(workspace));
  } catch {
    /* ignore */
  }
}

function readDraft(workspace: string, rel: string): DraftRecord | null {
  try {
    const raw = window.localStorage.getItem(draftKey(workspace, rel));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.content === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function writeDraftByKey(key: string, content: string): void {
  try {
    window.localStorage.setItem(key, JSON.stringify({ content, savedAt: Date.now() }));
  } catch {
    /* storage may be unavailable: drafts are only a recovery aid */
  }
}

function clearDraftByKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function copyPathOf(rel: string): string {
  const dot = rel.lastIndexOf('.');
  const stamp = Date.now().toString(36);
  return dot > 0 ? `${rel.slice(0, dot)}.副本-${stamp}${rel.slice(dot)}` : `${rel}.副本-${stamp}`;
}

function inferView(file: any): string {
  if (file?.view) return file.view;
  const rel = String(file?.path || '');
  if (rel.startsWith('.novel/')) return 'runs';
  if (rel.startsWith('大纲/')) return 'outline';
  if (rel.startsWith('正文/') || rel === '正文.md' || /^第\d+章/.test(rel.split('/').pop() || '')) return 'body';
  if (rel.startsWith('追踪/') || /时间线|追踪|timeline/i.test(rel)) return 'tracking';
  if (rel.startsWith('设定/') || /设定|人物|世界观|参考/.test(rel)) return 'settings';
  return 'other';
}

function isReadonlyFile(file: any): boolean {
  if (typeof file?.readonly === 'boolean') return file.readonly;
  const rel = String(file?.path || '');
  return rel.startsWith('.novel/') || rel === '追踪/state.json' || ['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md'].includes(rel);
}

function readonlyNoteKey(file: any): string {
  const reason = file?.readonlyReason;
  if (reason === 'state') return 'novelReadonlyState';
  if (reason === 'projection') return 'novelReadonlyProjection';
  if (reason === 'run_artifact') return 'novelReadonlyRun';
  const rel = String(file?.path || '');
  if (rel === '追踪/state.json') return 'novelReadonlyState';
  if (rel.startsWith('.novel/')) return 'novelReadonlyRun';
  if (['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md'].includes(rel)) return 'novelReadonlyProjection';
  return 'novelReadonly';
}

interface DialogAction {
  key: string;
  label: string;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function PromptDialog({ title, description, actions, onDismiss }: {
  title: string;
  description: string;
  actions: DialogAction[];
  onDismiss: () => void;
}) {
  const ref = useDialogFocus(true, onDismiss);
  return (
    <div
      className="mc-modal-backdrop"
      role="presentation"
      onClick={(e) => { if (e.target === e.currentTarget) onDismiss(); }}
    >
      <div className="mc-modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="mc-modal-head">
          <span>{title}</span>
        </div>
        <div className="mc-modal-body">
          <p className="mc-hint">{description}</p>
        </div>
        <div className="mc-modal-foot">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              data-mc-action={action.key}
              className={`mc-btn${action.primary ? ' primary' : ''}${action.danger ? ' danger' : ''}`}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function NovelWorkbench({
  t,
  novelId: workspace,
  title,
  call,
  onPickSession,
  onOpenConversation,
  say,
  onRegisterGuard,
}: Props) {
  const [scan, setScan] = useState<any>(null);
  const [scanReason, setScanReason] = useState<'' | 'missing' | 'permission'>('');
  const [scanLoading, setScanLoading] = useState(false);
  const [status, setStatus] = useState<any>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [selectedPath, setSelectedPath] = useState('');
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [viewMode, setViewMode] = useState<'read' | 'edit'>('read');
  const [filePanelOpen, setFilePanelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState('');
  const [action, setAction] = useState<'write_next' | 'rewrite_chapter' | 'review_chapter'>('write_next');
  const [chapter, setChapter] = useState(1);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [guardPrompt, setGuardPrompt] = useState<{ reason: string } | null>(null);
  const [draftPrompt, setDraftPrompt] = useState<{ path: string; content: string } | null>(null);
  const [conflict, setConflict] = useState<{ disk: string | null; reason: string } | null>(null);

  const mounted = useRef(true);
  const scanGen = useRef(0);
  const statusGen = useRef(0);
  const readGen = useRef(0);
  const writeGen = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  const statusAbort = useRef<AbortController | null>(null);
  const readAbort = useRef<AbortController | null>(null);
  const writeAbort = useRef<AbortController | null>(null);
  const guardResolver = useRef<((value: boolean) => void) | null>(null);
  const pendingDraft = useRef<{ key: string; content: string } | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const submittingRef = useRef(false);
  const skipPromptSave = useRef(false);
  const autoOpened = useRef('');

  const workspaceRef = useRef(workspace);
  const pathRef = useRef(selectedPath);
  const contentRef = useRef(content);
  const savedRef = useRef(savedContent);
  workspaceRef.current = workspace;
  pathRef.current = selectedPath;
  contentRef.current = content;
  savedRef.current = savedContent;
  const dirty = content !== savedContent;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const flushDraft = useCallback(() => {
    const pending = pendingDraft.current;
    if (!pending) return;
    writeDraftByKey(pending.key, pending.content);
    pendingDraft.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      guardResolver.current?.(false);
      guardResolver.current = null;
      scanAbort.current?.abort();
      statusAbort.current?.abort();
      readAbort.current?.abort();
      writeAbort.current?.abort();
      flushDraft();
    };
  }, [flushDraft]);

  useEffect(() => {
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) flushDraft();
    };
    window.addEventListener('visibilitychange', onVisibility);
    return () => window.removeEventListener('visibilitychange', onVisibility);
  }, [flushDraft]);

  // 提示词草稿：按工作区持久化。切换工作区时先载入，不把上一个工作区的输入写过来。
  useEffect(() => {
    skipPromptSave.current = true;
    setPrompt(workspace ? readLocalPrompt(workspace) : '');
    setAction('write_next');
    setSelectedRunId('');
  }, [workspace]);

  useEffect(() => {
    if (skipPromptSave.current) {
      skipPromptSave.current = false;
      return;
    }
    if (!workspace) return;
    writeLocalPrompt(workspace, prompt);
  }, [prompt, workspace]);

  // 文件草稿自动保存（键为 工作区 + 文件相对路径）
  useEffect(() => {
    if (!selectedPath) return undefined;
    if (content === savedContent) {
      clearDraftByKey(draftKey(workspace, selectedPath));
      pendingDraft.current = null;
      return undefined;
    }
    const key = draftKey(workspace, selectedPath);
    pendingDraft.current = { key, content };
    const timer = window.setTimeout(() => {
      writeDraftByKey(key, content);
      pendingDraft.current = null;
    }, 400);
    return () => window.clearTimeout(timer);
  }, [content, savedContent, selectedPath, workspace]);

  const requestGuard = useCallback((reason: string) => new Promise<boolean>((resolve) => {
    guardResolver.current?.(false);
    guardResolver.current = resolve;
    setGuardPrompt({ reason });
  }), []);

  const settleGuard = useCallback((value: boolean) => {
    setGuardPrompt(null);
    const resolve = guardResolver.current;
    guardResolver.current = null;
    resolve?.(value);
  }, []);

  const guardFn = useRef<(reason: string) => boolean | Promise<boolean>>(() => true);
  guardFn.current = (reason: string) => {
    if (!dirtyRef.current || !pathRef.current) return true;
    return requestGuard(reason);
  };

  useEffect(() => {
    onRegisterGuard?.((reason) => guardFn.current(reason));
    return () => onRegisterGuard?.(null);
  }, [onRegisterGuard]);

  const loadScan = useCallback(async () => {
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
      const { scan: res } = await call('novel_scan', { novelId: ws }, ctrl.signal);
      if (!mounted.current || gen !== scanGen.current) return;
      setScan(res);
      setScanReason(res?.reason === 'permission' ? 'permission' : res?.exists === false ? 'missing' : '');
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!mounted.current || gen !== scanGen.current) return;
      setError(err?.message || t('novelScanFailed'));
    } finally {
      if (mounted.current && gen === scanGen.current) setScanLoading(false);
    }
  }, [call, t]);

  const loadStatus = useCallback(async () => {
    const ws = workspaceRef.current;
    if (!ws) {
      setStatus(null);
      return;
    }
    const gen = ++statusGen.current;
    statusAbort.current?.abort();
    const ctrl = new AbortController();
    statusAbort.current = ctrl;
    setStatusLoading(true);
    try {
      const res = await call('novel_status', { novelId: ws }, ctrl.signal);
      if (!mounted.current || gen !== statusGen.current) return;
      setStatus(res);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!mounted.current || gen !== statusGen.current) return;
      setError(err?.message || t('novelStatusFailed'));
    } finally {
      if (mounted.current && gen === statusGen.current) setStatusLoading(false);
    }
  }, [call, t]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadStatus(), loadScan()]);
  }, [loadScan, loadStatus]);

  const openFile = useCallback(async (relPath: string, opts: { auto?: boolean } = {}) => {
    const ws = workspaceRef.current;
    if (!ws || !relPath) return;
    if (!opts.auto) autoOpened.current = ws;
    if (!opts.auto && dirtyRef.current && pathRef.current && relPath !== pathRef.current) {
      const ok = await requestGuard('chapter');
      if (!ok) return;
    }
    const gen = ++readGen.current;
    readAbort.current?.abort();
    const ctrl = new AbortController();
    readAbort.current = ctrl;
    setError('');
    try {
      const res = await call('novel_file_read', { novelId: ws, path: relPath }, ctrl.signal);
      if (!mounted.current || gen !== readGen.current) return;
      const text = typeof res?.content === 'string' ? res.content : '';
      setSelectedPath(relPath);
      setContent(text);
      setSavedContent(text);
      setConflict(null);
      const file = (Array.isArray(scan?.files) ? scan.files : []).find((f: any) => f.path === relPath);
      const readonly = isReadonlyFile(file || { path: relPath });
      if (readonly) setViewMode('read');
      const draft = readDraft(ws, relPath);
      setDraftPrompt(draft && draft.content !== text ? { path: relPath, content: draft.content } : null);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!mounted.current || gen !== readGen.current) return;
      setError(err?.message || t('novelReadFailed'));
    }
  }, [call, t, requestGuard, scan]);

  // 工作区变化：中止在途请求、清空上一个工作区的一切状态
  useEffect(() => {
    scanGen.current += 1;
    statusGen.current += 1;
    readGen.current += 1;
    scanAbort.current?.abort();
    statusAbort.current?.abort();
    readAbort.current?.abort();
    setScan(null);
    setScanReason('');
    setStatus(null);
    setSelectedPath('');
    setContent('');
    setSavedContent('');
    setConflict(null);
    setDraftPrompt(null);
    setError('');
    setFilePanelOpen(false);
    setSelectedRunId('');
    autoOpened.current = '';
    void loadScan();
    void loadStatus();
    return () => {
      scanAbort.current?.abort();
      statusAbort.current?.abort();
      readAbort.current?.abort();
    };
  }, [workspace, loadScan, loadStatus]);

  // 展开文件面板后自动打开一个可读章节（始终只触发一次读取，不重新扫描）
  useEffect(() => {
    if (!workspace || !filePanelOpen || !scan || scanLoading || selectedPath) return;
    if (autoOpened.current === workspace) return;
    autoOpened.current = workspace;
    const files = Array.isArray(scan.files) ? scan.files : [];
    const sorted = files.slice().sort((a: any, b: any) => NATURAL.compare(String(a.path), String(b.path)));
    const preferred = sorted.find((f: any) => f.view === 'body')
      || sorted.find((f: any) => f.ext === '.md' || f.ext === '.txt')
      || sorted[0];
    if (preferred) void openFile(preferred.path, { auto: true });
  }, [filePanelOpen, scan, scanLoading, workspace, selectedPath, openFile]);

  // 当前运行：用户选中优先，否则使用最新 currentRun / runs[0]
  const runs: any[] = Array.isArray(status?.runs) ? status.runs : [];
  const activeRun = useMemo(() => {
    if (selectedRunId) {
      const picked = runs.find((item) => item.runId === selectedRunId);
      if (picked) return picked;
    }
    return status?.currentRun || runs[0] || null;
  }, [runs, status, selectedRunId]);

  // 轮询运行状态：仅 queued/running，终态停止，卸载中止
  useEffect(() => {
    if (!activeRun || !workspace) return undefined;
    if (activeRun.status !== 'queued' && activeRun.status !== 'running') return undefined;
    let cancelled = false;
    let timer = 0;
    const ctrl = new AbortController();
    const targetRunId = activeRun.runId;
    const schedule = (ms: number) => {
      timer = window.setTimeout(() => { void tick(); }, ms);
    };
    const tick = async () => {
      try {
        const res = await call('novel_run_status', { novelId: workspace, runId: targetRunId }, ctrl.signal);
        if (cancelled) return;
        const liveRun = res?.run;
        if (liveRun) {
          setStatus((previous: any) => {
            if (!previous) return previous;
            const previousRuns: any[] = Array.isArray(previous.runs) ? previous.runs : [];
            const nextRuns = previousRuns.slice();
            const index = nextRuns.findIndex((item: any) => item.runId === liveRun.runId);
            if (index >= 0) nextRuns[index] = liveRun;
            else nextRuns.unshift(liveRun);
            return {
              ...previous,
              runs: nextRuns,
              currentRun: previous.currentRun?.runId === liveRun.runId ? liveRun : previous.currentRun,
              pendingProjection: liveRun.status === 'projection_pending' ? true : previous.pendingProjection,
            };
          });
          if (liveRun.status !== 'queued' && liveRun.status !== 'running') {
            void refreshAll();
            return;
          }
        }
        schedule(1500);
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        schedule(3000);
      }
    };
    schedule(1500);
    return () => {
      cancelled = true;
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [workspace, activeRun?.runId, activeRun?.status, call, refreshAll]);

  // 根据初始化状态与动作默认章节
  useEffect(() => {
    if (!status?.initialized) return;
    setChapter(action === 'write_next' ? (status.nextChapter || 1) : Math.max(1, status.lastChapter || 1));
  }, [workspace, action, status?.initialized, status?.nextChapter, status?.lastChapter]);

  const handleSave = async (opts: { force?: boolean; saveAs?: string } = {}): Promise<boolean> => {
    const ws = workspaceRef.current;
    const target = opts.saveAs || pathRef.current;
    if (!ws || !target) return false;
    const file = (Array.isArray(scan?.files) ? scan.files : []).find((f: any) => f.path === target);
    if (!opts.saveAs && isReadonlyFile(file || { path: target })) return false;
    setBusy(true);
    setError('');
    const gen = ++writeGen.current;
    writeAbort.current?.abort();
    const ctrl = new AbortController();
    writeAbort.current = ctrl;
    try {
      if (!opts.force && !opts.saveAs) {
        let disk: string;
        try {
          const res = await call('novel_file_read', { novelId: ws, path: target }, ctrl.signal);
          disk = typeof res?.content === 'string' ? res.content : '';
        } catch (cause: any) {
          if (cause?.name === 'AbortError') return false;
          if (!mounted.current || gen !== writeGen.current) return false;
          setConflict({ disk: null, reason: cause?.message || t('novelConflictUnknown') });
          return false;
        }
        if (disk !== savedRef.current) {
          if (!mounted.current || gen !== writeGen.current) return false;
          setConflict({ disk, reason: t('novelConflictExternal') });
          return false;
        }
      }
      await call('novel_file_write', { novelId: ws, path: target, content: contentRef.current }, ctrl.signal);
      if (!mounted.current || gen !== writeGen.current) return true;
      clearDraftByKey(draftKey(ws, target));
      pendingDraft.current = null;
      setSavedContent(contentRef.current);
      setConflict(null);
      if (opts.saveAs) setSelectedPath(target);
      say(`${t('saveSuccess')}: ${target}`);
      void refreshAll();
      return true;
    } catch (err: any) {
      if (err?.name === 'AbortError') return false;
      if (mounted.current) setError(err?.message || t('saveFailed'));
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleSend = async () => {
    if (submittingRef.current || submitBusy) return;
    if (!canSubmit) {
      if (errorReason) say(errorReason);
      return;
    }
    submittingRef.current = true;
    setSubmitBusy(true);
    setError('');
    try {
      let sessionId: string | null = null;
      if (onPickSession) sessionId = await onPickSession();
      if (!sessionId || !mounted.current) return;
      const res = await call('novel_run_start', {
        novelId: workspace,
        runAction: action,
        chapter,
        instruction: prompt.trim(),
        sessionId,
      });
      if (!mounted.current) return;
      if (res?.run?.runId) setSelectedRunId(res.run.runId);
      setPrompt('');
      await refreshAll();
    } catch (err: any) {
      if (mounted.current) setError(err?.message || t('novelRunStartFailed'));
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitBusy(false);
    }
  };

  const handleResume = async () => {
    if (!activeRun) return;
    setError('');
    try {
      const res = await call('novel_run_resume', { novelId: workspace, runId: activeRun.runId });
      if (res?.run?.runId) setSelectedRunId(res.run.runId);
      await refreshAll();
    } catch (err: any) {
      if (mounted.current) setError(err?.message || t('novelRunResumeFailed'));
    }
  };

  const handleCancel = async () => {
    if (!activeRun) return;
    setError('');
    try {
      await call('novel_run_cancel', { novelId: workspace, runId: activeRun.runId });
      await refreshAll();
    } catch (err: any) {
      if (mounted.current) setError(err?.message || t('novelRunCancelFailed'));
    }
  };

  const handleRebuild = async () => {
    setError('');
    try {
      await call('novel_project_rebuild', { novelId: workspace, runId: activeRun?.runId });
      await refreshAll();
      say(t('novelProjectionRebuilt'));
    } catch (err: any) {
      if (mounted.current) setError(err?.message || t('novelProjectionRebuildFailed'));
    }
  };

  const handleOpenArtifact = (runId: string, name: string) => {
    setFilePanelOpen(true);
    void openFile(`.novel/runs/${runId}/${name}`);
  };

  const handleSelectRun = (runId: string) => {
    setSelectedRunId(runId);
  };

  const files: any[] = useMemo(() => (Array.isArray(scan?.files) ? scan.files : []), [scan]);
  const sortedFiles = useMemo(
    () => files.slice().sort((a: any, b: any) => NATURAL.compare(String(a.path), String(b.path))),
    [files],
  );
  const grouped = useMemo(() => {
    return GROUP_LABELS.map((g) => ({
      ...g,
      items: sortedFiles.filter((f: any) => inferView(f) === g.view),
    })).filter((g) => g.items.length > 0);
  }, [sortedFiles]);

  const bodyChapters = useMemo(() => sortedFiles.filter((f: any) => inferView(f) === 'body'), [sortedFiles]);
  const chapterIndex = bodyChapters.findIndex((f: any) => f.path === selectedPath);
  const prevChapter = chapterIndex > 0 ? bodyChapters[chapterIndex - 1] : null;
  const nextChapter = chapterIndex >= 0 && chapterIndex < bodyChapters.length - 1 ? bodyChapters[chapterIndex + 1] : null;
  const currentWords = useMemo(() => content.replace(/\s+/g, '').length, [content]);
  const totalWords = status?.counts?.totalWords ?? scan?.summary?.totalWords ?? 0;
  const selectedFile = files.find((f: any) => f.path === selectedPath);
  const selectedReadonly = isReadonlyFile(selectedFile || { path: selectedPath });

  const initialized = Boolean(status?.initialized);
  const stateRevision = status?.stateRevision ?? 0;
  const lastChapter = status?.lastChapter ?? 0;
  const nextChapterNumber = status?.nextChapter ?? 1;
  const maxChapter = Math.max(1, status?.maxChapter ?? Math.max(lastChapter, nextChapterNumber));
  const outlineForChapter = (Array.isArray(status?.outlines) ? status.outlines : []).find((item: any) => item.chapter === chapter)
    || (chapter === nextChapterNumber ? status?.outline : null);
  const outlineReady = Boolean(outlineForChapter?.ready);
  const outlinePath = outlineForChapter?.path || `大纲/细纲_第${String(chapter).padStart(3, '0')}章.md`;
  const runBusy = activeRun?.status === 'queued' || activeRun?.status === 'running';
  const runAwaiting = activeRun?.status === 'awaiting_commit';
  const pendingProjection = Boolean(status?.pendingProjection) || activeRun?.status === 'projection_pending';

  let errorReason = '';
  if (!initialized) errorReason = t('novelNotInitialized');
  else if (!outlineReady) errorReason = t('novelOutlineMissing');
  else if (!prompt.trim()) errorReason = t('novelPromptRequired');
  else if (runBusy) errorReason = t('novelRunInProgress');
  else if (runAwaiting) errorReason = t('novelAwaitingCommit');
  else if (pendingProjection) errorReason = t('novelProjectionPending');
  else if (submitBusy) errorReason = t('novelSubmitting');
  const canSubmit = !errorReason;

  const actionOptions: SelectOption[] = [
    { value: 'write_next', label: t('novelActionWriteNext'), description: t('novelActionWriteNextDesc') },
    { value: 'rewrite_chapter', label: t('novelActionRewrite'), description: t('novelActionRewriteDesc') },
    { value: 'review_chapter', label: t('novelActionReview'), description: t('novelActionReviewDesc') },
  ];
  const chapterOptions: SelectOption[] = Array.from({ length: Math.max(1, maxChapter) }, (_, i) => i + 1).map((n) => ({
    value: String(n),
    label: `${t('novelChapterPrefix')} ${String(n).padStart(3, '0')} ${t('novelChapterSuffix')}`,
    description: n === nextChapterNumber ? t('novelNextChapterHint') : '',
  }));
  const bookTitle = title;

  const locateOutline = () => {
    if (outlineForChapter?.path) {
      setFilePanelOpen(true);
      void openFile(outlineForChapter.path);
    } else {
      say(`${t('novelOutlineMissingLocate')} ${outlinePath}`);
      setFilePanelOpen(true);
    }
  };

  const filePanel = files.length > 0 ? (
    <section className="mc-novel-files">
      <div className="mc-gallery-head">
        <button
          type="button"
          className="mc-btn"
          aria-expanded={filePanelOpen}
          onClick={() => setFilePanelOpen((open) => !open)}
        >
          {filePanelOpen ? t('novelCollapseFiles') : t('novelExpandFiles')}
        </button>
        <span className="mc-status-pill">{t('novelTotalWords')} {totalWords}</span>
        <span className="mc-status-pill">{t('novelChapterCount')} {status?.counts?.chapterCount ?? bodyChapters.length}</span>
        <span className="mc-meta">{t('novelFilesHint')}</span>
      </div>
      {filePanelOpen ? (
        <div className="mc-split files-first">
          <div className="mc-pane">
            <div className="mc-pane-head">
              <span>{t('novelTreeTitle')}</span>
              <span className="mc-meta">{files.length}</span>
            </div>
            <div className="mc-pane-body tight">
              {grouped.map((g) => (
                <div key={g.view} className="mc-file-group" data-view={g.view}>
                  <div className="mc-group-head">
                    <span>{t(g.titleKey)}</span>
                    <span>{g.items.length}</span>
                  </div>
                  {g.items.map((f: any) => (
                    <button
                      key={f.path}
                      type="button"
                      className="mc-file-btn"
                      aria-current={selectedPath === f.path ? 'true' : undefined}
                      onClick={() => void openFile(f.path)}
                    >
                      <span className="mc-ellipsis">{f.name}</span>
                      <span className="mc-file-meta">
                        {isReadonlyFile(f) ? <span className="mc-readonly-tag">{t('novelReadonly')}</span> : null}
                        {typeof f.words === 'number' ? `${f.words} ${t('novelWordsUnit')}` : `${Math.max(1, Math.round((f.size || 0) / 1024))}KB`}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="mc-pane">
            <div className="mc-pane-head wrap">
              <div className="mc-row">
                <span>{selectedPath || t('novelNoFile')}{dirty ? ' *' : ''}</span>
                {selectedPath ? <span className="mc-meta">({currentWords} {t('novelWordsUnit')})</span> : null}
                {selectedReadonly ? <span className="mc-readonly-tag">{t(readonlyNoteKey(selectedFile || { path: selectedPath }))}</span> : null}
              </div>
              <div className="mc-row gap-6">
                <button type="button" className={`mc-btn${viewMode === 'read' ? ' active' : ''}`} onClick={() => setViewMode('read')}>
                  {t('novelReadView')}
                </button>
                <button
                  type="button"
                  className={`mc-btn${viewMode === 'edit' ? ' active' : ''}`}
                  disabled={selectedReadonly || !selectedPath}
                  onClick={() => setViewMode('edit')}
                >
                  {t('novelEditView')}
                </button>
                <button
                  type="button"
                  className="mc-btn"
                  disabled={!prevChapter || busy}
                  onClick={() => prevChapter && void openFile(prevChapter.path)}
                >
                  {t('novelPrevChapter')}
                </button>
                <button
                  type="button"
                  className="mc-btn"
                  disabled={!nextChapter || busy}
                  onClick={() => nextChapter && void openFile(nextChapter.path)}
                >
                  {t('novelNextChapter')}
                </button>
                {selectedPath && viewMode === 'edit' && !selectedReadonly ? (
                  <button type="button" className="mc-btn primary" disabled={busy || !dirty} onClick={() => void handleSave()}>
                    {t('novelSave')}
                  </button>
                ) : null}
              </div>
            </div>
            <div className="mc-pane-body">
              {selectedReadonly ? (
                <div className="mc-notice info">{t(readonlyNoteKey(selectedFile || { path: selectedPath }))}</div>
              ) : null}
              {viewMode === 'read' || selectedReadonly ? (
                <MarkdownReader content={content} />
              ) : (
                <textarea
                  ref={editorRef}
                  className="mc-editor"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault();
                      if (dirty) void handleSave();
                    }
                  }}
                  placeholder={t('novelEditorPlaceholder')}
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  ) : null;

  return (
    <div className="mc-wrap">
      {error ? <div className="mc-notice error" role="alert">
        {error}{' '}
        <button type="button" className="mc-btn compact" onClick={() => { setError(''); void refreshAll(); }}>{t('refresh')}</button>
      </div> : null}

      {workspace && scanReason ? (
        <div className="mc-empty">
          <strong>{scanReason === 'permission' ? t('workspaceNoPermission') : t('workspaceNotFound')}</strong>
          <button type="button" className="mc-btn" onClick={() => void refreshAll()}>{t('refresh')}</button>
        </div>
      ) : null}

      {workspace && !scanReason && !status && (scanLoading || statusLoading) ? (
        <div className="mc-empty">
          <span>{t('workspaceLoading')}</span>
        </div>
      ) : null}

      {workspace && !scanReason && status && !initialized ? (
        <>
          <div className="mc-empty mc-novel-init">
            <strong>{status.stateError || t('novelLibraryUnavailable')}</strong>
            <button type="button" className="mc-btn" onClick={() => void refreshAll()}>{t('refresh')}</button>
          </div>
          {filePanel}
        </>
      ) : null}

      {workspace && !scanReason && initialized ? (
        <>
          <section className="mc-hero compact">
            <h1>{t('novelGreeting')}</h1>
            <p>{t('novelGreetingSubtitle')}</p>
          </section>

          <section className="mc-composer mc-novel-composer">
            <div className="mc-composer-top">
              <div className="mc-ref-strip mc-novel-context" aria-label={t('novelContextLabel')}>
                <span className="mc-ref-chip" data-chip="book" title={bookTitle}>
                  {t('novelContextBook')} · {bookTitle}
                </span>
                <span className="mc-ref-chip" data-chip="chapter">
                  {t('novelContextChapter')} {String(chapter).padStart(3, '0')}
                </span>
                <span className="mc-ref-chip" data-chip="revision">
                  rev {stateRevision}
                </span>
                <span className="mc-ref-chip" data-chip="foreshadows">
                  {t('novelContextForeshadows')} {status?.openForeshadows ?? 0}
                </span>
                <span className={`mc-ref-chip ${outlineReady ? 'good' : 'warn'}`} data-chip="outline">
                  {t('novelContextOutline')} {outlineReady ? (outlineForChapter?.path || outlinePath) : t('novelOutlineMissingShort')}
                  {outlineReady ? ' ✓' : ' ✗'}
                </span>
                <span className="mc-ref-chip" data-chip="progress">
                  {t('novelContextProgress')} {lastChapter}
                </span>
              </div>

              <div className="mc-ai-input">
                <textarea
                  className="mc-textarea"
                  value={prompt}
                  readOnly={submitBusy}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={t('novelPromptPlaceholder')}
                  aria-label={t('novelPromptLabel')}
                />
              </div>
            </div>

            {!outlineReady ? (
              <div className="mc-notice warning">
                <span>{t('novelOutlineMissing')}</span>
                <button type="button" className="mc-btn compact" onClick={locateOutline}>{t('novelLocateOutline')}</button>
              </div>
            ) : null}

            <div className="mc-composer-bar">
              <JimengSelect
                label={t('novelActionLabel')}
                hideLabel
                value={action}
                options={actionOptions}
                width={200}
                onChange={(value) => setAction(value === 'rewrite_chapter' ? 'rewrite_chapter' : value === 'review_chapter' ? 'review_chapter' : 'write_next')}
                ariaLabel={t('novelActionLabel')}
              />
              <JimengSelect
                label={t('novelChapterLabel')}
                hideLabel
                value={String(chapter)}
                options={chapterOptions}
                width={170}
                onChange={(value) => setChapter(Number(value) || 1)}
                ariaLabel={t('novelChapterLabel')}
              />
              <span className="mc-meta mc-novel-run-hint" data-novel-submit-hint>
                {canSubmit ? t('novelReadyHint') : errorReason}
              </span>
              <button
                type="button"
                className="mc-send-circle"
                disabled={!canSubmit}
                aria-disabled={!canSubmit}
                onClick={() => void handleSend()}
              >
                {submitBusy ? t('novelSubmitting') : t('novelSend')}
              </button>
            </div>
          </section>

          <section className="mc-ideas">
            <span className="mc-section-label">{t('novelIdeasLabel')}:</span>
            {PROMPT_IDEAS.map((idea) => (
              <button
                key={idea.key}
                type="button"
                className="mc-idea"
                title={t(idea.key)}
                onClick={() => setPrompt(t(idea.promptKey))}
              >
                {t(idea.key)}
              </button>
            ))}
          </section>

          <NovelRunPanel
            t={t}
            novelId={workspace}
            call={call}
            run={activeRun}
            runs={runs}
            onSelectRun={handleSelectRun}
            onResume={() => void handleResume()}
            onCancel={() => void handleCancel()}
            onRebuild={() => void handleRebuild()}
            onOpenConversation={onOpenConversation}
            onOpenArtifact={handleOpenArtifact}
            onRefresh={refreshAll}
            say={say}
          />

          {bodyChapters.length > 0 ? (
            <section className="mc-gallery mc-project-gallery">
              <div className="mc-gallery-head">
                <h2>{t('novelChaptersTitle')} ({bodyChapters.length})</h2>
              </div>
              <div className="mc-project-grid">
                {bodyChapters.map((file: any, index: number) => {
                  const chapterNumber = Number(String(file.name).match(/第\s*(\d+)\s*章/)?.[1] || index + 1);
                  const chapterMeta = (Array.isArray(status?.chapters) ? status.chapters : []).find((c: any) => c.path === file.path);
                  const selected = file.path === selectedPath;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      className={`mc-project-card novel${selected ? ' selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => {
                        setFilePanelOpen(true);
                        void openFile(file.path);
                      }}
                    >
                      <span className="mc-novel-card-index">{String(chapterNumber).padStart(2, '0')}</span>
                      <span className="mc-project-body">
                        <strong className="mc-ellipsis">{file.name}</strong>
                        <code className="mc-project-path">{file.path}</code>
                        <span className="mc-project-status ready">
                          {typeof file.words === 'number' ? `${file.words} ${t('novelWordsUnit')}` : `${Math.max(1, Math.round((file.size || 0) / 1024))} KB`}
                          {chapterMeta?.state_revision !== undefined ? ` · rev ${chapterMeta.state_revision}` : ''}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {filePanel}
        </>
      ) : null}

      {guardPrompt ? (
        <PromptDialog
          title={t('novelUnsavedTitle')}
          description={t('novelUnsavedDesc')}
          onDismiss={() => settleGuard(false)}
          actions={[
            {
              key: 'save',
              label: t('novelUnsavedSave'),
              primary: true,
              disabled: busy,
              onClick: () => { void (async () => settleGuard(await handleSave()))(); },
            },
            {
              key: 'discard',
              label: t('novelUnsavedDiscard'),
              danger: true,
              onClick: () => {
                const ws = workspaceRef.current;
                const path = pathRef.current;
                if (ws && path) clearDraftByKey(draftKey(ws, path));
                pendingDraft.current = null;
                settleGuard(true);
              },
            },
            { key: 'cancel', label: t('novelUnsavedCancel'), onClick: () => settleGuard(false) },
          ]}
        />
      ) : null}

      {draftPrompt ? (
        <PromptDialog
          title={t('novelDraftTitle')}
          description={t('novelDraftDesc')}
          onDismiss={() => setDraftPrompt(null)}
          actions={[
            {
              key: 'restore',
              label: t('novelDraftRestore'),
              primary: true,
              onClick: () => {
                setContent(draftPrompt.content);
                setDraftPrompt(null);
              },
            },
            {
              key: 'drop',
              label: t('novelDraftDiscard'),
              onClick: () => {
                clearDraftByKey(draftKey(workspaceRef.current, draftPrompt.path));
                pendingDraft.current = null;
                setDraftPrompt(null);
              },
            },
          ]}
        />
      ) : null}

      {conflict ? (
        <PromptDialog
          title={t('novelConflictTitle')}
          description={conflict.reason}
          onDismiss={() => setConflict(null)}
          actions={[
            {
              key: 'overwrite',
              label: t('novelConflictOverwrite'),
              danger: true,
              disabled: busy,
              onClick: () => { void handleSave({ force: true }); },
            },
            {
              key: 'reload',
              label: t('novelConflictDiscard'),
              disabled: busy || conflict.disk === null,
              onClick: () => {
                if (conflict.disk !== null) {
                  setContent(conflict.disk);
                  setSavedContent(conflict.disk);
                  clearDraftByKey(draftKey(workspaceRef.current, pathRef.current));
                  pendingDraft.current = null;
                }
                setConflict(null);
              },
            },
            {
              key: 'save-as',
              label: t('novelConflictSaveAs'),
              primary: true,
              disabled: busy,
              onClick: () => { void handleSave({ saveAs: copyPathOf(pathRef.current) }); },
            },
            { key: 'cancel', label: t('novelUnsavedCancel'), onClick: () => setConflict(null) },
          ]}
        />
      ) : null}

    </div>
  );
}
