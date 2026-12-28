import fs from 'node:fs/promises';
import path from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection';
import {
  API_PATH,
  COMPAT_PROFILE_VERSION,
  CONTRACT_VERSION,
  type ExposedThemeId,
  type ThemeParams,
  type WxRequest,
  type WxResponse,
} from '../shared/contracts.ts';
import { EXPOSED_THEMES, validateThemeId, validateThemeParams } from '../shared/themes.ts';
import type { WechatArticleConfig } from './config.ts';
import { WxError, toWxErrorEnvelope } from './errors.ts';
import {
  readAuthorizedLocalBitmap,
  readMarkdownFile,
  replaceMarkdownIfVersion,
  writeNewFileCreateIfAbsent,
} from './fs-boundary.ts';
import { renderArticleOnHost } from './renderer.ts';
import type { DraftStore } from './storage.ts';

function jsonResponse(body: WxResponse, status = 200): Response {
  return new Response(JSON.stringify({ compatProfileVersion: COMPAT_PROFILE_VERSION, ...body }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function createWechatApiHandler(options: {
  config: WechatArticleConfig;
  draftStore: DraftStore;
  panelAuthorizedDirs: Set<string>;
}) {
  const { config, draftStore, panelAuthorizedDirs } = options;

  return async (request: Request): Promise<Response> => {
    let req: WxRequest;
    try {
      req = (await request.json()) as WxRequest;
      if (!req || typeof req !== 'object' || typeof req.action !== 'string') {
        throw new WxError('INVALID_INPUT', 'Malformed JSON request');
      }
      if (req.contractVersion !== CONTRACT_VERSION) {
        throw new WxError('INVALID_INPUT', `Unsupported contractVersion: ${String(req.contractVersion)}`);
      }
    } catch (cause) {
      return jsonResponse({ ok: false, error: toWxErrorEnvelope(cause) }, 400);
    }

    const p = (req.payload ?? {}) as Record<string, unknown>;

    try {
      switch (req.action) {
        case 'themes.list': {
          return jsonResponse({ ok: true, result: { themes: EXPOSED_THEMES, defaultTheme: config.defaultTheme } });
        }
        case 'draft.get': {
          const draft = draftStore.getDraft();
          return jsonResponse({ ok: true, revision: draft.revision, result: draft });
        }
        case 'draft.save': {
          const themeId = validateThemeId(String(p.themeId ?? config.defaultTheme));
          const themeParams = validateThemeParams((p.themeParams ?? {}) as ThemeParams);
          const expectedRevision = typeof p.expectedRevision === 'number' ? p.expectedRevision : undefined;
          const saved = await draftStore.saveDraft(
            {
              markdown: String(p.markdown ?? ''),
              sourcePath: typeof p.sourcePath === 'string' && p.sourcePath.trim() ? p.sourcePath.trim() : undefined,
              themeId,
              themeParams,
              linkToFootnote: typeof p.linkToFootnote === 'boolean' ? p.linkToFootnote : config.linkToFootnote,
            },
            expectedRevision,
          );
          return jsonResponse({ ok: true, revision: saved.revision, result: saved });
        }
        case 'article.check': {
          const rendered = await renderArticleOnHost(
            {
              markdown: String(p.markdown ?? ''),
              sourcePath: typeof p.sourcePath === 'string' ? p.sourcePath : undefined,
              themeId: validateThemeId(String(p.themeId ?? config.defaultTheme)) as ExposedThemeId,
              themeParams: validateThemeParams((p.themeParams ?? {}) as ThemeParams),
              linkToFootnote: typeof p.linkToFootnote === 'boolean' ? p.linkToFootnote : config.linkToFootnote,
            },
            config,
            { signal: request.signal },
          );
          return jsonResponse({
            ok: true,
            result: {
              title: rendered.title,
              themeId: rendered.themeId,
              diagramStatus: rendered.diagramStatus,
              selfContained: rendered.selfContained,
              diagnostics: rendered.diagnostics,
              assets: rendered.assets,
            },
          });
        }
        case 'file.open': {
          const filePath = String(p.path ?? '').trim();
          if (!filePath) throw new WxError('INVALID_INPUT', 'File path is required');
          const file = await readMarkdownFile(filePath, config.maxSourceBytes);
          // Authorize parent directory for panel-only local image preview (NEVER leaked to Agent tools)
          panelAuthorizedDirs.add(path.dirname(file.realPath));
          return jsonResponse({
            ok: true,
            result: {
              path: file.realPath,
              content: file.content,
              version: file.version,
              sizeBytes: file.sizeBytes,
            },
          });
        }
        case 'file.save': {
          const filePath = String(p.path ?? '').trim();
          const expectedVersion = String(p.expectedVersion ?? '');
          if (!filePath || !expectedVersion) {
            throw new WxError('INVALID_INPUT', 'path and expectedVersion are required');
          }
          const saved = await replaceMarkdownIfVersion(filePath, String(p.content ?? ''), expectedVersion, config.maxSourceBytes);
          return jsonResponse({ ok: true, result: { path: path.resolve(filePath), ...saved } });
        }
        case 'file.saveAs': {
          const filePath = String(p.path ?? '').trim();
          if (!filePath) throw new WxError('INVALID_INPUT', 'path is required');
          const written = await writeNewFileCreateIfAbsent(filePath, String(p.content ?? ''));
          const real = await fs.realpath(written.path);
          panelAuthorizedDirs.add(path.dirname(real));
          const readBack = await readMarkdownFile(real, config.maxSourceBytes);
          return jsonResponse({ ok: true, result: { path: real, version: readBack.version, sizeBytes: readBack.sizeBytes } });
        }
        case 'asset.read': {
          const sourcePath = String(p.sourcePath ?? '').trim();
          const relImage = String(p.imagePath ?? '').trim();
          if (!sourcePath || !relImage) throw new WxError('INVALID_INPUT', 'sourcePath and imagePath are required');
          const baseDir = await fs.realpath(path.dirname(path.resolve(sourcePath))).catch(() => '');
          if (!baseDir || !panelAuthorizedDirs.has(baseDir)) {
            throw new WxError('PATH_OUTSIDE_SCOPE', 'Image directory is not authorized for panel preview');
          }
          const bitmap = await readAuthorizedLocalBitmap(baseDir, relImage, config.maxImageBytes);
          return jsonResponse({ ok: true, result: bitmap });
        }
        case 'export.html': {
          const targetPath = String(p.outputPath ?? '').trim();
          const documentHtml = String(p.documentHtml ?? '');
          if (!targetPath || !documentHtml) {
            throw new WxError('INVALID_INPUT', 'outputPath and documentHtml are required');
          }
          if (Buffer.byteLength(documentHtml, 'utf8') > config.maxOutputBytes) {
            throw new WxError('OUTPUT_TOO_LARGE', 'Export HTML exceeds maxOutputBytes');
          }
          const written = await writeNewFileCreateIfAbsent(targetPath, documentHtml);
          return jsonResponse({ ok: true, result: written });
        }
        default:
          throw new WxError('INVALID_INPUT', `Unknown action: ${String(req.action)}`);
      }
    } catch (cause) {
      const env = toWxErrorEnvelope(cause);
      const status =
        env.code === 'NOT_FOUND'
          ? 404
          : env.code === 'FILE_EXISTS' || env.code === 'DRAFT_CONFLICT' || env.code === 'STALE_VERSION'
            ? 409
            : env.code === 'PATH_OUTSIDE_SCOPE' || env.code === 'SYMLINK_FORBIDDEN'
              ? 403
              : env.code === 'INVALID_INPUT' || env.code === 'UNKNOWN_THEME' || env.code === 'INVALID_THEME_PARAM'
                ? 400
                : 500;
      return jsonResponse({ ok: false, error: env }, status);
    }
  };
}

export function registerWechatRoutes(ctx: Context, options: {
  config: WechatArticleConfig;
  draftStore: DraftStore;
  panelAuthorizedDirs: Set<string>;
}) {
  const handler = createWechatApiHandler(options);
  let disposeRoute: (() => Promise<void>) | null = null;

  const install = (scope: Context) => {
    if (disposeRoute) return;
    const connection = scope.get('connection') as unknown as HostConnectionHandle | undefined;
    if (!connection || typeof connection.fetch?.register !== 'function') return;
    disposeRoute = connection.fetch.register({
      path: API_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: handler,
    });
  };

  install(ctx);
  ctx.inject(['connection'], (scope) => install(scope));

  return {
    async dispose() {
      const remove = disposeRoute;
      disposeRoute = null;
      if (remove) await remove();
    },
  };
}
