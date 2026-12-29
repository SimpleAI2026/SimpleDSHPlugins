import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Markdown, safeDecode, type WikilinkNode } from '../../../libs/markdown/Markdown.tsx';
import { parseMarkdown, type Block, type Inline } from '../../../libs/markdown/parse.ts';
import type { NoteLinkRef } from '../shared/contracts.ts';
import { callKb } from './api.ts';
import { MermaidBlock } from './mermaid-block.tsx';
import { assetCandidates, resolveLocal } from './model.ts';

type LinkResolutionLite = { resolvedPath?: string; ambiguousCandidates?: string[] };

interface PreviewProps {
  content: string;
  links: NoteLinkRef[];
  onOpenLink: (link: NoteLinkRef) => void;
  vaultId?: string;
  notePath?: string;
  notePaths?: readonly string[];
  linkRevision?: number;
  resolveWikilinks?: (targets: string[], signal?: AbortSignal) => Promise<Record<string, LinkResolutionLite>>;
  onTag?: (tag: string) => void;
  onToggleTask?: (line: number) => void;
  onAnchor?: (heading: string) => void;
}

const IMAGE = /\.(?:png|jpe?g|gif|webp|bmp|svg)$/i;
const resolutionCache = new Map<string, LinkResolutionLite>();

function cacheKey(vaultId: string | undefined, revision: number | undefined, target: string): string {
  return `${vaultId ?? ''}\u0000${revision ?? 0}\u0000${target}`;
}

function walkInline(items: Inline[], out: Set<string>): void {
  for (const n of items) {
    if (n.type === 'wikilink') {
      if (n.target) out.add(n.target);
    } else if (n.type === 'strong' || n.type === 'em' || n.type === 'del' || n.type === 'mark' || n.type === 'link') {
      walkInline(n.children, out);
    }
  }
}

function walkBlocks(blocks: Block[], out: Set<string>): void {
  for (const b of blocks) {
    switch (b.type) {
      case 'heading':
      case 'paragraph':
        walkInline(b.inline, out);
        break;
      case 'list':
        for (const item of b.items) { walkInline(item.inline, out); walkBlocks(item.children, out); }
        break;
      case 'quote':
      case 'callout':
        walkBlocks(b.children, out);
        break;
      case 'table':
        for (const row of b.header) walkInline(row, out);
        for (const r of b.rows) for (const cell of r) walkInline(cell, out);
        break;
      default:
        break;
    }
  }
}

/** 收集正文中所有非空双链目标（去重），用于批量向 Host 解析未保存双链。 */
export function collectWikilinkTargets(content: string): string[] {
  const out = new Set<string>();
  try {
    walkBlocks(parseMarkdown(content), out);
  } catch {
    // 解析异常时返回空，索引链接仍可用
  }
  return [...out];
}

function VaultImage({ vaultId, notePath, src, alt, width }: { vaultId?: string; notePath?: string; src: string; alt: string; width?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const candidates = vaultId && notePath ? assetCandidates(notePath, src) : [];
  const key = candidates.join('\n');

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    void (async () => {
      for (const path of key ? key.split('\n') : []) {
        try {
          const { result } = await callKb<{ base64: string; mimeType: string }>('asset.read', { path }, { vaultId });
          if (!result.mimeType.startsWith('image/')) continue;
          if (!cancelled) setUrl(`data:${result.mimeType};base64,${result.base64}`);
          return;
        } catch {
          // 试下一个候选位置
        }
      }
      if (!cancelled) setFailed(true);
    })();
    return () => { cancelled = true; };
  }, [vaultId, key]);

  if (url) return <img src={url} alt={alt} width={width} />;
  const external = /^[a-z][a-z0-9+.-]*:/i.test(src);
  return (
    <span className="kb-image-missing" title={src}>
      {external ? '未加载外部图片' : failed || !key ? '图片不可用' : '图片载入中'}：{alt || src}
    </span>
  );
}

export function MarkdownPreview({ content, links, onOpenLink, vaultId, notePath, notePaths = [], linkRevision, resolveWikilinks, onTag, onToggleTask, onAnchor }: PreviewProps) {
  const [, setCacheTick] = useState(0);
  const targets = useMemo(() => collectWikilinkTargets(content), [content]);

  const { wikiByRaw, wikiByRawLine } = useMemo(() => {
    const byRaw = new Map<string, NoteLinkRef>();
    const byRawLine = new Map<string, NoteLinkRef>();
    for (const l of links) {
      if (l.kind !== 'wikilink') continue;
      if (!byRaw.has(l.raw)) byRaw.set(l.raw, l);
      const kl = `${l.raw}\u0000${l.line}`;
      if (!byRawLine.has(kl)) byRawLine.set(kl, l);
    }
    return { wikiByRaw: byRaw, wikiByRawLine: byRawLine };
  }, [links]);

  const mdLinks = useMemo(() => links.filter((l) => l.kind === 'markdown'), [links]);

  const targetsKey = targets.join('\u0000');
  useEffect(() => {
    const missing = targets.filter((t) => !resolutionCache.has(cacheKey(vaultId, linkRevision, t)));
    if (!missing.length) return;
    if (!vaultId && !resolveWikilinks) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        for (let offset = 0; offset < missing.length && !controller.signal.aborted; offset += 200) {
          const batch = missing.slice(offset, offset + 200);
          try {
            const res = resolveWikilinks
              ? await resolveWikilinks(batch, controller.signal)
              : await callKb<Record<string, LinkResolutionLite>>('note.resolveLink', { targets: batch }, { vaultId, signal: controller.signal }).then((r) => r.result);
            if (controller.signal.aborted) return;
            for (const t of batch) {
              resolutionCache.set(cacheKey(vaultId, linkRevision, t), res[t] ?? {});
            }
            if (resolutionCache.size > 5000) resolutionCache.clear();
            setCacheTick((t) => t + 1);
          } catch {
            return;
          }
        }
      })();
    }, 40);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetsKey, vaultId, linkRevision, resolveWikilinks]);

  const renderWikilink = (link: WikilinkNode, line: number): ReactNode => {
    if (link.embed && IMAGE.test(link.target)) {
      const width = link.alias && /^\d+$/.test(link.alias) ? Number(link.alias) : undefined;
      return <VaultImage vaultId={vaultId} notePath={notePath} src={link.target} alt={link.target} width={width} />;
    }
    const label = link.alias ?? (link.target && link.heading ? `${link.target} › ${link.heading}` : link.target || link.heading || link.raw);
    if (!link.target) {
      return <button type="button" className="kb-wikilink" onClick={() => onAnchor?.(link.heading ?? '')}>{label}</button>;
    }

    const indexed =
      wikiByRawLine.get(`${link.raw}\u0000${line}`) ?? wikiByRawLine.get(`${`!${link.raw}`}\u0000${line}`)
      ?? wikiByRaw.get(link.raw) ?? wikiByRaw.get(`!${link.raw}`);
    const cached = resolutionCache.get(cacheKey(vaultId, linkRevision, link.target));
    const hasAuthoritative = Boolean(indexed || cached);
    const resolution = indexed ?? cached ?? (notePaths.length ? resolveLocal(link.target, notePaths) : {});
    const ambiguous = (resolution.ambiguousCandidates?.length ?? 0) > 1;
    const broken = !ambiguous && !resolution.resolvedPath;
    const target: NoteLinkRef = indexed ?? {
      raw: link.raw,
      kind: 'wikilink',
      target: link.target,
      heading: link.heading,
      alias: link.alias,
      line,
      resolvedPath: resolution.resolvedPath,
      ambiguousCandidates: resolution.ambiguousCandidates,
      broken,
    };
    const cls = `kb-wikilink ${hasAuthoritative && broken ? 'is-broken' : ''} ${hasAuthoritative && ambiguous ? 'is-ambiguous' : ''}`;
    return (
      <button
        type="button"
        className={cls}
        title={hasAuthoritative ? (ambiguous ? '存在多个同名笔记，点击选择' : broken ? '目标笔记不存在，点击新建' : resolution.resolvedPath) : link.target}
        onClick={() => onOpenLink(target)}
      >
        {label}
      </button>
    );
  };

  const renderLocalLink = (href: string, label: ReactNode): ReactNode => {
    const path = href.split('#')[0]!;
    if (!path.toLowerCase().endsWith('.md')) return null;
    const indexed = mdLinks.find((l) => l.target === path || safeDecode(l.target) === safeDecode(path));
    return (
      <button type="button" className={`kb-wikilink ${indexed?.broken ? 'is-broken' : ''}`} disabled={!indexed} onClick={() => indexed && onOpenLink(indexed)}>
        {label}
      </button>
    );
  };

  return (
    <Markdown
      source={content}
      className="kb-preview-content"
      renderWikilink={renderWikilink}
      renderLocalLink={renderLocalLink}
      renderImage={(src, alt, width) => <VaultImage vaultId={vaultId} notePath={notePath} src={src} alt={alt} width={width} />}
      renderCode={(language, text, index) =>
        language === 'mermaid'
          ? <MermaidBlock key={`mermaid-${index}`} source={text} />
          : <pre className="kb-code-block" data-language={language || undefined}><code>{text}</code></pre>}
      onTag={onTag}
      onToggleTask={onToggleTask}
      onAnchor={onAnchor}
    />
  );
}
