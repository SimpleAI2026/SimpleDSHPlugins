/**
 * 面向模型的小说流水线工具（defineTool）。客户端工作台走 connection.fetch 路由；
 * 这里提供小而稳的模型入口：状态查询、运行启动/查询/恢复/取消、投影重建、提交。
 */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { NovelError, novelErrorPayload } from '../novel/errors.ts';
import type { createNovelLibrary } from '../novel/library.ts';
import type { createNovelSessions } from '../novel/sessions.ts';
import { assertNovelPipelineTree } from '../novel/files.ts';
import { purePresentCall, purePresentResult, textContent } from './presenters.ts';

const asText = (value: unknown) => JSON.stringify(value, null, 2);

export function registerNovelTools({
  ctx,
  novel,
  novelLibrary,
  novelSessions,
}: {
  ctx: any;
  novel: any;
  novelLibrary: ReturnType<typeof createNovelLibrary>;
  novelSessions: ReturnType<typeof createNovelSessions>;
}) {
  async function resolveWork(args: any, exec: any, write: boolean) {
    if (args?.novelId !== undefined) return novelLibrary.resolve(args.novelId, { write });
    const session = exec?.agent?.session;
    const directory = session?.header?.cwd;
    const work = typeof directory === 'string' ? await novelLibrary.findByPath(directory) : null;
    if (!work || !session?.id) throw new NovelError('novel_library_required', '请传入已登记作品的 novelId，或使用该作品的会话');
    await novelSessions.assert(work, session.id, exec?.signal);
    return novelLibrary.resolve(work.novelId, { write });
  }

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'mycreator_novel',
    description: 'MyCreator 小说作品与流水线：列出已登记作品、读取已提交章节、查询状态，或启动、查询、恢复、取消、提交单章运行及重建投影。用 novelId 指定作品，或在作品自己的会话中运行；AI 阶段必须使用该作品的会话。创建小说与选择文件夹仅在「我的作品」中由用户确认。',
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: ['list', 'read', 'status', 'run_start', 'run_status', 'run_resume', 'run_cancel', 'rebuild_projection', 'commit'],
        description: 'Novel pipeline action.',
      },
      novelId: { type: 'string', description: '已登记作品 ID（list 可查询；省略时仅使用当前会话绑定的作品）。' },
      runId: { type: 'string', description: '运行 ID（run_status / run_resume / run_cancel / commit / rebuild_projection）。' },
      chapter: { type: 'integer', description: '目标章号（run_start 必填；read 省略时列出已提交章节）。' },
      runAction: { type: 'string', enum: ['write_next', 'rewrite_chapter', 'review_chapter'], description: '写作动作（run_start 必填）。' },
      quick: { type: 'boolean', description: '武侠模板的快捷续写，仅用于 write_next 并需要作者已确认的同书会话、expectedStateRevision 和 requestId；不会自动提交。' },
      requestId: { type: 'string', description: '快捷生成的幂等请求标识；重试同一请求时必须复用。' },
      instruction: { type: 'string', description: '可选的本章写作要求（≤1500 字）。' },
      sessionId: { type: 'string', description: '用户已选定的 DeepSeek 会话 ID（run_start 必填）。' },
      expectedStateRevision: { type: 'integer', description: 'commit 或快捷生成时从作品状态读取的 state_revision。' },
      acceptedArtifact: { type: 'string', enum: ['draft.md', 'revision.md'], description: 'commit 采纳的稿件。' },
      waivers: { type: 'array', items: { type: 'json' }, description: 'commit 的作者豁免列表 { findingId, reason }。' },
      delta: { type: 'json', description: '可选 commit delta；必须与运行目录 delta.json 一致。' },
      retconOfChapter: { type: 'integer', description: '可选：重写旧章时标记 retcon 的章号。' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          ok: { type: 'boolean', required: true },
          action: { type: 'string', required: true },
          error: { type: 'json' },
        },
      },
      render: (_args: any, value: unknown) => textContent(asText(value)),
    },
    isConcurrencySafe: (args: any) => ['list', 'read', 'status', 'run_status'].includes(args?.action),
    presentCall: (args: any) => purePresentCall(`小说流水线: ${args?.action || 'status'}`),
    presentResult: (_args: any, result: any) => purePresentResult('MyCreator 小说流水线', result),
    async execute(args: any, exec: any): Promise<any> {
      try {
        exec?.signal?.throwIfAborted?.();
        const action = String(args?.action || '');
        if (action === 'list') return { ok: true, action, works: await novelLibrary.list(exec?.signal) };
        const work = await resolveWork(args, exec, !['read', 'status', 'run_status'].includes(action));
        const root = work.path;
        if (action === 'read') return { ok: true, action, ...await novelLibrary.read(work.novelId, args?.chapter, exec?.signal) };
        assertNovelPipelineTree(root);
        if (action === 'status') return { ok: true, action, ...novel.status(root), templateId: work.templateId, templateVersion: work.templateVersion };
        if (action === 'run_start') {
          const result = await novel.start(root, {
            action: args?.runAction,
            chapter: args?.chapter,
            instruction: args?.instruction,
            sessionId: args?.sessionId,
            quick: args?.quick,
            expectedStateRevision: args?.expectedStateRevision,
            requestId: args?.requestId,
          });
          return { ok: true, action, ...result };
        }
        if (action === 'run_status') return { ok: true, action, ...novel.runStatus(root, args?.runId) };
        if (action === 'run_resume') return { ok: true, action, ...await novel.resume(root, args?.runId || '') };
        if (action === 'run_cancel') return { ok: true, action, ...await novel.cancel(root, args?.runId || '') };
        if (action === 'rebuild_projection') return { ok: true, action, ...await novel.rebuild(root, args?.runId) };
        if (action === 'commit') {
          const result = await novel.commit(root, {
            runId: args?.runId,
            expectedStateRevision: args?.expectedStateRevision,
            acceptedArtifact: args?.acceptedArtifact,
            waivers: args?.waivers,
            delta: args?.delta,
            retconOfChapter: args?.retconOfChapter,
          });
          return { ok: true, action, ...result };
        }
        return { ok: false, action, error: { code: 'novel_action_invalid', message: `unsupported action: ${action}` } };
      } catch (error) {
        return { ok: false, action: args?.action || 'unknown', error: novelErrorPayload(error) };
      }
    },
  })), 'mycreator: novel tool');
}
