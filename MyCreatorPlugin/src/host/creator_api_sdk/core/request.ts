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
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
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

export function platformError(status: number, data: Record<string, any> | null, secret = ''): Error & { httpStatus?: number; code?: string } {
  const detail = data && typeof data === 'object' ? data.error : undefined;
  const message = detail && typeof detail === 'object' && typeof detail.message === 'string' ? detail.message : undefined;
  const code = detail && typeof detail === 'object' && detail.code !== undefined ? String(detail.code) : undefined;
  const body = message ?? (data && typeof data === 'object' ? JSON.stringify(data).slice(0, 600) : undefined);
  return Object.assign(new Error(redact(`HTTP ${status}${code ? ` ${code}` : ''}${body ? `: ${body}` : ''}`, secret)), { httpStatus: status, code });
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

export async function request(
  channel: Pick<SDKChannel, 'name' | 'baseUrl' | 'apiKey'> & Partial<SDKChannel>,
  path: string,
  { method = 'GET', body, headers: extraHeaders, idempotencyKey, timeoutMs = 120000, retries = 0, signal }: RequestOptions = {},
): Promise<any> {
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
  if (body !== undefined) {
    if (body instanceof FormData) payload = body;
    else {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      payload = JSON.stringify(body);
    }
  }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const fetchImpl = channel.fetchImpl || globalThis.fetch;
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await fetchImpl(channel.baseUrl + path, {
        method,
        headers,
        body: payload,
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      signal?.throwIfAborted();
      if (attempt < retries) {
        await abortableSleep(400 * (attempt + 1), signal);
        continue;
      }
      throw Object.assign(new Error(redact(`${channel.name} ${method} ${path} failed: ${messageOf(error)}`, channel.apiKey)), { cause: error });
    }
    if ((response.status === 429 || response.status >= 500) && attempt < retries) {
      await abortableSleep(800 * (attempt + 1), signal);
      continue;
    }
    const text = await response.text();
    const data = parseBody(text);
    if (!response.ok) throw platformError(response.status, data, channel.apiKey);
    return data;
  }
}
