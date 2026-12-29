import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { RevisionConflictError, type HostDatabase } from '../db/transaction.ts';
import { appendOutbox } from '../db/outbox.ts';
import type { RunView } from '../modules/run/repository.ts';
import { buildChildEnvironment, endManagedStdin, spawnManagedProcess } from './process.ts';
import { readGit, registeredGitDir, SAFE_DIFF_FLAGS, worktreeArgs } from './git-safe.ts';
import { backfillSourceRoots, isInside, listLineage, managedWorktreeRoot, pinnedWorkdir, selectLineage, type LineageWorkdir } from './workdir-lineage.ts';

export class WorkdirError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

export interface WorkdirSummary {
  filesChanged: number;
  additions: number;
  deletions: number;
  untrackedFiles: number;
}

export interface PreparedWorkdir {
  runId: string;
  workspaceId: string;
  originalPath: string;
  actualPath: string;
  mode: 'worktree' | 'in_place';
  baseCommit: string | null;
  branch: string | null;
  summary: WorkdirSummary | null;
}

interface GitResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

async function git(args: string[], timeoutMs = 30000): Promise<GitResult> {
  const managed = spawnManagedProcess({ executable: 'git', args, terminateGraceMs: 2000, cleanupConfirmMs: 10000 });
  let stdout = '';
  let stderr = '';
  managed.child.stdout!.setEncoding('utf8');
  managed.child.stderr!.setEncoding('utf8');
  managed.child.stdout!.on('data', (chunk: string) => { stdout = `${stdout}${chunk}`.slice(-1048576); });
  managed.child.stderr!.on('data', (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-1048576); });
  await endManagedStdin(managed);
  let stopping: Promise<unknown> | null = null;
  const timer = setTimeout(() => { stopping = managed.stop(); }, timeoutMs);
  try {
    await managed.ready;
    const result = await managed.done;
    if (stopping) await stopping;
    if (result.error) throw result.error;
    return { stdout, stderr, code: result.code };
  } finally {
    clearTimeout(timer);
  }
}

async function gitOutput(args: string[]): Promise<string> {
  const result = await git(args);
  if (result.code !== 0) throw new WorkdirError('git_failed', `git ${args[0] ?? ''} failed: ${result.stderr.trim() || `exit ${result.code ?? 'unknown'}`}`);
  return result.stdout.trim();
}

function safeComponent(value: string): string {
  const component = value.replaceAll(/[^A-Za-z0-9._-]+/g, '-').replaceAll(/^\.+|\.+$/g, '');
  if (!component || component === '.' || component === '..') throw new WorkdirError('unsafe_workdir', 'Unable to derive a safe worktree path');
  return component;
}

function canonicalDirectory(value: string): string {
  if (!path.isAbsolute(value)) throw new WorkdirError('absolute_workdir_required', 'The working directory must be an absolute path');
  let resolved: string;
  try {
    resolved = realpathSync(value);
  } catch {
    throw new WorkdirError('workdir_not_found', `Working directory does not exist: ${value}`);
  }
  if (!statSync(resolved).isDirectory()) throw new WorkdirError('workdir_not_directory', `Working directory is not a directory: ${value}`);
  return resolved;
}

function parseNumstat(value: Buffer): WorkdirSummary {
  const summary: WorkdirSummary = { filesChanged: 0, additions: 0, deletions: 0, untrackedFiles: 0 };
  for (const entry of value.toString('utf8').split('\0')) {
    if (!entry) continue;
    const match = entry.match(/^(\d+|-)\t(\d+|-)\t[\s\S]+$/);
    if (!match) continue;
    summary.filesChanged += 1;
    if (match[1] !== '-') summary.additions += Number(match[1]);
    if (match[2] !== '-') summary.deletions += Number(match[2]);
  }
  return summary;
}

export type WorkdirDetection =
  | { mode: 'worktree' | 'in_place' }
  | { blocked: 'local_directory_required' | 'workdir_detection_failed' };

function hasGitMarker(directory: string): boolean {
  for (let current = directory; ; current = path.dirname(current)) {
    if (existsSync(path.join(current, '.git'))) return true;
    if (path.dirname(current) === current) return false;
  }
}

/**
 * Picks the mode of an `auto` Agent when a Run is created. Synchronous because Run creation happens inside a
 * SQLite transaction. Unexpected Git errors block the Run so that it never writes in place by accident.
 */
export function detectWorkdirMode(directory: string, options: { gitExecutable?: string; timeoutMs?: number } = {}): WorkdirDetection {
  let resolved: string;
  try {
    resolved = canonicalDirectory(directory);
  } catch {
    return { blocked: 'local_directory_required' };
  }
  if (!hasGitMarker(resolved)) return { mode: 'in_place' };

  const run = (args: string[]) => spawnSync(options.gitExecutable ?? 'git', ['-C', resolved, ...args], {
    encoding: 'utf8', env: buildChildEnvironment(), shell: false, timeout: options.timeoutMs ?? 5000, windowsHide: true,
  });
  const failed: WorkdirDetection = { blocked: 'workdir_detection_failed' };

  // --show-toplevel also rejects directories that are not inside a work tree, such as `.git` itself.
  const location = run(['rev-parse', '--show-toplevel', '--show-prefix']);
  if (location.error || location.status !== 0) return failed;
  const head = run(['rev-parse', '--verify', '-q', 'HEAD']);
  if (head.error || (head.status !== 0 && head.status !== 1)) return failed;
  if (head.status === 1) return { mode: 'in_place' };

  const prefix = location.stdout.split('\n')[1] ?? '';
  if (!prefix) return { mode: 'worktree' };
  const tracked = run(['rev-parse', '--verify', '-q', `HEAD:${prefix}`]);
  if (tracked.error || (tracked.status !== 0 && tracked.status !== 1)) return failed;
  return { mode: tracked.status === 0 ? 'worktree' : 'in_place' };
}

export class WorkdirService {
  private readonly host: HostDatabase;
  private readonly stateDir: string;
  private readonly allowInPlace: boolean;
  private readonly inPlaceOwners = new Map<string, string>();

  constructor(host: HostDatabase, options: { stateDir: string; allowInPlace: boolean }) {
    this.host = host;
    this.stateDir = realpathSync(options.stateDir);
    this.allowInPlace = options.allowInPlace;
    backfillSourceRoots(host.db, this.stateDir);
  }

  existing(workspaceId: string, runId: string): PreparedWorkdir | null {
    const row = this.host.db.prepare('SELECT * FROM run_workdirs WHERE workspace_id=? AND run_id=?').get(workspaceId, runId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const summary = JSON.parse(String(row.diff_summary_json)) as Partial<WorkdirSummary>;
    return {
      runId,
      workspaceId,
      originalPath: String(row.original_path),
      actualPath: String(row.actual_path),
      mode: row.mode as 'worktree' | 'in_place',
      baseCommit: row.base_commit ? String(row.base_commit) : null,
      branch: row.branch ? String(row.branch) : null,
      summary: summary.filesChanged === undefined ? null : summary as WorkdirSummary,
    };
  }

  async prepare(run: RunView, confirmation: { inPlace?: boolean } = {}): Promise<PreparedWorkdir> {
    const existing = this.existing(run.workspaceId, run.id);
    if (existing) return existing;
    if (run.triggerType === 'chat' && !run.issueId && run.triggerId && run.workdirMode === 'worktree') {
      const first = this.host.db.prepare(`SELECT rw.original_path,rw.actual_path,rw.base_commit,rw.branch,rw.source_root
        FROM run_workdirs rw JOIN runs r ON r.id=rw.run_id AND r.workspace_id=rw.workspace_id
        WHERE rw.workspace_id=? AND r.trigger_type='chat' AND r.trigger_id=? AND rw.mode='worktree'
        ORDER BY r.created_at ASC,r.id ASC,rw.rowid ASC LIMIT 1`)
        .get(run.workspaceId, run.triggerId) as { original_path: string; actual_path: string; base_commit: string | null; branch: string | null; source_root: string | null } | undefined;
      if (first) {
        if (!existsSync(first.actual_path)) {
          throw new WorkdirError('conversation_workdir_missing', `Conversation worktree no longer exists: ${first.actual_path}`, false);
        }
        const actualPath = canonicalDirectory(first.actual_path);
        const managedRoot = realpathSync(path.join(this.stateDir, 'worktrees'));
        const relative = path.relative(managedRoot, actualPath);
        if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
          throw new WorkdirError('unsafe_workdir', `Conversation worktree escapes managed root: ${actualPath}`, false);
        }
        return await this.record(run, {
          originalPath: canonicalDirectory(first.original_path),
          actualPath,
          mode: 'worktree',
          baseCommit: first.base_commit,
          branch: first.branch,
          sourceRoot: first.source_root ?? first.original_path,
          authorized: false,
        });
      }
    }
    let sourceRoot: string | null = null;
    if (run.issueId && run.workdirMode === 'worktree') {
      const pinned = run.workdirPolicy !== 'new' ? pinnedWorkdir(this.host.db, run) : null;
      if (pinned) return await this.continueWorktree(run, pinned);
      const lineage = listLineage(this.host.db, { ...run, issueId: run.issueId });
      if (lineage.length) {
        const selected = selectLineage(lineage, await this.repositoryRoot(run.workdirPath, lineage));
        if (run.workdirPolicy !== 'new' && selected.match) return await this.continueWorktree(run, selected.match);
        sourceRoot = selected.sourceRoot;
        if (!sourceRoot) throw new WorkdirError('workdir_source_unknown', 'The source repository of the previous worktree is unknown; run the Issue again');
      }
    }
    const originalPath = canonicalDirectory(sourceRoot ?? run.workdirPath);
    if (run.workdirMode === 'in_place') {
      if (!this.allowInPlace || !confirmation.inPlace) {
        throw new WorkdirError('in_place_confirmation_required', 'In-place execution requires confirmation for this Run');
      }
      const owner = this.inPlaceOwners.get(originalPath);
      if (owner && owner !== run.id) throw new WorkdirError('workdir_locked', `The directory is already used by Run ${owner}`, true);
      this.inPlaceOwners.set(originalPath, run.id);
      try {
        return await this.record(run, {
          originalPath,
          actualPath: originalPath,
          mode: 'in_place',
          baseCommit: null,
          branch: null,
          sourceRoot: originalPath,
          authorized: true,
        });
      } catch (cause) {
        this.release(run.id);
        throw cause;
      }
    }

    let root: string;
    try {
      root = await gitOutput(['-C', originalPath, 'rev-parse', '--show-toplevel']);
    } catch (cause) {
      throw new WorkdirError('git_worktree_required', `The selected directory is not a usable Git worktree; choose explicit in-place execution instead: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
    if (!root) throw new WorkdirError('git_worktree_required', 'The selected directory is not a Git worktree; choose explicit in-place execution instead');
    const canonicalRoot = canonicalDirectory(root);
    const baseCommit = await gitOutput(['-C', canonicalRoot, 'rev-parse', 'HEAD']);
    if (!/^[0-9a-f]{40}$/i.test(baseCommit)) throw new WorkdirError('git_base_commit_required', 'The Git worktree needs a committed base revision');
    const issue = run.issueId
      ? this.host.db.prepare('SELECT identifier FROM issues WHERE id=? AND workspace_id=?').get(run.issueId, run.workspaceId) as { identifier: string } | undefined
      : undefined;
    const issueComponent = safeComponent(issue?.identifier ?? 'run');
    const branch = `multica/${issueComponent}/${run.id}`;
    const target = path.join(this.stateDir, 'worktrees', safeComponent(run.workspaceId), issueComponent, safeComponent(run.id));
    const worktreeRoot = path.join(this.stateDir, 'worktrees');
    mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    const canonicalParent = realpathSync(path.dirname(target));
    if (!canonicalParent.startsWith(`${realpathSync(worktreeRoot)}${path.sep}`)) throw new WorkdirError('unsafe_workdir', 'The worktree escapes the plugin state directory');
    if (existsSync(target)) throw new WorkdirError('worktree_exists', `The Run worktree already exists: ${target}`);
    try {
      await gitOutput(['-C', canonicalRoot, 'worktree', 'add', '-b', branch, target, baseCommit]);
      return await this.record(run, {
        originalPath: canonicalRoot,
        actualPath: canonicalDirectory(target),
        mode: 'worktree',
        baseCommit,
        branch,
        sourceRoot: canonicalRoot,
        authorized: false,
      });
    } catch (cause) {
      if (existsSync(target)) {
        try {
          await git(['-C', canonicalRoot, 'worktree', 'remove', '--force', target]);
        } catch {
          // Preserve the original error; the managed path remains available for diagnosis.
        }
      }
      throw cause;
    }
  }

  /** Repository root of the requested directory. A directory that no longer exists stands for itself. */
  private async repositoryRoot(directory: string, lineage: readonly LineageWorkdir[]): Promise<string> {
    if (lineage.some((item) => item.actualPath === directory) || !existsSync(directory)) return directory;
    const result = await git(['-C', directory, 'rev-parse', '--show-toplevel']);
    return canonicalDirectory(result.code === 0 && result.stdout.trim() ? result.stdout.trim() : directory);
  }

  private async continueWorktree(run: RunView, previous: LineageWorkdir): Promise<PreparedWorkdir> {
    const lost = (detail: string) => new WorkdirError('workdir_missing', `The previous worktree ${detail}: ${previous.actualPath}`);
    if (!existsSync(previous.actualPath)) throw lost('no longer exists');
    const actualPath = canonicalDirectory(previous.actualPath);
    if (!isInside(managedWorktreeRoot(this.stateDir), actualPath)) throw lost('is outside the managed root');
    const usable = previous.sourceRoot
      ? await registeredGitDir(previous.sourceRoot, actualPath) !== null
      : (await git(['-C', actualPath, 'rev-parse', '--show-toplevel'])).stdout.trim() === actualPath;
    if (!usable) throw lost('is not a usable Git worktree');
    return await this.record(run, {
      originalPath: previous.sourceRoot ?? actualPath,
      actualPath,
      mode: 'worktree',
      baseCommit: previous.baseCommit,
      branch: previous.branch,
      sourceRoot: previous.sourceRoot,
      authorized: false,
    });
  }

  private async record(run: RunView, value: {
    originalPath: string;
    actualPath: string;
    mode: 'worktree' | 'in_place';
    baseCommit: string | null;
    branch: string | null;
    sourceRoot: string | null;
    authorized: boolean;
  }): Promise<PreparedWorkdir> {
    await this.host.write((db) => {
      const now = new Date().toISOString();
      const result = db.prepare(`UPDATE runs SET workdir_path=?,base_commit=?,branch=?,authorized_at=CASE WHEN ? THEN COALESCE(authorized_at,?) ELSE authorized_at END,
        revision=revision+1,updated_at=? WHERE id=? AND workspace_id=? AND revision=?`).run(
        value.actualPath, value.baseCommit, value.branch, value.authorized ? 1 : 0, now, now, run.id, run.workspaceId, run.revision,
      );
      if (result.changes !== 1) throw new RevisionConflictError(run.id, run.revision, null);
      db.prepare(`INSERT INTO run_workdirs (
        run_id,workspace_id,original_path,actual_path,mode,base_commit,branch,source_root,diff_summary_json,created_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,'{}',?,?)`).run(
        run.id, run.workspaceId, value.originalPath, value.actualPath, value.mode, value.baseCommit, value.branch, value.sourceRoot, now, now,
      );
      db.prepare(`INSERT INTO agent_audit (
        id,workspace_id,run_id,agent_id,member_id,action,resource_id,details_json,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?)`).run(
        crypto.randomUUID(), run.workspaceId, run.id, run.agentId, run.triggerMemberId, 'run.workdir_prepared', run.issueId,
        JSON.stringify({
          permissionMode: run.permissionMode,
          mode: value.mode,
          originalPath: value.originalPath,
          actualPath: value.actualPath,
          baseCommit: value.baseCommit,
          branch: value.branch,
        }), now,
      );
      appendOutbox(db, {
        workspaceId: run.workspaceId,
        type: 'run.workdir',
        entityId: run.id,
        entityVersion: run.revision + 1,
        occurredAt: now,
        payload: { mode: value.mode, actualPath: value.actualPath, baseCommit: value.baseCommit, branch: value.branch },
      });
    });
    return {
      runId: run.id,
      workspaceId: run.workspaceId,
      originalPath: value.originalPath,
      actualPath: value.actualPath,
      mode: value.mode,
      baseCommit: value.baseCommit,
      branch: value.branch,
      summary: null,
    };
  }

  async summarize(workspaceId: string, runId: string): Promise<WorkdirSummary> {
    const workdir = this.existing(workspaceId, runId);
    if (!workdir) throw new WorkdirError('workdir_not_registered', 'The Run worktree has not been registered');
    if (workdir.mode !== 'worktree' || !workdir.baseCommit) throw new WorkdirError('diff_requires_git', 'Diff summaries require a Git worktree with a base commit');
    const row = this.host.db.prepare('SELECT source_root FROM run_workdirs WHERE run_id=?').get(runId) as { source_root: string | null };
    const gitDir = row.source_root ? await registeredGitDir(row.source_root, workdir.actualPath) : null;
    // A replaced `.git` pointer would let the agent choose the configuration Git runs with.
    if (!gitDir) throw new WorkdirError('workdir_missing', 'The Run worktree is no longer registered in its source repository');
    const args = worktreeArgs(gitDir, workdir.actualPath);
    const diff = await readGit([...args, 'diff', ...SAFE_DIFF_FLAGS, '--numstat', '-z', workdir.baseCommit, '--']);
    if (diff.code !== 0) throw new WorkdirError('git_failed', `git diff failed: ${diff.stderr.trim()}`);
    const summary = parseNumstat(diff.stdout);
    const untracked = await readGit([...args, 'ls-files', '--others', '--exclude-standard', '-z']);
    summary.untrackedFiles = untracked.stdout.toString('utf8').split('\0').filter(Boolean).length;
    await this.host.write((db) => {
      const now = new Date().toISOString();
      db.prepare('UPDATE run_workdirs SET diff_summary_json=?,updated_at=? WHERE run_id=? AND workspace_id=?')
        .run(JSON.stringify(summary), now, runId, workspaceId);
      appendOutbox(db, {
        workspaceId,
        type: 'run.diff',
        entityId: runId,
        occurredAt: now,
        payload: {
          filesChanged: summary.filesChanged,
          additions: summary.additions,
          deletions: summary.deletions,
          untrackedFiles: summary.untrackedFiles,
        },
      });
    });
    return summary;
  }

  release(runId: string): void {
    for (const [directory, owner] of this.inPlaceOwners) {
      if (owner === runId) this.inPlaceOwners.delete(directory);
    }
  }
}
