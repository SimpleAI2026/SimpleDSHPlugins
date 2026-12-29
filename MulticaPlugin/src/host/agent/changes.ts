import { closeSync, constants, existsSync, lstatSync, openSync, readlinkSync, readSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { ChangedFile, RunChanges, RunFileDiff, WorkdirChangeSummary } from '../../shared/contracts/actions.ts';
import type { HostDatabase } from '../db/transaction.ts';
import { DomainError } from '../modules/issue/rules.ts';
import { redactText } from '../secrets.ts';
import { readGit, registeredGitDir, SAFE_DIFF_FLAGS, worktreeArgs } from './git-safe.ts';
import { isInside, managedWorktreeRoot } from './workdir-lineage.ts';

export const CHANGE_LIMITS = { files: 500, fileBytes: 256 * 1024, fileLines: 2000 };

interface WorktreeRecord {
  agentId: string;
  mode: 'worktree' | 'in_place';
  actualPath: string;
  sourceRoot: string | null;
  baseCommit: string | null;
  branch: string | null;
  summary: WorkdirChangeSummary | null;
}

interface OpenWorktree {
  root: string;
  git: string[];
  base: string;
}

interface ChangeReaderOptions {
  stateDir: string;
  loadSecrets?: (agentId: string) => Promise<Record<string, string>>;
  limits?: Partial<typeof CHANGE_LIMITS>;
}

/** Splits `-z` output, dropping the trailing terminator. A truncated last field is discarded. */
function fields(output: { stdout: Buffer; truncated: boolean }): string[] {
  const parts = output.stdout.toString('utf8').split('\0');
  if (parts.at(-1) === '' || output.truncated) parts.pop();
  return parts;
}

function parseNameStatus(parts: string[]): ChangedFile[] {
  const files: ChangedFile[] = [];
  const kinds: Record<string, ChangedFile['status']> = { A: 'added', D: 'deleted', M: 'modified', R: 'renamed', C: 'added', T: 'type_changed' };
  for (let index = 0; index + 1 < parts.length;) {
    const code = parts[index++]!;
    const renamed = code.startsWith('R') || code.startsWith('C');
    const first = parts[index++]!;
    const target = renamed ? parts[index++] : first;
    if (target === undefined) break;
    files.push({ path: target, ...(code.startsWith('R') ? { oldPath: first } : {}), status: kinds[code[0]!] ?? 'modified', additions: null, deletions: null, binary: false });
  }
  return files;
}

function parseNumstat(parts: string[]): Map<string, { additions: number | null; deletions: number | null }> {
  const counts = new Map<string, { additions: number | null; deletions: number | null }>();
  for (let index = 0; index < parts.length;) {
    const match = parts[index++]!.match(/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/);
    if (!match) continue;
    let target = match[3]!;
    if (!target) { index += 1; target = parts[index++] ?? ''; }
    counts.set(target, { additions: match[1] === '-' ? null : Number(match[1]), deletions: match[2] === '-' ? null : Number(match[2]) });
  }
  return counts;
}

/** Reads at most `limit + 1` bytes without following a symlink at the final component. */
function readHead(file: string, limit: number): Buffer {
  const handle = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const buffer = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = readSync(handle, buffer, length, buffer.length - length, null);
      if (!read) break;
      length += read;
    }
    return buffer.subarray(0, length);
  } finally {
    closeSync(handle);
  }
}

type Untracked =
  | { kind: 'text'; lines: string[]; truncated: boolean; newlineAtEnd: boolean }
  | { kind: 'symlink'; target: string }
  | { kind: 'binary' }
  | { kind: 'too_large' }
  | { kind: 'unreadable' };

export class ChangeReader {
  private readonly host: HostDatabase;
  private readonly options: ChangeReaderOptions;
  private readonly limits: typeof CHANGE_LIMITS;

  constructor(host: HostDatabase, options: ChangeReaderOptions) {
    this.host = host;
    this.options = options;
    this.limits = { ...CHANGE_LIMITS, ...options.limits };
  }

  private record(workspaceId: string, runId: string): WorktreeRecord | null {
    if (!this.host.db.prepare('SELECT 1 FROM runs WHERE workspace_id=? AND id=?').get(workspaceId, runId)) {
      throw new DomainError('run_not_found', 'Run not found');
    }
    const row = this.host.db.prepare(`SELECT r.agent_id AS agentId,rw.mode,rw.actual_path AS actualPath,rw.source_root AS sourceRoot,
      rw.base_commit AS baseCommit,rw.branch,rw.diff_summary_json AS summary
      FROM run_workdirs rw JOIN runs r ON r.id=rw.run_id WHERE rw.workspace_id=? AND rw.run_id=?`).get(workspaceId, runId) as
      (Omit<WorktreeRecord, 'summary'> & { summary: string }) | undefined;
    if (!row) return null;
    const summary = JSON.parse(row.summary) as Partial<WorkdirChangeSummary>;
    return { ...row, summary: summary.filesChanged === undefined ? null : summary as WorkdirChangeSummary };
  }

  private async open(record: WorktreeRecord): Promise<OpenWorktree | null> {
    if (!record.baseCommit || !record.sourceRoot || !existsSync(record.actualPath)) return null;
    const root = realpathSync(record.actualPath);
    if (!isInside(managedWorktreeRoot(this.options.stateDir), root)) return null;
    const gitDir = await registeredGitDir(record.sourceRoot, root);
    return gitDir ? { root, git: worktreeArgs(gitDir, root), base: record.baseCommit } : null;
  }

  private async diff(worktree: OpenWorktree, args: string[], signal?: AbortSignal, maxBytes?: number) {
    const output = await readGit(['--literal-pathspecs', ...worktree.git, 'diff', ...SAFE_DIFF_FLAGS, '-M', ...args], { signal, maxBytes });
    if (output.code !== 0 && !output.truncated) throw new DomainError('changes_unreadable', `git diff failed: ${output.stderr.trim()}`);
    return output;
  }

  private untracked(worktree: OpenWorktree, relative: string): Untracked {
    try {
      const absolute = path.join(worktree.root, relative);
      // A parent swapped for a symlink must not lead outside the worktree.
      const parent = realpathSync(path.dirname(absolute));
      if (parent !== worktree.root && !isInside(worktree.root, parent)) return { kind: 'unreadable' };
      const stat = lstatSync(absolute);
      if (stat.isSymbolicLink()) return { kind: 'symlink', target: readlinkSync(absolute) };
      if (!stat.isFile()) return { kind: 'unreadable' };
      if (stat.size > this.limits.fileBytes) return { kind: 'too_large' };
      const content = readHead(absolute, this.limits.fileBytes);
      if (content.length > this.limits.fileBytes) return { kind: 'too_large' };
      if (content.includes(0)) return { kind: 'binary' };
      const lines = content.toString('utf8').split('\n');
      const newlineAtEnd = lines.at(-1) === '';
      if (newlineAtEnd) lines.pop();
      return { kind: 'text', lines: lines.slice(0, this.limits.fileLines), truncated: lines.length > this.limits.fileLines, newlineAtEnd };
    } catch {
      return { kind: 'unreadable' };
    }
  }

  private async collect(worktree: OpenWorktree, signal?: AbortSignal) {
    const [names, numbers, others] = [
      await this.diff(worktree, ['--name-status', '-z', worktree.base, '--'], signal),
      await this.diff(worktree, ['--numstat', '-z', worktree.base, '--'], signal),
      await readGit([...worktree.git, 'ls-files', '--others', '--exclude-standard', '-z'], { signal }),
    ];
    const counts = parseNumstat(fields(numbers));
    const tracked = parseNameStatus(fields(names)).map((file) => {
      const count = counts.get(file.path);
      return { ...file, additions: count?.additions ?? null, deletions: count?.deletions ?? null, binary: Boolean(count && count.additions === null) };
    });
    const known = new Set(tracked.map((file) => file.path));
    const untracked = fields(others).filter((file) => !known.has(file))
      .map((file): ChangedFile => ({ path: file, status: 'untracked', additions: null, deletions: 0, binary: false }));
    const all = [...tracked, ...untracked].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    return { all, truncated: names.truncated || numbers.truncated || others.truncated };
  }

  async list(workspaceId: string, runId: string, signal?: AbortSignal): Promise<RunChanges> {
    const record = this.record(workspaceId, runId);
    if (!record) return { available: false, reason: 'not_prepared', summary: null };
    if (record.mode !== 'worktree') return { available: false, reason: 'in_place', summary: null };
    const worktree = await this.open(record);
    if (!worktree) return { available: false, reason: 'workdir_missing', summary: record.summary };
    const { all, truncated } = await this.collect(worktree, signal);
    const files = all.slice(0, this.limits.files).map((file) => {
      if (file.status !== 'untracked') return file;
      const content = this.untracked(worktree, file.path);
      if (content.kind === 'text') return { ...file, additions: content.truncated ? null : content.lines.length };
      return { ...file, additions: content.kind === 'symlink' ? 1 : null, binary: content.kind === 'binary' };
    });
    const listed = new Map(files.map((file) => [file.path, file]));
    const total = (key: 'additions' | 'deletions') => all.reduce((sum, file) => sum + ((listed.get(file.path) ?? file)[key] ?? 0), 0);
    return {
      available: true,
      baseCommit: worktree.base,
      branch: record.branch,
      path: worktree.root,
      files,
      omittedFiles: all.length - files.length,
      incomplete: truncated,
      totals: { files: all.length, additions: total('additions'), deletions: total('deletions') },
    };
  }

  private clip(diff: string): { diff: string; truncated: boolean } {
    const lines = diff.split('\n');
    return lines.length > this.limits.fileLines
      ? { diff: lines.slice(0, this.limits.fileLines).join('\n'), truncated: true }
      : { diff, truncated: false };
  }

  async file(workspaceId: string, runId: string, filePath: string, signal?: AbortSignal): Promise<RunFileDiff> {
    const record = this.record(workspaceId, runId);
    const worktree = record?.mode === 'worktree' ? await this.open(record) : null;
    if (!record || !worktree) throw new DomainError('changes_unavailable', 'This Run has no readable worktree');
    // Only paths Git itself reports as changed can be read.
    const entry = (await this.collect(worktree, signal)).all.find((file) => file.path === filePath);
    if (!entry) throw new DomainError('change_not_found', 'The file is not part of this Run\'s changes');
    const secrets = Object.values(await this.options.loadSecrets?.(record.agentId) ?? {});
    const result = (diff: string, extra: Partial<RunFileDiff> = {}): RunFileDiff =>
      ({ path: entry.path, diff: redactText(diff, secrets), truncated: false, binary: false, ...extra });

    if (entry.status !== 'untracked') {
      const output = await this.diff(worktree, [worktree.base, '--', ...(entry.oldPath ? [entry.oldPath] : []), entry.path], signal, this.limits.fileBytes);
      const text = output.stdout.toString('utf8');
      if (entry.binary || /^Binary files .* differ$/m.test(text)) return result('', { binary: true });
      const clipped = this.clip(text);
      return result(clipped.diff, { truncated: clipped.truncated || output.truncated });
    }
    const content = this.untracked(worktree, entry.path);
    if (content.kind === 'binary') return result('', { binary: true });
    if (content.kind === 'too_large') return result('', { truncated: true });
    if (content.kind === 'unreadable') return result('', { note: 'not_a_file' });
    const lines = content.kind === 'symlink' ? [content.target] : content.lines;
    const header = [`--- /dev/null`, `+++ b/${entry.path}`, ...(lines.length ? [`@@ -0,0 +1,${lines.length} @@`] : [])];
    return result([...header, ...lines.map((line) => `+${line}`)].join('\n'), {
      ...(content.kind === 'symlink' ? { note: 'symlink' as const } : { truncated: content.truncated }),
    });
  }
}
