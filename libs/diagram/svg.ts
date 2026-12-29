import { resolveDiagramStyle, type DiagramStyle } from './themes.ts';

export interface DiagramCssDeclaration {
  property: string;
  value: string;
  important?: boolean;
}

export interface DiagramCssRule {
  selector: string;
  declarations: DiagramCssDeclaration[];
}

export type DiagramCssParser = (css: string) => DiagramCssRule[];

export interface DiagramSvgOptions {
  /** 目标环境不支持 CSSStyleSheet 时可注入 CSS 解析器。 */
  parseCss?: DiagramCssParser;
  /** 指定解析所用的文档，默认使用全局 document。 */
  document?: Document;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export const DIAGRAM_SVG_STYLE_PROPERTIES: ReadonlySet<string> = new Set([
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
  'opacity', 'fill-opacity', 'stroke-opacity', 'color', 'font-family', 'font-size',
  'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'rx', 'ry',
]);

const PRESENTATION = [
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
  'opacity', 'fill-opacity', 'stroke-opacity', 'color', 'font-family', 'font-size',
  'font-weight', 'font-style', 'text-anchor', 'dominant-baseline',
];

function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let quote = '';
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '\\') { i++; continue; }
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

export function parseDiagramDeclarations(text: string): DiagramCssDeclaration[] {
  const out: DiagramCssDeclaration[] = [];
  for (const part of splitTopLevel(text.replace(/\/\*[\s\S]*?\*\//g, ''), ';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const raw = part.slice(0, idx).trim();
    const property = raw.startsWith('--') ? raw : raw.toLowerCase();
    let value = part.slice(idx + 1).trim();
    const important = /!\s*important\s*$/i.test(value);
    if (important) value = value.replace(/!\s*important\s*$/i, '').trim();
    if (property && value) out.push({ property, value, important });
  }
  return out;
}

/** 不依赖第三方库的简单解析器，用于没有 CSSStyleSheet 的环境。 */
export const parseDiagramCssFallback: DiagramCssParser = (css) => {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: DiagramCssRule[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    const selector = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    let quote = '';
    for (; j < text.length && depth > 0; j++) {
      const ch = text[j]!;
      if (ch === '\\') { j++; continue; }
      if (quote) { if (ch === quote) quote = ''; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    if (!selector.startsWith('@') && selector) {
      rules.push({ selector, declarations: parseDiagramDeclarations(text.slice(open + 1, j - 1)) });
    }
    i = j;
  }
  return rules;
};

export const parseDiagramCss: DiagramCssParser = (css) => {
  const Sheet = (globalThis as { CSSStyleSheet?: typeof CSSStyleSheet }).CSSStyleSheet;
  if (Sheet) {
    try {
      const sheet = new Sheet();
      if (typeof sheet.replaceSync === 'function') {
        sheet.replaceSync(css);
        const rules: DiagramCssRule[] = [];
        for (const rule of Array.from(sheet.cssRules)) {
          const styleRule = rule as CSSStyleRule;
          if (typeof styleRule.selectorText !== 'string' || !styleRule.style) continue;
          const declarations: DiagramCssDeclaration[] = [];
          for (let i = 0; i < styleRule.style.length; i++) {
            const property = styleRule.style.item(i);
            declarations.push({
              property,
              value: styleRule.style.getPropertyValue(property),
              important: styleRule.style.getPropertyPriority(property) === 'important',
            });
          }
          rules.push({ selector: styleRule.selectorText, declarations });
        }
        // 某些环境（如部分 jsdom 版本）会丢失 !important，此时改用内置解析器。
        const expected = (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/!\s*important\b/gi) ?? []).length;
        const actual = rules.reduce((n, rule) => n + rule.declarations.filter((d) => d.important).length, 0);
        if (expected > 0 && actual === 0) return parseDiagramCssFallback(css);
        return rules;
      }
    } catch {
      // 回退到内置解析器。
    }
  }
  return parseDiagramCssFallback(css);
};

function specificity(selector: string): number {
  let ids = 0, classes = 0, elements = 0;
  const re = /\\.|#[\w-]+|\.[\w-]+|\[[^\]]*\]|::?[\w-]+(?:\([^)]*\))?|[a-zA-Z][\w-]*/g;
  // 单独处理转义字符，避免把转义后的 id 拆开。
  const normalized = selector.replace(/\\(.)/g, '_');
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized))) {
    const t = m[0];
    if (t.startsWith('#')) ids++;
    else if (t.startsWith('.') || t.startsWith('[')) classes++;
    else if (t.startsWith('::')) elements++;
    else if (t.startsWith(':')) {
      const fn = /^:(is|not|has|matches)\((.*)\)$/i.exec(t);
      if (fn) {
        const inner = Math.max(0, ...splitTopLevel(fn[2]!, ',').map((s) => specificity(s.trim())));
        ids += Math.floor(inner / 1000000);
        classes += Math.floor(inner / 1000) % 1000;
        elements += inner % 1000;
      } else if (!/^:where\(/i.test(t)) classes++;
    } else elements++;
  }
  return ids * 1000000 + classes * 1000 + elements;
}

interface Winner {
  value: string;
  rank: number;
  spec: number;
  order: number;
}

function better(a: Winner, b: Winner | undefined): boolean {
  if (!b) return true;
  if (a.rank !== b.rank) return a.rank > b.rank;
  if (a.spec !== b.spec) return a.spec > b.spec;
  return a.order >= b.order;
}

function localId(value: string): string | null {
  const m = /^url\(\s*(['"]?)#([^\s'"()]+)\1\s*\)$/i.exec(value.trim());
  return m ? m[2]! : null;
}

function hasUnsafeText(value: string): boolean {
  return /[<>{};\\]|expression\s*\(|javascript\s*:|vbscript\s*:|@import|behavior\s*:|-moz-binding/i.test(value);
}

function safeStyleValue(property: string, value: string, ids: Set<string>): string | null {
  const v = value.trim();
  if (!v) return null;
  if (property === 'fill' || property === 'stroke') {
    const id = localId(v);
    if (id !== null) return ids.has(id) && !hasUnsafeText(id) ? 'url(#' + id + ')' : null;
  }
  if (hasUnsafeText(v) || /url\s*\(|var\s*\(|image-set\s*\(/i.test(v)) return null;
  if (v === 'inherit' || v === 'initial' || v === 'unset' || v === 'revert') return v;
  return v;
}

function resolveVariables(value: string, vars: Map<string, string>, depth = 0): string {
  if (depth > 8 || !/var\s*\(/i.test(value)) return value;
  const start = value.search(/var\s*\(/i);
  const open = value.indexOf('(', start);
  let level = 1;
  let end = open + 1;
  for (; end < value.length && level > 0; end++) {
    if (value[end] === '(') level++;
    else if (value[end] === ')') level--;
  }
  if (level !== 0) return value;
  const inner = value.slice(open + 1, end - 1);
  const comma = inner.indexOf(',');
  const name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
  const fallback = comma < 0 ? '' : inner.slice(comma + 1).trim();
  const replacement = vars.get(name) ?? fallback;
  return resolveVariables(value.slice(0, start) + replacement + value.slice(end), vars, depth + 1);
}

const REMOVE_TAGS = new Set([
  'script', 'foreignobject', 'iframe', 'frame', 'object', 'embed', 'link', 'meta', 'base',
  'animate', 'animatemotion', 'animatetransform', 'set', 'audio', 'video', 'form', 'input',
  'button', 'textarea', 'select', 'image',
]);

/**
 * 把渲染器输出的 SVG 转为自包含 SVG。
 * 调用方必须在第一次消毒前调用；本函数的结果仍须经过调用方的消毒回调。
 */
export function inlineDiagramSvg(input: string, style: DiagramStyle = {}, options: DiagramSvgOptions = {}): string {
  const resolved = resolveDiagramStyle(style);
  const baseDoc = options.document ?? (typeof document !== 'undefined' ? document : undefined);
  const view = baseDoc?.defaultView;
  const Parser = view?.DOMParser ?? (typeof DOMParser !== 'undefined' ? DOMParser : undefined);
  if (!Parser) throw new Error('当前环境不支持解析 SVG');
  const doc = new Parser().parseFromString(input, 'text/html');
  const svg = Array.from(doc.querySelectorAll('svg')).find((el) => !el.parentElement?.closest('svg'));
  if (!svg || svg.namespaceURI !== SVG_NS) throw new Error('渲染结果中没有 SVG 图表');

  const parser = options.parseCss ?? parseDiagramCss;
  const all = (): Element[] => [svg, ...Array.from(svg.querySelectorAll('*'))];
  const winners = new Map<Element, Map<string, Winner>>();
  let order = 0;

  const apply = (el: Element, decl: DiagramCssDeclaration, rank: number, spec: number) => {
    const property = decl.property.startsWith('--') ? decl.property : decl.property.toLowerCase();
    if (!property.startsWith('--') && !DIAGRAM_SVG_STYLE_PROPERTIES.has(property) &&
        property !== 'marker-start' && property !== 'marker-end' && property !== 'marker-mid' && property !== 'display') return;
    let map = winners.get(el);
    if (!map) { map = new Map(); winners.set(el, map); }
    const next = { value: decl.value, rank, spec, order: order++ };
    if (better(next, map.get(property))) map.set(property, next);
  };

  for (const styleEl of Array.from(svg.querySelectorAll('style'))) {
    for (const rule of parser(styleEl.textContent ?? '')) {
      for (const rawSelector of splitTopLevel(rule.selector, ',')) {
        const selector = rawSelector.trim();
        if (!selector || selector.includes('::') || /:(before|after|first-line|first-letter)\b/i.test(selector)) continue;
        let targets: Element[] = [];
        try {
          if (selector === ':root') targets = [svg];
          else {
            if (svg.matches(selector)) targets.push(svg);
            targets.push(...Array.from(svg.querySelectorAll(selector)));
          }
        } catch {
          continue;
        }
        const spec = specificity(selector);
        for (const target of targets) {
          for (const decl of rule.declarations) apply(target, decl, decl.important ? 3 : 0, spec);
        }
      }
    }
  }

  for (const el of all()) {
    for (const decl of parseDiagramDeclarations(el.getAttribute('style') ?? '')) {
      apply(el, decl, decl.important ? 4 : 2, 0);
    }
  }

  // 清理危险元素和非 SVG 内容。
  for (const el of Array.from(svg.querySelectorAll('*'))) {
    const tag = el.localName.toLowerCase();
    if (tag === 'style' || REMOVE_TAGS.has(tag) || el.namespaceURI !== SVG_NS) el.remove();
  }

  const elements = all();
  const ids = new Set(elements.map((el) => el.getAttribute('id')).filter((id): id is string => !!id));

  // 自定义属性按树继承，最终解析为具体值。
  const inheritedVars = new Map<Element, Map<string, string>>();
  for (const el of elements) {
    const parent = el === svg ? null : el.parentElement;
    const vars = new Map<string, string>(parent ? inheritedVars.get(parent) ?? [] : []);
    for (const [key, win] of winners.get(el) ?? []) {
      if (key.startsWith('--')) vars.set(key, resolveVariables(win.value, vars));
    }
    inheritedVars.set(el, vars);
  }

  for (const el of elements) {
    const map = winners.get(el) ?? new Map<string, Winner>();
    const vars = inheritedVars.get(el) ?? new Map<string, string>();

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if (name.startsWith('on') || name === 'src' || name === 'srcdoc') {
        el.removeAttribute(attr.name);
      } else if (name === 'href' || name === 'xlink:href') {
        if (!value.trim().startsWith('#') || !ids.has(value.trim().slice(1))) el.removeAttribute(attr.name);
      } else if (name === 'marker-start' || name === 'marker-mid' || name === 'marker-end') {
        const id = localId(value);
        if (value !== 'none' && (id === null || !ids.has(id))) el.removeAttribute(attr.name);
      } else if (name === 'clip-path' || name === 'mask' || name === 'filter') {
        const id = localId(value);
        if (id === null || !ids.has(id)) el.removeAttribute(attr.name);
      } else if (PRESENTATION.includes(name) || name === 'rx' || name === 'ry') {
        const safe = safeStyleValue(name, resolveVariables(value, vars), ids);
        if (safe === null) el.removeAttribute(attr.name);
        else if (safe !== value) el.setAttribute(attr.name, safe);
      }
    }

    const inline: string[] = [];
    for (const [property, win] of map) {
      const value = resolveVariables(win.value, vars);
      if (property === 'marker-start' || property === 'marker-mid' || property === 'marker-end') {
        const id = localId(value);
        if (id !== null && ids.has(id)) el.setAttribute(property, 'url(#' + id + ')');
        else if (value.trim() === 'none') el.setAttribute(property, 'none');
        continue;
      }
      if (property === 'display') {
        if (value.trim() === 'none') el.setAttribute('display', 'none');
        continue;
      }
      if (!DIAGRAM_SVG_STYLE_PROPERTIES.has(property)) continue;
      const safe = safeStyleValue(property, value, ids);
      if (safe === null) continue;
      if ((property === 'fill' || property === 'stroke') && localId(safe) !== null) {
        // 内部渐变引用写为属性，避免依赖行内 url()。
        el.setAttribute(property, safe);
        continue;
      }
      inline.push(property + ': ' + safe);
      if (PRESENTATION.includes(property)) el.setAttribute(property, safe);
    }
    if (inline.length) el.setAttribute('style', inline.join('; '));
    else el.removeAttribute('style');
  }

  // 标记内部的图形继承标记本身的颜色，保证独立显示时箭头可见。
  for (const marker of Array.from(svg.querySelectorAll('marker'))) {
    for (const shape of Array.from(marker.querySelectorAll('path, circle, polygon, polyline, line, rect'))) {
      for (const property of ['fill', 'stroke']) {
        if (shape.hasAttribute(property)) continue;
        const inherited = marker.getAttribute(property);
        if (inherited !== null) {
          shape.setAttribute(property, inherited);
          const current = shape.getAttribute('style');
          shape.setAttribute('style', (current ? current + '; ' : '') + property + ': ' + inherited);
        }
      }
    }
  }

  for (const rect of Array.from(svg.querySelectorAll('.node > rect'))) {
    if (rect.closest('.label')) continue;
    const original = winners.get(rect);
    const ownRx = original?.get('rx');
    const ownRy = original?.get('ry');
    const author = (w: Winner | undefined) => !!w && (w.rank === 2 || w.rank === 4);
    const width = Number(rect.getAttribute('width'));
    const height = Number(rect.getAttribute('height'));
    let r = resolved.radius;
    if (width > 0) r = Math.min(r, width / 2);
    if (height > 0) r = Math.min(r, height / 2);
    const set = (property: 'rx' | 'ry', value: string) => {
      rect.setAttribute(property, value);
      const decls = parseDiagramDeclarations(rect.getAttribute('style') ?? '').filter((d) => d.property !== property);
      const text = decls.map((d) => d.property + ': ' + d.value);
      text.push(property + ': ' + value + 'px');
      rect.setAttribute('style', text.join('; '));
    };
    if (!author(ownRx)) set('rx', String(r));
    if (!author(ownRy)) set('ry', String(r));
  }

  let viewBox = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (viewBox.length !== 4 || viewBox.some((n) => !Number.isFinite(n)) || viewBox[2]! <= 0 || viewBox[3]! <= 0) {
    const w = parseFloat(svg.getAttribute('width') ?? '');
    const h = parseFloat(svg.getAttribute('height') ?? '');
    viewBox = [0, 0, Number.isFinite(w) && w > 0 ? w : 640, Number.isFinite(h) && h > 0 ? h : 480];
    svg.setAttribute('viewBox', viewBox.join(' '));
  }
  for (const old of Array.from(svg.children)) {
    if (old.getAttribute('data-diagram-background') === 'true') old.remove();
  }
  const background = doc.createElementNS(SVG_NS, 'rect');
  background.setAttribute('data-diagram-background', 'true');
  background.setAttribute('x', String(viewBox[0]));
  background.setAttribute('y', String(viewBox[1]));
  background.setAttribute('width', String(viewBox[2]));
  background.setAttribute('height', String(viewBox[3]));
  background.setAttribute('fill', resolved.colors.background);
  svg.insertBefore(background, svg.firstChild);

  svg.setAttribute('xmlns', SVG_NS);
  // 独立 SVG 图片需要明确的宽高；显示时仍由公共界面限制最大宽度。
  svg.setAttribute('width', String(viewBox[2]));
  svg.setAttribute('height', String(viewBox[3]));
  const rootStyle = svg.getAttribute('style');
  svg.setAttribute('style', (rootStyle ? rootStyle + '; ' : '') + 'max-width: 100%; height: auto');

  const Serializer = view?.XMLSerializer ?? (typeof XMLSerializer !== 'undefined' ? XMLSerializer : undefined);
  return Serializer ? new Serializer().serializeToString(svg) : svg.outerHTML;
}
