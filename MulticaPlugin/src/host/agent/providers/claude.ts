import type { ProviderEvent, ProviderResult } from '../../../shared/runtime-protocol/index.ts';
import { redactText } from '../../secrets.ts';
import { endManagedStdin, spawnManagedProcess, writeManagedStdin, type ManagedProcess } from '../process.ts';
import { readBoundedLines, readJsonLines } from '../stream.ts';
import { BoundedAsyncChannel } from './channel.ts';
import {
  buildClaudeArgs,
  buildClaudeControlRequest,
  buildClaudeInput,
  claudeControlReply,
  ClaudeProtocol,
  claudeResumeRejected,
} from './claude-protocol.ts';
import type { ProviderAdapter, ProviderExecution, ProviderExecutionInput } from './types.ts';

async function writeFrame(managed: ManagedProcess, frame: string): Promise<void> {
  await writeManagedStdin(managed, frame);
}

export class ClaudeAdapter implements ProviderAdapter {
  readonly id = 'claude' as const;
  private readonly executable: string;
  private readonly receiptTimeoutMs: number;

  constructor(executable = 'claude', options: { receiptTimeoutMs?: number } = {}) {
    this.executable = executable;
    this.receiptTimeoutMs = options.receiptTimeoutMs ?? 2000;
  }

  private async startProcess(
    input: ProviderExecutionInput,
    sessionId: string | null,
    channel: BoundedAsyncChannel<ProviderEvent>,
    closeChannel: boolean,
  ): Promise<ProviderExecution> {
    const args = buildClaudeArgs({
      model: input.model,
      reasoningEffort: input.reasoningEffort,
      sessionId,
      permissionMode: input.permissionMode,
      customArgs: input.customArgs,
    });
    const managed: ManagedProcess = spawnManagedProcess({
      executable: this.executable,
      args: args.args,
      cwd: input.cwd,
      env: input.env,
      signal: input.signal,
      terminateGraceMs: input.terminateGraceMs,
      cleanupConfirmMs: input.cleanupConfirmMs,
    });
    const protocol = new ClaudeProtocol();
    const secrets = input.secretValues ?? Object.values(input.env);
    const startedAt = Date.now();
    const receipts = new Map<string, { resolve: (accepted: boolean) => void; timer: ReturnType<typeof setTimeout> }>();
    let controlChain: Promise<void> = Promise.resolve();
    let controlError: Error | null = null;
    let inputClosed = false;
    const write = (frame: string) => writeFrame(managed, frame);
    const reply = (frame: string) => {
      controlChain = controlChain.then(() => write(frame)).catch((cause) => {
        controlError = cause instanceof Error ? cause : new Error(String(cause));
      });
      return controlChain;
    };
    const settleReceipts = () => {
      for (const [id, receipt] of receipts) {
        clearTimeout(receipt.timer);
        receipt.resolve(false);
        receipts.delete(id);
      }
    };
    const waitReceipt = (id: string): Promise<boolean> => {
      const promise = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          receipts.delete(id);
          resolve(false);
        }, this.receiptTimeoutMs);
        receipts.set(id, { resolve, timer });
      });
      return promise;
    };
    const stdout = (async () => {
      try {
        for await (const item of readJsonLines(managed.child.stdout!, {
          maxLineBytes: input.maxLineBytes,
          redact: (text) => redactText(text, secrets),
          rawLog: input.rawLog,
        })) {
          const raw = item.value;
          if ((raw as { type?: unknown })?.type === 'control_request') {
            const response = claudeControlReply(raw, input.permissionMode === 'isolated-autonomous');
            if (response) void reply(`${JSON.stringify(response)}\n`);
          }
          if ((raw as { type?: unknown })?.type === 'control_response') {
            const response = (raw as { response?: { request_id?: unknown; subtype?: unknown } }).response;
            const id = String(response?.request_id ?? '');
            const receipt = receipts.get(id);
            if (receipt) {
              clearTimeout(receipt.timer);
              receipts.delete(id);
              receipt.resolve(response?.subtype === 'success');
            }
          }
          if ((raw as { type?: unknown })?.type === 'command_lifecycle') {
            const event = raw as { command_uuid?: unknown; state?: unknown };
            const id = String(event.command_uuid ?? '');
            if (event.state === 'started' || event.state === 'completed') {
              const receipt = receipts.get(id);
              if (receipt) {
                clearTimeout(receipt.timer);
                receipts.delete(id);
                receipt.resolve(true);
              }
            }
          }
          for (const event of protocol.normalize(raw)) await channel.push(event);
          if (protocol.sawResult && !inputClosed) {
            inputClosed = true;
            void controlChain.then(() => endManagedStdin(managed)).catch((cause) => {
              controlError = cause instanceof Error ? cause : new Error(String(cause));
            });
          }
        }
      } catch (cause) {
        channel.fail(cause);
        throw cause;
      } finally {
        settleReceipts();
        if (closeChannel) channel.close();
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
    const result: Promise<ProviderResult> = Promise.all([managed.done, stdout, stderr]).then(([done, , stderrTail]) => {
      if (controlError && !protocol.error) {
        protocol.error = `Claude control protocol failed: ${controlError.message}`;
        protocol.failureReason = 'control_protocol';
        protocol.retryable = false;
      }
      return protocol.final({
        code: done.code,
        stderr: stderrTail,
        durationMs: Date.now() - startedAt,
        continuity: sessionId ? 'resumed' : 'new',
        sessionId,
        cancelled: done.signal !== null || input.signal.aborted,
      });
    });
    try {
      await managed.ready;
      const prompt = input.instructions.trim() ? `${input.instructions.trim()}\n\n${input.prompt}` : input.prompt;
      await write(buildClaudeInput(prompt).frame);
    } catch (cause) {
      await managed.stop();
      throw cause;
    }
    return {
      pid: managed.pid,
      processStartedAt: managed.processStartedAt,
      events: channel,
      result,
      steer: async (guidance) => {
        const command = buildClaudeInput(guidance);
        try {
          const receipt = waitReceipt(command.commandId);
          await write(command.frame);
          return { accepted: await receipt, receipt: command.commandId };
        } catch {
          return { accepted: false };
        }
      },
      interrupt: async () => {
        const request = buildClaudeControlRequest({ subtype: 'interrupt' });
        try {
          const receipt = waitReceipt(request.requestId);
          await write(request.frame);
          return { accepted: await receipt, receipt: request.requestId };
        } catch {
          return { accepted: false };
        }
      },
      stop: () => managed.stop(),
    };
  }

  async execute(input: ProviderExecutionInput): Promise<ProviderExecution> {
    const channel = new BoundedAsyncChannel<ProviderEvent>();
    let current = await this.startProcess(input, input.sessionId, channel, false);
    const result = (async (): Promise<ProviderResult> => {
      try {
        const first = await current.result;
        if (input.sessionId && first.status === 'failed' && claudeResumeRejected(first.error)) {
          await current.stop();
          await channel.push({ type: 'status', status: 'continuity_fresh_fallback', sessionId: first.sessionId ?? input.sessionId });
          current = await this.startProcess(input, null, channel, true);
          const fallback = await current.result;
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
      events: channel,
      result,
      steer: (guidance) => current.steer(guidance),
      interrupt: () => current.interrupt(),
      stop: () => current.stop(),
    };
  }
}
