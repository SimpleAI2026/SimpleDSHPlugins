import { z } from 'zod';
import { eventsPullInputSchema, multicaRequestSchema, type MulticaError } from '../../shared/contracts/index.ts';
import type { MulticaActionName, MulticaActions } from '../../shared/contracts/actions.ts';
import { pullOutbox } from '../db/outbox.ts';
import { RevisionConflictError } from '../db/transaction.ts';
import type { HostDatabase } from '../db/transaction.ts';
import { DomainError } from '../modules/issue/rules.ts';
import { WorkdirError } from '../agent/workdir.ts';

export const API_PATH = '/api/multica';
export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

interface ActionContext {
  request: Request;
  workspaceId?: string;
  requestId: string;
}

export type ActionPayload<S extends z.ZodTypeAny> = S extends z.ZodType<infer T> ? T : any;

export interface ActionDefinition<S extends z.ZodTypeAny = z.ZodType<any>> {
  input: S;
  workspaceRequired?: boolean;
  workspaceId?: (payload: ActionPayload<S>) => string | null | undefined;
  authorize?: (payload: ActionPayload<S>, workspaceId: string | undefined) => boolean;
  handle: (payload: ActionPayload<S>, context: ActionContext) => unknown | Promise<unknown>;
}

type ContractAction<N extends MulticaActionName> = ActionDefinition<z.ZodType<any>> & {
  handle: (payload: any, context: ActionContext) => MulticaActions[N]['result'] | Promise<MulticaActions[N]['result']>;
};

/** Registers actions whose input and result must match the shared contract. */
export function contractActions<N extends MulticaActionName>(actions: { [K in N]: ContractAction<K> }): Record<string, ActionDefinition> {
  return actions;
}

export function eventsPullAction(db: HostDatabase, options: { eventBatchLimit?: number; pollMs?: number; hiddenPollMs?: number } = {}): ActionDefinition<typeof eventsPullInputSchema> {
  return {
    input: eventsPullInputSchema,
    workspaceRequired: true,
    workspaceId: (payload) => payload.workspaceId,
    handle: (payload) => db.read((raw) => ({
      ...pullOutbox(raw, { ...payload, limit: Math.min(payload.limit, options.eventBatchLimit ?? payload.limit) }),
      ...(options.pollMs ? { pollMs: options.pollMs } : {}),
      ...(options.hiddenPollMs ? { hiddenPollMs: options.hiddenPollMs } : {}),
    })),
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function failure(status: number, code: string, message: string, options: Partial<MulticaError> = {}): Response {
  return json(status, { ok: false, error: { code, message, retryable: false, ...options } });
}

function domainStatus(code: string): number {
  if (code.endsWith('_not_found')) return 404;
  if (code === 'forbidden' || code === 'issue_scope_mismatch' || code === 'not_squad_leader' || code === 'not_squad_member') return 403;
  if (code === 'revision_conflict' || code === 'confirmation_required' || code === 'in_place_confirmation_required' || code === 'in_place_disabled' || code === 'permission_confirmation_required') return 409;
  if (code.endsWith('_exists') || code.endsWith('_conflict') || code === 'workspace_mismatch' || code === 'run_active' || code === 'run_cancellation_pending' || code === 'process_cleanup_unconfirmed' || code === 'issue_terminal' || code === 'run_owned_elsewhere') return 409;
  return 400;
}

function publicDomainMessage(code: string): string {
  if (code.endsWith('_not_found')) return 'The requested resource was not found';
  if (code === 'revision_conflict') return 'The resource changed; refresh and retry';
  if (code === 'confirmation_required' || code === 'in_place_confirmation_required' || code === 'permission_confirmation_required') return 'Confirmation is required for this action';
  return `The request was rejected (${code})`;
}

async function readLimitedBody(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export function createApiHandler({
  actions,
  workspaceExists,
  maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
}: {
  actions: Record<string, ActionDefinition>;
  workspaceExists: (workspaceId: string) => boolean;
  maxBodyBytes?: number;
}) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return failure(405, 'method_not_allowed', 'Use POST /api/multica');
    try {
      if (request.signal.aborted) throw request.signal.reason;
      const declaredLength = Number(request.headers.get('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) return failure(413, 'body_too_large', `Request body exceeds ${maxBodyBytes} bytes`);
      const text = await readLimitedBody(request, maxBodyBytes);
      if (text === null) return failure(413, 'body_too_large', `Request body exceeds ${maxBodyBytes} bytes`);
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return failure(400, 'invalid_json', 'Request body must be valid JSON');
      }
      const envelope = multicaRequestSchema(z.unknown()).safeParse(raw);
      if (!envelope.success) {
        const issue = envelope.error.issues[0];
        return failure(400, 'invalid_envelope', issue?.message ?? 'Invalid request envelope', { field: issue?.path.join('.') });
      }
      const action = actions[envelope.data.action];
      if (!action) return failure(404, 'unknown_action', `Unknown action ${envelope.data.action}`);
      const payload = action.input.safeParse(envelope.data.payload);
      if (!payload.success) {
        const issue = payload.error.issues[0];
        return failure(400, 'invalid_payload', issue?.message ?? 'Invalid action payload', { field: issue?.path.join('.') });
      }
      const workspaceId = action.workspaceId?.(payload.data) ?? envelope.data.workspaceId;
      if (action.workspaceRequired !== false && !workspaceId) {
        return failure(400, 'workspace_required', 'workspaceId is required', { field: 'workspaceId' });
      }
      if (workspaceId && envelope.data.workspaceId && workspaceId !== envelope.data.workspaceId) {
        return failure(409, 'workspace_mismatch', 'Envelope and payload workspaceId must match');
      }
      if (workspaceId && !workspaceExists(workspaceId)) return failure(404, 'workspace_not_found', 'Workspace is not available');
      if (action.authorize && !action.authorize(payload.data, workspaceId)) {
        return failure(403, 'forbidden', 'The requested resource does not belong to this workspace');
      }
      const result = await action.handle(payload.data, {
        request,
        workspaceId,
        requestId: envelope.data.requestId,
      });
      return json(200, { ok: true, result, requestId: envelope.data.requestId });
    } catch (cause) {
      if (request.signal.aborted || (cause instanceof Error && cause.name === 'AbortError')) {
        return failure(499, 'cancelled', 'Request was cancelled', { retryable: true });
      }
      if (cause instanceof RevisionConflictError) {
        return failure(409, cause.code, publicDomainMessage(cause.code), { retryable: true, revision: cause.actualRevision ?? undefined });
      }
      if (cause instanceof DomainError || cause instanceof WorkdirError) {
        console.error(`[multica] API domain rejection (${cause.code}): ${cause.message}`);
        return failure(domainStatus(cause.code), cause.code, publicDomainMessage(cause.code), { retryable: cause.retryable, field: cause instanceof DomainError ? cause.field : undefined });
      }
      console.error(`[multica] API internal error: ${cause instanceof Error ? (cause.stack ?? cause.message) : String(cause)}`);
      return failure(500, 'internal_error', 'Internal host error');
    }
  };
}
