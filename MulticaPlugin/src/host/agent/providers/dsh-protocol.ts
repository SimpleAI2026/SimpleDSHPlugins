import type { ModelDescriptor, ModelEffort, ProviderEvent, ProviderResult, TokenUsage } from '../../../shared/runtime-protocol/index.ts';
import { sanitizeAcpDiagnostic } from './acp-client.ts';

export const DSH_PROTOCOL_VERSION = 1;
export const DSH_PROFILE_NAME = 'multica';

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function str(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }

function count(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function parseDshModelId(value: string | null | undefined): { provider: string; id: string } | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  const slash = trimmed.indexOf('/');
  if (slash <= 0 || slash === trimmed.length - 1) {
    throw Object.assign(new Error('dsh model must use the provider/model ID advertised by DSH'), { failureReason: 'model_error', retryable: false });
  }
  let provider: string;
  let id: string;
  try {
    provider = decodeURIComponent(trimmed.slice(0, slash));
    id = decodeURIComponent(trimmed.slice(slash + 1));
  } catch {
    throw Object.assign(new Error('dsh model provider or ID has invalid URI encoding'), { failureReason: 'model_error', retryable: false });
  }
  if (!provider.trim() || !id.trim() || /[\0\r\n]/.test(provider) || /[\0\r\n]/.test(id)) {
    throw Object.assign(new Error('dsh model must use a non-empty provider/model ID advertised by DSH'), { failureReason: 'model_error', retryable: false });
  }
  return { provider, id };
}

export function parseDshModelsOutput(output: string): { items: ModelDescriptor[]; sawModelsFrame: boolean; unsupportedVersion: boolean } {
  const items: ModelDescriptor[] = [];
  const seen = new Set<string>();
  let sawModelsFrame = false;
  let unsupportedVersion = false;
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let raw: unknown;
    try { raw = JSON.parse(line); } catch { continue; }
    const frame = obj(raw);
    if (!frame || frame.type !== 'models') continue;
    if (frame.v !== DSH_PROTOCOL_VERSION) {
      unsupportedVersion = true;
      continue;
    }
    sawModelsFrame = true;
    const list = Array.isArray(frame.models) ? frame.models : [];
    for (const value of list) {
      const row = obj(value);
      if (!row) continue;
      const id = typeof row.id === 'string' ? row.id.trim() : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const thinking = obj(row.thinking);
      const levels = Array.isArray(thinking?.supported_levels) ? thinking.supported_levels
        : Array.isArray(thinking?.supportedLevels) ? thinking.supportedLevels : [];
      const efforts: ModelEffort[] = [];
      const effortSeen = new Set<string>();
      for (const entry of levels) {
        const level = obj(entry);
        const effortId = str(level?.value ?? level?.id ?? (typeof entry === 'string' ? entry : ''));
        if (!effortId || effortSeen.has(effortId)) continue;
        effortSeen.add(effortId);
        efforts.push({ id: effortId, label: str(level?.label ?? level?.name) || effortId });
      }
      const defaultEffort = str(thinking?.default_level ?? thinking?.defaultLevel);
      const slash = id.indexOf('/');
      const provider = str(row.provider) || (slash > 0 ? id.slice(0, slash) : '');
      items.push({
        id,
        label: str(row.label) || id,
        ...(provider ? { provider } : {}),
        isDefault: row.default === true,
        efforts,
        ...(defaultEffort ? { defaultEffort } : {}),
      });
    }
  }
  return { items, sawModelsFrame, unsupportedVersion };
}

const MODEL_ERROR_CODES = new Set([
  'model_not_found', 'model_error', 'invalid_model', 'unsupported_model', 'unknown_model',
  'model_rejected', 'unsupported_effort', 'invalid_effort', 'invalid_reasoning_effort', 'reasoning_effort_unsupported',
]);

function isModelFailureCode(code: string): boolean {
  return MODEL_ERROR_CODES.has(code.toLowerCase());
}

interface DshTerminal {
  status: ProviderResult['status'];
  output: string;
  error: string | null;
  errorCode: string;
  sessionId: string | null;
  resumeRejected: boolean;
}

export interface DshFinishInput {
  durationMs: number;
  continuity: ProviderResult['continuity'];
  signalAborted: boolean;
  timedOut?: boolean;
  stderrTail?: string;
  secrets?: string[];
}

export class DshProtocol {
  readonly requestId: string;
  ready = false;
  sessionId: string | null = null;
  protocolError = '';
  streamError = '';
  streamErrorCode = '';
  invalidFrames = 0;
  frameCount = 0;
  private result: DshTerminal | null = null;
  private cancelRequested = false;
  private fatalError = false;
  private readonly usage = new Map<string, TokenUsage>();
  private readonly onFirstResult: () => void;

  constructor(requestId: string, onFirstResult: () => void = () => undefined) {
    this.requestId = requestId;
    this.onFirstResult = onFirstResult;
  }

  get hasResult(): boolean { return this.result !== null; }

  get resumeRejected(): boolean {
    if (this.streamErrorCode.toLowerCase() === 'resume_rejected' || this.protocolError.includes('resume_rejected')) return true;
    if (!this.result) return false;
    if (this.result.resumeRejected) return true;
    return /resume_rejected|session (not found|does not exist|expired)|unknown session/i.test(`${this.result.errorCode} ${this.result.error ?? ''}`);
  }

  get modelRejectedBeforeTurn(): boolean {
    if (this.result) return this.result.status === 'failed' && isModelFailureCode(this.result.errorCode);
    return isModelFailureCode(this.streamErrorCode);
  }

  markCancelRequested(): void {
    if (!this.cancelRequested) {
      this.cancelRequested = true;
    }
  }

  private normalizeStatus(raw: unknown, stopReason: unknown): ProviderResult['status'] {
    const value = str(raw).toLowerCase();
    if (value === 'completed') return 'completed';
    if (value === 'cancelled' || value === 'canceled') return 'cancelled';
    if (value === 'failed') return 'failed';
    const stop = str(stopReason).toLowerCase();
    if (stop === 'end_turn') return 'completed';
    if (stop === 'cancelled' || stop === 'aborted') return 'cancelled';
    return 'failed';
  }

  handleValue(raw: unknown): ProviderEvent[] {
    const frame = obj(raw);
    if (!frame) {
      this.invalidFrames += 1;
      return [{ type: 'unknown', providerType: 'non-object-json', raw: null }];
    }
    if (frame.v !== DSH_PROTOCOL_VERSION) {
      this.protocolError = `dsh returned unsupported protocol version ${String(frame.v)}`;
      return [{ type: 'unknown', providerType: 'unsupported-version', raw: { v: frame.v ?? null } }];
    }
    const frameRequestId = str(frame.request_id);
    if (frameRequestId && frameRequestId !== this.requestId) return [];
    this.frameCount += 1;

    switch (str(frame.type)) {
      case 'ready':
        this.ready = frame.runtime === 'dsh';
        if (!this.ready) {
          this.protocolError = `dsh ready frame reported unexpected runtime ${str(frame.runtime) || '(missing)'}`;
          this.fatalError = true;
        }
        return [];
      case 'session': {
        this.sessionId = str(frame.session_id) || this.sessionId;
        return [{ type: 'status', status: frame.resumed === true ? 'resumed' : 'running', ...(this.sessionId ? { sessionId: this.sessionId } : {}) }];
      }
      case 'text': {
        const content = typeof frame.content === 'string' ? frame.content : '';
        return content ? [{ type: 'message', content, delta: true }] : [];
      }
      case 'thinking': {
        const content = typeof frame.content === 'string' ? frame.content : '';
        return content ? [{ type: 'thinking', content, delta: true }] : [];
      }
      case 'tool_call': {
        const callId = str(frame.call_id);
        const tool = str(frame.name) || 'tool';
        let input: Record<string, unknown> = {};
        if (typeof frame.arguments === 'string' && frame.arguments.trim()) {
          try {
            const parsed: unknown = JSON.parse(frame.arguments);
            input = obj(parsed) ?? { raw: frame.arguments };
          } catch { input = { raw: frame.arguments }; }
        } else if (obj(frame.arguments)) {
          input = obj(frame.arguments)!;
        }
        return [{ type: 'tool_use', callId, tool, input }];
      }
      case 'tool_result': {
        const output = typeof frame.output === 'string' ? frame.output : frame.output === undefined ? '' : JSON.stringify(frame.output);
        return [{ type: 'tool_result', callId: str(frame.call_id), tool: str(frame.name) || 'tool', output, failed: frame.is_error === true }];
      }
      case 'usage': {
        const modelName = str(frame.model);
        const providerName = str(frame.provider);
        const key = providerName && modelName ? `${providerName}/${modelName}` : modelName || providerName;
        if (!key) return [];
        const current = this.usage.get(key) ?? {};
        const next: TokenUsage = {
          inputTokens: (current.inputTokens ?? 0) + count(frame.input_tokens),
          outputTokens: (current.outputTokens ?? 0) + count(frame.output_tokens),
          ...((frame.cache_read_tokens !== undefined || current.cacheReadTokens !== undefined) ? { cacheReadTokens: (current.cacheReadTokens ?? 0) + count(frame.cache_read_tokens) } : {}),
          ...((frame.cache_write_tokens !== undefined || current.cacheWriteTokens !== undefined) ? { cacheWriteTokens: (current.cacheWriteTokens ?? 0) + count(frame.cache_write_tokens) } : {}),
        };
        this.usage.set(key, next);
        return [{ type: 'usage', model: key, usage: next }];
      }
      case 'protocol_error': {
        const code = str(frame.code) || 'protocol_error';
        const message = str(frame.message);
        this.protocolError = message ? `${code}: ${message}` : code;
        this.fatalError = true;
        if (code.toLowerCase().includes('resume_rejected')) this.streamErrorCode = 'resume_rejected';
        return [{ type: 'error', message: this.protocolError, code, retryable: false }];
      }
      case 'error': {
        const code = str(frame.code) || 'runtime_error';
        const message = str(frame.message) || 'dsh runtime error';
        this.streamError = message ? `${code}: ${message}` : code;
        this.streamErrorCode = code;
        return [{ type: 'error', message: this.streamError, code, retryable: !isModelFailureCode(code) }];
      }
      case 'result': {
        if (this.result || this.fatalError) return [];
        const wireError = obj(frame.error);
        const errorCode = str(wireError?.code);
        const wireMessage = str(wireError?.message);
        const errorText = errorCode && wireMessage ? `${errorCode}: ${wireMessage}` : wireMessage || errorCode || null;
        const status = this.normalizeStatus(frame.status, frame.stop_reason);
        const sessionId = str(frame.session_id) || this.sessionId || null;
        if (sessionId) this.sessionId = sessionId;
        this.result = {
          status: errorText && status === 'completed' ? 'failed' : status,
          output: typeof frame.output === 'string' ? frame.output : '',
          error: this.normalizeStatus(frame.status, frame.stop_reason) === 'completed' && !errorText ? null : (errorText ?? (status === 'cancelled' ? null : 'dsh run failed')),
          errorCode,
          sessionId,
          resumeRejected: frame.resume_rejected === true,
        };
        this.onFirstResult();
        return [];
      }
      default:
        return [{ type: 'unknown', providerType: str(frame.type) || 'missing-type', raw: { type: frame.type ?? null } }];
    }
  }

  private usageObject(): Record<string, TokenUsage> {
    return Object.fromEntries(this.usage.entries());
  }

  finish(input: DshFinishInput): ProviderResult {
    const secrets = input.secrets ?? [];
    const usage = this.usageObject();
    const usageKeys = Object.keys(usage).filter((key) => key && key !== 'unknown');
    const effectiveModel = usageKeys.length === 1 ? usageKeys[0]! : null;
    const cleanError = (text: string | null): string | null => text ? sanitizeAcpDiagnostic(text, secrets, 1500) : null;
    const stderrNote = cleanError(input.stderrTail ?? '');

    if (this.result) {
      const modelFailure = isModelFailureCode(this.result.errorCode);
      return {
        status: this.result.status,
        output: this.result.status === 'completed' ? this.result.output : '',
        error: cleanError(this.result.error) ?? (this.result.status === 'completed' ? null : 'dsh run failed'),
        durationMs: Math.max(0, Math.floor(input.durationMs)),
        sessionId: this.result.sessionId ?? this.sessionId,
        continuity: input.continuity,
        failureReason: this.result.status === 'completed' || this.result.status === 'cancelled' ? null : modelFailure ? 'model_error' : this.result.resumeRejected ? 'session_not_found' : 'provider_error',
        retryable: this.result.status === 'completed' || this.result.status === 'cancelled' ? false : modelFailure || this.result.resumeRejected ? false : true,
        usage,
        effectiveModel,
      };
    }

    if (input.signalAborted || this.cancelRequested) {
      return {
        status: 'cancelled',
        output: '',
        error: 'dsh execution cancelled',
        durationMs: Math.max(0, Math.floor(input.durationMs)),
        sessionId: this.sessionId,
        continuity: input.continuity,
        failureReason: null,
        retryable: false,
        usage,
        effectiveModel,
      };
    }

    let error: string;
    let failureReason: string;
    let retryable = false;
    if (input.timedOut) {
      error = `dsh timed out${stderrNote ? ` (${stderrNote})` : ''}`;
      failureReason = 'provider_timeout';
      retryable = true;
    } else if (this.protocolError) {
      error = this.protocolError;
      failureReason = this.streamErrorCode === 'resume_rejected' ? 'session_not_found' : 'protocol_error';
      retryable = false;
    } else if (this.streamError) {
      error = this.streamError;
      failureReason = this.streamErrorCode.toLowerCase().includes('resume_rejected') ? 'session_not_found' : isModelFailureCode(this.streamErrorCode) ? 'model_error' : 'provider_error';
      retryable = failureReason === 'provider_error';
    } else if (!this.ready) {
      error = `dsh exited before the runtime protocol became ready${stderrNote ? `: ${stderrNote}` : ''}`;
      failureReason = 'startup_error';
    } else {
      error = `dsh exited without a terminal result${stderrNote ? `: ${stderrNote}` : ''}`;
      failureReason = 'stream_missing_result';
    }

    return {
      status: 'failed',
      output: '',
      error: cleanError(error),
      durationMs: Math.max(0, Math.floor(input.durationMs)),
      sessionId: this.sessionId,
      continuity: input.continuity,
      failureReason,
      retryable,
      usage,
      effectiveModel,
    };
  }
}
