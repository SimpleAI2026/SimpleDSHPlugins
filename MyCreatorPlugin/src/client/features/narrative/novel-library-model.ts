import type { NovelTemplateId, NovelTemplateMetadata } from '../../../shared/novel-template.ts';

export interface NovelPendingItem {
  novelId: string;
  title: string;
  path: string;
  createdAt: string;
  templateId?: NovelTemplateId;
  templateLaunch?: true;
}

export function isNovelPendingItem(value: unknown): value is NovelPendingItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<NovelPendingItem>;
  return typeof item.novelId === 'string' && typeof item.title === 'string'
    && typeof item.path === 'string' && typeof item.createdAt === 'string';
}
import { closesMarkdownFence, markdownInlineTokens, openingMarkdownFence, stripMarkdownComments } from '../../ui/markdown.ts';

export interface NovelWorkCard extends NovelTemplateMetadata {
  novelId: string;
  title: string;
  workspaceId: string;
  createdAt: string;
  hasCover: boolean;
  available: boolean;
  chapterCount?: number;
  totalWords?: number;
  error?: { code: string; message: string };
}

export interface NovelLibraryBridge {
  t: (key: string) => string;
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
}

export interface NovelChapterSummary { chapter: number; title: string }

export function errorMessage(error: unknown, fallback: string) {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : fallback;
}

export function formatNovelText(pattern: string, values: Record<string, string | number>) {
  return pattern.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
}

export function normalizeNovelChapters(chapters: unknown, invalidMessage: string): NovelChapterSummary[] {
  if (!Array.isArray(chapters)) throw new Error(invalidMessage);
  const seen = new Set<number>();
  for (const entry of chapters) {
    if (!Number.isSafeInteger(entry?.chapter) || entry.chapter < 1 || seen.has(entry.chapter) || typeof entry.title !== 'string') {
      throw new Error(invalidMessage);
    }
    seen.add(entry.chapter);
  }
  return [...chapters].sort((a, b) => a.chapter - b.chapter);
}

const blockMarker = /^(?:`{3,}|~{3,}|[-*_]{3,}$|(?:#{1,3}|>|[-*+]|\d+\.)\s)/;
const listMarker = /^(?:[-*+]|\d+\.)\s/;
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Split oversized prose at whitespace, punctuation or grapheme boundaries, not inside inline formatting. */
function* splitPlainLine(line: string, budget: number) {
  const inline = markdownInlineTokens(line);
  let token = inline.next().value;
  const segments = graphemes?.segment(line);
  for (let start = 0; start + budget < line.length;) {
    const limit = start + budget;
    let end = limit;
    for (let offset = limit; offset >= start + Math.ceil(budget * 0.75); offset--) {
      if (/[\s。？！；，、]/.test(line.charAt(offset - 1))) { end = offset; break; }
    }
    // Do not turn mid-line prose (for example "... # title") into Markdown block syntax on a new page.
    if (blockMarker.test(line.slice(end).trimStart())) {
      while (end > start + 1 && /\s/.test(line.charAt(end - 1))) end--;
      end = Math.max(start + 1, end - 1);
    }
    if (segments) {
      const boundary = segments.containing(end);
      if (boundary) end = boundary.index > start ? boundary.index : boundary.index + boundary.segment.length;
    } else if (/[\uDC00-\uDFFF]/.test(line.charAt(end))) {
      end = end - 1 > start ? end - 1 : end + 1;
    }
    while (token && token.end <= end) token = inline.next().value;
    if (token && token.start < end) end = token.start > start ? token.start : token.end;
    if (end >= line.length || !line.slice(end).trim()) break;
    yield end;
    start = end;
  }
}

/** Keep fenced code and other atomic markup intact; such blocks can scroll within their page. */
export function paginateNovelChapter(source: string, maxChars = 1400, maxLines = 28): string[] {
  const content = stripMarkdownComments(source);
  maxChars = Math.max(2, maxChars);
  const pages: string[] = [];
  let start = 0;
  let blockStart = 0;
  let blockLines = 0;
  let pageLines = 0;
  let fence: ReturnType<typeof openingMarkdownFence> = null;
  let inList = false;
  const endBlock = (end: number) => {
    if (blockStart === end) return;
    if (blockStart > start && (end - start > maxChars || pageLines + blockLines > maxLines)) {
      pages.push(content.slice(start, blockStart));
      start = blockStart;
      pageLines = 0;
    }
    pageLines += blockLines;
    blockLines = 0;
    blockStart = end;
  };

  for (const match of content.matchAll(/[^\n]*\n|[^\n]+$/g)) {
    const line = match[0];
    const trimmed = line.trim();
    if (fence) {
      blockLines += 1;
      if (closesMarkdownFence(line, fence)) fence = null;
      continue;
    }
    if (!trimmed) {
      inList = false;
      blockLines += 1;
      continue;
    }
    const list = listMarker.test(trimmed);
    if (!list || !inList) endBlock(match.index);
    inList = list;
    fence = openingMarkdownFence(line);
    if (!blockMarker.test(trimmed)) {
      for (const split of splitPlainLine(line, maxChars)) {
        blockLines += 1;
        endBlock(match.index + split);
      }
    }
    blockLines += 1;
  }
  endBlock(content.length);
  pages.push(content.slice(start));
  return pages;
}

/** Web directory browsing may run over HTTP, where randomUUID is not available. */
export function newNovelId(cryptoApi: Crypto = globalThis.crypto): string {
  if (typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
