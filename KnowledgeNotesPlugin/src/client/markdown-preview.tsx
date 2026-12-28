import React from 'react';
import type { NoteLinkRef } from '../shared/contracts.ts';

interface PreviewProps {
  content: string;
  links: NoteLinkRef[];
  onOpenLink: (link: NoteLinkRef) => void;
}

function renderInline(line: string, lineNum: number, links: NoteLinkRef[], onOpenLink: (link: NoteLinkRef) => void): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Tokenize wikilinks [[...]], inline code `...`, bold **...**, markdown links [text](url)
  const tokenRe = /(`[^`]+`)|(\[\[[^\]]+\]\])|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let keyIdx = 0;

  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > lastIndex) {
      nodes.push(line.slice(lastIndex, m.index));
    }
    if (m[1]) {
      nodes.push(<code key={keyIdx++} className="kb-inline-code">{m[1].slice(1, -1)}</code>);
    } else if (m[2]) {
      const raw = m[2];
      const matched = links.find((l) => l.kind === 'wikilink' && l.raw === raw && l.line === lineNum)
        ?? links.find((l) => l.kind === 'wikilink' && l.raw === raw);
      const inner = raw.slice(2, -2);
      const [targetPart, alias] = inner.split('|');
      const label = alias?.trim() || targetPart?.trim() || raw;
      const isBroken = matched ? matched.broken : false;
      const isAmbiguous = Boolean(matched?.ambiguousCandidates && matched.ambiguousCandidates.length > 1);
      nodes.push(
        <button
          key={keyIdx++}
          type="button"
          className={`kb-wikilink ${isBroken ? 'is-broken' : ''} ${isAmbiguous ? 'is-ambiguous' : ''}`}
          title={isAmbiguous ? '存在多个同名笔记，点击选择' : isBroken ? '目标笔记不存在，点击新建' : matched?.resolvedPath ?? label}
          onClick={() => {
            if (matched) {
              onOpenLink(matched);
            } else {
              onOpenLink({
                raw,
                kind: 'wikilink',
                target: (targetPart ?? '').split('#')[0]!.trim(),
                heading: (targetPart ?? '').split('#')[1]?.trim(),
                alias: alias?.trim(),
                line: lineNum,
                broken: true,
              });
            }
          }}
        >
          {label}
        </button>,
      );
    } else if (m[3]) {
      const label = m[4]!;
      const href = m[5]!;
      if (/^(?:https?:|mailto:)/i.test(href)) {
        nodes.push(
          <a key={keyIdx++} href={href} target="_blank" rel="noopener noreferrer" className="kb-ext-link">
            {label}
          </a>,
        );
      } else if (href.toLowerCase().endsWith('.md') || href.includes('.md#')) {
        const matched = links.find((l) => l.kind === 'markdown' && l.target === href.split('#')[0]);
        nodes.push(
          <button
            key={keyIdx++}
            type="button"
            className={`kb-wikilink ${matched?.broken ? 'is-broken' : ''}`}
            onClick={() => matched && onOpenLink(matched)}
          >
            {label}
          </button>,
        );
      } else {
        // Reject javascript:, data:, file:, etc. — render as safe text
        nodes.push(<span key={keyIdx++} className="kb-safe-text">{label}</span>);
      }
    } else if (m[6]) {
      nodes.push(<strong key={keyIdx++}>{m[6].slice(2, -2)}</strong>);
    }
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownPreview({ content, links, onOpenLink }: PreviewProps) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trimStart();

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const fence = trimmed.slice(0, 3);
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.trimStart().startsWith(fence)) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre key={`code-${i}`} className="kb-code-block">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const Tag = (`h${level}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      blocks.push(<Tag key={`h-${i}`} className="kb-heading">{renderInline(headingMatch[2]!, i + 1, links, onOpenLink)}</Tag>);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      blocks.push(
        <blockquote key={`bq-${i}`} className="kb-blockquote">
          {renderInline(trimmed.slice(2), i + 1, links, onOpenLink)}
        </blockquote>,
      );
      i += 1;
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]!)) {
        const text = lines[i]!.replace(/^\s*[-*+]\s+/, '');
        items.push(<li key={`li-${i}`}>{renderInline(text, i + 1, links, onOpenLink)}</li>);
        i += 1;
      }
      blocks.push(<ul key={`ul-${i}`} className="kb-list">{items}</ul>);
      continue;
    }

    if (trimmed === '') {
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="kb-paragraph">
        {renderInline(line, i + 1, links, onOpenLink)}
      </p>,
    );
    i += 1;
  }

  return <div className="kb-preview-content">{blocks}</div>;
}
