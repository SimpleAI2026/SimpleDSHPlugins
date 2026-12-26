import type { ProviderEvent, ProviderResult, TokenUsage } from '../../../shared/runtime-protocol/index.ts';

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function nested(value: unknown, ...path: string[]): unknown {
  let current: unknown = value;
  for (const key of path) current = object(current)?.[key];
  return current;
}

function tokenUsage(value: unknown): TokenUsage {
  const input = object(value);
  return {
    inputTokens: Number(input?.inputTokens ?? input?.input_tokens ?? 0) || 0,
    outputTokens: (Number(input?.outputTokens ?? input?.output_tokens ?? 0) || 0) + (Number(input?.reasoningOutputTokens ?? 0) || 0),
    cacheReadTokens: Number(input?.cachedInputTokens ?? input?.cacheReadTokens ?? 0) || 0,
    cacheWriteTokens: Number(input?.cacheWriteInputTokens ?? input?.cacheWriteTokens ?? 0) || 0,
  };
}

function subtract(current: TokenUsage, previous: TokenUsage): TokenUsage {
  return {
    inputTokens: Math.max(0, (current.inputTokens ?? 0) - (previous.inputTokens ?? 0)),
    outputTokens: Math.max(0, (current.outputTokens ?? 0) - (previous.outputTokens ?? 0)),
    cacheReadTokens: Math.max(0, (current.cacheReadTokens ?? 0) - (previous.cacheReadTokens ?? 0)),
    cacheWriteTokens: Math.max(0, (current.cacheWriteTokens ?? 0) - (previous.cacheWriteTokens ?? 0)),
  };
}

function agentText(item: Record<string, unknown>): string {
  if (typeof item.text === 'string') return item.text;
  if (typeof item.message === 'string') return item.message;
  if (!Array.isArray(item.content)) return '';
  return item.content.map((value) => {
    const block = object(value);
    return block?.type === 'text' || block?.type === 'output_text' ? string(block.text) : '';
  }).join('');
}

export function classifyCodexFailure(text: string): { failureReason: string; retryable: boolean } {
  const lower = text.toLowerCase();
  if (/authentication|unauthorized|api key|permission denied/.test(lower)) return { failureReason: 'authentication', retryable: false };
  if (/quota|rate limit|usagelimitexceeded|billing/.test(lower)) return { failureReason: 'quota_exceeded', retryable: false };
  if (/timeout|timed out/.test(lower)) return { failureReason: 'provider_timeout', retryable: true };
  if (/network|socket|econnreset|enotfound/.test(lower)) return { failureReason: 'provider_network', retryable: true };
  if (/model.*(not found|unsupported|invalid)/.test(lower)) return { failureReason: 'model_error', retryable: false };
  return { failureReason: 'provider_error', retryable: false };
}

export class CodexProtocol {
  threadId: string | null = null;
  model: string | null = null;
  turnId: string | null = null;
  lastTurnId: string | null = null;
  terminal: 'completed' | 'failed' | 'cancelled' | null = null;
  output = '';
  error: string | null = null;
  failureReason: string | null = null;
  retryable = false;
  readonly usage: Record<string, TokenUsage> = {};
  private finalAnswer = '';
  private lastAgentText = '';
  private readonly streamed = new Map<string, string>();
  private tokenTotal: TokenUsage | null = null;

  normalize(method: string, params: Record<string, unknown>): ProviderEvent[] {
    if (this.threadId && params.threadId && params.threadId !== this.threadId) return [];
    if (method === 'turn/started') {
      this.turnId = string(nested(params, 'turn', 'id')) || string(params.turnId) || this.turnId;
      this.lastTurnId = this.turnId;
      this.terminal = null;
      return [{ type: 'status', status: 'running', sessionId: this.threadId ?? undefined }];
    }
    if (method === 'turn/completed') return this.complete(params);
    if (method === 'thread/tokenUsage/updated') return this.updateUsage(params);
    if (method === 'item/agentMessage/delta') {
      const itemId = string(params.itemId);
      const delta = string(params.delta);
      this.streamed.set(itemId, `${this.streamed.get(itemId) ?? ''}${delta}`);
      return delta ? [{ type: 'message', content: delta, delta: true }] : [];
    }
    if (method === 'item/started' || method === 'item/completed') return this.item(method, params);
    if (method === 'codex/event') return this.legacy(params);
    if (method === 'turn/plan/updated' || method === 'thread/compacted') {
      return [{ type: 'status', status: method, sessionId: this.threadId ?? undefined }];
    }
    return [{ type: 'unknown', providerType: method, raw: params }];
  }

  private item(method: string, params: Record<string, unknown>): ProviderEvent[] {
    const item = object(params.item);
    if (!item) return [{ type: 'unknown', providerType: `${method}-invalid`, raw: params }];
    const type = string(item.type);
    const id = string(item.id);
    if (type === 'agentMessage') {
      const text = agentText(item);
      const previous = this.streamed.get(id) ?? '';
      const suffix = text.startsWith(previous) ? text.slice(previous.length) : text;
      if (method === 'item/started' && text) this.streamed.set(id, text);
      else this.streamed.delete(id);
      if (text) this.lastAgentText = text;
      if (string(item.phase) === 'final_answer') this.finalAnswer = text;
      this.output = this.finalAnswer || this.lastAgentText;
      return suffix && method === 'item/completed' ? [{ type: 'message', content: suffix, delta: true }] : text && method === 'item/started' ? [{ type: 'message', content: text, delta: false }] : [];
    }
    if (type === 'commandExecution') {
      if (method === 'item/started') return [{ type: 'tool_use', callId: id, tool: 'exec_command', input: { command: string(item.command) } }];
      return [{
        type: 'tool_result', callId: id, tool: 'exec_command', output: string(item.aggregatedOutput),
        failed: Number(item.exitCode ?? 0) !== 0,
      }];
    }
    if (type === 'fileChange') {
      if (method === 'item/started') return [{ type: 'tool_use', callId: id, tool: 'patch_apply', input: { changes: item.changes ?? [] } }];
      const status = string(item.status) || (item.success === false ? 'failed' : 'completed');
      return [{
        type: 'tool_result', callId: id, tool: 'patch_apply',
        output: JSON.stringify({ status, changes: item.changes ?? [], stdout: string(item.stdout), stderr: string(item.stderr) }),
        failed: status === 'failed',
      }];
    }
    if (type === 'webSearch') {
      if (method === 'item/started') return [{ type: 'tool_use', callId: id, tool: 'web_search', input: { query: string(item.query) } }];
      return [{ type: 'tool_result', callId: id, tool: 'web_search', output: string(item.output) }];
    }
    return [{ type: 'unknown', providerType: `${method}:${type || 'unknown'}`, raw: item }];
  }

  private legacy(params: Record<string, unknown>): ProviderEvent[] {
    const type = string(params.type);
    if (type === 'task_started') return [{ type: 'status', status: 'running', sessionId: this.threadId ?? undefined }];
    if (type === 'agent_message') {
      const text = string(params.message);
      if (text) this.lastAgentText = text;
      if (string(params.phase) === 'final_answer') this.finalAnswer = text;
      this.output = this.finalAnswer || this.lastAgentText;
      return text ? [{ type: 'message', content: text, delta: false }] : [];
    }
    if (type === 'exec_command_begin') return [{ type: 'tool_use', callId: string(params.call_id), tool: 'exec_command', input: { command: string(params.command) } }];
    if (type === 'exec_command_end') return [{ type: 'tool_result', callId: string(params.call_id), tool: 'exec_command', output: string(params.output) }];
    if (type === 'task_complete') {
      this.terminal = 'completed';
      return [{ type: 'status', status: 'completed', sessionId: this.threadId ?? undefined }];
    }
    if (type === 'turn_aborted') {
      this.terminal = 'cancelled';
      return [{ type: 'status', status: 'cancelled', sessionId: this.threadId ?? undefined }];
    }
    return [{ type: 'unknown', providerType: `codex/event:${type || 'unknown'}`, raw: params }];
  }

  private complete(params: Record<string, unknown>): ProviderEvent[] {
    const status = string(nested(params, 'turn', 'status'));
    this.turnId = string(nested(params, 'turn', 'id')) || this.turnId;
    this.lastTurnId = this.turnId ?? this.lastTurnId;
    this.terminal = ['cancelled', 'canceled', 'aborted', 'interrupted'].includes(status) ? 'cancelled' : status === 'completed' ? 'completed' : 'failed';
    if (this.terminal === 'failed') this.error = string(nested(params, 'turn', 'error', 'message')) || 'Codex turn did not complete successfully';
    if (this.error) {
      const classified = classifyCodexFailure(this.error);
      this.failureReason = classified.failureReason;
      this.retryable = classified.retryable;
    }
    const usage = tokenUsage(nested(params, 'turn', 'usage'));
    if (Object.values(usage).some((value) => (value ?? 0) > 0)) this.usage[this.model ?? 'codex'] = usage;
    const events: ProviderEvent[] = [{ type: 'status', status: this.terminal, sessionId: this.threadId ?? undefined }];
    const reportedUsage = this.usage[this.model ?? 'codex'];
    if (reportedUsage) events.push({ type: 'usage', model: this.model ?? 'codex', usage: reportedUsage });
    return events;
  }

  private updateUsage(params: Record<string, unknown>): ProviderEvent[] {
    const turnId = string(params.turnId);
    if (!turnId || turnId !== this.lastTurnId) return [];
    const usage = object(params.tokenUsage);
    const total = tokenUsage(usage?.total);
    let delta = tokenUsage(usage?.last);
    if (this.tokenTotal) delta = subtract(total, this.tokenTotal);
    this.tokenTotal = total;
    const model = this.model ?? 'codex';
    const current = this.usage[model] ?? {};
    this.usage[model] = {
      inputTokens: (current.inputTokens ?? 0) + (delta.inputTokens ?? 0),
      outputTokens: (current.outputTokens ?? 0) + (delta.outputTokens ?? 0),
      cacheReadTokens: (current.cacheReadTokens ?? 0) + (delta.cacheReadTokens ?? 0),
      cacheWriteTokens: (current.cacheWriteTokens ?? 0) + (delta.cacheWriteTokens ?? 0),
    };
    return [{ type: 'usage', model, usage: this.usage[model] }];
  }

  final(input: {
    code: number | null;
    stderr: string;
    durationMs: number;
    continuity: ProviderResult['continuity'];
    cancelled: boolean;
  }): ProviderResult {
    let status = this.terminal ?? 'failed';
    if (input.cancelled) {
      status = 'cancelled';
      this.failureReason = null;
      this.retryable = false;
    }
    if (!input.cancelled && !this.error && !this.terminal) {
      this.error = input.stderr.trim() || 'Codex stream ended before turn/completed';
      this.failureReason = 'turn_completion_missing';
    }
    if (!input.cancelled && input.code !== 0 && !this.error) {
      this.error = input.stderr.trim() || `Codex exited ${input.code ?? 'unknown'}`;
      this.failureReason = 'process_exit';
    }
    if (this.error && status !== 'cancelled') status = 'failed';
    const output = status === 'completed' ? this.finalAnswer || this.lastAgentText || this.output : '';
    return {
      status,
      output,
      error: this.error ?? (status === 'cancelled' ? 'Cancelled by user' : null),
      durationMs: input.durationMs,
      sessionId: this.threadId,
      continuity: input.continuity,
      failureReason: this.failureReason,
      retryable: this.retryable,
      usage: this.usage,
    };
  }
}
