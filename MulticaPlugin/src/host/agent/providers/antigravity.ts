import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { ProviderEvent, ProviderResult } from '../../../shared/runtime-protocol/index.ts';
import { redactText } from '../../secrets.ts';
import { spawnManagedProcess, type ManagedProcess } from '../process.ts';
import { readBoundedLines, readJsonLines } from '../stream.ts';
import {
  AntigravityProtocol,
  antigravityConversationFromLog,
  antigravityConversationMissing,
  readAntigravityTranscriptOutput,
} from './antigravity-protocol.ts';
import { BoundedAsyncChannel } from './channel.ts';
import type { ProviderAdapter, ProviderExecution, ProviderExecutionInput } from './types.ts';

export function filterAntigravityArgs(customArgs: readonly string[]): { args: string[]; blocked: string[] } {
  const standalone = new Set(['-i', '--prompt-interactive', '-c', '--continue', '--dangerously-skip-permissions']);
  const withValue = new Set(['-p', '--print', '--prompt', '--conversation', '--model', '--output-format', '--print-timeout', '--log-file', '--settings', '--add-dir', '--mode']);
  const args: string[] = [];
  const blocked = new Set<string>();
  for (let index = 0; index < customArgs.length; index += 1) {
    const argument = customArgs[index]!;
    const name = argument.split('=', 1)[0]!;
    if (standalone.has(name) || withValue.has(name)) {
      blocked.add(name);
      if (withValue.has(name) && argument === name && customArgs[index + 1] !== undefined) index += 1;
      continue;
    }
    args.push(argument);
  }
  return { args, blocked: [...blocked].sort() };
}

export function buildAntigravityArgs(input: {
  prompt: string;
  logPath: string;
  cwd: string;
  model: string | null;
  sessionId: string | null;
  permissionMode: string;
  customArgs: readonly string[];
  printTimeoutMs?: number;
}): { args: string[]; blocked: string[] } {
  const args = ['-p', input.prompt, '--output-format', 'stream-json'];
  if (input.permissionMode === 'isolated-autonomous') args.push('--dangerously-skip-permissions');
  if (input.model) args.push('--model', input.model);
  args.push('--print-timeout', `${input.printTimeoutMs ?? 2147483647}ms`, '--log-file', input.logPath);
  if (input.sessionId) args.push('--conversation', input.sessionId);
  args.push('--add-dir', path.resolve(input.cwd));
  const filtered = filterAntigravityArgs(input.customArgs);
  args.push(...filtered.args);
  return { args, blocked: filtered.blocked };
}

interface AntigravityOptions {
  stateDir: string;
  printTimeoutMs?: number;
  startupTimeoutMs?: number;
  hookSteer?: (input: { runId: string; conversationId: string; cwd: string; guidance: string }) => Promise<{ accepted: boolean; receipt?: string }>;
}

export class AntigravityAdapter implements ProviderAdapter {
  readonly id = 'antigravity' as const;
  private readonly executable: string;
  private readonly options: AntigravityOptions;

  constructor(executable = 'agy', options: AntigravityOptions) {
    this.executable = executable;
    this.options = options;
  }

  private async startProcess(
    input: ProviderExecutionInput,
    sessionId: string | null,
    channel: BoundedAsyncChannel<ProviderEvent>,
  ): Promise<ProviderExecution> {
    mkdirSync(path.join(this.options.stateDir, 'run-logs'), { recursive: true, mode: 0o700 });
    const logPath = path.join(this.options.stateDir, 'run-logs', `${input.runId}.provider.log`);
    const prompt = input.instructions.trim() ? `${input.instructions.trim()}\n\n${input.prompt}` : input.prompt;
    const args = buildAntigravityArgs({
      prompt,
      logPath,
      cwd: input.cwd,
      model: input.model,
      sessionId,
      permissionMode: input.permissionMode,
      customArgs: input.customArgs,
      printTimeoutMs: this.options.printTimeoutMs,
    });
    const env = { ...input.env };
    if (!env.AGY_CLI_DISABLE_AUTO_UPDATE) env.AGY_CLI_DISABLE_AUTO_UPDATE = 'true';
    const managed: ManagedProcess = spawnManagedProcess({
      executable: this.executable,
      args: args.args,
      cwd: input.cwd,
      env,
      signal: input.signal,
      terminateGraceMs: input.terminateGraceMs,
      cleanupConfirmMs: input.cleanupConfirmMs,
    });
    const protocol = new AntigravityProtocol();
    const secrets = input.secretValues ?? Object.values(input.env);
    const startedAt = Date.now();
    let markReady!: () => void;
    const ready = new Promise<void>((resolve) => { markReady = resolve; });
    let sawAnyEvent = false;
    const startupTimer = setTimeout(() => {
      if (sawAnyEvent) return;
      protocol.error = 'Antigravity startup timed out before its first event';
      protocol.failureReason = 'provider_timeout';
      protocol.retryable = true;
      void managed.stop();
    }, this.options.startupTimeoutMs ?? 30000);
    const stdout = (async () => {
      try {
        for await (const item of readJsonLines(managed.child.stdout!, {
          maxLineBytes: input.maxLineBytes,
          redact: (text) => redactText(text, secrets),
          rawLog: input.rawLog,
        })) {
          sawAnyEvent = true;
          if (item.error && (item.value as { providerType?: unknown })?.providerType === 'invalid-json') {
            await channel.push(protocol.plainText(item.line.text));
          } else if (item.error) {
            await channel.push(item.value as ProviderEvent);
          } else {
            for (const event of protocol.normalize(item.value)) await channel.push(event);
          }
          if (protocol.sessionId) markReady();
        }
      } catch (cause) {
        channel.fail(cause);
        throw cause;
      } finally {
        clearTimeout(startupTimer);
      }
    })();
    void stdout.catch(() => undefined);
    const stderr = (async () => {
      let tail = '';
      for await (const line of readBoundedLines(managed.child.stderr!, {
        maxLineBytes: input.maxLineBytes,
        redact: (text) => redactText(text, secrets),
        rawLog: input.rawLog,
      })) tail = `${tail}${line.text}\n`.slice(-8192);
      return tail;
    })();
    void stderr.catch(() => undefined);
    const result = (async (): Promise<ProviderResult> => {
      const [done, , stderrTail] = await Promise.all([managed.done, stdout, stderr]);
      if (!protocol.sessionId) protocol.sessionId = antigravityConversationFromLog(logPath);
      if (!input.signal.aborted && !protocol.output.trim() && protocol.sessionId) {
        const recovered = await readAntigravityTranscriptOutput(logPath, protocol.sessionId, input.maxLineBytes);
        const event = protocol.recover(recovered);
        if (event) await channel.push(event);
      }
      const final = protocol.final({
        code: done.code,
        stderr: stderrTail,
        durationMs: Date.now() - startedAt,
        continuity: sessionId ? 'resumed' : 'new',
        cancelled: protocol.failureReason !== 'provider_timeout' && (done.signal !== null || input.signal.aborted),
        logPath,
      });
      return final;
    })();
    try {
      await managed.ready;
    } catch (cause) {
      clearTimeout(startupTimer);
      await managed.stop();
      throw cause;
    }
    return {
      pid: managed.pid,
      processStartedAt: managed.processStartedAt,
      ready,
      events: channel,
      result,
      steer: async (guidance) => {
        if (!protocol.sessionId || !this.options.hookSteer) return { accepted: false };
        return this.options.hookSteer({ runId: input.runId, conversationId: protocol.sessionId, cwd: input.cwd, guidance });
      },
      interrupt: async () => ({ accepted: false }),
      stop: () => managed.stop(),
    };
  }

  async execute(input: ProviderExecutionInput): Promise<ProviderExecution> {
    const channel = new BoundedAsyncChannel<ProviderEvent>();
    let current = await this.startProcess(input, input.sessionId, channel);
    const result = (async (): Promise<ProviderResult> => {
      try {
        const first = await current.result;
        if (input.sessionId && first.status === 'failed' && antigravityConversationMissing(first.error ?? '', input.sessionId)) {
          await current.stop();
          await channel.push({ type: 'status', status: 'continuity_fresh_fallback', sessionId: input.sessionId });
          current = await this.startProcess(input, null, channel);
          const fallback = await current.result;
          channel.close();
          return { ...fallback, continuity: 'fresh-fallback' };
        }
        channel.close();
        return first;
      } catch (cause) {
        channel.fail(cause);
        throw cause;
      }
    })();
    return {
      get pid() { return current.pid; },
      get processStartedAt() { return current.processStartedAt; },
      get ready() { return current.ready; },
      events: channel,
      result,
      steer: (guidance) => current.steer(guidance),
      interrupt: () => current.interrupt(),
      stop: () => current.stop(),
    };
  }
}
