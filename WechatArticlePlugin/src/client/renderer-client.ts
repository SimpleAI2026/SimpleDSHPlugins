import { createBrowserMermaidRenderer, createWenyanCore } from '@wenyan-md/core';
import { inlineDiagramSvg } from '../../../libs/diagram/svg.ts';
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
import { callWx } from './api.ts';

const MAX_DIAGRAM_BLOCKS = 20;
const MAX_DIAGRAM_SOURCE_BYTES = 64 * 1024;
const MAX_SVG_BYTES = 2 * 1024 * 1024;

let cachedCore: Awaited<ReturnType<typeof createWenyanCore>> | null = null;
let cachedMermaid: ReturnType<typeof createBrowserMermaidRenderer> | null = null;

async function getBrowserCore() {
  if (!cachedCore) {
    cachedCore = await createWenyanCore({
      isConvertMathJax: true,
      isWechat: true,
      mermaid: false, // We run official createBrowserMermaidRenderer per-block for fault isolation
    });
  }
  return cachedCore;
}

function getBrowserMermaid() {
  if (!cachedMermaid) {
    cachedMermaid = createBrowserMermaidRenderer({
      mermaidConfig: {
        securityLevel: 'strict',
        // 文字用 SVG text：foreignObject 会在清洗时被删掉。
        htmlLabels: false,
        flowchart: { htmlLabels: false },
        // 固定甘特图排版宽度并省去年份，避免日期互相重叠。
        gantt: { useWidth: 560, axisFormat: '%m-%d' },
        // 思维导图圆形节点的文字从圆心起排，需要居中。
        themeCSS: '.mindmap-node circle ~ .label text { text-anchor: middle; }',
      },
    });
  }
  return cachedMermaid;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function extractTitle(markdown: string): string {
  const m = markdown.match(/^#\s+(.+)$/m);
  return m ? m[1]!.trim() : '公众号文章';
}

export interface RenderedDiagramSvg {
  id: string;
  svgHtml: string;
}

export interface ClientRenderOutput {
  article: RenderedArticle;
  diagramSvgs: RenderedDiagramSvg[];
}

export async function renderArticleInClient(
  source: ArticleSource,
  options: { signal?: AbortSignal } = {},
): Promise<ClientRenderOutput> {
  const diagnostics: Diagnostic[] = [];
  const assets: ArticleAsset[] = [];
  const diagramSvgs: RenderedDiagramSvg[] = [];

  const { themeId, themeCss, hlThemeCss } = await getResolvedThemeBundle(source.themeId, source.themeParams);
  const core = await getBrowserCore();
  const fm = await core.handleFrontMatter(source.markdown);
  const title = (fm.title && fm.title.trim()) || extractTitle(fm.content);

  const rawHtml = await core.renderMarkdown(fm.content, true);
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // Work in an offscreen detached element so untrusted HTML never touches the live DSH document
  const offscreen = document.createElement('section');
  offscreen.id = 'wenyan';
  offscreen.innerHTML = sanitizeHtmlWithWindow(window, rawHtml);

  // Strip unsafe/relative links before Wenyan footnotes
  applyLinkAndStyleAllowlist(offscreen, diagnostics);

  // Per-block isolated Mermaid rendering using official createBrowserMermaidRenderer
  const mermaidCodeNodes = Array.from(offscreen.querySelectorAll('pre > code.language-mermaid'));
  let renderedCount = 0;
  let failedCount = 0;

  if (mermaidCodeNodes.length > 0) {
    const mermaidRenderer = getBrowserMermaid();
    for (let idx = 0; idx < mermaidCodeNodes.length; idx++) {
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const codeEl = mermaidCodeNodes[idx]!;
      const preEl = codeEl.parentElement!;
      const diagramCode = codeEl.textContent ?? '';
      const diagId = `mermaid-${idx + 1}`;
      const codeBytes = new TextEncoder().encode(diagramCode).byteLength;

      if (idx >= MAX_DIAGRAM_BLOCKS) {
        failedCount += 1;
        assets.push({ id: diagId, kind: 'mermaid-diagram', mimeType: 'text/vnd.mermaid', bytes: codeBytes, status: 'degraded', reason: '超过最大图表数量限制' });
        diagnostics.push({
          code: 'MERMAID_BLOCK_LIMIT',
          severity: 'warning',
          message: `第 ${idx + 1} 个 Mermaid 图表超过上限（${MAX_DIAGRAM_BLOCKS}），已保留源码`,
        });
        continue;
      }

      if (codeBytes > MAX_DIAGRAM_SOURCE_BYTES) {
        failedCount += 1;
        assets.push({ id: diagId, kind: 'mermaid-diagram', mimeType: 'text/vnd.mermaid', bytes: codeBytes, status: 'degraded', reason: '单个图表源码超限' });
        diagnostics.push({
          code: 'MERMAID_SOURCE_TOO_LARGE',
          severity: 'warning',
          message: `第 ${idx + 1} 个 Mermaid 图表源码超过 ${MAX_DIAGRAM_SOURCE_BYTES} 字节，已降级保留源码`,
        });
        continue;
      }

      try {
        const singleBlockHtml = `<pre><code class="language-mermaid">${escapeHtml(diagramCode)}</code></pre>`;
        const renderedBlockHtml = await mermaidRenderer.renderHtml(singleBlockHtml);
        if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const svgBytes = new TextEncoder().encode(renderedBlockHtml).byteLength;
        if (svgBytes > MAX_SVG_BYTES) {
          throw new Error(`Rendered SVG exceeds maxSvgBytes (${MAX_SVG_BYTES})`);
        }
        const wrapper = document.createElement('div');
        // 清洗会删除 <style>，必须先把样式写到元素上，否则节点按默认值填黑。
        wrapper.innerHTML = sanitizeHtmlWithWindow(window, inlineDiagramSvg(renderedBlockHtml));
        const svgEl = wrapper.querySelector('svg');
        if (!svgEl) {
          throw new Error('Mermaid did not produce an SVG element');
        }
        const figure = document.createElement('figure');
        figure.setAttribute('style', 'margin: 16px 0; text-align: center;');
        figure.appendChild(svgEl);
        preEl.replaceWith(figure);

        diagramSvgs.push({ id: diagId, svgHtml: svgEl.outerHTML });
        assets.push({ id: diagId, kind: 'mermaid-diagram', mimeType: 'image/svg+xml', bytes: svgBytes, status: 'embedded' });
        renderedCount += 1;
      } catch (err) {
        failedCount += 1;
        const msg = err instanceof Error ? err.message : 'Mermaid render error';
        const fallback = document.createElement('pre');
        fallback.setAttribute('style', 'background:#fff5f5;border:1px solid #feb2b2;padding:10px;border-radius:6px;font-size:12px;overflow-x:auto;');
        fallback.textContent = `[Mermaid 渲染失败: ${msg}]\n${diagramCode}`;
        preEl.replaceWith(fallback);
        assets.push({ id: diagId, kind: 'mermaid-diagram', mimeType: 'text/vnd.mermaid', bytes: codeBytes, status: 'degraded', reason: msg });
        diagnostics.push({
          code: 'MERMAID_BLOCK_FAILED',
          severity: 'warning',
          message: `第 ${idx + 1} 个 Mermaid 图表渲染失败：${msg}`,
          snippet: diagramCode.slice(0, 100),
          suggestion: '请检查该 Mermaid 块的语法；其余图表不受影响',
        });
      }
    }
  }

  let diagramStatus: DiagramStatus = 'none';
  if (mermaidCodeNodes.length > 0) {
    if (failedCount === 0) diagramStatus = 'rendered';
    else if (renderedCount > 0) diagramStatus = 'partial';
    else diagramStatus = 'degraded';
  }

  // Handle images in offscreen DOM via authorized Host fetch for local relative bitmaps
  let selfContained = true;
  let imgSeq = 0;
  for (const img of Array.from(offscreen.querySelectorAll('img'))) {
    const src = (img.getAttribute('src') ?? '').trim();
    const assetId = `img-${++imgSeq}`;
    if (!src) {
      img.remove();
      continue;
    }
    if (/^https?:\/\//i.test(src)) {
      selfContained = false;
      assets.push({ id: assetId, kind: 'remote-image', src, mimeType: 'image/*', bytes: 0, status: 'remote-unfetched' });
      diagnostics.push({
        code: 'REMOTE_IMAGE_NOT_EMBEDDED',
        severity: 'info',
        message: `远程图片未内嵌（非完全自包含）：${src.slice(0, 80)}`,
      });
      continue;
    }
    if (/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(src)) {
      assets.push({ id: assetId, kind: 'local-image', mimeType: 'image/*', bytes: src.length, status: 'embedded' });
      continue;
    }
    if (source.sourcePath) {
      try {
        const { result } = await callWx<{ dataUri: string; mimeType: string; bytes: number }>(
          'asset.read',
          { sourcePath: source.sourcePath, imagePath: src },
          options.signal,
        );
        img.setAttribute('src', result.dataUri);
        assets.push({ id: assetId, kind: 'local-image', src, mimeType: result.mimeType, bytes: result.bytes, status: 'embedded' });
      } catch (err) {
        img.removeAttribute('src');
        const msg = err instanceof Error ? err.message : 'Failed to load local image';
        assets.push({ id: assetId, kind: 'local-image', src, mimeType: 'application/octet-stream', bytes: 0, status: 'rejected', reason: msg });
        diagnostics.push({ code: 'LOCAL_IMAGE_REJECTED', severity: 'warning', message: `本地图片「${src}」读取失败：${msg}` });
      }
    } else {
      img.removeAttribute('src');
      assets.push({ id: assetId, kind: 'local-image', src, mimeType: 'application/octet-stream', bytes: 0, status: 'rejected', reason: '未关联本地 Markdown 文件路径' });
      diagnostics.push({ code: 'LOCAL_IMAGE_NO_BASE_DIR', severity: 'warning', message: `相对图片「${src}」需先打开本地 Markdown 文件以授权目录` });
    }
  }

  // Apply pre-resolved CSS with Wenyan Core
  const styledHtml = await core.applyStylesWithResolvedCss(offscreen, {
    themeCss,
    hlThemeCss,
    isMacStyle: false,
    isAddFootnote: source.linkToFootnote ?? true,
  });

  // Pass 2: final sanitization + inline CSS property allowlist
  const finalContainer = document.createElement('div');
  finalContainer.innerHTML = sanitizeHtmlWithWindow(window, styledHtml);
  applyLinkAndStyleAllowlist(finalContainer, diagnostics);

  const html = finalContainer.innerHTML;
  const documentHtml = buildExportDocumentHtml(title, html);

  return {
    diagramSvgs,
    article: {
      title,
      html,
      documentHtml,
      renderer: 'client',
      themeId,
      diagnostics,
      assets,
      diagramStatus,
      selfContained,
      compatProfileVersion: COMPAT_PROFILE_VERSION,
    },
  };
}

export async function svgHtmlToPngBlob(svgHtml: string, scale = 2): Promise<Blob> {
  const svgBlob = new Blob([svgHtml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode SVG for PNG rasterization'));
      el.src = url;
    });
    const w = Math.max(1, Math.min(4096, Math.round((img.naturalWidth || 640) * scale)));
    const h = Math.max(1, Math.min(4096, Math.round((img.naturalHeight || 360) * scale)));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
