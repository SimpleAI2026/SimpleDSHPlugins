export type DiffLineKind = 'add' | 'del' | 'context' | 'hunk' | 'meta';

export interface DiffLine {
  kind: DiffLineKind;
  oldNo: number | null;
  newNo: number | null;
  text: string;
}

/** Lines Git prints before the first hunk that say something the file list does not. */
const HEADER_NOTES = /^(rename |copy |old mode |new mode |new file mode |deleted file mode |similarity |Binary files )/;

/** Turns one file's unified diff into rows with their old and new line numbers. */
export function parseUnifiedDiff(diff: string): DiffLine[] {
  const lines: DiffLine[] = [];
  const source = diff.split('\n');
  if (source.at(-1) === '') source.pop();
  let inHunk = false;
  let oldNo = 0;
  let newNo = 0;
  for (const raw of source) {
    const hunk = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      inHunk = true;
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      lines.push({ kind: 'hunk', oldNo: null, newNo: null, text: raw });
    } else if (raw.startsWith('diff --git ')) {
      inHunk = false;
    } else if (!inHunk) {
      if (HEADER_NOTES.test(raw)) lines.push({ kind: 'meta', oldNo: null, newNo: null, text: raw });
    } else if (raw.startsWith('+')) {
      lines.push({ kind: 'add', oldNo: null, newNo: newNo++, text: raw.slice(1) });
    } else if (raw.startsWith('-')) {
      lines.push({ kind: 'del', oldNo: oldNo++, newNo: null, text: raw.slice(1) });
    } else if (raw.startsWith('\\')) {
      lines.push({ kind: 'meta', oldNo: null, newNo: null, text: raw.slice(2) });
    } else {
      lines.push({ kind: 'context', oldNo: oldNo++, newNo: newNo++, text: raw.slice(1) });
    }
  }
  return lines;
}

/** Where a note on this row is anchored: removed lines keep their old number. */
export function noteAnchor(line: DiffLine): { line: number; side: 'old' | 'new' } | null {
  if (line.kind === 'del' && line.oldNo !== null) return { line: line.oldNo, side: 'old' };
  if ((line.kind === 'add' || line.kind === 'context') && line.newNo !== null) return { line: line.newNo, side: 'new' };
  return null;
}
