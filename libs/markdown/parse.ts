/*
 * Markdown → 语法树。覆盖笔记常用子集与 Obsidian 写法（[[双链]]、#标签、==高亮==、标注块、%%注释%%）。
 * 只产出数据，不产出 HTML；原始 HTML 一律当文本。行号从 1 开始。
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong' | 'em' | 'del' | 'mark'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] }
  | { type: 'image'; src: string; alt: string; width?: number }
  | { type: 'wikilink'; raw: string; target: string; heading?: string; alias?: string; embed: boolean }
  | { type: 'tag'; name: string }
  | { type: 'break' };

export interface ListItem {
  line: number;
  /** undefined 表示不是任务项。 */
  checked?: boolean;
  inline: Inline[];
  children: Block[];
}

export type Block =
  | { type: 'frontmatter'; line: number; entries: Array<{ key: string; values: string[] }> }
  | { type: 'heading'; line: number; level: number; text: string; inline: Inline[] }
  | { type: 'paragraph'; line: number; inline: Inline[] }
  | { type: 'code'; line: number; language: string; text: string }
  | { type: 'list'; line: number; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'quote'; line: number; children: Block[] }
  | { type: 'callout'; line: number; kind: string; title: string; children: Block[] }
  | { type: 'table'; line: number; align: Array<'left' | 'center' | 'right' | undefined>; header: Inline[][]; rows: Inline[][][] }
  | { type: 'hr'; line: number };

const INLINE = new RegExp(
  [
    '\\\\([\\\\`*_{}\\[\\]()#+\\-.!|~=>])', // 1 转义
    '(`+)([\\s\\S]*?[^`])\\2(?!`)', // 2,3 行内代码
    '(!?)\\[\\[([^\\[\\]\\n]+)\\]\\]', // 4,5 双链与嵌入
    '!\\[([^\\]\\n]*)\\]\\(\\s*<?([^)\\s>]+)>?(?:\\s+"[^"]*")?\\s*\\)', // 6,7 图片
    '\\[((?:[^\\[\\]\\n]|\\[[^\\]\\n]*\\])+)\\]\\(\\s*<?([^)\\s>]+)>?(?:\\s+"[^"]*")?\\s*\\)', // 8,9 链接
    '\\*\\*(?=\\S)([\\s\\S]*?\\S)\\*\\*', // 10 粗体
    '__(?=\\S)([\\s\\S]*?\\S)__(?![\\p{L}\\p{N}])', // 11 粗体
    '~~(?=\\S)([\\s\\S]*?\\S)~~', // 12 删除线
    '==(?=\\S)([\\s\\S]*?\\S)==', // 13 高亮
    '\\*(?=[^\\s*])([^*\\n]*?[^\\s*])\\*', // 14 斜体
    '(?<![\\p{L}\\p{N}])_(?=[^\\s_])([^_\\n]*?[^\\s_])_(?![\\p{L}\\p{N}])', // 15 斜体
    '(?<![\\p{L}\\p{N}/&#])#([\\p{L}\\p{N}_][\\p{L}\\p{N}_\\-/]*)', // 16 标签
    '(https?://[^\\s<>()\\[\\]"\'，。；！？、）】]+)', // 17 裸链接
    '( {2,}\\n|\\\\\\n|\\n)', // 18 换行
  ].join('|'),
  'gu',
);

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  const text = (value: string) => {
    if (!value) return;
    const previous = out[out.length - 1];
    if (previous?.type === 'text') previous.text += value;
    else out.push({ type: 'text', text: value });
  };
  for (const m of source.matchAll(INLINE)) {
    text(source.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1] !== undefined) text(m[1]);
    else if (m[3] !== undefined) out.push({ type: 'code', text: m[3] });
    else if (m[5] !== undefined) {
      const [body = '', alias] = m[5].replace(/\\\|/g, '|').split('|');
      const hash = body.indexOf('#');
      const target = (hash < 0 ? body : body.slice(0, hash)).trim();
      out.push({ type: 'wikilink', raw: m[0].slice(m[4] ? 1 : 0), target, heading: hash < 0 ? undefined : body.slice(hash + 1).trim(), alias: alias?.trim() || undefined, embed: m[4] === '!' });
    } else if (m[7] !== undefined) {
      const [alt = '', size] = (m[6] ?? '').split('|');
      out.push({ type: 'image', src: m[7], alt, width: size && /^\d+$/.test(size) ? Number(size) : undefined });
    } else if (m[9] !== undefined) out.push({ type: 'link', href: m[9], children: parseInline(m[8]!) });
    else if (m[10] !== undefined || m[11] !== undefined) out.push({ type: 'strong', children: parseInline((m[10] ?? m[11])!) });
    else if (m[12] !== undefined) out.push({ type: 'del', children: parseInline(m[12]) });
    else if (m[13] !== undefined) out.push({ type: 'mark', children: parseInline(m[13]) });
    else if (m[14] !== undefined || m[15] !== undefined) out.push({ type: 'em', children: parseInline((m[14] ?? m[15])!) });
    else if (m[16] !== undefined) {
      // 纯数字（如 #1）不是标签。
      if (/^\d+$/.test(m[16])) text(m[0]);
      else out.push({ type: 'tag', name: m[16] });
    } else if (m[17] !== undefined) out.push({ type: 'link', href: m[17], children: [{ type: 'text', text: m[17] }] });
    else out.push({ type: 'break' });
  }
  text(source.slice(last));
  return out;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])(?:\s+(.*))?$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const indentOf = (line: string) => /^\s*/.exec(line)![0].replace(/\t/g, '    ').length;

function splitRow(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  const cells: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '[[') depth += 1;
    if (two === ']]') depth = Math.max(0, depth - 1);
    if (body[i] === '\\' && body[i + 1] === '|') {
      current += depth ? '|' : '\\|';
      i += 1;
    } else if (body[i] === '|' && depth === 0) {
      cells.push(current.trim());
      current = '';
    } else current += body[i];
  }
  cells.push(current.trim());
  return cells;
}

const isTableStart = (lines: string[], i: number) =>
  lines[i]!.includes('|') && lines[i + 1] !== undefined && lines[i + 1]!.includes('|') && TABLE_DIVIDER.test(lines[i + 1]!);

const startsBlock = (lines: string[], i: number) => {
  const line = lines[i]!;
  return FENCE.test(line) || HEADING.test(line) || HR.test(line) || LIST.test(line) || /^ {0,3}>/.test(line) || isTableStart(lines, i);
};

function frontmatter(lines: string[]): { block: Block; next: number } | null {
  if (lines[0]?.trim() !== '---') return null;
  const end = lines.findIndex((line, i) => i > 0 && (line.trim() === '---' || line.trim() === '...'));
  if (end < 0) return null;
  const entries: Array<{ key: string; values: string[] }> = [];
  const unquote = (value: string) => value.trim().replace(/^(["'])(.*)\1$/, '$2');
  for (const line of lines.slice(1, end)) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && entries.length) {
      entries[entries.length - 1]!.values.push(unquote(item[1]!));
      continue;
    }
    const pair = /^([^\s:#][^:]*):\s*(.*)$/.exec(line);
    if (!pair) continue;
    const raw = pair[2]!.trim();
    const values = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1).split(',').map(unquote).filter(Boolean) : raw ? [unquote(raw)] : [];
    entries.push({ key: pair[1]!.trim(), values });
  }
  return { block: { type: 'frontmatter', line: 1, entries }, next: end + 1 };
}

function parseBlocks(lines: string[], offset: number, depth: number): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const number = offset + i + 1;
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // %% 注释 %%：单行或跨行
    if (line.trim().startsWith('%%')) {
      if (!line.trim().slice(2).includes('%%')) {
        do i += 1;
        while (i < lines.length && !lines[i]!.includes('%%'));
      }
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const marker = fence[1]!;
      const indent = indentOf(line);
      const body: string[] = [];
      i += 1;
      while (i < lines.length) {
        const close = lines[i]!.trim();
        if (close.length >= marker.length && [...close].every((c) => c === marker[0])) break;
        body.push(lines[i]!.replace(new RegExp(`^ {0,${indent}}`), ''));
        i += 1;
      }
      i += 1;
      blocks.push({ type: 'code', line: number, language: fence[2]!.trim().split(/\s+/)[0]!.toLowerCase(), text: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', line: number, level: heading[1]!.length, text: heading[2]!, inline: parseInline(heading[2]!) });
      i += 1;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: 'hr', line: number });
      i += 1;
      continue;
    }

    if (/^ {0,3}>/.test(line) && depth < 8) {
      const body: string[] = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i]!)) {
        body.push(lines[i]!.replace(/^ {0,3}> ?/, ''));
        i += 1;
      }
      const callout = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(body[0] ?? '');
      if (callout) {
        blocks.push({ type: 'callout', line: number, kind: callout[1]!.toLowerCase(), title: callout[2] || callout[1]!, children: parseBlocks(body.slice(1), number, depth + 1) });
      } else {
        blocks.push({ type: 'quote', line: number, children: parseBlocks(body, number - 1, depth + 1) });
      }
      continue;
    }

    const first = LIST.exec(line);
    if (first && depth < 8) {
      const base = indentOf(line);
      const ordered = /\d/.test(first[2]!);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const match = LIST.exec(lines[i]!);
        if (!match || indentOf(lines[i]!) !== base || /\d/.test(match[2]!) !== ordered || HR.test(lines[i]!)) break;
        const itemLine = offset + i + 1;
        let content = match[3] ?? '';
        const task = /^\[([ xX])\](?:\s+|$)/.exec(content);
        if (task) content = content.slice(task[0].length);
        i += 1;
        // 缩进更深的行属于本项；空行后仍缩进也算。
        const rest: string[] = [];
        while (i < lines.length) {
          if (!lines[i]!.trim()) {
            const next = lines.slice(i + 1).find((l) => l.trim());
            if (next === undefined || indentOf(next) <= base) break;
          } else if (indentOf(lines[i]!) <= base) break;
          rest.push(lines[i]!);
          i += 1;
        }
        // 紧随的普通缩进文字是本项的续行。
        let used = 0;
        while (used < rest.length && rest[used]!.trim() && !startsBlock([rest[used]!.trimStart()], 0)) {
          content += `\n${rest[used]!.trim()}`;
          used += 1;
        }
        const tail = rest.slice(used);
        const dedent = Math.min(...tail.filter((l) => l.trim()).map(indentOf), Infinity);
        items.push({
          line: itemLine,
          checked: task ? task[1] !== ' ' : undefined,
          inline: parseInline(content),
          children: tail.length ? parseBlocks(tail.map((l) => l.replace(/\t/g, '    ').slice(Number.isFinite(dedent) ? dedent : 0)), itemLine + used, depth + 1) : [],
        });
        while (i < lines.length && !lines[i]!.trim() && LIST.test(lines[i + 1] ?? '') && indentOf(lines[i + 1]!) === base) i += 1;
      }
      blocks.push({ type: 'list', line: number, ordered, start: ordered ? Number.parseInt(first[2]!, 10) : 1, items });
      continue;
    }

    if (isTableStart(lines, i)) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]!).map((cell) => (cell.startsWith(':') && cell.endsWith(':') ? 'center' as const : cell.endsWith(':') ? 'right' as const : cell.startsWith(':') ? 'left' as const : undefined));
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim() && lines[i]!.includes('|')) {
        const cells = splitRow(lines[i]!);
        rows.push(header.map((_, c) => parseInline(cells[c] ?? '')));
        i += 1;
      }
      blocks.push({ type: 'table', line: number, align, header: header.map(parseInline), rows });
      continue;
    }

    const paragraph = [line];
    i += 1;
    while (i < lines.length && lines[i]!.trim() && !startsBlock(lines, i)) {
      paragraph.push(lines[i]!);
      i += 1;
    }
    blocks.push({ type: 'paragraph', line: number, inline: parseInline(paragraph.join('\n').trim()) });
  }
  return blocks;
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  const head = frontmatter(lines);
  if (!head) return parseBlocks(lines, 0, 0);
  return [head.block, ...parseBlocks(lines.slice(head.next), head.next, 0)];
}

/** 去掉行内标记后的纯文字。 */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.text;
      if (n.type === 'wikilink') return n.alias ?? (n.target || n.heading || '');
      if (n.type === 'tag') return `#${n.name}`;
      if (n.type === 'image') return n.alt;
      if (n.type === 'break') return ' ';
      return inlineText(n.children);
    })
    .join('');
}

/** 标题大纲：只取顶层标题，引用、标注、列表内的不计。 */
export function outlineOf(blocks: Block[]): Array<{ level: number; text: string; line: number }> {
  return blocks.flatMap((b) => (b.type === 'heading' ? [{ level: b.level, text: inlineText(b.inline), line: b.line }] : []));
}

/** 切换某一行任务框的勾选状态；该行不是任务项时原样返回。 */
export function toggleTask(source: string, line: number): string {
  const parts = source.split(/(\r?\n)/);
  const index = (line - 1) * 2;
  const current = parts[index];
  if (current === undefined) return source;
  parts[index] = current.replace(/^((?:\s*>)*\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\])/, (_, head: string, mark: string, tail: string) => `${head}${mark === ' ' ? 'x' : ' '}${tail}`);
  return parts.join('');
}
