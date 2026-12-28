import { API_PATH, CONTRACT_VERSION, type WxAction, type WxErrorEnvelope, type WxResponse } from '../shared/contracts.ts';

export class WxClientError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(env: WxErrorEnvelope) {
    super(env.message);
    this.name = 'WxClientError';
    this.code = env.code;
    this.details = env.details;
  }
}

export async function callWx<T>(
  action: WxAction,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<{ result: T; revision?: number }> {
  const response = await fetch(API_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ contractVersion: CONTRACT_VERSION, action, payload }),
    signal,
  });
  let body: WxResponse<T>;
  try {
    body = (await response.json()) as WxResponse<T>;
  } catch {
    throw new WxClientError({ code: 'INTERNAL_ERROR', message: `Host returned HTTP ${response.status}` });
  }
  if (!response.ok || !body.ok) {
    throw new WxClientError(body.error ?? { code: 'INTERNAL_ERROR', message: `HTTP ${response.status}` });
  }
  return { result: body.result as T, revision: body.revision };
}
