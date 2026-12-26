import type { ModelCatalogResult, ProviderCapabilities, ProviderEvent, ProviderResult } from '../../../shared/runtime-protocol/index.ts';
import { runCommand } from '../command.ts';
import { endManagedStdin, spawnManagedProcess, writeManagedStdin, type ManagedProcess } from '../process.ts';
import type { ProcessCleanupResult } from '../process-tree.ts';
import { readBoundedLines } from '../stream.ts';
import { redactText } from '../../secrets.ts';
import { BoundedAsyncChannel } from './channel.ts';
import { redactProviderEventText } from './acp-client.ts';
import { DSH_PROFILE_NAME, DSH_PROTOCOL_VERSION, DshProtocol, parseDshModelId, parseDshModelsOutput } from './dsh-protocol.ts';
import {
  classifyDshProfile,
  installDshProfile,
  resolveDshHome,
  sanitizeDshDiagnostic,
  type DshProbeVerdict,
} from './dsh-profile.ts';
import type { ProviderAdapter, ProviderExecution, ProviderExecutionInput, ProviderProbeDetails } from './types.ts';

const DSH_DISABLED_CAPABILITIES: ProviderCapabilities = {
  structuredEvents: false,
  resume: false,
  steering: false,
  modelCatalog: false,
  interrupt: false,
};

const DSH_ONLINE_CAPABILITIES: ProviderCapabilities = {
  structuredEvents: true,
  resume: true,
  steering: false,
  modelCatalog: true,
  interrupt: true,
};

export interface DshAdapterOptions {
  baseEnv?: NodeJS.ProcessEnv;
  dshHome?: string;
  run?: typeof runCommand;
  probeTimeoutMs?: number;
  modelsTimeoutMs?: number;
  installTimeoutMs?: number;
  cancelGraceMs?: number;
  postResultGraceMs?: number;
  profileBundle?: string;
}

interface DshAttempt {
  readonly pid: number;
  readonly processStartedAt: string;
  readonly ready: Promise<void>;
  completion: Promise<{ result: ProviderResult; resumeRejected: boolean }>;
  interrupt(): Promise<{ accepted: boolean; receipt?: string }>;
  stop(): Promise<ProcessCleanupResult>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { const timer = setTimeout(resolve, ms); timer.unref?.(); });
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

async function writeJsonLine(managed: ManagedProcess, value: unknown): Promise<void> {
  await writeManagedStdin(managed, `${JSON.stringify(value)}\n`);
}

function verdictStatus(verdict: DshProbeVerdict): ProviderProbeDetails['status'] {
  if (verdict === 'ok') return 'online';
  if (verdict === 'unavailable') return 'offline';
  return 'unavailable';
}

export class DshAdapter implements ProviderAdapter {
  readonly id = 'dsh' as const;
  private readonly executable: string;
  private readonly options: DshAdapterOptions;

  constructor(executable = 'dsh', options: DshAdapterOptions = {}) {
    this.executable = executable;
    this.options = options;
  }

  private effectiveBaseEnv(override?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    return override ?? this.options.baseEnv ?? process.env;
  }

  private resolveHome(baseEnv?: NodeJS.ProcessEnv): string {
    return resolveDshHome({ dshHome: this.options.dshHome, env: this.effectiveBaseEnv(baseEnv) });
  }

  private secrets(baseEnv?: NodeJS.ProcessEnv): string[] {
    return Object.values(this.effectiveBaseEnv(baseEnv)).filter((value): value is string => typeof value === 'string');
  }

  async models(options: { executablePath?: string; signal?: AbortSignal; baseEnv?: NodeJS.ProcessEnv } = {}): Promise<ModelCatalogResult> {
    const executable = options.executablePath ?? this.executable;
    const run = this.options.run ?? runCommand;
    const baseEnv = this.effectiveBaseEnv(options.baseEnv);
    try {
      const result = await run({
        executable,
        args: ['--profile', DSH_PROFILE_NAME, '--list-models'],
        baseEnv,
        env: { DSH_HOME: this.resolveHome(options.baseEnv) },
        timeoutMs: this.options.modelsTimeoutMs ?? 20000,
        maxOutputBytes: 262144,
      });
      if (result.timedOut || result.code !== 0) {
        return {
          status: 'unavailable',
          items: [],
          error: sanitizeDshDiagnostic(result.stderr || `dsh --list-models exited with ${String(result.code)}`, this.secrets(options.baseEnv), 600),
        };
      }
      const parsed = parseDshModelsOutput(result.stdout);
      if (!parsed.sawModelsFrame && parsed.unsupportedVersion) {
        return { status: 'error', items: [], error: 'dsh --list-models returned an unsupported protocol version' };
      }
      return {
        status: parsed.items.length ? 'ready' : 'empty',
        items: parsed.items,
        error: parsed.items.length ? null : 'dsh returned an empty model catalog',
      };
    } catch (cause) {
      return { status: 'unavailable', items: [], error: sanitizeDshDiagnostic(errorText(cause), this.secrets(options.baseEnv), 600) };
    }
  }

  async probe(executable: string, options: { baseEnv?: NodeJS.ProcessEnv; signal?: AbortSignal } = {}): Promise<ProviderProbeDetails> {
    const run = this.options.run ?? runCommand;
    const baseEnv = this.effectiveBaseEnv(options.baseEnv);
    const versionResult = await run({ executable, args: ['--version'], baseEnv, timeoutMs: 5000 });
    if (versionResult.code !== 0 || versionResult.timedOut) {
      return {
        status: 'offline',
        version: '',
        capabilities: DSH_DISABLED_CAPABILITIES,
        models: [],
        modelError: sanitizeDshDiagnostic(versionResult.stderr || 'dsh --version failed', this.secrets(options.baseEnv), 300),
        profileVerdict: 'cli-error',
      };
    }
    const version = versionResult.stdout.trim().split(/\r?\n/)[0] || 'unknown';
    const classification = await classifyDshProfile({
      executable,
      dshHome: this.resolveHome(options.baseEnv),
      baseEnv,
      run,
      timeoutMs: this.options.probeTimeoutMs ?? 15000,
    });
    const status = verdictStatus(classification.verdict);
    if (classification.verdict !== 'ok') {
      return {
        status,
        version,
        capabilities: DSH_DISABLED_CAPABILITIES,
        models: [],
        modelError: `[${classification.verdict}] ${classification.detail}${classification.repairSummary ? ` ${classification.repairSummary}` : ''}`,
        profileVerdict: classification.verdict,
      };
    }

    const catalog = await this.models({ executablePath: executable, baseEnv: options.baseEnv, signal: options.signal });
    return {
      status: 'online',
      version,
      capabilities: { ...DSH_ONLINE_CAPABILITIES, modelCatalog: catalog.status === 'ready' },
      models: catalog.items.map((item) => item.id),
      modelError: catalog.status === 'ready' ? undefined : (catalog.error ?? 'Model catalog unavailable'),
      profileVerdict: 'ok',
    };
  }

  async installProfile(options: {
    executablePath?: string;
    bundle?: string;
    confirm: boolean;
    baseEnv?: NodeJS.ProcessEnv;
  }): Promise<{ install: Awaited<ReturnType<typeof installDshProfile>>; probe: ProviderProbeDetails }> {
    const executable = options.executablePath ?? this.executable;
    const bundle = options.bundle !== undefined ? options.bundle : this.options.profileBundle;
    const install = await installDshProfile({
      dshPath: executable,
      source: bundle,
      confirm: options.confirm === true,
      dshHome: this.resolveHome(options.baseEnv),
      baseEnv: this.effectiveBaseEnv(options.baseEnv),
      run: this.options.run ?? runCommand,
      timeoutMs: this.options.installTimeoutMs ?? 180000,
    });
    // Always re-probe afterwards — never report online from installer exit status alone.
    const probe = await this.probe(executable, { baseEnv: options.baseEnv });
    return { install, probe };
  }

  async execute(input: ProviderExecutionInput): Promise<ProviderExecution> {
    const modelSelection = parseDshModelId(input.model);
    const reasoningEffort = input.reasoningEffort?.trim() ? input.reasoningEffort.trim() : null;
    const promptText = input.instructions.trim() ? `${input.instructions.trim()}\n\n${input.prompt}` : input.prompt;
    const requestId = input.runId;
    const secrets = input.secretValues ?? Object.values(input.env);
    const channel = new BoundedAsyncChannel<ProviderEvent>();
    const cancelGraceMs = this.options.cancelGraceMs ?? 1800;
    const postResultGraceMs = this.options.postResultGraceMs ?? 1500;
    let cancelledByUser = false;
    let activeAttempt: DshAttempt | null = null;
    if (input.customArgs.length > 0) {
      await channel.push({ type: 'status', status: 'dsh_custom_args_ignored' });
    }

    const startAttempt = async (resumeSessionId: string | null, continuity: 'new' | 'resumed'): Promise<DshAttempt> => {
      const startedAt = Date.now();
      const managed: ManagedProcess = spawnManagedProcess({
        executable: input.executablePath ?? this.executable,
        args: ['--profile', DSH_PROFILE_NAME, '--stdio'],
        cwd: input.cwd,
        env: { ...input.env, DSH_HOME: this.resolveHome() },
        baseEnv: this.options.baseEnv,
        signal: input.signal,
        terminateGraceMs: input.terminateGraceMs,
        cleanupConfirmMs: input.cleanupConfirmMs,
      });
      let markFirstResult!: () => void;
      const firstResult = new Promise<void>((resolve) => { markFirstResult = resolve; });
      const protocol = new DshProtocol(requestId, () => markFirstResult());
      let stderrTail = '';

      const stdoutLoop = (async () => {
        for await (const line of readBoundedLines(managed.child.stdout!, { maxLineBytes: input.maxLineBytes })) {
          if (!line.text.trim()) continue;
          await input.rawLog.append({ ...line, text: redactText(line.text, secrets) });
          let value: unknown;
          let parseError = false;
          try { value = JSON.parse(line.text); } catch { parseError = true; }
          const events: ProviderEvent[] = parseError
            ? [{ type: 'unknown', providerType: line.truncated ? 'truncated-json' : 'invalid-json', raw: { text: redactText(line.text, secrets).slice(0, 2000), omittedBytes: line.omittedBytes } }]
            : protocol.handleValue(value);
          for (const event of events) await channel.push(redactProviderEventText(event, secrets));
        }
      })();
      void stdoutLoop.catch(() => undefined);
      const stderrLoop = (async () => {
        for await (const line of readBoundedLines(managed.child.stderr!, {
          maxLineBytes: input.maxLineBytes,
          redact: (text) => redactText(text, secrets),
          rawLog: input.rawLog,
        })) stderrTail = `${stderrTail}${line.text}\n`.slice(-8192);
      })();
      void stderrLoop.catch(() => undefined);

      const command: Record<string, unknown> = {
        v: DSH_PROTOCOL_VERSION,
        type: 'execute',
        request_id: requestId,
        cwd: input.cwd,
        prompt: promptText,
        mcp_servers: [],
      };
      if (resumeSessionId) command.resume_session_id = resumeSessionId;
      if (modelSelection) command.model = modelSelection;
      if (reasoningEffort) command.reasoning_effort = reasoningEffort;

      const completion = (async (): Promise<{ result: ProviderResult; resumeRejected: boolean }> => {
        let startError: unknown = null;
        let writeFailed = false;
        try {
          await managed.ready;
          await writeJsonLine(managed, command);
        } catch (cause) {
          startError = cause;
          writeFailed = true;
          void managed.stop().catch(() => undefined);
        }

        if (!writeFailed) {
          const exited = Promise.all([stdoutLoop.catch(() => undefined), stderrLoop.catch(() => undefined), managed.done])
            .then(() => ({ kind: 'exit' as const }));
          const outcome = await Promise.race([
            exited,
            firstResult.then(() => ({ kind: 'result' as const })),
          ]);
          if (outcome.kind === 'result') {
            await Promise.race([exited, delay(postResultGraceMs)]);
            if (managed.child.stdin && !managed.child.stdin.destroyed) void endManagedStdin(managed).catch(() => undefined);
            await managed.stop();
          }
          await Promise.race([Promise.allSettled([stdoutLoop, stderrLoop]), delay(1500)]);
        } else {
          await Promise.race([Promise.allSettled([stdoutLoop, stderrLoop]), delay(1000)]);
        }

        const result = startError
          ? {
            status: (input.signal.aborted || cancelledByUser) ? 'cancelled' : 'failed',
            output: '',
            error: (input.signal.aborted || cancelledByUser) ? 'dsh execution cancelled' : sanitizeDshDiagnostic(errorText(startError), secrets, 800),
            durationMs: Math.max(0, Date.now() - startedAt),
            sessionId: protocol.sessionId,
            continuity,
            failureReason: (input.signal.aborted || cancelledByUser) ? null : 'process_failure',
            retryable: false,
            usage: {},
          } satisfies ProviderResult
          : protocol.finish({
            durationMs: Date.now() - startedAt,
            continuity,
            signalAborted: input.signal.aborted,
            stderrTail,
            secrets,
          });
        const resumeRejected = Boolean(
          resumeSessionId
          && !cancelledByUser
          && !input.signal.aborted
          && protocol.resumeRejected
          && !protocol.modelRejectedBeforeTurn,
        );
        return { result, resumeRejected };
      })();
      void completion.catch(() => undefined);

      return {
        pid: managed.pid,
        processStartedAt: managed.processStartedAt,
        ready: managed.ready,
        completion,
        interrupt: async () => {
          cancelledByUser = true;
          protocol.markCancelRequested();
          if (!protocol.hasResult && !managed.child.stdin?.destroyed && managed.child.stdin?.writable) {
            try {
              await Promise.race([
                writeJsonLine(managed, { v: DSH_PROTOCOL_VERSION, type: 'cancel', request_id: requestId }),
                delay(500),
              ]);
            } catch { /* stdin closing */ }
          }
          if (!protocol.hasResult) {
            await Promise.race([firstResult, managed.done.then(() => undefined), delay(cancelGraceMs)]);
          }
          return { accepted: true, receipt: requestId };
        },
        stop: () => {
          if (managed.child.stdin && !managed.child.stdin.destroyed) void endManagedStdin(managed).catch(() => undefined);
          return managed.stop();
        },
      };
    };

    activeAttempt = await startAttempt(input.sessionId, input.sessionId ? 'resumed' : 'new');
    const result = (async (): Promise<ProviderResult> => {
      try {
        const first = await activeAttempt!.completion;
        if (input.sessionId && first.resumeRejected && !cancelledByUser && !input.signal.aborted) {
          await activeAttempt!.stop();
          await channel.push({ type: 'status', status: 'continuity_fresh_fallback', sessionId: input.sessionId });
          activeAttempt = await startAttempt(null, 'new');
          const fallback = await activeAttempt.completion;
          return { ...fallback.result, continuity: 'fresh-fallback' };
        }
        return first.result;
      } catch (cause) {
        const cancelled = cancelledByUser || input.signal.aborted;
        return {
          status: cancelled ? 'cancelled' : 'failed',
          output: '',
          error: cancelled ? 'dsh execution cancelled' : sanitizeDshDiagnostic(errorText(cause), secrets, 800),
          durationMs: 0,
          sessionId: null,
          continuity: input.sessionId ? 'resumed' : 'new',
          failureReason: cancelled ? null : 'provider_error',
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
