import { closeSync, createReadStream, openSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import type { ProviderEvent, ProviderResult, TokenUsage } from '../../../shared/runtime-protocol/index.ts';
import { readBoundedLines } from '../stream.ts';

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function usage(value: unknown): TokenUsage {
  const input = object(value);
  return {
    inputTokens: Math.max(0, Number(input?.input_tokens ?? 0) || 0),
    outputTokens: Math.max(0, Number(input?.output_tokens ?? 0) || 0),
    cacheReadTokens: Math.max(0, Number(input?.cache_read_tokens ?? 0) || 0),
    cacheWriteTokens: Math.max(0, Number(input?.cache_write_tokens ?? 0) || 0),
  };
}

export function normalizeAntigravityToolInput(parameters: unknown): Record<string, unknown> {
  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) return {};
  const input = { ...(parameters as Record<string, unknown>) };
  const aliases: Array<[string, string, boolean]> = [
    ['CommandLine', 'command', false],
    ['AbsolutePath', 'file_path', false],
    ['TargetFile', 'file_path', false],
    ['Path', 'file_path', false],
    ['CodeContent', 'content', true],
    ['TargetContent', 'old_string', true],
    ['ReplacementContent', 'new_string', true],
  ];
  for (const [from, to, allowEmpty] of aliases) {
    if (to in input) continue;
    const value = input[from];
    if (typeof value === 'string' && (value !== '' || allowEmpty)) {
      input[to] = value;
      delete input[from];
    }
  }
  return input;
}

function toolOutput(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed);
        return typeof parsed === 'string' ? parsed : value;
      } catch {
        return value;
      }
    }
    return value;
  }
  return JSON.stringify(value);
}

function classify(error: string): { failureReason: string; retryable: boolean } {
  const lower = error.toLowerCase();
  if (/authentication|unauthorized|permission denied|api key/.test(lower)) return { failureReason: 'authentication', retryable: false };
  if (/quota|rate limit|billing/.test(lower)) return { failureReason: 'quota_exceeded', retryable: false };
  if (/timed out|timeout/.test(lower)) return { failureReason: 'provider_timeout', retryable: true };
  if (/network|stream interrupted|connection reset|econnreset|enotfound/.test(lower)) return { failureReason: 'provider_network', retryable: true };
  if (/model.*(not found|unsupported|invalid)/.test(lower)) return { failureReason: 'model_error', retryable: false };
  return { failureReason: 'provider_error', retryable: false };
}

export function antigravityConversationMissing(error: string, resumeId: string | null): boolean {
  if (!resumeId) return false;
  const expression = /conversation "([0-9a-f-]{36})" not found/gi;
  for (const match of error.matchAll(expression)) {
    if (match[1]?.toLowerCase() === resumeId.toLowerCase()) return true;
  }
  return false;
}

export function readAntigravityLog(logPath: string, maxBytes = 1024 * 1024): string {
  try {
    const stat = statSync(logPath);
    if (stat.size <= maxBytes) return readFileSync(logPath, 'utf8');
    const descriptor = openSync(logPath, 'r');
    try {
      const buffer = Buffer.alloc(maxBytes);
      const read = readSync(descriptor, buffer, 0, maxBytes, stat.size - maxBytes);
      return buffer.subarray(0, read).toString('utf8');
    } finally {
      closeSync(descriptor);
    }
  } catch {
    return '';
  }
}

export function antigravityConversationFromLog(logPath: string): string | null {
  const matches = [...readAntigravityLog(logPath).matchAll(/conversation=([0-9a-f-]{36})/gi)];
  return matches.at(-1)?.[1] ?? null;
}

function antigravityAppDataDir(logPath: string): string | null {
  const matches = [...readAntigravityLog(logPath).matchAll(/CLI app data directory:\s*(.+)/g)];
  return matches.at(-1)?.[1]?.trim() || null;
}

export function antigravityLogError(logPath: string): string | null {
  const matches = [...readAntigravityLog(logPath).matchAll(/agent executor error:\s*(.+)/gi)];
  return matches.at(-1)?.[1]?.trim() || null;
}

export function antigravityPrintTimedOut(logPath: string): boolean {
  return /Print mode: timed out after \d+ polls/.test(readAntigravityLog(logPath));
}

export async function readAntigravityTranscriptOutput(logPath: string, conversationId: string, maxLineBytes = 1024 * 1024): Promise<string> {
  const appData = antigravityAppDataDir(logPath);
  if (!appData || !/^[0-9a-f-]{36}$/i.test(conversationId)) return '';
  try {
    const root = realpathSync(path.join(appData, 'brain', conversationId));
    const transcript = realpathSync(path.join(root, '.system_generated', 'logs', 'transcript.jsonl'));
    if (!transcript.startsWith(`${root}${path.sep}`)) return '';
    const parts: string[] = [];
    for await (const line of readBoundedLines(createReadStream(transcript), { maxLineBytes })) {
      if (line.truncated) continue;
      const record = object(JSON.parse(line.text));
      if (record?.type === 'USER_INPUT') {
        parts.length = 0;
        continue;
      }
      if (record?.type !== 'PLANNER_RESPONSE' || record.source !== 'MODEL' || record.status !== 'DONE') continue;
      if (typeof record.content === 'string' && record.content.trim()) parts.push(record.content);
    }
    return parts.join('\n\n');
  } catch {
    return '';
  }
}

interface ToolState {
  name: string;
  done: boolean;
}

export class AntigravityProtocol {
  sessionId: string | null = null;
  model: string | null = null;
  resultSeen = false;
  output = '';
  error: string | null = null;
  failureReason: string | null = null;
  retryable = false;
  terminal: 'completed' | 'failed' | 'cancelled' | null = null;
  readonly usage: Record<string, TokenUsage> = {};
  private readonly tools = new Map<number, ToolState>();
  private readonly stepUsage = new Map<number, TokenUsage>();
  private streamedText = '';
  private resultUsage: TokenUsage | null = null;

  normalize(raw: unknown): ProviderEvent[] {
    const envelope = object(raw);
    if (!envelope) return [{ type: 'unknown', providerType: 'non-object', raw }];
    const kind = string(envelope.event);
    const conversationId = string(envelope.conversation_id);
    if (conversationId) this.sessionId = conversationId;
    if (kind === 'init') {
      this.model = string(object(envelope.init)?.model) || this.model;
      return [{ type: 'status', status: 'running', sessionId: this.sessionId ?? undefined }];
    }
    if (kind === 'step_update') {
      const step = object(envelope.step_update);
      if (!step) return [{ type: 'unknown', providerType: 'step_update-invalid', raw: envelope }];
      return this.step(step);
    }
    if (kind === 'result') {
      const result = object(envelope.result);
      if (!result) return [{ type: 'unknown', providerType: 'result-invalid', raw: envelope }];
      return this.result(result);
    }
    return [{ type: 'unknown', providerType: kind || 'missing-event', raw: envelope }];
  }

  plainText(text: string): ProviderEvent {
    const content = this.output ? `\n${text}` : text;
    this.output += content;
    this.streamedText += content;
    return { type: 'message', content, delta: true };
  }

  private step(step: Record<string, unknown>): ProviderEvent[] {
    const index = Number(step.step_index);
    if (!Number.isInteger(index) || index < 0) return [{ type: 'unknown', providerType: 'step-index-invalid', raw: step }];
    const conversationId = string(step.conversation_id);
    if (conversationId) this.sessionId = conversationId;
    const state = string(step.state).toLowerCase();
    const type = string(step.step_type);
    const events: ProviderEvent[] = [];
    if (type === 'agent_response') {
      const delta = string(step.text_delta);
      if (delta) {
        this.output += delta;
        this.streamedText += delta;
        events.push({ type: 'message', content: delta, delta: true });
      }
    }
    if (type === 'error_message') events.push({ type: 'error', message: string(step.text_delta) || 'Antigravity reported an error', retryable: false });
    if (type === 'user_input') events.push({ type: 'status', status: 'user_input', sessionId: this.sessionId ?? undefined });
    if (type === 'tool' && ['active', 'done', 'error'].includes(state)) {
      const current = this.tools.get(index) ?? { name: '', done: false };
      if (!current.done) {
        const info = object(step.tool_info);
        const name = string(step.tool_name) || string(info?.name);
        if (!current.name && name) {
          current.name = name;
          events.push({ type: 'tool_use', callId: `agy-step-${index}`, tool: name, input: normalizeAntigravityToolInput(info?.parameters) });
        }
        if (state === 'done' || state === 'error') {
          let output = toolOutput(info?.output);
          const error = object(info?.error);
          const failed = state === 'error' || Boolean(error);
          if (failed) {
            const detail = [string(error?.type), string(error?.message)].filter(Boolean).join(': ') || 'tool failed';
            output = `Tool error: ${detail}${output ? `\n${output}` : ''}`;
          }
          events.push({ type: 'tool_result', callId: `agy-step-${index}`, tool: current.name || name || 'Tool', output, failed });
          current.done = true;
        }
        this.tools.set(index, current);
      }
    }
    if (['done', 'error'].includes(state) && step.usage) {
      this.stepUsage.set(index, usage(step.usage));
      const total = this.sumStepUsage();
      this.usage[this.model ?? 'unknown'] = total;
      events.push({ type: 'usage', model: this.model ?? 'unknown', usage: total });
    }
    return events;
  }

  private sumStepUsage(): TokenUsage {
    const total: TokenUsage = {};
    for (const value of this.stepUsage.values()) {
      total.inputTokens = (total.inputTokens ?? 0) + (value.inputTokens ?? 0);
      total.outputTokens = (total.outputTokens ?? 0) + (value.outputTokens ?? 0);
      total.cacheReadTokens = (total.cacheReadTokens ?? 0) + (value.cacheReadTokens ?? 0);
      total.cacheWriteTokens = (total.cacheWriteTokens ?? 0) + (value.cacheWriteTokens ?? 0);
    }
    return total;
  }

  private result(result: Record<string, unknown>): ProviderEvent[] {
    this.resultSeen = true;
    const status = string(result.status).trim().toUpperCase();
    this.terminal = ['', 'SUCCESS', 'COMPLETED'].includes(status) ? 'completed' : ['CANCELLED', 'CANCELED', 'ABORTED'].includes(status) ? 'cancelled' : 'failed';
    const response = string(result.response);
    this.error = this.terminal === 'failed' ? string(result.error) || `Antigravity returned ${status || 'unknown'}` : null;
    if (this.error) {
      const classified = classify(this.error);
      this.failureReason = classified.failureReason;
      this.retryable = classified.retryable;
    }
    const hadStreamedText = this.streamedText.length > 0;
    if (response) {
      this.output = response;
      if (!hadStreamedText) this.streamedText = response;
    }
    if (result.usage) this.resultUsage = usage(result.usage);
    const events: ProviderEvent[] = [{ type: 'status', status: this.terminal, sessionId: this.sessionId ?? undefined }];
    if (response && !hadStreamedText) events.push({ type: 'message', content: response, delta: false });
    if (this.resultUsage && this.stepUsage.size === 0) {
      this.usage[this.model ?? 'unknown'] = this.resultUsage;
      events.push({ type: 'usage', model: this.model ?? 'unknown', usage: this.resultUsage });
    }
    return events;
  }

  recover(text: string): ProviderEvent | null {
    if (this.output.trim() || !text.trim()) return null;
    this.output = text;
    this.streamedText = text;
    return { type: 'message', content: text, delta: false };
  }

  final(input: {
    code: number | null;
    stderr: string;
    durationMs: number;
    continuity: ProviderResult['continuity'];
    cancelled: boolean;
    logPath: string;
  }): ProviderResult {
    let status = this.terminal ?? (this.output ? 'completed' : 'failed');
    if (input.cancelled) status = 'cancelled';
    if (!input.cancelled && !this.error) {
      const logError = antigravityLogError(input.logPath);
      if (logError) this.error = `Antigravity provider error: ${logError}`;
      else if (antigravityPrintTimedOut(input.logPath)) this.error = 'Antigravity print timeout elapsed before a final response';
      else if (input.code !== 0) this.error = input.stderr.trim() || `Antigravity exited ${input.code ?? 'unknown'}`;
      else if (!this.output.trim()) this.error = input.stderr.trim() || 'Antigravity exited without stdout or a recoverable transcript response';
      if (this.error) {
        if (antigravityPrintTimedOut(input.logPath)) {
          this.failureReason = 'provider_timeout';
          this.retryable = true;
        } else {
          const classified = classify(this.error);
          this.failureReason = classified.failureReason;
          this.retryable = classified.retryable;
        }
      }
    }
    if (this.error && status !== 'cancelled') status = 'failed';
    if (status !== 'completed') this.output = '';
    return {
      status,
      output: this.output,
      error: this.error ?? (status === 'cancelled' ? 'Cancelled by user' : null),
      durationMs: input.durationMs,
      sessionId: this.sessionId,
      continuity: input.continuity,
      failureReason: this.failureReason,
      retryable: this.retryable,
      usage: this.usage,
    };
  }
}
