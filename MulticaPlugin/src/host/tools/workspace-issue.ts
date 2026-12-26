import { defineTool } from '@deepseek-ai/dsh-tools';
import type { WorkspaceService } from '../modules/workspace/service.ts';
import type { IssueService } from '../modules/issue/service.ts';
import type { CommentService } from '../modules/issue/comment-service.ts';
import type { JobProjectionService } from '../jobs.ts';
import { confirmation, output, presentCall, presentResult, requestId, throwIfAborted } from './tool-utils.ts';

export function createWorkspaceTool(workspaces: WorkspaceService) {
  return defineTool({
    name: 'multica_workspace',
    description: 'List, create, rename, or switch local Multica Workspaces.',
    parameters: {
      action: { type: 'string', required: true, enum: ['list', 'create', 'update', 'switch'] },
      workspaceId: { type: 'string', description: 'Target Workspace UUID for update/switch.' },
      name: { type: 'string', description: 'Workspace name for create/update.' },
      slug: { type: 'string' },
      description: { type: 'string' },
      issuePrefix: { type: 'string' },
      clientId: { type: 'string', description: 'UI client identity for workspace selection; defaults to tool.' },
    },
    output: {
      ...output(),
      presentationMeta: (_args, value: any) => ({ multica: 1, tool: 'workspace', ok: value?.ok, currentWorkspaceId: value?.currentWorkspaceId ?? value?.workspace?.id ?? null }),
    },
    presentCall: (args: any) => presentCall(`Multica Workspace · ${args?.action ?? 'list'}`),
    presentResult: (_args, result) => presentResult('Multica Workspace', result),
    async execute(args: any, exec): Promise<any> {
      throwIfAborted(exec.signal);
      const clientId = args?.clientId ?? 'tool';
      if (args.action === 'list') return { ok: true, ...workspaces.list(clientId) };
      if (args.action === 'create') {
        const workspace = await workspaces.create({
          name: args.name,
          slug: args.slug,
          description: args.description,
          issuePrefix: args.issuePrefix,
          requestId: requestId(exec),
          idempotencyWorkspaceId: workspaces.current().id,
        });
        return { ok: true, workspace };
      }
      const workspaceId = args.workspaceId ?? workspaces.current().id;
      if (args.action === 'update') return { ok: true, workspace: await workspaces.rename(workspaceId, args.name, requestId(exec)) };
      return { ok: true, workspace: await workspaces.switch(workspaceId, clientId), currentWorkspaceId: workspaceId };
    },
  });
}

export function createIssueTool(issues: IssueService, comments: CommentService, workspaces: WorkspaceService, jobs?: JobProjectionService) {
  return defineTool({
    name: 'multica_issue',
    description: 'List, read, create, edit, comment, relate, subscribe, or permanently delete Multica Issues. Agent/Squad assignment creates a persisted Run when eligible; permanent deletion requires confirm:true.',
    parameters: {
      action: { type: 'string', required: true, enum: ['list', 'get', 'create', 'update', 'comment', 'relation.add', 'relation.remove', 'subscribe', 'delete'] },
      workspaceId: { type: 'string' },
      id: { type: 'string', description: 'Issue UUID.' },
      title: { type: 'string' },
      description: { type: 'string' },
      status: { type: 'string', enum: ['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled'] },
      priority: { type: 'string', enum: ['urgent', 'high', 'medium', 'low', 'none'] },
      assigneeType: { type: 'string', enum: ['member', 'agent', 'squad'] },
      assigneeId: { type: 'string' },
      parentIssueId: { type: 'string' },
      projectId: { type: 'string' },
      expectedRevision: { type: 'integer', description: 'Required revision for update conflict detection.' },
      content: { type: 'string', description: 'Markdown comment content.' },
      parentId: { type: 'string', description: 'Optional parent comment UUID.' },
      blockerId: { type: 'string' },
      subscribed: { type: 'boolean' },
      confirm: { type: 'boolean', description: 'Must be true for permanent deletion.' },
      limit: { type: 'integer' },
      query: { type: 'string' },
    },
    output: {
      ...output(),
      presentationMeta: (_args, value: any) => ({
        multica: 1,
        tool: 'issue',
        ok: value?.ok,
        confirmationRequired: value?.confirmationRequired === true,
        issue: value?.issue ? { id: value.issue.id, identifier: value.issue.identifier, status: value.issue.status, revision: value.issue.revision } : null,
        runOutcome: value?.runOutcome ?? null,
      }),
    },
    presentCall: (args: any) => presentCall(`Multica Issue · ${args?.action ?? 'get'}`),
    presentResult: (_args, result) => presentResult('Multica Issue', result),
    async execute(args: any, exec): Promise<any> {
      throwIfAborted(exec.signal);
      const workspaceId = args.workspaceId ?? workspaces.current().id;
      if (args.action === 'list') return { ok: true, ...issues.list(workspaceId, { limit: args.limit, query: args.query }) };
      if (args.action === 'get') return { ok: true, issue: issues.get(workspaceId, args.id) };
      if (args.action === 'create') {
        const result = await issues.create(workspaceId, {
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          assigneeType: args.assigneeType,
          assigneeId: args.assigneeId,
          parentIssueId: args.parentIssueId,
          projectId: args.projectId,
          requestId: requestId(exec),
        });
        const jobId = result.runOutcome?.runId ? jobs?.project(workspaceId, result.runOutcome.runId, exec) : null;
        return { ok: true, ...result, ...(jobId ? { jobId } : {}) };
      }
      if (args.action === 'update') {
        if (!Number.isInteger(args.expectedRevision)) return { ok: false, message: 'expectedRevision is required for update' };
        const result = await issues.update(workspaceId, args.id, {
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          assigneeType: args.assigneeType,
          assigneeId: args.assigneeId,
          parentIssueId: args.parentIssueId,
          projectId: args.projectId,
          expectedRevision: args.expectedRevision,
          requestId: requestId(exec),
        });
        return { ok: true, ...result };
      }
      if (args.action === 'comment') {
        const result = await comments.add(workspaceId, {
          issueId: args.id,
          content: args.content,
          parentId: args.parentId,
          requestId: requestId(exec),
        });
        return { ok: true, ...result };
      }
      if (args.action === 'relation.add') return { ok: true, ...await issues.addBlocker(workspaceId, args.id, args.blockerId, requestId(exec)) };
      if (args.action === 'relation.remove') return { ok: true, ...await issues.removeBlocker(workspaceId, args.id, args.blockerId, requestId(exec)) };
      if (args.action === 'subscribe') return { ok: true, ...await issues.subscribe(workspaceId, args.id, undefined, args.subscribed ?? true) };
      const blocked = confirmation(args.confirm, 'permanently delete an Issue');
      if (blocked) return blocked;
      return { ok: true, ...await issues.delete(workspaceId, args.id, { confirm: true, requestId: requestId(exec) }) };
    },
  });
}
