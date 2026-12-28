import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BacklinkItem,
  NoteDocument,
  NoteLinkRef,
  SearchHit,
  TrashManifest,
  TreeNode,
  VaultOverview,
  VaultStatus,
} from '../shared/contracts.ts';
import { KbClientError, callKb } from './api.ts';
import { MarkdownPreview } from './markdown-preview.tsx';

interface WorkbenchProps {
  onReturnToChat?: () => void;
}

type SaveStatus = 'saved' | 'saving' | 'dirty' | 'conflict' | 'error';
type SidebarTab = 'files' | 'search' | 'overview' | 'trash';

export function KnowledgeWorkbench({ onReturnToChat }: WorkbenchProps) {
  const [vaults, setVaults] = useState<VaultStatus[]>([]);
  const [activeVaultId, setActiveVaultId] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('files');
  const [currentNote, setCurrentNote] = useState<NoteDocument | null>(null);
  const [draftContent, setDraftContent] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [conflictDisk, setConflictDisk] = useState<{ version: string; content: string } | null>(null);
  const [backlinks, setBacklinks] = useState<BacklinkItem[]>([]);
  const [overview, setOverview] = useState<VaultOverview | null>(null);
  const [trashItems, setTrashItems] = useState<TrashManifest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTag, setSearchTag] = useState<string>('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [previewMode, setPreviewMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [addVaultInput, setAddVaultInput] = useState('');
  const [showAddVault, setShowAddVault] = useState(false);
  const [quickOpenVisible, setQuickOpenVisible] = useState(false);
  const [quickOpenQuery, setQuickOpenQuery] = useState('');
  const [quickOpenHits, setQuickOpenHits] = useState<SearchHit[]>([]);
  const [ambiguousChoice, setAmbiguousChoice] = useState<{ target: string; candidates: string[] } | null>(null);

  const revisionRef = useRef<number>(0);
  const saveTimerRef = useRef<number | null>(null);
  const savingRef = useRef<boolean>(false);
  const pendingDirtyRef = useRef<boolean>(false);
  const latestNoteRef = useRef<NoteDocument | null>(null);
  const latestDraftRef = useRef<string>('');

  latestNoteRef.current = currentNote;
  latestDraftRef.current = draftContent;

  const loadVaults = useCallback(async () => {
    try {
      const { result } = await callKb<{ vaults: VaultStatus[]; preferences: { activeVaultId: string | null; previewMode: 'split' | 'edit' | 'preview' } }>('vault.list');
      setVaults(result.vaults);
      setPreviewMode(result.preferences.previewMode);
      const nextId = result.preferences.activeVaultId ?? result.vaults[0]?.id ?? null;
      setActiveVaultId(nextId);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const loadVaultData = useCallback(async (vid: string) => {
    try {
      const [treeRes, ovRes, trashRes] = await Promise.all([
        callKb<{ tree: TreeNode[]; revision: number }>('tree.list', {}, { vaultId: vid }),
        callKb<VaultOverview>('overview.get', {}, { vaultId: vid }),
        callKb<TrashManifest[]>('trash.list', {}, { vaultId: vid }),
      ]);
      if ((treeRes.revision ?? 0) >= revisionRef.current) {
        revisionRef.current = treeRes.revision ?? revisionRef.current;
        setTree(treeRes.result.tree);
        setOverview(ovRes.result);
        setTrashItems(trashRes.result);
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadVaults();
  }, [loadVaults]);

  useEffect(() => {
    if (activeVaultId) {
      revisionRef.current = 0;
      void loadVaultData(activeVaultId);
    } else {
      setTree([]);
      setOverview(null);
      setCurrentNote(null);
    }
  }, [activeVaultId, loadVaultData]);

  // Visibility-aware low-frequency revision polling
  useEffect(() => {
    if (!activeVaultId) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      void loadVaultData(activeVaultId);
    }, 1500);
    const onFocus = () => void loadVaultData(activeVaultId);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [activeVaultId, loadVaultData]);

  // Cmd/Ctrl+K for Quick Open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpenVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const performSave = useCallback(async (forceVersion?: string) => {
    const note = latestNoteRef.current;
    if (!note || !activeVaultId) return;
    if (savingRef.current) {
      pendingDirtyRef.current = true;
      return;
    }
    savingRef.current = true;
    setSaveStatus('saving');
    try {
      const { result, revision } = await callKb<{ path: string; version: string }>(
        'note.save',
        {
          path: note.path,
          content: latestDraftRef.current,
          expectedVersion: forceVersion ?? note.version,
        },
        { vaultId: activeVaultId },
      );
      if (revision) revisionRef.current = Math.max(revisionRef.current, revision);
      setCurrentNote((prev) => (prev && prev.path === note.path ? { ...prev, content: latestDraftRef.current, version: result.version } : prev));
      setConflictDisk(null);
      setSaveStatus('saved');
      void loadVaultData(activeVaultId);
    } catch (err) {
      if (err instanceof KbClientError && err.code === 'STALE_VERSION') {
        const currentVersion = typeof err.details?.currentVersion === 'string' ? err.details.currentVersion : '';
        const diskContent = typeof err.details?.diskContent === 'string' ? err.details.diskContent : '';
        setConflictDisk({ version: currentVersion, content: diskContent });
        setSaveStatus('conflict');
      } else {
        setSaveStatus('error');
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      savingRef.current = false;
      if (pendingDirtyRef.current) {
        pendingDirtyRef.current = false;
        void performSave();
      }
    }
  }, [activeVaultId, loadVaultData]);

  const flushIfDirty = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (saveStatus === 'dirty') {
      await performSave();
    }
  }, [performSave, saveStatus]);

  const openNote = useCallback(async (relPath: string) => {
    if (!activeVaultId) return;
    await flushIfDirty();
    try {
      const [noteRes, blRes] = await Promise.all([
        callKb<NoteDocument>('note.read', { path: relPath }, { vaultId: activeVaultId }),
        callKb<BacklinkItem[]>('note.backlinks', { path: relPath }, { vaultId: activeVaultId }),
      ]);
      setCurrentNote(noteRes.result);
      setDraftContent(noteRes.result.content);
      setBacklinks(blRes.result);
      setConflictDisk(null);
      setSaveStatus('saved');
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [activeVaultId, flushIfDirty]);

  const handleDraftChange = (next: string) => {
    setDraftContent(next);
    setSaveStatus('dirty');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void performSave();
    }, 800);
  };

  const handleAddVault = async () => {
    if (!addVaultInput.trim()) return;
    try {
      const { result } = await callKb<VaultStatus>('vault.add', { rootPath: addVaultInput.trim() });
      setAddVaultInput('');
      setShowAddVault(false);
      await loadVaults();
      setActiveVaultId(result.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePickDirectory = async () => {
    try {
      const { result } = await callKb<{ supported: boolean; path: string | null }>('directory.pick');
      if (result.supported && result.path) {
        setAddVaultInput(result.path);
      } else {
        setShowAddVault(true);
      }
    } catch {
      setShowAddVault(true);
    }
  };

  const handleCreateNote = async () => {
    if (!activeVaultId) return;
    const raw = window.prompt('输入新笔记相对路径（例如 notes/hello.md）');
    if (!raw?.trim()) return;
    try {
      const { result } = await callKb<{ path: string }>('note.create', { path: raw.trim(), content: `# ${raw.trim().replace(/\.md$/i, '').split('/').pop()}\n\n` }, { vaultId: activeVaultId });
      await loadVaultData(activeVaultId);
      await openNote(result.path);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRenameNote = async () => {
    if (!activeVaultId || !currentNote) return;
    const nextPath = window.prompt('输入新的笔记相对路径', currentNote.path);
    if (!nextPath?.trim() || nextPath.trim() === currentNote.path) return;
    try {
      const { result } = await callKb<{ newPath: string; updatedFiles: string[]; pendingFiles: Array<{ path: string; reason: string }> }>(
        'note.rename',
        { oldPath: currentNote.path, newPath: nextPath.trim(), updateLinks: true },
        { vaultId: activeVaultId },
      );
      await loadVaultData(activeVaultId);
      await openNote(result.newPath);
      if (result.pendingFiles.length > 0) {
        setErrorMsg(`重命名已完成，但有 ${result.pendingFiles.length} 个文件的链接更新待处理`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteNote = async () => {
    if (!activeVaultId || !currentNote) return;
    if (!window.confirm(`确定将「${currentNote.path}」移入回收站（.foam/trash/）吗？`)) return;
    try {
      await callKb('note.delete', { path: currentNote.path }, { vaultId: activeVaultId });
      setCurrentNote(null);
      setDraftContent('');
      await loadVaultData(activeVaultId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenLink = async (link: NoteLinkRef) => {
    if (!activeVaultId) return;
    if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) {
      setAmbiguousChoice({ target: link.target, candidates: link.ambiguousCandidates });
      return;
    }
    if (link.resolvedPath) {
      await openNote(link.resolvedPath);
      return;
    }
    if (window.confirm(`笔记「${link.target}」尚不存在，是否新建？`)) {
      const newPath = link.target.endsWith('.md') ? link.target : `${link.target}.md`;
      try {
        const { result } = await callKb<{ path: string }>('note.create', { path: newPath, content: `# ${link.target}\n\n` }, { vaultId: activeVaultId });
        await loadVaultData(activeVaultId);
        await openNote(result.path);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const runSearch = useCallback(async (q: string, tag: string) => {
    if (!activeVaultId) return;
    try {
      const { result } = await callKb<SearchHit[]>(
        'note.search',
        { query: q, tags: tag ? [tag] : undefined, limit: 30 },
        { vaultId: activeVaultId },
      );
      setSearchHits(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [activeVaultId]);

  useEffect(() => {
    if (sidebarTab === 'search' && activeVaultId) {
      void runSearch(searchQuery, searchTag);
    }
  }, [sidebarTab, searchQuery, searchTag, activeVaultId, runSearch]);

  useEffect(() => {
    if (!quickOpenVisible || !activeVaultId) return;
    void callKb<SearchHit[]>('note.quickOpen', { query: quickOpenQuery, limit: 20 }, { vaultId: activeVaultId })
      .then((res) => setQuickOpenHits(res.result))
      .catch(() => {});
  }, [quickOpenVisible, quickOpenQuery, activeVaultId]);

  const renderTree = (nodes: TreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => (
      <div key={node.path} style={{ paddingLeft: depth * 12 }}>
        {node.kind === 'folder' ? (
          <div>
            <div className="kb-tree-folder">📁 {node.name}</div>
            {node.children && renderTree(node.children, depth + 1)}
          </div>
        ) : (
          <button
            type="button"
            className={`kb-tree-item ${currentNote?.path === node.path ? 'active' : ''} ${node.kind === 'abnormal' ? 'abnormal' : ''}`}
            title={node.reason ?? node.path}
            disabled={node.kind === 'abnormal'}
            onClick={() => void openNote(node.path)}
          >
            <span>{node.kind === 'abnormal' ? '⚠️' : '📄'}</span>
            <span className="kb-tree-name">{node.name}</span>
          </button>
        )}
      </div>
    ));

  const activeVault = vaults.find((v) => v.id === activeVaultId) ?? null;

  return (
    <div className="kb-root">
      <header className="kb-header">
        <div className="kb-header-left">
          <h2 className="kb-title">知识库笔记</h2>
          <select
            className="kb-select"
            aria-label="选择知识库"
            value={activeVaultId ?? ''}
            onChange={(e) => {
              const id = e.target.value;
              setActiveVaultId(id);
              void callKb('vault.select', {}, { vaultId: id });
            }}
          >
            {vaults.length === 0 && <option value="">未添加知识库</option>}
            {vaults.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} {v.available ? '' : '(不可用)'}
              </option>
            ))}
          </select>
          <button type="button" className="kb-btn" onClick={() => { setShowAddVault((s) => !s); void handlePickDirectory(); }}>
            + 添加知识库
          </button>
          {activeVault && (
            <>
              <button type="button" className="kb-btn primary" onClick={() => void handleCreateNote()}>+ 新建笔记</button>
              <button type="button" className="kb-btn" onClick={() => setQuickOpenVisible(true)}>快速打开 (⌘K)</button>
              <button type="button" className="kb-btn" onClick={() => activeVaultId && void callKb('index.refresh', {}, { vaultId: activeVaultId }).then(() => loadVaultData(activeVaultId))}>刷新索引</button>
            </>
          )}
        </div>
        <div className="kb-header-right">
          {onReturnToChat && (
            <button type="button" className="kb-btn" onClick={() => { void flushIfDirty().finally(onReturnToChat); }}>
              ← 返回对话
            </button>
          )}
        </div>
      </header>

      {showAddVault && (
        <div className="kb-banner">
          <span className="kb-banner-label">输入本地知识库目录绝对路径：</span>
          <div className="kb-banner-row">
            <input
              className="kb-input"
              value={addVaultInput}
              placeholder="/path/to/your/obsidian-vault"
              onChange={(e) => setAddVaultInput(e.target.value)}
            />
            <button type="button" className="kb-btn primary" onClick={() => void handleAddVault()}>确认添加</button>
            <button type="button" className="kb-btn" onClick={() => setShowAddVault(false)}>取消</button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="kb-banner error">
          <span>{errorMsg}</span>
          <button type="button" className="kb-btn sm" onClick={() => setErrorMsg(null)}>关闭</button>
        </div>
      )}

      {vaults.length === 0 ? (
        <div className="kb-empty">
          <h3>尚未添加本地知识库</h3>
          <p>选择一个已有 Markdown / Obsidian 文件夹作为知识库，所有笔记保持为本地纯 Markdown 文件。</p>
          <button type="button" className="kb-btn primary" onClick={() => setShowAddVault(true)}>添加知识库目录</button>
        </div>
      ) : activeVault && !activeVault.available ? (
        <div className="kb-empty">
          <h3>知识库目录当前不可用</h3>
          <p>{activeVault.unavailableReason ?? activeVault.rootPath}</p>
          <button
            type="button"
            className="kb-btn danger"
            onClick={() => void callKb('vault.remove', {}, { vaultId: activeVault.id }).then(() => loadVaults())}
          >
            从列表移除此记录
          </button>
        </div>
      ) : (
        <div className="kb-body">
          <aside className="kb-sidebar">
            <div className="kb-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={sidebarTab === 'files'} className={`kb-tab ${sidebarTab === 'files' ? 'active' : ''}`} onClick={() => setSidebarTab('files')}>目录</button>
              <button type="button" role="tab" aria-selected={sidebarTab === 'search'} className={`kb-tab ${sidebarTab === 'search' ? 'active' : ''}`} onClick={() => setSidebarTab('search')}>搜索</button>
              <button type="button" role="tab" aria-selected={sidebarTab === 'overview'} className={`kb-tab ${sidebarTab === 'overview' ? 'active' : ''}`} onClick={() => setSidebarTab('overview')}>概览</button>
              <button type="button" role="tab" aria-selected={sidebarTab === 'trash'} className={`kb-tab ${sidebarTab === 'trash' ? 'active' : ''}`} onClick={() => setSidebarTab('trash')}>回收站</button>
            </div>

            {sidebarTab === 'files' && <div className="kb-tree">{renderTree(tree)}</div>}

            {sidebarTab === 'search' && (
              <div className="kb-panel-stack">
                <input
                  className="kb-input"
                  placeholder="全文搜索…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchTag && (
                  <div className="kb-filter-pill">
                    <span>标签过滤: #{searchTag}</span>
                    <button type="button" className="kb-btn sm" onClick={() => setSearchTag('')}>清除</button>
                  </div>
                )}
                {searchHits.map((hit) => (
                  <button key={hit.path} type="button" className="kb-card-item" onClick={() => void openNote(hit.path)}>
                    <span className="kb-card-title">{hit.title}</span>
                    <span className="kb-card-meta">{hit.path}{hit.line ? `:${hit.line}` : ''}</span>
                    {hit.excerpt && <span className="kb-card-excerpt">{hit.excerpt}</span>}
                  </button>
                ))}
              </div>
            )}

            {sidebarTab === 'overview' && overview && (
              <div className="kb-panel-stack">
                <div className="kb-stat-grid">
                  <div className="kb-stat-card"><div className="kb-stat-num">{overview.noteCount}</div><div className="kb-stat-label">笔记</div></div>
                  <div className="kb-stat-card"><div className="kb-stat-num">{overview.linkCount}</div><div className="kb-stat-label">链接</div></div>
                  <div className="kb-stat-card"><div className="kb-stat-num">{overview.tagCount}</div><div className="kb-stat-label">标签</div></div>
                </div>
                <div className="kb-section">
                  <h4 className="kb-section-title">标签</h4>
                  <div className="kb-tag-list">
                    {overview.tags.map((t) => (
                      <button key={t.tag} type="button" className="kb-tag" onClick={() => { setSearchTag(t.tag); setSidebarTab('search'); }}>
                        #{t.tag} ({t.count})
                      </button>
                    ))}
                  </div>
                </div>
                <div className="kb-section">
                  <h4 className="kb-section-title">孤立笔记 ({overview.orphanNotes.length})</h4>
                  {overview.orphanNotes.slice(0, 30).map((o) => (
                    <button key={o.path} type="button" className="kb-tree-item" onClick={() => void openNote(o.path)}>
                      <span className="kb-tree-name">{o.title}</span>
                    </button>
                  ))}
                </div>
                <div className="kb-section">
                  <h4 className="kb-section-title">失效链接 ({overview.brokenLinks.length})</h4>
                  {overview.brokenLinks.slice(0, 30).map((b, idx) => (
                    <button key={`${b.sourcePath}-${b.line}-${idx}`} type="button" className="kb-tree-item" onClick={() => void openNote(b.sourcePath)}>
                      <span className="kb-tree-name">{b.sourceTitle}:{b.line} → {b.target}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {sidebarTab === 'trash' && (
              <div className="kb-panel-stack">
                <div className="kb-muted-note">回收目录：.foam/trash/（不自动清空）</div>
                {trashItems.length === 0 && <div className="kb-muted-note">回收站为空</div>}
                {trashItems.map((item) => (
                  <div key={item.id} className="kb-trash-card">
                    <div className="kb-card-title">{item.originalPath}</div>
                    <div className="kb-card-meta">{item.deletedAt}</div>
                    <button
                      type="button"
                      className="kb-btn sm"
                      onClick={() => activeVaultId && void callKb('trash.restore', { trashId: item.id }, { vaultId: activeVaultId }).then(() => loadVaultData(activeVaultId)).catch((e) => setErrorMsg(e instanceof Error ? e.message : String(e)))}
                    >
                      恢复
                    </button>
                  </div>
                ))}
              </div>
            )}
          </aside>

          <main className="kb-main">
            {!currentNote ? (
              <div className="kb-empty">
                <h3>选择或新建一篇笔记</h3>
                <p>从左侧选择一篇笔记，或点击「新建笔记」开始。</p>
              </div>
            ) : (
              <>
                <div className="kb-editor-toolbar">
                  <div className="kb-editor-path-wrap">
                    <strong className="kb-editor-path">{currentNote.path}</strong>
                    <span className={`kb-save-badge is-${saveStatus}`}>
                      {saveStatus === 'saved' && '已保存'}
                      {saveStatus === 'saving' && '保存中…'}
                      {saveStatus === 'dirty' && '有未保存修改'}
                      {saveStatus === 'conflict' && '冲突'}
                      {saveStatus === 'error' && '保存失败'}
                    </span>
                  </div>
                  <div className="kb-editor-actions">
                    <div className="kb-view-switch" role="group" aria-label="编辑视图切换">
                      <button type="button" aria-pressed={previewMode === 'edit'} onClick={() => setPreviewMode('edit')}>编辑</button>
                      <button type="button" aria-pressed={previewMode === 'split'} onClick={() => setPreviewMode('split')}>分栏</button>
                      <button type="button" aria-pressed={previewMode === 'preview'} onClick={() => setPreviewMode('preview')}>预览</button>
                    </div>
                    <button type="button" className="kb-btn primary" onClick={() => void performSave()}>保存</button>
                    <button type="button" className="kb-btn" onClick={() => void handleRenameNote()}>重命名</button>
                    <button type="button" className="kb-btn danger" onClick={() => void handleDeleteNote()}>删除</button>
                  </div>
                </div>

                {saveStatus === 'conflict' && conflictDisk && (
                  <div className="kb-banner">
                    <span className="kb-banner-label">检测到外部修改冲突，请选择处理方式（确认前不覆盖）：</span>
                    <div className="kb-banner-actions">
                      <button type="button" className="kb-btn primary" onClick={() => void performSave(conflictDisk.version)}>保留本地并覆盖</button>
                      <button type="button" className="kb-btn" onClick={() => { setDraftContent(conflictDisk.content); setCurrentNote({ ...currentNote, content: conflictDisk.content, version: conflictDisk.version }); setConflictDisk(null); setSaveStatus('saved'); }}>载入磁盘版本</button>
                      <button type="button" className="kb-btn" onClick={async () => {
                        const copyPath = currentNote.path.replace(/\.md$/i, `-conflict-${Date.now()}.md`);
                        await callKb('note.create', { path: copyPath, content: draftContent }, { vaultId: activeVaultId! });
                        await loadVaultData(activeVaultId!);
                        await openNote(copyPath);
                      }}>另存为新笔记</button>
                    </div>
                  </div>
                )}

                <div className={`kb-editor-split ${previewMode !== 'split' ? 'single' : ''}`}>
                  {previewMode !== 'preview' && (
                    <textarea
                      className="kb-textarea"
                      aria-label="Markdown 编辑器"
                      value={draftContent}
                      onChange={(e) => handleDraftChange(e.target.value)}
                    />
                  )}
                  {previewMode !== 'edit' && (
                    <div className="kb-preview">
                      <MarkdownPreview content={draftContent} links={currentNote.links} onOpenLink={(l) => void handleOpenLink(l)} />
                    </div>
                  )}
                </div>
              </>
            )}
          </main>

          <aside className="kb-right">
            <div className="kb-section">
              <h4 className="kb-section-title">反向链接 ({backlinks.length})</h4>
              {backlinks.length === 0 && <div className="kb-muted-note">暂无反向链接</div>}
              {backlinks.map((bl, idx) => (
                <button key={`${bl.sourcePath}-${bl.line}-${idx}`} type="button" className="kb-card-item" onClick={() => void openNote(bl.sourcePath)}>
                  <span className="kb-card-title">{bl.sourceTitle}</span>
                  <span className="kb-card-meta">{bl.sourcePath}:{bl.line}</span>
                  <span className="kb-card-excerpt">{bl.excerpt}</span>
                </button>
              ))}
            </div>
            {currentNote && currentNote.tags.length > 0 && (
              <div className="kb-section">
                <h4 className="kb-section-title">当前标签</h4>
                <div className="kb-tag-list">
                  {currentNote.tags.map((t) => (
                    <button key={t} type="button" className="kb-tag" onClick={() => { setSearchTag(t); setSidebarTab('search'); }}>
                      #{t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {quickOpenVisible && (
        <div className="kb-modal-backdrop" onClick={() => setQuickOpenVisible(false)}>
          <div className="kb-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="kb-modal-title">快速打开笔记</h3>
            <input
              className="kb-input"
              autoFocus
              placeholder="输入笔记标题或路径快速打开…"
              value={quickOpenQuery}
              onChange={(e) => setQuickOpenQuery(e.target.value)}
            />
            <div className="kb-modal-list">
              {quickOpenHits.map((hit) => (
                <button
                  key={hit.path}
                  type="button"
                  className="kb-tree-item"
                  onClick={() => { setQuickOpenVisible(false); void openNote(hit.path); }}
                >
                  <strong>{hit.title}</strong>
                  <span className="kb-modal-path">{hit.path}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {ambiguousChoice && (
        <div className="kb-modal-backdrop" onClick={() => setAmbiguousChoice(null)}>
          <div className="kb-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="kb-modal-title">存在多个同名目标「{ambiguousChoice.target}」，请选择：</h3>
            <div className="kb-modal-list">
              {ambiguousChoice.candidates.map((cand) => (
                <button
                  key={cand}
                  type="button"
                  className="kb-tree-item"
                  onClick={() => { setAmbiguousChoice(null); void openNote(cand); }}
                >
                  <span>📄</span>
                  <span className="kb-tree-name">{cand}</span>
                </button>
              ))}
            </div>
            <div className="kb-modal-foot">
              <button type="button" className="kb-btn" onClick={() => setAmbiguousChoice(null)}>取消</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
