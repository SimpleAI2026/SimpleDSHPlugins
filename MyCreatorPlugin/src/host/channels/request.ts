import { platformError as sdkPlatformError, request as sdkRequest } from '../creator_api_sdk/core/request.ts';
import type { RequestOptions } from '../creator_api_sdk/types.ts';
import type { NormalizedChannel } from '../types.ts';

export { abortableSleep, compact, messageOf, parseBody } from '../creator_api_sdk/core/request.ts';
export type { RequestOptions } from '../creator_api_sdk/types.ts';

const ERROR_HINTS: Record<string, string> = {
  unsupported_parameter: '该模型不接受这个字段，去掉后重试',
  model_not_found: '模型 id 不在当前密钥的目录里',
  model_not_authorized: '当前密钥未开通这个模型',
  invalid_request: '请求字段或取值不合法',
  invalid_prompt: '提示词为空或超过长度限制',
  content_review_failed: '提示词或参考素材未通过内容审核',
  rate_limited: '触发限流，退避后重试',
  insufficient_quota: '额度不足',
  task_not_cancelable: '任务已开始生成，不能取消',
  task_not_found: '任务 id 不存在或已过期',
  media_request_too_large: '请求体超过接口限制，减少或压缩参考素材',
};

function withHint<T extends Error & { code?: string }>(error: T): T {
  const hint = error.code ? ERROR_HINTS[error.code] : undefined;
  if (typeof hint === 'string' && !error.message.includes(hint)) error.message += `（${hint}）`;
  return error;
}

export function platformError(status: number, data: Record<string, any> | null) {
  return withHint(sdkPlatformError(status, data));
}

export async function request(
  channel: Pick<NormalizedChannel, 'name' | 'baseUrl' | 'apiKey'>,
  path: string,
  options: RequestOptions = {},
): Promise<any> {
  try {
    return await sdkRequest(channel, path, { retries: 2, ...options });
  } catch (error) {
    throw error instanceof Error ? withHint(error) : error;
  }
}
