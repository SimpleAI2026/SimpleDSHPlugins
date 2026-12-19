import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { RequestOptions, SDKChannel } from '../types.ts';

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function redact(value: unknown, secret = ''): string {
  let text = typeof value === 'string' ? value : messageOf(value);
  if (secret) text = text.split(secret).join('[redacted]');
  return text
    .replace(/(authorization["'\s:=]+)(bearer|token)\s+[^\s,"'}]+/gi, '$1$2 [redacted]')
    .replace(/(x-goog-api-key["'\s:=]+)[^\s,"'}]+/gi, '$1[redacted]')
    .replace(/data:[^\s,"']+;base64,[A-Za-z0-9+/=_-]*/gi, '[reference data redacted]')
    .replace(/(?:https?|asset|mm_file|oss|blob|file):\/\/[^\s"'<>]+/gi, '[URL redacted]')
    .replace(/([?&][\w.-]+=)[^&\s"']+/gi, '$1[redacted]');
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    signal?.throwIfAborted();
    return Promise.resolve();
  }
  return delay(ms, undefined, signal ? { signal } : undefined);
}

export function parseBody(text: string): Record<string, any> | null {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 2000) };
  }
}

function isDefiniteRejection(status: number): boolean {
  return status >= 400 && status < 500 && ![408, 409, 425, 499].includes(status);
}

export function platformError(status: number, data: Record<string, any> | null, secret = '') {
  const detail = data && typeof data === 'object' ? data.error : undefined;
  const message = typeof detail === 'string' ? detail : detail?.message ?? data?.message ?? data?.base_resp?.status_msg;
  const rawCode = detail?.code ?? data?.code ?? data?.base_resp?.status_code;
  const safeCode = typeof rawCode === 'string' || typeof rawCode === 'number' ? redact(String(rawCode), secret) : '';
  const code = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u.test(safeCode) ? safeCode : undefined;
  const body = typeof message === 'string' ? redact(message, secret).slice(0, 600) : undefined;
  return Object.assign(new Error(`HTTP ${status}${code ? ` ${code}` : ''}${body ? `: ${body}` : ''}`), {
    httpStatus: status,
    code,
    submissionUnknown: !isDefiniteRejection(status),
  });
}

export function compact(source: Record<string, unknown> | undefined | null): Record<string, any> {
  const out: Record<string, any> = {};
  if (!source || typeof source !== 'object') return out;
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || value === null || value === '') continue;
    out[key] = value;
  }
  return out;
}

export function trimBase(value: string): string {
  return String(value || '').trim().replace(/\/+$/, '');
}

function tooLarge(limit: number) {
  return Object.assign(new Error(`请求体超过当前接口限制（${limit} 字节），请减少或压缩参考素材`), {
    code: 'media_request_too_large', maxBodyBytes: limit, submissionUnknown: false,
  });
}

/** Encode once, counting the exact bytes that will be sent with this boundary. */
function boundedMultipart(form: FormData, limit: number, signal?: AbortSignal) {
  const boundary = `mycreator-${randomBytes(24).toString('hex')}`;
  const parts: Array<string | Blob> = [];
  let byteLength = 0;
  const add = (part: string | Blob) => {
    signal?.throwIfAborted();
    byteLength += typeof part === 'string' ? Buffer.byteLength(part) : part.size;
    if (byteLength > limit) throw tooLarge(limit);
    parts.push(part);
  };
  const normalizeLines = (value: string) => value.replace(/\r\n|\r|\n/g, '\r\n');
  const escapeDisposition = (value: string) => value.replace(/["\\\u0000-\u001f\u007f]/g, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()}`);
  for (const [name, value] of form) {
    const partHead = `--${boundary}\r\nContent-Disposition: form-data; name="${escapeDisposition(normalizeLines(name))}"`;
    if (typeof value === 'string') {
      add(`${partHead}\r\n\r\n`);
      add(normalizeLines(value));
    } else {
      const contentType = /^[\w.+-]+\/[\w.+-]+$/u.test(value.type) ? value.type : 'application/octet-stream';
      add(`${partHead}; filename="${escapeDisposition(value.name)}"\r\nContent-Type: ${contentType}\r\n\r\n`);
      add(value);
    }
    add('\r\n');
  }
  add(`--${boundary}--\r\n`);
  const contentType = `multipart/form-data; boundary=${boundary}`;
  return new Blob(parts, { type: contentType });
}

function knownBeforeDispatch(error: unknown, secret: string): never {
  const original = error instanceof Error ? error : new Error('生成请求尚未发送');
  throw Object.assign(new Error(redact(original.message, secret)), {
    name: original.name,
    code: (original as Error & { code?: string }).code,
    submissionUnknown: false,
  });
}

export async function request(
  channel: Pick<SDKChannel, 'name' | 'baseUrl' | 'apiKey'> & Partial<SDKChannel>,
  path: string,
  { method = 'GET', body, headers: extraHeaders, idempotencyKey, timeoutMs = 120000, retries = 0, signal, maxBodyBytes, onDispatch }: RequestOptions = {},
): Promise<any> {
  signal?.throwIfAborted();
  const target = channel.baseUrl + path;
  try {
    const url = new URL(target);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('invalid URL');
  } catch {
    throw Object.assign(new Error('当前渠道的 HTTP(S) API 端点无效'), { code: 'channel_endpoint_invalid', submissionUnknown: false });
  }
  const safeMethod = method.toUpperCase() === 'GET' || method.toUpperCase() === 'HEAD';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(channel.headers || {}),
    ...(extraHeaders || {}),
  };
  if (channel.authScheme !== 'none') {
    if (channel.authScheme === 'token') headers.Authorization = `Token ${channel.apiKey}`;
    else if (channel.authScheme === 'google') headers['x-goog-api-key'] = channel.apiKey;
    else headers.Authorization = `Bearer ${channel.apiKey}`;
  }
  let payload: BodyInit | undefined;
  try {
    if (maxBodyBytes !== undefined && (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes <= 0)) {
      throw new Error('当前渠道的请求体限制配置无效');
    }
    if (body instanceof FormData) {
      for (const key of Object.keys(headers)) if (key.toLowerCase() === 'content-type') delete headers[key];
      if (maxBodyBytes === undefined) payload = body;
      else {
        const encoded = boundedMultipart(body, maxBodyBytes, signal);
        headers['Content-Type'] = encoded.type;
        payload = encoded;
      }
    } else if (body !== undefined) {
      if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
      const json = JSON.stringify(body);
      if (json === undefined) throw new Error('invalid JSON body');
      if (maxBodyBytes !== undefined && Buffer.byteLength(json) > maxBodyBytes) throw tooLarge(maxBodyBytes);
      payload = json;
    }
    // Let native Headers reject malformed credentials or custom headers before marking a paid request.
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    new Headers(headers);
    signal?.throwIfAborted();
  } catch (error) {
    if (signal?.aborted) return knownBeforeDispatch(signal.reason, channel.apiKey);
    if ((error as { code?: string })?.code === 'media_request_too_large') throw error;
    throw Object.assign(new Error('生成请求无法编码，请检查参数或渠道配置'), { code: 'invalid_request', submissionUnknown: false });
  }
  const fetchImpl = channel.fetchImpl || globalThis.fetch;
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
    if (onDispatch && attempt === 0) {
      try {
        await onDispatch();
        requestSignal.throwIfAborted();
      } catch (error) {
        return knownBeforeDispatch(error, channel.apiKey);
      }
    }
    let response: Response;
    try {
      response = await fetchImpl(target, {
        method,
        headers,
        body: payload,
        signal: requestSignal,
        // Mutation redirects must not resend the paid payload or credentials to another endpoint.
        ...(!safeMethod ? { redirect: 'manual' } : {}),
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (safeMethod && !onDispatch && attempt < retries) {
        await abortableSleep(400 * (attempt + 1), signal);
        continue;
      }
      throw Object.assign(new Error(redact(`${channel.name} ${method} failed: ${messageOf(error)}`, channel.apiKey)), {
        code: 'upstream_connection_failed', submissionUnknown: !safeMethod,
      });
    }
    if ((response.status === 429 || response.status >= 500) && safeMethod && !onDispatch && attempt < retries) {
      await response.body?.cancel().catch(() => {});
      await abortableSleep(800 * (attempt + 1), signal);
      continue;
    }
    let data: Record<string, any> | null;
    try {
      data = parseBody(await response.text());
    } catch (error) {
      if (!response.ok) throw platformError(response.status, null, channel.apiKey);
      signal?.throwIfAborted();
      throw Object.assign(new Error('上游已返回响应，但无法读取生成结果'), {
        code: 'upstream_response_unreadable', submissionUnknown: !safeMethod,
      });
    }
    if (!response.ok) throw platformError(response.status, data, channel.apiKey);
    if (onDispatch && (!data || typeof data !== 'object' || typeof data.raw === 'string')) {
      throw Object.assign(new Error('上游返回了无法识别的生成结果'), { code: 'upstream_invalid_response', submissionUnknown: true });
    }
    return data;
  }
}
