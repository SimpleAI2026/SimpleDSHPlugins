import { ApiClientError, createApiClient } from '../../../libs/client/api.ts';
import { API_PATH, CONTRACT_VERSION, type KbAction } from '../shared/contracts.ts';

export { ApiClientError as KbClientError };

const call = createApiClient({ path: API_PATH, contractVersion: CONTRACT_VERSION });

export const callKb = <T>(
  action: KbAction,
  payload: Record<string, unknown> = {},
  options: { vaultId?: string; signal?: AbortSignal } = {},
) => call<T>(action, payload, options);
