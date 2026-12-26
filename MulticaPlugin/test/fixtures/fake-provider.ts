import { fileURLToPath } from 'node:url';
import { providerEventSchema, type ProviderEvent, type ProviderId, type ProviderResult } from '../../src/shared/runtime-protocol/index.ts';
import { spawnManagedProcess, type ManagedProcess } from '../../src/host/agent/process.ts';
import { readBoundedLines, readJsonLines } from '../../src/host/agent/stream.ts';
import { redactText } from '../../src/host/secrets.ts';
import type { ProviderAdapter, ProviderExecution, ProviderExecutionInput } from '../../src/host/agent/providers/types.ts';

const CLI = fileURLToPath(new URL('./fake-agent-cli.ts', import.meta.url));

function scenario(prompt: string): string {
  const value = prompt.toLowerCase();
  if (value.includes('empty')) return 'empty';
  if (value.includes('fail')) return 'fail';
  if (value.includes('slow')) return 'slow';
  return 'success';
}

function normalize(value: unknown, providerType: string): ProviderEvent {
  const parsed = providerEventSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  return { type: 'unknown', providerType, raw: value };
}

export class FakeProviderAdapter implements ProviderAdapter {
  readonly id: ProviderId;
  constructor(id: ProviderId = 'claude') {
    this.id = id;
  }

  async execute(input: ProviderExecutionInput): Promise<ProviderExecution> {
    const secrets = input.secretValues ?? Object.values(input.env);
    const selected = scenario(input.prompt);
    const managed: ManagedProcess = spawnManagedProcess({
      executable: process.execPath,
      args: [CLI],
      cwd: input.cwd,
      env: {
        ...input.env,
        FAKE_AGENT_SCENARIO: selected,
        FAKE_AGENT_PROMPT: input.prompt,
      },
      signal: input.signal,
      terminateGraceMs: 50,
      cleanupConfirmMs: 1000,
    });
    const startedAt = Date.now();
    let output = '';
    const terminal: { error?: Extract<ProviderEvent, { type: 'error' }> } = {};
    let streamFinished: () => void = () => undefined;
    const finished = new Promise<void>((resolve) => { streamFinished = resolve; });
    const events = (async function* () {
      try {
        for await (const item of readJsonLines(managed.child.stdout!, {
          maxLineBytes: input.maxLineBytes,
          redact: (text) => redactText(text, secrets),
          rawLog: input.rawLog,
        })) {
          const event = normalize(item.value, typeof (item.value as { type?: unknown })?.type === 'string'
            ? String((item.value as { type: string }).type)
            : 'non-object');
          if (event.type === 'message') {
            if (event.delta) output += event.content;
            else output = event.content;
          }
          if (event.type === 'error') terminal.error = event;
          yield event;
        }
      } finally {
        streamFinished();
      }
    })();
    const stderr = (async () => {
      for await (const _line of readBoundedLines(managed.child.stderr!, {
        maxLineBytes: input.maxLineBytes,
        redact: (text) => redactText(text, secrets),
        rawLog: input.rawLog,
      })) {
        // Drain stderr into the bounded raw log.
      }
    })();
    const result = (async (): Promise<ProviderResult> => {
      const [done] = await Promise.all([managed.done, finished, stderr]);
      const cancelled = done.signal !== null || input.signal.aborted;
      const failed = !cancelled && (done.code !== 0 || terminal.error !== undefined);
      return {
        status: cancelled ? 'cancelled' : failed ? 'failed' : 'completed',
        output: failed || cancelled ? '' : output,
        error: cancelled ? 'Cancelled by user' : terminal.error?.message ?? (done.code !== 0 ? `Fake CLI exited ${done.code ?? 'unknown'}` : null),
        durationMs: Date.now() - startedAt,
        sessionId: `fake-session-${selected}`,
        continuity: input.sessionId ? 'resumed' : 'new',
        failureReason: terminal.error?.code ?? (done.code !== 0 ? 'process_exit' : null),
        retryable: terminal.error?.retryable ?? false,
        usage: {},
      };
    })();
    await managed.ready;
    return {
      pid: managed.pid,
      processStartedAt: managed.processStartedAt,
      events,
      result,
      steer: async () => ({ accepted: false }),
      interrupt: async () => ({ accepted: true, receipt: 'fake-interrupt' }),
      stop: () => managed.stop(),
    };
  }
}
