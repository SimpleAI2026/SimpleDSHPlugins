export const NOTIFICATION_DEFAULTS = {
  comments: true,
  mentions: true,
  assignments: true,
  status_changes: false,
  properties: true,
  agent_failures: true,
  blockers_done: true,
} as const;

export type NotificationPreferenceKind = keyof typeof NOTIFICATION_DEFAULTS;

export function preferenceEnabled(enabled: number | null | undefined, kind: NotificationPreferenceKind): boolean {
  return enabled === null || enabled === undefined ? NOTIFICATION_DEFAULTS[kind] : enabled === 1;
}

export function isImportantNotification(type: string): boolean {
  return ['mentioned', 'issue_assigned', 'task_failed', 'blockers_done'].includes(type);
}
