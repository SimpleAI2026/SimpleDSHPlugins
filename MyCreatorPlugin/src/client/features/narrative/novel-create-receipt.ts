import type { NovelTemplateId } from '../../../shared/novel-template.ts';

const STORAGE_KEY = 'mycreator.novel.create-receipts.v1';
const LIMIT = 32;
const ID = /^[A-Za-z0-9_-]{1,128}$/u;
type Receipt = { key: string; novelId: string };

async function fingerprint(input: string): Promise<string> {
  // A fingerprint is only a lookup key, never permission to continue a write.
  // Keep folder and title out of sessionStorage. SubtleCrypto is available on
  // Desktop/loopback; other HTTP hosts can still reuse a local opaque digest.
  try {
    const digest = await globalThis.crypto?.subtle?.digest('SHA-256', new TextEncoder().encode(input));
    if (digest) return `sha256:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  } catch { /* use a deterministic non-secret lookup below */ }
  let hash = 14695981039346656037n;
  for (let i = 0; i < input.length; i += 1) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(input.charCodeAt(i))) * 1099511628211n);
  }
  return `fnv64:${input.length}:${hash.toString(16)}`;
}

function receipts(): Receipt[] {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((entry): entry is Receipt => entry && typeof entry.key === 'string'
      && typeof entry.novelId === 'string' && ID.test(entry.novelId)).slice(-LIMIT);
  } catch { return []; }
}

function write(next: Receipt[]): void {
  try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(-LIMIT))); } catch { /* modal cache remains available */ }
}

export async function getNovelCreateReceipt(attempts: Map<string, string>, path: string, title: string, newId: () => string, templateId?: NovelTemplateId): Promise<Receipt> {
  // Keep legacy blank receipts compatible; template version belongs to the Host's pinned intent,
  // not this fingerprint, so a newer catalog does not turn retries into new requests.
  const key = await fingerprint(JSON.stringify(templateId === undefined ? [path, title] : [path, title, templateId]));
  const stored = receipts();
  const novelId = attempts.get(key) ?? stored.find((entry) => entry.key === key)?.novelId ?? newId();
  const receipt = { key, novelId };
  attempts.set(key, novelId);
  write([...stored.filter((entry) => entry.key !== key), receipt]);
  return receipt;
}

export function finishNovelCreateReceipt(attempts: Map<string, string>, receipt: Receipt): void {
  if (attempts.get(receipt.key) === receipt.novelId) attempts.delete(receipt.key);
  write(receipts().filter((entry) => entry.key !== receipt.key || entry.novelId !== receipt.novelId));
}
