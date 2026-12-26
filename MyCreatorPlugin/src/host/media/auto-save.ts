import { abortableSleep, messageOf } from '../channels/request.ts';
import { PENDING_STATUSES } from './tasks.ts';

/** Consecutive upstream query failures after which a wait gives up (it never records a save failure). */
export const AUTO_SAVE_QUERY_FAILURE_LIMIT = 10;

type AutoSavePatch = Record<string, any>;

/**
 * Host-side background wait + auto-save for console-initiated media submissions.
 *
 * - A wait starts when the submission is accepted (even if the console closes right after).
 * - Polls reuse `submissions.get` → `media.getTask`, so the ledger stays the single source.
 * - A successful task is saved to the effective output directory when the switch is on.
 * - Failure is recorded on the submission only; the task status is never touched.
 * - Concurrent waits / saves for one submission are merged.
 */
export function createAutoSave({ ctx, media, submissions, isEnabled }: {
  ctx: any;
  media: any;
  submissions: any;
  isEnabled: () => boolean;
}) {
  const waits = new Map<string, AbortController>();
  let disposed = false;

  function pollMs(): number {
    const value = Number(media?.getConfig?.()?.pollIntervalMs);
    if (!Number.isFinite(value) || value <= 0) return 3000;
    return Math.min(60000, Math.max(50, value));
  }

  function eligible(entry: any): boolean {
    if (!entry?.task) return false;
    if (entry.context?.source === 'chat') return false;
    if (entry.autoSave?.status === 'saved') return false;
    if (Array.isArray(entry.saved) && entry.saved.length > 0) return false;
    if (entry.autoSave?.status === 'saving') return true;
    const status = entry.task.status;
    return PENDING_STATUSES.has(status) || status === 'succeeded';
  }

  async function saveWhenEnabled(id: string, signal: AbortSignal) {
    if (signal.aborted || !isEnabled()) return;
    const entry = submissions.entry(id);
    if (!entry?.task || entry.task.status !== 'succeeded') return;
    try {
      const result = await submissions.save(id, { signal });
      if (signal.aborted) return; // 保留 saving，重启后由 resumePending 继续
      const rows: any[] = Array.isArray(result?.saved) ? result.saved : [];
      const ok = rows.filter((row) => row && row.path && !row.error);
      const failed = rows.filter((row) => row && row.error);
      if (failed.length > 0) {
        submissions.setAutoSave(id, {
          status: 'failed', error: String(failed[0].error || '保存失败'), dir: result?.dir, files: ok, at: Date.now(),
        });
      } else if (ok.length > 0) {
        submissions.setAutoSave(id, { status: 'saved', dir: result?.dir, files: ok, at: Date.now() });
      } else {
        submissions.setAutoSave(id, { status: 'failed', error: '没有可下载的产物', at: Date.now() });
      }
    } catch (error) {
      if (signal.aborted) return;
      submissions.setAutoSave(id, { status: 'failed', error: messageOf(error), at: Date.now() });
    }
  }

  /** 终态不保存（失败/取消/开关关闭/查询超限时）退出 saving，客户端停止轮询并恢复手动按钮。 */
  function markNotSaving(id: string) {
    try {
      const entry = submissions.entry(id);
      if (entry?.autoSave?.status === 'saving') submissions.setAutoSave(id, { status: 'none', at: Date.now() });
    } catch {
      /* ignore ledger read/write errors */
    }
  }

  async function runWait(id: string, signal: AbortSignal) {
    let failures = 0;
    while (!signal.aborted) {
      let entry: any;
      try {
        entry = submissions.entry(id);
      } catch {
        return;
      }
      if (!entry?.task) return;
      const status = entry.task.status;
      if (status === 'succeeded') {
        if (isEnabled()) await saveWhenEnabled(id, signal);
        else markNotSaving(id);
        return;
      }
      if (status === 'failed' || status === 'cancelled' || status === 'canceled' || !PENDING_STATUSES.has(status)) {
        markNotSaving(id);
        return;
      }
      try {
        await abortableSleep(pollMs(), signal);
      } catch {
        return;
      }
      if (signal.aborted) return;
      try {
        const view = await submissions.get(id, { signal });
        if (signal.aborted) return;
        if (view?.queryError) failures += 1;
        else failures = 0;
      } catch {
        if (signal.aborted) return;
        failures += 1;
      }
      if (failures >= AUTO_SAVE_QUERY_FAILURE_LIMIT) {
        markNotSaving(id);
        return;
      }
    }
  }

  function start(id: string): boolean {
    if (disposed) return false;
    if (waits.has(id)) return false;
    let entry: any;
    try {
      entry = submissions.entry(id);
    } catch {
      return false;
    }
    if (!eligible(entry)) return false;
    if (entry.autoSave?.status !== 'saving' && !isEnabled()) return false;
    // 同步落账为 saving，保证 generate 与随后的轮询立刻看到并继续刷新，直到 saved / failed / none。
    if (entry.autoSave?.status !== 'saving') submissions.setAutoSave(id, { status: 'saving', at: Date.now() });
    const controller = new AbortController();
    waits.set(id, controller);
    let running: Promise<void> | null = null;
    const makeRun = () => {
      if (!running) {
        running = runWait(id, controller.signal).catch(() => undefined).finally(() => {
          if (waits.get(id) === controller) waits.delete(id);
        });
      }
      const done = running.then(() => ({ status: controller.signal.aborted ? 'killed' : 'completed' }));
      return { cancel: (_reason?: string) => controller.abort(), done };
    };
    const jobs = ctx?.get?.('jobs') ?? ctx?.jobs;
    if (jobs && typeof jobs.start === 'function') {
      try {
        jobs.start({ kind: 'mycreator-media-auto-save', label: `MyCreator 自动保存 · ${id}`, run: makeRun });
        return true;
      } catch {
        /* jobs 不可用：降级到插件内执行 */
      }
    }
    void makeRun().done;
    return true;
  }

  function resumePending() {
    if (disposed) return;
    let entries: any[] = [];
    try {
      entries = submissions.listPendingConsole() || [];
    } catch {
      return;
    }
    for (const entry of entries) {
      const id = typeof entry === 'string' ? entry : entry?.id;
      if (typeof id === 'string' && id) start(id);
    }
  }

  function dispose() {
    disposed = true;
    for (const controller of waits.values()) controller.abort();
    waits.clear();
  }

  return { start, resumePending, dispose };
}
