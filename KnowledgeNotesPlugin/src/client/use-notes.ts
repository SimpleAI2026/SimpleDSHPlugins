// 知识库数据与当前笔记的编辑状态：按需切片加载、自动保存、版本冲突、外部修改对账、前进后退。
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BacklinkItem,
  GraphData,
  IndexStatusData,
  NoteDocument,
  TagTreeData,
  TrashManifest,
  TreeNode,
  UserPreferences,
  VaultOverview,
  VaultStatus,
} from '../shared/contracts.ts';
import { graphModelsEqual } from '../../../libs/graph/model.ts';
import type { TagNode } from './model.ts';
import { KbClientError, callKb } from './api.ts';

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error';

export interface VaultStats {
  noteCount: number;
  linkCount: number;
  tagCount: number;
}

export interface VaultData {
  tree: TreeNode[];
  tagTree?: TagTreeData[] | null;
  overview: VaultOverview | null;
  graph: GraphData;
  stats?: VaultStats | null;
  trash: TrashManifest[];
}

const EMPTY_DATA: VaultData = { tree: [], tagTree: null, overview: null, graph: { nodes: [], edges: [] }, stats: null, trash: [] };
const DEFAULT_POLL_MS = 1500;

interface Options {
  onError: (cause: unknown) => void;
  confirmDiscard: () => Promise<boolean>;
}

type SaveMeta = { title: string; tags: string[]; headings: NoteDocument['headings']; links: NoteDocument['links'] };
type SaveResponse = { path: string; version: string; meta?: SaveMeta };

function statsEqual(a: VaultStats | null | undefined, b: VaultStats): boolean {
  return Boolean(a && a.noteCount === b.noteCount && a.linkCount === b.linkCount && a.tagCount === b.tagCount);
}

function treeNodesEqual(a: TreeNode[], b: TreeNode[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.name !== y.name || x.path !== y.path || x.kind !== y.kind || x.reason !== y.reason) return false;
    const xc = x.children ?? [];
    const yc = y.children ?? [];
    if (xc.length !== yc.length || !treeNodesEqual(xc, yc)) return false;
  }
  return true;
}

export function useNotes({ onError, confirmDiscard }: Options) {
  const [vaults, setVaults] = useState<VaultStatus[]>([]);
  const [vaultId, setVaultId] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [data, setData] = useState<VaultData>(EMPTY_DATA);
  const [note, setNote] = useState<NoteDocument | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatusState] = useState<SaveStatus>('saved');
  const [conflict, setConflict] = useState<{ version: string; content: string } | null>(null);
  const [backlinks, setBacklinks] = useState<BacklinkItem[]>([]);
  const [history, setHistory] = useState<{ stack: string[]; index: number }>({ stack: [], index: -1 });
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [pollIntervalMs, setPollIntervalMs] = useState(DEFAULT_POLL_MS);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const confirmDiscardRef = useRef(confirmDiscard);
  confirmDiscardRef.current = confirmDiscard;
  const vaultRef = useRef<string | null>(null);
  const noteRef = useRef<NoteDocument | null>(null);
  const draftRef = useRef('');
  const statusRef = useRef<SaveStatus>('saved');
  const revisionRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const openSeqRef = useRef(0);
  const loadSeqRef = useRef(0);
  const graphSeqRef = useRef(0);
  const tagsSeqRef = useRef(0);
  const overviewSeqRef = useRef(0);
  const trashSeqRef = useRef(0);
  const graphVaultRef = useRef<string | null>(null);
  const historyRef = useRef(history);
  historyRef.current = history;

  const updateRevision = useCallback((rev: number) => {
    revisionRef.current = rev;
    setRevision((prev) => (prev === rev ? prev : rev));
  }, []);

  const setStatus = useCallback((next: SaveStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);
  const putNote = useCallback((next: NoteDocument | null) => {
    noteRef.current = next;
    setNote(next);
  }, []);
  const putDraft = useCallback((next: string) => {
    draftRef.current = next;
    setDraft(next);
  }, []);
  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const closeNote = useCallback(() => {
    clearTimer();
    openSeqRef.current += 1;
    putNote(null);
    putDraft('');
    setBacklinks((prev) => (prev.length ? [] : prev));
    setConflict(null);
    setStatus('saved');
  }, [clearTimer, putDraft, putNote, setStatus]);

  /** 轻量数据刷新：只拉目录树与 O(1) 状态，不默认拉全图/概览全表/回收站。 */
  const loadData = useCallback(async (vid: string, options?: { light?: boolean }): Promise<boolean> => {
    const seq = ++loadSeqRef.current;
    try {
      if (options?.light === false) {
        const [tree, overview, graph, trash] = await Promise.all([
          callKb<{ tree: TreeNode[] }>('tree.list', {}, { vaultId: vid }),
          callKb<VaultOverview>('overview.get', {}, { vaultId: vid }),
          callKb<GraphData>('graph.get', {}, { vaultId: vid }),
          callKb<TrashManifest[]>('trash.list', {}, { vaultId: vid }),
        ]);
        if (vid !== vaultRef.current || seq !== loadSeqRef.current) return false;
        updateRevision(tree.revision ?? revisionRef.current);
        graphVaultRef.current = vid;
        setData((prev) => ({
          ...prev,
          tree: treeNodesEqual(prev.tree, tree.result.tree) ? prev.tree : tree.result.tree,
          overview: overview.result,
          graph: graphModelsEqual(prev.graph, graph.result) ? prev.graph : graph.result,
          trash: trash.result,
          stats: { noteCount: overview.result.noteCount, linkCount: overview.result.linkCount, tagCount: overview.result.tagCount },
        }));
        setLoadError(null);
        return true;
      }

      const [tree, statusRes] = await Promise.all([
        callKb<{ tree: TreeNode[] }>('tree.list', {}, { vaultId: vid }),
        callKb<IndexStatusData>('index.status', {}, { vaultId: vid }),
      ]);
      if (vid !== vaultRef.current || seq !== loadSeqRef.current) return false;
      const rev = statusRes.result?.revision ?? tree.revision ?? revisionRef.current;
      updateRevision(rev);
      const stats: VaultStats = {
        noteCount: statusRes.result?.noteCount ?? 0,
        linkCount: statusRes.result?.linkCount ?? 0,
        tagCount: statusRes.result?.tagCount ?? 0,
      };
      setData((prev) => {
        const nextTree = treeNodesEqual(prev.tree, tree.result.tree) ? prev.tree : tree.result.tree;
        const nextStats = statsEqual(prev.stats, stats) ? prev.stats : stats;
        if (nextTree === prev.tree && nextStats === prev.stats) return prev;
        return { ...prev, tree: nextTree, stats: nextStats };
      });
      setLoadError(null);
      return true;
    } catch (cause) {
      if (vid === vaultRef.current) setLoadError(cause instanceof Error ? cause.message : String(cause));
      return false;
    }
  }, [updateRevision]);

  const ensureGraph = useCallback(async (vid: string): Promise<GraphData | null> => {
    const seq = ++graphSeqRef.current;
    try {
      const res = await callKb<GraphData>('graph.get', {}, { vaultId: vid });
      if (vid !== vaultRef.current || seq !== graphSeqRef.current) return null;
      graphVaultRef.current = vid;
      setData((prev) => {
        const nextGraph = graphModelsEqual(prev.graph, res.result) ? prev.graph : res.result;
        return nextGraph === prev.graph ? prev : { ...prev, graph: nextGraph };
      });
      return res.result;
    } catch (cause) {
      if (vid === vaultRef.current) setLoadError(cause instanceof Error ? cause.message : String(cause));
      return null;
    }
  }, []);

  const loadTags = useCallback(async (vid: string): Promise<void> => {
    const seq = ++tagsSeqRef.current;
    try {
      const res = await callKb<TagTreeData[]>('tags.list', {}, { vaultId: vid });
      if (vid !== vaultRef.current || seq !== tagsSeqRef.current) return;
      setData((prev) => (prev.tagTree === res.result ? prev : { ...prev, tagTree: res.result }));
    } catch (cause) {
      if (vid === vaultRef.current && !((cause as { name?: string })?.name === 'AbortError')) onErrorRef.current(cause);
    }
  }, []);

  const loadOverview = useCallback(async (vid: string): Promise<void> => {
    const seq = ++overviewSeqRef.current;
    try {
      const res = await callKb<VaultOverview>('overview.get', {}, { vaultId: vid });
      if (vid !== vaultRef.current || seq !== overviewSeqRef.current) return;
      setData((prev) => ({ ...prev, overview: res.result, stats: statsEqual(prev.stats, { noteCount: res.result.noteCount, linkCount: res.result.linkCount, tagCount: res.result.tagCount }) ? prev.stats : { noteCount: res.result.noteCount, linkCount: res.result.linkCount, tagCount: res.result.tagCount } }));
    } catch (cause) {
      if (vid === vaultRef.current && (cause as { name?: string })?.name !== 'AbortError') onErrorRef.current(cause);
    }
  }, []);

  const loadTrash = useCallback(async (vid: string): Promise<void> => {
    const seq = ++trashSeqRef.current;
    try {
      const res = await callKb<TrashManifest[]>('trash.list', {}, { vaultId: vid });
      if (vid !== vaultRef.current || seq !== trashSeqRef.current) return;
      setData((prev) => ({ ...prev, trash: res.result }));
    } catch (cause) {
      if (vid === vaultRef.current && (cause as { name?: string })?.name !== 'AbortError') onErrorRef.current(cause);
    }
  }, []);

  const loadVaults = useCallback(async () => {
    try {
      const { result } = await callKb<{ vaults: VaultStatus[]; preferences: UserPreferences; pollIntervalMs?: number }>('vault.list');
      setVaults(result.vaults);
      setPreferences(result.preferences);
      if (typeof result.pollIntervalMs === 'number' && Number.isFinite(result.pollIntervalMs) && result.pollIntervalMs >= 500) {
        setPollIntervalMs(result.pollIntervalMs);
      }
      const next = result.preferences.activeVaultId ?? result.vaults[0]?.id ?? null;
      const id = result.vaults.some((v) => v.id === next) ? next : result.vaults[0]?.id ?? null;
      if (id !== vaultRef.current) {
        closeNote();
        vaultRef.current = id;
        revisionRef.current = 0;
        graphVaultRef.current = null;
        setRevision(0);
        setData(EMPTY_DATA);
        setHistory({ stack: [], index: -1 });
        setVaultId(id);
      }
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoaded(true);
    }
  }, [closeNote]);

  /** 保存后只刷新反链（不重新拉整篇正文），元数据由 note.save 的 meta 原地更新。 */
  const refreshBacklinksOnly = useCallback(async (vid: string, path: string) => {
    try {
      const back = await callKb<BacklinkItem[]>('note.backlinks', { path }, { vaultId: vid });
      const current = noteRef.current;
      if (vid !== vaultRef.current || current?.path !== path) return;
      setBacklinks(back.result);
    } catch {
      // 下一轮对账会再同步
    }
  }, []);

  const performSave = useCallback((forceVersion?: string): Promise<void> => {
    if (inFlightRef.current) {
      return inFlightRef.current.then(() => (statusRef.current === 'dirty' ? performSave() : undefined));
    }
    const target = noteRef.current;
    const vid = vaultRef.current;
    if (!target || !vid) return Promise.resolve();
    const content = draftRef.current;
    setStatus('saving');
    const task = (async () => {
      try {
        const saved = await callKb<SaveResponse>(
          'note.save',
          { path: target.path, content, expectedVersion: forceVersion ?? target.version },
          { vaultId: vid },
        );
        if (noteRef.current?.path !== target.path || vid !== vaultRef.current) return;
        const meta = saved.result.meta;
        putNote({
          ...noteRef.current,
          ...(meta ? { title: meta.title, tags: meta.tags, headings: meta.headings, links: meta.links } : {}),
          content,
          version: saved.result.version,
        });
        if (typeof saved.revision === 'number') updateRevision(saved.revision);
        setConflict(null);
        setStatus(draftRef.current === content ? 'saved' : 'dirty');
        void loadData(vid);
        void refreshBacklinksOnly(vid, target.path);
      } catch (cause) {
        if (cause instanceof KbClientError && cause.code === 'STALE_VERSION') {
          clearTimer();
          setConflict({
            version: typeof cause.details?.currentVersion === 'string' ? cause.details.currentVersion : '',
            content: typeof cause.details?.diskContent === 'string' ? cause.details.diskContent : '',
          });
          setStatus('conflict');
        } else {
          setStatus('error');
          onErrorRef.current(cause);
        }
      }
    })().finally(() => { inFlightRef.current = null; });
    inFlightRef.current = task;
    return task;
  }, [clearTimer, loadData, putNote, refreshBacklinksOnly, setStatus, updateRevision]);

  const flush = useCallback(async () => {
    clearTimer();
    await inFlightRef.current;
    if (statusRef.current === 'dirty') await performSave();
  }, [clearTimer, performSave]);

  const leaveNote = useCallback(async () => {
    await flush();
    if (statusRef.current === 'conflict' || statusRef.current === 'error') return confirmDiscardRef.current();
    return true;
  }, [flush]);

  const edit = useCallback((next: string) => {
    if (!noteRef.current) return;
    putDraft(next);
    if (statusRef.current === 'conflict') return;
    setStatus('dirty');
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void performSave();
    }, AUTO_SAVE_MS);
  }, [clearTimer, performSave, putDraft, setStatus]);

  const open = useCallback(async (path: string, mode: 'push' | 'keep' = 'push', opts?: { silentNotFound?: boolean }): Promise<boolean> => {
    const vid = vaultRef.current;
    if (!vid || !(await leaveNote())) return false;
    const seq = ++openSeqRef.current;
    try {
      const [read, back] = await Promise.all([
        callKb<NoteDocument>('note.read', { path }, { vaultId: vid }),
        callKb<BacklinkItem[]>('note.backlinks', { path }, { vaultId: vid }),
      ]);
      if (statusRef.current === 'dirty') await flush();
      if (vid !== vaultRef.current || seq !== openSeqRef.current) return false;
      putNote(read.result);
      putDraft(read.result.content);
      setBacklinks(back.result);
      setConflict(null);
      setStatus('saved');
      if (mode === 'push') {
        setHistory(({ stack, index }) => {
          if (stack[index] === path) return { stack, index };
          const next = [...stack.slice(0, index + 1), path].slice(-50);
          return { stack: next, index: next.length - 1 };
        });
      }
      return true;
    } catch (cause) {
      if (opts?.silentNotFound && cause instanceof KbClientError && cause.code === 'NOT_FOUND') return false;
      if (seq === openSeqRef.current && !(opts?.silentNotFound && cause instanceof KbClientError && cause.code === 'CANCELLED')) onErrorRef.current(cause);
      return false;
    }
  }, [flush, leaveNote, putDraft, putNote, setStatus]);

  const openInitial = useCallback(async (path: string) => {
    await open(path, 'push', { silentNotFound: true });
  }, [open]);

  const travel = useCallback(async (delta: -1 | 1) => {
    const { stack, index } = historyRef.current;
    const path = stack[index + delta];
    if (path === undefined) return;
    if (await open(path, 'keep')) setHistory({ stack, index: index + delta });
  }, [open]);

  const renameInHistory = useCallback((from: string, to: string) => {
    setHistory(({ stack, index }) => ({ stack: stack.map((p) => (p === from ? to : p)), index }));
  }, []);

  const reconcileNote = useCallback(async () => {
    const vid = vaultRef.current;
    const current = noteRef.current;
    if (!vid || !current || inFlightRef.current) return;
    const stillSame = () => vid === vaultRef.current && noteRef.current?.path === current.path && noteRef.current.version === current.version && !inFlightRef.current;
    try {
      const st = await callKb<{ path: string; version: string; sizeBytes: number }>('note.stat', { path: current.path }, { vaultId: vid });
      if (!stillSame()) return;
      if (st.result.version === current.version) {
        const back = await callKb<BacklinkItem[]>('note.backlinks', { path: current.path }, { vaultId: vid });
        if (vid === vaultRef.current && noteRef.current?.path === current.path) setBacklinks(back.result);
        return;
      }
      const read = await callKb<NoteDocument>('note.read', { path: current.path }, { vaultId: vid });
      if (!stillSame()) return;
      if (read.result.version === current.version) {
        putNote({ ...read.result, content: current.content });
      } else if (statusRef.current === 'saved') {
        putNote(read.result);
        putDraft(read.result.content);
      } else {
        clearTimer();
        setConflict({ version: read.result.version, content: read.result.content });
        setStatus('conflict');
        return;
      }
      const back = await callKb<BacklinkItem[]>('note.backlinks', { path: current.path }, { vaultId: vid });
      if (vid === vaultRef.current && noteRef.current?.path === current.path) setBacklinks(back.result);
    } catch (cause) {
      if (cause instanceof KbClientError && cause.code === 'NOT_FOUND' && stillSame() && statusRef.current === 'saved') closeNote();
    }
  }, [clearTimer, closeNote, putDraft, putNote, setStatus]);

  /** 轻量增量对账（index.refresh 只比对元数据签名，百字节响应）；只有 revision 变化才拉受影响切片。 */
  const sync = useCallback(async (scan: boolean) => {
    const vid = vaultRef.current;
    if (!vid) return;
    try {
      const res = await callKb<{ revision?: number; noteCount?: number }>('index.refresh', {}, { vaultId: vid });
      if (vid !== vaultRef.current) return;
      const rev = res.revision ?? res.result?.revision;
      if (rev === undefined) return;
      const changed = rev !== revisionRef.current;
      if (changed) {
        updateRevision(rev);
        await loadData(vid);
      } else if (scan) {
        updateRevision(rev);
      }
      if (changed || scan) await reconcileNote();
    } catch (cause) {
      if (vid === vaultRef.current) setLoadError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [loadData, reconcileNote, updateRevision]);

  const switchVault = useCallback(async (id: string): Promise<boolean> => {
    if (id === vaultRef.current) return true;
    if (!(await leaveNote())) return false;
    closeNote();
    vaultRef.current = id;
    revisionRef.current = 0;
    graphVaultRef.current = null;
    setRevision(0);
    setData(EMPTY_DATA);
    setHistory({ stack: [], index: -1 });
    setVaultId(id);
    return true;
  }, [closeNote, leaveNote]);

  const conflictKeepLocal = useCallback(() => {
    if (conflict) void performSave(conflict.version);
  }, [conflict, performSave]);
  const conflictTakeDisk = useCallback(() => {
    const current = noteRef.current;
    if (!current || !conflict) return;
    putNote({ ...current, content: conflict.content, version: conflict.version });
    putDraft(conflict.content);
    setConflict(null);
    setStatus('saved');
  }, [conflict, putDraft, putNote, setStatus]);

  const discardPending = useCallback(async () => {
    clearTimer();
    await inFlightRef.current;
  }, [clearTimer]);

  const setBookmarks = useCallback(async (paths: string[]) => {
    const vid = vaultRef.current;
    if (!vid) return;
    setPreferences((prev) => (prev ? { ...prev, bookmarksByVault: { ...prev.bookmarksByVault, [vid]: paths } } : prev));
    try {
      await callKb('preference.set', { bookmarksByVault: { [vid]: paths } });
    } catch (cause) {
      onErrorRef.current(cause);
    }
  }, []);

  const setPreviewMode = useCallback((previewMode: UserPreferences['previewMode']) => {
    setPreferences((prev) => (prev ? { ...prev, previewMode } : prev));
    void callKb('preference.set', { previewMode }).catch(() => {});
  }, []);

  useEffect(() => { void loadVaults(); }, [loadVaults]);

  const lastOpenedRef = useRef<Record<string, string>>({});
  if (preferences) lastOpenedRef.current = preferences.lastOpenedNoteByVault;
  useEffect(() => {
    if (!vaultId) {
      closeNote();
      return;
    }
    void loadData(vaultId).then(() => {
      const last = lastOpenedRef.current[vaultId];
      if (last && vaultId === vaultRef.current && !noteRef.current) void openInitial(last);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultId, loadData, openInitial, closeNote]);

  useEffect(() => {
    if (!vaultId) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) void sync(false);
    }, pollIntervalMs);
    const onFocus = () => void sync(true);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [vaultId, sync, pollIntervalMs]);

  const saveRef = useRef(performSave);
  saveRef.current = performSave;
  useEffect(() => () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
      void saveRef.current();
    }
  }, []);

  const activeVault = vaults.find((v) => v.id === vaultId) ?? null;
  const bookmarks = (vaultId && preferences?.bookmarksByVault?.[vaultId]) || [];

  return {
    vaults, vaultId, activeVault, loaded, loadError, setLoadError, loadVaults, switchVault,
    data, loadData, ensureGraph, loadTags, loadOverview, loadTrash, sync, revision, pollIntervalMs,
    note, draft, status, conflict, backlinks,
    edit, open, closeNote, flush, leaveNote, performSave, discardPending,
    conflictKeepLocal, conflictTakeDisk,
    history, travel, renameInHistory,
    bookmarks, setBookmarks,
    previewMode: preferences?.previewMode ?? 'split', setPreviewMode,
  };
}

const AUTO_SAVE_MS = 800;

export type Notes = ReturnType<typeof useNotes>;
