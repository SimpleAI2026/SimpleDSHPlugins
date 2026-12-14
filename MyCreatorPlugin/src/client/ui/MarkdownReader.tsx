import type { ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={key++}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    last = regex.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function MarkdownReader({ content }: { content: string }) {
  const lines = String(content || '').split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let codeLines: string[] | null = null;
  let codeLanguage = '';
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
      <pre key={key++} className="mc-markdown-code" data-language={codeLanguage || undefined}>
        <code>{codeLines.join('\n')}</code>
      </pre>,
    );
    codeLines = null;
    codeLanguage = '';
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      if (codeLines !== null) flushCode();
      else {
        flushList();
        codeLanguage = trimmed.slice(3).trim();
        codeLines = [];
      }
      continue;
    }
    if (codeLines !== null) {
      codeLines.push(rawLine);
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
