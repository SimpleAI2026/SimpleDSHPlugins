import { randomUUID } from 'node:crypto';
import type { ProviderEvent, ProviderResult, TokenUsage } from '../../../shared/runtime-protocol/index.ts';

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function usage(value: unknown): TokenUsage {
  const input = object(value);
  return {
    inputTokens: Number(input?.input_tokens ?? 0) || 0,
    outputTokens: Number(input?.output_tokens ?? 0) || 0,
    cacheReadTokens: Number(input?.cache_read_input_tokens ?? 0) || 0,
    cacheWriteTokens: Number(input?.cache_creation_input_tokens ?? 0) || 0,
  };
}

function resultText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map((block) => {
      const item = object(block);
      return item?.type === 'text' ? string(item.text) : '';
    }).join('');
  }
  return '';
}

export function filterClaudeArgs(customArgs: readonly string[]): { args: string[]; blocked: string[] } {
  const standalone = new Set(['-p', '--include-partial-messages', '--strict-mcp-config', '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions']);
  const withValue = new Set([
    '--output-format', '--input-format', '--permission-mode', '--resume', '--model',
    '--effort', '--mcp-config', '--settings', '--allowedTools', '--allowed-tools', '--add-dir', '--permission-prompt-tool',
  ]);
  const variadic = new Set(['--allowedTools', '--allowed-tools', '--add-dir']);
  const args: string[] = [];
  const blocked = new Set<string>();
  for (let index = 0; index < customArgs.length; index += 1) {
    const argument = customArgs[index]!;
    const name = argument.split('=', 1)[0]!;
    if (standalone.has(name) || withValue.has(name)) {
      blocked.add(name);
      if (withValue.has(name) && argument === name && customArgs[index + 1] !== undefined) index += 1;
      if (variadic.has(name) && argument === name) {
        while (customArgs[index + 1] !== undefined && !customArgs[index + 1]!.startsWith('-')) index += 1;
      }
      continue;
    }
    args.push(argument);
  }
  return { args, blocked: [...blocked].sort() };
}

export function buildClaudeArgs(input: {
  model: string | null;
  reasoningEffort?: string | null;
  sessionId: string | null;
  permissionMode: string;
  customArgs: readonly string[];
}): { args: string[]; blocked: string[] } {
  const args = [
    '-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose',
    '--include-partial-messages', '--permission-mode', input.permissionMode === 'isolated-autonomous' ? 'bypassPermissions' : 'default',
    '--disallowedTools', 'AskUserQuestion',
  ];
  if (input.model) args.push('--model', input.model);
  if (input.reasoningEffort) args.push('--effort', input.reasoningEffort);
  const filtered = filterClaudeArgs(input.customArgs);
  args.push(...filtered.args);
  if (input.sessionId) args.push('--resume', input.sessionId);
  return { args, blocked: filtered.blocked };
}

export function buildClaudeInput(prompt: string, commandId = randomUUID()): { frame: string; commandId: string } {
  return {
    commandId,
    frame: `${JSON.stringify({
      type: 'user',
      uuid: commandId,
      message: { role: 'user', content: [{ type: 'text', text: prompt }] },
    })}\n`,
  };
}

export function buildClaudeControlRequest(request: Record<string, unknown>, requestId = randomUUID()): { frame: string; requestId: string } {
  return { requestId, frame: `${JSON.stringify({ type: 'control_request', request_id: requestId, request })}\n` };
}

export function claudeControlReply(raw: unknown, autonomous: boolean): Record<string, unknown> | null {
  const message = object(raw);
  const request = object(message?.request);
  const requestId = string(message?.request_id);
  if (!message || !request || !requestId) return null;
  const response = request.subtype === 'hook_callback'
    ? {}
    : autonomous
      ? { behavior: 'allow', updatedInput: object(request.input) ?? object(request.tool_input) ?? {} }
      : { behavior: 'deny', message: 'This run uses the default permission mode' };
  return {
    type: 'control_response',
    response: { subtype: 'success', request_id: requestId, response },
  };
}

export function parseClaudeModels(raw: unknown): string[] {
  const response = object(object(raw)?.response);
  const body = object(response?.response);
  if (!Array.isArray(body?.models)) return [];
  return body.models.flatMap((value) => {
    const model = object(value);
    const id = string(model?.value) || string(model?.resolvedModel);
    return id ? [id] : [];
  });
}

export function claudeResumeRejected(...texts: Array<string | null | undefined>): boolean {
  const phrases = ['no conversation found', 'no saved session found', 'bound to another account', 'bound to a different account', '已绑定另外'];
  return texts.some((text) => {
    const lower = text?.toLowerCase() ?? '';
    return phrases.some((phrase) => lower.includes(phrase));
  });
}

export function classifyClaudeFailure(text: string): { failureReason: string; retryable: boolean } {
  const lower = text.toLowerCase();
  if (/authentication|unauthorized|api key|permission denied/.test(lower)) return { failureReason: 'authentication', retryable: false };
  if (/quota|rate limit|credit|billing/.test(lower)) return { failureReason: 'quota_exceeded', retryable: false };
  if (/timeout|timed out/.test(lower)) return { failureReason: 'provider_timeout', retryable: true };
  if (/network|socket|connection reset|econnreset|enotfound/.test(lower)) return { failureReason: 'provider_network', retryable: true };
  if (/model.*(not found|unsupported|invalid)/.test(lower)) return { failureReason: 'model_error', retryable: false };
  return { failureReason: 'provider_error', retryable: false };
}

export class ClaudeProtocol {
  sessionId: string | null = null;
  sawResult = false;
  output = '';
  error: string | null = null;
  failureReason: string | null = null;
  retryable = false;
  readonly usage: Record<string, TokenUsage> = {};
  private fallback = '';
  private readonly seenUsage = new Set<string>();
  private readonly toolNames = new Map<string, string>();

  normalize(raw: unknown): ProviderEvent[] {
    const message = object(raw);
    if (!message) return [{ type: 'unknown', providerType: 'non-object', raw }];
    const type = string(message.type) || 'missing-type';
    const sessionId = string(message.session_id);
    if (sessionId) this.sessionId = sessionId;
    if (type === 'assistant') return this.assistant(message);
    if (type === 'user') return this.user(message);
    if (type === 'stream_event') return this.streamEvent(message);
    if (type === 'result') return this.result(message);
    if (type === 'system' || type === 'command_lifecycle' || type === 'control_request' || type === 'control_response') {
      const status = type === 'system' ? string(message.status) || string(message.subtype) || type
        : type === 'command_lifecycle' ? `command:${string(message.state) || 'unknown'}`
        : type;
      return [{ type: 'status', status, sessionId: this.sessionId ?? undefined }];
    }
    if (type === 'rate_limit_event') return [{ type: 'status', status: 'rate_limited', sessionId: this.sessionId ?? undefined }];
    return [{ type: 'unknown', providerType: type, raw }];
  }

  private assistant(message: Record<string, unknown>): ProviderEvent[] {
    const body = object(message.message);
    const content = body?.content;
    if (!body || !Array.isArray(content)) {
      this.fallback = '';
      return [{ type: 'unknown', providerType: 'assistant-invalid', raw: message }];
    }
    const events: ProviderEvent[] = [];
    let text = '';
    let toolUses = 0;
    for (const value of content) {
      const block = object(value);
      if (!block) continue;
      if (block.type === 'text' && string(block.text)) {
        text += string(block.text);
        events.push({ type: 'message', content: string(block.text), delta: false });
      } else if (block.type === 'thinking' && string(block.thinking)) {
        events.push({ type: 'thinking', content: string(block.thinking), delta: false });
      } else if (block.type === 'tool_use') {
        toolUses += 1;
        const callId = string(block.id);
        const tool = string(block.name) || 'Tool';
        if (callId) this.toolNames.set(callId, tool);
        events.push({ type: 'tool_use', callId, tool, input: object(block.input) ?? {} });
      } else if (block.type !== 'redacted_thinking') {
        events.push({ type: 'unknown', providerType: `assistant:${string(block.type) || 'unknown'}`, raw: block });
      }
    }
    if (toolUses > 0 || events.some((event) => event.type === 'unknown')) this.fallback = '';
    else if (text) this.fallback = text;
    const model = string(body.model);
    const messageId = string(body.id);
    if (model && body.usage && (!messageId || !this.seenUsage.has(messageId))) {
      if (messageId) this.seenUsage.add(messageId);
      const current = usage(body.usage);
      const aggregate = this.usage[model] ?? {};
      this.usage[model] = {
        inputTokens: (aggregate.inputTokens ?? 0) + (current.inputTokens ?? 0),
        outputTokens: (aggregate.outputTokens ?? 0) + (current.outputTokens ?? 0),
        cacheReadTokens: (aggregate.cacheReadTokens ?? 0) + (current.cacheReadTokens ?? 0),
        cacheWriteTokens: (aggregate.cacheWriteTokens ?? 0) + (current.cacheWriteTokens ?? 0),
      };
      events.push({ type: 'usage', model, usage: this.usage[model] });
    }
    return events;
  }

  private user(message: Record<string, unknown>): ProviderEvent[] {
    const body = object(message.message);
    if (!body || !Array.isArray(body.content)) return [{ type: 'unknown', providerType: 'user-invalid', raw: message }];
    const events: ProviderEvent[] = [];
    for (const value of body.content) {
      const block = object(value);
      if (block?.type !== 'tool_result') continue;
      const callId = string(block.tool_use_id);
      events.push({
        type: 'tool_result',
        callId,
        tool: this.toolNames.get(callId) ?? 'Tool',
        output: resultText(block.content),
        failed: block.is_error === true,
      });
    }
    return events;
  }

  private streamEvent(message: Record<string, unknown>): ProviderEvent[] {
    const event = object(message.event);
    if (!event) return [{ type: 'unknown', providerType: 'stream_event-invalid', raw: message }];
    if (event.type === 'content_block_delta') {
      const delta = object(event.delta);
      if (delta?.type === 'text_delta') return [{ type: 'message', content: string(delta.text), delta: true }];
      if (delta?.type === 'thinking_delta') return [{ type: 'thinking', content: string(delta.thinking), delta: true }];
    }
    return [];
  }

  private result(message: Record<string, unknown>): ProviderEvent[] {
    this.sawResult = true;
    const terminalReason = string(message.terminal_reason);
    const refusal = string(message.stop_reason) === 'refusal';
    const failed = message.is_error === true || refusal || (terminalReason !== '' && terminalReason !== 'completed');
    const text = string(message.result);
    const detail = terminalReason && !['completed', 'failed'].includes(terminalReason)
      ? terminalReason
      : refusal ? 'Model refused without a fallback' : text;
    this.error = failed ? detail || 'Claude returned an error result' : null;
    this.failureReason = failed ? classifyClaudeFailure(detail).failureReason : null;
    this.retryable = failed ? classifyClaudeFailure(detail).retryable : false;
    this.output = failed ? '' : text || this.fallback;
    const modelUsage = object(message.modelUsage);
    const events: ProviderEvent[] = [{ type: 'status', status: failed ? 'result_error' : 'result', sessionId: this.sessionId ?? undefined }];
    if (modelUsage) {
      for (const [model, value] of Object.entries(modelUsage)) {
        this.usage[model] = usage(object(value)?.usage ?? value);
        events.push({ type: 'usage', model, usage: this.usage[model] });
      }
    }
    return events;
  }

  final(input: {
    code: number | null;
    stderr: string;
    durationMs: number;
    continuity: ProviderResult['continuity'];
    sessionId: string | null;
    cancelled?: boolean;
  }): ProviderResult {
    if (input.cancelled) {
      this.error = 'Cancelled by user';
      this.failureReason = null;
      this.retryable = false;
      this.output = '';
    } else if (!this.sawResult) {
      this.error = input.stderr.trim() || 'Claude stream ended without a terminal result';
      this.failureReason = 'stream_missing_result';
      this.retryable = false;
      this.output = '';
    } else if (input.code !== 0 && !this.error) {
      this.error = input.stderr.trim() || `Claude exited ${input.code ?? 'unknown'}`;
      this.failureReason = 'process_exit';
      this.retryable = false;
      this.output = '';
    }
    return {
      status: input.cancelled ? 'cancelled' : this.error ? 'failed' : 'completed',
      output: this.error ? '' : this.output,
      error: this.error,
      durationMs: input.durationMs,
      sessionId: this.sessionId ?? input.sessionId,
      continuity: input.continuity,
      failureReason: this.failureReason,
      retryable: this.retryable,
      usage: this.usage,
    };
  }
}
