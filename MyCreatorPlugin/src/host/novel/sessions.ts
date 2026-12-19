import { realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { NovelError } from './errors.ts';

interface NovelSessionBinding {
  workspaceId: string;
  path: string;
}

const unavailable = () => new NovelError('novel_session_unavailable', '当前 DSH 无法核对小说的会话与目录');
const mismatch = () => new NovelError('novel_session_mismatch', '该会话不属于此作品、已归档，或实际工作目录已改变');

/** The workspace registry accounts sessions by their original directory; the
 * working-directory projection additionally checks moves and remote execution. */
export function createNovelSessions(ctx: any) {
  function members(work: NovelSessionBinding): readonly string[] {
    const registry = ctx.get?.('workspaceRegistry');
    if (typeof registry?.get !== 'function') throw unavailable();
    const workspace = registry.get(work.workspaceId);
    if (!workspace || !Array.isArray(workspace.sessionIds)) throw unavailable();
    const archived = registry.archivedSessionIds;
    return Array.isArray(archived) && archived.length > 0
      ? workspace.sessionIds.filter((id: string) => !archived.includes(id))
      : workspace.sessionIds;
  }

  async function assert(work: NovelSessionBinding, sessionId: unknown, signal?: AbortSignal): Promise<void> {
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      throw new NovelError('novel_session_required', '请先选择此作品的 DeepSeek 会话');
    }
    signal?.throwIfAborted();
    if (!members(work).includes(sessionId)) throw mismatch();
    const wd = ctx.get?.('workingDirectory');
    // Prefer the current live Session. Cold Sessions are inspected through
    // the same DSH projection without resuming their Agent.
    const live = ctx.get?.('sessions')?.get?.(sessionId) ?? ctx.get?.('agents')?.get?.(sessionId)?.session;
    let directory: unknown;
    let executionHost: unknown;
    if (live && typeof wd?.get === 'function' && typeof wd?.host === 'function') {
      directory = wd.get(live);
      executionHost = wd.host(live);
    } else {
      const controller = ctx.get?.('sessionController');
      if (typeof controller?.projections !== 'function') throw unavailable();
      const value = await controller.projections({ sessionId }, signal ?? new AbortController().signal);
      if (value?.kind !== 'sequenced' || !value.values) throw mismatch();
      directory = value.values.workingDirectory;
      executionHost = value.values.workingDirectoryHost;
    }
    if (executionHost != null || typeof directory !== 'string' || !isAbsolute(directory)) throw mismatch();
    if (await realpath(directory).catch(() => null) !== work.path) throw mismatch();
    signal?.throwIfAborted();
  }

  async function choices(work: NovelSessionBinding, signal?: AbortSignal): Promise<string[]> {
    const offered: string[] = [];
    for (const id of members(work)) {
      try {
        await assert(work, id, signal);
        offered.push(id);
      } catch (error) {
        signal?.throwIfAborted();
        if ((error as { code?: string })?.code === 'novel_session_unavailable') throw error;
        // An old/moved/unavailable Session cannot be offered for dispatch.
      }
    }
    return offered;
  }

  async function create(work: NovelSessionBinding, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    const controller = ctx.get?.('sessionController');
    if (typeof controller?.create !== 'function') throw unavailable();
    const value = await controller.create({ workspaceId: work.workspaceId });
    const sessionId = value?.sessionId;
    if (typeof sessionId !== 'string' || !sessionId) throw unavailable();
    await assert(work, sessionId, signal);
    return sessionId;
  }

  return { assert, choices, create };
}
