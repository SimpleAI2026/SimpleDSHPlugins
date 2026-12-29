import { randomUUID } from 'node:crypto';
import { resolve as absolute } from 'node:path';
import { trimTask } from '../media/task-view.ts';
import { runPreflight } from '../workspace/preflight.ts';
import { revealDirectory } from '../media/artifacts.ts';
import { buildGameHtml, exportGameZip, importGameAsset, readWorkspaceText, resolveInsideRoot, scanWorkspace, scaffoldProject, writeWorkspaceText } from '../workspace/projects.ts';
import { generateDirectText, listDirectTextModels } from '../llm/direct-text.ts';
import { agentModelPreference, applyAgentModel, listAgentModels } from '../llm/agent-model.ts';
import type { InspirationStore } from '../inspiration/store.ts';
import { materializeSessionImages } from '../session/attachments.ts';
import { COLLABORATION_SESSION_WAIT_MS, isDshSessionWaitDeadline } from '../session/wait-budget.ts';
import type { createMediaPreferencesStore } from '../config/media-preferences.ts';
import type { createNovelLibrary } from '../novel/library.ts';
import type { createNovelSessions } from '../novel/sessions.ts';
import { NovelError } from '../novel/errors.ts';
import { assertNovelPipelineTree, readNovelEditorFile, writeNovelEditorFile } from '../novel/files.ts';
import { committedChapterSummary } from '../novel/library-chapters.ts';
import { novelTemplateOutline } from '../novel/templates.ts';


export const ROUTE_PATH = '/api/mycreator';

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
    ...((error as any)?.details === undefined ? {} : { details: (error as any).details }),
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
  autoSave,
  uiBridge,
  inspiration,
  novel,
  novelLibrary,
  novelSessions,
  mediaPreferences,
  getDefaultWorkspace,
}: {
  media: any;
  ctx: any;
  diag: { registered: boolean; error: string | null; connection: boolean };
  configStore: any;
  submissions: any;
  autoSave?: any;
  uiBridge: any;
  inspiration: InspirationStore;
  novel: any;
  novelLibrary: ReturnType<typeof createNovelLibrary>;
  novelSessions: ReturnType<typeof createNovelSessions>;
  mediaPreferences?: ReturnType<typeof createMediaPreferencesStore>;
  getDefaultWorkspace: () => string | undefined;
}) {
  function resolveWorkspaceRoot(explicit?: unknown): string {
    if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
    const fallback = getDefaultWorkspace();
    if (fallback && fallback.trim()) return fallback.trim();
    throw Object.assign(new Error('当前未选定工作区，请先选择工作区目录'), { code: 'workspace_required' });
  }

  async function resolveNovelRoot(id: unknown, write = false) {
    const { path } = await novelLibrary.resolve(id, { write });
    assertNovelPipelineTree(path);
    return path;
  }

  async function assertNotNovelPath(workspace: string, path: string) {
    const target = resolveInsideRoot(workspace, path);
    if (await novelLibrary.containsPath(absolute(workspace, path)) || await novelLibrary.containsPath(target)) {
      throw new NovelError('novel_library_required', '请通过已登记作品访问小说文件');
    }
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
            ackSeq: body.ackSeq,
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
        case 'agent_models':
          return json({ ok: true, ...await listAgentModels(ctx) });
        case 'llm_generate':
          return json({ ok: true, result: await generateDirectText(ctx, body, request.signal) });
        case 'media_preferences':
        case 'media_preferences_write': {
          if (!mediaPreferences) throw Object.assign(new Error('媒体偏好存储不可用'), { code: 'media_preferences_unavailable' });
          const preferences = action === 'media_preferences' ? mediaPreferences.read() : mediaPreferences.write(body);
          return json({ ok: true, preferences });
        }
        case 'media_stage_reference':
          request.signal.throwIfAborted();
          if (Buffer.byteLength(JSON.stringify(body)) > 4 * 1024 * 1024) throw Object.assign(new Error('单图暂存请求超过 4 MiB'), { code: 'reference_too_large' });
          return json({ ok: true, ...submissions.stageReference(body.dataUrl, body.leaseId, request.signal) });
        case 'media_discard_reference_lease':
          submissions.discardReferenceLease(body.leaseId);
          return json({ ok: true });
        case 'media_submission_reference':
          request.signal.throwIfAborted();
          return json({ ok: true, ...submissions.referenceForEdit(body.submissionId, body.referenceIndex, request.signal) });
        case 'prepare':
          return json({ ok: true, submission: submissions.prepare(body.submissionId, body.snapshot, undefined, { signal: request.signal }) });
        case 'generate': {
          try {
            const submission = await submissions.generate(body.submissionId);
            try {
              autoSave?.start(body.submissionId);
            } catch {
              /* 后台等待启动失败不影响已受理的生成结果 */
            }
            // 返回最新视图（含刚写入的 save.status = saving），客户端才不会把已完成的同步任务当作无需轮询。
            const current = await submissions.get(body.submissionId, { refresh: false });
            return json({ ok: true, submission: current, task: current.task });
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
            const selected = await capability.pick(request.signal);
            return json({ ok: true, kind: 'native', path: selected || '', cancelled: !selected });
          }
          if (capability.kind === 'browse') return json({ ok: true, kind: 'browse' });
          return json({ ok: false, error: { code: 'directory_picker_unavailable', message: '当前目录选择器不可用' } });
        }
        case 'list_output_directory': {
          const capability = browseDirectoryCapability(ctx);
          const path = typeof body.path === 'string' && body.path.trim() ? body.path.trim() : undefined;
          const listing = await capability.list(path, request.signal);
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
          if (body.mode === 'novel') throw new NovelError('novel_library_required', '请在「我的作品」中打开小说');
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (await novelLibrary.containsPath(absolute(rootDir))) throw new NovelError('novel_library_required', '请在「我的作品」中打开小说');
          return json({ ok: true, ...scanWorkspace(rootDir, 'game') });
        }
        case 'workspace_read': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (typeof body.path !== 'string' || !body.path.trim()) {
            return json({ ok: false, error: { message: 'path is required' } }, 400);
          }
          await assertNotNovelPath(rootDir, body.path.trim());
          return json({ ok: true, ...readWorkspaceText(rootDir, body.path.trim()) });
        }
        case 'workspace_write': {
          const rootDir = resolveWorkspaceRoot(body.workspace);
          if (typeof body.path !== 'string' || !body.path.trim() || typeof body.content !== 'string') {
            return json({ ok: false, error: { message: 'path and content are required' } }, 400);
          }
          await assertNotNovelPath(rootDir, body.path.trim());
          return json({ ok: true, ...writeWorkspaceText(rootDir, body.path.trim(), body.content) });
        }
        case 'workspace_scaffold': {
          if (body.mode === 'novel') throw new NovelError('novel_create_from_library', '请从「我的作品」创建小说');
          const rootDir = resolveWorkspaceRoot(body.workspace);
          return json({
            ok: true,
            ...scaffoldProject(rootDir, 'game', {
              name: typeof body.name === 'string' ? body.name : undefined,
              title: typeof body.title === 'string' ? body.title : undefined,
              template: typeof body.template === 'string' ? body.template : undefined,
              confirm: body.confirm === true,
            }),
          });
        }
        case 'novel_library_templates':
          return json({ ok: true, templates: novelLibrary.templates() });
        case 'novel_template_preview': {
          const outline = novelTemplateOutline(body.templateId);
          if (outline === undefined) throw new NovelError('novel_template_invalid', '请选择内置小说模板。');
          return json({ ok: true, outline });
        }
        case 'novel_template_target':
          return json({ ok: true, ...await novelLibrary.templateTarget(body.templateId, body.novelId, request.signal) });
        case 'novel_library_list':
          return json({ ok: true, works: await novelLibrary.list(request.signal) });
        case 'novel_library_create':
          return json({ ok: true, work: await novelLibrary.create(body, request.signal) });
        case 'novel_library_delete':
          if (body.confirm !== true) throw new NovelError('novel_delete_confirmation_required', '请先确认仅从书架移除这部小说；不会删除磁盘目录、DSH 空间或会话。');
          return json({ ok: true, ...await novelLibrary.remove(body.novelId) });
        case 'novel_library_pending':
          return json({ ok: true, pending: await novelLibrary.pendingList(request.signal) });
        case 'novel_library_validate_directory':
          return json({ ok: true, ...(await novelLibrary.validateDirectory({ path: body.path, novelId: body.novelId }, request.signal)) });
        case 'novel_library_discard_pending':
          return json({ ok: true, ...(await novelLibrary.discardPending({ novelId: body.novelId, confirm: body.confirm }, request.signal)) });
        case 'novel_library_read':
          return json({ ok: true, ...await novelLibrary.read(body.novelId, body.chapter, request.signal) });
        case 'novel_library_cover':
          if (Object.hasOwn(body, 'cover')) {
            return json({ ok: true, ...await novelLibrary.saveCover(body.novelId, body.cover) });
          }
          return json({ ok: true, cover: await novelLibrary.cover(body.novelId, request.signal) });
        case 'novel_session_choices': {
          const work = await novelLibrary.resolve(body.novelId);
          return json({ ok: true, sessionIds: await novelSessions.choices(work, request.signal) });
        }
        case 'novel_session_create': {
          const work = await novelLibrary.resolve(body.novelId);
          return json({ ok: true, sessionId: await novelSessions.create(work, request.signal) });
        }
        case 'novel_file_read':
        case 'novel_file_write': {
          const write = action === 'novel_file_write';
          const work = await novelLibrary.resolve(body.novelId, { write });
          if (write) novel.assertEditorWritable(work.path, body.path);
          const response = write
            ? writeNovelEditorFile(work.path, body.path, body.content, request.signal)
            : await readNovelEditorFile(work.path, body.path, request.signal);
          return json({ ok: true, ...response });
        }
        case 'novel_status': {
          const work = await novelLibrary.resolve(body.novelId);
          assertNovelPipelineTree(work.path);
          return json({ ok: true, ...novel.status(work.path), templateId: work.templateId, templateVersion: work.templateVersion });
        }
        case 'novel_committed_summary': {
          const { path } = await novelLibrary.resolve(body.novelId);
          const data = await committedChapterSummary(path, request.signal);
          await novelLibrary.resolve(body.novelId);
          return json({ ok: true, ...data });
        }
        case 'novel_scan': {
          const rootDir = await resolveNovelRoot(body.novelId);
          const novelStatus = novel.status(rootDir);
          const scan = scanWorkspace(rootDir, 'novel');
          return json({ ok: true, ...novelStatus, files: scan.files, summary: scan.summary, scan });
        }
        case 'novel_run_start': {
          const rootDir = await resolveNovelRoot(body.novelId, true);
          const result = await novel.start(rootDir, {
            action: body.runAction ?? body.run_action ?? body.novelAction,
            chapter: body.chapter,
            instruction: body.instruction,
            sessionId: body.sessionId,
            quick: body.quick,
            expectedStateRevision: body.expectedStateRevision,
            requestId: body.requestId,
          });
          return json({ ok: true, ...result });
        }
        case 'novel_run_status': {
          const rootDir = await resolveNovelRoot(body.novelId);
          return json({ ok: true, ...novel.runStatus(rootDir, typeof body.runId === 'string' ? body.runId : undefined) });
        }
        case 'novel_run_resume': {
          const rootDir = await resolveNovelRoot(body.novelId, true);
          return json({ ok: true, ...await novel.resume(rootDir, typeof body.runId === 'string' ? body.runId : '') });
        }
        case 'novel_run_cancel': {
          const rootDir = await resolveNovelRoot(body.novelId, true);
          return json({ ok: true, ...await novel.cancel(rootDir, typeof body.runId === 'string' ? body.runId : '') });
        }
        case 'novel_commit': {
          const rootDir = await resolveNovelRoot(body.novelId, true);
          return json({
            ok: true,
            ...await novel.commit(rootDir, {
              runId: body.runId,
              expectedStateRevision: body.expectedStateRevision ?? body.expected_state_revision,
              acceptedArtifact: body.acceptedArtifact ?? body.accepted_artifact,
              waivers: body.waivers,
              delta: body.delta,
              retconOfChapter: body.retconOfChapter,
            }),
          });
        }
        case 'novel_project_rebuild': {
          const rootDir = await resolveNovelRoot(body.novelId, true);
          return json({ ok: true, ...await novel.rebuild(rootDir, typeof body.runId === 'string' ? body.runId : undefined) });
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
          // 投递前把目标会话的会话内模型选择设为已保存偏好；失败时不投递。
          await applyAgentModel(ctx, sessionId, agentModelPreference(media.getConfig()));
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
          let result;
          try {
            result = await controller.wait({ sessionId, afterSeq, timeoutMs: COLLABORATION_SESSION_WAIT_MS, maxMessages: 1 }, request.signal);
          } catch (error) {
            if (request.signal.aborted || !isDshSessionWaitDeadline(error)) throw error;
            return json({ ok: true, completed: false, reason: 'timeout', sessionId });
          }
          request.signal.throwIfAborted();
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
