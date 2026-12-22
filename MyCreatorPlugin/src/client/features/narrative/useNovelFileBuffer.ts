import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';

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

export function copyPathOf(rel: string): string {
  const dot = rel.lastIndexOf('.');
  const stamp = Date.now().toString(36);
  return dot > 0 ? `${rel.slice(0, dot)}.副本-${stamp}${rel.slice(dot)}` : `${rel}.副本-${stamp}`;
}

export function isReadonlyFile(file: any): boolean {
  if (typeof file?.readonly === 'boolean') return file.readonly;
  const rel = String(file?.path || '');
  return rel.startsWith('.novel/') || rel === '追踪/state.json' || ['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md'].includes(rel);
}

interface Options {
  workspace: string;
  t: (key: string) => string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  scan: any;
  say: (message: string) => void;
  setError: (message: string) => void;
  onRegisterGuard?: (guard: ((reason: string) => boolean | Promise<boolean>) | null) => void;
  /** Read at call time: refreshing the workbench depends on this hook. */
  onSaved: MutableRefObject<() => void>;
}

/** The open file of a novel: reading, unsaved edits, local drafts, saving and conflicts. */
export function useNovelFileBuffer({ workspace, t, call, scan, say, setError, onRegisterGuard, onSaved }: Options) {
  const [selectedPath, setSelectedPath] = useState('');
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [viewMode, setViewMode] = useState<'read' | 'edit'>('read');
  const [fileLoading, setFileLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guardPrompt, setGuardPrompt] = useState<{ reason: string } | null>(null);
  const [draftPrompt, setDraftPrompt] = useState<{ path: string; content: string; visible: boolean } | null>(null);
  const [conflict, setConflict] = useState<{ disk: string | null; reason: string } | null>(null);

  const mounted = useRef(true);
  const readGen = useRef(0);
  const readAbort = useRef<AbortController | null>(null);
  const writeAbort = useRef<AbortController | null>(null);
  const reloadAbort = useRef<AbortController | null>(null);
  const guardResolver = useRef<((value: boolean) => void) | null>(null);
  const pendingDraft = useRef<{ key: string; content: string } | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const autoPreviewDone = useRef(false);

  const pathRef = useRef(selectedPath);
  const contentRef = useRef(content);
  const savedRef = useRef(savedContent);
  const dirty = content !== savedContent;
  const updateContent = useCallback((text: string) => { contentRef.current = text; setContent(text); }, []);
  const updateSavedContent = useCallback((text: string) => { savedRef.current = text; setSavedContent(text); }, []);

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
      readAbort.current?.abort();
      writeAbort.current?.abort();
      reloadAbort.current?.abort();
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

  // 文件草稿自动保存（键为 工作区 + 文件相对路径）
  useEffect(() => {
    if (!selectedPath || content === savedContent) return;
    const record = { key: draftKey(workspace, selectedPath), content };
    pendingDraft.current = record;
    const timer = window.setTimeout(() => {
      if (pendingDraft.current === record) flushDraft();
    }, 400);
    return () => {
      window.clearTimeout(timer);
      if (pendingDraft.current === record) pendingDraft.current = null;
    };
  }, [content, savedContent, selectedPath, workspace, flushDraft]);

  const discardCurrentEdit = (text = savedRef.current) => {
    if (pathRef.current) clearDraftByKey(draftKey(workspace, pathRef.current));
    pendingDraft.current = null;
    updateContent(text);
    updateSavedContent(text);
  };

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
    if (!pathRef.current || contentRef.current === savedRef.current) return true;
    return requestGuard(reason);
  };

  useEffect(() => {
    onRegisterGuard?.((reason) => guardFn.current(reason));
    return () => onRegisterGuard?.(null);
  }, [onRegisterGuard]);

  // A commit or another tool can change the open file. Unsaved edits always win.
  const reloadOpenFile = useCallback(async () => {
    const path = pathRef.current;
    const baseline = savedRef.current;
    if (!mounted.current || !path || contentRef.current !== baseline || writeAbort.current) return;
    reloadAbort.current?.abort();
    const ctrl = new AbortController();
    reloadAbort.current = ctrl;
    const opened = readGen.current;
    try {
      const res = await call('novel_file_read', { novelId: workspace, path }, ctrl.signal);
      if (!mounted.current || ctrl.signal.aborted || opened !== readGen.current || pathRef.current !== path
        || writeAbort.current || savedRef.current !== baseline || contentRef.current !== baseline) return;
      if (typeof res?.content === 'string' && res.content !== baseline) {
        updateContent(res.content);
        updateSavedContent(res.content);
      }
    } catch {
      /* keep what is on screen; the next refresh tries again */
    }
  }, [workspace, call, updateContent, updateSavedContent]);

  const openFile = useCallback(async (relPath: string, opts: { auto?: boolean; fallbacks?: string[] } = {}) => {
    if (!workspace || !relPath) return;
    autoPreviewDone.current = true;
    const gen = ++readGen.current;
    readAbort.current?.abort();
    setFileLoading(false);
    if (relPath === pathRef.current) {
      editorRef.current?.focus({ preventScroll: true });
      return;
    }
    const ctrl = new AbortController();
    readAbort.current = ctrl;
    const isCurrent = () => mounted.current && gen === readGen.current && !ctrl.signal.aborted;
    const canSwitch = () => contentRef.current === savedRef.current || (!opts.auto && requestGuard('chapter'));
    try {
      if (!(await canSwitch()) || !isCurrent()) return;
      setError('');
      setFileLoading(true);
      let res: { content?: string } | undefined;
      const candidates = [relPath, ...(opts.fallbacks || [])];
      for (const [index, candidate] of candidates.entries()) {
        try {
          res = await call('novel_file_read', { novelId: workspace, path: candidate }, ctrl.signal);
          relPath = candidate;
          break;
        } catch (error) {
          if (!isCurrent() || index === candidates.length - 1) throw error;
        }
      }
      if (!isCurrent() || !(await canSwitch()) || !isCurrent()) return;
      const text = typeof res?.content === 'string' ? res.content : '';
      flushDraft();
      pathRef.current = relPath;
      setSelectedPath(relPath);
      updateContent(text);
      updateSavedContent(text);
      setConflict(null);
      const file = (Array.isArray(scan?.files) ? scan.files : []).find((f: any) => f.path === relPath);
      const readonly = isReadonlyFile(file || { path: relPath });
      const draft = readonly ? null : readDraft(workspace, relPath);
      const recovery = draft && draft.content !== text ? { path: relPath, content: draft.content, visible: true } : null;
      if (readonly || recovery) setViewMode('read');
      setDraftPrompt(recovery);
    } catch (err: any) {
      if (err?.name === 'AbortError' || !isCurrent()) return;
      setError(err?.message || t('novelReadFailed'));
    } finally {
      if (isCurrent()) {
        readAbort.current = null;
        setFileLoading(false);
      }
    }
  }, [workspace, call, t, requestGuard, scan, flushDraft, updateContent, updateSavedContent]);

  const handleSave = async (opts: { force?: boolean; saveAs?: string } = {}): Promise<boolean> => {
    const source = pathRef.current;
    const target = opts.saveAs || source;
    if (!workspace || !source || writeAbort.current) return false;
    const file = (Array.isArray(scan?.files) ? scan.files : []).find((f: any) => f.path === target);
    if (!opts.saveAs && isReadonlyFile(file || { path: target })) return false;
    const snapshot = contentRef.current;
    const baseline = savedRef.current;
    const key = draftKey(workspace, source);
    setBusy(true);
    setError('');
    const ctrl = new AbortController();
    writeAbort.current = ctrl;
    const sameBuffer = () => mounted.current && !ctrl.signal.aborted && pathRef.current === source;
    try {
      if (!opts.force && !opts.saveAs) {
        let disk: string;
        try {
          const res = await call('novel_file_read', { novelId: workspace, path: target }, ctrl.signal);
          disk = typeof res?.content === 'string' ? res.content : '';
        } catch (cause: any) {
          if (cause?.name === 'AbortError' || !sameBuffer()) return false;
          setConflict({ disk: null, reason: cause?.message || t('novelConflictUnknown') });
          return false;
        }
        if (!sameBuffer()) return false;
        if (disk !== baseline) {
          setConflict({ disk, reason: t('novelConflictExternal') });
          return false;
        }
      }
      await call('novel_file_write', { novelId: workspace, path: target, content: snapshot }, ctrl.signal);
      if (!mounted.current || ctrl.signal.aborted) return false;
      // 回执只确认实际写入的快照。保留等待期间输入的内容，以及可能已经同步到本地的新版草稿。
      if (pendingDraft.current?.key === key && pendingDraft.current.content === snapshot) pendingDraft.current = null;
      if (readDraft(workspace, source)?.content === snapshot) clearDraftByKey(key);
      const stillEditing = sameBuffer();
      const exactlySaved = stillEditing && contentRef.current === snapshot;
      if (stillEditing) {
        if (!exactlySaved) writeDraftByKey(key, contentRef.current);
        updateSavedContent(snapshot);
        setConflict(null);
        if (opts.saveAs) {
          pathRef.current = target;
          setSelectedPath(target);
        }
      }
      say(`${t('saveSuccess')}: ${target}`);
      onSaved.current();
      return exactlySaved;
    } catch (err: any) {
      if (err?.name === 'AbortError') return false;
      if (mounted.current && !ctrl.signal.aborted) setError(err?.message || t('saveFailed'));
      return false;
    } finally {
      writeAbort.current = null;
      if (mounted.current) setBusy(false);
    }
  };

  /** Collapsing the panel abandons a read that is still on its way. */
  const cancelOpen = () => {
    autoPreviewDone.current = true;
    readGen.current += 1;
    readAbort.current?.abort();
    setFileLoading(false);
  };

  const restoreDraft = () => {
    if (!draftPrompt) return;
    updateContent(draftPrompt.content);
    setDraftPrompt(null);
  };

  const dropDraft = () => {
    if (!draftPrompt) return;
    clearDraftByKey(draftKey(workspace, draftPrompt.path));
    setDraftPrompt(null);
  };

  return {
    selectedPath, content, updateContent, dirty, viewMode, setViewMode, fileLoading, busy,
    conflict, setConflict, draftPrompt, setDraftPrompt, guardPrompt, settleGuard,
    editorRef, pathRef, autoPreviewDone, discardCurrentEdit, restoreDraft, dropDraft,
    openFile, reloadOpenFile, cancelOpen, handleSave,
  };
}
