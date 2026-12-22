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
  let listStart: number | null = null;
  let tableRows: string[] = [];
  let codeLines: string[] | null = null;
  let fence: ReturnType<typeof openingMarkdownFence> = null;
  let key = 0;

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const rows = tableRows.map((row) => row.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|')));
    tableRows = [];
    // Only a header followed by a divider row is a table; other piped lines stay prose.
    if (rows.length < 2 || !rows[1]!.every((cell) => /^:?-+:?$/.test(cell))) {
      for (const row of rows) blocks.push(<p key={key++}>{renderInline(`| ${row.join(' | ')} |`)}</p>);
      return;
    }
    blocks.push(
      <table key={key++}>
        <thead><tr>{rows[0]!.map((cell, idx) => <th key={idx}>{renderInline(cell)}</th>)}</tr></thead>
        <tbody>{rows.slice(2).map((row, r) => <tr key={r}>{row.map((cell, idx) => <td key={idx}>{renderInline(cell)}</td>)}</tr>)}</tbody>
      </table>,
    );
  };

  const flushList = () => {
    flushTable();
    if (listItems.length === 0) return;
    const items = listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>);
    blocks.push(listStart === null
      ? <ul key={key++}>{items}</ul>
      : <ol key={key++} start={listStart === 1 ? undefined : listStart}>{items}</ol>);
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
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 1) {
      if (tableRows.length === 0) flushList();
      tableRows.push(trimmed);
      continue;
    }
    flushTable();
    const hMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (hMatch) {
      flushList();
      const level = hMatch[1]!.length;
      const body = renderInline(hMatch[2]!);
      const Heading = `h${level}` as 'h1';
      blocks.push(<Heading key={key++}>{body}</Heading>);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      flushList();
      blocks.push(<blockquote key={key++}>{renderInline(trimmed.slice(2))}</blockquote>);
      continue;
    }
    const bullet = /^[-*+]\s+(.+)$/.exec(trimmed);
    const numbered = bullet ? null : /^(\d+)\.\s+(.+)$/.exec(trimmed);
    if (bullet || numbered) {
      const start = numbered ? Number(numbered[1]) : null;
      if (listItems.length > 0 && (start === null) !== (listStart === null)) flushList();
      if (listItems.length === 0) listStart = start;
      listItems.push(bullet ? bullet[1]! : numbered![2]!);
      continue;
    }
    flushList();
    blocks.push(<p key={key++}>{renderInline(trimmed)}</p>);
  }
  if (codeLines !== null) flushCode();
  else flushList();

  return <article className="mc-novel-reader">{blocks}</article>;
}
