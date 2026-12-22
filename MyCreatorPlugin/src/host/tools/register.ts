import { defineTool } from '@deepseek-ai/dsh-tools';
import type { CreatorMode } from '../types.ts';
import { abortableSleep } from '../channels/request.ts';
import { toReferences } from '../media/references.ts';
import { PENDING_STATUSES } from '../media/tasks.ts';
import { summarize, trimTask } from '../media/task-view.ts';
import { runPreflight } from '../workspace/preflight.ts';
import { buildGameHtml, scanWorkspace, scaffoldProject } from '../workspace/projects.ts';
import { createImageWorkflow } from './image-workflow.ts';
import { mediaPresentation, purePresentCall, purePresentResult, summarizePrompt, textContent } from './presenters.ts';
import { registerNovelTools } from './novel.ts';
import type { createNovelLibrary } from '../novel/library.ts';
import type { createNovelSessions } from '../novel/sessions.ts';

const asText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));

export function registerTools({
  ctx,
  media,
  submissions,
  uiBridge,
  novel,
  novelLibrary,
  novelSessions,
  getDefaultWorkspace,
}: {
  ctx: any;
  media: any;
  submissions: any;
  uiBridge: any;
  novel: any;
  novelLibrary: ReturnType<typeof createNovelLibrary>;
  novelSessions: ReturnType<typeof createNovelSessions>;
  getDefaultWorkspace: () => string | undefined;
}) {
  async function maybeRequestApproval(summary: string, exec: any) {
    if (!media.getConfig().confirmSpending) return;
    const approval = ctx.get?.('approval');
    if (!approval || typeof approval.request !== 'function') return;
    const decision = await approval.request({
      title: 'MyCreator 付费生成确认',
      description: summary,
      signal: exec?.signal,
    });
    if (decision === false || decision?.kind === 'deny' || decision?.approved === false) {
      throw new Error('用户取消了此次付费媒体生成');
    }
  }

  const images = createImageWorkflow(media, submissions, maybeRequestApproval);

  const register = (def: any) => {
    ctx.effect(() => ctx.tools.register(def), `mycreator: tool ${def.name}`);
  };

  register(defineTool({
    name: 'mycreator_open',
    description: 'Open the MyCreator Creator Console in the connected DSH Web/Desktop Client (replacing the default chat main area) and optionally select a creation mode (image, video, inspiration, game, novel). Reports clientReady: false honestly when running headless or when no browser client is connected.',
    parameters: {
      mode: {
        type: 'string',
        enum: ['image', 'video', 'inspiration', 'game', 'novel'],
        description: 'Target workbench mode to focus.',
      },
      workspace: {
        type: 'string',
        description: 'Optional workspace directory path for the game workbench; novel mode opens My Works.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          clientReady: { type: 'boolean', required: true },
          action: { type: 'string', required: true },
          mode: { type: 'string' },
          workspace: { type: 'string' },
          sessionId: { type: 'string' },
          seq: { type: 'integer' },
          code: { type: 'string' },
          message: { type: 'string', required: true },
        },
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: (_args, value: any) => ({
        mycreator: 1,
        uiAction: 'open',
        ok: value?.ok === true,
        mode: value?.mode || null,
        workspace: value?.workspace || null,
        seq: value?.seq ?? null,
      }),
    },
    presentCall: (args: any) => purePresentCall(`打开 创作控制台${args?.mode ? `（${args.mode}）` : ''}`),
    presentResult: (_args, result) => purePresentResult('打开 创作控制台', result),
    async execute(args: any) {
      const res = uiBridge.requestUiAction('open', {
        mode: args?.mode as CreatorMode | undefined,
        workspace: args?.mode !== 'novel' && typeof args?.workspace === 'string' ? args.workspace : undefined,
      });
      const hb = res.heartbeat;
      return {
        ok: res.ok,
        clientReady: res.clientReady,
        action: 'open',
        ...(res.command?.mode ? { mode: res.command.mode } : args?.mode ? { mode: args.mode } : hb ? { mode: hb.activeMode } : {}),
        ...(res.command?.workspace ? { workspace: res.command.workspace } : hb ? { workspace: hb.activeWorkspace } : {}),
        ...(hb ? { sessionId: hb.activeSessionId } : {}),
        ...(res.command ? { seq: res.command.seq } : {}),
        ...(res.code ? { code: res.code } : {}),
        message: res.message,
      };
    },
  }));

  register(defineTool({
    name: 'mycreator_close',
    description: 'Close the MyCreator Creator Console in the connected DSH Web/Desktop Client and restore the default conversation chat view.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ok: { type: 'boolean', required: true },
          clientReady: { type: 'boolean', required: true },
          action: { type: 'string', required: true },
          mode: { type: 'string' },
          workspace: { type: 'string' },
          sessionId: { type: 'string' },
          seq: { type: 'integer' },
          code: { type: 'string' },
          message: { type: 'string', required: true },
        },
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: (_args, value: any) => ({
        mycreator: 1,
        uiAction: 'close',
        ok: value?.ok === true,
        mode: value?.mode || null,
        workspace: value?.workspace || null,
        sessionId: value?.sessionId || null,
        seq: value?.seq ?? null,
      }),
    },
    presentCall: () => purePresentCall('退出创作模式并返回对话'),
    presentResult: (_args, result) => purePresentResult('返回对话', result),
    async execute() {
      const res = uiBridge.requestUiAction('close');
      const hb = res.heartbeat;
      return {
        ok: res.ok,
        clientReady: res.clientReady,
        action: 'close',
        // 交接信息：客户端已连接时如实报告模式 / 工作区 / 目标会话（C4）
        ...(hb ? { mode: hb.activeMode, workspace: hb.activeWorkspace, sessionId: hb.activeSessionId } : {}),
        ...(res.command ? { seq: res.command.seq } : {}),
        ...(res.code ? { code: res.code } : {}),
        message: res.message,
      };
    },
  }));

  register(defineTool({
    name: 'mycreator_models',
    description: 'List configured image/video channels and available model IDs, parameters, and defaults.',
    parameters: {
      category: { type: 'string', enum: ['image', 'video'], description: 'Filter by media type.' },
      channel: { type: 'string', description: 'Optional channel ID or name.' },
      refresh: { type: 'boolean', description: 'Bypass 5-minute model catalog cache.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          models: { type: 'array', items: { type: 'json' } },
          channels: { type: 'array', items: { type: 'json' } },
          error: { type: 'string' },
        },
      },
      render: (_args, value) => textContent(asText(value)),
    },
    isConcurrencySafe: () => true,
    presentCall: (args: any) => purePresentCall('查询 MyCreator 媒体模型目录', args),
    presentResult: (_args, result) => purePresentResult('查询 MyCreator 媒体模型目录', result),
    async execute(args: any, exec: any): Promise<any> {
      try {
        const models = await media.listModels({
          category: args?.category,
          refresh: args?.refresh === true,
          channelId: typeof args?.channel === 'string' && args.channel ? args.channel : undefined,
          signal: exec?.signal,
        });
        const state = media.status();
        return {
          models,
          channels: media.channels(),
          defaults: {
            image: { model: state.imageModel, channel: state.imageChannelId },
            video: { model: state.videoModel, channel: state.videoChannelId },
          },
        };
      } catch (error) {
        if (exec?.signal?.aborted) {
          return { models: [], channels: media.channels(), cancelled: true, error: '已取消查询模型目录' };
        }
        return { models: [], channels: media.channels(), error: error instanceof Error ? error.message : String(error) };
      }
    },
  }));

  register(defineTool({
    name: 'mycreator_image',
    description: 'Generate or edit images via configured channels using durable prepare->generate receipts. For n>1, creates n independent tasks and returns submissionIds to poll with mycreator_task. Honors exec.signal cancellation.',
    parameters: {
      prompt: { type: 'string', required: true, description: 'Visual prompt describing the image.' },
      original_prompt: { type: 'string', description: 'Original user prompt before enrichment.' },
      model: { type: 'string', description: 'Model ID from mycreator_models.' },
      channel: { type: 'string', description: 'Optional channel ID or name.' },
      resolution: { type: 'string', description: 'Quality tier e.g. 1K, 2K, 4K.' },
      aspect_ratio: { type: 'string', description: 'Aspect ratio e.g. 16:9, 1:1, 9:16.' },
      size: { type: 'string', description: 'Exact pixel size e.g. 1024x1024.' },
      n: { type: 'integer', description: 'Number of independent tasks (1-15).' },
      output_format: { type: 'string', enum: ['jpeg', 'png'], description: 'Output format when supported.' },
      watermark: { type: 'boolean', description: 'Whether to include vendor AI watermark.' },
      references: { type: 'array', items: { type: 'string' }, description: 'Reference image public URLs, supported Data URLs, or vendor file IDs/URIs.' },
      save: { type: 'boolean', description: 'Save completed images to outputDir (default true).' },
      wait_seconds: { type: 'integer', description: 'Wait budget in seconds (0-50).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          submissionId: { type: 'string' },
          state: { type: 'string' },
          task: { type: 'json' },
          saved: { type: 'array', items: { type: 'json' } },
          results: { type: 'array', items: { type: 'json' } },
          summary: { type: 'string' },
          error: { type: 'string' },
        },
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: mediaPresentation,
    },
    presentCall: (args: any) => purePresentCall(`生成图片: ${summarizePrompt(args)}`),
    presentResult: (_args, result) => purePresentResult('图片生成', result),
    async execute(args: any, exec: any): Promise<any> {
      try {
        return await images.generate(args, exec);
      } catch (error) {
        if (exec?.signal?.aborted) {
          return { state: 'cancelled', cancelled: true, error: '图片生成等待已取消（已提交的远端任务可通过 mycreator_task 查询）' };
        }
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
    timeoutMs: 240000,
  }));

  register(defineTool({
    name: 'mycreator_video',
    description: 'Generate a video through a configured MiniMax (Hailuo) or compatible channel (text-to-video, first frame, first+last frame, or reference). Defaults wait_seconds to 0 and returns a task receipt for mycreator_task. Honors exec.signal cancellation.',
    parameters: {
      prompt: { type: 'string', description: 'Shot description.' },
      model: { type: 'string', description: 'Video model ID from mycreator_models.' },
      channel: { type: 'string', description: 'Optional mote channel ID or name.' },
      duration: { type: 'integer', description: 'Video duration in seconds.' },
      resolution: { type: 'string', description: 'Video resolution e.g. 720p, 1080p.' },
      aspect_ratio: { type: 'string', description: 'Aspect ratio e.g. 16:9, 9:16, 1:1.' },
      generate_audio: { type: 'boolean', description: 'Generate audio if supported.' },
      seed: { type: 'integer', description: 'Optional seed.' },
      first_frame: { type: 'string', description: 'First frame public URL, supported Data URL, or vendor file ID/URI.' },
      last_frame: { type: 'string', description: 'Last frame public URL, supported Data URL, or vendor file ID/URI.' },
      references: { type: 'array', items: { type: 'json' }, description: 'Multimodal references.' },
      watermark: { type: 'boolean', description: 'Vendor watermark toggle.' },
      wait_seconds: { type: 'integer', description: 'Submit-side wait in seconds (default 0).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          task: { type: 'json' },
          summary: { type: 'string' },
          error: { type: 'string' },
        },
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: mediaPresentation,
    },
    presentCall: (args: any) => purePresentCall(`生成视频: ${summarizePrompt(args)}`),
    presentResult: (_args, result) => purePresentResult('视频生成', result),
    async execute(args: any, exec: any): Promise<any> {
      const signal: AbortSignal | undefined = exec?.signal;
      signal?.throwIfAborted();
      try {
        const references = toReferences(args?.references, signal) || [];
        if (typeof args?.first_frame === 'string' && args.first_frame.trim()) {
          references.push({ ...toReferences([args.first_frame], signal)![0]!, role: 'first_frame' });
        }
        if (typeof args?.last_frame === 'string' && args.last_frame.trim()) {
          references.push({ ...toReferences([args.last_frame], signal)![0]!, role: 'last_frame' });
        }
        await maybeRequestApproval(`生成视频（模型：${args?.model || media.getConfig().videoModel}）`, exec);
        const task = await media.generateVideo({
          prompt: args?.prompt,
          model: args?.model,
          channelId: typeof args?.channel === 'string' && args.channel ? args.channel : undefined,
          duration: args?.duration,
          resolution: args?.resolution,
          aspect_ratio: args?.aspect_ratio,
          generateAudio: args?.generate_audio,
          seed: args?.seed,
          references: references.length > 0 ? references : undefined,
          providerOptions: typeof args?.watermark === 'boolean' ? { watermark: args.watermark } : undefined,
          waitSeconds: Number.isFinite(args?.wait_seconds) ? args.wait_seconds : 0,
          signal,
        });
        return { task: trimTask(task), summary: summarize(task) };
      } catch (error) {
        if (signal?.aborted) {
          return { cancelled: true, error: '视频生成等待已取消' };
        }
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
    timeoutMs: 180000,
  }));

  register(defineTool({
    name: 'mycreator_task',
    description: 'Check status, cancel, or download artifacts for a mycreator_image (via submission_id) or mycreator_video (via task_id) task. Polling honors exec.signal.',
    parameters: {
      action: { type: 'string', required: true, enum: ['status', 'cancel', 'download'], description: 'Task action.' },
      submission_id: { type: 'string', description: 'Durable submissionId from mycreator_image.' },
      task_id: { type: 'string', description: 'Task ID from mycreator_video or legacy task.' },
      channel: { type: 'string', description: 'Optional channel ID.' },
      wait_seconds: { type: 'integer', description: 'Max poll wait in seconds (0-600).' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          submissionId: { type: 'string' },
          state: { type: 'string' },
          task: { type: 'json' },
          saved: { type: 'array', items: { type: 'json' } },
          summary: { type: 'string' },
          error: { type: 'string' },
        },
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: mediaPresentation,
    },
    presentCall: (args: any) => purePresentCall(`查询任务 (${args?.action || 'status'})`),
    presentResult: (_args, result) => purePresentResult('媒体任务状态', result),
    async execute(args: any, exec: any): Promise<any> {
      const signal: AbortSignal | undefined = exec?.signal;
      signal?.throwIfAborted();
      try {
        if (args?.submission_id) {
          if (args.task_id) return { error: '请二选一传入 submission_id 或 task_id' };
          return await images.inspect(args, exec);
        }
        const id = typeof args?.task_id === 'string' ? args.task_id.trim() : '';
        if (!id) return { error: 'submission_id 或 task_id 必填其一' };
        if (args.action === 'cancel') {
          const task = await media.cancelTask(id, args.channel, signal);
          return { task: trimTask(task), summary: summarize(task) };
        }
        const waitSeconds = Number.isFinite(args?.wait_seconds) ? Math.max(0, args.wait_seconds) : 0;
        let task = await media.getTask(id, args.channel, signal);
        const pollMs = media.getConfig().pollIntervalMs || 3000;
        const deadline = Date.now() + waitSeconds * 1000;
        while (PENDING_STATUSES.has(task.status) && Date.now() < deadline) {
          await abortableSleep(Math.min(pollMs, Math.max(0, deadline - Date.now())), signal);
          task = await media.getTask(id, args.channel, signal);
        }
        if (args.action === 'download') {
          const saved = await media.saveArtifacts(task, { signal });
          return { task: trimTask(task), saved: saved.saved, summary: summarize(task) };
        }
        return { task: trimTask(task), summary: summarize(task) };
      } catch (error) {
        if (signal?.aborted) {
          return { cancelled: true, error: '任务查询/等待已取消' };
        }
        return { error: error instanceof Error ? error.message : String(error) };
      }
    },
    timeoutMs: 660000,
  }));

  register(defineTool({
    name: 'mycreator_project',
    description: 'Inspect, preflight-check host binaries (playwright, gh, wechatide), scaffold on explicit request, or build single-file HTML5 games. For novels use My Works and mycreator_novel.',
    parameters: {
      action: { type: 'string', required: true, enum: ['scan', 'preflight', 'scaffold', 'build_game'], description: 'Workspace project operation.' },
      mode: { type: 'string', enum: ['game'], description: 'Game project mode.' },
      workspace: { type: 'string', description: 'Optional workspace root directory; defaults to session workingDirectory.' },
      project: { type: 'string', description: 'Game project subdirectory (for build_game) or new project slug (for scaffold).' },
      title: { type: 'string', description: 'Optional title when scaffolding.' },
      template: { type: 'string', enum: ['collector', 'arcade'], description: 'Game template when scaffolding game mode.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          ok: { type: 'boolean', required: true },
          action: { type: 'string', required: true },
          error: { type: 'string' },
        },
      },
      render: (_args, value) => textContent(asText(value)),
      presentationMeta: (_args, value: any) => ({
        mycreator: 1,
        ok: value?.ok === true,
        action: value?.action || null,
        error: typeof value?.error === 'string' ? value.error : null,
      }),
    },
    isConcurrencySafe: (args: any) => args?.action === 'scan' || args?.action === 'preflight',
    presentCall: (args: any) => purePresentCall(`项目操作: ${args?.action || 'scan'} (${args?.mode || 'workspace'})`),
    presentResult: (_args, result) => purePresentResult('MyCreator 项目操作', result),
    async execute(args: any, exec: any): Promise<any> {
      try {
        if (args.action === 'preflight') {
          const report = await runPreflight({ refresh: true });
          return { ok: true, action: 'preflight', report };
        }
        if (args.mode === 'novel') {
          return { ok: false, action: args.action, error: '请从「我的作品」创建小说，或用 mycreator_novel 查询已登记作品' };
        }
        let root = typeof args.workspace === 'string' && args.workspace.trim()
          ? args.workspace.trim()
          : '';
        if (!root && exec?.agent?.session?.header?.cwd) {
          root = String(exec.agent.session.header.cwd);
        }
        if (!root && exec?.agent) {
          const wd = ctx.get?.('workingDirectory');
          if (wd && typeof wd.ensure === 'function') {
            try {
              root = await wd.ensure(exec.agent, exec.signal);
            } catch {
              /* ignore */
            }
          }
        }
        if (!root) root = getDefaultWorkspace() || '';
        if (!root) {
          return { ok: false, action: args.action, error: '当前未绑定工作区目录，请传入 workspace 参数或在会话中选择工作区' };
        }
        const mode = (args.mode || 'game') as CreatorMode;
        if (args.action === 'scan') {
          return { ok: true, action: 'scan', ...scanWorkspace(root, mode) };
        }
        if (args.action === 'scaffold') {
          return {
            ok: true,
            action: 'scaffold',
            ...scaffoldProject(root, mode, {
              name: args.project,
              title: args.title,
              template: args.template,
            }),
          };
        }
        if (args.action === 'build_game') {
          const built = buildGameHtml(root, args.project || '.');
          return { ok: true, action: 'build_game', outPath: built.outPath, title: built.title, bytes: built.bytes };
        }
        return { ok: false, action: args.action, error: `unsupported action: ${args.action}` };
      } catch (error) {
        return { ok: false, action: args?.action || 'unknown', error: error instanceof Error ? error.message : String(error) };
      }
    },
  }));

  if (novel) registerNovelTools({ ctx, novel, novelLibrary, novelSessions });
}
