import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { lstat, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { ManagedWorkdir, WorkdirState } from '../../shared/contracts/actions.ts';
import type { HostDatabase } from '../db/transaction.ts';
import { appendOutbox } from '../db/outbox.ts';
import { DomainError } from '../modules/issue/rules.ts';
import { mapRun, type RunRow, type RunView } from '../modules/run/repository.ts';
import { readGit, registeredGitDir, worktreeArgs } from './git-safe.ts';
import { LocalProcessInspector, type ProcessInspector } from './process-inspector.ts';
import { isInside, managedWorktreeRoot } from './workdir-lineage.ts';

const SIZE_TIMEOUT_MS = 5000;
const INDEX_LIMIT = 32 * 1024 * 1024;

function hasEntries(directory: string): boolean {
  try {
    return readdirSync(directory).length > 0;
  } catch {
    return false;
  }
}

interface InventoryOptions {
  stateDir: string;
  processInspector?: ProcessInspector;
  /** Budget for measuring all directories of one listing; sizes not measured in time are null. */
  sizeTimeoutMs?: number;
}

interface WorktreeRow {
  path: string;
  sourceRoot: string | null;
  baseCommit: string | null;
  branch: string | null;
  runId: string;
  issueIdentifier: string | null;
  issueTitle: string | null;
  agentName: string | null;
  lastUsedAt: string;
}

async function directorySize(root: string, deadline: number, signal?: AbortSignal): Promise<number | null> {
  let total = 0;
  const pending = [root];
  while (pending.length) {
    signal?.throwIfAborted();
    if (Date.now() >= deadline) return null;
    const current = pending.pop()!;
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const target = path.join(current, entry.name);
      if (entry.isDirectory()) pending.push(target);
      else try { total += (await lstat(target)).size; } catch { /* removed while measuring */ }
    }
  }
  return total;
}

/** The plugin-managed worktrees of a workspace, and their removal. */
export class WorkdirInventory {
  private readonly host: HostDatabase;
  private readonly options: InventoryOptions;
  private readonly inspector: ProcessInspector;

  constructor(host: HostDatabase, options: InventoryOptions) {
    this.host = host;
    this.options = options;
    this.inspector = options.processInspector ?? new LocalProcessInspector();
  }

  /** One record per directory, described by the latest Run that used it. */
  private records(workspaceId: string): WorktreeRow[] {
    const rows = this.host.db.prepare(`SELECT rw.actual_path AS path,rw.source_root AS sourceRoot,rw.base_commit AS baseCommit,rw.branch,rw.run_id AS runId,
        i.identifier AS issueIdentifier,i.title AS issueTitle,a.name AS agentName,COALESCE(r.completed_at,r.updated_at) AS lastUsedAt
      FROM run_workdirs rw JOIN runs r ON r.id=rw.run_id AND r.workspace_id=rw.workspace_id
      LEFT JOIN issues i ON i.id=r.issue_id LEFT JOIN agents a ON a.id=r.agent_id
      WHERE rw.workspace_id=? AND rw.mode='worktree' ORDER BY r.created_at DESC,r.id DESC`).all(workspaceId) as unknown as WorktreeRow[];
    const unique = new Map<string, WorktreeRow>();
    for (const row of rows) {
      const known = unique.get(row.path);
      if (!known) unique.set(row.path, row);
      else if (row.lastUsedAt > known.lastUsedAt) known.lastUsedAt = row.lastUsedAt;
    }
    return [...unique.values()];
  }

  /** Active Runs that are using the directory or would continue it. */
  private activeUsers(workspaceId: string, directory: string): string[] {
    return (this.host.db.prepare(`SELECT DISTINCT active.id FROM runs active
      JOIN run_workdirs rw ON rw.workspace_id=active.workspace_id AND rw.actual_path=?
      JOIN runs used ON used.id=rw.run_id
      WHERE active.workspace_id=? AND active.status IN ('queued','dispatched','running') AND (
        active.id=used.id
        OR (active.issue_id=used.issue_id AND active.agent_id=used.agent_id AND active.workdir_mode='worktree' AND active.workdir_policy<>'new')
        OR (active.trigger_type='chat' AND used.trigger_type='chat' AND active.trigger_id=used.trigger_id)
      ) ORDER BY active.created_at,active.id`).all(directory, workspaceId) as Array<{ id: string }>).map((row) => row.id);
  }

  private async unverifiedProcess(workspaceId: string, directory: string): Promise<boolean> {
    const rows = this.host.db.prepare(`SELECT r.* FROM runs r JOIN run_workdirs rw ON rw.run_id=r.id AND rw.workspace_id=r.workspace_id
      WHERE r.workspace_id=? AND rw.actual_path=? AND r.process_cleanup_confirmed=0 AND r.pid IS NOT NULL`).all(workspaceId, directory) as unknown as RunRow[];
    for (const run of rows.map(mapRun) as RunView[]) if ((await this.inspector.inspect(run)).state !== 'dead') return true;
    return false;
  }

  /** The directory itself, only when it is a real directory inside the managed root. */
  private managed(directory: string): boolean {
    try {
      return lstatSync(directory).isDirectory() && realpathSync(directory) === directory && isInside(managedWorktreeRoot(this.options.stateDir), directory);
    } catch {
      return false;
    }
  }

  private async state(record: WorktreeRow, signal?: AbortSignal): Promise<WorkdirState> {
    const gitDir = record.sourceRoot ? await registeredGitDir(record.sourceRoot, record.path) : null;
    if (!gitDir) return 'unknown';
    const args = worktreeArgs(gitDir, record.path);
    const status = await readGit([...args, 'status', '--porcelain', '-z', '--untracked-files=normal', '--ignore-submodules=dirty'], { signal, maxBytes: 64 * 1024 });
    if (status.code !== 0 && !status.truncated) return 'unknown';
    if (status.stdout.length > 0) return 'dirty';
    if (await this.hidesWork(args, gitDir, record.path, signal)) return 'unknown';
    // Commits made on a detached HEAD are reachable only through this worktree.
    const branch = await readGit([...args, 'symbolic-ref', '-q', 'HEAD'], { signal });
    if (branch.code === 0) return 'clean';
    const head = await readGit([...args, 'rev-parse', 'HEAD'], { signal });
    return head.stdout.toString('utf8').trim() === record.baseCommit ? 'clean' : 'dirty';
  }

  /**
   * Work that `status` leaves out: a submodule's own files and commits (its repository lives inside this
   * worktree's registration and would be deleted with it), and paths Git was told not to look at.
   */
  private async hidesWork(args: string[], gitDir: string, directory: string, signal?: AbortSignal): Promise<boolean> {
    if (hasEntries(path.join(gitDir, 'modules'))) return true;
    const index = await readGit([...args, 'ls-files', '-z', '-v', '--stage'], { signal, maxBytes: INDEX_LIMIT });
    if (index.code !== 0 || index.truncated) return true;
    return index.stdout.toString('utf8').split('\0').some((entry) => {
      if (!entry) return false;
      const [tag = '', mode] = entry.split(' ', 2);
      // Lower case is "assume unchanged", S is "skip worktree".
      if (tag === 'S' || tag !== tag.toUpperCase()) return true;
      return mode === '160000' && hasEntries(path.join(directory, entry.slice(entry.indexOf('\t') + 1)));
    });
  }

  async list(workspaceId: string, signal?: AbortSignal): Promise<{ items: ManagedWorkdir[] }> {
    signal?.throwIfAborted();
    const deadline = Date.now() + (this.options.sizeTimeoutMs ?? SIZE_TIMEOUT_MS);
    const items: ManagedWorkdir[] = [];
    for (const record of this.records(workspaceId)) {
      if (!this.managed(record.path)) continue;
      items.push({
        path: record.path,
        branch: record.branch,
        issueIdentifier: record.issueIdentifier,
        issueTitle: record.issueTitle,
        agentName: record.agentName,
        lastUsedAt: record.lastUsedAt,
        state: await this.state(record, signal),
        sizeBytes: await directorySize(record.path, deadline, signal),
        inUseBy: this.activeUsers(workspaceId, record.path),
      });
    }
    return { items: items.sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt)) };
  }

  /** The registration of exactly this worktree, found without trusting anything inside it. */
  private async registration(sourceRoot: string, directory: string): Promise<string | null> {
    try {
      const common = await readGit(['-C', sourceRoot, 'rev-parse', '--git-common-dir']);
      if (common.code !== 0) return null;
      const registrations = path.join(path.resolve(sourceRoot, common.stdout.toString('utf8').trim()), 'worktrees');
      if (!existsSync(registrations)) return null;
      const pointer = path.join(directory, '.git');
      for (const name of readdirSync(registrations)) {
        const file = path.join(registrations, name, 'gitdir');
        if (existsSync(file) && path.resolve(registrations, name, readFileSync(file, 'utf8').trim()) === pointer) return path.join(registrations, name);
      }
    } catch { /* the source repository is gone */ }
    return null;
  }

  /** Deletes a managed worktree. Its branch and Run records stay. */
  async remove(workspaceId: string, input: { path: string; discardChanges?: boolean }): Promise<{ removed: true }> {
    const record = this.records(workspaceId).find((item) => item.path === input.path);
    if (!record || !this.managed(record.path)) throw new DomainError('workdir_not_managed', 'This is not a managed worktree of the workspace');
    const assertIdle = () => {
      const users = this.activeUsers(workspaceId, record.path);
      if (users.length) throw new DomainError('workdir_in_use', `The worktree is used by Run ${users.join(', ')}`);
    };
    assertIdle();
    if (!input.discardChanges && await this.state(record) !== 'clean') throw new DomainError('workdir_dirty', 'The worktree has uncommitted changes, or they cannot be ruled out');
    const registration = record.sourceRoot ? await this.registration(record.sourceRoot, record.path) : null;
    if (await this.unverifiedProcess(workspaceId, record.path)) throw new DomainError('process_cleanup_unconfirmed', 'A process that used this worktree is not confirmed stopped');
    // The directory leaves its path inside one transaction with nothing awaited, so no claim, here or in
    // another instance, can slip in after the last check. Deleting it then does not block the Host.
    const doomed = `${record.path}.removing-${randomUUID().slice(0, 8)}`;
    await this.host.write(() => {
      assertIdle();
      if (!this.managed(record.path)) throw new DomainError('workdir_not_managed', 'The worktree changed while it was being removed');
      renameSync(record.path, doomed);
    });
    try {
      await rm(doomed, { recursive: true, force: true });
    } catch (cause) {
      // Listed again under its own path, so the removal can be retried.
      renameSync(doomed, record.path);
      throw cause;
    }
    if (registration) rmSync(registration, { recursive: true, force: true });
    await this.host.write((db) => {
      appendOutbox(db, { workspaceId, type: 'run.workdir', entityId: record.runId, payload: { removed: record.path } });
    });
    return { removed: true };
  }
}
