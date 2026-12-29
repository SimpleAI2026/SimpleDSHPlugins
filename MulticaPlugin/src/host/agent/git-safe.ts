import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { isInside } from './workdir-lineage.ts';
import { endManagedStdin, spawnManagedProcess } from './process.ts';

/**
 * Reading a worktree an agent has written to. Git takes configuration (filters, monitors, external tools)
 * from the directory `.git` points at, so that pointer is only trusted when it is the worktree registration
 * inside the source repository, which lives outside the agent's directory.
 */

export interface GitOutput {
  stdout: Buffer;
  stderr: string;
  code: number | null;
  truncated: boolean;
}

export interface GitReadOptions {
  maxBytes?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;

/** Runs a read-only Git command, keeping the head of its output when it exceeds the limit. */
export async function readGit(args: string[], options: GitReadOptions = {}): Promise<GitOutput> {
  options.signal?.throwIfAborted();
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const managed = spawnManagedProcess({
    executable: 'git',
    args: ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args],
    env: { GIT_OPTIONAL_LOCKS: '0', GIT_PAGER: 'cat' },
    signal: options.signal,
    terminateGraceMs: 2000,
    cleanupConfirmMs: 10000,
  });
  const chunks: Buffer[] = [];
  let received = 0;
  let truncated = false;
  let stderr = '';
  managed.child.stdout!.on('data', (chunk: Buffer) => {
    if (truncated) return;
    const room = maxBytes - received;
    chunks.push(chunk.length > room ? chunk.subarray(0, room) : chunk);
    received += Math.min(chunk.length, room);
    if (chunk.length > room) {
      truncated = true;
      void managed.stop();
    }
  });
  managed.child.stderr!.setEncoding('utf8');
  managed.child.stderr!.on('data', (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-8192); });
  await endManagedStdin(managed);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; void managed.stop(); }, options.timeoutMs ?? 30000);
  try {
    await managed.ready;
    const result = await managed.done;
    options.signal?.throwIfAborted();
    if (timedOut) throw new Error('git timed out');
    if (result.error) throw result.error;
    return { stdout: Buffer.concat(chunks), stderr, code: result.code, truncated };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The Git directory of a managed worktree as registered in its source repository, or null when the worktree's
 * `.git` pointer was replaced or the registration is gone.
 */
export async function registeredGitDir(sourceRoot: string, worktree: string): Promise<string | null> {
  try {
    const common = await readGit(['-C', sourceRoot, 'rev-parse', '--git-common-dir']);
    if (common.code !== 0) return null;
    const commonDir = realpathSync(path.resolve(sourceRoot, common.stdout.toString('utf8').trim()));
    const pointer = path.join(worktree, '.git');
    if (!lstatSync(pointer).isFile()) return null;
    const match = readFileSync(pointer, 'utf8').match(/^gitdir: (.+?)\s*$/);
    if (!match) return null;
    const gitDir = realpathSync(path.resolve(worktree, match[1]!));
    if (!isInside(path.join(commonDir, 'worktrees'), gitDir)) return null;
    const back = readFileSync(path.join(gitDir, 'gitdir'), 'utf8').trim();
    return realpathSync(path.resolve(gitDir, back)) === realpathSync(pointer) ? gitDir : null;
  } catch {
    return null;
  }
}

/** Arguments that make Git read the worktree through its trusted directory. */
export function worktreeArgs(gitDir: string, worktree: string): string[] {
  return ['-C', worktree, `--git-dir=${gitDir}`, `--work-tree=${worktree}`];
}

/** Flags that keep `git diff` from running repository-configured programs and keep its headers predictable. */
export const SAFE_DIFF_FLAGS = ['--no-ext-diff', '--no-textconv', '--no-color', '--ignore-submodules=dirty', '--src-prefix=a/', '--dst-prefix=b/'];
