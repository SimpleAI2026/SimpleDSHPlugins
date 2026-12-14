import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { findInspirationCase } from '../inspiration/catalog.ts';

export const INSPIRATION_IMAGE_PATH = '/api/mycreator/inspiration-image';

export interface InspirationImageDeps {
  assetsRoot: string;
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

export function createInspirationImageHandler({ assetsRoot }: InspirationImageDeps) {
  const root = resolve(assetsRoot);
  return async function handleInspirationImage(request: Request): Promise<Response> {
    if (request.method !== 'GET') return json(405, { ok: false, error: 'method-not-allowed' });
    if (!sameOrigin(request)) return json(403, { ok: false, error: 'origin-rejected' });
    const url = new URL(request.url);
    if (url.searchParams.has('url')) return json(400, { ok: false, error: 'arbitrary-url-rejected' });
    const sourceId = url.searchParams.get('sourceId')?.trim() ?? '';
    const caseId = url.searchParams.get('caseId')?.trim() ?? '';
    if (!sourceId || !caseId) return json(400, { ok: false, error: 'source-and-case-required' });
    const item = findInspirationCase(sourceId, caseId);
    if (!item) return json(404, { ok: false, error: 'case-not-found' });

    const relativePath = item.image.replace(/^\/+/, '').replace(/\.[a-z0-9]+$/i, '.webp');
    const sourceRoot = resolve(root, 'assets', 'inspiration', sourceId);
    const target = resolve(sourceRoot, relativePath);
    const rel = relative(sourceRoot, target);
    if (rel.startsWith('..') || isAbsolute(rel) || rel === '') return json(403, { ok: false, error: 'path-rejected' });
    try {
      const bytes = await readFile(target);
      if (bytes.byteLength === 0) return json(404, { ok: false, error: 'image-empty' });
      return new Response(bytes, {
        status: 200,
        headers: {
          'content-type': 'image/webp',
          'content-length': String(bytes.byteLength),
          'cache-control': 'private, max-age=86400, immutable',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      return json(404, { ok: false, error: 'local-image-missing' });
    }
  };
}
