// 面板的纯逻辑：不依赖 React 与 DOM。
import { GRAPH_TAG_PREFIX, listGraphEntities, type GraphModel, type GraphModelNode } from '../../../libs/graph/model.ts';
import type { TreeNode } from '../shared/contracts.ts';

export interface LinkResolution {
  resolvedPath?: string;
  ambiguousCandidates?: string[];
}

const stripMd = (value: string) => value.replace(/\.md$/i, '');
export const baseName = (path: string) => stripMd(path.slice(path.lastIndexOf('/') + 1));
export const dirName = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** 尚未进入索引的双链（刚输入、还没保存）按与 Host 相同的口径在本地解析。 */
export function resolveLocal(target: string, paths: readonly string[]): LinkResolution {
  const clean = stripMd(target).toLowerCase();
  if (!clean) return {};
  const matches = paths.filter((p) => (clean.includes('/') ? stripMd(p).toLowerCase() === clean : baseName(p).toLowerCase() === clean));
  if (matches.length === 1) return { resolvedPath: matches[0] };
  return matches.length > 1 ? { ambiguousCandidates: [...matches].sort() } : {};
}

/** 插入双链时用的名字：文件名唯一就用文件名，否则带路径。 */
export function linkNameFor(path: string, paths: readonly string[]): string {
  const base = baseName(path);
  return paths.filter((p) => baseName(p).toLowerCase() === base.toLowerCase()).length > 1 ? stripMd(path) : base;
}

export interface TagNode {
  /** 完整标签名，如 `a/b`。 */
  id: string;
  label: string;
  count: number;
  children?: TagNode[];
}

/** 层级标签树；父级计数是带该标签或任一子标签的笔记数。 */
export function buildTagTree(notes: ReadonlyArray<{ tags: string[] }>): TagNode[] {
  const counts = new Map<string, number>();
  for (const note of notes) {
    const own = new Set<string>();
    for (const tag of note.tags) {
      const parts = tag.split('/').filter(Boolean);
      for (let i = 1; i <= parts.length; i++) own.add(parts.slice(0, i).join('/'));
    }
    for (const tag of own) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const roots: TagNode[] = [];
  const byId = new Map<string, TagNode>();
  for (const id of [...counts.keys()].sort((a, b) => a.localeCompare(b))) {
    const node: TagNode = { id, label: id.slice(id.lastIndexOf('/') + 1), count: counts.get(id)! };
    byId.set(id, node);
    const parent = byId.get(dirName(id));
    if (parent) (parent.children ??= []).push(node);
    else roots.push(node);
  }
  return roots;
}

export function flattenFolders(tree: TreeNode[], out: string[] = []): string[] {
  for (const node of tree) {
    if (node.kind !== 'folder') continue;
    out.push(node.path);
    flattenFolders(node.children ?? [], out);
  }
  return out;
}

/** 某路径的全部上级文件夹。 */
export function ancestorsOf(path: string): string[] {
  const parts = path.split('/');
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'));
}

export type GraphNodeAction =
  | { kind: 'tag'; tag: string }
  | { kind: 'missing'; path: string }
  | { kind: 'open'; path: string };

export function graphNodeAction(
  id: string,
  nodes: readonly GraphModelNode[],
  withMd: (path: string) => string,
): GraphNodeAction | null {
  if (id.startsWith(GRAPH_TAG_PREFIX)) return { kind: 'tag', tag: id.slice(GRAPH_TAG_PREFIX.length) };
  const node = nodes.find((n) => n.id === id);
  if (!node) return null;
  if (node.missing) return { kind: 'missing', path: node.path ?? withMd(node.label) };
  return { kind: 'open', path: node.id };
}

export function listQuickOpenNotes(graph: GraphModel, query: string): GraphModelNode[] {
  const q = query.trim().toLowerCase();
  return listGraphEntities(graph)
    .filter((n) => n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
    .sort((a, b) => Number(!a.label.toLowerCase().startsWith(q)) - Number(!b.label.toLowerCase().startsWith(q)))
    .slice(0, 30);
}

export interface Completion {
  type: 'wikilink' | 'tag';
  query: string;
  /** 待替换文字的起点。 */
  start: number;
}

/** 光标前是否正在输入双链或标签。 */
export function completionAt(text: string, caret: number): Completion | null {
  const line = text.slice(text.lastIndexOf('\n', caret - 1) + 1, caret);
  const link = /\[\[([^\[\]|#\n]*)$/.exec(line);
  if (link) return { type: 'wikilink', query: link[1]!, start: caret - link[1]!.length };
  const tag = /(?:^|\s)#([^\s#\[\]()]+)$/.exec(line);
  return tag ? { type: 'tag', query: tag[1]!, start: caret - tag[1]!.length } : null;
}

export interface TextEdit {
  /** 被替换区间。 */
  from: number;
  to: number;
  insert: string;
  /** 替换后的选区。 */
  selectionStart: number;
  selectionEnd: number;
}

/** 给选区加上或去掉成对标记（加粗、斜体）。 */
export function wrapEdit(text: string, start: number, end: number, mark: string): TextEdit {
  const wrapped = text.slice(start - mark.length, start) === mark && text.slice(end, end + mark.length) === mark;
  const selected = text.slice(start, end);
  return wrapped
    ? { from: start - mark.length, to: end + mark.length, insert: selected, selectionStart: start - mark.length, selectionEnd: end - mark.length }
    : { from: start, to: end, insert: `${mark}${selected}${mark}`, selectionStart: start + mark.length, selectionEnd: end + mark.length };
}

export function linkEdit(text: string, start: number, end: number): TextEdit {
  const selected = text.slice(start, end);
  // 已选文字时把光标放到地址处，否则放在方括号里。
  const caret = selected ? start + selected.length + 3 : start + 1;
  return { from: start, to: end, insert: `[${selected}]()`, selectionStart: caret, selectionEnd: caret };
}

export function todayPath(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `daily/${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.md`;
}

/** 中日韩按字、其余按词计数。 */
export function countWords(text: string): number {
  const cjk = text.match(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g)?.length ?? 0;
  const words = text.replace(/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[\p{L}\p{N}]+(?:['’_-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
  return cjk + words;
}

/** 库内图片的候选路径：相对当前笔记、库根、attachments/。 */
export function assetCandidates(notePath: string, src: string): string[] {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/')) return [];
  let clean = src;
  try {
    clean = decodeURIComponent(src);
  } catch {
    // 保留原文
  }
  const join = (base: string) => {
    const parts: string[] = [];
    for (const part of `${base}/${clean}`.split('/')) {
      if (!part || part === '.') continue;
      if (part !== '..') parts.push(part);
      else if (parts.pop() === undefined) return null;
    }
    return parts.join('/') || null;
  };
  return [...new Set([join(dirName(notePath)), join(''), join('attachments')].filter((p): p is string => p !== null))];
}
