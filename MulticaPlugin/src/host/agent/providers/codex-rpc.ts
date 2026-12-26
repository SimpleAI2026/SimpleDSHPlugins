import type { ProviderEvent } from '../../../shared/runtime-protocol/index.ts';
import { redactText } from '../../secrets.ts';
import { endManagedStdin, writeManagedStdin, type ManagedProcess } from '../process.ts';
import { readBoundedLines, readJsonLines, type RawLog } from '../stream.ts';
import { BoundedAsyncChannel } from './channel.ts';

export class CodexRpcError extends Error {
  readonly code: number | undefined;
  readonly method: string;
  readonly data: unknown;
  constructor(method: string, code: number | undefined, message: string, data?: unknown) {
    super(message);
    this.method = method;
    this.code = code;
    this.data = data;
  }
}

export class CodexTransportError extends Error {
  readonly code = 'codex_transport';
}

interface RpcOptions {
  rawLog: RawLog;
  secrets: string[];
  maxLineBytes: number;
  onNotification: (method: string, params: Record<string, unknown>) => ProviderEvent[];
  onServerRequest: (method: string, params: Record<string, unknown>) => unknown;
}

export class CodexRpcClient {
  readonly events: BoundedAsyncChannel<ProviderEvent>;
  private readonly managed: ManagedProcess;
  private readonly options: RpcOptions;
  private nextId = 0;
  private writeChain: Promise<void> = Promise.resolve();
  private readonly pending = new Map<number, { method: string; resolve: (value: unknown) => void; reject: (cause: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private exited = false;
  private stderr = '';
  readonly stdoutDone: Promise<void>;
  readonly stderrDone: Promise<void>;

  constructor(managed: ManagedProcess, options: RpcOptions) {
    this.managed = managed;
    this.options = options;
    this.events = new BoundedAsyncChannel<ProviderEvent>();
    this.stdoutDone = this.readStdout();
    this.stderrDone = this.readStderr();
    void this.stdoutDone.catch(() => undefined);
    void this.stderrDone.catch(() => undefined);
    void managed.done.then(() => {
      this.exited = true;
      this.failAll(new CodexTransportError('Codex app-server exited before answering'));
    });
  }

  private write(frame: string): Promise<void> {
    const next = this.writeChain.then(async () => {
      try {
        await writeManagedStdin(this.managed, frame);
      } catch (cause) {
        throw cause instanceof CodexTransportError ? cause : new CodexTransportError(cause instanceof Error ? cause.message : String(cause));
      }
    });
    this.writeChain = next.catch(() => undefined);
    return next;
  }

  request(method: string, params: unknown, timeoutMs = 10000): Promise<unknown> {
    if (this.exited) return Promise.reject(new CodexTransportError('Codex app-server has exited'));
    const id = ++this.nextId;
    const pending = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new CodexTransportError(`Codex ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
    });
    const frame = `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`;
    return this.write(frame).then(() => pending).catch((cause) => {
      clearTimeout(this.pending.get(id)?.timer);
      this.pending.delete(id);
      throw cause;
    });
  }

  private respond(id: number, result: unknown): Promise<void> {
    return this.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  }

  private respondError(id: number, code: number, message: string): Promise<void> {
    return this.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`);
  }

  private async readStdout(): Promise<void> {
    try {
      for await (const item of readJsonLines(this.managed.child.stdout!, {
        maxLineBytes: this.options.maxLineBytes,
        rawLog: this.options.rawLog,
        redact: (text) => redactText(text, this.options.secrets),
      })) {
        const raw = item.value;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          for (const event of this.options.onNotification('invalid-json', { raw })) await this.events.push(event);
          continue;
        }
        const message = raw as Record<string, unknown>;
        if (message.id !== undefined && typeof message.method === 'string') {
          const id = Number(message.id);
          await this.events.push({ type: 'status', status: `server_request:${message.method}` });
          try {
            await this.respond(id, this.options.onServerRequest(message.method, (message.params as Record<string, unknown>) ?? {}));
          } catch (cause) {
            await this.respondError(id, -32601, cause instanceof Error ? cause.message : String(cause));
          }
          continue;
        }
        if (message.id !== undefined && (message.result !== undefined || message.error !== undefined)) {
          const id = Number(message.id);
          const request = this.pending.get(id);
          if (!request) continue;
          clearTimeout(request.timer);
          this.pending.delete(id);
          if (message.error) {
            const error = message.error as { code?: number; message?: string; data?: unknown };
            request.reject(new CodexRpcError(request.method, error.code, error.message ?? 'Codex request failed', error.data));
          } else request.resolve(message.result);
          continue;
        }
        if (typeof message.method === 'string') {
          for (const event of this.options.onNotification(message.method, (message.params as Record<string, unknown>) ?? {})) {
            await this.events.push(event);
          }
        }
      }
    } catch (cause) {
      this.events.fail(cause);
      this.failAll(cause instanceof Error ? cause : new Error(String(cause)));
      throw cause;
    } finally {
      this.events.close();
    }
  }

  private async readStderr(): Promise<void> {
    for await (const line of readBoundedLines(this.managed.child.stderr!, {
      maxLineBytes: this.options.maxLineBytes,
      rawLog: this.options.rawLog,
      redact: (text) => redactText(text, this.options.secrets),
    })) this.stderr = `${this.stderr}${line.text}\n`.slice(-4096);
  }

  private failAll(cause: Error): void {
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(cause);
    }
    this.pending.clear();
  }

  stderrTail(): string {
    return this.stderr;
  }

  close(): void {
    if (!this.managed.child.stdin!.destroyed) void endManagedStdin(this.managed).catch(() => undefined);
  }

  stop() {
    return this.managed.stop();
  }
}
