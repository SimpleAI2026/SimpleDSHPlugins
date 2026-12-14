import type { NormalizedChannel } from '../types.ts';
import { abortableSleep, messageOf } from '../channels/request.ts';

export const PENDING_STATUSES = new Set(['queued', 'running', 'reconciling']);

export function createMediaTasks({
  request,
  enabledChannels,
  localTasks,
  getPollIntervalMs,
  queryMinimaxVideo,
  cancelSdkTask,
}: {
  request: (channel: NormalizedChannel, path: string, opts?: any) => Promise<any>;
  enabledChannels: () => NormalizedChannel[];
  localTasks: Map<string, { task: any; channelId: string; at: number }>;
  getPollIntervalMs: () => number;
  queryMinimaxVideo?: (channel: NormalizedChannel, taskId: string, signal?: AbortSignal, options?: { model?: string; type?: 'image' | 'video' }) => Promise<any>;
  cancelSdkTask?: (channel: NormalizedChannel, taskId: string, signal?: AbortSignal) => Promise<any>;
}) {
  function localTask(id: string) {
    const hit = localTasks.get(id);
    return hit ? hit.task : undefined;
  }

  async function queryByChannel(channel: NormalizedChannel, taskId: string, signal?: AbortSignal, options: { model?: string; type?: 'image' | 'video' } = {}) {
    if (channel.driver !== 'mote' && queryMinimaxVideo) {
      return queryMinimaxVideo(channel, taskId, signal, options);
    }
    return request(channel, `/media/v1/tasks/${encodeURIComponent(taskId)}`, { signal });
  }

  async function getTask(id: string, channelId?: string, signal?: AbortSignal, options: { model?: string; type?: 'image' | 'video' } = {}) {
    signal?.throwIfAborted();
    if (typeof id !== 'string' || id.trim() === '') throw new Error('task id is required');
    const local = localTask(id.trim());
    // 本地登记只用于版本判定与终态快照；进行中的视频任务必须回源查询
    if (local && !PENDING_STATUSES.has(local.status)) return local;
    const taskId = id.trim();
    const candidates = enabledChannels().filter((channel) => !channelId || channel.id === channelId);
    if (candidates.length === 0) throw new Error('未配置可用的 MiniMax 或媒体任务查询渠道');
    let lastError: unknown = null;
    for (const channel of candidates) {
      try {
        return await queryByChannel(channel, taskId, signal, options);
      } catch (error) {
        signal?.throwIfAborted();
        lastError = error;
      }
    }
    throw (lastError instanceof Error ? lastError : new Error('task not found'));
  }

  async function getTasks(ids: unknown[], signal?: AbortSignal) {
    const list = Array.isArray(ids) ? ids.slice(0, 50) : [];
    const results: Array<{ id: unknown; task?: any; error?: string }> = [];
    for (const id of list) {
      signal?.throwIfAborted();
      try {
        results.push({ id, task: await getTask(String(id), undefined, signal) });
      } catch (error) {
        signal?.throwIfAborted();
        results.push({ id, error: messageOf(error) });
      }
    }
    return results;
  }

  async function cancelTask(id: string, channelId?: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (typeof id !== 'string' || id.trim() === '') throw new Error('task id is required');
    const local = localTask(id.trim());
    if (local && !PENDING_STATUSES.has(local.status)) throw new Error('同步生成结果不支持取消');
    const taskId = id.trim();
    const candidates = enabledChannels().filter((channel) => (channel.driver === 'mote' || channel.driver === 'metaso') && (!channelId || channel.id === channelId));
    if (candidates.length === 0) {
      throw new Error('当前渠道不支持远端取消任务，可中断本地等待或前往控制台查看');
    }
    let lastError: unknown = null;
    for (const channel of candidates) {
      try {
        if (channel.driver !== 'mote' && cancelSdkTask) return await cancelSdkTask(channel, taskId, signal);
        return await request(channel, `/media/v1/tasks/${encodeURIComponent(taskId)}/cancel`, { method: 'POST', signal });
      } catch (error) {
        signal?.throwIfAborted();
        lastError = error;
      }
    }
    throw (lastError instanceof Error ? lastError : new Error('task not found'));
  }

  async function settle(task: any, waitSeconds: number, channel?: NormalizedChannel, signal?: AbortSignal) {
    if (!task || typeof task.id !== 'string') return task;
    if (!PENDING_STATUSES.has(task.status)) return task;
    const budgetMs = Math.max(0, waitSeconds) * 1000;
    if (budgetMs === 0) return task;
    const deadline = Date.now() + budgetMs;
    let current = task;
    let queryError: { message: string; code?: string; at: number; failures: number } | null = null;
    let failures = 0;
    while (PENDING_STATUSES.has(current.status) && Date.now() < deadline) {
      await abortableSleep(Math.min(getPollIntervalMs(), Math.max(0, deadline - Date.now())), signal);
      try {
        current = channel
          ? await queryByChannel(channel, task.id, signal, { model: task.model, type: task.type })
          : await getTask(task.id, undefined, signal);
        failures = 0;
        queryError = null;
      } catch (error) {
        signal?.throwIfAborted();
        // 查询异常不再静默吞掉：带回可读原因，界面才能给出「查询失败，可重试」（A2）
        failures += 1;
        queryError = {
          message: messageOf(error),
          code: (error as any)?.code,
          at: Date.now(),
          failures,
        };
        break;
      }
    }
    return queryError ? { ...current, queryError } : current;
  }

  return { localTask, getTask, getTasks, cancelTask, settle };
}
