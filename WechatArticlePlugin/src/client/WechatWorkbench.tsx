import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ArticleDraft, ExposedThemeId, RenderedArticle, ThemeDescriptor } from '../shared/contracts.ts';
import { EXPOSED_THEMES } from '../shared/themes.ts';
import { callWx } from './api.ts';
import { renderArticleInClient, svgHtmlToPngBlob, type RenderedDiagramSvg } from './renderer-client.ts';

interface WorkbenchProps {
  onReturnToChat?: () => void;
  onPickDirectory?: () => Promise<string | null>;
}

export function WechatWorkbench({ onReturnToChat }: WorkbenchProps) {
  const [markdown, setMarkdown] = useState('');
  const [sourcePath, setSourcePath] = useState<string | undefined>(undefined);
  const [fileVersion, setFileVersion] = useState<string | undefined>(undefined);
  const [draftRevision, setDraftRevision] = useState<number>(1);
  const [themes] = useState<readonly ThemeDescriptor[]>(EXPOSED_THEMES);
  const [themeId, setThemeId] = useState<ExposedThemeId>('default');
  const [primaryColor, setPrimaryColor] = useState<string>('#3f51b5');
  const [fontSize, setFontSize] = useState<number>(15);
  const [linkToFootnote, setLinkToFootnote] = useState<boolean>(true);
  const [rendered, setRendered] = useState<RenderedArticle | null>(null);
  const [diagramSvgs, setDiagramSvgs] = useState<RenderedDiagramSvg[]>([]);
  const [rendering, setRendering] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('split');

  const genRef = useRef<number>(0);
  const previewElRef = useRef<HTMLDivElement | null>(null);

  // Load persisted draft on mount
  useEffect(() => {
    void callWx<ArticleDraft>('draft.get')
      .then(({ result }) => {
        setMarkdown(result.markdown);
        setSourcePath(result.sourcePath);
        setThemeId(result.themeId);
        const desc = EXPOSED_THEMES.find((t) => t.id === result.themeId);
        setPrimaryColor(result.themeParams.primaryColor ?? desc?.defaultPrimaryColor ?? '#3f51b5');
        setFontSize(result.themeParams.fontSize ?? desc?.defaultFontSize ?? 15);
        setLinkToFootnote(result.linkToFootnote);
        setDraftRevision(result.revision);
      })
      .catch((err) => {
        setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
      });
  }, []);

  // Debounced (~200ms) Client rendering with generation guard
  useEffect(() => {
    const gen = ++genRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setRendering(true);
      void renderArticleInClient(
        {
          markdown,
          sourcePath,
          themeId,
          themeParams: { primaryColor, fontSize },
          linkToFootnote,
        },
        { signal: controller.signal },
      )
        .then((out) => {
          if (gen !== genRef.current) return;
          setRendered(out.article);
          setDiagramSvgs(out.diagramSvgs);
          setRendering(false);
        })
        .catch((err) => {
          if (gen !== genRef.current || controller.signal.aborted) return;
          setRendering(false);
          setNotice({ kind: 'error', text: `渲染失败：${err instanceof Error ? err.message : String(err)}` });
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [markdown, sourcePath, themeId, primaryColor, fontSize, linkToFootnote]);

  const saveDraftToHost = useCallback(async () => {
    try {
      const { result } = await callWx<ArticleDraft>('draft.save', {
        markdown,
        sourcePath,
        themeId,
        themeParams: { primaryColor, fontSize },
        linkToFootnote,
        expectedRevision: draftRevision,
      });
      setDraftRevision(result.revision);
    } catch (err) {
      setNotice({ kind: 'warn', text: `草稿同步冲突或失败：${err instanceof Error ? err.message : String(err)}` });
    }
  }, [markdown, sourcePath, themeId, primaryColor, fontSize, linkToFootnote, draftRevision]);

  const handleOpenFile = async () => {
    const input = window.prompt('输入要打开的本地 Markdown 文件路径：', sourcePath ?? '');
    if (!input?.trim()) return;
    try {
      const { result } = await callWx<{ path: string; content: string; version: string }>('file.open', { path: input.trim() });
      setSourcePath(result.path);
      setMarkdown(result.content);
      setFileVersion(result.version);
      setNotice({ kind: 'ok', text: `已打开：${result.path}` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSaveFile = async () => {
    if (!sourcePath || !fileVersion) {
      await handleSaveAs();
      return;
    }
    try {
      const { result } = await callWx<{ path: string; version: string }>('file.save', {
        path: sourcePath,
        content: markdown,
        expectedVersion: fileVersion,
      });
      setFileVersion(result.version);
      setNotice({ kind: 'ok', text: `已保存：${result.path}` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSaveAs = async () => {
    const input = window.prompt('输入另存为的本地 Markdown 文件路径（不会覆盖已有文件）：', sourcePath ?? '');
    if (!input?.trim()) return;
    try {
      const { result } = await callWx<{ path: string; version: string }>('file.saveAs', {
        path: input.trim(),
        content: markdown,
      });
      setSourcePath(result.path);
      setFileVersion(result.version);
      setNotice({ kind: 'ok', text: `已另存为：${result.path}` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  // Must run directly inside user click gesture; disabled while rendering
  const handleCopyForWechat = async () => {
    if (!rendered || rendering) return;
    const html = rendered.html;
    const plain = previewElRef.current?.innerText ?? markdown;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
        const hasMedia = rendered.assets.length > 0;
        setNotice({
          kind: hasMedia ? 'warn' : 'ok',
          text: hasMedia
            ? '已复制富文本排版！若公众号编辑器过滤了图片/图表，请使用下方资产区的「复制 PNG」逐张上传。'
            : '已复制公众号富文本排版，可直接粘贴到微信公众号后台编辑器。',
        });
      } else {
        throw new Error('当前环境不支持 ClipboardItem 富文本写入');
      }
    } catch (err) {
      setNotice({
        kind: 'warn',
        text: `剪贴板写入失败（${err instanceof Error ? err.message : String(err)}）。请在右侧预览区手动全选复制，或点击「导出 HTML」。`,
      });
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

  const handleExportHtml = async () => {
    if (!rendered || rendering) return;
    const defaultPath = sourcePath
      ? sourcePath.replace(/\.md$/i, `-wechat-${Date.now()}.html`)
      : `wechat-article-${Date.now()}.html`;
    const target = window.prompt('输入导出 HTML 的本地路径（不会覆盖已有文件）：', defaultPath);
    if (!target?.trim()) return;
    try {
      const { result } = await callWx<{ path: string; bytes: number }>('export.html', {
        outputPath: target.trim(),
        documentHtml: rendered.documentHtml,
      });
      setNotice({
        kind: rendered.selfContained ? 'ok' : 'warn',
        text: `已导出 HTML：${result.path}（${result.bytes} 字节${rendered.selfContained ? '，本地自包含' : '，含未下载远程图，非完全自包含'}）`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="wx-root">
      <header className="wx-toolbar">
        <div className="wx-toolbar-group">
          <h2 className="wx-title">公众号排版</h2>
          <button type="button" className="wx-btn" onClick={() => { setSourcePath(undefined); setFileVersion(undefined); setMarkdown('# 未命名公众号文章\n\n'); }}>新建</button>
          <button type="button" className="wx-btn" onClick={() => void handleOpenFile()}>打开</button>
          <button type="button" className="wx-btn" onClick={() => void handleSaveFile()}>保存</button>
          <button type="button" className="wx-btn" onClick={() => void handleSaveAs()}>另存为</button>
          <button type="button" className="wx-btn" onClick={() => void saveDraftToHost()}>保存草稿</button>
        </div>

        <div className="wx-toolbar-group">
          <label className="wx-field">
            <span>主题</span>
            <select
              className="wx-select"
              aria-label="选择公众号主题"
              value={themeId}
              onChange={(e) => {
                const next = e.target.value as ExposedThemeId;
                setThemeId(next);
                const desc = themes.find((t) => t.id === next);
                if (desc) setPrimaryColor(desc.defaultPrimaryColor);
              }}
            >
              {themes.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="wx-field">
            <span>主色</span>
            <input
              type="color"
              className="wx-color"
              aria-label="主题主色"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
            />
          </label>
          <label className="wx-field">
            <span>字号</span>
            <select className="wx-select" aria-label="正文字号" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))}>
              {[13, 14, 15, 16, 17, 18, 20].map((sz) => (
                <option key={sz} value={sz}>{sz}px</option>
              ))}
            </select>
          </label>
          <label className="wx-checkbox">
            <input type="checkbox" checked={linkToFootnote} onChange={(e) => setLinkToFootnote(e.target.checked)} />
            <span>外链脚注</span>
          </label>
        </div>

        <div className="wx-toolbar-group">
          <div className="wx-view-switch" role="group" aria-label="排版视图切换">
            <button type="button" aria-pressed={viewMode === 'edit'} onClick={() => setViewMode('edit')}>仅编辑</button>
            <button type="button" aria-pressed={viewMode === 'split'} onClick={() => setViewMode('split')}>分栏</button>
            <button type="button" aria-pressed={viewMode === 'preview'} onClick={() => setViewMode('preview')}>仅预览</button>
          </div>
          <button type="button" className="wx-btn primary" disabled={rendering || !rendered} onClick={() => void handleCopyForWechat()}>
            {rendering ? '渲染中…' : '复制到公众号'}
          </button>
          <button type="button" className="wx-btn" disabled={rendering || !rendered} onClick={() => void handleExportHtml()}>
            导出 HTML
          </button>
          {onReturnToChat && (
            <button type="button" className="wx-btn" onClick={onReturnToChat}>← 返回对话</button>
          )}
        </div>
      </header>

      {notice && (
        <div className={`wx-banner ${notice.kind === 'warn' ? 'warn' : notice.kind === 'error' ? 'error' : ''}`}>
          <span>{notice.text}</span>
          <button type="button" className="wx-btn" onClick={() => setNotice(null)}>关闭</button>
        </div>
      )}

      <div className={`wx-body ${viewMode !== 'split' ? 'single' : ''}`}>
        {viewMode !== 'preview' && (
          <section className="wx-editor-pane">
            <textarea
              className="wx-textarea"
              aria-label="公众号 Markdown 编辑器"
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              placeholder="在此编写 Markdown，支持 Mermaid 图表、MathJax 公式、代码块与表格…"
            />
          </section>
        )}

        {viewMode !== 'edit' && (
          <section className="wx-preview-pane">
            <div
              ref={previewElRef}
              className="wx-phone-frame"
              aria-label="公众号手机宽度预览"
              dangerouslySetInnerHTML={{ __html: rendered?.html ?? '<p style="opacity:0.6">正在渲染预览…</p>' }}
            />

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
                      <button key={d.id} type="button" className="wx-btn" onClick={() => void handleCopyDiagramPng(d)}>
                        复制 PNG ({d.id})
                      </button>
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
          </section>
        )}
      </div>
    </div>
  );
}
