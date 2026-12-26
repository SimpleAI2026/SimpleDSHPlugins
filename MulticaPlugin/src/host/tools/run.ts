import { defineTool } from '@deepseek-ai/dsh-tools';
import type { WorkspaceService } from '../modules/workspace/service.ts';
import type { RunService } from '../modules/run/service.ts';
import type { RunRecoveryService } from '../modules/run/recovery.ts';
import type { JobProjectionService } from '../jobs.ts';
import { output, presentCall, presentResult, throwIfAborted } from './tool-utils.ts';

export function createRunTool(runs: RunService, workspaces: WorkspaceService, jobs?: JobProjectionService, recovery?: RunRecoveryService) {
  return defineTool({
    name: 'multica_run',
    description: 'Dispatch, list, inspect, read events, cancel, retry, or steer managed Multica Runs. Dispatch returns after SQLite queued acceptance and never waits for model completion.',
    parameters: {
      action: { type: 'string', required: true, enum: ['dispatch', 'list', 'get', 'events', 'cancel', 'retry', 'steer'] },
      workspaceId: { type: 'string' },
      id: { type: 'string', description: 'Run UUID for get/cancel/retry/steer.' },
      issueId: { type: 'string' },
      assigneeType: { type: 'string', enum: ['agent', 'squad'] },
      assigneeId: { type: 'string' },
      prompt: { type: 'string' },
      guidance: { type: 'string' },
      fresh: { type: 'boolean' },
      authorized: { type: 'boolean', description: 'Explicit isolated-autonomous authorization when required.' },
      inPlaceAuthorized: { type: 'boolean', description: 'Required separately for every in-place Run or retry.' },
      recoveryConfirmed: { type: 'boolean', description: 'Informational only; the Host always verifies the previous process tree before retrying.' },
      status: { type: 'string', enum: ['queued', 'dispatched', 'running', 'completed', 'failed', 'cancelled'] },
      agentId: { type: 'string' },
      runtimeId: { type: 'string' },
      afterSequence: { type: 'integer' },
      limit: { type: 'integer' },
    },
    output: {
      ...output(),
      presentationMeta: (_args, value: any) => ({
        multica: 1,
        tool: 'run',
        ok: value?.ok,
        run: value?.run ? { id: value.run.id, issueId: value.run.issueId, agentId: value.run.agentId, status: value.run.status, attempt: value.run.attempt } : null,
        runId: value?.runId ?? value?.queuedRunId ?? null,
        accepted: value?.accepted ?? null,
        reason: value?.reason ?? null,
      }),
    },
    isConcurrencySafe: (args: any) => ['list', 'get', 'events'].includes(args?.action),
    presentCall: (args: any) => presentCall(`Multica Run · ${args?.action ?? 'get'}`),
    presentResult: (_args, result) => presentResult('Multica Run', result),
    async execute(args: any, exec): Promise<any> {
      throwIfAborted(exec.signal);
      const workspaceId = args.workspaceId ?? workspaces.current().id;
      if (args.action === 'dispatch') {
        const result = runs.dispatch({
          workspaceId,
          issueId: args.issueId,
          assigneeType: args.assigneeType,
          assigneeId: args.assigneeId,
          triggerType: 'manual',
          prompt: args.prompt ?? 'Continue the issue',
          authorized: args.authorized,
          inPlaceAuthorized: args.inPlaceAuthorized,
        });
        const jobId = result.runId ? jobs?.project(workspaceId, result.runId, exec) : null;
        return { ok: result.status === 'queued', ...result, ...(jobId ? { jobId } : {}) };
      }
      if (args.action === 'list') return { ok: true, runs: runs.list(workspaceId, { issueId: args.issueId, status: args.status, agentId: args.agentId, runtimeId: args.runtimeId, limit: args.limit ?? 100 }) };
      if (args.action === 'get') return { ok: true, run: runs.get(workspaceId, args.id) };
      if (args.action === 'events') return { ok: true, events: runs.events(workspaceId, args.id, args.afterSequence ?? 0, args.limit ?? 500) };
      if (args.action === 'cancel') return { ok: true, ...await runs.cancel(workspaceId, args.id) };
      if (args.action === 'retry') {
        const run = recovery
          ? await recovery.retry(workspaceId, args.id, { fresh: args.fresh, authorized: args.authorized, inPlaceAuthorized: args.inPlaceAuthorized })
          : await runs.retry(workspaceId, args.id, { fresh: args.fresh, authorized: args.authorized, inPlaceAuthorized: args.inPlaceAuthorized });
        const jobId = jobs?.project(workspaceId, run.id, exec);
        return { ok: true, run, ...(jobId ? { jobId } : {}) };
      }
      const steered = await runs.steer(workspaceId, args.id, args.guidance, { authorized: args.authorized, inPlaceAuthorized: args.inPlaceAuthorized });
      const jobId = steered.queuedRunId ? jobs?.project(workspaceId, steered.queuedRunId, exec) : null;
      return { ok: true, ...steered, ...(jobId ? { jobId } : {}) };
    },
  });
}
