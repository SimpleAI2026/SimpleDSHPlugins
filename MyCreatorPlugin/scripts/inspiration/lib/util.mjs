import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';

export const CASE_SCHEMA_VERSION = 1;
export const PACKAGE_FORMAT_VERSION = 1;
export const CASE_RESPONSE_SCHEMA_VERSION = 2;
export const MAX_LOCAL_IMAGE_BYTES = 100 * 1024;
export const MAX_INSPIRATION_BYTES = 50 * 1024 * 1024;

export async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

export function sha1Hex(value) {
  return createHash('sha1').update(String(value)).digest('hex');
}

export function stableHash(...parts) {
  return sha1Hex(parts.join('\u0000')).slice(0, 12);
}

export function normalizePrompt(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function cleanText(value) {
  return String(value ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[*_`>#]+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function summarizePrompt(prompt, max = 240) {
  const compact = cleanText(prompt).replace(/\s+/g, ' ').trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max).trimEnd()}…`;
}

export function makeSlug(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 64) || 'item';
}

export function safeHttpUrl(value) {
  const raw = String(value ?? '').trim().replace(/&amp;/g, '&');
  if (!raw) return undefined;
  try {
    const url = new URL(raw, 'https://invalid.local/');
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    if (raw.startsWith('/') || raw.startsWith('.')) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function githubRawUrl(source, path) {
  const [owner, repo] = new URL(source.repository).pathname.replace(/^\/+|\/+$/g, '').split('/');
  const clean = posix.normalize(String(path).replace(/^\.?\//, '')).replace(/^\/+/, '');
  const encoded = clean.split('/').map((segment) => encodeURIComponent(segment)).join('/');
  return `https://raw.githubusercontent.com/${owner}/${repo}/${source.commit}/${encoded}`;
}

export function resolveImageReference(value, source, baseDir = '') {
  const raw = String(value ?? '').trim().replace(/&amp;/g, '&');
  if (!raw || raw.startsWith('data:')) return undefined;
  if (raw.startsWith('//')) return { url: `https:${raw}` };
  if (/^https?:\/\//i.test(raw)) return { url: raw };
  const normalized = posix.normalize(posix.join(baseDir || '.', decodeURIComponent(raw)));
  if (normalized.startsWith('..') || normalized.startsWith('/')) return undefined;
  return { url: githubRawUrl(source, normalized), path: normalized };
}

export function firstHttpUrl(value) {
  const match = String(value ?? '').match(/https?:\/\/[^\s)>"']+/);
  return match ? match[0].replace(/[.,;]+$/, '') : undefined;
}

export function firstImageUrlFromMarkdown(value) {
  const text = String(value ?? '');
  const img = text.match(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
  if (img) return img[1];
  const md = text.match(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/);
  return md?.[1];
}

export function allImageUrlsFromMarkdown(value) {
  const text = String(value ?? '');
  const out = [];
  for (const m of text.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) out.push(m[1]);
  for (const m of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) out.push(m[1]);
  return [...new Set(out)];
}

export function firstFenceAfter(text, marker) {
  const index = text.indexOf(marker);
  if (index < 0) return '';
  const rest = text.slice(index + marker.length);
  const match = rest.match(/```[^\n]*\n([\s\S]*?)```/);
  return match ? match[1].trim() : '';
}

export function normalizeCase(candidate, context) {
  const source = context.source;
  const name = cleanText(candidate.name).slice(0, 240);
  const prompt = String(candidate.prompt ?? '').trim();
  const image = String(candidate.image ?? '').trim();
  if (!candidate.nativeId || !name || !prompt || !image) return undefined;
  const type = candidate.type === 'video' ? 'video' : 'image';
  const description = cleanText(candidate.description ?? '').slice(0, 600) || summarizePrompt(prompt, 240);
  return {
    id: `${source.id}::${String(candidate.nativeId).slice(0, 160)}`,
    name,
    type,
    prompt,
    description,
    source: source.name,
    sourceId: source.id,
    image,
    category: cleanText(candidate.category || 'Other Use Cases').slice(0, 120),
    ...(candidate.sourceCategory ? { sourceCategory: cleanText(candidate.sourceCategory).slice(0, 160) } : {}),
    ...(candidate.sourceUrl ? { sourceUrl: candidate.sourceUrl } : {}),
    ...(candidate.author ? { author: cleanText(candidate.author).slice(0, 160) } : {}),
    ...(candidate.imageAlt ? { imageAlt: cleanText(candidate.imageAlt).slice(0, 320) } : { imageAlt: name }),
    ...(Array.isArray(candidate.tags) && candidate.tags.length ? { tags: [...new Set(candidate.tags.map((x) => cleanText(x)).filter(Boolean))].slice(0, 20) } : {}),
    ...(candidate.featured === true ? { featured: true } : {}),
    ...(Array.isArray(candidate.additionalAttributions) && candidate.additionalAttributions.length ? { additionalAttributions: candidate.additionalAttributions } : {}),
  };
}

export function markdownOutline(text) {
  const headings = [];
  const lines = String(text ?? '').split('\n');
  let offset = 0;
  let fence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      fence = !fence;
    } else if (!fence) {
      const match = line.match(/^(#{1,6})\s+(.*)$/);
      if (match) headings.push({ level: match[1].length, title: match[2].replace(/\s+#+\s*$/, '').trim(), start: offset });
    }
    offset += line.length + 1;
  }
  return headings;
}

export function blocksFromHeadings(text, headings) {
  return headings.map((heading, index) => {
    const next = headings.slice(index + 1).find((item) => item.level <= heading.level);
    return { ...heading, body: text.slice(heading.start, next ? next.start : text.length) };
  });
}

export function extractFirstCodeFence(text) {
  const match = String(text ?? '').match(/```[^\n]*\n([\s\S]*?)```/);
  return match ? match[1].trim() : '';
}

export function extractImageTags(text) {
  return [...String(text ?? '').matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map((m) => ({ src: m[1], tag: m[0] }));
}

export function extractMarkdownImages(text) {
  return [...String(text ?? '').matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => ({ alt: m[1], src: m[2] }));
}

export function firstUrlLabel(text) {
  const match = String(text ?? '').match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/);
  return match ? { label: match[1], url: match[2] } : undefined;
}
