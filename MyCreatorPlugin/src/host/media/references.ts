export { toReferences, inlineReferences, type MediaReference } from '../creator_api_sdk/core/references.ts';

// Existing preview proxy opt-in allowlist; do not broaden it with the stricter SDK URL classifier.
export function isNonPublicHost(hostname: string): boolean {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host === '') return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (host === '0.0.0.0' || host === '::' || host === '::1') return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  return /^(fc|fd|fe8|fe9|fea|feb)/.test(host);
}

export function isNonPublicUrl(value: string): boolean {
  if (typeof value !== 'string' || value === '') return false;
  if (value.startsWith('data:')) return false;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  return isNonPublicHost(parsed.hostname);
}
