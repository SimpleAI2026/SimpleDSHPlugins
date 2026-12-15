import type { InspirationStore } from '../inspiration/store.ts';

export const INSPIRATION_IMAGE_PATH = '/api/mycreator/inspiration-image';

export interface InspirationImageDeps {
  inspiration: InspirationStore;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export function createInspirationImageHandler({ inspiration }: InspirationImageDeps) {
  return async function handleInspirationImage(request: Request): Promise<Response> {
    if (request.method !== 'GET') return json(405, { ok: false, error: 'method-not-allowed' });
    if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin-rejected' });
    const url = new URL(request.url);
    if (url.searchParams.has('url')) return json(400, { ok: false, error: 'arbitrary-url-rejected' });
    const variant = url.searchParams.get('variant');
    if (variant !== null && variant !== 'image' && variant !== 'thumbnail') {
      return json(400, { ok: false, error: 'invalid-image-variant' });
    }
    const libraryId = url.searchParams.get('libraryId')?.trim() ?? '';
    const caseId = url.searchParams.get('caseId')?.trim() ?? '';
    if (!libraryId || !caseId) return json(400, { ok: false, error: 'library-and-case-required' });
    try {
      const bytes = variant === 'thumbnail'
        ? await inspiration.localThumbnail(libraryId, caseId)
        : await inspiration.localImage(libraryId, caseId);
      if (bytes.byteLength === 0) return json(404, { ok: false, error: 'image-empty' });
      return new Response(new Uint8Array(bytes), {
        status: 200,
        headers: {
          'content-type': 'image/webp',
          'content-length': String(bytes.byteLength),
          'cache-control': 'private, max-age=86400, immutable',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch (error) {
      const code = (error as any)?.code;
      if (code === 'inspiration-library-not-found' || code === 'inspiration-case-not-found' || code === 'inspiration-image-not-local' || code === 'inspiration-thumbnail-not-found') {
        return json(404, { ok: false, error: code });
      }
      return json(500, { ok: false, error: code ?? 'inspiration-image-failed' });
    }
  };
}
