import { randomUUID } from 'node:crypto';
import { summarize, trimTask } from '../media/task-view.ts';
import { PENDING_STATUSES } from '../media/tasks.ts';
import { abortableSleep, messageOf } from '../channels/request.ts';

function toReferences(args: Record<string, any>) {
  if (!Array.isArray(args?.references)) return undefined;
  return args.references
    .filter((v: unknown) => typeof v === 'string' && v.trim() !== '')
    .map((v: string) => ({
      role: 'reference',
      type: 'image',
      ...(v.trim().startsWith('http') ? { url: v.trim() } : { file_id: v.trim() }),
    }));
}

async function resolveChannelAndModel(media: any, args: Record<string, any>, signal?: AbortSignal) {
  const catalog = await media.listModels({ category: 'image', signal });
  const cfg = media.getConfig();
  const model = typeof args?.model === 'string' && args.model.trim()
    ? args.model.trim()
    : cfg.imageModel || catalog[0]?.id || '';
  if (!model) throw new Error('没有可用的图片模型，请先配置渠道密钥并刷新模型目录');
  const explicitChannel = typeof args?.channel === 'string' && args.channel.trim() ? args.channel.trim() : '';
  const channel = explicitChannel || (!args?.model ? cfg.imageChannelId : '') || catalog.find((m: any) => m.id === model)?.channelId || media.channels().find((c: any) => c.configured && c.enabled)?.id;
  if (!channel) throw new Error('尚未配置可用渠道，请在 MyCreator 渠道设置或配置中设置 API 密钥');
  return { model, channelId: channel };
}

export function createImageWorkflow(media: any, submissions: any, maybeRequestApproval?: (summary: string, exec: any) => Promise<void>) {
  async function generate(args: Record<string, any>, exec: any) {
    const signal: AbortSignal | undefined = exec?.signal;
    signal?.throwIfAborted();
    const count = Number.isInteger(args?.n) ? Math.min(15, Math.max(1, args.n)) : 1;
    const { model, channelId } = await resolveChannelAndModel(media, args, signal);

    if (maybeRequestApproval) {
      await maybeRequestApproval(`调用 ${model} 生成 ${count} 张图片（渠道：${channelId}）`, exec);
    }

    const save = args?.save !== false;
    const waitSeconds = Number.isFinite(args?.wait_seconds) ? args.wait_seconds : (count > 1 ? 0 : 50);
    const baseSnapshot = {
      kind: 'image',
      channelId,
      model,
      prompt: String(args.prompt || '').trim(),
      ...(typeof args.original_prompt === 'string' && args.original_prompt.trim()
        ? { originalPrompt: args.original_prompt.trim() }
        : {}),
      params: {
        n: 1,
        ...(args.resolution ? { resolution: args.resolution } : {}),
        ...(args.aspect_ratio ? { aspect_ratio: args.aspect_ratio } : {}),
        ...(args.size ? { size: args.size } : {}),
        ...(args.output_format ? { output_format: args.output_format } : {}),
        ...(typeof args.watermark === 'boolean' ? { providerOptions: { watermark: args.watermark } } : {}),
        waitSeconds,
      },
      references: toReferences(args) || [],
    };

    if (count === 1) {
      const submissionId = `mc_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      submissions.prepare(submissionId, baseSnapshot, { source: 'chat' });
      const sub = await submissions.generate(submissionId, { signal });
      let saved: any[] = [];
      if (save && sub.task?.status === 'succeeded') {
        const dl = await submissions.save(submissionId, { signal });
        saved = dl.saved || [];
      }
      return {
        submissionId,
        state: sub.state,
        task: sub.task,
        creation: sub.creation,
        saved,
        summary: sub.task ? summarize(sub.task) : `submission ${submissionId} (${sub.state})`,
      };
    }

    const ids = Array.from({ length: count }, () => `mc_${randomUUID().replace(/-/g, '').slice(0, 16)}`);
    for (const id of ids) {
      signal?.throwIfAborted();
      submissions.prepare(id, baseSnapshot, { source: 'chat' });
    }
    const results: any[] = [];
    for (const id of ids) {
      signal?.throwIfAborted();
      try {
        const sub = await submissions.generate(id, { signal });
        let saved: any[] = [];
        if (save && sub.task?.status === 'succeeded') {
          const dl = await submissions.save(id, { signal });
          saved = dl.saved || [];
        }
        results.push({
          submissionId: id,
          state: sub.state,
          task: sub.task,
          creation: sub.creation,
          saved,
        });
      } catch (err) {
        signal?.throwIfAborted();
        results.push({ submissionId: id, state: 'unknown', error: messageOf(err) });
      }
    }
    return {
      results,
      summary: `已提交 ${results.length} 个独立生图任务，请对未完成任务使用 mycreator_task 查询`,
    };
  }

  async function inspect(args: Record<string, any>, exec: any) {
    const signal: AbortSignal | undefined = exec?.signal;
    signal?.throwIfAborted();
    const id = String(args.submission_id || '').trim();
    if (args.action === 'cancel') {
      const sub = await submissions.get(id, { refresh: false, signal });
      if (!sub.task?.id) return { submissionId: id, error: '该提交尚未产生远端任务 ID，无法取消' };
      const task = await media.cancelTask(sub.task.id, sub.channelId, signal);
      return { submissionId: id, task: trimTask(task), summary: summarize(task) };
    }
    const waitSeconds = Number.isFinite(args.wait_seconds) ? Math.max(0, args.wait_seconds) : 0;
    let sub = await submissions.get(id, { refresh: true, signal });
    const deadline = Date.now() + waitSeconds * 1000;
    const pollMs = media.getConfig().pollIntervalMs || 3000;
    while (sub.task && PENDING_STATUSES.has(sub.task.status) && Date.now() < deadline) {
      await abortableSleep(Math.min(pollMs, Math.max(0, deadline - Date.now())), signal);
      sub = await submissions.get(id, { refresh: true, signal });
    }
    let saved = sub.saved || [];
    if ((args.action === 'download' || (args.action === 'status' && sub.task?.status === 'succeeded')) && sub.task?.status === 'succeeded' && saved.length === 0) {
      const dl = await submissions.save(id, { signal });
      saved = dl.saved || [];
    }
    return {
      submissionId: id,
      state: sub.state,
      task: sub.task,
      saved,
      summary: sub.task ? summarize(sub.task) : `submission ${id} (${sub.state})`,
      ...(sub.queryError ? { error: sub.queryError } : {}),
    };
  }

  return { generate, inspect };
}
