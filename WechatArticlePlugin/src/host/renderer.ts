import path from 'node:path';
import { createWenyanCore } from '@wenyan-md/core';
import { JSDOM } from 'jsdom';
import {
  COMPAT_PROFILE_VERSION,
  type ArticleAsset,
  type ArticleSource,
  type Diagnostic,
  type DiagramStatus,
  type RenderedArticle,
} from '../shared/contracts.ts';
import {
  applyLinkAndStyleAllowlist,
  buildExportDocumentHtml,
  sanitizeHtmlWithWindow,
} from '../shared/sanitizer.ts';
import { getResolvedThemeBundle } from '../shared/themes.ts';
import type { WechatArticleConfig } from './config.ts';
import { WxError } from './errors.ts';
import { readAuthorizedLocalBitmap } from './fs-boundary.ts';

function extractTitleFromMarkdown(markdown: string, fallback = '公众号文章'): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1]!.trim() : fallback;
}

function countMermaidBlocks(markdown: string): number {
  const matches = markdown.match(/^```mermaid\b/gm);
  return matches ? matches.length : 0;
}

/**
 * Host renderer: uses @wenyan-md/core main entry + JSDOM with Mermaid explicitly disabled.
 * NEVER imports @wenyan-md/core/wrapper.
 */
export async function renderArticleOnHost(
  source: ArticleSource,
  config: WechatArticleConfig,
  options: { signal?: AbortSignal; authorizedImageBaseDir?: string } = {},
): Promise<RenderedArticle> {
  if (options.signal?.aborted) throw new WxError('CANCELLED', 'Conversion cancelled');

  const sourceBytes = Buffer.byteLength(source.markdown, 'utf8');
  if (sourceBytes > config.maxSourceBytes) {
    throw new WxError('SOURCE_TOO_LARGE', `Markdown source exceeds maxSourceBytes (${config.maxSourceBytes} bytes)`);
  }

  const diagnostics: Diagnostic[] = [];
  const assets: ArticleAsset[] = [];

  const { themeId, themeCss, hlThemeCss } = await getResolvedThemeBundle(
    source.themeId ?? config.defaultTheme,
    source.themeParams,
  );
  if (options.signal?.aborted) throw new WxError('CANCELLED', 'Conversion cancelled');

  const core = await createWenyanCore({
    isConvertMathJax: true,
    isWechat: true,
    mermaid: false,
  });

  const fm = await core.handleFrontMatter(source.markdown);
  const title = (fm.title && fm.title.trim()) || extractTitleFromMarkdown(fm.content);

  // Render markdown with Mermaid explicitly disabled (disableMermaid = true)
  const rawRendered = await core.renderMarkdown(fm.content, true);
  if (options.signal?.aborted) throw new WxError('CANCELLED', 'Conversion cancelled');

  const dom = new JSDOM(`<!DOCTYPE html><html><body><section id="wenyan"></section></body></html>`);
  const { window } = dom;
  const { document } = window;
  const wenyanEl = document.getElementById('wenyan')!;

  // Pass 1: sanitize raw HTML before entering live DOM / theme application
  wenyanEl.innerHTML = sanitizeHtmlWithWindow(window as unknown as Window, rawRendered);

  // Strip relative links BEFORE Wenyan footnotes so internal relative links don't pollute footnote numbering
  applyLinkAndStyleAllowlist(wenyanEl, diagnostics);

  // Handle images: embed authorized local bitmaps as data URI; keep remote https without server-side fetch (zero SSRF)
  let selfContained = true;
  let assetSeq = 0;
  for (const img of Array.from(wenyanEl.querySelectorAll('img'))) {
    if (options.signal?.aborted) throw new WxError('CANCELLED', 'Conversion cancelled');
    const src = (img.getAttribute('src') ?? '').trim();
    const assetId = `asset-${++assetSeq}`;

    if (!src) {
      img.remove();
      continue;
    }

    if (/^https?:\/\//i.test(src)) {
      selfContained = false;
      assets.push({
        id: assetId,
        kind: 'remote-image',
        src,
        mimeType: 'image/*',
        bytes: 0,
        status: 'remote-unfetched',
        reason: '远程图片保留 https 地址，Host 不代为下载（非完全自包含）',
      });
      diagnostics.push({
        code: 'REMOTE_IMAGE_NOT_EMBEDDED',
        severity: 'info',
        message: `远程图片未内嵌（非完全自包含）：${src.slice(0, 80)}`,
        suggestion: '复制到公众号时请确认图片可正常访问或手动上传至公众号素材库',
      });
      continue;
    }

    if (/^(?:javascript:|file:|vbscript:)/i.test(src)) {
      img.removeAttribute('src');
      assets.push({ id: assetId, kind: 'local-image', src: '', mimeType: 'application/octet-stream', bytes: 0, status: 'rejected', reason: '禁止的协议' });
      diagnostics.push({ code: 'UNSAFE_IMAGE_SRC', severity: 'warning', message: '已移除不安全的图片协议' });
      continue;
    }

    if (/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(src)) {
      assets.push({ id: assetId, kind: 'local-image', mimeType: 'image/*', bytes: src.length, status: 'embedded' });
      continue;
    }

    // Local relative image
    const baseDir = options.authorizedImageBaseDir ?? (source.sourcePath ? path.dirname(path.resolve(source.sourcePath)) : undefined);
    if (!baseDir) {
      img.removeAttribute('src');
      assets.push({
        id: assetId,
        kind: 'local-image',
        src,
        mimeType: 'application/octet-stream',
        bytes: 0,
        status: 'rejected',
        reason: '内联 Markdown 无来源目录，无法解析本地相对图片',
      });
      diagnostics.push({
        code: 'LOCAL_IMAGE_NO_BASE_DIR',
        severity: 'warning',
        message: `无法解析本地相对图片「${src}」（请提供 sourcePath 或使用完整链接）`,
      });
      continue;
    }

    try {
      const embedded = await readAuthorizedLocalBitmap(baseDir, src, config.maxImageBytes);
      img.setAttribute('src', embedded.dataUri);
      assets.push({
        id: assetId,
        kind: 'local-image',
        src,
        mimeType: embedded.mimeType,
        bytes: embedded.bytes,
        status: 'embedded',
      });
    } catch (err) {
      img.removeAttribute('src');
      const msg = err instanceof Error ? err.message : 'Local image failed';
      assets.push({
        id: assetId,
        kind: 'local-image',
        src,
        mimeType: 'application/octet-stream',
        bytes: 0,
        status: 'rejected',
        reason: msg,
      });
      diagnostics.push({
        code: 'LOCAL_IMAGE_REJECTED',
        severity: 'warning',
        message: `本地图片「${src}」未内嵌：${msg}`,
      });
    }
  }

  // Detect Mermaid blocks left unrendered on Host
  const mermaidCount = Math.max(
    countMermaidBlocks(fm.content),
    wenyanEl.querySelectorAll('code.language-mermaid').length,
  );
  let diagramStatus: DiagramStatus = 'none';
  if (mermaidCount > 0) {
    diagramStatus = 'requires_client_render';
    for (let i = 0; i < mermaidCount; i++) {
      assets.push({
        id: `mermaid-${i + 1}`,
        kind: 'mermaid-diagram',
        mimeType: 'text/vnd.mermaid',
        bytes: 0,
        status: 'requires-client-render',
        reason: 'Host 端不执行 Mermaid 渲染；请在 DSH 公众号排版面板中渲染图表',
      });
    }
    diagnostics.push({
      code: 'MERMAID_REQUIRES_CLIENT_RENDER',
      severity: 'info',
      message: `检测到 ${mermaidCount} 个 Mermaid 图表：Host 批处理保留源码，请在文章面板中渲染成图`,
      suggestion: '打开 DSH「公众号排版」面板载入本文即可逐块渲染 Mermaid 图表并复制 PNG',
    });
  }

  // Apply pre-resolved CSS (bypasses buggy createCssModifier & :root skip)
  const isAddFootnote = source.linkToFootnote ?? config.linkToFootnote;
  const styledHtml = await core.applyStylesWithResolvedCss(wenyanEl, {
    themeCss,
    hlThemeCss,
    isMacStyle: false,
    isAddFootnote,
  });

  // Pass 2: final sanitization + inline CSS property allowlist
  const finalDom = new JSDOM(`<!DOCTYPE html><html><body><div id="out"></div></body></html>`);
  const outEl = finalDom.window.document.getElementById('out')!;
  outEl.innerHTML = sanitizeHtmlWithWindow(finalDom.window as unknown as Window, styledHtml);
  applyLinkAndStyleAllowlist(outEl, diagnostics);

  const html = outEl.innerHTML;
  const documentHtml = buildExportDocumentHtml(title, html);

  const outBytes = Buffer.byteLength(documentHtml, 'utf8');
  if (outBytes > config.maxOutputBytes) {
    throw new WxError('OUTPUT_TOO_LARGE', `Rendered HTML exceeds maxOutputBytes (${config.maxOutputBytes} bytes)`);
  }

  dom.window.close();
  finalDom.window.close();

  return {
    title,
    html,
    documentHtml,
    renderer: 'host',
    themeId,
    diagnostics,
    assets,
    diagramStatus,
    selfContained,
    compatProfileVersion: COMPAT_PROFILE_VERSION,
  };
}
