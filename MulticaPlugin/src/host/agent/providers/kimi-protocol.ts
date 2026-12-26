import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { ModelDescriptor, ModelEffort, ProviderEvent, ProviderResult, TokenUsage } from '../../../shared/runtime-protocol/index.ts';
import { AcpRpcError, sanitizeAcpDiagnostic } from './acp-client.ts';

function obj(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function str(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }

function firstString(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = str(record[key]);
    if (value) return value;
  }
  return '';
}

export function kimiToolNameFromTitle(title: string, kind = '', fallbackName = ''): string {
  const rawTitle = title.trim();
  let candidate = rawTitle;
  if (rawTitle === 'execute code') candidate = 'execute_code';
  else if (rawTitle.includes(':')) {
    const prefix = rawTitle.slice(0, rawTitle.indexOf(':')).trim();
    const lower = prefix.toLowerCase();
    if (lower === 'terminal') candidate = 'terminal';
    else if (lower === 'read') candidate = 'read_file';
    else if (lower === 'write') candidate = 'write_file';
    else if (lower.startsWith('patch')) candidate = 'patch';
    else if (lower === 'search') candidate = 'search_files';
    else if (lower === 'web search') candidate = 'web_search';
    else if (lower === 'extract') candidate = 'web_extract';
    else if (lower === 'delegate') candidate = 'delegate_task';
    else if (lower === 'analyze image') candidate = 'vision_analyze';
    else candidate = prefix;
  } else if (!rawTitle) {
    switch (kind.trim().toLowerCase()) {
      case 'read': candidate = 'read_file'; break;
      case 'edit': candidate = 'write_file'; break;
      case 'execute': candidate = 'terminal'; break;
      case 'search': candidate = 'search_files'; break;
      case 'fetch': candidate = 'web_search'; break;
      case 'think': candidate = 'thinking'; break;
      default: candidate = fallbackName.trim();
    }
  }

  const colon = candidate.indexOf(':');
  const head = (colon > 0 ? candidate.slice(0, colon) : candidate).trim().toLowerCase();
  switch (head) {
    case 'read': case 'read file': return 'read_file';
    case 'write': case 'write file': return 'write_file';
    case 'edit': case 'patch': return 'edit_file';
    case 'shell': case 'bash': case 'terminal': case 'run command': case 'run shell command': return 'terminal';
    case 'search': case 'grep': case 'find': return 'search_files';
    case 'glob': return 'glob';
    case 'web search': return 'web_search';
    case 'fetch': case 'web fetch': return 'web_fetch';
    case 'todo': case 'todo write': return 'todo_write';
    default: return head ? head.replaceAll(' ', '_') : (fallbackName.trim().toLowerCase().replaceAll(' ', '_') || 'tool');
  }
}

export interface AcpEffortOptionInfo {
  configId: string;
  currentValue: string;
  choices: ModelEffort[];
}

export function parseAcpEffortOption(sessionResult: unknown): AcpEffortOptionInfo | null {
  const record = obj(sessionResult);
  const rawOptions = record?.configOptions ?? record?.config_options;
  if (!Array.isArray(rawOptions)) return null;
  for (const value of rawOptions) {
    const option = obj(value);
    if (!option) continue;
    const id = str(option.id);
    const category = str(option.category).toLowerCase();
    const idLower = id.toLowerCase();
    if (!['effort', 'thought_level', 'thinking'].includes(idLower) && !['thought_level', 'effort'].includes(category)) continue;
    if (!id) continue;
    const choices: ModelEffort[] = [];
    const seen = new Set<string>();
    for (const rawChoice of Array.isArray(option.options) ? option.options : []) {
      const choice = obj(rawChoice);
      const choiceValue = str(choice?.value);
      if (!choiceValue || seen.has(choiceValue)) continue;
      seen.add(choiceValue);
      choices.push({ id: choiceValue, label: str(choice?.name) || choiceValue });
    }
    const currentValue = firstString(option, ['currentValue', 'current_value']);
    return { configId: id, currentValue: choices.some((choice) => choice.id === currentValue) ? currentValue : '', choices };
  }
  return null;
}

function parseModelsBlock(record: Record<string, unknown>) {
  const models = obj(record.models);
  if (!models) return { items: [] as ModelDescriptor[], currentModelId: null as string | null };
  const available = Array.isArray(models.availableModels) ? models.availableModels : Array.isArray(models.available_models) ? models.available_models : [];
  const currentModelId = firstString(models, ['currentModelId', 'current_model_id']) || null;
  const items: ModelDescriptor[] = [];
  const seen = new Set<string>();
  for (const value of available) {
    const row = obj(value);
    if (!row) continue;
    const id = firstString(row, ['modelId', 'model_id']);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const label = str(row.name) || id;
    const colon = id.indexOf(':');
    items.push({ id, label, ...(colon > 0 ? { provider: id.slice(0, colon) } : {}), isDefault: id === currentModelId, efforts: [] });
  }
  return { items, currentModelId };
}

function parseConfigOptionModels(record: Record<string, unknown>) {
  const options = record.configOptions ?? record.config_options;
  if (!Array.isArray(options)) return { items: [] as ModelDescriptor[], currentModelId: null as string | null };
  for (const value of options) {
    const option = obj(value);
    if (!option) continue;
    if (str(option.id).toLowerCase() !== 'model' && str(option.category).toLowerCase() !== 'model') continue;
    const currentModelId = firstString(option, ['currentValue', 'current_value']) || null;
    const items: ModelDescriptor[] = [];
    const seen = new Set<string>();
    for (const rawChoice of Array.isArray(option.options) ? option.options : []) {
      const choice = obj(rawChoice);
      const id = str(choice?.value);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const colon = id.indexOf(':');
      items.push({ id, label: str(choice?.name) || id, ...(colon > 0 ? { provider: id.slice(0, colon) } : {}), isDefault: id === currentModelId, efforts: [] });
    }
    if (items.length) return { items, currentModelId };
  }
  return { items: [] as ModelDescriptor[], currentModelId: null as string | null };
}

export function kimiSupportsThinkingEfforts(version: string): boolean {
  const match = version.trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return false;
  const actual = [Number(match[1]), Number(match[2]), Number(match[3])];
  const minimum = [0, 29, 0];
  for (let index = 0; index < 3; index += 1) {
    if (actual[index] !== minimum[index]) return actual[index]! > minimum[index]!;
  }
  return true;
}

export function parseKimiSessionModels(sessionResult: unknown, agentVersion = ''): {
  items: ModelDescriptor[];
  currentModelId: string | null;
  effortOption: AcpEffortOptionInfo | null;
} {
  const record = obj(sessionResult) ?? {};
  let { items, currentModelId } = parseModelsBlock(record);
  if (!items.length) ({ items, currentModelId } = parseConfigOptionModels(record));
  const effortOption = parseAcpEffortOption(sessionResult);
  if (effortOption && effortOption.choices.length && kimiSupportsThinkingEfforts(agentVersion)) {
    for (const item of items) {
      if (item.isDefault) {
        item.efforts = effortOption.choices.map((choice) => ({ ...choice }));
        if (effortOption.currentValue) item.defaultEffort = effortOption.currentValue;
      }
    }
  }
  return { items, currentModelId, effortOption };
}

export function extractAcpSessionId(result: unknown): string {
  const record = obj(result);
  return record ? firstString(record, ['sessionId', 'session_id']) : '';
}

export function resolveResumedSessionId(requested: string, result: unknown): string {
  return extractAcpSessionId(result) || requested;
}

export function acpConfigOptionCurrentValue(result: unknown, configId: string): string | null {
  const record = obj(result);
  const options = record?.configOptions ?? record?.config_options;
  if (!Array.isArray(options)) return null;
  for (const value of options) {
    const option = obj(value);
    if (option && str(option.id) === configId) {
      const current = firstString(option, ['currentValue', 'current_value']);
      return current || null;
    }
  }
  return null;
}

const ACP_SESSION_UNUSABLE_RE = /(no such|unknown|invalid|expired|unrecogni[sz]ed|nonexistent|missing)\s+(session|conversation|thread)|no\s+(session|conversation|thread)\s+found|(session|conversation|thread)(\s+(id|identifier))?(\s+"?[\w-]+"?)?\s+(is\s+)?(not found|does not exist|doesn't exist|no longer exists|expired|invalid|unknown|unrecogni[sz]ed)/i;
const ACP_SESSION_REQUEST_COMPLAINT_RE = /(no such|unknown|invalid|expired|unrecogni[sz]ed|nonexistent|missing)\s+(session|conversation|thread)\s+(params?|parameters?|request|requests|config|configuration|option|options|capability|capabilities|mode|setup)/i;

function acpSessionNotFoundWording(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.includes('session not found') || lower.includes('no session found') || lower.includes('unknown session');
}

export function isAcpSessionNotFound(cause: unknown): boolean {
  if (!(cause instanceof AcpRpcError)) return false;
  if (![-32603, -32602, -32002, -32000].includes(cause.code)) return false;
  return acpSessionNotFoundWording(`${cause.rpcMessage} ${cause.dataText}`);
}

export function isAcpResumeRejected(cause: unknown): boolean {
  if (!(cause instanceof AcpRpcError)) return false;
  const text = `${cause.rpcMessage} ${cause.dataText}`.replace(ACP_SESSION_REQUEST_COMPLAINT_RE, ' ');
  return acpSessionNotFoundWording(text) || ACP_SESSION_UNUSABLE_RE.test(text);
}

interface PermissionOption { optionId: string; kind: string }

function isGrantKind(kind: string): boolean {
  return kind === 'allow_once' || kind === 'allow_always';
}

function isChoiceRequest(title: string, options: PermissionOption[]): boolean {
  if (title.trim().toLowerCase() === 'askuserquestion') return true;
  return options.filter((option) => option.optionId && option.kind.toLowerCase() === 'allow_once').length > 1;
}

export function kimiPermissionResponse(params: unknown, permissionMode: string): unknown {
  const record = obj(params) ?? {};
  const toolCall = obj(record.toolCall) ?? obj(record.tool_call) ?? {};
  const options: PermissionOption[] = (Array.isArray(record.options) ? record.options : []).map((value) => {
    const row = obj(value) ?? {};
    return { optionId: str(row.optionId), kind: str(row.kind).toLowerCase() };
  });
  const rejectOnce = options.find((option) => option.optionId && option.kind === 'reject_once');
  const deny = (): unknown => rejectOnce
    ? { outcome: { outcome: 'selected', optionId: rejectOnce.optionId } }
    : { jsonrpcError: { code: -32603, message: 'no auto-selectable permission option offered' } };

  if (permissionMode !== 'isolated-autonomous') return deny();
  if (!isChoiceRequest(str(toolCall.title), options)) {
    for (const want of ['allow_session', 'approve_for_session']) {
      const match = options.find((option) => option.optionId === want && isGrantKind(option.kind));
      if (match) return { outcome: { outcome: 'selected', optionId: match.optionId } };
    }
    const allowOnce = options.find((option) => option.optionId && option.kind === 'allow_once');
    if (allowOnce) return { outcome: { outcome: 'selected', optionId: allowOnce.optionId } };
  }
  return deny();
}

function extractToolText(content: unknown): string {
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const value of content) {
    const block = obj(value);
    if (!block) continue;
    if (block.type === 'content') {
      const inner = obj(block.content);
      if (inner?.type === 'text' && typeof inner.text === 'string' && inner.text) parts.push(inner.text);
    } else if (block.type === 'diff') {
      const filePath = str(block.path);
      parts.push(`diff ${filePath}`.trim());
    } else if (typeof block.text === 'string' && block.text) {
      parts.push(block.text);
    }
  }
  return parts.join('\n');
}

function rawOutputText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return String(value); }
}

function parseToolInputText(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return obj(parsed) ?? { text: trimmed };
  } catch {
    return { text: trimmed };
  }
}

const ACP_ERROR_HEADER_RE = /(?:⚠️|❌|\[ERROR\]).*(?:BadRequestError|AuthenticationError|RateLimitError|HTTP [0-9]{3}|Non-retryable|API call failed)/;
const ACP_ERROR_DETAIL_RE = /(?:Error:|detail:|Details:)\s*(.+)/;
const ACP_TERMINAL_ERROR_RE = /(?:❌|\[ERROR\]|after \d+ retr|Non-retryable|BadRequestError|AuthenticationError|OAuth\w*Error|No LLM provider configured|insufficient_quota|invalid_api_key)/i;
const KIMI_PROVIDER_API_ERROR_RE = /provider\.api_error/;
const KIMI_TERMINAL_ERROR_RE = /provider\.api_error: (?:400|401|403)/;
const AGENT_OUTPUT_TERMINAL_RE = /API call failed after \d+ retr(?:y|ies)|OAuth\w*Error/i;

export class KimiProviderErrorSniffer {
  private readonly lines: string[] = [];
  private readonly seen = new Set<string>();
  private terminal = false;

  observeLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) return;
    const isKimiErr = KIMI_PROVIDER_API_ERROR_RE.test(line);
    const isHeader = ACP_ERROR_HEADER_RE.test(line);
    if (!(isHeader || ACP_ERROR_DETAIL_RE.test(line) || isKimiErr || ACP_TERMINAL_ERROR_RE.test(line))) return;
    if (ACP_TERMINAL_ERROR_RE.test(line) || KIMI_TERMINAL_ERROR_RE.test(line)) this.terminal = true;
    if (this.seen.has(line)) return;
    this.seen.add(line);
    this.lines.push(line.slice(0, 1024));
    if (this.lines.length > 16) this.lines.splice(0, this.lines.length - 16);
  }

  message(): string {
    if (!this.lines.length) return '';
    const apiErrIndex = this.lines.findLastIndex((line) => KIMI_TERMINAL_ERROR_RE.test(line));
    if (apiErrIndex >= 0) {
      for (let index = apiErrIndex; index < this.lines.length; index += 1) {
        const detail = this.lines[index]!.match(ACP_ERROR_DETAIL_RE)?.[1]?.trim();
        if (detail) return `kimi provider error: ${detail.slice(0, 500)}`;
      }
      return `kimi provider error: ${this.lines[apiErrIndex]!.slice(0, 500)}`;
    }
    for (let index = this.lines.length - 1; index >= 0; index -= 1) {
      const detail = this.lines[index]!.match(ACP_ERROR_DETAIL_RE)?.[1]?.trim();
      if (detail) return `kimi provider error: ${detail.slice(0, 500)}`;
    }
    return `kimi provider error: ${this.lines[this.lines.length - 1]!.slice(0, 500)}`;
  }

  terminalMessage(): string { return this.terminal ? this.message() : ''; }
}

function nonNegativeInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.floor(value);
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) && Number(value) >= 0) return Math.floor(Number(value));
  return undefined;
}

export function parseAcpTokenUsage(value: unknown, meta?: unknown): TokenUsage | null {
  const sources = [obj(value), obj(meta)];
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;
  let cacheReadTokens: number | undefined;
  let cacheWriteTokens: number | undefined;
  let totalTokens: number | undefined;
  for (const source of sources) {
    if (!source) continue;
    inputTokens ??= nonNegativeInt(source.inputTokens ?? source.input_tokens ?? source.promptTokens ?? source.prompt_tokens);
    outputTokens ??= nonNegativeInt(source.outputTokens ?? source.output_tokens ?? source.completionTokens ?? source.completion_tokens);
    cacheReadTokens ??= nonNegativeInt(source.cacheReadTokens ?? source.cachedReadTokens ?? source.cache_read_tokens ?? source.cached_read_tokens);
    cacheWriteTokens ??= nonNegativeInt(source.cacheWriteTokens ?? source.cache_write_tokens);
    totalTokens ??= nonNegativeInt(source.totalTokens ?? source.total_tokens);
  }
  if (inputTokens === undefined && outputTokens === undefined && cacheReadTokens === undefined && cacheWriteTokens === undefined) return null;
  let input = inputTokens ?? 0;
  if (totalTokens !== undefined && cacheReadTokens !== undefined && cacheReadTokens <= input && totalTokens === input + (outputTokens ?? 0)) {
    input -= cacheReadTokens;
  }
  const usage: TokenUsage = {};
  if (inputTokens !== undefined) usage.inputTokens = input;
  if (outputTokens !== undefined) usage.outputTokens = outputTokens;
  if (cacheReadTokens !== undefined) usage.cacheReadTokens = cacheReadTokens;
  if (cacheWriteTokens !== undefined) usage.cacheWriteTokens = cacheWriteTokens;
  return usage;
}

export interface KimiWireSummary {
  usage: Record<string, TokenUsage>;
  mainTurnError: string | null;
}

export function readKimiWireSummary(options: {
  baseEnv?: NodeJS.ProcessEnv;
  env?: Record<string, string>;
  cwd?: string;
  sessionId: string | null;
  startTimeMs: number;
  resumed: boolean;
  fallbackModel: string;
  secrets?: string[];
}): KimiWireSummary {
  const empty: KimiWireSummary = { usage: {}, mainTurnError: null };
  const sessionId = options.sessionId?.trim() ?? '';
  if (!sessionId || sessionId === '.' || sessionId === '..' || sessionId.includes('/') || sessionId.includes('\\')) return empty;
  const env = options.env ?? {};
  const baseEnv = options.baseEnv ?? process.env;
  let kimiHome = str(env.KIMI_CODE_HOME ?? baseEnv.KIMI_CODE_HOME);
  if (!kimiHome) {
    const home = str(env.HOME ?? baseEnv.HOME) || str(baseEnv.USERPROFILE);
    if (!home) return empty;
    kimiHome = path.join(home, '.kimi-code');
  }
  if (!path.isAbsolute(kimiHome)) kimiHome = path.resolve(options.cwd || str(options.env?.PWD) || process.cwd(), kimiHome);
  const root = path.join(kimiHome, 'sessions');
  const usage: Record<string, TokenUsage> = {};
  let mainTurnError: string | null = null;
  let workspaces: string[] = [];
  try { workspaces = readdirSync(root); } catch { return empty; }
  for (const workspace of workspaces.slice(0, 64)) {
    const agentsDir = path.join(root, workspace, sessionId, 'agents');
    let agents: string[] = [];
    try { agents = readdirSync(agentsDir); } catch { continue; }
    for (const agent of agents.slice(0, 16)) {
      const wirePath = path.join(agentsDir, agent, 'wire.jsonl');
      try {
        if (!existsSync(wirePath)) continue;
        const content = readFileSync(wirePath, 'utf8').slice(0, 8 * 1024 * 1024);
        for (const line of content.split('\n')) {
          if (!line.includes('usage.record') && !line.includes('agent.turn.ended')) continue;
          let record: Record<string, unknown> | null;
          try { record = obj(JSON.parse(line)); } catch { continue; }
          if (!record) continue;
          const time = nonNegativeInt(record.time) ?? 0;
          if (time <= 0 ? options.resumed : time < options.startTimeMs) continue;
          if (record.type === 'usage.record') {
            const buckets = obj(record.usage) ?? {};
            const inputTokens = nonNegativeInt(buckets.inputOther) ?? 0;
            const outputTokens = nonNegativeInt(buckets.output) ?? 0;
            const cacheReadTokens = nonNegativeInt(buckets.inputCacheRead) ?? 0;
            const cacheWriteTokens = nonNegativeInt(buckets.inputCacheCreation) ?? 0;
            const model = str(record.model) || options.fallbackModel || 'unknown';
            const current = usage[model] ?? {};
            const nextInput = (current.inputTokens ?? 0) + inputTokens;
            const nextOutput = (current.outputTokens ?? 0) + outputTokens;
            const nextCacheRead = (current.cacheReadTokens ?? 0) + cacheReadTokens;
            const nextCacheWrite = (current.cacheWriteTokens ?? 0) + cacheWriteTokens;
            usage[model] = {
              inputTokens: nextInput,
              outputTokens: nextOutput,
              ...(nextCacheRead > 0 || current.cacheReadTokens !== undefined ? { cacheReadTokens: nextCacheRead } : {}),
              ...(nextCacheWrite > 0 || current.cacheWriteTokens !== undefined ? { cacheWriteTokens: nextCacheWrite } : {}),
            };
          } else if (record.type === 'agent.turn.ended' && agent === 'main' && record.outcome === 'failed') {
            const err = obj(record.errorMessage);
            const detail = err ? firstString(err, ['message', 'code']) : str(record.errorMessage);
            mainTurnError = sanitizeAcpDiagnostic(detail || 'kimi turn failed: runtime recorded an unclassified failure', options.secrets, 500);
          }
        }
      } catch { /* best-effort scan */ }
    }
  }
  return { usage, mainTurnError };
}

interface PendingTool {
  tool: string;
  input: Record<string, unknown> | null;
  argsText: string;
  emitted: boolean;
}

export interface KimiTurnFinishInput {
  durationMs: number;
  continuity: ProviderResult['continuity'];
  cancelled: boolean;
  timedOut?: boolean;
  sessionId: string | null;
  promptError?: unknown;
  promptResponse?: unknown;
  setupFailure?: boolean;
  withholdSessionId?: boolean;
  stderrTail?: string;
  wire?: KimiWireSummary;
  secrets?: string[];
}

export class KimiProtocol {
  sessionId: string | null = null;
  currentModelId: string | null = null;
  effectiveModel: string | null = null;
  effectiveReasoningEffort: string | null = null;
  effortOption: AcpEffortOptionInfo | null = null;
  streamingCurrentTurn = false;
  stopReason = '';
  private deliverable = '';
  private full = '';
  private lastTextBlock = '';
  private readonly pendingTools = new Map<string, PendingTool>();
  private readonly usage = new Map<string, TokenUsage>();
  private readonly sniffer = new KimiProviderErrorSniffer();

  constructor(initialModel: string | null = null, initialEffort: string | null = null) {
    this.effectiveModel = initialModel;
    this.effectiveReasoningEffort = initialEffort;
  }

  bindSessionResult(result: unknown, resumedRequestedId?: string | null): string {
    const record = obj(result) ?? {};
    this.sessionId = resumedRequestedId ? resolveResumedSessionId(resumedRequestedId, result) : extractAcpSessionId(result);
    const models = obj(record.models);
    let sessionCurrent = firstString(models ?? {}, ['currentModelId', 'current_model_id']);
    if (!sessionCurrent) {
      const parsed = parseConfigOptionModels(record);
      sessionCurrent = parsed.currentModelId ?? '';
    }
    if (sessionCurrent) this.currentModelId = sessionCurrent;
    this.effortOption = parseAcpEffortOption(result);
    if (!this.effectiveModel) this.effectiveModel = sessionCurrent || null;
    if (!this.effectiveReasoningEffort && this.effortOption?.currentValue) this.effectiveReasoningEffort = this.effortOption.currentValue;
    return this.sessionId;
  }

  observeModelSwitchResult(result: unknown, requestedModel: string): void {
    const record = obj(result);
    const switched = record ? firstString(record, ['currentModelId', 'modelId', 'model']) : '';
    this.effectiveModel = switched || requestedModel;
    this.currentModelId = this.effectiveModel;
  }

  observeStderrLine(line: string): void {
    this.sniffer.observeLine(line);
  }

  private mergeUsage(next: TokenUsage | null, fallbackModel: string): void {
    if (!next) return;
    const key = fallbackModel || this.effectiveModel || this.currentModelId || 'unknown';
    const current = this.usage.get(key) ?? {};
    const merged: TokenUsage = {};
    if (next.inputTokens !== undefined || current.inputTokens !== undefined) merged.inputTokens = Math.max(current.inputTokens ?? 0, next.inputTokens ?? 0);
    if (next.outputTokens !== undefined || current.outputTokens !== undefined) merged.outputTokens = Math.max(current.outputTokens ?? 0, next.outputTokens ?? 0);
    if (next.cacheReadTokens !== undefined || current.cacheReadTokens !== undefined) merged.cacheReadTokens = Math.max(current.cacheReadTokens ?? 0, next.cacheReadTokens ?? 0);
    if (next.cacheWriteTokens !== undefined || current.cacheWriteTokens !== undefined) merged.cacheWriteTokens = Math.max(current.cacheWriteTokens ?? 0, next.cacheWriteTokens ?? 0);
    this.usage.set(key, merged);
  }

  private observeDeliverable(event: ProviderEvent): void {
    if (event.type === 'message') {
      this.full += event.content;
      this.deliverable += event.content;
    } else if (event.type === 'tool_use') {
      if (this.deliverable.trim()) this.lastTextBlock = this.deliverable;
      this.deliverable = '';
    }
  }

  private pushEvent(event: ProviderEvent): ProviderEvent {
    this.observeDeliverable(event);
    return event;
  }

  handleSessionUpdate(params: unknown): ProviderEvent[] {
    const envelope = obj(params) ?? {};
    const sessionId = str(envelope.sessionId ?? envelope.session_id);
    if (!this.streamingCurrentTurn) return [];
    if (this.sessionId && sessionId && sessionId !== this.sessionId) return [];
    const rawUpdate = obj(envelope.update);
    if (!rawUpdate) return [];
    let updateType = str(rawUpdate.sessionUpdate);
    let data = rawUpdate;
    if (!updateType && str(rawUpdate.type)) updateType = str(rawUpdate.type);
    if (!updateType) {
      const keys = Object.keys(rawUpdate);
      if (keys.length === 1) {
        updateType = keys[0]!;
        data = obj(rawUpdate[updateType]) ?? {};
      }
    }
    const compact = updateType.toLowerCase().replaceAll('_', '').replaceAll('-', '');
    const normalizedType = compact === 'agentmessagechunk' ? 'agent_message_chunk'
      : compact === 'agentthoughtchunk' ? 'agent_thought_chunk'
      : compact === 'toolcall' ? 'tool_call'
      : compact === 'toolcallupdate' ? 'tool_call_update'
      : compact === 'usageupdate' ? 'usage_update'
      : compact === 'turnend' || compact === 'endturn' ? 'turn_end' : updateType;

    switch (normalizedType) {
      case 'agent_message_chunk': {
        const content = obj(data.content);
        const text = content?.type === 'text' || content?.type === undefined ? (typeof content?.text === 'string' ? content.text : '') : '';
        if (!text) return [];
        return [this.pushEvent({ type: 'message', content: text, delta: true })];
      }
      case 'agent_thought_chunk': {
        const content = obj(data.content);
        const text = content?.type === 'text' || content?.type === undefined ? (typeof content?.text === 'string' ? content.text : '') : '';
        return text ? [{ type: 'thinking', content: text, delta: true }] : [];
      }
      case 'tool_call': {
        const callId = str(data.toolCallId ?? data.tool_call_id ?? data.id);
        if (!callId) return [];
        const title = str(data.title);
        const kind = str(data.kind);
        const tool = kimiToolNameFromTitle(title, kind, str(data.name));
        const input = obj(data.rawInput) ?? obj(data.raw_input) ?? obj(data.input) ?? obj(data.parameters);
        if (input) {
          const pending = { tool, input, argsText: '', emitted: true };
          this.pendingTools.set(callId, pending);
          return [this.pushEvent({ type: 'tool_use', callId, tool, input })];
        }
        const argsText = extractToolText(data.content);
        this.pendingTools.set(callId, { tool, input: null, argsText, emitted: false });
        return [{ type: 'status', status: `tool_pending:${tool}`, sessionId: this.sessionId ?? undefined }];
      }
      case 'tool_call_update': {
        const callId = str(data.toolCallId ?? data.tool_call_id ?? data.id);
        if (!callId) return [];
        const status = str(data.status).toLowerCase();
        const pending = this.pendingTools.get(callId);
        const rawInput = obj(data.rawInput) ?? obj(data.raw_input) ?? obj(data.input) ?? obj(data.parameters);
        const events: ProviderEvent[] = [];
        if (status !== 'completed' && status !== 'failed') {
          if (pending && !pending.emitted) {
            const text = extractToolText(data.content);
            if (text) pending.argsText = text;
            if (rawInput) pending.input = rawInput;
          }
          return events;
        }
        this.pendingTools.delete(callId);
        if (!pending || !pending.emitted) {
          const title = str(data.title) || str(data.name);
          const tool = pending?.tool || kimiToolNameFromTitle(title, str(data.kind), str(data.name));
          const input = rawInput ?? pending?.input ?? parseToolInputText(pending?.argsText ?? '') ?? {};
          events.push(this.pushEvent({ type: 'tool_use', callId, tool, input }));
        }
        let output = rawOutputText(data.rawOutput ?? data.raw_output);
        if (!output) output = rawOutputText(data.output);
        if (!output) output = extractToolText(data.content);
        events.push({ type: 'tool_result', callId, tool: pending?.tool || kimiToolNameFromTitle(str(data.title) || str(data.name), str(data.kind)), output, failed: status === 'failed' });
        return events;
      }
      case 'usage_update': {
        const meta = obj(data._meta);
        const usage = parseAcpTokenUsage(data.usage, meta?.usage ?? data._meta);
        this.mergeUsage(usage, this.effectiveModel ?? this.currentModelId ?? '');
        return [];
      }
      case 'turn_end': {
        this.stopReason = str(data.stopReason ?? data.stop_reason) || this.stopReason;
        const usage = parseAcpTokenUsage(data.usage, obj(data._meta)?.usage);
        this.mergeUsage(usage, this.effectiveModel ?? this.currentModelId ?? '');
        return [];
      }
      default:
        if (['available_commands_update', 'current_mode_update', 'config_option_update', 'session_info_update', 'plan'].includes(normalizedType)) return [];
        return [{ type: 'unknown', providerType: normalizedType ? `session/update:${normalizedType}` : 'session/update', raw: { keys: Object.keys(rawUpdate).slice(0, 10) } }];
    }
  }

  finalize(finish: KimiTurnFinishInput): ProviderResult {
    const secrets = finish.secrets ?? [];
    const fallbackModel = this.effectiveModel || this.currentModelId || 'unknown';
    const promptRecord = obj(finish.promptResponse);
    if (promptRecord) {
      const stop = str(promptRecord.stopReason ?? promptRecord.stop_reason);
      if (stop) this.stopReason = stop;
      this.mergeUsage(parseAcpTokenUsage(promptRecord.usage, obj(promptRecord._meta)?.usage), fallbackModel);
    }

    let output = this.deliverable.trim() ? this.deliverable : this.lastTextBlock;
    const full = this.full;
    const snifferMessage = this.sniffer.message();
    const snifferTerminal = this.sniffer.terminalMessage();
    let status: ProviderResult['status'] = 'completed';
    let error: string | null = null;
    let failureReason: string | null = null;
    let retryable = false;
    let sessionId = this.sessionId ?? finish.sessionId;

    if (finish.cancelled || this.stopReason === 'cancelled') {
      status = 'cancelled';
      output = '';
      error = 'kimi execution cancelled';
      failureReason = null;
      retryable = false;
    } else if (finish.timedOut) {
      status = 'failed';
      output = '';
      error = sanitizeAcpDiagnostic(finish.promptError instanceof Error ? finish.promptError.message : `kimi timed out after ${finish.durationMs}ms`, secrets, 1000);
      failureReason = 'provider_timeout';
      retryable = true;
    } else if (finish.promptError) {
      status = 'failed';
      output = '';
      error = sanitizeAcpDiagnostic(finish.promptError instanceof Error ? finish.promptError.message : String(finish.promptError), secrets, 1000);
      if (finish.stderrTail?.trim()) error = `${error} (${sanitizeAcpDiagnostic(finish.stderrTail, secrets, 300)})`;
      failureReason = isAcpSessionNotFound(finish.promptError) ? 'session_not_found' : 'acp_error';
      retryable = failureReason === 'acp_error';
    } else {
      const terminalSniff = snifferTerminal || AGENT_OUTPUT_TERMINAL_RE.test(full) ? (snifferMessage || 'kimi provider error: upstream API call failed') : '';
      const wireFailure = finish.wire?.mainTurnError ?? null;
      if (terminalSniff) {
        status = 'failed';
        error = sanitizeAcpDiagnostic(terminalSniff, secrets, 1000);
        failureReason = 'provider_error';
        retryable = !/400|401|403|AuthenticationError|BadRequestError|invalid_api_key/i.test(error);
      } else if (wireFailure) {
        status = 'failed';
        error = sanitizeAcpDiagnostic(wireFailure, secrets, 1000);
        failureReason = 'provider_error';
        retryable = false;
      } else if (this.stopReason && !['end_turn', 'cancelled'].includes(this.stopReason)) {
        status = 'failed';
        error = this.stopReason === 'max_tokens'
          ? 'kimi stopped: the model hit its output length limit'
          : this.stopReason === 'max_turn_requests'
            ? 'kimi stopped: the turn reached its maximum number of model requests'
            : this.stopReason === 'refusal'
              ? 'kimi stopped: the provider refused the request'
              : `kimi ended the turn with stopReason=${this.stopReason}`;
        failureReason = this.stopReason === 'refusal' ? 'refusal' : 'provider_error';
        retryable = false;
      } else if (!output.trim()) {
        status = 'failed';
        error = snifferMessage
          ? sanitizeAcpDiagnostic(snifferMessage, secrets, 1000)
          : sanitizeAcpDiagnostic(finish.stderrTail ?? '', secrets, 400) || 'kimi ended the turn without producing a final answer';
        failureReason = 'empty_output';
        retryable = false;
      }
    }

    if (finish.withholdSessionId || (finish.setupFailure && !sessionId)) sessionId = null;

    const wireUsage = finish.wire?.usage ?? {};
    const mergedUsage: Record<string, TokenUsage> = Object.keys(wireUsage).length ? { ...wireUsage } : Object.fromEntries(this.usage.entries());
    const effectiveModel = this.effectiveModel ?? (Object.keys(mergedUsage).filter((key) => key && key !== 'unknown').length === 1 ? Object.keys(mergedUsage)[0]! : null);
    return {
      status,
      output: status === 'completed' ? output : '',
      error,
      durationMs: Math.max(0, Math.floor(finish.durationMs)),
      sessionId,
      continuity: finish.continuity,
      failureReason,
      retryable,
      usage: mergedUsage,
      effectiveModel,
      effectiveReasoningEffort: this.effectiveReasoningEffort,
    };
  }

  usageEvents(mergedUsage: Record<string, TokenUsage>): ProviderEvent[] {
    return Object.entries(mergedUsage).map(([model, usage]) => ({ type: 'usage', model, usage }));
  }
}
