import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { sniffMime } from '../media/artifacts.ts';
import { isNonPublicUrl } from '../media/references.ts';

function mimeForExt(path: string, bytes: Uint8Array): string {
  const ext = extname(path).toLowerCase();
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.html' || ext === '.htm') return 'text/html; charset=utf-8';
  if (ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.md' || ext === '.txt') return 'text/plain; charset=utf-8';
  return sniffMime(bytes);
}

export async function serveAsset(
  request: Request,
  media: any,
  getDefaultWorkspace?: () => string | undefined,
  isPrivateNovelPath?: (path: string) => Promise<boolean>,
): Promise<Response> {
  const url = new URL(request.url);
  const cfg = media.getConfig();

  const remote = url.searchParams.get('url');
  if (remote !== null && remote !== '') {
    if (!cfg.allowNonLocalhostProxy) {
      return new Response('proxy disabled by configuration', { status: 403 });
    }
    if (!/^https?:\/\//i.test(remote) || !isNonPublicUrl(remote)) {
      return new Response('only non-public LAN targets are proxied', { status: 403 });
    }
    let upstream: Response;
    try {
      upstream = await fetch(remote, { signal: AbortSignal.timeout(30000) });
    } catch {
      return new Response('upstream unreachable', { status: 502 });
    }
    if (!upstream.ok) return new Response(`upstream ${upstream.status}`, { status: 502 });
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.byteLength > 64 * 1024 * 1024) return new Response('too large', { status: 413 });
    return new Response(bytes, {
      headers: {
        'content-type': upstream.headers.get('content-type') || 'application/octet-stream',
        'cache-control': 'private, max-age=300',
      },
    });
  }

  const requested = url.searchParams.get('path');
  if (requested === null || requested === '') return new Response('missing path', { status: 400 });

  const wsParam = url.searchParams.get('workspace');
  const rootDir = wsParam && wsParam.trim()
    ? resolve(wsParam.trim())
    : url.searchParams.get('scope') === 'workspace' && getDefaultWorkspace?.()
      ? resolve(getDefaultWorkspace()!)
      : media.resolveOutputDir();

  if (!existsSync(rootDir)) return new Response('not found', { status: 404 });
  const realRoot = realpathSync(resolve(rootDir));
  const target = resolve(realRoot, requested);
  const rel = relative(realRoot, target);
  if (rel.startsWith('..') || isAbsolute(rel) || rel === '') {
    return new Response('forbidden', { status: 403 });
  }
  if (!existsSync(target)) return new Response('not found', { status: 404 });
  const realTarget = realpathSync(target);
  const realRel = relative(realRoot, realTarget);
  if (realRel.startsWith('..') || isAbsolute(realRel) || realRel === '') {
    return new Response('forbidden', { status: 403 });
  }
  try {
    if (isPrivateNovelPath && (await isPrivateNovelPath(target) || await isPrivateNovelPath(realTarget))) {
      return new Response('forbidden', { status: 403 });
    }
    const bytes = await readFile(realTarget);
    return new Response(bytes, {
      headers: {
        'content-type': mimeForExt(realTarget, bytes),
        'cache-control': 'private, max-age=3600',
      },
    });
  } catch {
    return new Response('not found', { status: 404 });
  }
}
