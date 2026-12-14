import type { CreatorMode } from '../types.ts';

interface DirectTextRequest {
  provider?: unknown;
  model?: unknown;
  prompt?: unknown;
  mode?: unknown;
}

function llmService(ctx: any): any {
  return ctx.get?.('llm') || ctx.llm;
}

function failure(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw failure(`${field} is required`, 'llm_invalid_request');
  return value.trim();
}

function providerRank(id: string): number {
  if (id === 'deepseek-account') return 0;
  if (id === 'deepseek-official') return 1;
  return 2;
}

export async function listDirectTextModels(ctx: any): Promise<any> {
  const llm = llmService(ctx);
  if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
    return { available: false, models: [], errors: [] };
  }
  const listed = await llm.listProviders();
  const originalOrder = new Map<any, number>(listed.map((provider: any, index: number) => [provider.id, index]));
  const providers = [...listed].sort((a: any, b: any) => providerRank(a.id) - providerRank(b.id) || (originalOrder.get(a.id) ?? 0) - (originalOrder.get(b.id) ?? 0));
  const errors: Array<{ provider: string; message: string }> = [];
  const groups = await Promise.all(providers.map(async (provider: any) => {
    try {
      const models = await llm.listModels(provider.id);
      return models.map((model: any) => ({
        id: model.id,
        name: model.name || model.id,
        description: model.description || '',
        provider: provider.id,
        providerName: provider.name || provider.id,
      }));
    } catch (error) {
      errors.push({ provider: provider.id, message: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }));
  return { available: true, models: groups.flat(), errors };
}

export async function generateDirectText(ctx: any, input: DirectTextRequest, signal: AbortSignal): Promise<any> {
  const llm = llmService(ctx);
  if (!llm || typeof llm.stream !== 'function') throw failure('当前 DSH 环境未提供文本模型服务', 'llm_unavailable');
  const provider = requiredString(input.provider, 'provider');
  const model = requiredString(input.model, 'model');
  const prompt = requiredString(input.prompt, 'prompt');
  const mode: CreatorMode = input.mode === 'image' || input.mode === 'video' || input.mode === 'inspiration' || input.mode === 'game' || input.mode === 'novel'
    ? input.mode
    : 'image';
  const stream = llm.stream({
    provider,
    model,
    system: `你是创作控制台中的轻量文本生成助手。当前创作模式为 ${mode}。只返回用户请求的创作文本；不要执行或声称已经执行文件修改、构建、媒体生成等工具任务。需要这些操作时，明确建议用户改用 Agent 协作。`,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    signal,
  });
  let text = '';
  let usage: unknown;
  let truncated = false;
  let toolCallRequested = false;
  const deltaIndexes = new Set<number>();
  for await (const chunk of stream) {
    if (chunk.type === 'text-delta') {
      if (chunk.text) {
        deltaIndexes.add(chunk.index);
        text += chunk.text;
      }
    } else if (chunk.type === 'block-end') {
      if (chunk.block.type === 'text' && !deltaIndexes.has(chunk.index)) text += chunk.block.text;
      if (chunk.block.type === 'tool-call') toolCallRequested = true;
    } else if (chunk.type === 'tool-call-delta') {
      toolCallRequested = true;
    } else if (chunk.type === 'usage') {
      usage = chunk.usage;
    } else if (chunk.type === 'finish') {
      if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') {
        throw failure(chunk.reason.failure?.message || `模型请求已${chunk.reason.kind === 'aborted' ? '取消' : '失败'}`, chunk.reason.failure?.code || `llm_${chunk.reason.kind}`);
      }
      if (chunk.reason.kind === 'max-tokens') truncated = true;
      if (chunk.reason.kind === 'tool-calls') toolCallRequested = true;
    }
  }
  if (toolCallRequested) throw failure('快速生成不执行工具调用，请切换到 Agent 协作完成该任务', 'llm_tool_calls_unsupported');
  if (!text.trim()) throw failure('模型未返回可见文本，请重试或切换模型', 'llm_empty_response');
  return { text, provider, model, usage, truncated };
}
