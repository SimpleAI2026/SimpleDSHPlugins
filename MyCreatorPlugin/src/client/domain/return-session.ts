export interface ReturnSessionInput {
  /** Sessions snapshot keyed by id, as DSH publishes it. */
  sessions: Record<string, any>;
  /** Workspaces snapshot: items carry their own session ids. */
  workspaces: { items?: any[]; archivedSessionIds?: string[] } | null | undefined;
  /** The DSH workspace of the open book; wins over the path. */
  workspaceId?: string;
  path?: string;
  /** The session this workbench used last. */
  preferred?: string;
}

export type ReturnSession =
  | { kind: 'keep' }
  | { kind: 'open'; sessionId: string }
  | { kind: 'none' };

/**
 * Which conversation "back to chat" should land on: the current one when it already
 * belongs to the workspace, else the one this workbench used, else the most recent.
 */
export function pickReturnSession({ sessions, workspaces, workspaceId, path, preferred }: ReturnSessionInput): ReturnSession {
  const items = Array.isArray(workspaces?.items) ? workspaces.items : [];
  const workspace = items.find((item) => (workspaceId
    ? item?.workspaceId === workspaceId
    : Boolean(path) && (item?.path || item?.cwd || item?.root) === path));
  // Nothing identifies a current workspace (e.g. the novel shelf): leave the chat alone.
  if (!workspaceId && !path) return { kind: 'keep' };
  const members = new Set<string>(Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : []);
  const archived = new Set<string>(workspaces?.archivedSessionIds ?? []);
  const all = Object.values(sessions).filter((row: any) => typeof row?.id === 'string' && row.id);
  const current = all.find((row: any) => (row.retainedBy?.mainView ?? 0) > 0);
  const inWorkspace = (row: any) => members.has(row.id) || (!workspaceId && Boolean(path) && (row.cwd || row.workingDirectory) === path);
  if (current && inWorkspace(current)) return { kind: 'keep' };
  const eligible = all.filter((row: any) => inWorkspace(row)
    && !row.blank && !archived.has(row.id) && row.origin !== 'subagent' && row.origin !== 'side');
  if (eligible.length === 0) return { kind: 'none' };
  const used = eligible.find((row: any) => row.id === preferred);
  const latest = used ?? eligible.slice().sort((a: any, b: any) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))[0]!;
  return { kind: 'open', sessionId: (latest as any).id };
}
