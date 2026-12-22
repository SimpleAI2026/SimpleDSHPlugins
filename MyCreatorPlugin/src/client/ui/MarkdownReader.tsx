import type { ReactNode } from 'react';
import { closesMarkdownFence, markdownInlineTokens, openingMarkdownFence, stripMarkdownComments } from './markdown.ts';

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const token of markdownInlineTokens(text)) {
    if (token.start > last) parts.push(text.slice(last, token.start));
    if (token.kind === 'strong') parts.push(<strong key={key++}>{token.text}</strong>);
    else if (token.kind === 'code') parts.push(<code key={key++}>{token.text}</code>);
    else parts.push(<em key={key++}>{token.text}</em>);
    last = token.end;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function MarkdownReader({ content, commentsFiltered = false }: { content: string; commentsFiltered?: boolean }) {
  const lines = (commentsFiltered ? content : stripMarkdownComments(content)).split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let codeLines: string[] | null = null;
  let fence: ReturnType<typeof openingMarkdownFence> = null;
  let key = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={key++}>
        {listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
      </ul>,
    );
    listItems = [];
  };

  const flushCode = () => {
    if (codeLines === null) return;
    blocks.push(
      <pre key={key++} className="mc-markdown-code" data-language={fence?.language || undefined}>
        <code>{codeLines.join('\n')}</code>
      </pre>,
    );
    codeLines = null;
    fence = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (fence && codeLines !== null) {
      if (closesMarkdownFence(rawLine, fence)) flushCode();
      else codeLines.push(rawLine);
      continue;
    }
    if ((fence = openingMarkdownFence(rawLine))) {
      flushList();
      codeLines = [];
      continue;
    }
    if (!trimmed) {
      flushList();
      continue;
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushList();
      blocks.push(<hr key={key++} />);
      continue;
    }
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      flushList();
      const level = hMatch[1]!.length;
      const body = renderInline(hMatch[2]!);
      if (level === 1) blocks.push(<h1 key={key++}>{body}</h1>);
      else if (level === 2) blocks.push(<h2 key={key++}>{body}</h2>);
      else blocks.push(<h3 key={key++}>{body}</h3>);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      flushList();
      blocks.push(<blockquote key={key++}>{renderInline(trimmed.slice(2))}</blockquote>);
      continue;
    }
    const liMatch = /^[-*+]\s+(.+)$/.exec(trimmed) || /^\d+\.\s+(.+)$/.exec(trimmed);
    if (liMatch) {
      listItems.push(liMatch[1]!);
      continue;
    }
    flushList();
    blocks.push(<p key={key++}>{renderInline(trimmed)}</p>);
  }
  if (codeLines !== null) flushCode();
  else flushList();

  return <article className="mc-novel-reader">{blocks}</article>;
}
