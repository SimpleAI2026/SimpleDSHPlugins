import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { MarkdownReader } from '../../ui/MarkdownReader.tsx';
import { Modal } from '../../ui/Modal.tsx';
import { JimengSelect, type SelectOption } from '../../ui/JimengSelect.tsx';
import { isNovelTemplateId, isScriptNovelTemplate, novelTemplateLabelKey } from '../../../shared/novel-template.ts';
import { NovelRunPanel } from './NovelRunPanel.tsx';
import { NovelQuickGenerate } from './NovelQuickGenerate.tsx';
import { NovelPromptField } from './NovelPromptField.tsx';
import { novelSessionMessage } from './novel-session-message.ts';
import { errorMessage, formatNovelText, normalizeNovelChapters, type NovelChapterSummary } from './novel-library-model.ts';
import { copyPathOf, isReadonlyFile, useNovelFileBuffer } from './useNovelFileBuffer.ts';

interface Props {
  t: (key: string) => string;
  novelId: string;
  title: string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  onPickSession?: (purpose?: 'generate' | 'choose') => Promise<string | null>;
  onOpenConversation: (sessionId: string) => void;
  say: (msg: string) => void;
  onRegisterGuard?: (guard: ((reason: string) => boolean | Promise<boolean>) | null) => void;
  /** The session's title as DSH shows it; raw ids are not names. */
  sessionLabel: (sessionId: string) => string;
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
const PROMPT_PREFIX = 'mycreator.novel.prompt.v1';
const PROMPT_IDEAS = [
  { key: 'novelIdeaNext', promptKey: 'novelIdeaNextPrompt' },
  { key: 'novelIdeaReview', promptKey: 'novelIdeaReviewPrompt' },
  { key: 'novelIdeaConflict', promptKey: 'novelIdeaConflictPrompt' },
  { key: 'novelIdeaDeai', promptKey: 'novelIdeaDeaiPrompt' },
  { key: 'novelIdeaOutline', promptKey: 'novelIdeaOutlinePrompt' },
];

interface CommittedChapter extends NovelChapterSummary {
  path: string;
  words: number;
}

type CommittedSummary = { state: 'loading' } | { state: 'failed'; message: string }
  | { state: 'ready'; chapters: CommittedChapter[]; counts: { chapterCount: number; totalWords: number } };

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
  return (
    <Modal className="mc-confirm-modal" label={title} onClose={onDismiss}>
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
    </Modal>
  );
}

export function NovelWorkbench(props: Props) {
  return <NovelWorkDetail key={props.novelId} {...props} />;
}

function NovelWorkDetail({
  t,
  novelId: workspace,
  title,
  call,
  onPickSession,
  onOpenConversation,
  say,
  onRegisterGuard,
  sessionLabel,
}: Props) {
  const [scan, setScan] = useState<any>(null);
  const [scanReason, setScanReason] = useState<'' | 'missing' | 'permission'>('');
  const [scanLoading, setScanLoading] = useState(false);
  const [status, setStatus] = useState<any>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [committed, setCommitted] = useState<CommittedSummary>({ state: 'loading' });
  const [filePanelOpen, setFilePanelOpen] = useState(true);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState(() => readLocalPrompt(workspace));
  const [action, setAction] = useState<'write_next' | 'rewrite_chapter' | 'review_chapter'>('write_next');
  const [chapter, setChapter] = useState(1);
  const [selectedRunId, setSelectedRunId] = useState('');

  const mounted = useRef(true);
  const scanGen = useRef(0);
  const statusGen = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  const statusAbort = useRef<AbortController | null>(null);
  const summaryAbort = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);
  const surfacedOutline = useRef('');
  /** The run action whose request is on its way; a second click must not repeat it. */
  const [runOp, setRunOp] = useState<'' | 'resume' | 'cancel' | 'rebuild'>('');
  const runOpRef = useRef(false);
  const [confirmCancel, setConfirmCancel] = useState('');
  const [reveal, setReveal] = useState(0);
  const viewerRef = useRef<HTMLDivElement>(null);
  const [replacedPrompt, setReplacedPrompt] = useState<{ previous: string; applied: string } | null>(null);
  const filePanelId = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      scanAbort.current?.abort();
      statusAbort.current?.abort();
      summaryAbort.current?.abort();
    };
  }, []);

  // 作品 ID 是详情的挂载边界，提示词和文件草稿不跨作品。
  useEffect(() => {
    if (!workspace) return;
    writeLocalPrompt(workspace, prompt);
  }, [prompt, workspace]);

  const savedHandler = useRef<() => void>(() => {});
  const {
    selectedPath, content, updateContent, dirty, viewMode, setViewMode, fileLoading, busy,
    conflict, setConflict, draftPrompt, setDraftPrompt, guardPrompt, settleGuard,
    editorRef, pathRef, autoPreviewDone, discardCurrentEdit, restoreDraft, dropDraft,
    openFile, reloadOpenFile, cancelOpen, handleSave,
  } = useNovelFileBuffer({ workspace, t, call, scan, say, setError, onRegisterGuard, onSaved: savedHandler });

  const loadScan = useCallback(async () => {
    if (!workspace || !mounted.current) return;
    const gen = ++scanGen.current;
    scanAbort.current?.abort();
    const ctrl = new AbortController();
    scanAbort.current = ctrl;
    setScanLoading(true);
    try {
      const { scan: res } = await call('novel_scan', { novelId: workspace }, ctrl.signal);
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
  }, [workspace, call, t]);

  const loadStatus = useCallback(async () => {
    if (!workspace || !mounted.current) return;
    const gen = ++statusGen.current;
    statusAbort.current?.abort();
    const ctrl = new AbortController();
    statusAbort.current = ctrl;
    setStatusLoading(true);
    try {
      const res = await call('novel_status', { novelId: workspace }, ctrl.signal);
      if (!mounted.current || gen !== statusGen.current) return;
      setStatus(res);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!mounted.current || gen !== statusGen.current) return;
      setError(err?.message || t('novelStatusFailed'));
    } finally {
      if (mounted.current && gen === statusGen.current) setStatusLoading(false);
    }
  }, [workspace, call, t]);

  const refreshRunWorkspace = useCallback(async () => {
    await Promise.all([loadStatus(), loadScan()]);
  }, [loadScan, loadStatus]);

  const loadCommitted = useCallback(async () => {
    if (!workspace || !mounted.current) return;
    summaryAbort.current?.abort();
    const ctrl = new AbortController();
    summaryAbort.current = ctrl;
    const unavailable = t('novelCommittedSummaryFailed');
    setCommitted({ state: 'loading' });
    try {
      const res = await call('novel_committed_summary', { novelId: workspace }, ctrl.signal);
      if (!mounted.current || ctrl.signal.aborted) return;
      const chapters = normalizeNovelChapters(res?.chapters, unavailable) as CommittedChapter[];
      const counts = res?.counts;
      if (!counts || counts.chapterCount !== chapters.length || !Number.isSafeInteger(counts.totalWords) || counts.totalWords < 0
        || chapters.some((entry) => typeof entry.path !== 'string' || !entry.path || !Number.isSafeInteger(entry.words) || entry.words < 0)
        || new Set(chapters.map((entry) => entry.path)).size !== chapters.length) {
        throw new Error(unavailable);
      }
      setCommitted({ state: 'ready', chapters, counts });
    } catch (cause: unknown) {
      if (!mounted.current || ctrl.signal.aborted) return;
      setCommitted({ state: 'failed', message: errorMessage(cause, unavailable) });
    }
  }, [workspace, call, t]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshRunWorkspace(), loadCommitted(), reloadOpenFile()]);
  }, [refreshRunWorkspace, loadCommitted, reloadOpenFile]);
  savedHandler.current = () => { void refreshAll(); };

  useEffect(() => { void refreshAll(); }, [refreshAll]);

  const toggleFilePanel = () => {
    if (filePanelOpen) cancelOpen();
    setFilePanelOpen(!filePanelOpen);
  };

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
            // 只有已提交的终态需要更新正式摘要；进行中的轮询不核对磁盘章节。
            void (liveRun.stages?.commit?.status === 'succeeded' ? refreshAll() : refreshRunWorkspace());
            return;
          }
          const outlineKey = liveRun.quickRequest && liveRun.artifacts?.includes('brief-candidate.json')
            && liveRun.stages?.brief?.status === 'succeeded' && liveRun.outlinePath
            ? `${liveRun.runId}:${liveRun.outlinePath}` : '';
          if (outlineKey && surfacedOutline.current !== outlineKey) {
            surfacedOutline.current = outlineKey;
            void loadScan();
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
  }, [workspace, activeRun?.runId, activeRun?.status, call, refreshAll, refreshRunWorkspace, loadScan]);

  // 根据初始化状态与动作默认章节
  useEffect(() => {
    if (!status?.initialized) return;
    setChapter(action === 'write_next' ? (status.nextChapter || 1) : Math.max(1, status.lastChapter || 1));
  }, [workspace, action, status?.initialized, status?.nextChapter, status?.lastChapter]);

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
      await refreshRunWorkspace();
    } catch (err: any) {
      if (mounted.current) setError(err?.message || t('novelRunStartFailed'));
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitBusy(false);
    }
  };

  const runAction = async (op: 'resume' | 'cancel' | 'rebuild', work: () => Promise<void>, failure: (error: any) => string) => {
    if (runOpRef.current) return;
    runOpRef.current = true;
    setRunOp(op);
    setError('');
    try {
      await work();
    } catch (err: any) {
      if (mounted.current) setError(failure(err));
    } finally {
      runOpRef.current = false;
      if (mounted.current) setRunOp('');
    }
  };

  const handleResume = () => {
    if (!activeRun) return;
    // A resumed run reads the manuscript from disk.
    if (dirty) { say(t('novelSaveBeforeRun')); return; }
    void runAction('resume', async () => {
      const res = await call('novel_run_resume', { novelId: workspace, runId: activeRun.runId });
      if (res?.run?.runId) setSelectedRunId(res.run.runId);
      await refreshRunWorkspace();
    }, (err) => novelSessionMessage(t, err) || t('novelRunResumeFailed'));
  };

  const handleCancel = (runId: string) => {
    void runAction('cancel', async () => {
      await call('novel_run_cancel', { novelId: workspace, runId });
      await refreshRunWorkspace();
    }, (err) => err?.message || t('novelRunCancelFailed'));
  };

  const handleRebuild = () => {
    void runAction('rebuild', async () => {
      await call('novel_project_rebuild', { novelId: workspace, runId: activeRun?.runId });
      await refreshAll();
      say(t('novelProjectionRebuilt'));
    }, (err) => err?.message || t('novelProjectionRebuildFailed'));
  };

  // Content opened from higher up on the page would otherwise appear off screen.
  const openAndReveal = (path: string) => {
    setFilePanelOpen(true);
    setReveal((current) => current + 1);
    void openFile(path);
  };
  useEffect(() => {
    if (reveal) viewerRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [reveal]);

  const handleOpenArtifact = (runId: string, name: string) => {
    openAndReveal(`.novel/runs/${runId}/${name}`);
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

  const committedChapters = committed.state === 'ready' ? committed.chapters : [];
  const committedPaths = useMemo(() => new Set(committed.state === 'ready' ? committed.chapters.map((item) => item.path) : []), [committed]);
  const chapterIndex = committedChapters.findIndex((item) => item.path === selectedPath);
  const prevChapter = chapterIndex > 0 ? committedChapters[chapterIndex - 1] : null;
  const nextChapter = chapterIndex >= 0 && chapterIndex < committedChapters.length - 1 ? committedChapters[chapterIndex + 1] : null;
  const currentWords = useMemo(() => content.replace(/\s+/g, '').length, [content]);
  const selectedFile = files.find((f: any) => f.path === selectedPath);
  const selectedReadonly = isReadonlyFile(selectedFile || { path: selectedPath });

  // 只做一次自动预览；无候选时，允许后续刷新提供候选，人工选择或收起则停止自动选择。
  useEffect(() => {
    if (!filePanelOpen || !scan || scanReason || scanLoading || statusLoading
      || committed.state === 'loading' || autoPreviewDone.current || pathRef.current) return;
    const readable = sortedFiles.filter((file) => /\.(?:md|txt)$/i.test(file.path) && !isReadonlyFile(file)
      && !(typeof file.size === 'number' && file.size > 512 * 1024));
    const outlines = readable.filter((file) => inferView(file) === 'outline');
    const firstOutline = isNovelTemplateId(status?.templateId)
      ? outlines.find((file) => /(?:^|\/)细纲_第0*1章\.md$/i.test(file.path)) : null;
    const candidates = [...new Set([
      committed.state === 'ready' ? committed.chapters[0]?.path : undefined,
      firstOutline?.path, outlines.find((file) => /细纲/.test(file.path))?.path, outlines[0]?.path,
      readable.find((file) => inferView(file) === 'settings')?.path,
    ].filter((path): path is string => typeof path === 'string' && !!path))];
    if (candidates[0]) void openFile(candidates[0], { auto: true, fallbacks: candidates.slice(1) });
  }, [committed, filePanelOpen, openFile, scan, scanLoading, scanReason, sortedFiles, status?.templateId, statusLoading]);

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
  else if (dirty) errorReason = t('novelSaveBeforeRun');
  else if (!prompt.trim()) errorReason = t('novelPromptRequired');
  else if (runBusy) errorReason = t('novelRunInProgress');
  else if (runAwaiting) errorReason = t('novelAwaitingCommit');
  else if (pendingProjection) errorReason = t('novelProjectionPending');
  else if (submitBusy) errorReason = t('novelSubmitting');
  const canSubmit = !errorReason;

  const scriptWork = isScriptNovelTemplate(status?.templateId);
  const actionOptions: SelectOption[] = [
    { value: 'write_next', label: t(scriptWork ? 'novelScriptActionWriteNext' : 'novelActionWriteNext'), description: t(scriptWork ? 'novelScriptActionWriteNextDesc' : 'novelActionWriteNextDesc') },
    { value: 'rewrite_chapter', label: t(scriptWork ? 'novelScriptActionRewrite' : 'novelActionRewrite'), description: t('novelActionRewriteDesc') },
    { value: 'review_chapter', label: t(scriptWork ? 'novelScriptActionReview' : 'novelActionReview'), description: t('novelActionReviewDesc') },
  ];
  const chapterOptions: SelectOption[] = Array.from({ length: Math.max(1, maxChapter) }, (_, i) => i + 1).map((n) => ({
    value: String(n),
    label: scriptWork
      ? formatNovelText(t('novelLibraryEpisodeNumber'), { n })
      : `${t('novelChapterPrefix')} ${String(n).padStart(3, '0')} ${t('novelChapterSuffix')}`,
    description: n === nextChapterNumber ? t(scriptWork ? 'novelNextEpisodeHint' : 'novelNextChapterHint') : '',
  }));
  const bookTitle = title;

  const locateOutline = () => {
    if (outlineForChapter?.path) {
      openAndReveal(outlineForChapter.path);
    } else {
      say(`${t('novelOutlineMissingLocate')} ${outlinePath}`);
      setFilePanelOpen(true);
    }
  };

  const filePanel = (
    <section className="mc-novel-files">
      <div className="mc-gallery-head mc-novel-files-toolbar">
        <button
          type="button"
          className="mc-btn"
          aria-expanded={filePanelOpen}
          aria-controls={filePanelId}
          onClick={toggleFilePanel}
        >
          {filePanelOpen ? t('novelCollapseFiles') : t('novelExpandFiles')}
        </button>
        {committed.state === 'ready' ? <>
          <span className="mc-status-pill">{t('novelTotalWords')} {committed.counts.totalWords}</span>
          <span className="mc-status-pill">{scriptWork ? formatNovelText(t('novelLibraryCountEpisodes'), { n: committed.counts.chapterCount }) : `${t('novelChapterCount')} ${committed.counts.chapterCount}`}</span>
        </> : committed.state === 'failed' ? (
          <span className="mc-meta mc-novel-summary-error" role="status">{t('novelCommittedSummaryFailed')}
            {committed.message !== t('novelCommittedSummaryFailed') ? ` · ${committed.message}` : ''}
          </span>
        ) : <span className="mc-meta" role="status">{t('workspaceLoading')}</span>}
        <button type="button" className="mc-btn" onClick={() => void refreshAll()}>{t('refresh')}</button>
        <span className="mc-meta mc-novel-files-hint">{t('novelFilesHint')}</span>
      </div>
      <div id={filePanelId} hidden={!filePanelOpen}>
        {filePanelOpen ? <div className="mc-split files-first">
          <div className="mc-pane">
            <div className="mc-pane-head">
              <span>{t('novelTreeTitle')}</span>
              <span className="mc-meta">{files.length}</span>
            </div>
            <div className="mc-pane-body tight">
              {!files.length ? <p className="mc-empty-inline">{scanLoading ? t('workspaceLoading') : t('novelFilesEmpty')}</p> : null}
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
                      <span className="mc-ellipsis" title={f.path}>{f.name}</span>
                      <span className="mc-file-meta">
                        {isReadonlyFile(f) ? <span className="mc-readonly-tag">{t('novelReadonly')}</span> : null}
                        {g.view === 'body' && committed.state === 'ready' && !committedPaths.has(f.path)
                          ? <span className="mc-readonly-tag">{t('novelUncommittedFile')}</span> : null}
                        <span>{typeof f.words === 'number' ? `${f.words} ${t('novelWordsUnit')}` : `${Math.max(1, Math.round((f.size || 0) / 1024))} KB`}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="mc-pane" ref={viewerRef}>
            <div className="mc-pane-head wrap">
              <div className="mc-row">
                <span className="mc-novel-file-path">{selectedPath || t('novelNoFile')}{dirty ? ' *' : ''}</span>
                {selectedPath ? <span className="mc-meta">({currentWords} {t('novelWordsUnit')})</span> : null}
                {selectedReadonly ? <span className="mc-readonly-tag">{t(readonlyNoteKey(selectedFile || { path: selectedPath }))}</span> : null}
              </div>
              <div className="mc-row gap-6">
                <button type="button" className={`mc-btn${viewMode === 'read' ? ' active' : ''}`} aria-pressed={viewMode === 'read'} onClick={() => setViewMode('read')}>
                  {t('novelReadView')}
                </button>
                <button
                  type="button"
                  className={`mc-btn${viewMode === 'edit' ? ' active' : ''}`}
                  aria-pressed={viewMode === 'edit'}
                  disabled={selectedReadonly || !selectedPath}
                  onClick={() => {
                    if (draftPrompt?.path === selectedPath) setDraftPrompt({ ...draftPrompt, visible: true });
                    else setViewMode('edit');
                  }}
                >
                  {t('novelEditView')}
                </button>
                <button
                  type="button"
                  className="mc-btn"
                  disabled={!prevChapter || busy}
                  onClick={() => prevChapter && void openFile(prevChapter.path)}
                >
                  {t(scriptWork ? 'novelPrevEpisode' : 'novelPrevChapter')}
                </button>
                <button
                  type="button"
                  className="mc-btn"
                  disabled={!nextChapter || busy}
                  onClick={() => nextChapter && void openFile(nextChapter.path)}
                >
                  {t(scriptWork ? 'novelNextEpisode' : 'novelNextChapter')}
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
              {!selectedPath ? (
                <p className="mc-empty-inline" role="status">{fileLoading ? t('workspaceLoading') : t('novelNoFile')}</p>
              ) : viewMode === 'read' || selectedReadonly ? (
                <MarkdownReader content={content} />
              ) : (
                <textarea
                  ref={editorRef}
                  className="mc-editor"
                  value={content}
                  onChange={(e) => updateContent(e.target.value)}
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
        </div> : null}
      </div>
    </section>
  );

  return (
    <div className="mc-wrap mc-novel-workbench">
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
        </>
      ) : null}

      {workspace && !scanReason && initialized ? (
        <>
          {!isNovelTemplateId(status?.templateId) ? <section className="mc-hero compact">
            <h1>{t('novelGreeting')}</h1>
            <p>{t('novelGreetingSubtitle')}</p>
          </section> : null}

          {isNovelTemplateId(status?.templateId) && initialized ? <NovelQuickGenerate
            novelId={workspace}
            templateLabel={t(novelTemplateLabelKey(status.templateId))}
            t={t}
            call={call}
            status={status}
            scriptMode={scriptWork}
            editorBusy={busy}
            editorDirty={dirty}
            onPickSession={onPickSession}
            onStarted={async (runId, value) => {
              const run = value as { runId?: string; status?: string } | undefined;
              setSelectedRunId(runId);
              if (run?.runId === runId && typeof run.status === 'string') setStatus((previous: any) => previous ? ({
                ...previous, currentRun: run, runs: [run, ...(previous.runs || []).filter((old: any) => old.runId !== runId)],
              }) : previous);
              await refreshAll();
            }}
            onRefresh={refreshAll}
          /> : null}

          <div className="mc-novel-manual">
          <details open={!isNovelTemplateId(status?.templateId)}>
          <summary hidden={!isNovelTemplateId(status?.templateId)}>{t('novelManualWriting')}</summary>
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

              <NovelPromptField
                value={prompt}
                readOnly={submitBusy}
                onChange={(e) => { setReplacedPrompt(null); setPrompt(e.target.value); }}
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

            {replacedPrompt && replacedPrompt.applied === prompt ? (
              <div className="mc-notice mc-row" role="status" data-mc-undo>
                <span>{t('promptReplaced')}</span>
                <button type="button" className="mc-btn compact" onClick={() => { setPrompt(replacedPrompt.previous); setReplacedPrompt(null); }}>{t('undo')}</button>
              </div>
            ) : null}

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
                label={t(scriptWork ? 'novelEpisodeLabel' : 'novelChapterLabel')}
                hideLabel
                value={String(chapter)}
                options={chapterOptions}
                width={170}
                onChange={(value) => setChapter(Number(value) || 1)}
                ariaLabel={t(scriptWork ? 'novelEpisodeLabel' : 'novelChapterLabel')}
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
                disabled={submitBusy}
                onClick={() => {
                  const next = t(idea.promptKey);
                  setReplacedPrompt(prompt.trim() && prompt !== next ? { previous: prompt, applied: next } : null);
                  setPrompt(next);
                }}
              >
                {t(idea.key)}
              </button>
            ))}
          </section>
          </details>
          </div>

          <NovelRunPanel
            t={t}
            novelId={workspace}
            call={call}
            run={activeRun}
            quickStart={isNovelTemplateId(status?.templateId)}
            runs={runs}
            onSelectRun={handleSelectRun}
            onResume={handleResume}
            onCancel={() => { if (activeRun) setConfirmCancel(activeRun.runId); }}
            onRebuild={handleRebuild}
            pending={runOp}
            sessionLabel={sessionLabel}
            onOpenConversation={onOpenConversation}
            onOpenArtifact={handleOpenArtifact}
            onRefresh={refreshAll}
            say={say}
          />

          {committedChapters.length > 0 ? (
            <section className="mc-gallery mc-project-gallery">
              <div className="mc-gallery-head">
                <h2>{t(scriptWork ? 'novelScriptChaptersTitle' : 'novelChaptersTitle')} ({committedChapters.length})</h2>
              </div>
              <div className="mc-project-grid">
                {committedChapters.map((file) => {
                  const selected = file.path === selectedPath;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      className={`mc-project-card novel${selected ? ' selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => openAndReveal(file.path)}
                    >
                      <span className="mc-novel-card-index">{String(file.chapter).padStart(2, '0')}</span>
                      <span className="mc-project-body">
                        <strong className="mc-ellipsis" title={file.title}>{file.title || file.path.split('/').pop()}</strong>
                        <code className="mc-project-path" title={file.path}>{file.path}</code>
                        <span className="mc-project-status ready">{file.words} {t('novelWordsUnit')}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

        </>
      ) : null}

      {workspace && !scanReason && (scan || status || (!scanLoading && error)) ? filePanel : null}

      {confirmCancel ? (
        <PromptDialog
          title={t('novelCancelTitle')}
          description={t('novelCancelDesc')}
          onDismiss={() => setConfirmCancel('')}
          actions={[
            {
              key: 'confirm-cancel',
              label: t('novelCancelRun'),
              danger: true,
              onClick: () => { const runId = confirmCancel; setConfirmCancel(''); handleCancel(runId); },
            },
            { key: 'keep-running', label: t('novelCancelKeep'), onClick: () => setConfirmCancel('') },
          ]}
        />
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
              disabled: busy,
              onClick: () => {
                discardCurrentEdit();
                settleGuard(true);
              },
            },
            { key: 'cancel', label: t('novelUnsavedCancel'), onClick: () => settleGuard(false) },
          ]}
        />
      ) : null}

      {draftPrompt?.visible ? (
        <PromptDialog
          title={t('novelDraftTitle')}
          description={t('novelDraftDesc')}
          onDismiss={() => setDraftPrompt({ ...draftPrompt, visible: false })}
          actions={[
            {
              key: 'restore',
              label: t('novelDraftRestore'),
              primary: true,
              onClick: () => {
                restoreDraft();
              },
            },
            {
              key: 'drop',
              label: t('novelDraftDiscard'),
              onClick: () => {
                dropDraft();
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
                if (conflict.disk !== null) discardCurrentEdit(conflict.disk);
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
