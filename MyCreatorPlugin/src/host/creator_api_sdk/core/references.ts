import { isIP } from 'node:net';

export interface MediaReference {
  role: string;
  type: string;
  url?: string;
  file_id?: string;
  asset_id?: string;
  mime_type?: string;
}

export function referenceError(code: string, message: string) {
  return Object.assign(new Error(message), { code, submissionUnknown: false });
}

export function isNonPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const family = isIP(host);
  if (family === 4) {
    const [a = 0, b = 0, c = 0] = host.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99)))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
      || (a === 203 && b === 0 && c === 113);
  }
  if (family === 6) {
    const [first = '', second = '0'] = host.split(':');
    const a = parseInt(first, 16);
    const b = parseInt(second || '0', 16);
    // Only global unicast; reject special-purpose, mapped, transition and documentation ranges.
    return a < 0x2000 || a > 0x3fff || !Number.isFinite(a) || a === 0x2002 || a === 0x3fff
      || (a === 0x2001 && (b < 0x0200 || b === 0x0db8));
  }
  return !host.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan|home|localdomain)$/.test(host)
    || host === 'home.arpa' || host.endsWith('.home.arpa');
}

export function isNonPublicUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isNonPublicHost(parsed.hostname);
  } catch {
    return false;
  }
}

/** Lexical validation for vendor-side public URI handling, never a Host network authorization. */
export function assertPublicReferenceUrl(value: string): URL {
  if (!/^https?:\/\//i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) {
    throw referenceError('reference_source_unsupported', '参考素材必须是有效的公网 HTTP(S) URL');
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw referenceError('reference_source_unsupported', '参考素材必须是有效的公网 HTTP(S) URL');
  }
  let path: string;
  try {
    path = decodeURIComponent(parsed.pathname);
  } catch {
    throw referenceError('reference_source_unsupported', '参考素材地址包含无效编码');
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || isNonPublicHost(parsed.hostname)
    || /\/api\/mycreator(?:\/|$)/i.test(path.replace(/\\/g, '/'))) {
    throw referenceError('reference_source_unsupported', '参考素材不能使用带凭据、私网或 DSH 私有预览 URL；请重新选择图片或提供公网直链');
  }
  return parsed;
}

const IMAGE_MIME = /^(image\/(?:jpeg|jpg|png|webp|gif|bmp|tiff|heic|heif|avif|x-ms-bmp))$/i;

export function parseImageDataUrl(value: string): { mimeType: string; base64: string; byteLength: number } {
  const comma = value.indexOf(',');
  const type = /^data:(image\/[a-z0-9.+-]+);base64$/i.exec(value.slice(0, comma))?.[1]?.toLowerCase();
  const base64 = comma >= 0 ? value.slice(comma + 1) : '';
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const unpaddedLength = base64.length - padding;
  if (!type || !IMAGE_MIME.test(type) || !/^[A-Za-z0-9+/]+={0,2}$/u.test(base64)
    || unpaddedLength % 4 === 1 || (padding > 0 && base64.length % 4 !== 0)) {
    throw referenceError('invalid_reference', '参考图片 Data URL 无效；请使用带 MIME 前缀的 Base64 图片');
  }
  return { mimeType: type === 'image/jpg' ? 'image/jpeg' : type, base64, byteLength: Math.floor(unpaddedLength * 3 / 4) };
}

const ROLE_ALIASES = new Map<string, { role: string; type?: string }>([
  ['reference', { role: 'reference' }], ['ref', { role: 'reference' }],
  ['reference_image', { role: 'reference', type: 'image' }], ['refer_image', { role: 'reference', type: 'image' }],
  ['reference_video', { role: 'reference', type: 'video' }], ['reference_audio', { role: 'reference', type: 'audio' }],
  ['first_frame', { role: 'first_frame', type: 'image' }], ['first', { role: 'first_frame', type: 'image' }],
  ['last_frame', { role: 'last_frame', type: 'image' }], ['last', { role: 'last_frame', type: 'image' }],
]);
const VALID_ID = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,511}$/u;
const PROVIDER_URI = /^(?:mm_file:\/\/[A-Za-z0-9][A-Za-z0-9._~-]{0,511}|asset:\/\/[A-Za-z0-9][A-Za-z0-9._~/-]{0,1023}|oss:\/\/dashscope-instant\/[A-Za-z0-9._~/%+-]{1,1024})$/iu;

function normalizeUrl(value: string, type: string, mimeType?: string): string {
  if (/^https?:/i.test(value)) {
    assertPublicReferenceUrl(value);
    // Do not serialize the URL object back: preserve the source's signed path/query as given.
    return value.replace(/^https?:/i, (prefix) => prefix.toLowerCase());
  }
  if (/^data:/i.test(value)) {
    if (type !== 'image') throw referenceError('reference_source_unsupported', '仅图片支持内联 Data URL');
    const parsed = parseImageDataUrl(value);
    if (mimeType && parsed.mimeType !== (mimeType === 'image/jpg' ? 'image/jpeg' : mimeType)) {
      throw referenceError('invalid_reference', '参考图片 MIME 与 Data URL 不一致');
    }
    return `data:${parsed.mimeType};base64,${parsed.base64}`;
  }
  if (!PROVIDER_URI.test(value) || /(?:^|\/)\.\.(?:\/|$)/.test(value)) {
    throw referenceError('reference_source_unsupported', '无法使用该参考素材地址；本地图片请通过工作台选择或传入 Data URL');
  }
  return value.replace(/^(?:mm_file:|asset:|oss:\/\/dashscope-instant\/)/i, (prefix) => prefix.toLowerCase());
}

function normalizeReference(item: unknown): MediaReference {
  if (typeof item === 'string') {
    const value = item.trim();
    return normalizeReference(VALID_ID.test(value) ? { file_id: value } : { url: value });
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw referenceError('invalid_reference', '参考素材必须包含 URL 或一个明确的厂商文件标识');
  }
  const raw = item as Record<string, unknown>;
  const rawRole = raw.role === undefined ? 'reference' : raw.role;
  const alias = typeof rawRole === 'string' ? ROLE_ALIASES.get(rawRole.trim().toLowerCase().replace(/-/g, '_')) : undefined;
  if (!alias) throw referenceError('reference_role_unsupported', '参考素材角色不受支持');
  const type = raw.type === undefined ? alias.type ?? 'image' : raw.type;
  if (typeof type !== 'string' || !['image', 'video', 'audio'].includes(type) || (alias.type && alias.type !== type)) {
    throw referenceError('reference_role_unsupported', '参考素材角色与媒体类型不匹配');
  }
  let mimeType: string | undefined;
  if (raw.mime_type !== undefined) {
    mimeType = typeof raw.mime_type === 'string' ? raw.mime_type.trim().toLowerCase() : '';
    if (!mimeType.startsWith(`${type}/`) || !/^[a-z]+\/[a-z0-9.+-]+$/u.test(mimeType)) {
      throw referenceError('invalid_reference', '参考素材 MIME 与媒体类型不匹配');
    }
  }
  const keys = (['url', 'file_id', 'asset_id'] as const).filter((key) => raw[key] !== undefined);
  const key = keys[0];
  const source = key ? raw[key] : undefined;
  if (keys.length !== 1 || !key || typeof source !== 'string' || !source.trim()) {
    throw referenceError('invalid_reference', '每个参考素材必须且只能指定一个 URL、file_id 或 asset_id');
  }
  const value = key === 'url' ? normalizeUrl(source.trim(), type, mimeType) : source.trim();
  if (key !== 'url' && !VALID_ID.test(value)) throw referenceError('invalid_reference', '厂商文件或资产标识格式无效');
  return { role: alias.role, type, [key]: value, ...(mimeType ? { mime_type: mimeType } : {}) };
}

export function toReferences(list: unknown, signal?: AbortSignal): MediaReference[] | undefined {
  signal?.throwIfAborted();
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw referenceError('invalid_reference', '参考素材必须是列表');
  const out = Array.from(list, (item, index) => {
    signal?.throwIfAborted();
    try {
      return normalizeReference(item);
    } catch (error) {
      const issue = error as (Error & { code?: string; submissionUnknown?: boolean }) | null | undefined;
      // Only surface our own validation messages, never arbitrary property getter exceptions from SDK input.
      if (!(issue instanceof Error) || issue.submissionUnknown !== false || !issue.code) {
        throw referenceError('invalid_reference', `参考素材 #${index + 1} 格式无效`);
      }
      throw referenceError(issue.code, `参考素材 #${index + 1}：${issue.message}`);
    }
  });
  return out.length > 0 ? out : undefined;
}

export async function inlineReferences(
  references: unknown,
  signal?: AbortSignal,
): Promise<{ references: MediaReference[] | undefined; inlined: number }> {
  // Kept for provider compatibility; local ownership is resolved by Host before SDK dispatch.
  return { references: toReferences(references, signal), inlined: 0 };
}
