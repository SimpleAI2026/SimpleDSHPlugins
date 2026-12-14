import { PENDING_STATUSES } from './tasks.ts';

export function trimTask(task: any) {
  if (!task || typeof task !== 'object') return task;
  const artifacts = Array.isArray(task.artifacts)
    ? task.artifacts.map((artifact: any) => ({
        index: artifact.index,
        kind: artifact.kind,
        state: artifact.state,
        mimeType: artifact.mime_type,
        url: artifact.url,
        urlType: artifact.url_type,
        expiresAt: artifact.expires_at ?? null,
      }))
    : [];
  return {
    id: task.id,
    type: task.type,
    model: task.model,
    status: task.status,
    progress: task.progress,
    createdAt: task.created_at ?? null,
    finishedAt: task.finished_at ?? null,
    artifacts,
    error:
      task.error === null || task.error === undefined
        ? null
        : {
            code: task.error.code,
            message: task.error.message,
            stage: task.error.stage,
            retryable: task.error.retryable,
          },
    warnings: Array.isArray(task.warnings)
      ? task.warnings.map((warning: any) => ({
          index: warning.index,
          code: warning.code,
          message: warning.message,
        }))
      : [],
    billing: task.billing ?? null,
    queryError: task.queryError
      ? {
          message: String(task.queryError.message ?? ''),
          code: task.queryError.code ?? null,
          at: task.queryError.at ?? null,
          failures: Number(task.queryError.failures ?? 1),
        }
      : null,
    requestId: task.request_id ?? null,
    inlined: Number.isFinite(task.inlined) ? task.inlined : 0,
  };
}

export function summarize(task: any): string {
  if (!task || typeof task !== 'object') return 'no task';
  const head = `${task.model ?? 'model'} ${task.type ?? ''} ${task.id ?? ''} → ${task.status ?? 'unknown'}`;
  if (task.error && typeof task.error.message === 'string') return `${head} (${task.error.message})`;
  const count = Array.isArray(task.artifacts) ? task.artifacts.filter((a: any) => a.state === 'available').length : 0;
  const warnings = Array.isArray(task.warnings) ? task.warnings.length : 0;
  if (count > 0) return `${head}, ${count} artifact(s) ready${warnings > 0 ? `, ${warnings} item(s) failed` : ''}`;
  if (PENDING_STATUSES.has(task.status)) return `${head}, still generating`;
  return head;
}
