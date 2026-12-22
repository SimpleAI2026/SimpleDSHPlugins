interface MarkdownFence { marker: string; width: number; language: string }

export function openingMarkdownFence(line: string): MarkdownFence | null {
  const match = /^\s*(`{3,}|~{3,})\s*(.*?)\s*$/.exec(line);
  if (!match || (match[1]![0] === '`' && match[2]!.includes('`'))) return null;
  return { marker: match[1]![0]!, width: match[1]!.length, language: match[2]! };
}

export function closesMarkdownFence(line: string, fence: MarkdownFence): boolean {
  const marker = line.trim();
  return marker.length >= fence.width && [...marker].every((char) => char === fence.marker);
}

function isEscaped(line: string, start: number): boolean {
  let cursor = start;
  while (cursor > 0 && line[cursor - 1] === '\\') cursor--;
  return (start - cursor) % 2 === 1;
}

function* inlineCodeRanges(line: string) {
  const ticks = Array.from(line.matchAll(/`+/g));
  const nextRun = new Map<number, number>();
  const closingIndices = new Map<number, number>();
  for (let i = ticks.length - 1; i >= 0; i--) {
    const width = ticks[i]![0].length;
    const close = nextRun.get(width);
    if (close !== undefined) closingIndices.set(i, close);
    nextRun.set(width, i);
  }
  for (let i = 0; i < ticks.length; i++) {
    const start = ticks[i]!.index;
    const close = closingIndices.get(i);
    if (close === undefined || isEscaped(line, start)) continue;
    const closing = ticks[close]!;
    const end = closing.index + closing[0].length;
    yield { start, end, text: line.slice(start + ticks[i]![0].length, closing.index), kind: 'code' as const };
  }
}

/** Rendering and pagination use the same inline ranges, so a page break cannot split a code span. */
export function* markdownInlineTokens(line: string) {
  function* emphasis(start: number, end: number) {
    for (const match of line.slice(start, end).matchAll(/\*\*[^*]+\*\*|\*[^*]+\*/g)) {
      const width = match[0].startsWith('**') ? 2 : 1;
      yield { start: start + match.index, end: start + match.index + match[0].length,
        text: match[0].slice(width, -width), kind: width === 2 ? 'strong' as const : 'em' as const };
    }
  }
  let offset = 0;
  for (const code of inlineCodeRanges(line)) {
    if (code.start < offset) continue;
    yield* emphasis(offset, code.start);
    yield code;
    offset = code.end;
  }
  yield* emphasis(offset, line.length);
}

/** Strip reader-only comments without treating raw HTML as markup or altering the edit buffer. */
export function stripMarkdownComments(source: string): string {
  if (!source.includes('<!--')) return source;
  const result: string[] = [];
  let inComment = false;
  let fence: MarkdownFence | null = null;
  for (const [raw] of source.matchAll(/[^\n]*\n|[^\n]+$/g)) {
    if (fence) {
      if (closesMarkdownFence(raw, fence)) fence = null;
      result.push(raw);
      continue;
    }
    if (!inComment && (fence = openingMarkdownFence(raw))) {
      result.push(raw);
      continue;
    }
    const line = raw.replace(/\r?\n$/, '');
    const eol = raw.slice(line.length);
    let removed = inComment;
    let visible = '';
    let offset = 0;
    const candidates = inlineCodeRanges(line);
    let code = candidates.next().value;
    let comment = line.indexOf('<!--');
    while (offset < line.length) {
      if (inComment) {
        const end = line.indexOf('-->', offset);
        if (end < 0) break;
        offset = end + 3;
        inComment = false;
        continue;
      }
      while (code && code.start < offset) code = candidates.next().value;
      if (comment !== -1 && comment < offset) comment = line.indexOf('<!--', offset);
      if (code && (comment < 0 || code.start < comment)) {
        visible += line.slice(offset, code.end);
        offset = code.end;
      } else if (comment >= 0 && !isEscaped(line, comment)) {
        visible += line.slice(offset, comment);
        offset = comment + 4;
        inComment = true;
        removed = true;
      } else if (comment >= 0) {
        visible += line.slice(offset, comment + 4);
        offset = comment + 4;
      } else {
        visible += line.slice(offset);
        offset = line.length;
      }
    }
    if (!removed || visible.trim()) result.push(visible + eol);
  }
  return result.join('');
}
