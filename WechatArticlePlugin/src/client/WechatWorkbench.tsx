import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, SegmentedControl } from '../../../libs/ui/controls.tsx';
import { Modal, useDialogs } from '../../../libs/ui/dialog.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import { UiScope } from '../../../libs/ui/scope.ts';
import { useToasts } from '../../../libs/ui/toast.tsx';
import { useBusy } from '../../../libs/ui/use-busy.ts';
import { useNarrow } from '../../../libs/ui/use-narrow.ts';
import type {
  ArticleDraft,
  DraftSummary,
  FileOpenResult,
  FolderFilesResult,
  RenderedArticle,
  ThemeDescriptor,
} from '../shared/contracts.ts';
import { getPreviewDevice } from '../shared/devices.ts';
import { EXPOSED_THEMES } from '../shared/themes.ts';
import { callWx } from './api.ts';
import { DevicePicker } from './DevicePicker.tsx';
import { plainTextFromHtml, renderDraft, renderKey, ThemeUnavailableError, writeClipboard } from './draft-actions.ts';
import { DraftList, type DraftAction } from './DraftList.tsx';
import { DraftSession, type SaveStatus } from './draft-store.ts';
import { FolderFilesDialog, SaveTargetDialog, useFolderPicker, type SaveTarget } from './FolderDialogs.tsx';
import { PreviewStage } from './PreviewStage.tsx';
import { svgHtmlToPngBlob, type RenderedDiagramSvg } from './renderer-client.ts';
import { StyleDialog } from './StyleDialog.tsx';

interface WorkbenchProps {
  /** 公共样式作用域名。 */
  scope?: string;
  onReturnToChat?: () => void;
}

type ViewMode = 'split' | 'edit' | 'preview';

/** 源文件所在文件夹；没有源文件时为空串。 */
function folderOf(filePath: string | undefined): string {
  return filePath ? filePath.replace(/[\\/][^\\/]*$/, '') || '/' : '';
}

/** 默认文件名（不含扩展名）：优先源文件名，其次草稿标题。 */
function fileStem(draft: ArticleDraft): string {
  const fromSource = draft.sourcePath?.replace(/^.*[\\/]/, '').replace(/\.(md|markdown)$/i, '');
  return fromSource || draft.title.replace(/[\\/:*?"<>|\n]+/g, '-').trim() || 'article';
}

/** 「1229-0955」样式的时间戳，避免重复导出时撞名。 */
function timeStamp(date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`;
}

const THEMES: readonly ThemeDescriptor[] = EXPOSED_THEMES;

function saveStatusText(status: SaveStatus): string {
  switch (status) {
    case 'pending':
      return '未保存…';
    case 'saving':
      return '保存中…';
    case 'saved':
      return '已保存';
    case 'error':
      return '保存失败，重试';
    case 'conflict':
      return '草稿冲突，处理';
    default:
      return '已保存';
  }
}

export function WechatWorkbench({ scope = 'wechat-article', onReturnToChat }: WorkbenchProps) {
  const toasts = useToasts();
  const noticeRef = useRef<(kind: 'ok' | 'warn' | 'error', text: string) => void>(() => {});
  noticeRef.current = (kind, text) => {
    toasts.show(kind === 'ok' ? 'success' : kind === 'warn' ? 'warning' : 'error', text);
  };

  const session = useMemo(
    () =>
      new DraftSession({
        api: { call: (action, payload) => callWx(action, payload) },
        onNotice: (kind, text) => noticeRef.current(kind, text),
      }),
    [],
  );
  const [snapshot, setSnapshot] = useState(() => session.getState());
  const [preview, setPreview] = useState<{ key: string; article: RenderedArticle; diagramSvgs: RenderedDiagramSvg[] } | null>(null);
  const [rendering, setRendering] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [styleOpen, setStyleOpen] = useState(false);
  const [listOpen, setListOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [saveBackConflict, setSaveBackConflict] = useState<ArticleDraft | null>(null);
  const [fileConflict, setFileConflict] = useState<FileOpenResult | null>(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);

  const genRef = useRef(0);
  const articleRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(rootRef);
  const dialogs = useDialogs();
  const [folderFiles, setFolderFiles] = useState<FolderFilesResult | null>(null);
  const [saveTarget, setSaveTarget] = useState<SaveTarget | null>(null);
  const promptFolderPath = useCallback(
    () => dialogs.prompt({ title: '输入文件夹路径', description: '当前环境没有提供文件夹选择器。', label: '文件夹路径', confirmLabel: '确定' }),
    [dialogs.prompt],
  );
  const folderPicker = useFolderPicker(promptFolderPath);
  const { isBusy, run } = useBusy();
  const setNotice = useCallback(
    (notice: { kind: 'ok' | 'warn' | 'error'; text: string }) => {
      noticeRef.current(notice.kind, notice.text);
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = session.subscribe(setSnapshot);
    void session.load();
    return () => {
      // 离开面板前提交尚未落盘的内容与偏好；dispose 取消防抖定时器。
      void session.flush();
      void session.flushPrefs();
      unsubscribe();
      session.dispose();
    };
  }, [session]);

  useEffect(() => {
    if (snapshot.conflict) setConflictDialogOpen(true);
  }, [snapshot.conflict]);

  const active = snapshot.active;
  const themeDesc = active ? THEMES.find((t) => t.id === active.themeId) : undefined;
  const themeAvailable = !active || Boolean(themeDesc);
  const device = getPreviewDevice(snapshot.ui.previewDeviceId);
  const sourcePath = active?.sourcePath;
  const rendered = active ? preview?.article ?? null : null;
  const diagramSvgs = active ? preview?.diagramSvgs ?? [] : [];

  const renderSourceKey = active ? renderKey(active) : '';

  // 样式与正文的内存值直接驱动预览；不等待保存，迟到结果按 generation 丢弃。
  useEffect(() => {
    const draft = session.getState().active;
    const gen = ++genRef.current;
    if (!draft || !THEMES.some((t) => t.id === draft.themeId)) {
      setPreview(null);
      setRendering(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setRendering(true);
      void renderDraft(draft, controller.signal)
        .then((out) => {
          if (gen !== genRef.current) return;
          setPreview({ key: renderKey(draft), article: out.article, diagramSvgs: out.diagramSvgs });
          setRendering(false);
        })
        .catch((err) => {
          if (gen !== genRef.current || controller.signal.aborted) return;
          setRendering(false);
          setNotice({ kind: 'error', text: `渲染失败：${err instanceof Error ? err.message : String(err)}` });
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [renderSourceKey, session, setNotice]);

  const handleOpenFolder = async () => {
    try {
      const folder = await folderPicker.pickFolder();
      if (!folder) return;
      const { result } = await callWx<FolderFilesResult>('folder.files', { path: folder });
      setFolderFiles(result);
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const openFile = async (filePath: string) => {
    if (!(await session.flush())) {
      setNotice({ kind: 'warn', text: '当前草稿尚未保存，无法打开文件' });
      return;
    }
    try {
      const { result } = await callWx<FileOpenResult>('file.open', { path: filePath });
      setFolderFiles(null);
      if (result.status === 'existing') {
        setFileConflict(result);
        return;
      }
      await session.adoptDraft(result.draft);
      setNotice({ kind: 'ok', text: `已打开：${result.path}` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const resolveFileConflict = async (resolution: 'disk' | 'draft') => {
    const pending = fileConflict;
    if (!pending) return;
    try {
      const payload: Record<string, unknown> = { path: pending.path, resolution, draftId: pending.draftId };
      if (resolution === 'disk') {
        const existing = pending.draft;
        payload.expectedRevision = existing.revision;
      }
      const { result } = await callWx<FileOpenResult>('file.open', payload);
      await session.adoptDraft(result.draft);
      setFileConflict(null);
      setNotice({
        kind: 'ok',
        text: resolution === 'disk' ? `已用磁盘内容更新草稿：${result.path}` : `已继续编辑草稿：${result.path}`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

  /** 当前草稿且预览结果对应最新内容时复用，否则按需渲染。 */
  const articleFor = async (draft: ArticleDraft): Promise<RenderedArticle> =>
    preview && preview.key === renderKey(draft) ? preview.article : (await renderDraft(draft)).article;

  const reportCopyFailure = (err: unknown, id: string) => {
    if (err instanceof ThemeUnavailableError) {
      setNotice({ kind: 'warn', text: err.message });
      return;
    }
    const hint = session.getState().active?.id === id ? '可在预览区手动全选复制，或使用「导出 HTML」。' : '请切换到该草稿后再复制。';
    setNotice({ kind: 'warn', text: `剪贴板写入失败（${errorText(err)}）。${hint}` });
  };

  // 以下三个复制函数必须在点击处理中同步调用到 writeClipboard，中间不能 await。
  const copyForWechat = async (id: string) => {
    const article = session.resolveDraft(id).then(articleFor);
    const plain = article.then((a) => {
      const shown = preview?.article === a ? articleRef.current?.innerText : undefined;
      return shown ?? plainTextFromHtml(a.html);
    });
    try {
      await writeClipboard({ 'text/html': article.then((a) => a.html), 'text/plain': plain });
      const hasMedia = (await article).assets.length > 0;
      const assetHint = session.getState().active?.id === id
        ? '请使用下方资产区的「复制 PNG」逐张上传。'
        : '请切换到该草稿后逐张复制图表 PNG。';
      setNotice({
        kind: hasMedia ? 'warn' : 'ok',
        text: hasMedia
          ? `已复制富文本排版！若公众号编辑器过滤了图片/图表，${assetHint}`
          : '已复制公众号富文本排版，可直接粘贴到微信公众号后台编辑器。',
      });
    } catch (err) {
      reportCopyFailure(err, id);
    }
  };

  const copyMarkdown = async (id: string) => {
    try {
      await writeClipboard({ 'text/plain': session.resolveDraft(id).then((draft) => draft.markdown) });
      setNotice({ kind: 'ok', text: '已复制 Markdown' });
    } catch (err) {
      reportCopyFailure(err, id);
    }
  };

  const copyHtmlSource = async (id: string) => {
    try {
      await writeClipboard({ 'text/plain': session.resolveDraft(id).then(articleFor).then((a) => a.html) });
      setNotice({ kind: 'ok', text: '已复制 HTML 代码' });
    } catch (err) {
      reportCopyFailure(err, id);
    }
  };

  const saveAs = async (id: string) => {
    try {
      const draft = await session.resolveDraft(id);
      setSaveTarget({
        title: '另存为',
        description: `把「${draft.title}」另存为 Markdown 文件，不会覆盖已有文件。`,
        initialFolder: folderOf(draft.sourcePath),
        initialName: `${fileStem(draft)}${draft.sourcePath ? '-副本' : ''}.md`,
        confirmLabel: '保存',
        onSave: async (path) => {
          const latest = await session.resolveDraft(id);
          const { result } = await callWx<{ path: string; draft: ArticleDraft }>('file.saveAs', {
            path,
            content: latest.markdown,
            draftId: id,
          });
          session.applyFileBinding(result.draft);
          setNotice({ kind: 'ok', text: `已另存为：${result.path}` });
        },
      });
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err) });
    }
  };

  const saveToSource = async (id: string) => {
    let draft: ArticleDraft | undefined;
    try {
      draft = await session.resolveDraft(id);
      if (!draft.sourcePath) return;
      if (!draft.sourceVersion) {
        setNotice({ kind: 'warn', text: `请先用「打开文件夹」重新打开 ${draft.sourcePath}，再保存到原文件。` });
        return;
      }
      const { result } = await callWx<{ path: string; draft: ArticleDraft }>('file.save', {
        path: draft.sourcePath,
        content: draft.markdown,
        expectedVersion: draft.sourceVersion,
        draftId: id,
      });
      session.applyFileBinding(result.draft);
      setNotice({ kind: 'ok', text: `已保存：${result.path}` });
    } catch (err) {
      if (draft && (err as { code?: string }).code === 'STALE_VERSION') {
        setSaveBackConflict(draft);
        return;
      }
      setNotice({ kind: 'error', text: errorText(err) });
    }
  };

  const reloadFromDisk = async (id: string) => {
    try {
      if (!(await session.flush())) {
        setNotice({ kind: 'warn', text: '当前草稿尚未保存，无法重新读取文件' });
        return;
      }
      const latest = await session.resolveDraft(id);
      const { result } = await callWx<FileOpenResult>('file.open', {
        path: latest.sourcePath,
        resolution: 'disk',
        draftId: id,
        expectedRevision: latest.revision,
      });
      await session.adoptDraft(result.draft);
      setSaveBackConflict(null);
      setNotice({ kind: 'ok', text: `已用磁盘内容更新草稿：${result.path}` });
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err) });
    }
  };

  const handleCopyDiagramPng = async (diag: RenderedDiagramSvg) => {
    try {
      const blob = await svgHtmlToPngBlob(diag.svgHtml, 2);
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setNotice({ kind: 'ok', text: `已复制图表 ${diag.id} 为 PNG 图片，可直接粘贴到公众号编辑器。` });
      } else {
        throw new Error('当前环境不支持写入 PNG 到剪贴板');
      }
    } catch (err) {
      setNotice({ kind: 'error', text: `PNG 复制失败：${err instanceof Error ? err.message : String(err)}` });
    }
  };

  const exportHtml = async (id: string) => {
    try {
      const draft = await session.resolveDraft(id);
      if (!THEMES.some((t) => t.id === draft.themeId)) throw new ThemeUnavailableError(draft.themeId);
      setSaveTarget({
        title: '导出 HTML',
        description: `导出「${draft.title}」，不会覆盖已有文件。`,
        initialFolder: folderOf(draft.sourcePath),
        initialName: `${fileStem(draft)}-wechat-${timeStamp()}.html`,
        confirmLabel: '导出',
        onSave: async (outputPath) => {
          const article = await articleFor(await session.resolveDraft(id));
          const { result } = await callWx<{ path: string; bytes: number }>('export.html', {
            outputPath,
            documentHtml: article.documentHtml,
          });
          setNotice({
            kind: article.selfContained ? 'ok' : 'warn',
            text: `已导出 HTML：${result.path}（${result.bytes} 字节${article.selfContained ? '，本地自包含' : '，含未下载远程图，非完全自包含'}）`,
          });
        },
      });
    } catch (err) {
      setNotice({ kind: err instanceof ThemeUnavailableError ? 'warn' : 'error', text: errorText(err) });
    }
  };

  const handleNewDraft = async () => {
    const ok = await session.createDraft();
    if (ok && narrow) setListOpen(false);
  };

  const handleRenameDraft = async (item: DraftSummary) => {
    const input = await dialogs.prompt({
      title: '重命名草稿',
      label: '草稿标题',
      defaultValue: item.title,
      confirmLabel: '重命名',
    });
    if (input === null) return;
    await session.renameDraft(item.id, input);
  };

  const handleDeleteDraft = async (item: DraftSummary) => {
    const ok = await dialogs.confirm({
      title: '删除草稿',
      description: `将永久删除「${item.title}」，本版本不支持恢复。`,
      confirmLabel: '删除',
      tone: 'danger',
    });
    if (ok) await session.deleteDraft(item.id);
  };

  const handleDraftAction = (action: DraftAction, item: DraftSummary) => {
    const handlers: Record<DraftAction, () => Promise<unknown>> = {
      'copy-wechat': () => copyForWechat(item.id),
      'copy-markdown': () => copyMarkdown(item.id),
      'copy-html': () => copyHtmlSource(item.id),
      'save-source': () => saveToSource(item.id),
      'save-as': () => saveAs(item.id),
      'export-html': () => exportHtml(item.id),
      rename: () => handleRenameDraft(item),
      delete: () => handleDeleteDraft(item),
    };
    // run 会同步调用任务，剪贴板写入仍处在用户手势内。
    void run(`draft:${action}:${item.id}`, handlers[action]);
  };

  const effectiveMode: ViewMode = narrow && viewMode === 'split' ? 'edit' : viewMode;
  const modeOptions = ([
    { value: 'edit', label: '仅编辑' },
    { value: 'split', label: '分栏' },
    { value: 'preview', label: '仅预览' },
  ] as const).filter((option) => !narrow || option.value !== 'split');

  return (
    <UiScope scope={scope}>
      <div ref={rootRef} className="wx-root" data-dshx={scope} data-narrow={narrow}>
        <header className="dshx-toolbar">
          <Button
            variant="quiet"
            size="sm"
            aria-label="草稿列表"
            title="草稿列表"
            aria-pressed={listOpen}
            onClick={() => setListOpen((v) => !v)}
          >
            <Icon name="sidebar" />
          </Button>
          <h2 className="dshx-toolbar-title">文章排版</h2>

          <span className="dshx-toolbar-spacer" />
          <SegmentedControl<ViewMode> ariaLabel="排版视图切换" value={effectiveMode} onChange={setViewMode} options={modeOptions} />
          <span className="dshx-toolbar-spacer" />

          {active && (
            <button
              type="button"
              className="wx-save-status"
              data-status={snapshot.saveStatus}
              title={snapshot.saveError ?? '草稿自动保存状态'}
              aria-label={`草稿保存状态：${saveStatusText(snapshot.saveStatus)}`}
              onClick={() => {
                if (snapshot.saveStatus === 'error') void session.retrySave();
                else if (snapshot.saveStatus === 'conflict') setConflictDialogOpen(true);
              }}
              disabled={snapshot.saveStatus !== 'error' && snapshot.saveStatus !== 'conflict'}
            >
              {saveStatusText(snapshot.saveStatus)}
            </button>
          )}
          <Button aria-haspopup="dialog" aria-expanded={styleOpen} onClick={() => setStyleOpen(true)} disabled={!active}>
            <Icon name="sliders" />
            <span className="wx-wide-only">样式</span>
          </Button>
          <Button
            variant="primary"
            disabled={rendering || !rendered}
            aria-busy={rendering || undefined}
            onClick={() => active && void copyForWechat(active.id)}
          >
            <Icon name="copy" />
            复制到公众号
          </Button>
          {onReturnToChat && (
            <Button variant="quiet" aria-label="返回对话" title="返回对话" onClick={onReturnToChat}>
              <Icon name="arrow-left" />
              <span className="wx-wide-only">返回对话</span>
            </Button>
          )}
        </header>

        <div className="wx-main">
          {listOpen && (
            <DraftList
              drafts={snapshot.drafts}
              activeId={active?.id}
              loaded={snapshot.loaded}
              query={query}
              onQueryChange={setQuery}
              onNew={() => void handleNewDraft()}
              onOpenFolder={() => void run('open-folder', handleOpenFolder)}
              onSelect={(id) => {
                void session.switchDraft(id);
                if (narrow) setListOpen(false);
              }}
              onAction={handleDraftAction}
            />
          )}

          <div className="wx-work">
            {!snapshot.loaded && <div className="wx-empty">正在加载草稿…</div>}
            {snapshot.loaded && !active && (
              <div className="wx-empty">
                <Icon name="file" size={28} />
                <h3>还没有草稿</h3>
                <p>新建一份草稿开始写作；每一份草稿都会单独保存，切换或新建不会丢失旧内容。</p>
                <div className="wx-empty-actions">
                  <Button variant="primary" onClick={() => void handleNewDraft()}>
                    <Icon name="plus" />新建草稿
                  </Button>
                  <Button onClick={() => void run('open-folder', handleOpenFolder)}>
                    <Icon name="folder" />打开文件夹
                  </Button>
                </div>
              </div>
            )}
            {snapshot.loaded && active && (
              <div className={`wx-body ${effectiveMode === 'split' ? 'split' : ''}`}>
                {effectiveMode !== 'preview' && (
                  <section className="wx-editor-pane">
                    <div className="wx-pane-head">
                      <span title={sourcePath}>{sourcePath ?? '未关联本地文件'}</span>
                    </div>
                    <textarea
                      className="wx-textarea"
                      aria-label="文章 Markdown 编辑器"
                      value={active.markdown}
                      onChange={(e) => session.editMarkdown(e.target.value)}
                      placeholder="在此编写 Markdown，支持 Mermaid 图表、MathJax 公式、代码块与表格…"
                    />
                  </section>
                )}

                {effectiveMode !== 'edit' && (
                  <section className="wx-preview-pane">
                    <div className="wx-pane-head" role="status">
                      <span>预览</span>
                      <div className="wx-preview-tools">
                        <span className="wx-rendering" data-active={rendering}>渲染中…</span>
                        <DevicePicker device={device} onSelect={(id) => session.setPreviewDevice(id)} />
                      </div>
                    </div>
                    <PreviewStage
                      device={device}
                      html={
                        themeAvailable
                          ? rendered?.html ?? '<p style="opacity:0.6">正在渲染预览…</p>'
                          : '<p style="opacity:0.6">当前主题不可用，请点击「样式」重新选择主题。</p>'
                      }
                      articleRef={articleRef}
                    >
                      {rendered && (rendered.diagnostics.length > 0 || diagramSvgs.length > 0) && (
                        <div className="wx-diagnostics">
                          <div className="wx-diag-head">
                            <strong>兼容检查与资产（图表状态：{rendered.diagramStatus}）</strong>
                            <span className={`wx-diag-pill ${rendered.selfContained ? 'is-ok' : 'is-warn'}`}>
                              {rendered.selfContained ? '本地自包含' : '含远程图（非完全自包含）'}
                            </span>
                          </div>

                          {diagramSvgs.length > 0 && (
                            <div className="wx-diag-actions">
                              {diagramSvgs.map((d) => (
                                <Button
                                  key={d.id}
                                  size="sm"
                                  busy={isBusy(`png:${d.id}`)}
                                  onClick={() => void run(`png:${d.id}`, () => handleCopyDiagramPng(d))}
                                >
                                  复制 PNG ({d.id})
                                </Button>
                              ))}
                            </div>
                          )}

                          {rendered.diagnostics.map((d, i) => (
                            <div key={`${d.code}-${i}`} className={`wx-diag-item ${d.severity}`}>
                              <div><strong>[{d.code}]</strong> {d.message}</div>
                              {d.suggestion && <div className="wx-diag-suggestion">建议：{d.suggestion}</div>}
                            </div>
                          ))}
                        </div>
                      )}
                    </PreviewStage>
                  </section>
                )}
              </div>
            )}
          </div>
        </div>

        {styleOpen && active && (
          <StyleDialog
            draft={active}
            themes={THEMES}
            status={snapshot.saveStatus}
            statusText={saveStatusText(snapshot.saveStatus)}
            onChange={(patch) => session.setStyle(patch)}
            onRetry={() => {
              if (snapshot.saveStatus === 'conflict') setConflictDialogOpen(true);
              else void session.retrySave();
            }}
            onClose={() => setStyleOpen(false)}
          />
        )}

        {folderFiles && (
          <FolderFilesDialog
            folder={folderFiles}
            onOpen={(path) => void run('open-file', () => openFile(path))}
            onChangeFolder={() => void run('open-folder', handleOpenFolder)}
            onClose={() => setFolderFiles(null)}
          />
        )}

        {saveTarget && <SaveTargetDialog target={saveTarget} pickFolder={folderPicker.pickFolder} onClose={() => setSaveTarget(null)} />}
        {folderPicker.element}

        {saveBackConflict && (
          <Modal
            title="源文件已被修改"
            description={`「${saveBackConflict.sourcePath}」在读取之后被其他程序改过，为避免覆盖，本次没有写入。`}
            onClose={() => setSaveBackConflict(null)}
            footer={
              <>
                <Button variant="quiet" onClick={() => setSaveBackConflict(null)}>取消</Button>
                <Button variant="danger" onClick={() => void run('save-back-reload', () => reloadFromDisk(saveBackConflict.id))}>
                  用磁盘内容覆盖草稿
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    const id = saveBackConflict.id;
                    setSaveBackConflict(null);
                    void saveAs(id);
                  }}
                >
                  另存为…
                </Button>
              </>
            }
          />
        )}

        {snapshot.conflict && conflictDialogOpen && (
          <Modal
            title="草稿冲突"
            description={`「${snapshot.conflict.local.title}」已在其他窗口被更新，你的本地内容尚未保存。请选择如何处理，选择前不会覆盖任何一方。`}
            onClose={() => setConflictDialogOpen(false)}
            footer={
              <>
                <Button variant="quiet" onClick={() => setConflictDialogOpen(false)}>稍后处理</Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    session.reloadFromConflict();
                    setConflictDialogOpen(false);
                    setNotice({ kind: 'warn', text: '已重新加载服务端版本，本地未保存的修改已放弃' });
                  }}
                >
                  重新加载服务端版本
                </Button>
                <Button
                  variant="primary"
                  busy={isBusy('conflict-save-new')}
                  onClick={() =>
                    void run('conflict-save-new', async () => {
                      const ok = await session.saveConflictAsNew();
                      if (ok) setConflictDialogOpen(false);
                    })
                  }
                >
                  另存为新草稿
                </Button>
              </>
            }
          >
            <p className="wx-conflict-note">
              「重新加载服务端版本」会丢弃当前本地修改；「另存为新草稿」保留本地内容并新建一份草稿，不覆盖另一窗口的版本。
            </p>
          </Modal>
        )}

        {fileConflict && (
          <Modal
            title="该文件已有草稿"
            description={`「${fileConflict.path}」已绑定到草稿「${fileConflict.draft.title}」，草稿中已有自动保存的内容。请选择读取磁盘最新内容，或继续编辑草稿中已自动保存的内容。`}
            onClose={() => setFileConflict(null)}
            busy={isBusy('file-resolve')}
            footer={
              <>
                <Button variant="quiet" disabled={isBusy('file-resolve')} onClick={() => setFileConflict(null)}>取消</Button>
                <Button
                  variant="primary"
                  disabled={isBusy('file-resolve')}
                  onClick={() =>
                    void run('file-resolve', async () => {
                      await resolveFileConflict('draft');
                    })
                  }
                >
                  继续编辑草稿
                </Button>
                <Button
                  variant="secondary"
                  disabled={isBusy('file-resolve')}
                  onClick={() =>
                    void run('file-resolve', async () => {
                      await resolveFileConflict('disk');
                    })
                  }
                >
                  读取磁盘最新内容
                </Button>
              </>
            }
          />
        )}

        {toasts.element}
        {dialogs.element}
      </div>
    </UiScope>
  );
}
