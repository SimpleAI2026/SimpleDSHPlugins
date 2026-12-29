import path from 'node:path';
import type { NoteLinkRef } from '../shared/contracts.ts';
import { normalizeRelativeLink } from './vault-fs.ts';

export const nameCollator = new Intl.Collator();
export const compareNames = (a: string, b: string): number => nameCollator.compare(a, b);
export const compareCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const TOKEN_SEGMENT_RE = /[a-z0-9_-]{2,}|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g;

/** 与原逐字符版本输出 token 序列完全一致，但不逐字符跑正则与字符串拼接。 */
export function tokenizeForSearch(text: string): string[] {
  const runs = text.toLowerCase().match(TOKEN_SEGMENT_RE);
  if (!runs) return [];
  const latin: string[] = [];
  const cjk: string[] = [];
  for (const run of runs) {
    if (run.charCodeAt(0) < 128) {
      latin.push(run);
    } else if (run.length === 1) {
      cjk.push(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) cjk.push(run.slice(i, i + 2));
    }
  }
  return latin.concat(cjk);
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/;
const MD_LINK_RE = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const EXTERNAL_SCHEME_RE = /^(?:https?:|mailto:|tel:|data:|javascript:|#)/i;

export interface RawMarkdownLink {
  raw: string;
  target: string;
  alias: string;
  heading?: string;
  line: number;
  normalizedPath?: string;
}

export interface ParsedContentScan {
  lines: string[];
  headings: Array<{ level: number; text: string; line: number }>;
  h1Text: string | undefined;
  markdownLinks: RawMarkdownLink[];
}

/**
 * 单遍提取行数组、标题与 Markdown 相对链接，结果与原 stripCodeBlocksAndInlineCode + extractHeadings + extractRelativeMarkdownLinks 一致。
 */
export function scanContentSinglePass(content: string, relPath: string): ParsedContentScan {
  const lines = content.split(/\r?\n/);
  const headings: Array<{ level: number; text: string; line: number }> = [];
  const markdownLinks: RawMarkdownLink[] = [];
  let h1Text: string | undefined;
  let inFence = false;
  let fenceChar = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trimStart();
    if (!inFence && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) {
      inFence = true;
      fenceChar = trimmed.slice(0, 3);
      continue;
    }
    if (inFence) {
      if (trimmed.startsWith(fenceChar)) inFence = false;
      continue;
    }
    const text = line.replace(/`[^`]*`/g, '').replace(/<!--.*?-->/g, '');
    const lineNo = i + 1;

    const hm = HEADING_RE.exec(text);
    if (hm) {
      const hText = hm[2]!.trim();
      headings.push({ level: hm[1]!.length, text: hText, line: lineNo });
      if (h1Text === undefined && hm[1]!.length === 1) h1Text = hText;
    }

    let m: RegExpExecArray | null;
    MD_LINK_RE.lastIndex = 0;
    while ((m = MD_LINK_RE.exec(text)) !== null) {
      const label = m[1]!;
      const rawTarget = m[2]!;
      if (EXTERNAL_SCHEME_RE.test(rawTarget)) continue;
      const [pathPart, heading] = rawTarget.split('#');
      if (!pathPart || !pathPart.toLowerCase().endsWith('.md')) continue;
      let normalizedPath: string | undefined;
      try {
        normalizedPath = normalizeRelativeLink(relPath, pathPart);
      } catch {
        normalizedPath = undefined;
      }
      markdownLinks.push({
        raw: m[0],
        target: pathPart,
        alias: label,
        heading: heading || undefined,
        line: lineNo,
        normalizedPath,
      });
    }
  }

  return { lines, headings, h1Text, markdownLinks };
}

export interface LinkEditSpan {
  line0: number;
  startChar: number;
  endChar: number;
  hasEmbedPrefix: boolean;
  rawInner: string;
}

/** 内部弱引用区间表：不进入 NoteLinkRef 可枚举字段，JSON.stringify 与 deepStrictEqual 均不受影响。 */
const linkSpans = new WeakMap<NoteLinkRef, LinkEditSpan>();

export function setLinkSpan(ref: NoteLinkRef, span: LinkEditSpan): void {
  linkSpans.set(ref, span);
}

export function getLinkSpan(ref: NoteLinkRef): LinkEditSpan | undefined {
  return linkSpans.get(ref);
}

export interface LinkResolution {
  resolvedPath?: string;
  ambiguousCandidates?: string[];
}

export const stemOfRelPath = (relPath: string): string => {
  const base = path.posix.basename(relPath);
  return base.toLowerCase().endsWith('.md') ? base.slice(0, -3) : base;
};

/** 预建的 basename 与相对路径索引：解析单条 wikilink 为 O(1) 桶查询，不再扫描全库路径。 */
export class WikilinkResolverIndex {
  private readonly basenameExact = new Map<string, string[]>();
  private readonly basenameLower = new Map<string, string[]>();
  private readonly lowerRelToPaths = new Map<string, string[]>();
  private readonly pathsSet = new Set<string>();
  private memo = new Map<string, LinkResolution>();
  private pathCount = 0;

  constructor(paths: Iterable<string> = []) {
    for (const p of paths) this.addPath(p);
  }

  get size(): number {
    return this.pathCount;
  }

  hasPath(relPath: string): boolean {
    return this.pathsSet.has(relPath);
  }

  addPath(relPath: string): void {
    if (this.pathsSet.has(relPath)) return;
    this.pathsSet.add(relPath);
    this.pathCount++;
    const stem = stemOfRelPath(relPath);
    pushBucket(this.basenameExact, stem, relPath);
    pushBucket(this.basenameLower, stem.toLowerCase(), relPath);
    pushBucket(this.lowerRelToPaths, relPath.toLowerCase(), relPath);
    this.memo.clear();
  }

  removePath(relPath: string): void {
    if (!this.pathsSet.has(relPath)) return;
    this.pathsSet.delete(relPath);
    this.pathCount--;
    const stem = stemOfRelPath(relPath);
    removeBucket(this.basenameExact, stem, relPath);
    removeBucket(this.basenameLower, stem.toLowerCase(), relPath);
    removeBucket(this.lowerRelToPaths, relPath.toLowerCase(), relPath);
    this.memo.clear();
  }

  lowerRelPaths(): Iterable<string> {
    return this.pathsSet;
  }

  /** 桶内是否存在某个 basename（忽略大小写）的唯一值（排除 excludePath 自身）。 */
  listStemLower(lowerStem: string): string[] {
    return (this.basenameLower.get(lowerStem) ?? []).slice();
  }

  basenameLowerCount(lowerStem: string, excludePath?: string): number {
    const bucket = this.basenameLower.get(lowerStem);
    if (!bucket) return 0;
    if (!excludePath) return bucket.length;
    return bucket.reduce((acc, p) => acc + (p !== excludePath ? 1 : 0), 0);
  }

  resolveTarget(target: string): LinkResolution {
    const cached = this.memo.get(target);
    if (cached) return cached;
    const result = this.resolveUncached(target);
    this.memo.set(target, result);
    return result;
  }

  private resolveUncached(target: string): LinkResolution {
    const clean = target.replace(/\.md$/i, '');
    if (clean.includes('/')) {
      const exactRel = `${clean}.md`;
      if (this.pathsSet.has(exactRel)) return { resolvedPath: exactRel };
      const ciMatches = this.lowerRelToPaths.get(exactRel.toLowerCase());
      if (ciMatches && ciMatches.length === 1) return { resolvedPath: ciMatches[0] };
      if (ciMatches && ciMatches.length > 1) return { ambiguousCandidates: [...ciMatches].sort(compareCodeUnit) };
      return {};
    }

    const exact = this.basenameExact.get(clean);
    if (exact && exact.length === 1) return { resolvedPath: exact[0] };
    if (exact && exact.length > 1) return { ambiguousCandidates: [...exact].sort(compareCodeUnit) };

    const ci = this.basenameLower.get(clean.toLowerCase());
    if (ci && ci.length === 1) return { resolvedPath: ci[0] };
    if (ci && ci.length > 1) return { ambiguousCandidates: [...ci].sort(compareCodeUnit) };

    return {};
  }
}

function pushBucket(map: Map<string, string[]>, key: string, value: string): void {
  const bucket = map.get(key);
  if (bucket) bucket.push(value);
  else map.set(key, [value]);
}

function removeBucket(map: Map<string, string[]>, key: string, value: string): void {
  const bucket = map.get(key);
  if (!bucket) return;
  const idx = bucket.indexOf(value);
  if (idx >= 0) bucket.splice(idx, 1);
  if (bucket.length === 0) map.delete(key);
}

/** 为未解析的双链构造规范 NoteLinkRef（保留全部既有可枚举键，顺序与旧实现一致）。 */
export function resolveLinkRefFields(
  link: { target: string; resolvedPath?: string; ambiguousCandidates?: string[]; broken: boolean },
): Pick<NoteLinkRef, 'resolvedPath' | 'ambiguousCandidates' | 'broken'> {
  return { resolvedPath: link.resolvedPath, ambiguousCandidates: link.ambiguousCandidates, broken: link.broken };
}
