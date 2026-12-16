import { randomUUID } from 'node:crypto';
import type { CreatorMode } from '../types.ts';
import { trimTask } from '../media/task-view.ts';
import { runPreflight } from '../workspace/preflight.ts';
import { revealDirectory } from '../media/artifacts.ts';
import { buildGameHtml, exportGameZip, importGameAsset, readWorkspaceText, scanWorkspace, scaffoldProject, writeWorkspaceText } from '../workspace/projects.ts';
import { generateDirectText, listDirectTextModels } from '../llm/direct-text.ts';
import type { InspirationStore } from '../inspiration/store.ts';
import { materializeSessionImages } from '../session/attachments.ts';


export const ROUTE_PATH = '/api/mycreator';
const SESSION_WAIT_TIMEOUT_MS = 120_000;

function requireSessionController(ctx: any, method: 'create' | 'prompt' | 'state' | 'wait'): any {
  const controller = ctx.get?.('sessionController');
  if (!controller || typeof controller[method] !== 'function') {
    throw Object.assign(new Error('当前 DSH 环境未提供会话控制器'), { code: 'session_controller_unavailable' });
  }
  return controller;
}

const ACTION_FAILURE = (error: unknown) => ({
  ok: false,
  error: {
    message: error instanceof Error ? error.message : String(error),
    code: (error as any)?.code,
  },
});

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function assistantTextFromWaitOutput(output: unknown): string {
  const records = (output as any)?.records;
  if (!Array.isArray(records) || records.length === 0) return '';
  const record = records[0];
  if (record?.type !== 'event' || record?.event?.type !== 'assistant/message') return '';
  const content = record.event.data?.message?.content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((block: any) => block?.type === 'text' && typeof block.text === 'string')
    .map((block: any) => block.text)
    .join('')
    .trim();
}

function directoryPickerCapability(ctx: any): any {
  const picker = ctx.get?.('directoryPicker') || ctx.directoryPicker;
  if (!picker || typeof picker.capability !== 'function') {
    throw Object.assign(new Error('当前 DSH 环境未提供目录选择器'), { code: 'directory_picker_unavailable' });
  }
  return picker.capability();
}

function browseDirectoryCapability(ctx: any): any {
  const capability = directoryPickerCapability(ctx);
  if (capability.kind !== 'browse') {
    throw Object.assign(new Error('当前目录选择器不支持应用内目录浏览'), { code: 'directory_browse_unsupported' });
  }
  return capability;
}

export function createRouteHandler({
  media,
  ctx,
  diag,
  configStore,
  submissions,
  uiBridge,
  inspiration,
  getDefaultWorkspace,
}: {
  media: any;
  ctx: any;
  diag: { registered: boolean; error: string | null; connection: boolean };
  configStore: any;
  submissions: any;
  uiBridge: any;
  inspiration: InspirationStore;
  getDefaultWorkspace: () => string | undefined;
}) {
  function resolveWorkspaceRoot(explicit?: unknown): string {
    if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
    const fallback = getDefaultWorkspace();
    if (fallback && fallback.trim()) return fallback.trim();
    throw Object.assign(new Error('当前未选定工作区，请先选择工作区目录'), { code: 'workspace_required' });
  }

  return async function handle(request: Request): Promise<Response> {
    try {
      const canEdit = configStore.canEditConfig(ctx);
      if (request.method === 'GET') {
        return json({
          ok: true,
          ...media.status(),
          canEditConfig: canEdit,
          ...uiBridge.getUiState(),
          defaultWorkspace: getDefaultWorkspace() || '',
        });
      }
      const body = (await request.json().catch(() => null)) as Record<string, any> | null;
      if (body === null || typeof body !== 'object') {
        return json({ ok: false, error: { message: 'invalid JSON body' } }, 400);
      }
      const action = typeof body.action === 'string' ? body.action : '';
      switch (action) {
        case 'state':
          return json({
            ok: true,
            ...media.status(),
            canEditConfig: canEdit,
            defaultWorkspace: getDefaultWorkspace() || '',
            ...uiBridge.getUiState(),
            route: { path: ROUTE_PATH, registered: diag.registered, error: diag.error, connection: diag.connection },
          });
        case 'heartbeat': {
          const heartbeat = uiBridge.recordHeartbeat({
            clientId: body.clientId,
            mainSlotReady: body.mainSlotReady,
            layoutAvailable: body.layoutAvailable,
            activePanelId: body.activePanelId,
            activeMode: body.activeMode,
            activeWorkspace: body.activeWorkspace,
            activeSessionId: body.sessionId,
          });
          return json({
            ok: true,
            heartbeat,
            ...uiBridge.getUiState(),
          });
        }
        case 'selftest':
          return json({
            ok: true,
            route: { path: ROUTE_PATH, registered: diag.registered, error: diag.error, connection: diag.connection },
            configEditor: canEdit,
            configured: media.status().configured,
            stateDir: configStore.stateDir,
            overlayPath: configStore.overlayPath,
            ...uiBridge.getUiState(),
          });
        case 'models': {
          const models = await media.listModels({
            category: body.category,
            refresh: body.refresh === true,
            channelId: typeof body.channelId === 'string' ? body.channelId : undefined,
          });
          return json({ ok: true, models, channels: media.channels() });
        }
        case 'inspirations':
          return json({ ok: true, catalog: await inspiration.catalog() });
        case 'inspiration-library': {
          const libraryId = typeof body.libraryId === 'string' ? body.libraryId.trim() : '';
          if (!libraryId) return json({ ok: false, error: { code: 'inspiration-library-required', message: 'libraryId is required' } }, 400);
          return json({ ok: true, library: await inspiration.library(libraryId) });
        }
        case 'llm_models':
          return json({ ok: true, ...await listDirectTextModels(ctx) });
        case 'llm_generate':
          return json({ ok: true, result: await generateDirectText(ctx, body, request.signal) });
        case 'prepare':
          return json({ ok: true, submission: submissions.prepare(body.submissionId, body.snapshot) });
        case 'generate': {
          try {
            const submission = await submissions.generate(body.submissionId);
            return json({ ok: true, submission, task: submission.task });
          } catch (error: any) {
            const failure = ACTION_FAILURE(error);
            // 只透传：上游可能已受理才标「待核实」，确定性失败保持可重试（A1）
            return json({ ...failure, error: { ...failure.error, submissionUnknown: error?.submissionUnknown === true } });
          }
        }
        case 'submission':
          return json({
            ok: true,
            submission: await submissions.get(body.submissionId, { includeSnapshot: body.includeSnapshot === true }),
          });
        case 'submissions': {
          const ids = [...new Set(Array.isArray(body.ids) ? body.ids : [])].slice(0, 50);
          const rows = await Promise.all(
            ids.map(async (id) => {
              try {
                return { id, submission: await submissions.get(id) };
              } catch (error) {
                return { id, error: ACTION_FAILURE(error).error };
              }
            }),
          );
          return json({ ok: true, submissions: rows });
        }
        case 'chat_works':
          return json({ ok: true, submissions: submissions.listChat() });
        case 'tasks': {
          const rows = await media.getTasks(Array.isArray(body.ids) ? body.ids : []);
          return json({
            ok: true,
            tasks: rows.map((row: any) => (row.task ? { id: row.id, task: trimTask(row.task) } : { id: row.id, error: row.error })),
          });
        }
        case 'task': {
          const task = await media.getTask(body.id);
          return json({ ok: true, task: trimTask(task) });
        }
        case 'cancel': {
          const task = await media.cancelTask(body.id);
          return json({ ok: true, task: trimTask(task) });
        }
        case 'pick_output_directory': {
          const capability = directoryPickerCapability(ctx);
          if (capability.kind === 'native') {
            const selected = await capability.pick(new AbortController().signal);
            return json({ ok: true, kind: 'native', path: selected || '', cancelled: !selected });
          }
          if (capability.kind === 'browse') return json({ ok: true, kind: 'browse' });
          return json({ ok: false, error: { code: 'directory_picker_unavailable', message: '当前目录选择器不可用' } });
        }
        case 'list_output_directory': {
          const capability = browseDirectoryCapability(ctx);
          const path = typeof body.path === 'string' && body.path.trim() ? body.path.trim() : undefined;
          const listing = await capability.list(path, new AbortController().signal);
          return json({ ok: true, ...listing });
        }
        case 'create_output_directory': {
          const capability = browseDirectoryCapability(ctx);
          if (typeof body.path !== 'string' || !body.path.trim() || typeof body.name !== 'string') {
            return json({ ok: false, error: { message: 'parent directory and folder name are required' } }, 400);
          }
          const path = await capability.createDirectory(body.path.trim(), body.name);
          return json({ ok: true, path });
        }
        case 'download': {
          const task = body.submissionId ? submissions.task(body.submissionId) : await media.getTask(body.id, body.channelId);
          const outputDir = typeof body.outputDir === 'string' ? body.outputDir : undefined;
          const result = body.submissionId
            ? await submissions.save(body.submissionId, { artifactIndex: body.artifactIndex, outputDir })
            : await media.saveArtifacts(task, { artifactIndex: body.artifactIndex, outputDir });
          let revealed = false;
          let revealError = '';
          if (body.reveal === true) {
            try {
              await revealDirectory(result.dir);
              revealed = true;
            } catch (error) {
              revealError = error instanceof Error ? error.message : String(error);
            }
          }
          return json({ ok: true, dir: result.dir, saved: result.saved, task: trimTask(task), revealed, revealError });
        }
        case 'probe': {
          const result = await media.probeConnection({
            driver: typeof body.driver === 'string' ? body.driver : undefined,
            baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl : undefined,
            apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
            channelId: typeof body.channelId === 'string' ? body.channelId : undefined,
            signal: request.signal,
          });
          const channelId = typeof body.channelId === 'string' ? body.channelId.trim() : '';
          const suppliedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
          const stored = channelId ? media.channelById(channelId) : undefined;
          const usesStoredKey = Boolean(stored?.apiKey)
            && (suppliedKey === '' || suppliedKey === stored?.apiKey);
          const verifiedPersisted = Boolean(stored && usesStoredKey)
            && configStore.markChannelVerified(stored!.id);
          return json({
            ok: true,
            ...result,
            verifiedPersisted,
            ...(verifiedPersisted ? { channels: media.channels() } : {}),
          });
        }
        case 'config': {
          const result = await configStore.saveConfig(ctx, media, body.patch);
          return json(result.data, result.status);
        }
        case 'preflight': {
          const report = await runPreflight({ refresh: body.refresh === true });
          return json({ ok: true, report });
        }
        case 'workspace_scan': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const mode = (body.mode === 'game' || body.mode === 'novel' ? body.mode : 'novel') as CreatorMode;
          return json({ ok: true, ...scanWorkspace(rootDir, mode) });
        }
        case 'workspace_read': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (typeof body.path !== 'string' || !body.path.trim()) {
            return json({ ok: false, error: { message: 'path is required' } }, 400);
          }
          return json({ ok: true, ...readWorkspaceText(rootDir, body.path.trim()) });
        }
        case 'workspace_write': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (typeof body.path !== 'string' || !body.path.trim() || typeof body.content !== 'string') {
            return json({ ok: false, error: { message: 'path and content are required' } }, 400);
          }
          return json({ ok: true, ...writeWorkspaceText(rootDir, body.path.trim(), body.content) });
        }
        case 'workspace_scaffold': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const mode = (body.mode === 'novel' ? 'novel' : 'game') as CreatorMode;
          return json({
            ok: true,
            ...scaffoldProject(rootDir, mode, {
              name: typeof body.name === 'string' ? body.name : undefined,
              title: typeof body.title === 'string' ? body.title : undefined,
              template: typeof body.template === 'string' ? body.template : undefined,
            }),
          });
        }
        case 'game_import_assets': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const project = typeof body.project === 'string' && body.project.trim() ? body.project.trim() : '';
          if (!project) return json({ ok: false, error: { message: 'project is required' } }, 400);
          const assets = Array.isArray(body.assets) ? body.assets.slice(0, 24) : [];
          const imported: Array<{ path: string; name: string; bytes: number; kind: string }> = [];
          for (const asset of assets) {
            const artifactIndex = Number.isInteger(asset?.artifactIndex) ? asset.artifactIndex : undefined;
            const result = asset?.submissionId
              ? await submissions.save(asset.submissionId, { artifactIndex })
              : await media.saveArtifacts(await media.getTask(asset?.id, asset?.channelId), { artifactIndex });
            const saved = (result.saved || []).find((row: any) => row.path && !row.error && (artifactIndex === undefined || row.index === artifactIndex));
            if (!saved) {
              const detail = (result.saved || []).find((row: any) => row.error)?.error || '素材没有可下载产物';
              throw Object.assign(new Error(detail), { code: 'asset_import_failed' });
            }
            const copied = importGameAsset(rootDir, project, saved.path, `${asset.submissionId || asset.id || 'media'}-${saved.index}`);
            imported.push({ ...copied, kind: saved.kind || asset.kind || 'image' });
          }
          return json({ ok: true, assets: imported });
        }
        case 'game_build': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const project = typeof body.project === 'string' && body.project.trim() ? body.project.trim() : '.';
          const built = buildGameHtml(rootDir, project);
          return json({ ok: true, ...built });
        }
        case 'game_export_zip': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          const project = typeof body.project === 'string' && body.project.trim() ? body.project.trim() : '.';
          const exported = exportGameZip(rootDir, project);
          return json({ ok: true, ...exported });
        }
        case 'session_prepare_images': {
          const images = await materializeSessionImages({
            images: body.images,
            workspace: typeof body.workspace === 'string' ? body.workspace : undefined,
            stateDir: configStore.stateDir,
            outputDir: media.resolveOutputDir(),
            signal: request.signal,
          });
          return json({ ok: true, images });
        }
        case 'session_create': {
          const controller = requireSessionController(ctx, 'create');
          const workspace = typeof body.workspace === 'string' ? body.workspace.trim() : '';
          let requestArgs: Record<string, unknown> = {};
          if (workspace) {
            let resolvedWorkspace: any;
            try {
              const registry = ctx.get?.('workspaceRegistry');
              if (typeof registry?.resolveByPath === 'function') {
                resolvedWorkspace = await registry.resolveByPath(workspace);
              }
            } catch {
              resolvedWorkspace = undefined;
            }
            requestArgs = resolvedWorkspace?.id
              ? { workspaceId: resolvedWorkspace.id }
              : { cwd: workspace };
          }
          const created = await controller.create(requestArgs);
          const sessionId = typeof created?.sessionId === 'string' ? created.sessionId.trim() : '';
          if (!sessionId) {
            throw Object.assign(new Error('会话创建未返回 sessionId'), { code: 'session_create_failed' });
          }
          return json({ ok: true, sessionId });
        }
        case 'session_prompt': {
          const prompt = typeof body.prompt === 'string' ? body.prompt : '';
          const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
          if (!prompt.trim()) return json({ ok: false, error: { message: 'prompt is required' } }, 400);
          if (!sessionId) return json({ ok: false, error: { message: 'sessionId is required' } }, 400);
          const controller = requireSessionController(ctx, 'prompt');
          const state = await requireSessionController(ctx, 'state').state({ sessionId }, request.signal);
          const beforeSeq = state?.cursor;
          if (!Number.isSafeInteger(beforeSeq)) {
            throw Object.assign(new Error('会话状态未返回有效 cursor'), { code: 'session_state_invalid' });
          }
          const requestId = typeof body.requestId === 'string' && body.requestId.trim()
            ? body.requestId.trim()
            : randomUUID();
          await controller.prompt({
            requestId,
            sessionId,
            mode: 'queue',
            content: [{ type: 'text', text: prompt }],
          }, request.signal);
          return json({ ok: true, accepted: true, sessionId, requestId, beforeSeq });
        }
        case 'session_wait': {
          const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
          if (!sessionId) return json({ ok: false, error: { message: 'sessionId is required' } }, 400);
          const afterSeq = body.afterSeq;
          if (!Number.isSafeInteger(afterSeq) || afterSeq < -1) {
            return json({ ok: false, error: { message: 'afterSeq must be an integer greater than or equal to -1' } }, 400);
          }
          const controller = requireSessionController(ctx, 'wait');
          const result = await controller.wait({
            sessionId,
            afterSeq,
            timeoutMs: SESSION_WAIT_TIMEOUT_MS,
            maxMessages: 1,
          }, request.signal);
          const reason = typeof result?.reason === 'string' ? result.reason : 'incomplete';
          if (reason === 'idle') {
            const text = assistantTextFromWaitOutput(result?.output);
            if (text) return json({ ok: true, completed: true, reason: 'idle', sessionId, text });
            return json({ ok: true, completed: false, reason: 'empty', sessionId });
          }
          return json({ ok: true, completed: false, reason, sessionId });
        }
        default:
          return json({ ok: false, error: { message: `unknown action: ${action}` } }, 400);
      }
    } catch (error) {
      return json(ACTION_FAILURE(error));
    }
  };
}
