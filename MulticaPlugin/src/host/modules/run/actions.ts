import { workdirListInput, workdirRemoveInput, requestChangesInput, runCancelInput, runChangesFileInput, runChangesInput, runDispatchInput, runEventsInput, runGetInput, runListInput, runRetryInput, runSteerInput } from '../../../shared/contracts/actions.ts';
import { contractActions, type ActionDefinition } from '../../routes/api.ts';
import type { RunService } from './service.ts';
import type { RunRecoveryService } from './recovery.ts';
import type { ChangeReader } from '../../agent/changes.ts';
import type { WorkdirInventory } from '../../agent/workdir-inventory.ts';

export function createRunActions(runs: RunService, options: { eventBatchLimit?: number; recovery?: RunRecoveryService; changes?: ChangeReader; workdirs?: WorkdirInventory } = {}): Record<string, ActionDefinition> {
  return contractActions({
    'run.list': {
      input: runListInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.list(context.workspaceId!, payload),
    },
    'run.get': {
      input: runGetInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.get(context.workspaceId!, payload.id),
    },
    'run.events': {
      input: runEventsInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.events(context.workspaceId!, payload.runId, payload.afterSequence, Math.min(payload.limit, options.eventBatchLimit ?? payload.limit)),
    },
    'run.dispatch': {
      input: runDispatchInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.dispatch({
        workspaceId: context.workspaceId!,
        issueId: payload.issueId,
        assigneeType: payload.assigneeType,
        assigneeId: payload.assigneeId,
        triggerType: 'manual',
        prompt: payload.prompt ?? 'Continue the issue',
        workdir: payload.workdir,
        authorized: payload.authorized,
        inPlaceAuthorized: payload.inPlaceAuthorized,
      }),
    },
    'run.cancel': {
      input: runCancelInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.cancel(context.workspaceId!, payload.id, { queuedOnly: payload.queuedOnly }),
    },
    'run.retry': {
      input: runRetryInput,
      workspaceRequired: true,
      handle: (payload, context) => options.recovery
        ? options.recovery.retry(context.workspaceId!, payload.id, {
          fresh: payload.fresh,
          workdir: payload.workdir,
          authorized: payload.authorized,
          inPlaceAuthorized: payload.inPlaceAuthorized,
          requestId: context.requestId,
        })
        : runs.retry(context.workspaceId!, payload.id, {
          fresh: payload.fresh,
          workdir: payload.workdir,
          authorized: payload.authorized,
          inPlaceAuthorized: payload.inPlaceAuthorized,
          requestId: context.requestId,
        }),
    },
    'run.steer': {
      input: runSteerInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.steer(context.workspaceId!, payload.id, payload.guidance, {
        authorized: payload.authorized,
        inPlaceAuthorized: payload.inPlaceAuthorized,
      }, payload.mode),
    },
    'issue.requestChanges': {
      input: requestChangesInput,
      workspaceRequired: true,
      handle: (payload, context) => runs.requestChanges(context.workspaceId!, payload, context.requestId),
    },
    ...(options.changes ? changeActions(options.changes) : {}),
  ...(options.workdirs ? workdirActions(options.workdirs) : {}),
  });
}

function changeActions(changes: ChangeReader): Record<string, ActionDefinition> {
  return contractActions({
    'run.changes': {
      input: runChangesInput,
      workspaceRequired: true,
      handle: (payload, context) => changes.list(context.workspaceId!, payload.runId, context.request.signal),
    },
    'run.changes.file': {
      input: runChangesFileInput,
      workspaceRequired: true,
      handle: (payload, context) => changes.file(context.workspaceId!, payload.runId, payload.path, context.request.signal),
    },
  });
}

function workdirActions(workdirs: WorkdirInventory): Record<string, ActionDefinition> {
  return contractActions({
    'workdir.list': {
      input: workdirListInput,
      workspaceRequired: true,
      handle: (_payload, context) => workdirs.list(context.workspaceId!, context.request.signal),
    },
    'workdir.remove': {
      input: workdirRemoveInput,
      workspaceRequired: true,
      handle: (payload, context) => workdirs.remove(context.workspaceId!, payload),
    },
  });
}
