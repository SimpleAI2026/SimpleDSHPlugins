import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MarkdownReader } from '../../ui/MarkdownReader.tsx';
import { AiWaitVeil } from '../../ui/AiWaitVeil.tsx';
import { useDialogFocus } from '../../ui/useDialogFocus.ts';
import type { AiDispatchAdmission, AiDispatchIntent, AiDispatchOutcome } from '../../domain/ai-dispatch.ts';

interface Props {
  t: (key: string) => string;
  workspace: string;
  workspaceRevision: number;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  onAiDispatch: (intent: AiDispatchIntent) => Promise<AiDispatchOutcome>;
  onOpenConversation: (sessionId: string) => void;
  say: (msg: string) => void;
  /** 向外壳登记「离开前确认」守卫：返回 true 允许切换，false 取消 */
  onRegisterGuard?: (guard: ((reason: string) => boolean | Promise<boolean>) | null) => void;
  /** 「重新选择工作区」入口 */
  onPickWorkspace?: () => void;
}

const GROUP_LABELS: Array<{ view: string; titleKey: string }> = [
  { view: 'outline', titleKey: 'novelGroupOutline' },
  { view: 'settings', titleKey: 'novelGroupSettings' },
  { view: 'body', titleKey: 'novelGroupBody' },
  { view: 'timeline', titleKey: 'novelGroupTimeline' },
  { view: 'other', titleKey: 'novelGroupOther' },
];

/** 自然序：第2章 排在 第10章 之前（P5） */
const NATURAL = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

const DRAFT_PREFIX = 'mycreator.novel.draft.v1';

interface DraftRecord {
  content: string;
  savedAt: number;
}

function draftKey(workspace: string, rel: string): string {
  return `${DRAFT_PREFIX}:${workspace}:${rel}`;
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
    /* 存储不可用时静默降级：草稿只是加速恢复，不阻塞保存 */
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

export function NovelWorkbench({ t, workspace, workspaceRevision, call, onAiDispatch, onOpenConversation, say, onRegisterGuard, onPickWorkspace }: Props) {
  const [scan, setScan] = useState<any>(null);
  const [scanReason, setScanReason] = useState<'' | 'missing' | 'permission'>('');
  const [scanLoading, setScanLoading] = useState(false);
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [savedContent, setSavedContent] = useState<string>('');
  const [viewMode, setViewMode] = useState<'read' | 'edit'>('read');
  const [busy, setBusy] = useState(false);
  const [aiPending, setAiPending] = useState(false);
  const [aiSession, setAiSession] = useState<AiDispatchAdmission | null>(null);
  const [error, setError] = useState('');
  const [guardPrompt, setGuardPrompt] = useState<{ reason: string } | null>(null);
  const [draftPrompt, setDraftPrompt] = useState<{ path: string; content: string } | null>(null);
  const [conflict, setConflict] = useState<{ disk: string | null; reason: string } | null>(null);

  const mounted = useRef(true);
  const scanGen = useRef(0);
  const readGen = useRef(0);
  const writeGen = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  const readAbort = useRef<AbortController | null>(null);
  const writeAbort = useRef<AbortController | null>(null);
  const autoOpened = useRef('');
  const guardResolver = useRef<((value: boolean) => void) | null>(null);
  const pendingDraft = useRef<{ key: string; content: string } | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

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

  const handleAiContinue = async () => {
    if (busy || aiPending || !selectedPath) return;
    const targetWorkspace = workspace;
    const targetPath = selectedPath;
    const at = viewMode === 'edit' && editorRef.current
      ? editorRef.current.selectionStart
      : content.length;
    const intent: AiDispatchIntent = {
      prompt: `${t('novelAskPrefix')} ${workspace} / ${selectedPath}\n\n${content.slice(0, 1600)}`,
      onAdmitted: (admission) => {
        if (mounted.current) setAiSession(admission);
      },
    };
    setAiPending(true);
    setAiSession(null);
    try {
      const outcome = await onAiDispatch(intent);
      if (!mounted.current || outcome.status !== 'completed' || !outcome.text) return;
      if (workspaceRef.current !== targetWorkspace || pathRef.current !== targetPath) {
        say(t('novelAiTargetChanged'));
        return;
      }
      const text = outcome.text;
      setContent((current) => {
        const offset = Math.max(0, Math.min(at, current.length));
        return `${current.slice(0, offset)}${text}${current.slice(offset)}`;
      });
    } catch {
      /* Host/controller errors are surfaced by ConsoleShell. */
    } finally {
      if (mounted.current) {
        setAiPending(false);
        setAiSession(null);
      }
    }
  };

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
      scanAbort.current?.abort();
      readAbort.current?.abort();
      writeAbort.current?.abort();
      flushDraft();
    };
  }, [flushDraft]);

  // 页面隐藏时同步落盘草稿，避免崩溃后丢失
  useEffect(() => {
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) flushDraft();
    };
    window.addEventListener('visibilitychange', onVisibility);
    return () => window.removeEventListener('visibilitychange', onVisibility);
  }, [flushDraft]);

  // 草稿自动保存：键为 工作区 + 文件相对路径（P2）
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

  /** 扫描只更新目录树与统计，绝不读写编辑器缓冲（P1） */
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
      const res = await call('workspace_scan', { workspace: ws, mode: 'novel' }, ctrl.signal);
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

  /** 打开文件是独立流程：只读文件，不触发扫描（P1） */
  const openFile = useCallback(async (relPath: string, opts: { auto?: boolean } = {}) => {
    const ws = workspaceRef.current;
    if (!ws || !relPath) return;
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
      const res = await call('workspace_read', { workspace: ws, path: relPath }, ctrl.signal);
      if (!mounted.current || gen !== readGen.current) return;
      const text = typeof res?.content === 'string' ? res.content : '';
      setSelectedPath(relPath);
      setContent(text);
      setSavedContent(text);
      setConflict(null);
      const draft = readDraft(ws, relPath);
      setDraftPrompt(draft && draft.content !== text ? { path: relPath, content: draft.content } : null);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!mounted.current || gen !== readGen.current) return;
      setError(err?.message || t('novelReadFailed'));
    }
  }, [call, t, requestGuard]);

  // 工作区变化：中止在途请求、清空上一个工作区的一切状态（P3/P10）
  useEffect(() => {
    scanGen.current += 1;
    readGen.current += 1;
    scanAbort.current?.abort();
    readAbort.current?.abort();
    autoOpened.current = '';
    setScan(null);
    setScanReason('');
    setSelectedPath('');
    setContent('');
    setSavedContent('');
    setConflict(null);
    setDraftPrompt(null);
    setError('');
    void loadScan();
    return () => {
      scanAbort.current?.abort();
      readAbort.current?.abort();
    };
  }, [workspace, workspaceRevision, loadScan]);

  // 首次扫描完成后自动打开一个正文文件；之后不再自动打开，避免覆盖编辑缓冲
  useEffect(() => {
    if (!workspace || !scan || scanLoading) return;
    if (autoOpened.current === workspace) return;
    autoOpened.current = workspace;
    if (selectedPath) return;
    const files = Array.isArray(scan.files) ? scan.files : [];
    if (files.length === 0) return;
    const sorted = files.slice().sort((a: any, b: any) => NATURAL.compare(String(a.path), String(b.path)));
    const preferred = sorted.find((f: any) => f.view === 'body')
      || sorted.find((f: any) => f.ext === '.md' || f.ext === '.txt')
      || sorted[0];
    if (preferred) void openFile(preferred.path, { auto: true });
  }, [scan, scanLoading, workspace, selectedPath, openFile]);

  const handleScaffold = async () => {
    const ws = workspaceRef.current;
    if (!ws) {
      setError(t('workspaceMissing'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await call('workspace_scaffold', { workspace: ws, mode: 'novel' });
      if (!dirtyRef.current) autoOpened.current = '';
      await loadScan();
      say(`${t('novelInitDone')} ${(res.created || []).length}`);
    } catch (err: any) {
      if (mounted.current) setError(err?.message || t('novelInitFailed'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  /** 保存：先比对磁盘基线，冲突时交由用户选择（P4） */
  const handleSave = async (opts: { force?: boolean; saveAs?: string } = {}): Promise<boolean> => {
    const ws = workspaceRef.current;
    const target = opts.saveAs || pathRef.current;
    if (!ws || !target) return false;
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
          const res = await call('workspace_read', { workspace: ws, path: target }, ctrl.signal);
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
      await call('workspace_write', { workspace: ws, path: target, content: contentRef.current }, ctrl.signal);
      if (!mounted.current || gen !== writeGen.current) return true;
      clearDraftByKey(draftKey(ws, target));
      pendingDraft.current = null;
      setSavedContent(contentRef.current);
      setConflict(null);
      if (opts.saveAs) setSelectedPath(target);
      say(`${t('saveSuccess')}: ${target}`);
      void loadScan();
      return true;
    } catch (err: any) {
      if (err?.name === 'AbortError') return false;
      if (mounted.current) setError(err?.message || t('saveFailed'));
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const files: any[] = useMemo(() => (Array.isArray(scan?.files) ? scan.files : []), [scan]);
  const sortedFiles = useMemo(
    () => files.slice().sort((a: any, b: any) => NATURAL.compare(String(a.path), String(b.path))),
    [files],
  );
  const grouped = useMemo(() => {
    return GROUP_LABELS.map((g) => ({
      ...g,
      items: sortedFiles.filter((f: any) => (f.view || 'other') === g.view),
    })).filter((g) => g.items.length > 0);
  }, [sortedFiles]);

  const bodyChapters = useMemo(() => sortedFiles.filter((f: any) => f.view === 'body'), [sortedFiles]);
  const chapterIndex = bodyChapters.findIndex((f: any) => f.path === selectedPath);
  const prevChapter = chapterIndex > 0 ? bodyChapters[chapterIndex - 1] : null;
  const nextChapter = chapterIndex >= 0 && chapterIndex < bodyChapters.length - 1 ? bodyChapters[chapterIndex + 1] : null;

  const uncounted = useMemo(() => files.filter((f: any) => typeof f.words !== 'number'), [files]);
  const currentWords = useMemo(() => content.replace(/\s+/g, '').length, [content]);
  const totalWords = scan?.summary?.totalWords ?? 0;

  return (
    <div className="mc-wrap">
      <div className="mc-workbench-bar">
        <span className="mc-bar-title">{t('novelBarTitle')}</span>
        <span className="mc-status-pill">{t('novelFileCount')} {scan?.summary?.fileCount ?? 0}</span>
        <span className="mc-status-pill">{t('novelTotalWords')} {totalWords}</span>
        <span className="mc-spacer" />
        <button type="button" className="mc-btn" disabled={busy || scanLoading || !workspace} onClick={() => void loadScan()}>
          {t('novelRefresh')}
        </button>
        <button type="button" className="mc-btn" disabled={busy || !workspace} onClick={() => void handleScaffold()}>
          + {t('novelInit')}
        </button>
      </div>

      {uncounted.length > 0 ? (
        <div className="mc-notice info">
          {t('novelStatsCaliber').replace('{n}', String(uncounted.length))}
        </div>
      ) : null}

      {!workspace ? (
        <div className="mc-empty">
          <strong>{t('workspaceMissing')}</strong>
          <span>{t('novelConventions')}</span>
        </div>
      ) : error ? (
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

      {workspace && !scanReason && scan && files.length === 0 && !scanLoading ? (
        <div className="mc-empty">
          <strong>{t('novelEmptyTitle')}</strong>
          <span>{t('novelEmptyDesc')}</span>
        </div>
      ) : null}

      {bodyChapters.length > 0 ? (
        <section className="mc-gallery mc-project-gallery">
          <div className="mc-gallery-head">
            <h2>{t('galleryTitle')} ({bodyChapters.length})</h2>
          </div>
          <div className="mc-project-grid">
            {bodyChapters.map((file: any, index: number) => {
              const selected = file.path === selectedPath;
              return (
                <button
                  key={file.path}
                  type="button"
                  className={`mc-project-card novel${selected ? ' selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => void openFile(file.path)}
                >
                  <span className="mc-novel-card-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="mc-project-body">
                    <strong className="mc-ellipsis">{file.name}</strong>
                    <code className="mc-project-path">{file.path}</code>
                    <span className="mc-project-status ready">
                      {typeof file.words === 'number' ? `${file.words} ${t('novelWordsUnit')}` : `${Math.max(1, Math.round((file.size || 0) / 1024))} KB`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {workspace && !scanReason && files.length > 0 ? (
        <div className="mc-split files-first">
          <div className="mc-pane">
            <div className="mc-pane-head">
              <span>{t('novelTreeTitle')}</span>
            </div>
            <div className="mc-pane-body tight">
              {grouped.map((g) => (
                <div key={g.view} className="mc-file-group">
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
              </div>

              <div className="mc-row gap-6">
                <button type="button" className={`mc-btn${viewMode === 'read' ? ' active' : ''}`} onClick={() => setViewMode('read')}>
                  {t('novelReadView')}
                </button>
                <button type="button" className={`mc-btn${viewMode === 'edit' ? ' active' : ''}`} onClick={() => setViewMode('edit')}>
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
                {selectedPath ? (
                  <button
                    type="button"
                    className="mc-btn"
                    disabled={busy || aiPending}
                    aria-disabled={busy || aiPending}
                    onClick={() => void handleAiContinue()}
                  >
                    {t('novelSendAi')}
                  </button>
                ) : null}
                {selectedPath && viewMode === 'edit' ? (
                  <button type="button" className="mc-btn primary" disabled={busy || !dirty} onClick={() => void handleSave()}>
                    {t('novelSave')}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mc-ai-host fill">
              <div className="mc-pane-body">
                {viewMode === 'read' ? (
                  <MarkdownReader content={content} />
                ) : (
                  <textarea
                    ref={editorRef}
                    className="mc-editor"
                    value={content}
                    readOnly={aiPending}
                    aria-busy={aiPending}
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
              {aiPending ? (
                <AiWaitVeil t={t} session={aiSession} onOpenConversation={onOpenConversation} />
              ) : null}
            </div>
          </div>
        </div>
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
