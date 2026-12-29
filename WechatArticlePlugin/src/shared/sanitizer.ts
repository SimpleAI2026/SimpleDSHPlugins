import createDOMPurify from 'dompurify';
import type { Diagnostic } from './contracts.ts';

const ALLOWED_TAGS = [
  'section', 'div', 'span', 'p', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'mark', 'sub', 'sup',
  'blockquote', 'pre', 'code',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'a', 'img', 'figure', 'figcaption', 'details', 'summary',
  // Safe SVG subset for MathJax & Mermaid output
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'defs', 'marker', 'use', 'clippath', 'title', 'desc', 'foreignobject',
];

const ALLOWED_ATTRS = [
  'id', 'class', 'style', 'href', 'src', 'alt', 'title', 'width', 'height',
  'colspan', 'rowspan', 'align', 'valign', 'data-code', 'data-lang',
  // SVG attrs
  'viewbox', 'viewBox', 'xmlns', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray',
  'stroke-linecap', 'stroke-linejoin', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'points', 'transform', 'opacity', 'fill-opacity',
  'stroke-opacity', 'font-size', 'font-family', 'font-weight', 'text-anchor',
  'dominant-baseline', 'marker-end', 'marker-start', 'marker-mid', 'aria-hidden', 'role', 'focusable',
  // 箭头尺寸与文字定位所需的几何属性
  'markerwidth', 'markerheight', 'markerunits', 'refx', 'refy', 'orient', 'dx', 'dy', 'preserveaspectratio',
];

const ALLOWED_CSS_PROPERTIES = new Set([
  'color', 'background', 'background-color', 'background-image',
  'font', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
  'text-align', 'text-decoration', 'text-indent', 'text-transform', 'white-space', 'word-break', 'word-wrap', 'overflow-wrap',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-width', 'border-style', 'border-radius', 'border-collapse', 'border-spacing',
  'display', 'vertical-align', 'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
  'box-sizing', 'overflow', 'overflow-x', 'overflow-y', 'list-style', 'list-style-type', 'list-style-position',
  'opacity', 'visibility', 'box-shadow', 'flex', 'flex-direction', 'justify-content', 'align-items', 'gap',
  'fill', 'stroke', 'stroke-width',
]);

export function sanitizeInlineStyle(styleValue: string): string {
  const safeDecls: string[] = [];
  for (const part of styleValue.split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (!ALLOWED_CSS_PROPERTIES.has(prop)) continue;
    // Block javascript:, expression(), @import, url() except safe data:image
    if (/expression\s*\(|javascript:|vbscript:|@import|-moz-binding|behavior\s*:/i.test(val)) continue;
    if (/url\s*\(/i.test(val) && !/url\s*\(\s*['"]?data:image\/(?:png|jpeg|gif|webp);base64,/i.test(val)) continue;
    safeDecls.push(`${prop}: ${val}`);
  }
  return safeDecls.join('; ');
}

export function sanitizeHtmlWithWindow(win: Window, dirtyHtml: string): string {
  const purifier = createDOMPurify(win as unknown as Parameters<typeof createDOMPurify>[0]);
  return purifier.sanitize(dirtyHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ALLOWED_ATTRS,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'style', 'link', 'meta', 'base'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'srcdoc'],
    ALLOW_DATA_ATTR: false,
  });
}

export function applyLinkAndStyleAllowlist(root: Element, diagnostics: Diagnostic[]): void {
  // 1. Enforce CSS property allowlist on all elements with style
  for (const el of Array.from(root.querySelectorAll('[style]'))) {
    const raw = el.getAttribute('style') ?? '';
    const cleaned = sanitizeInlineStyle(raw);
    if (cleaned) el.setAttribute('style', cleaned);
    else el.removeAttribute('style');
  }

  // 2. Enforce safe link policy on <a href>
  for (const a of Array.from(root.querySelectorAll('a'))) {
    const href = (a.getAttribute('href') ?? '').trim();
    if (!href) continue;
    if (/^(?:javascript:|vbscript:|file:|data:)/i.test(href)) {
      a.removeAttribute('href');
      diagnostics.push({
        code: 'UNSAFE_LINK_STRIPPED',
        severity: 'warning',
        message: `已移除不安全链接协议：${href.slice(0, 60)}`,
        snippet: a.textContent?.slice(0, 80),
        suggestion: '仅支持 https://、http:// 或 mailto: 外部链接',
      });
    } else if (!/^(?:https?:|mailto:|#)/i.test(href)) {
      // Relative internal markdown link — cannot work in WeChat Official Account
      a.removeAttribute('href');
      diagnostics.push({
        code: 'RELATIVE_LINK_DEGRADED',
        severity: 'info',
        message: `内部相对链接「${href}」已保留文字并移除 href（公众号不支持本地相对链接）`,
        snippet: a.textContent?.slice(0, 80),
        suggestion: '如需跳转请替换为已发布的公网 https:// 链接',
      });
    }
  }

  // 3. Warn on potentially wide tables
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const firstRow = table.querySelector('tr');
    const colCount = firstRow ? firstRow.children.length : 0;
    if (colCount > 4) {
      diagnostics.push({
        code: 'WIDE_TABLE_WARNING',
        severity: 'info',
        message: `检测到 ${colCount} 列宽表格，在手机端公众号阅读时可能需要横向滚动或换行`,
        suggestion: '建议精简列数或拆分为列表以获得更好的手机端阅读体验',
      });
    }
  }
}

export function buildExportDocumentHtml(title: string, bodyHtml: string): string {
  const safeTitle = title
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
  return [
    '<!DOCTYPE html>',
    '<html lang="zh-CN">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    "  <meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data: https: blob:; style-src 'unsafe-inline';\">",
    `  <title>${safeTitle}</title>`,
    '</head>',
    '<body style="margin:0;padding:24px 16px;background:#ffffff;color:#1f2328;">',
    '  <main style="max-width:677px;margin:0 auto;">',
    bodyHtml,
    '  </main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
