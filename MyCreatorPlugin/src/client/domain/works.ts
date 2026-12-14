export const PENDING_STATES = new Set(['prepared', 'submitting', 'queued', 'running', 'reconciling', 'submission_unknown']);
export const WORK_CARD_WIDTH = 260;
export const WORK_CARD_GAP = 14;

export function waterfallColumnCount(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 4;
  return Math.max(1, Math.min(4, Math.floor((width + WORK_CARD_GAP) / (WORK_CARD_WIDTH + WORK_CARD_GAP))));
}

export function waterfallWidth(columns: number): number {
  const count = Math.max(1, Math.min(4, Math.floor(columns)));
  return count * WORK_CARD_WIDTH + (count - 1) * WORK_CARD_GAP;
}

export function normalizeWorkStatus(status: unknown): string {
  const value = String(status || '').trim().toLowerCase();
  if (['accepted', 'pending', 'waiting', 'preparing', 'queueing', 'queued'].includes(value)) return 'queued';
  if (value === 'processing') return 'running';
  return value;
}

export function newId(prefix = 'mc'): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function isPending(item: any): boolean {
  if (!item) return false;
  return PENDING_STATES.has(normalizeWorkStatus(item.status)) && !item.recoveryRequired;
}

export function primaryMedia(item: any): { url: string; source?: string; video: boolean } | null {
  const list = Array.isArray(item?.artifacts) ? item.artifacts : [];
  // 封面只取 available 产物，不回退到过期或不可用链接（A8）
  const first = list.find((a: any) => a && a.state === 'available' && a.url);
  if (!first || !first.url) return null;
  const video = first.kind === 'video' || String(first.mimeType || '').startsWith('video/');
  return { url: first.url, source: first.url, video };
}

export function normalizeWorks(list: any[]): any[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === 'object' && item.id)
    .map((item) => ({
      ...item,
      status: normalizeWorkStatus(item.status),
      artifacts: Array.isArray(item.artifacts) ? item.artifacts : [],
    }));
}

export function mergeSubmissionWorks(current: any[], submission: any): any[] {
  if (!submission?.id) return current;
  const task = submission.task;
  const hasTask = Boolean(task && typeof task === 'object');
  const existing = current.find((item) => item.submissionId === submission.id) || null;
  const rawStatus = task?.status
    || (submission.state === 'unknown' ? 'submission_unknown' : submission.state === 'failed' ? 'failed' : submission.state || 'running');
  // accepted 表示上游已受理但尚无任务视图：仍属进行中，必须继续轮询（A7）
  const nextStatus = normalizeWorkStatus(rawStatus);
  const patch: Record<string, any> = {
    submissionId: submission.id,
    status: nextStatus,
    recoveryRequired: submission.state === 'unknown',
    error: task?.error || submission.error || null,
    billing: task?.billing || null,
    queryError: task?.queryError || null,
  };
  // 缺少任务信息时不得清空已有产物与任务标识（A7）
  if (hasTask && task.id) patch.taskId = task.id;
  if (hasTask && Array.isArray(task.artifacts) && task.artifacts.length > 0) {
    patch.artifacts = task.artifacts;
  }
  let found = false;
  const mapped = current.map((item) => {
    if (item.submissionId === submission.id) {
      found = true;
      return { ...item, ...patch };
    }
    return item;
  });
  if (found) return mapped;
  return [{
    id: submission.id,
    type: submission.kind || 'image',
    channelId: submission.channelId,
    model: submission.model,
    prompt: submission.creation?.prompt || '',
    params: submission.creation?.params || {},
    snapshotAvailable: submission.snapshotAvailable !== false,
    createdAt: submission.createdAt || Date.now(),
    artifacts: [],
    ...patch,
  }, ...mapped];
}

export function mergeChatWorks(current: any[], chatSubmissions: any[], hiddenIds: Set<string>): any[] {
  let next = current.slice();
  for (const sub of chatSubmissions) {
    if (!sub?.id || hiddenIds.has(sub.id)) continue;
    const exists = next.some((item) => item.submissionId === sub.id);
    if (!exists) {
      next = mergeSubmissionWorks(next, { ...sub, source: 'chat' });
      if (next[0] && next[0].submissionId === sub.id) {
        next[0] = { ...next[0], source: 'chat' };
      }
    } else {
      next = mergeSubmissionWorks(next, sub);
    }
  }
  return next;
}

export function mergeWorkTask(current: any[], taskId: string, task: any): any[] {
  return current.map((item) =>
    item.taskId === taskId
      ? {
          ...item,
          status: normalizeWorkStatus(task.status),
          artifacts: Array.isArray(task.artifacts) && task.artifacts.length > 0 ? task.artifacts : (item.artifacts || []),
          error: task.error || null,
          billing: task.billing || item.billing || null,
          queryError: task.queryError || null,
        }
      : item,
  );
}

export function removeWork(current: any[], target: any): any[] {
  return current.filter((item) => item.id !== target.id && (!target.submissionId || item.submissionId !== target.submissionId));
}

export function diagnosticsOf(item: any): string {
  return JSON.stringify({
    id: item.id,
    submissionId: item.submissionId,
    taskId: item.taskId,
    channelId: item.channelId,
    model: item.model,
    status: item.status,
    error: item.error,
    billing: item.billing,
  }, null, 2);
}

export function downloadOutcome(result: any) {
  const rows = Array.isArray(result?.saved) ? result.saved : [];
  return {
    succeeded: rows.filter((r: any) => r.path && !r.error).length,
    failed: rows.filter((r: any) => r.error),
  };
}
