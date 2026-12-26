import type { ProviderResult } from '../../../shared/runtime-protocol/index.ts';
import { spawnManagedProcess } from '../process.ts';
import { CodexProtocol } from './codex-protocol.ts';
import { CodexRpcClient, CodexRpcError, CodexTransportError } from './codex-rpc.ts';
import type { ProviderAdapter, ProviderExecution, ProviderExecutionInput } from './types.ts';

export function filterCodexArgs(customArgs: readonly string[]): { args: string[]; blocked: string[] } {
  const standalone = new Set(['app-server', '--approve-for-me', '--dangerously-bypass-approvals-and-sandbox', '--dangerously-bypass-hook-trust']);
  const withValue = new Set(['--listen', '-c', '--config', '--add-dir', '-a', '--ask-for-approval', '-s', '--sandbox']);
  const args: string[] = [];
  const blocked = new Set<string>();
  for (let index = 0; index < customArgs.length; index += 1) {
    const argument = customArgs[index]!;
    const name = argument.split('=', 1)[0]!;
    if (standalone.has(name) || standalone.has(argument) || withValue.has(name)) {
      blocked.add(name);
      if (withValue.has(name) && argument === name && customArgs[index + 1] !== undefined) index += 1;
      if (name === '--add-dir' && argument === name) {
        while (customArgs[index + 1] !== undefined && !customArgs[index + 1]!.startsWith('-')) index += 1;
      }
      continue;
    }
    args.push(argument);
  }
  return { args, blocked: [...blocked].sort() };
}

export function extractCodexThreadId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const value = result as Record<string, unknown>;
  const thread = value.thread as Record<string, unknown> | undefined;
  const id = thread?.id ?? value.threadId ?? value.thread_id;
  return typeof id === 'string' && id ? id : null;
}

export class CodexAdapter implements ProviderAdapter {
  readonly id = 'codex' as const;
  private readonly executable: string;
  private readonly handshakeTimeoutMs: number;
  private readonly receiptTimeoutMs: number;

  constructor(executable = 'codex', options: { handshakeTimeoutMs?: number; receiptTimeoutMs?: number } = {}) {
    this.executable = executable;
    this.handshakeTimeoutMs = options.handshakeTimeoutMs ?? 10000;
    this.receiptTimeoutMs = options.receiptTimeoutMs ?? 2000;
  }

  async execute(input: ProviderExecutionInput): Promise<ProviderExecution> {
    const managed = spawnManagedProcess({
      executable: this.executable,
      args: ['app-server', '--listen', 'stdio://', ...filterCodexArgs(input.customArgs).args],
      cwd: input.cwd,
      env: input.env,
      signal: input.signal,
      terminateGraceMs: input.terminateGraceMs,
      cleanupConfirmMs: input.cleanupConfirmMs,
    });
    const protocol = new CodexProtocol();
    protocol.model = input.model;
    const turnWaiters = new Map<string, { resolve: () => void; timer: ReturnType<typeof setTimeout> }>();
    let rpc: CodexRpcClient;
    rpc = new CodexRpcClient(managed, {
      rawLog: input.rawLog,
      secrets: input.secretValues ?? Object.values(input.env),
      maxLineBytes: input.maxLineBytes,
      onNotification: (method, params) => {
        const events = protocol.normalize(method, params);
        if (method === 'turn/completed') {
          const turn = params.turn as { id?: unknown } | undefined;
          const id = String(turn?.id ?? protocol.lastTurnId ?? '');
          const waiter = turnWaiters.get(id);
          if (waiter) {
            clearTimeout(waiter.timer);
            turnWaiters.delete(id);
            waiter.resolve();
          }
          rpc.close();
        }
        return events;
      },
      onServerRequest: (method, params) => {
        if (input.permissionMode !== 'isolated-autonomous') throw new Error(`Codex approval is required for ${method}`);
        if (['item/commandExecution/requestApproval', 'execCommandApproval', 'item/fileChange/requestApproval', 'applyPatchApproval'].includes(method)) {
          return { decision: 'accept' };
        }
        if (method === 'item/permissions/requestApproval') {
          const requested = (params.permissions as Record<string, unknown> | undefined) ?? {};
          return { permissions: Object.fromEntries(Object.entries(requested).filter(([key]) => ['network', 'fileSystem'].includes(key))) };
        }
        if (method === 'mcpServer/elicitation/request') return { action: 'accept', content: null };
        throw new Error(`Unsupported Codex server request: ${method}`);
      },
    });
    const startedAt = Date.now();
    let markTurnReady!: () => void;
    let rejectTurnReady!: (cause: unknown) => void;
    const turnReady = new Promise<void>((resolve, reject) => {
      markTurnReady = resolve;
      rejectTurnReady = reject;
    });
    void turnReady.catch(() => undefined);
    const waitTurn = (turnId: string): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          turnWaiters.delete(turnId);
          resolve(false);
        }, this.receiptTimeoutMs);
        turnWaiters.set(turnId, {
          timer,
          resolve: () => resolve(true),
        });
      });
    };
    const lifecycle = (async (): Promise<ProviderResult> => {
      let continuity: ProviderResult['continuity'] = input.sessionId ? 'resumed' : 'new';
      await rpc.request('initialize', {
        clientInfo: { name: 'dsh-multica-plugin', title: 'Multica for DSH', version: '0.1.0' },
        capabilities: { experimentalApi: true },
      }, this.handshakeTimeoutMs);
      let threadId: string | null = null;
      if (input.sessionId) {
        try {
          const resumed = await rpc.request('thread/resume', {
            threadId: input.sessionId,
            cwd: input.cwd,
            model: input.model,
            config: { project_doc_max_bytes: 4194304 },
            developerInstructions: null,
            excludeTurns: true,
          }, this.handshakeTimeoutMs);
          threadId = extractCodexThreadId(resumed);
          if (!threadId) throw new CodexRpcError('thread/resume', undefined, 'Codex resume returned no thread ID');
        } catch (cause) {
          if (cause instanceof CodexTransportError) throw cause;
          continuity = 'fresh-fallback';
          await rpc.events.push({ type: 'status', status: 'continuity_fresh_fallback', sessionId: input.sessionId });
        }
      }
      if (!threadId) {
        const started = await rpc.request('thread/start', {
          model: input.model,
          cwd: input.cwd,
          approvalPolicy: null,
          sandbox: null,
          config: { project_doc_max_bytes: 4194304 },
          developerInstructions: null,
          persistExtendedHistory: true,
        }, this.handshakeTimeoutMs);
        threadId = extractCodexThreadId(started);
        if (!threadId) throw new CodexRpcError('thread/start', undefined, 'Codex thread/start returned no thread ID');
        if (continuity === 'resumed') continuity = 'fresh-fallback';
      }
      protocol.threadId = threadId;
      const prompt = input.instructions.trim() ? `${input.instructions.trim()}\n\n${input.prompt}` : input.prompt;
      const turn = await rpc.request('turn/start', {
        threadId,
        input: [{ type: 'text', text: prompt }],
        ...(input.reasoningEffort ? { effort: input.reasoningEffort } : {}),
      }, this.handshakeTimeoutMs) as Record<string, unknown>;
      protocol.turnId = (turn.turn as { id?: string } | undefined)?.id ?? protocol.turnId;
      protocol.lastTurnId = protocol.turnId;
      markTurnReady();
      const [done] = await Promise.all([managed.done, rpc.stdoutDone, rpc.stderrDone]);
      return protocol.final({
        code: done.code,
        stderr: rpc.stderrTail(),
        durationMs: Date.now() - startedAt,
        continuity,
        cancelled: done.signal !== null || input.signal.aborted,
      });
    })().catch((cause) => {
      rejectTurnReady(cause);
      throw cause;
    });
    try {
      await managed.ready;
    } catch (cause) {
      await rpc.stop();
      throw cause;
    }
    return {
      pid: managed.pid,
      processStartedAt: managed.processStartedAt,
      ready: turnReady,
      events: rpc.events,
      result: lifecycle,
      steer: async (guidance) => {
        const turnId = protocol.turnId;
        if (!protocol.threadId || !turnId) return { accepted: false };
        try {
          await rpc.request('turn/steer', {
            threadId: protocol.threadId,
            expectedTurnId: turnId,
            input: [{ type: 'text', text: guidance }],
          }, this.receiptTimeoutMs);
          return { accepted: true, receipt: turnId };
        } catch {
          return { accepted: false };
        }
      },
      interrupt: async () => {
        const turnId = protocol.turnId;
        if (!protocol.threadId || !turnId) return { accepted: false };
        const done = waitTurn(turnId);
        try {
          await rpc.request('turn/interrupt', { threadId: protocol.threadId, turnId }, this.receiptTimeoutMs);
          return { accepted: await done, receipt: turnId };
        } catch {
          return { accepted: false };
        }
      },
      stop: () => rpc.stop(),
    };
  }
}
