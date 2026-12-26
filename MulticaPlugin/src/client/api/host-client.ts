import { CONTRACT_VERSION, requestIdSchema, type MulticaError } from '../../shared/contracts/index.ts';

export interface HostCallOptions {
  workspaceId?: string;
  requestId?: string;
  signal?: AbortSignal;
}

export class HostClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly field?: string;
  readonly revision?: number;

  constructor(error: MulticaError) {
    super(error.message);
    this.code = error.code;
    this.retryable = error.retryable;
    this.field = error.field;
    this.revision = error.revision;
  }
}

export function createHostClient(doFetch?: typeof fetch) {
  async function call<T>(action: string, payload: unknown, options: HostCallOptions = {}): Promise<T> {
    const requestId = options.requestId ?? crypto.randomUUID();
    requestIdSchema.parse(requestId);
    const transport = doFetch ?? globalThis.fetch;
    if (typeof transport !== 'function') {
      throw new HostClientError({ code: 'host_unavailable', message: 'Host transport is unavailable in this environment', retryable: true });
    }
    let response: Response;
    try {
      response = await transport('/api/multica', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept': 'application/json' },
        body: JSON.stringify({ contractVersion: CONTRACT_VERSION, action, workspaceId: options.workspaceId, requestId, payload }),
        signal: options.signal,
      });
    } catch (cause) {
      if (options.signal?.aborted) throw cause;
      throw new HostClientError({ code: 'host_unavailable', message: 'Host transport failed', retryable: true });
    }
    let body: { ok?: boolean; result?: unknown; error?: MulticaError };
    try {
      const parsed: unknown = await response.json();
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid Host response');
      body = parsed as typeof body;
    } catch {
      throw new HostClientError({ code: 'host_unavailable', message: `Host returned an unreadable response (HTTP ${response.status})`, retryable: true });
    }
    if (!response.ok || body.ok !== true) {
      throw new HostClientError(body.error ?? {
        code: 'http_error',
        message: `Host request failed with HTTP ${response.status}`,
        retryable: response.status >= 500,
      });
    }
    return body.result as T;
  }
  return { call };
}
