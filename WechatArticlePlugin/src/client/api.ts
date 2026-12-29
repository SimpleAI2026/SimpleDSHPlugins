import { ApiClientError, createApiClient } from '../../../libs/client/api.ts';
import { API_PATH, CONTRACT_VERSION, type WxAction } from '../shared/contracts.ts';

export { ApiClientError as WxClientError };

const call = createApiClient({ path: API_PATH, contractVersion: CONTRACT_VERSION });

export const callWx = <T>(action: WxAction, payload: Record<string, unknown> = {}, signal?: AbortSignal) =>
  call<T>(action, payload, { signal });
