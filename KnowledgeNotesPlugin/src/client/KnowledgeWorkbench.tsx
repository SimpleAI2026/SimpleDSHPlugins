import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { inlineText, outlineOf, parseInline, parseMarkdown } from '../../../libs/markdown/parse.ts';
import { Button, EmptyState, Notice, Select } from '../../../libs/ui/controls.tsx';
import { Modal, useDialogs } from '../../../libs/ui/dialog.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import { Palette, type PaletteItem } from '../../../libs/ui/palette.tsx';
import { UiScope } from '../../../libs/ui/scope.ts';
import { Splitter } from '../../../libs/ui/splitter.tsx';
import { useToasts } from '../../../libs/ui/toast.tsx';
import { useBusy } from '../../../libs/ui/use-busy.ts';
import { useNarrow } from '../../../libs/ui/use-narrow.ts';
import { useStored } from '../../../libs/ui/use-stored.ts';
import type { GraphModelNode } from '../../../libs/graph/model.ts';
import type { NoteLinkRef, SearchHit, VaultStatus } from '../shared/contracts.ts';
import { KbClientError, callKb } from './api.ts';
import { ContextPanel } from './ContextPanel.tsx';
import { FullGraphContainer } from './FullGraphContainer.tsx';
import { NoteIcon, type NoteIconName } from './icons.tsx';
import { baseName, countWords, dirName, flattenFolders, graphNodeAction, todayPath } from './model.ts';
import { NotePane, SAVE_LABEL } from './NotePane.tsx';
import { SIDEBAR_TITLE, SidebarContent, type SidebarTab } from './Sidebar.tsx';
import { useNotes } from './use-notes.ts';

interface WorkbenchProps {
  /** 公共样式作用域名。 */
  scope?: string;
  onReturnToChat?: () => void;
}

type PaletteState =
  | { kind: 'quick'; query: string }
  | { kind: 'command'; query: string }
  | { kind: 'move'; query: string; path: string };

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));
const withMd = (path: string) => (/\.md$/i.test(path) ? path : `${path}.md`);

function useQuickOpenCandidates(vaultId: string | null, enabled: boolean, query: string): SearchHit[] {
  const [hits, setHits] = useState<SearchHit[]>([]);
  useEffect(() => {
    if (!enabled || !vaultId) { setHits([]); return; }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      callKb<SearchHit[]>('note.quickOpen', { query, limit: 30 }, { vaultId, signal: ctrl.signal })
        .then((res) => { if (!ctrl.signal.aborted) setHits(res.result); })
        .catch(() => {});
    }, 50);
    return () => { window.clearTimeout(timer); ctrl.abort(); };
  }, [vaultId, enabled, query]);
  return hits;
}

const RIBBON_TABS: Array<{ tab: SidebarTab; icon: ReactNode }> = [
  { tab: 'files', icon: <NoteIcon name="files" size={18} /> },
  { tab: 'search', icon: <Icon name="search" size={18} /> },
  { tab: 'tags', icon: <NoteIcon name="tag" size={18} /> },
  { tab: 'bookmarks', icon: <NoteIcon name="bookmark" size={18} /> },
  { tab: 'overview', icon: <NoteIcon name="stats" size={18} /> },
  { tab: 'trash', icon: <Icon name="trash" size={18} /> },
];

export function KnowledgeWorkbench({ scope = 'knowledge-notes', onReturnToChat }: WorkbenchProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(rootRef);
  const dialogs = useDialogs();
  const toasts = useToasts();
  const { isBusy, run } = useBusy();
  const showError = useCallback((cause: unknown) => toasts.show('error', messageOf(cause)), [toasts.show]);
  const confirmDiscard = useCallback(
    () => dialogs.confirm({ title: '放弃未保存的修改？', description: '当前笔记有内容没有保存成功，离开会丢弃它。', confirmLabel: '放弃并离开', tone: 'danger' }),
    [dialogs.confirm],
  );
  const notes = useNotes({ onError: showError, confirmDiscard });
  const { vaults, vaultId, activeVault, note, data } = notes;

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('files');
  const [mainView, setMainView] = useState<'note' | 'graph'>('note');
  const [narrowView, setNarrowView] = useState<'list' | 'main'>('list');
  const [narrowContext, setNarrowContext] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useStored('kb.sidebarHidden', false);
  const [contextPreferred, setContextPreferred] = useStored('kb.contextOpen', true);
  const [sidebarWidth, setSidebarWidth] = useStored('kb.sidebarWidth', 264);
  const [contextWidth, setContextWidth] = useStored('kb.contextWidth', 280);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTag, setSearchTag] = useState('');
  const [palette, setPalette] = useState<PaletteState | null>(null);
  const quickHits = useQuickOpenCandidates(vaultId, palette?.kind === 'quick', palette?.kind === 'quick' ? palette.query : '');
  const [ambiguous, setAmbiguous] = useState<{ target: string; candidates: string[] } | null>(null);
  const [jump, setJump] = useState<{ line: number; nonce: number } | null>(null);
  const jumpNonce = useRef(0);
  const { loadTags, loadOverview, loadTrash, revision: dataRevision } = notes;
  useEffect(() => {
    if (!vaultId) return;
    if (sidebarTab === 'tags') void loadTags(vaultId);
    else if (sidebarTab === 'overview') void loadOverview(vaultId);
    else if (sidebarTab === 'trash') void loadTrash(vaultId);
  }, [vaultId, sidebarTab, dataRevision, loadTags, loadOverview, loadTrash]);

  const jumpTo = useCallback((line: number) => setJump({ line, nonce: ++jumpNonce.current }), []);
  const jumpToHeading = useCallback((content: string, heading: string) => {
    const wanted = heading.trim().toLowerCase();
    const found = outlineOf(parseMarkdown(content)).find((h) => h.text.toLowerCase() === wanted || inlineText(parseInline(heading)).toLowerCase() === h.text.toLowerCase());
    if (found) jumpTo(found.line);
  }, [jumpTo]);
  const pendingHeading = useRef<{ path: string; heading: string } | null>(null);
  useEffect(() => {
    const pending = pendingHeading.current;
    setJump(null);
    if (!pending || note?.path !== pending.path) return;
    pendingHeading.current = null;
    // 等预览渲染出标题后再滚动。
    requestAnimationFrame(() => jumpToHeading(note.content, pending.heading));
  }, [note?.path]);

  const openNote = useCallback(async (path: string) => {
    setMainView('note');
    setNarrowContext(false);
    if (path === notes.note?.path) setNarrowView('main');
    else if (await notes.open(path)) setNarrowView('main');
  }, [notes.note?.path, notes.open]);

  const showTab = (tab: SidebarTab) => {
    if (narrow) setNarrowView('list');
    else if (tab === sidebarTab && !sidebarHidden) {
      setSidebarHidden(true);
      return;
    }
    setSidebarHidden(false);
    setSidebarTab(tab);
  };
  const searchByTag = (tag: string) => {
    setSearchTag(tag);
    setSearchQuery('');
    setSidebarTab('search');
    setSidebarHidden(false);
    setNarrowView('list');
  };
  const showGraph = () => {
    setMainView('graph');
    setNarrowView('main');
  };

  const addVault = async (rootPath: string) => {
    try {
      const { result } = await callKb<VaultStatus>('vault.add', { rootPath });
      await notes.loadVaults();
      if (await notes.switchVault(result.id)) await callKb('vault.select', {}, { vaultId: result.id });
      await notes.loadVaults();
      toasts.show('success', `已添加知识库「${result.name}」`);
    } catch (err) {
      showError(err);
    }
  };

  /** 优先用系统目录选择器；不支持或取消时改为手动输入。 */
  const handleAddVault = async () => {
    // 选择目录期间按钮被禁用会丢焦点，这里记下触发按钮以便归还。
    const trigger = document.activeElement as HTMLElement | null;
    let picked: string | null = null;
    await run('add-vault', async () => {
      try {
        const { result } = await callKb<{ supported: boolean; path: string | null }>('directory.pick');
        picked = result.supported ? result.path : null;
      } catch {
        picked = null;
      }
    });
    picked ??= await dialogs.prompt({ title: '添加知识库', label: '本地目录绝对路径', placeholder: '/path/to/your/notes', confirmLabel: '添加' });
    const rootPath = picked;
    if (rootPath) await run('add-vault', () => addVault(rootPath));
    else requestAnimationFrame(() => trigger?.focus());
  };

  const handleRemoveVault = async (vault: VaultStatus) => {
    const confirmed = await dialogs.confirm({ title: '从列表移除知识库？', description: `只移除「${vault.name}」的登记，磁盘上的文件不受影响。`, confirmLabel: '移除', tone: 'danger' });
    if (!confirmed || !(await notes.leaveNote())) return;
    await run('remove-vault', async () => {
      try {
        await callKb('vault.remove', {}, { vaultId: vault.id });
        await notes.loadVaults();
      } catch (err) {
        showError(err);
      }
    });
  };

  const createNote = async (path: string, content = `# ${baseName(path)}\n\n`) => {
    if (!vaultId) return;
    const { result } = await callKb<{ path: string }>('note.create', { path, content }, { vaultId });
    await notes.loadData(vaultId);
    await openNote(result.path);
  };

  const handleNewNote = async (folder: string) => {
    const name = await dialogs.prompt({ title: '新建笔记', description: folder ? `位置：${folder}/` : undefined, label: '笔记名', placeholder: '例如 读书笔记，或 子目录/笔记名', confirmLabel: '新建' });
    if (!name) return;
    await run('create', () => createNote(withMd(folder ? `${folder}/${name}` : name)).catch(showError));
  };

  const handleNewFolder = async (folder: string) => {
    if (!vaultId) return;
    const name = await dialogs.prompt({ title: '新建文件夹', description: folder ? `位置：${folder}/` : undefined, label: '文件夹名', confirmLabel: '新建' });
    if (!name) return;
    await run('folder', async () => {
      try {
        await callKb('folder.create', { path: folder ? `${folder}/${name}` : name }, { vaultId });
        await notes.loadData(vaultId);
      } catch (err) {
        showError(err);
      }
    });
  };

  const handleToday = () => run('today', async () => {
    const path = todayPath();
    try {
      await createNote(path);
    } catch (err) {
      if (err instanceof KbClientError && err.code === 'NAME_CONFLICT') await openNote(path);
      else showError(err);
    }
  });

  const moveNote = (oldPath: string, newPath: string) => run('rename', async () => {
    if (!vaultId || oldPath === newPath) return;
    try {
      const wasOpen = notes.note?.path === oldPath;
      // 被改写链接的可能正是打开着的笔记，先保存。
      if (!(await notes.leaveNote())) return;
      const { result } = await callKb<{ newPath: string; updatedFiles: string[]; pendingFiles: Array<{ path: string; reason: string }> }>(
        'note.rename',
        { oldPath, newPath, updateLinks: true },
        { vaultId },
      );
      const current = notes.note?.path;
      if (wasOpen) notes.closeNote();
      await notes.loadData(vaultId);
      await notes.loadVaults();
      notes.renameInHistory(oldPath, result.newPath);
      if (wasOpen) await openNote(result.newPath);
      else if (current) await notes.sync(true);
      if (result.pendingFiles.length) toasts.show('warning', `已完成，但有 ${result.pendingFiles.length} 个文件的链接更新待处理`);
      else toasts.show('success', result.updatedFiles.length ? `已完成，更新了 ${result.updatedFiles.length} 个文件中的链接` : '已完成');
    } catch (err) {
      showError(err);
    }
  });

  const handleRename = async () => {
    if (!note) return;
    const next = await dialogs.prompt({ title: '重命名笔记', description: '指向它的链接会一并更新。', label: '相对路径', defaultValue: note.path, confirmLabel: '重命名' });
    if (next) await moveNote(note.path, withMd(next));
  };

  const handleDelete = async () => {
    if (!vaultId || !note) return;
    const confirmed = await dialogs.confirm({ title: '移入回收站？', description: `「${note.path}」将移入知识库的回收站（.foam/trash/），之后可以恢复。`, confirmLabel: '移入回收站', tone: 'danger' });
    if (!confirmed) return;
    await run('delete', async () => {
      try {
        await notes.discardPending();
        await callKb('note.delete', { path: note.path }, { vaultId });
        notes.closeNote();
        setNarrowView('list');
        await notes.loadData(vaultId);
        void notes.loadTrash(vaultId);
        await notes.loadVaults();
        toasts.show('success', '已移入回收站');
      } catch (err) {
        showError(err);
      }
    });
  };

  const handleRestore = (trashId: string) => void run(`restore:${trashId}`, async () => {
    if (!vaultId) return;
    try {
      await callKb('trash.restore', { trashId }, { vaultId });
      await notes.loadData(vaultId);
      await notes.loadTrash(vaultId);
      toasts.show('success', '已恢复');
    } catch (err) {
      showError(err);
    }
  });

  const handleSaveCopy = () => void run('conflict-copy', async () => {
    if (!vaultId || !note) return;
    try {
      const copy = note.path.replace(/\.md$/i, `-conflict-${Date.now()}.md`);
      await callKb('note.create', { path: copy, content: notes.draft }, { vaultId });
      // 本地内容已存进副本，原笔记放弃本地改动。
      notes.closeNote();
      await notes.loadData(vaultId);
      await openNote(copy);
    } catch (err) {
      showError(err);
    }
  });

  const offerCreate = async (path: string) => {
    const confirmed = await dialogs.confirm({ title: '新建这篇笔记？', description: `笔记「${path}」尚不存在。`, confirmLabel: '新建' });
    if (confirmed) await createNote(path).catch(showError);
  };

  const handleOpenLink = async (link: NoteLinkRef) => {
    if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) {
      setAmbiguous({ target: link.target, candidates: link.ambiguousCandidates });
    } else if (link.resolvedPath) {
      if (link.heading) {
        if (link.resolvedPath === note?.path) jumpToHeading(notes.draft, link.heading);
        else pendingHeading.current = { path: link.resolvedPath, heading: link.heading };
      }
      await openNote(link.resolvedPath);
    } else {
      await offerCreate(withMd(link.target));
    }
  };

  const handleGraphNodeAction = useCallback((id: string, sourceNodes: GraphModelNode[]) => {
    const action = graphNodeAction(id, sourceNodes, withMd);
    if (!action) return;
    if (action.kind === 'tag') {
      setSearchTag(action.tag);
      setSearchQuery('');
      setSidebarTab('search');
      setSidebarHidden(false);
      setNarrowView('list');
    } else if (action.kind === 'missing') void offerCreate(action.path);
    else void openNote(action.path);
  }, [openNote, offerCreate, setSidebarHidden]);

  const refresh = () => run('refresh', async () => {
    await notes.sync(true);
    toasts.show('success', '已与磁盘同步');
  });

  const contextOpen = narrow ? narrowContext : contextPreferred;
  const toggleContext = () => (narrow ? setNarrowContext((v) => !v) : setContextPreferred(!contextPreferred));
  const usable = Boolean(activeVault?.available);

  // 快捷键只在焦点位于本面板（或无焦点）时生效。
  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcuts.current = (event) => {
    const root = rootRef.current;
    const target = event.target as Node | null;
    if (!usable || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.defaultPrevented || !root?.getClientRects().length) return;
    if (target !== document.body && !root.contains(target) && !palette) return;
    const key = event.key.toLowerCase();
    if (key === 'k' || key === 'o') setPalette((p) => (p?.kind === 'quick' ? null : { kind: 'quick', query: '' }));
    else if (key === 'p') setPalette((p) => (p?.kind === 'command' ? null : { kind: 'command', query: '' }));
    else if (key === 'e' && note) notes.setPreviewMode(notes.previewMode === 'preview' ? 'edit' : 'preview');
    else return;
    event.preventDefault();
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const commands: Array<{ id: string; label: string; hint?: string; icon: NoteIconName; run: () => void; when?: boolean }> = [
    { id: 'new-note', label: '新建笔记', icon: 'file-plus', run: () => void handleNewNote(note ? dirName(note.path) : '') },
    { id: 'new-folder', label: '新建文件夹', icon: 'folder-plus', run: () => void handleNewFolder('') },
    { id: 'today', label: '打开今日笔记', icon: 'calendar', run: () => void handleToday() },
    { id: 'graph', label: '打开知识图谱', icon: 'graph', run: showGraph },
    { id: 'search', label: '全文搜索', icon: 'files', run: () => { setSidebarTab('search'); setSidebarHidden(false); setNarrowView('list'); } },
    { id: 'sync', label: '与磁盘同步', icon: 'collapse', run: () => void refresh() },
    { id: 'rename', label: '重命名当前笔记', icon: 'move', run: () => void handleRename(), when: Boolean(note) },
    { id: 'move', label: '移动当前笔记到文件夹', icon: 'move', run: () => note && setPalette({ kind: 'move', query: '', path: note.path }), when: Boolean(note) },
    { id: 'add-vault', label: '添加知识库', icon: 'folder-plus', run: () => void handleAddVault() },
    { id: 'remove-vault', label: '从列表移除当前知识库', icon: 'collapse', run: () => activeVault && void handleRemoveVault(activeVault) },
  ];

  const renderPalette = () => {
    if (!palette) return null;
    const query = palette.query.trim().toLowerCase();
    let title: string;
    let placeholder: string;
    let items: PaletteItem[];
    let pick: (item: PaletteItem) => void;
    if (palette.kind === 'quick') {
      title = '快速打开';
      placeholder = '输入笔记标题或路径…';
      items = quickHits
        .map((h) => ({ id: h.path, label: h.title, hint: h.path, icon: <Icon name="file" size={14} /> }));
      if (query && items.length === 0) items = [{ id: '\u0000new', label: `新建「${palette.query.trim()}」`, icon: <Icon name="plus" size={14} /> }];
      pick = (item) => {
        if (item.id === '\u0000new') void createNote(withMd(palette.query.trim())).catch(showError);
        else void openNote(item.id);
      };
    } else if (palette.kind === 'command') {
      title = '命令面板';
      placeholder = '输入命令…';
      items = commands.filter((c) => c.when !== false && c.label.toLowerCase().includes(query)).map((c) => ({ id: c.id, label: c.label, icon: <NoteIcon name={c.icon} size={14} /> }));
      pick = (item) => commands.find((c) => c.id === item.id)?.run();
    } else {
      title = `移动「${baseName(palette.path)}」到…`;
      placeholder = '选择目标文件夹…';
      items = ['', ...flattenFolders(data.tree)]
        .filter((f) => f !== dirName(palette.path) && (f || '根目录').toLowerCase().includes(query))
        .map((f) => ({ id: `folder:${f}`, label: f || '根目录', icon: <Icon name="folder" size={14} /> }));
      const source = palette.path;
      pick = (item) => {
        const folder = item.id.slice('folder:'.length);
        const file = source.slice(source.lastIndexOf('/') + 1);
        void moveNote(source, folder ? `${folder}/${file}` : file);
      };
    }
    return (
      <Palette
        title={title}
        placeholder={placeholder}
        query={palette.query}
        onQueryChange={(next) => setPalette({ ...palette, query: next })}
        items={items}
        onPick={(item) => { setPalette(null); pick(item); }}
        onClose={() => setPalette(null)}
      />
    );
  };

  const returnButton = onReturnToChat && (
    <button type="button" className="kb-ribbon-item" aria-label="返回对话" title="返回对话" onClick={() => void notes.leaveNote().then((ok) => ok && onReturnToChat())}>
      <Icon name="arrow-left" size={18} />
    </button>
  );
  const addVaultButton = <Button variant="primary" size="lg" busy={isBusy('add-vault')} onClick={() => void handleAddVault()}>添加知识库</Button>;

  let content: ReactNode;
  if (!notes.loaded) {
    content = <EmptyState title="正在加载…" loading />;
  } else if (vaults.length === 0) {
    content = (
      <div className="kb-welcome">
        {onReturnToChat && <Button variant="quiet" onClick={onReturnToChat}><Icon name="arrow-left" />返回对话</Button>}
        {notes.loadError
          ? <EmptyState title="无法加载知识库" description={notes.loadError} icon={<Icon name="warning" size={26} />} action={<Button onClick={() => void notes.loadVaults()}>重试</Button>} />
          : <EmptyState title="添加第一个知识库" description="选择一个 Markdown / Obsidian 文件夹。笔记始终是你本地的纯 Markdown 文件。" icon={<Icon name="book" size={26} />} action={addVaultButton} />}
      </div>
    );
  } else {
    const showSidebar = usable && (narrow || !sidebarHidden);
    const showContext = usable && mainView === 'note' && Boolean(note) && contextOpen;
    content = (
      <>
        <div className="kb-shell">
          <nav className="kb-ribbon" aria-label="笔记功能">
            {RIBBON_TABS.map(({ tab, icon }) => (
              <button key={tab} type="button" className="kb-ribbon-item" aria-label={SIDEBAR_TITLE[tab]} title={SIDEBAR_TITLE[tab]} aria-pressed={showSidebar && sidebarTab === tab && (!narrow || narrowView === 'list')} disabled={!usable} onClick={() => showTab(tab)}>
                {icon}
              </button>
            ))}
            <span className="kb-ribbon-divider" />
            <button type="button" className="kb-ribbon-item" aria-label="知识图谱" title="知识图谱" aria-pressed={mainView === 'graph'} disabled={!usable} onClick={() => (mainView === 'graph' && !narrow ? setMainView('note') : showGraph())}><NoteIcon name="graph" size={18} /></button>
            <button type="button" className="kb-ribbon-item" aria-label="今日笔记" title="今日笔记" disabled={!usable} onClick={() => void handleToday()}><NoteIcon name="calendar" size={18} /></button>
            <button type="button" className="kb-ribbon-item" aria-label="命令面板" title="命令面板（⌘P）" disabled={!usable} onClick={() => setPalette({ kind: 'command', query: '' })}><NoteIcon name="command" size={18} /></button>
            <span className="dshx-toolbar-spacer" />
            {returnButton}
          </nav>

          {(showSidebar || !usable) && (
            <aside className="kb-sidebar" style={{ '--kb-width': `${sidebarWidth}px` } as CSSProperties}>
              <header className="kb-side-head">
                <h2>{usable ? SIDEBAR_TITLE[sidebarTab] : '知识库'}</h2>
                {usable && <Button variant="icon" size="sm" aria-label="快速打开" title="快速打开（⌘K）" onClick={() => setPalette({ kind: 'quick', query: '' })}><Icon name="search" /></Button>}
                {usable && <Button variant="icon" size="sm" aria-label="刷新索引" title="与磁盘同步" busy={isBusy('refresh')} onClick={() => void refresh()}><Icon name="refresh" /></Button>}
              </header>
              {usable && (
                <div className="kb-scroll">
                  <SidebarContent
                    notes={notes}
                    tab={sidebarTab}
                    searchQuery={searchQuery}
                    onSearchQuery={setSearchQuery}
                    searchTag={searchTag}
                    onSearchTag={(tag) => (tag ? searchByTag(tag) : setSearchTag(''))}
                    onOpen={(path) => void openNote(path)}
                    onNewNote={(folder) => void handleNewNote(folder)}
                    onNewFolder={(folder) => void handleNewFolder(folder)}
                    onMove={(path) => setPalette({ kind: 'move', query: '', path })}
                    onRestore={handleRestore}
                    onError={showError}
                    isBusy={isBusy}
                  />
                </div>
              )}
              <footer className="kb-side-foot">
                <Select
                  label="选择知识库"
                  hideLabel
                  fieldClassName="kb-vault"
                  chevron={<Icon name="chevron-down" size={14} />}
                  value={vaultId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    void notes.switchVault(id).then((ok) => (ok ? callKb('vault.select', {}, { vaultId: id }) : null)).catch(showError);
                  }}
                  options={vaults.map((v) => ({ value: v.id, label: v.available ? v.name : `${v.name}（不可用）` }))}
                />
                <Button variant="icon" size="sm" aria-label="添加知识库" title="添加知识库" busy={isBusy('add-vault')} onClick={() => void handleAddVault()}><Icon name="plus" /></Button>
              </footer>
            </aside>
          )}
          {showSidebar && !narrow && <Splitter label="调整侧栏宽度" width={sidebarWidth} min={200} max={440} onResize={setSidebarWidth} />}

          <main className="kb-main">
            {!usable ? (
              <EmptyState
                title="知识库目录当前不可用"
                description={activeVault?.unavailableReason ?? activeVault?.rootPath}
                icon={<Icon name="warning" size={26} />}
                action={activeVault && <Button variant="danger" busy={isBusy('remove-vault')} onClick={() => void handleRemoveVault(activeVault)}>从列表移除此记录</Button>}
              />
            ) : mainView === 'graph' ? (
              <>
                <div className="kb-editor-bar">
                  {narrow && <Button variant="icon" size="sm" aria-label="返回列表" onClick={() => setNarrowView('list')}><Icon name="arrow-left" /></Button>}
                  <span className="kb-crumbs"><span className="is-current">知识图谱</span></span>
                  <span className="dshx-toolbar-spacer" />
                  <Button variant="icon" size="sm" aria-label="关闭图谱" title="关闭图谱" onClick={() => setMainView('note')}><Icon name="close" /></Button>
                </div>
                <FullGraphContainer key={vaultId} notes={notes} onOpenNode={handleGraphNodeAction} />
              </>
            ) : note ? (
              <NotePane
                notes={notes}
                narrow={narrow}
                contextOpen={contextOpen}
                jump={jump}
                onBackToList={() => setNarrowView('list')}
                onToggleContext={toggleContext}
                onRename={() => void handleRename()}
                onMove={() => setPalette({ kind: 'move', query: '', path: note.path })}
                onDelete={() => void handleDelete()}
                onSaveCopy={handleSaveCopy}
                onOpenLink={(link) => void handleOpenLink(link)}
                onAnchor={(heading) => jumpToHeading(notes.draft, heading)}
                onTag={searchByTag}
                isBusy={isBusy}
              />
            ) : (
              <EmptyState
                title="选择或新建一篇笔记"
                description="⌘K 快速打开，⌘P 命令面板。正文里输入 [[ 链接其他笔记。"
                icon={<Icon name="file" size={26} />}
                action={(
                  <div className="kb-empty-actions">
                    <Button variant="primary" busy={isBusy('create')} onClick={() => void handleNewNote('')}><Icon name="plus" />新建笔记</Button>
                    <Button onClick={() => void handleToday()}><NoteIcon name="calendar" />今日笔记</Button>
                    <Button onClick={showGraph}><NoteIcon name="graph" />知识图谱</Button>
                    {narrow && <Button onClick={() => setNarrowView('list')}>返回列表</Button>}
                  </div>
                )}
              />
            )}
          </main>

          {showContext && !narrow && <Splitter label="调整右栏宽度" side="right" width={contextWidth} min={220} max={460} onResize={setContextWidth} />}
          {showContext && (
            <aside className="kb-context" aria-label="链接与大纲" style={{ '--kb-width': `${contextWidth}px` } as CSSProperties}>
              {narrow && <Button size="sm" onClick={() => setNarrowContext(false)}><Icon name="close" size={12} />关闭</Button>}
              <ContextPanel
                notes={notes}
                onOpenNode={(id, sourceNodes) => handleGraphNodeAction(id, sourceNodes ?? [])}
                onOpen={(path) => void openNote(path)}
                onOpenLink={(link) => void handleOpenLink(link)}
                onJump={jumpTo}
                onTag={searchByTag}
              />
            </aside>
          )}
        </div>
        {usable && (
          <footer className="kb-status">
            <span>{data.stats?.noteCount ?? data.overview?.noteCount ?? 0} 篇笔记 · {data.stats?.linkCount ?? data.overview?.linkCount ?? 0} 条链接</span>
            <span className="dshx-toolbar-spacer" />
            {note && mainView === 'note' && (
              <>
                <span>{countWords(notes.draft)} 字</span>
                <span className={`kb-save-state is-${notes.status}`} role="status">{SAVE_LABEL[notes.status]}</span>
              </>
            )}
          </footer>
        )}
      </>
    );
  }

  return (
    <UiScope scope={scope}>
      <div ref={rootRef} className="kb-root" data-dshx={scope} data-narrow={narrow} data-view={narrowView}>
        {notes.loadError && vaults.length > 0 && (
          <div className="kb-inset">
            <Notice tone="error" dismissIcon={<Icon name="close" size={14} />} onDismiss={() => notes.setLoadError(null)}>{notes.loadError}</Notice>
          </div>
        )}
        {content}
        {toasts.element}
        {renderPalette()}
        {ambiguous && (
          <Modal
            title={`存在多个同名目标「${ambiguous.target}」`}
            description="请选择要打开的笔记。"
            onClose={() => setAmbiguous(null)}
            footer={<Button onClick={() => setAmbiguous(null)}>取消</Button>}
          >
            <div className="kb-picker">
              {ambiguous.candidates.map((candidate) => (
                <button key={candidate} type="button" className="kb-row" onClick={() => { setAmbiguous(null); void openNote(candidate); }}>
                  <Icon name="file" /><span className="kb-row-name">{candidate}</span>
                </button>
              ))}
            </div>
          </Modal>
        )}
        {dialogs.element}
      </div>
    </UiScope>
  );
}
