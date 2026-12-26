import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ModelCatalogResult, ProviderCapabilities, ProviderEvent, ProviderResult } from '../../../shared/runtime-protocol/index.ts';
import { runCommand } from '../command.ts';
import { spawnManagedProcess, type ManagedProcess } from '../process.ts';
import type { ProcessCleanupResult } from '../process-tree.ts';
import { AcpClient, AcpTransportError, sanitizeAcpDiagnostic } from './acp-client.ts';
import { BoundedAsyncChannel } from './channel.ts';
import { filterProviderArgs } from './models.ts';
import {
  KimiProtocol,
  acpConfigOptionCurrentValue,
  isAcpResumeRejected,
  isAcpSessionNotFound,
  kimiPermissionResponse,
  parseKimiSessionModels,
  readKimiWireSummary,
} from './kimi-protocol.ts';
import type { ProviderAdapter, ProviderExecution, ProviderExecutionInput, ProviderProbeDetails } from './types.ts';

const KIMI_CAPABILITIES: ProviderCapabilities = {
  structuredEvents: true,
  resume: true,
  steering: false,
  modelCatalog: true,
  interrupt: true,
};

const KIMI_DISABLED_CAPABILITIES: ProviderCapabilities = {
  structuredEvents: false,
  resume: false,
  steering: false,
  modelCatalog: false,
  interrupt: false,
};

export interface KimiAdapterOptions {
  baseEnv?: NodeJS.ProcessEnv;
  requestTimeoutMs?: number;
  startupTimeoutMs?: number;
  promptTimeoutMs?: number;
  drainQuietMs?: number;
  drainMaxMs?: number;
  cancelGraceMs?: number;
  discoveryTimeoutMs?: number;
  run?: typeof runCommand;
}

interface DiscoveryResult {
  agentVersion: string;
  items: ModelCatalogResult['items'];
  currentModelId: string | null;
}

interface AttemptHandle {
  readonly pid: number;
  readonly processStartedAt: string;
  readonly ready: Promise<void>;
  completion: Promise<{
    result: ProviderResult;
    resumeRejected: boolean;
  }>;
  interrupt(): Promise<{ accepted: boolean; receipt?: string }>;
  stop(): Promise<ProcessCleanupResult>;
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { const timer = setTimeout(resolve, ms); timer.unref?.(); });
}

function abortableRequest<T>(promise: Promise<T>, signal: AbortSignal, label: string): Promise<T> {
  if (signal.aborted) return Promise.reject(new AcpTransportError(`${label} aborted`));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new AcpTransportError(`${label} aborted`));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => { signal.removeEventListener('abort', onAbort); resolve(value); },
      (cause) => { signal.removeEventListener('abort', onAbort); reject(cause); },
    );
  });
}

export class KimiAdapter implements ProviderAdapter {
  readonly id = 'kimi' as const;
  private readonly executable: string;
  private readonly options: KimiAdapterOptions;

  constructor(executable = 'kimi', options: KimiAdapterOptions = {}) {
    this.executable = executable;
    this.options = options;
  }

  private baseEnv(baseEnv?: NodeJS.ProcessEnv): NodeJS.ProcessEnv | undefined {
    return baseEnv ?? this.options.baseEnv;
  }

  private async discoverAcpSession(executable: string, options: { baseEnv?: NodeJS.ProcessEnv; signal?: AbortSignal } = {}): Promise<DiscoveryResult> {
    const tmpDir = mkdtempSync(path.join(tmpdir(), 'multica-kimi-discovery-'));
    let managed: ReturnType<typeof spawnManagedProcess> | undefined;
    let client: AcpClient | undefined;
    try {
      const secrets = Object.values(options.baseEnv ?? this.options.baseEnv ?? process.env).filter((value): value is string => typeof value === 'string');
      managed = spawnManagedProcess({
        executable,
        args: ['acp'],
        cwd: tmpDir,
        baseEnv: this.baseEnv(options.baseEnv),
        signal: options.signal,
        terminateGraceMs: 1000,
        cleanupConfirmMs: 4000,
      });
      client = new AcpClient(managed, {
        maxLineBytes: 4 * 1024 * 1024,
        secrets,
        requestTimeoutMs: this.options.discoveryTimeoutMs ?? 20000,
        onNotification: () => [],
        onServerRequest: (method, params) => method === 'session/request_permission'
          ? kimiPermissionResponse(params, 'default')
          : { jsonrpcError: { code: -32601, message: `method not found: ${method}` } },
      });
      const budget = this.options.discoveryTimeoutMs ?? 20000;
      await managed.ready;
      const init = await client.request('initialize', {
        protocolVersion: 1,
        clientInfo: { name: 'multica-model-discovery', version: '0.2.0' },
        clientCapabilities: { terminal: false, fs: { readTextFile: false, writeTextFile: false } },
      }, Math.min(budget, 12000)) as Record<string, unknown>;
      const initProtocolVersion = init?.protocolVersion ?? init?.protocol_version;
      if (initProtocolVersion !== undefined && Number(initProtocolVersion) !== 1) {
        throw new Error(`Unsupported Kimi ACP protocol version ${String(initProtocolVersion)}`);
      }
      const agentInfo = (init?.agentInfo ?? init?.agent_info) as { version?: unknown } | undefined;
      const agentVersion = typeof agentInfo?.version === 'string' ? agentInfo.version.trim() : '';
      const sessionResult = await client.request('session/new', { cwd: tmpDir, mcpServers: [] }, budget);
      const { items, currentModelId } = parseKimiSessionModels(sessionResult, agentVersion);
      return { agentVersion, items, currentModelId };
    } finally {
      client?.closeStdin();
      if (managed) await managed.stop().catch(() => undefined);
      if (client) await Promise.race([Promise.allSettled([client.stdoutDone, client.stderrDone]), delay(1000)]);
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  async models(options: { executablePath?: string; signal?: AbortSignal; baseEnv?: NodeJS.ProcessEnv } = {}): Promise<ModelCatalogResult> {
    const executable = options.executablePath ?? this.executable;
    try {
      const discovered = await this.discoverAcpSession(executable, options);
      return {
        status: discovered.items.length ? 'ready' : 'empty',
        items: discovered.items,
        currentModelId: discovered.currentModelId,
        error: discovered.items.length ? null : 'Kimi returned an empty model catalog',
      };
    } catch (cause) {
      return {
        status: 'unavailable',
        items: [],
        error: sanitizeAcpDiagnostic(errorText(cause), Object.values(this.baseEnv(options.baseEnv) ?? process.env).filter((value): value is string => typeof value === 'string'), 600),
      };
    }
  }

  async probe(executable: string, options: { baseEnv?: NodeJS.ProcessEnv; signal?: AbortSignal } = {}): Promise<ProviderProbeDetails> {
    const run = this.options.run ?? runCommand;
    const secrets = Object.values(this.baseEnv(options.baseEnv) ?? process.env).filter((value): value is string => typeof value === 'string');
    const version = await run({ executable, args: ['--version'], baseEnv: this.baseEnv(options.baseEnv), timeoutMs: 5000 });
    if (version.code !== 0 || version.timedOut) {
      return { status: 'offline', version: '', capabilities: KIMI_DISABLED_CAPABILITIES, models: [], modelError: sanitizeAcpDiagnostic(version.stderr.trim() || 'kimi --version failed', secrets, 300) };
    }
    const versionText = version.stdout.trim().split(/\r?\n/)[0] || 'unknown';
    try {
      const discovered = await this.discoverAcpSession(executable, options);
      return {
        status: 'online',
        version: versionText,
        capabilities: { ...KIMI_CAPABILITIES, modelCatalog: discovered.items.length > 0 },
        models: discovered.items.map((item) => item.id),
        modelError: discovered.items.length ? undefined : 'Kimi returned an empty model catalog',
      };
    } catch (cause) {
      return {
        status: 'offline',
        version: versionText,
        capabilities: KIMI_DISABLED_CAPABILITIES,
        models: [],
        modelError: `Kimi ACP handshake failed: ${sanitizeAcpDiagnostic(errorText(cause), secrets, 300)}`,
      };
    }
  }

  async execute(input: ProviderExecutionInput): Promise<ProviderExecution> {
    const channel = new BoundedAsyncChannel<ProviderEvent>();
    const secrets = input.secretValues ?? Object.values(input.env);
    const filtered = filterProviderArgs('kimi', input.customArgs);
    const promptText = input.instructions.trim() ? `${input.instructions.trim()}\n\n${input.prompt}` : input.prompt;
    const drainQuietMs = this.options.drainQuietMs ?? 250;
    const drainMaxMs = this.options.drainMaxMs ?? 2000;
    let cancelledByUser = false;
    let activeAttempt: AttemptHandle | null = null;

    const startAttempt = async (resumeSessionId: string | null): Promise<AttemptHandle> => {
      const startedAt = Date.now();
      const managed: ManagedProcess = spawnManagedProcess({
        executable: this.executable,
        args: ['acp', ...filtered.args],
        cwd: input.cwd,
        env: input.env,
        baseEnv: this.options.baseEnv,
        signal: input.signal,
        terminateGraceMs: input.terminateGraceMs,
        cleanupConfirmMs: input.cleanupConfirmMs,
      });
      const protocol = new KimiProtocol(input.model, input.reasoningEffort ?? null);
      let localCancel = false;
      let activeSessionId: string | null = resumeSessionId;
      let turnStartMs = startedAt;
      let markPromptSettled!: () => void;
      const promptSettled = new Promise<void>((resolve) => { markPromptSettled = resolve; });
      const client = new AcpClient(managed, {
        maxLineBytes: input.maxLineBytes,
        rawLog: input.rawLog,
        secrets,
        requestTimeoutMs: this.options.requestTimeoutMs ?? 15000,
        onNotification: (method, params) => {
          if (method === 'session/update') return protocol.handleSessionUpdate(params);
          if (method.startsWith('session/')) return [];
          return [{ type: 'unknown', providerType: method, raw: { keys: Object.keys(params).slice(0, 10) } }];
        },
        onServerRequest: (method, params) => {
          if (method === 'session/request_permission') return kimiPermissionResponse(params, input.permissionMode);
          return { jsonrpcError: { code: -32601, message: `method not found: ${method}` } };
        },
        onStderrLine: (line) => protocol.observeStderrLine(line),
      });
      void client.stderrDone.catch(() => undefined);

      const pump = (async () => {
        for await (const event of client.events) await channel.push(event);
      })();
      void pump.catch(() => undefined);

      const completion = (async () => {
        let sessionId: string | null = resumeSessionId;
        let promptError: unknown = null;
        let promptResponse: unknown;
        let timedOut = false;
        let promptAttempted = false;
        let resumeRejected = false;
        let modelConfigFailure: { message: string; reason: string } | null = null;
        const requestTimeout = this.options.requestTimeoutMs ?? 15000;
        const startupTimeout = this.options.startupTimeoutMs ?? 15000;
        const promptTimeout = this.options.promptTimeoutMs ?? 30 * 60 * 1000;

        try {
          await managed.ready;
          await client.request('initialize', {
            protocolVersion: 1,
            clientInfo: { name: 'multica-agent-sdk', version: '0.2.0' },
            clientCapabilities: { terminal: false, fs: { readTextFile: false, writeTextFile: false } },
          }, startupTimeout);

          let sessionResult: unknown;
          if (resumeSessionId) {
            try {
              sessionResult = await client.request('session/resume', { sessionId: resumeSessionId, cwd: input.cwd || '.', mcpServers: [] }, startupTimeout);
            } catch (cause) {
              if (!cancelledByUser && !localCancel && !input.signal.aborted && isAcpResumeRejected(cause)) resumeRejected = true;
              throw cause;
            }
          } else {
            sessionResult = await client.request('session/new', { cwd: input.cwd || '.', mcpServers: [] }, startupTimeout);
          }
          sessionId = protocol.bindSessionResult(sessionResult, resumeSessionId);
          activeSessionId = sessionId;
          if (!sessionId) throw new Error('kimi session/new returned no session ID');

          if (input.model && input.model.trim()) {
            try {
              const switched = await client.request('session/set_model', { sessionId, modelId: input.model }, requestTimeout);
              protocol.observeModelSwitchResult(switched, input.model);
            } catch (cause) {
              if (resumeSessionId && !cancelledByUser && !localCancel && !input.signal.aborted && isAcpSessionNotFound(cause)) resumeRejected = true;
              modelConfigFailure = {
                message: `kimi could not switch to model ${JSON.stringify(input.model)}: ${sanitizeAcpDiagnostic(errorText(cause), secrets, 500)}`,
                reason: 'model_error',
              };
            }
          }

          if (!modelConfigFailure && !resumeRejected && input.reasoningEffort && input.reasoningEffort.trim()) {
            const level = input.reasoningEffort;
            const effortOption = protocol.effortOption;
            const configId = effortOption?.configId ?? 'thinking';
            if (effortOption && effortOption.choices.length > 0 && !effortOption.choices.some((choice) => choice.id === level)) {
              modelConfigFailure = {
                message: `kimi session does not advertise reasoning effort ${JSON.stringify(level)} (available: ${effortOption.choices.map((choice) => choice.id).join(', ')})`,
                reason: 'model_error',
              };
            } else {
              try {
                const configResult = await client.request('session/set_config_option', { sessionId, configId, value: level }, requestTimeout);
                const confirmed = acpConfigOptionCurrentValue(configResult, configId);
                if (confirmed !== level) {
                  modelConfigFailure = {
                    message: `kimi did not confirm reasoning effort ${JSON.stringify(level)} (effective: ${confirmed ?? 'unknown'})`,
                    reason: 'model_error',
                  };
                } else {
                  protocol.effectiveReasoningEffort = level;
                }
              } catch (cause) {
                modelConfigFailure = {
                  message: `kimi rejected reasoning effort ${JSON.stringify(level)}: ${sanitizeAcpDiagnostic(errorText(cause), secrets, 500)}`,
                  reason: 'model_error',
                };
              }
            }
          }

          if (!modelConfigFailure && !resumeRejected) {
            turnStartMs = Date.now();
            promptAttempted = true;
            protocol.streamingCurrentTurn = true;
            try {
              promptResponse = await abortableRequest(
                client.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: promptText }] }, promptTimeout),
                input.signal,
                'kimi session/prompt',
              );
            } catch (cause) {
              promptError = cause;
              timedOut = cause instanceof AcpTransportError && /timed out after/.test(cause.message) && !input.signal.aborted && !cancelledByUser && !localCancel;
              if (resumeSessionId && !cancelledByUser && !localCancel && !input.signal.aborted && isAcpSessionNotFound(cause)) resumeRejected = true;
            }
            if (!promptError && !resumeRejected) {
              const drainStart = Date.now();
              while (Date.now() - drainStart < drainMaxMs) {
                if (Date.now() - client.lastActivityAt() >= drainQuietMs) break;
                await delay(40);
              }
            }
            protocol.streamingCurrentTurn = false;
          }
        } catch (cause) {
          promptError ??= cause;
          timedOut ||= cause instanceof AcpTransportError && /timed out after/.test(cause.message) && !input.signal.aborted;
          if (resumeSessionId && !sessionId && !cancelledByUser && !localCancel && isAcpResumeRejected(cause)) resumeRejected = true;
        } finally {
          protocol.streamingCurrentTurn = false;
          markPromptSettled();
          client.closeStdin();
          await managed.stop().catch(() => undefined);
          await Promise.race([Promise.allSettled([client.stdoutDone, client.stderrDone, pump]), delay(1500)]);
        }

        if (resumeRejected) {
          const rejectedResult = protocol.finalize({
            durationMs: Date.now() - startedAt,
            continuity: resumeSessionId ? 'resumed' : 'new',
            cancelled: false,
            sessionId: resumeSessionId,
            promptError: promptError ?? new Error('kimi rejected the requested session'),
            setupFailure: true,
            stderrTail: client.stderrTail(),
            secrets,
          });
          return { result: rejectedResult, resumeRejected: true };
        }

        let finalPromptError = promptError;
        if (modelConfigFailure) {
          finalPromptError = new Error(modelConfigFailure.message);
          sessionId = resumeSessionId ?? null;
        }
        const wire = protocol.sessionId || sessionId
          ? readKimiWireSummary({
            baseEnv: this.options.baseEnv,
            env: input.env,
            cwd: input.cwd,
            sessionId,
            startTimeMs: turnStartMs,
            resumed: Boolean(resumeSessionId),
            fallbackModel: protocol.effectiveModel ?? input.model ?? 'unknown',
            secrets,
          })
          : { usage: {}, mainTurnError: null };

        let result = protocol.finalize({
          durationMs: Date.now() - startedAt,
          continuity: resumeSessionId ? 'resumed' : 'new',
          cancelled: cancelledByUser || localCancel || input.signal.aborted,
          timedOut,
          sessionId,
          promptError: finalPromptError,
          promptResponse,
          withholdSessionId: !resumeSessionId && !promptAttempted && Boolean(modelConfigFailure || finalPromptError),
          stderrTail: client.stderrTail(),
          wire,
          secrets,
        });
        if (modelConfigFailure) {
          result = {
            ...result,
            status: 'failed',
            output: '',
            error: modelConfigFailure.message,
            failureReason: modelConfigFailure.reason,
            retryable: false,
          };
        }
        if (resumeSessionId && result.status === 'failed' && /provider\.api_error: 400/i.test(result.error ?? '') && /(assistant must not be empty|message at position|messages\[\d+\])/i.test(result.error ?? '')) {
          return { result, resumeRejected: true };
        }
        return { result, resumeRejected: false };
      })();
      void completion.catch(() => undefined);

      return {
        pid: managed.pid,
        processStartedAt: managed.processStartedAt,
        ready: managed.ready,
        completion,
        interrupt: async () => {
          localCancel = true;
          cancelledByUser = true;
          const target = protocol.sessionId ?? activeSessionId;
          if (!target || managed.child.stdin?.destroyed) return { accepted: false };
          try {
            await Promise.race([client.notify('session/cancel', { sessionId: target }), delay(800)]);
            await Promise.race([promptSettled, delay(this.options.cancelGraceMs ?? 400)]);
            return { accepted: true, receipt: target };
          } catch {
            return { accepted: false };
          }
        },
        stop: () => { client.closeStdin(); return managed.stop(); },
      };
    };

    activeAttempt = await startAttempt(input.sessionId);
    const result = (async (): Promise<ProviderResult> => {
      try {
        const first = await activeAttempt!.completion;
        if (input.sessionId && first.resumeRejected && !cancelledByUser && !input.signal.aborted) {
          await channel.push({ type: 'status', status: 'continuity_fresh_fallback', sessionId: input.sessionId });
          activeAttempt = await startAttempt(null);
          const fallback = await activeAttempt.completion;
          return { ...fallback.result, continuity: 'fresh-fallback' };
        }
        return first.result;
      } catch (cause) {
        return {
          status: input.signal.aborted || cancelledByUser ? 'cancelled' : 'failed',
          output: '',
          error: input.signal.aborted || cancelledByUser ? 'kimi execution cancelled' : sanitizeAcpDiagnostic(errorText(cause), secrets, 1000),
          durationMs: 0,
          sessionId: null,
          continuity: input.sessionId ? 'resumed' : 'new',
          failureReason: input.signal.aborted || cancelledByUser ? null : 'acp_error',
          retryable: false,
          usage: {},
        };
      } finally {
        channel.close();
      }
    })();
    void result.catch(() => undefined);

    return {
      get pid() { return activeAttempt?.pid ?? null; },
      get processStartedAt() { return activeAttempt?.processStartedAt ?? null; },
      get ready() { return activeAttempt?.ready ?? Promise.resolve(); },
      events: channel,
      result,
      steer: async () => ({ accepted: false }),
      interrupt: async () => activeAttempt ? activeAttempt.interrupt() : { accepted: false },
      stop: async () => activeAttempt ? activeAttempt.stop() : ({ confirmed: true, forced: false, diagnostics: [] } satisfies ProcessCleanupResult),
    };
  }
}
