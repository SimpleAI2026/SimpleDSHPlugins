import fs from 'node:fs/promises';
import path from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection';
import {
  API_PATH,
  COMPAT_PROFILE_VERSION,
  CONTRACT_VERSION,
  type DraftSavePatch,
  type DraftStyle,
  type ExposedThemeId,
  type FileOpenResult,
  type ThemeParams,
  type TitleMode,
  type WxRequest,
  type WxResponse,
} from '../shared/contracts.ts';
import { deriveDraftTitle } from '../shared/draft-utils.ts';
import { EXPOSED_THEMES, validateThemeId, validateThemeParams } from '../shared/themes.ts';
import type { WechatArticleConfig } from './config.ts';
import { WxError, toWxErrorEnvelope } from './errors.ts';
import {
  readAuthorizedLocalBitmap,
  readMarkdownFile,
  replaceMarkdownIfVersion,
  writeNewFileCreateIfAbsent,
} from './fs-boundary.ts';
import { browseFolder, listMarkdownFiles, pickFolder, type DirectoryPickerLike } from './folders.ts';
import { renderArticleOnHost } from './renderer.ts';
import type { DraftStore } from './storage.ts';

function jsonResponse(body: WxResponse, status = 200): Response {
  return new Response(JSON.stringify({ compatProfileVersion: COMPAT_PROFILE_VERSION, ...body }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new WxError('INVALID_INPUT', `${field} must be a string`);
  return value;
}

function requireRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new WxError('INVALID_INPUT', 'expectedRevision must be a positive integer');
  }
  return value;
}

function parseStyle(raw: unknown): DraftStyle {
  if (!raw || typeof raw !== 'object') throw new WxError('INVALID_INPUT', 'style must be an object');
  const style = raw as Record<string, unknown>;
  const themeId = validateThemeId(String(style.themeId ?? ''));
  const themeParams = validateThemeParams((style.themeParams ?? {}) as ThemeParams);
  if (typeof style.linkToFootnote !== 'boolean') throw new WxError('INVALID_INPUT', 'style.linkToFootnote must be a boolean');
  return { themeId, themeParams, linkToFootnote: style.linkToFootnote };
}

function parsePatch(raw: unknown, config: WechatArticleConfig): DraftSavePatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WxError('INVALID_INPUT', 'patch must be an object');
  const r = raw as Record<string, unknown>;
  const patch: DraftSavePatch = {};
  if ('markdown' in r) patch.markdown = requireString(r.markdown, 'patch.markdown');
  if ('title' in r) patch.title = requireString(r.title, 'patch.title');
  if ('titleMode' in r) {
    if (r.titleMode !== 'auto' && r.titleMode !== 'manual') throw new WxError('INVALID_INPUT', 'patch.titleMode must be auto or manual');
    patch.titleMode = r.titleMode as TitleMode;
  }
  if ('sourcePath' in r) {
    if (r.sourcePath === null) patch.sourcePath = null;
    else patch.sourcePath = requireString(r.sourcePath, 'patch.sourcePath').trim() || undefined;
  }
  if ('themeId' in r) patch.themeId = validateThemeId(requireString(r.themeId, 'patch.themeId'));
  if ('themeParams' in r) patch.themeParams = validateThemeParams(r.themeParams as ThemeParams);
  if ('linkToFootnote' in r) {
    if (typeof r.linkToFootnote !== 'boolean') throw new WxError('INVALID_INPUT', 'patch.linkToFootnote must be a boolean');
    patch.linkToFootnote = r.linkToFootnote;
  }
  void config;
  return patch;
}

export function createWechatApiHandler(options: {
  config: WechatArticleConfig;
  draftStore: DraftStore;
  panelAuthorizedDirs: Set<string>;
  getDirectoryPicker?: () => DirectoryPickerLike | undefined;
}) {
  const { config, draftStore, panelAuthorizedDirs } = options;
  const picker = () => options.getDirectoryPicker?.();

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
    const optionalId = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : undefined;

    try {
      switch (req.action) {
        case 'themes.list': {
          return jsonResponse({ ok: true, result: { themes: EXPOSED_THEMES, defaultTheme: config.defaultTheme } });
        }
        case 'draft.list': {
          const state = await draftStore.getLibraryState();
          return jsonResponse({ ok: true, result: state });
        }
        case 'draft.get': {
          const draft = await draftStore.getDraft(optionalId);
          const ui = await draftStore.getUi();
          return jsonResponse({ ok: true, revision: draft?.revision, result: { draft, ui } });
        }
        case 'draft.create': {
          const style = p.style !== undefined ? parseStyle(p.style) : undefined;
          const markdown = p.markdown !== undefined ? requireString(p.markdown, 'markdown') : undefined;
          const title = p.title !== undefined ? requireString(p.title, 'title') : undefined;
          const sourcePath = typeof p.sourcePath === 'string' && p.sourcePath.trim() ? p.sourcePath.trim() : undefined;
          const draft = await draftStore.createDraft({ style, markdown, title, sourcePath });
          const state = await draftStore.getLibraryState();
          return jsonResponse({ ok: true, revision: draft.revision, result: { draft, ...state } });
        }
        case 'draft.save': {
          const expectedRevision = requireRevision(p.expectedRevision);
          const patch = parsePatch(p.patch, config);
          const saved = await draftStore.saveDraft(optionalId, expectedRevision, patch);
          return jsonResponse({ ok: true, revision: saved.revision, result: { draft: saved } });
        }
        case 'draft.rename': {
          if (!optionalId) throw new WxError('INVALID_INPUT', 'id is required');
          const id = optionalId;
          const expectedRevision = requireRevision(p.expectedRevision);
          const title = requireString(p.title, 'title');
          const draft = await draftStore.renameDraft(id, expectedRevision, title);
          return jsonResponse({ ok: true, revision: draft.revision, result: { draft } });
        }
        case 'draft.delete': {
          if (!optionalId) throw new WxError('INVALID_INPUT', 'id is required');
          const expectedRevision = requireRevision(p.expectedRevision);
          const result = await draftStore.deleteDraft(optionalId, expectedRevision);
          return jsonResponse({ ok: true, result });
        }
        case 'draft.setActive': {
          if (!optionalId) throw new WxError('INVALID_INPUT', 'id is required');
          const activeDraftId = await draftStore.setActive(optionalId);
          return jsonResponse({ ok: true, result: { activeDraftId } });
        }
        case 'prefs.save': {
          const ui = await draftStore.saveUi({ previewDeviceId: requireString(p.previewDeviceId, 'previewDeviceId') });
          return jsonResponse({ ok: true, result: { ui } });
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
        case 'folder.pick': {
          return jsonResponse({ ok: true, result: await pickFolder(picker(), request.signal) });
        }
        case 'folder.browse': {
          const target = typeof p.path === 'string' && p.path.trim() ? p.path : undefined;
          return jsonResponse({ ok: true, result: await browseFolder(picker(), target, request.signal) });
        }
        case 'folder.files': {
          return jsonResponse({ ok: true, result: await listMarkdownFiles(requireString(p.path, 'path')) });
        }
        case 'file.open': {
          const filePath = String(p.path ?? '').trim();
          if (!filePath) throw new WxError('INVALID_INPUT', 'File path is required');
          const file = await readMarkdownFile(filePath, config.maxSourceBytes);
          // 授权面板读取同目录本地图片预览（不泄露给 Agent 工具）
          panelAuthorizedDirs.add(path.dirname(file.realPath));
          const result = await openFileIntoLibrary(draftStore, file, p);
          return jsonResponse({ ok: true, revision: result.draft.revision, result });
        }
        case 'file.save': {
          const filePath = String(p.path ?? '').trim();
          const expectedVersion = String(p.expectedVersion ?? '');
          if (!filePath || !expectedVersion) {
            throw new WxError('INVALID_INPUT', 'path and expectedVersion are required');
          }
          const draftId = typeof p.draftId === 'string' && p.draftId.trim() ? p.draftId.trim() : undefined;
          // 先确认草稿确实绑定到这个文件，避免把版本记到别的草稿上。
          let boundPath: string | undefined;
          if (draftId) {
            const draft = await draftStore.getDraft(draftId);
            if (!draft) throw new WxError('NOT_FOUND', '草稿不存在');
            const real = await fs.realpath(filePath).catch(() => path.resolve(filePath));
            if (draft.sourcePath !== real) throw new WxError('INVALID_INPUT', 'path does not match the draft source file');
            boundPath = real;
          }
          const saved = await replaceMarkdownIfVersion(filePath, String(p.content ?? ''), expectedVersion, config.maxSourceBytes);
          const draft = draftId && boundPath ? await draftStore.bindFile(draftId, boundPath, saved.version) : undefined;
          return jsonResponse({ ok: true, result: { path: path.resolve(filePath), ...saved, ...(draft ? { draft } : {}) } });
        }
        case 'file.saveAs': {
          const filePath = String(p.path ?? '').trim();
          if (!filePath) throw new WxError('INVALID_INPUT', 'path is required');
          const draftId = typeof p.draftId === 'string' && p.draftId.trim() ? p.draftId.trim() : undefined;
          if (draftId && !(await draftStore.getDraft(draftId))) throw new WxError('NOT_FOUND', '草稿不存在');
          const written = await writeNewFileCreateIfAbsent(filePath, String(p.content ?? ''));
          const real = await fs.realpath(written.path);
          panelAuthorizedDirs.add(path.dirname(real));
          const readBack = await readMarkdownFile(real, config.maxSourceBytes);
          const draft = draftId ? await draftStore.bindFile(draftId, real, readBack.version) : undefined;
          return jsonResponse({ ok: true, result: { path: real, version: readBack.version, sizeBytes: readBack.sizeBytes, ...(draft ? { draft } : {}) } });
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
                : env.code === 'STORAGE_UNAVAILABLE'
                  ? 503
                  : 500;
      return jsonResponse({ ok: false, error: env }, status);
    }
  };
}

/**
 * 打开本地文件与草稿库的绑定规则：
 * - 已有绑定同一真实路径的草稿：不直接覆盖，返回 status=existing 让用户选择；
 *   resolution='disk' 用磁盘内容替换现有草稿；resolution='draft' 仅激活已有草稿。
 * - 没有绑定：新建一份绑定草稿并设为活动草稿。
 */
async function openFileIntoLibrary(
  store: DraftStore,
  file: { realPath: string; content: string; version: string },
  p: Record<string, unknown>,
): Promise<FileOpenResult> {
  // 多份草稿可能绑定同一文件，调用方指明草稿时以它为准。
  const requested = typeof p.draftId === 'string' && p.draftId ? await store.getDraft(p.draftId) : null;
  const existing = requested?.sourcePath === file.realPath ? requested : await store.findDraftBySourcePath(file.realPath);
  const resolution = p.resolution;
  if (existing) {
    if (resolution === 'disk') {
      const expectedRevision = requireRevision(p.expectedRevision);
      await store.saveDraft(existing.id, expectedRevision, {
        markdown: file.content,
        sourcePath: file.realPath,
        title: existing.titleMode === 'manual' ? existing.title : deriveDraftTitle(file.content),
        titleMode: existing.titleMode,
      });
      const saved = await store.bindFile(existing.id, file.realPath, file.version);
      await store.setActive(existing.id);
      return { status: 'existing', draftId: existing.id, path: file.realPath, draft: saved, file: { content: file.content, version: file.version } };
    }
    if (resolution === 'draft') {
      await store.setActive(existing.id);
      // 有版本记录时保留旧版本，期间的外部修改仍能被识别；没有记录的旧草稿以当前磁盘版本为起点。
      const draft = existing.sourceVersion
        ? await store.getDraft(existing.id)
        : await store.bindFile(existing.id, file.realPath, file.version);
      return { status: 'existing', draftId: existing.id, path: file.realPath, draft: draft!, file: { content: file.content, version: file.version } };
    }
    if (resolution !== undefined) throw new WxError('INVALID_INPUT', `Unsupported file.open resolution: ${String(resolution)}`);
    return { status: 'existing', draftId: existing.id, path: file.realPath, draft: existing, file: { content: file.content, version: file.version } };
  }
  if (resolution !== undefined) throw new WxError('INVALID_INPUT', 'No draft is bound to this file path');
  const style = p.style !== undefined ? parseStyle(p.style) : undefined;
  const draft = await store.createDraft({ style, markdown: file.content, sourcePath: file.realPath, sourceVersion: file.version });
  return { status: 'created', draftId: draft.id, path: file.realPath, draft, file: { content: file.content, version: file.version } };
}

export function registerWechatRoutes(ctx: Context, options: {
  config: WechatArticleConfig;
  draftStore: DraftStore;
  panelAuthorizedDirs: Set<string>;
  getDirectoryPicker?: () => DirectoryPickerLike | undefined;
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
