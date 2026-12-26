import type { ProviderEvent } from '../../../shared/runtime-protocol/index.ts';
import { redactText } from '../../secrets.ts';
import { endManagedStdin, writeManagedStdin, type ManagedProcess } from '../process.ts';
import { readBoundedLines, type RawLog } from '../stream.ts';
import { BoundedAsyncChannel } from './channel.ts';

export class AcpRpcError extends Error {
  readonly code: number;
  readonly method: string;
  readonly rpcMessage: string;
  readonly dataText: string;
  readonly detailText: string;

  constructor(method: string, code: number, message: string, data?: unknown) {
    const dataText = typeof data === 'string' ? data : data === undefined || data === null ? '' : safeJson(data);
    const detail = collectDiagnosticStrings(data).join('; ');
    super(`${method}: ${message || 'ACP request failed'} (code=${code})${detail ? `: ${detail.slice(0, 600)}` : ''}`);
    this.name = 'AcpRpcError';
    this.code = code;
    this.method = method;
    this.rpcMessage = message || 'ACP request failed';
    this.dataText = dataText;
    this.detailText = detail;
  }
}

export class AcpTransportError extends Error {
  readonly code = 'acp_transport';
  constructor(message: string) {
    super(message);
    this.name = 'AcpTransportError';
  }
}

function safeJson(value: unknown): string {
  try { return JSON.stringify(value) ?? ''; } catch { return ''; }
}

function collectDiagnosticStrings(value: unknown, depth = 0): string[] {
  if (depth > 3) return [];
  if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap((item) => collectDiagnosticStrings(item, depth + 1)).slice(0, 4);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = ['message', 'error', 'detail', 'session_id', 'sessionId', 'code'];
    const ordered = [...keys.filter((key) => key in record), ...Object.keys(record).filter((key) => !keys.includes(key))];
    return ordered.flatMap((key) => collectDiagnosticStrings(record[key], depth + 1)).slice(0, 4);
  }
  return [];
}

export function redactUnknownStrings(value: unknown, secrets: Iterable<string>): unknown {
  if (typeof value === "string") return redactText(value, secrets);
  if (Array.isArray(value)) return value.map((item) => redactUnknownStrings(item, secrets));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, redactUnknownStrings(v, secrets)]));
  }
  return value;
}

export function redactProviderEventText(event: ProviderEvent, secrets: Iterable<string>): ProviderEvent {
  if (event.type === "message" || event.type === "thinking") return { ...event, content: redactText(event.content, secrets) };
  if (event.type === "tool_result") return { ...event, output: redactText(event.output, secrets) };
  if (event.type === "tool_use") return { ...event, input: redactUnknownStrings(event.input, secrets) as Record<string, unknown> };
  if (event.type === "error") return { ...event, message: redactText(event.message, secrets) };
  return event;
}

export function sanitizeAcpDiagnostic(text: string, secrets: Iterable<string> = [], maxLength = 4096): string {
  let result = redactText(text, secrets);
  result = result.replace(/\b([a-z][a-z0-9+.-]*):\/\/[^/?#\s:@]+:[^/?#\s@]+@/gi, '$1://[REDACTED]@');
  result = result.replace(/("(?:api[_-]?key|api[_-]?secret|secret(?:[_-]?key)?|access[_-]?token|refresh[_-]?token|auth[_-]?token|token|password|authorization)"\s*:\s*")(?:\\.|[^"\\])*(")/gi, '$1[REDACTED]$2');
  result = result.replace(/\bBearer\s+[A-Za-z0-9._~+/-]{8,}/g, 'Bearer [REDACTED]');
  result = result.replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  return result.length > maxLength ? `${result.slice(0, maxLength - 1)}…` : result;
}

interface PendingRequest {
  method: string;
  resolve: (value: unknown) => void;
  reject: (cause: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface AcpClientOptions {
  rawLog?: RawLog;
  secrets?: string[];
  maxLineBytes: number;
  requestTimeoutMs?: number;
  onNotification?: (method: string, params: Record<string, unknown>) => ProviderEvent[] | void;
  onServerRequest?: (method: string, params: Record<string, unknown>) => unknown | Promise<unknown>;
  onStderrLine?: (line: string) => void;
}

function idKey(id: unknown): string {
  return `${typeof id}:${String(id)}`;
}

function asParams(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export class AcpClient {
  readonly events = new BoundedAsyncChannel<ProviderEvent>();
  readonly stdoutDone: Promise<void>;
  readonly stderrDone: Promise<void>;
  private readonly managed: ManagedProcess;
  private readonly options: AcpClientOptions;
  private readonly secrets: string[];
  private nextId = 0;
  private writeChain: Promise<void> = Promise.resolve();
  private readonly pending = new Map<string, PendingRequest>();
  private exited = false;
  private stderrBuffer = '';
  private lastActivity = Date.now();

  constructor(managed: ManagedProcess, options: AcpClientOptions) {
    this.managed = managed;
    this.options = options;
    this.secrets = options.secrets ?? [];
    this.stdoutDone = this.readStdout();
    this.stderrDone = this.readStderr();
    void this.stdoutDone.catch(() => undefined);
    void this.stderrDone.catch(() => undefined);
    const onExit = () => {
      this.exited = true;
      this.failAll(new AcpTransportError('ACP process exited before answering'));
    };
    managed.child.once('exit', onExit);
    void managed.done.then(() => {
      this.exited = true;
      this.failAll(new AcpTransportError('ACP process exited before answering'));
      managed.child.off('exit', onExit);
    });
  }

  private writeFrame(frame: string): Promise<void> {
    const next = this.writeChain.then(async () => {
      try {
        await writeManagedStdin(this.managed, frame);
      } catch (cause) {
        throw cause instanceof AcpTransportError ? cause : new AcpTransportError(cause instanceof Error ? cause.message : String(cause));
      }
    });
    this.writeChain = next.catch(() => undefined);
    return next;
  }

  request(method: string, params: unknown, timeoutMs = this.options.requestTimeoutMs ?? 15000): Promise<unknown> {
    if (this.exited) return Promise.reject(new AcpTransportError(`ACP agent exited before ${method}`));
    const id = ++this.nextId;
    const key = idKey(id);
    const pending = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(key);
        reject(new AcpTransportError(`ACP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(key, { method, resolve, reject, timer });
    });
    void pending.catch(() => undefined);
    const frame = `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`;
    return this.writeFrame(frame).then(() => pending).catch((cause) => {
      const entry = this.pending.get(key);
      if (entry) clearTimeout(entry.timer);
      this.pending.delete(key);
      throw cause;
    });
  }

  notify(method: string, params: unknown): Promise<void> {
    if (this.exited) return Promise.resolve();
    return this.writeFrame(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  }

  private async handleServerRequest(rawId: unknown, method: string, params: Record<string, unknown>): Promise<void> {
    try {
      if (!this.options.onServerRequest) {
        await this.writeFrame(`${JSON.stringify({ jsonrpc: '2.0', id: rawId, error: { code: -32601, message: `method not found: ${method}` } })}\n`);
        return;
      }
      const result = await this.options.onServerRequest(method, params);
      if (result && typeof result === 'object' && 'jsonrpcError' in result) {
        const rpcError = (result as { jsonrpcError: { code: number; message: string } }).jsonrpcError;
        await this.writeFrame(`${JSON.stringify({ jsonrpc: '2.0', id: rawId, error: { code: rpcError.code, message: sanitizeAcpDiagnostic(rpcError.message, this.secrets, 500) } })}\n`);
        return;
      }
      await this.writeFrame(`${JSON.stringify({ jsonrpc: '2.0', id: rawId, result: result ?? {} })}\n`);
    } catch (cause) {
      const code = cause instanceof AcpRpcError ? cause.code : -32603;
      const message = sanitizeAcpDiagnostic(cause instanceof Error ? cause.message : String(cause), this.secrets, 500);
      try {
        await this.writeFrame(`${JSON.stringify({ jsonrpc: '2.0', id: rawId, error: { code, message } })}\n`);
      } catch { /* stdin closed */ }
    }
  }

  private async readStdout(): Promise<void> {
    try {
      for await (const line of readBoundedLines(this.managed.child.stdout!, { maxLineBytes: this.options.maxLineBytes })) {
        if (!line.text.trim()) continue;
        if (this.options.rawLog) await this.options.rawLog.append({ ...line, text: redactText(line.text, this.secrets) });
        this.lastActivity = Date.now();
        let value: unknown;
        try {
          value = JSON.parse(line.text);
        } catch {
          await this.events.push({ type: "unknown", providerType: line.truncated ? "truncated-json" : "invalid-json", raw: { text: redactText(line.text, this.secrets).slice(0, 2000), omittedBytes: line.omittedBytes } });
          continue;
        }
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          await this.events.push({ type: 'unknown', providerType: 'non-object-json', raw: null });
          continue;
        }
        const message = value as Record<string, unknown>;
        if (typeof message.method === 'string' && message.id !== undefined && message.id !== null) {
          void this.handleServerRequest(message.id, message.method, asParams(message.params));
          continue;
        }
        if (message.id !== undefined && message.id !== null && ('result' in message || 'error' in message)) {
          const key = idKey(message.id);
          const request = this.pending.get(key);
          if (!request) continue;
          clearTimeout(request.timer);
          this.pending.delete(key);
          if (message.error !== undefined && message.error !== null) {
            const error = message.error && typeof message.error === 'object' ? message.error as { code?: unknown; message?: unknown; data?: unknown } : {};
            request.reject(new AcpRpcError(request.method, typeof error.code === 'number' ? error.code : -32603, String(error.message ?? 'ACP request failed'), error.data));
          } else {
            request.resolve(message.result);
          }
          continue;
        }
        if (typeof message.method === 'string') {
          for (const event of this.options.onNotification?.(message.method, asParams(message.params)) ?? []) await this.events.push(redactProviderEventText(event, this.secrets));
        } else {
          await this.events.push({ type: 'unknown', providerType: 'unrecognized-frame', raw: { keys: Object.keys(message).slice(0, 20) } });
        }
      }
    } catch (cause) {
      this.failAll(cause instanceof Error ? cause : new AcpTransportError(String(cause)));
    } finally {
      this.events.close();
    }
  }

  private async readStderr(): Promise<void> {
    this.managed.child.stderr!.setEncoding('utf8');
    let pendingLine = '';
    for await (const chunk of this.managed.child.stderr!) {
      const text = String(chunk);
      this.lastActivity = Date.now();
      this.stderrBuffer = `${this.stderrBuffer}${text}`.slice(-32768);
      pendingLine += text;
      const lines = pendingLine.split(/\n/);
      pendingLine = lines.pop() ?? '';
      for (const line of lines) this.options.onStderrLine?.(line.replace(/\r$/, ''));
      if (pendingLine.length > 16384) {
        this.options.onStderrLine?.(pendingLine);
        pendingLine = '';
      }
    }
    if (pendingLine) this.options.onStderrLine?.(pendingLine.replace(/\r$/, ''));
  }

  lastActivityAt(): number { return this.lastActivity; }

  stderrTail(): string {
    return sanitizeAcpDiagnostic(this.stderrBuffer, this.secrets, 8192);
  }

  private failAll(cause: Error): void {
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(cause);
    }
    this.pending.clear();
  }

  closeStdin(): void {
    const stdin = this.managed.child.stdin;
    if (stdin && !stdin.destroyed && stdin.writable) void endManagedStdin(this.managed).catch(() => undefined);
  }

  stop() {
    this.closeStdin();
    return this.managed.stop();
  }
}
