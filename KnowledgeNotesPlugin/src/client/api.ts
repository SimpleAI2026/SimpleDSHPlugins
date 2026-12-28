import { API_PATH, CONTRACT_VERSION, type KbAction, type KbErrorEnvelope, type KbResponse } from '../shared/contracts.ts';

export class KbClientError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(env: KbErrorEnvelope) {
    super(env.message);
    this.name = 'KbClientError';
    this.code = env.code;
    this.details = env.details;
  }
}

export async function callKb<T>(
  action: KbAction,
  payload: Record<string, unknown> = {},
  options: { vaultId?: string; signal?: AbortSignal } = {},
): Promise<{ result: T; revision?: number; vaultId?: string }> {
  const response = await fetch(API_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      contractVersion: CONTRACT_VERSION,
      action,
      vaultId: options.vaultId,
      payload,
    }),
    signal: options.signal,
  });
  let body: KbResponse<T>;
  try {
    body = (await response.json()) as KbResponse<T>;
  } catch {
    throw new KbClientError({ code: 'INTERNAL_ERROR', message: `Host returned HTTP ${response.status}` });
  }
  if (!response.ok || !body.ok) {
    throw new KbClientError(body.error ?? { code: 'INTERNAL_ERROR', message: `HTTP ${response.status}` });
  }
  return { result: body.result as T, revision: body.revision, vaultId: body.vaultId };
}
