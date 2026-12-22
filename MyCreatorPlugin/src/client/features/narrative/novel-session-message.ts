/** Translate structured wait outcomes without re-labeling older stored timeouts. */
export function novelSessionMessage(t: (key: string) => string, error: any): string | undefined {
  if (error?.code === 'novel_session_timeout' && error.details?.timeoutMs === 1_800_000) return t('novelSessionWaitTimeout');
  if (error?.code === 'novel_session_input_required') return t('novelSessionWaitInput');
  if (error?.code === 'novel_session_busy_retry' || error?.code === 'novel_outline_session_busy') return t('novelSessionResumeBusy');
  return typeof error?.message === 'string' ? error.message : undefined;
}
