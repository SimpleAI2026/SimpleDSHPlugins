import { providerEventSchema, type ProviderEvent } from '../../shared/runtime-protocol/index.ts';
import { redactText } from '../secrets.ts';

export interface BoundedProviderEvent {
  event: ProviderEvent;
  truncated: boolean;
  omittedBytes: number;
}

function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value));
}

function truncatePrefix(text: string, maxBytes: number): string {
  const buffer = Buffer.from(text);
  if (buffer.length <= maxBytes) return text;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let trim = 0; trim <= Math.min(3, maxBytes); trim += 1) {
    try {
      return decoder.decode(buffer.subarray(0, maxBytes - trim));
    } catch {
      if (trim === 3 || trim === maxBytes) break;
    }
  }
  return buffer.subarray(0, maxBytes).toString('utf8');
}

function redactStrings<T>(value: T, secrets: string[]): T {
  if (typeof value === 'string') return redactText(value, secrets) as T;
  if (Array.isArray(value)) return value.map((item) => redactStrings(item, secrets)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactStrings(item, secrets)])) as T;
  }
  return value;
}

interface StringLocation {
  value: string;
  replace(value: string): void;
}

const IDENTITY_FIELDS = new Set(['type', 'providerType', 'callId', 'tool', 'model', 'status', 'code']);

function stringLocations(value: unknown, root = true): StringLocation[] {
  if (!value || typeof value !== 'object') return [];
  const locations: StringLocation[] = [];
  for (const [key, item] of Object.entries(value)) {
    const replace = (next: string) => { (value as Record<string, unknown>)[key] = next; };
    if (typeof item === 'string' && (!root || !IDENTITY_FIELDS.has(key))) locations.push({ value: item, replace });
    else if (item && typeof item === 'object') locations.push(...stringLocations(item, false));
  }
  return locations;
}

function shrinkString(value: string, targetBytes: number): string {
  if (targetBytes <= 1) return '';
  const next = `${truncatePrefix(value, Math.max(0, targetBytes - 1))}…`;
  return jsonBytes(next) <= jsonBytes(value) && next !== value ? next : '';
}

export function boundProviderEvent(event: ProviderEvent, maxBytes = 262144): BoundedProviderEvent {
  if (!Number.isInteger(maxBytes) || maxBytes < 64) throw new Error('Provider event byte budget must be an integer >= 64');
  const originalBytes = jsonBytes(event);
  if (originalBytes <= maxBytes) return { event, truncated: false, omittedBytes: 0 };
  let bounded = JSON.parse(JSON.stringify(event)) as ProviderEvent;
  for (let pass = 0; pass < 100 && jsonBytes(bounded) > maxBytes; pass += 1) {
    const locations = stringLocations(bounded).sort((a, b) => jsonBytes(b.value) - jsonBytes(a.value));
    const target = locations[0];
    if (!target) break;
    const current = target.value;
    const excess = jsonBytes(bounded) - maxBytes;
    const next = shrinkString(current, Math.max(0, jsonBytes(current) - excess - 8));
    if (next === current) break;
    target.replace(next);
  }
  if (jsonBytes(bounded) > maxBytes) {
    bounded = {
      type: 'unknown',
      providerType: 'oversized-event',
      raw: { originalType: event.type, diagnostic: `Provider event exceeded ${maxBytes} bytes` },
    };
  }
  if (jsonBytes(bounded) > maxBytes) throw new Error('Provider event identity exceeds the byte budget');
  return {
    event: bounded,
    truncated: true,
    omittedBytes: Math.max(1, originalBytes - jsonBytes(bounded)),
  };
}

export function normalizeProviderEvent(
  input: unknown,
  options: { maxBytes?: number; secrets?: Iterable<string> } = {},
): BoundedProviderEvent {
  const parsed = providerEventSchema.parse(input);
  const redacted = redactStrings(parsed, [...options.secrets ?? []]);
  return boundProviderEvent(redacted, options.maxBytes);
}
