import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssigneeOption, AttachmentView, ActivityEntry, AttentionGroup, HostCall, IssueView, WorkspaceListResult } from '../types.ts';
import type { IssueListFilter } from '../../host/modules/issue/repository.ts';
import type { Label, Project } from '../../host/modules/issue/catalog-service.ts';
import { applyEventToQueryCache, createEventSource } from './event-source.ts';

export function findAssigneeName(assignees: AssigneeOption[], type: string | null | undefined, id: string | null | undefined): string | undefined {
  return assignees.find((item) => item.type === type && item.id === id)?.name;
}

export function useWorkspaces(call: HostCall) {
  return useQuery({
    queryKey: ['workspaces'],
    queryFn: () => call<WorkspaceListResult>('workspace.list', { clientId: 'web' }),
  });
}

export function useIssues(call: HostCall, workspaceId: string | undefined, filter: Partial<IssueListFilter>, options: { keepOnResort?: boolean } = {}) {
  const unsorted = (value: unknown) => JSON.stringify({ ...value as Partial<IssueListFilter>, sort: undefined });
  return useQuery({
    queryKey: ['issues', workspaceId, filter],
    // Only the order differs, so the rows already shown stay while the other order loads.
    placeholderData: !options.keepOnResort ? undefined : (previous, query) => query && query.queryKey[1] === workspaceId && unsorted(query.queryKey[2]) === unsorted(filter) ? previous : undefined,
    enabled: Boolean(workspaceId),
    queryFn: () => call<{ items: IssueView[]; total: number; nextCursor: number | null; groups?: Record<AttentionGroup, number> }>('issue.list', filter, { workspaceId }),
  });
}

export function useIssue(call: HostCall, workspaceId: string | undefined, issueId: string | null) {
  return useQuery({
    queryKey: ['issue', workspaceId, issueId],
    enabled: Boolean(workspaceId && issueId),
    queryFn: () => call<IssueView>('issue.get', { id: issueId }, { workspaceId }),
  });
}

export function useActivity(call: HostCall, workspaceId: string | undefined, issueId: string | null) {
  return useQuery({
    queryKey: ['activity', workspaceId, issueId],
    enabled: Boolean(workspaceId && issueId),
    queryFn: () => call<ActivityEntry[]>('issue.activity', { issueId }, { workspaceId }),
  });
}

export function useAssignees(call: HostCall, workspaceId: string | undefined) {
  return useQuery({
    queryKey: ['team', 'assignees', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => call<AssigneeOption[]>('assignee.list', {}, { workspaceId }),
  });
}

export function useProjects(call: HostCall, workspaceId: string | undefined) {
  return useQuery({
    queryKey: ['projects', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => call<Project[]>('project.list', {}, { workspaceId }),
  });
}

export function useLabels(call: HostCall, workspaceId: string | undefined) {
  return useQuery({
    queryKey: ['labels', workspaceId],
    enabled: Boolean(workspaceId),
    queryFn: () => call<Label[]>('label.list', {}, { workspaceId }),
  });
}

export function useAttachments(call: HostCall, workspaceId: string | undefined, issueId: string | null) {
  return useQuery({
    queryKey: ['attachments', workspaceId, issueId],
    enabled: Boolean(workspaceId && issueId),
    queryFn: () => call<AttachmentView[]>('attachment.list', { ownerType: 'issue', ownerId: issueId }, { workspaceId }),
  });
}

export function useMulticaEvents(call: HostCall, workspaceId: string | undefined) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!workspaceId) return;
    const source = createEventSource({
      workspaceId,
      call,
      onEvent: (event) => applyEventToQueryCache(queryClient, event),
      onReset: () => queryClient.invalidateQueries(),
      isVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
    });
    source.start();
    return () => source.stop();
  }, [call, queryClient, workspaceId]);
}
