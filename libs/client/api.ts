export interface ApiErrorEnvelope {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(envelope: ApiErrorEnvelope) {
    super(envelope.message);
    this.name = 'ApiClientError';
    this.code = envelope.code;
    this.details = envelope.details;
  }
}

interface ApiResponse {
  ok?: boolean;
  result?: unknown;
  revision?: number;
  vaultId?: string;
  error?: ApiErrorEnvelope;
}

export interface ApiResult<T> {
  result: T;
  revision?: number;
  vaultId?: string;
}

/** 插件面板到自身 Host 路由的 POST 调用。 */
export function createApiClient({ path, contractVersion }: { path: string; contractVersion: number }) {
  return async function call<T>(
    action: string,
    payload: Record<string, unknown> = {},
    options: { vaultId?: string; signal?: AbortSignal } = {},
  ): Promise<ApiResult<T>> {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ contractVersion, action, vaultId: options.vaultId, payload }),
      signal: options.signal,
    });
    let body: ApiResponse;
    try {
      body = (await response.json()) as ApiResponse;
    } catch {
      // 路由没有注册时宿主返回非 JSON 的 404。
      throw new ApiClientError({
        code: 'INTERNAL_ERROR',
        message: response.status === 404
          ? '插件服务未启动（HTTP 404）。请在插件页确认插件已启用并重启 DSH。'
          : `服务返回了无法识别的内容（HTTP ${response.status}）`,
      });
    }
    if (!response.ok || !body.ok) {
      throw new ApiClientError(body.error ?? { code: 'INTERNAL_ERROR', message: `HTTP ${response.status}` });
    }
    return { result: body.result as T, revision: body.revision, vaultId: body.vaultId };
  };
}
