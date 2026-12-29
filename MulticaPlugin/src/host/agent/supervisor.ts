import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { ProviderResult } from '../../shared/runtime-protocol/index.ts';
import type { HostDatabase } from '../db/transaction.ts';
import type { RunView } from '../modules/run/repository.ts';
import type { RunService } from '../modules/run/service.ts';
import { taskHeader } from '../modules/run/prompts.ts';
import { redactText } from '../secrets.ts';
import type { RunPermissionService } from './permissions.ts';
import type { WorkdirService } from './workdir.ts';
import { WorkdirError } from './workdir.ts';
import { FileRawLog, runLogPath } from './stream.ts';
import type { ProviderAdapter, ProviderExecution } from './providers/types.ts';
import { ensureBridgeCommand } from './bridge/command.ts';
import { buildSquadLeaderContext, type SquadContextMember } from './squad-context.ts';

interface ActiveRun {
  controller: AbortController;
  execution: ProviderExecution | null;
}

interface SupervisorOptions {
  stateDir: string;
  eventMaxBytes: number;
  rawLogMaxBytes?: number;
  runTimeoutMs?: number;
  terminateGraceMs?: number;
  cleanupConfirmMs?: number;
  captureFingerprint?: (pid: number) => Promise<string | null>;
  resolveAdapter: (runtimeId: string) => ProviderAdapter | Promise<ProviderAdapter>;
  loadSecrets: (agentId: string) => Promise<Record<string, string>>;
  /** Absolute path to the bundled bridge CLI (lib/bridge-cli.js). When absent, Squad leaders get no delegation context. */
  bridgeCliPath?: string;
  bridge?: {
    start(runId: string): Promise<{ token: string; socketPath: string }>;
    stop(runId: string): Promise<void>;
  };
}

export class AgentSupervisor {
  private readonly host: HostDatabase;
  private readonly runs: RunService;
  private readonly workdirs: WorkdirService;
  private readonly permissions: RunPermissionService;
  private readonly options: SupervisorOptions;
  private readonly active = new Map<string, ActiveRun>();
  private stopping = false;

  constructor(
    host: HostDatabase,
    runs: RunService,
    workdirs: WorkdirService,
    permissions: RunPermissionService,
    options: SupervisorOptions,
  ) {
    this.host = host;
    this.runs = runs;
    this.workdirs = workdirs;
    this.permissions = permissions;
    this.options = options;
  }

  private errorDetails(cause: unknown): { message: string; failureReason: string; retryable: boolean } {
    const candidate = cause as { message?: string; failureReason?: string; retryable?: boolean };
    return {
      message: cause instanceof Error ? cause.message : String(cause),
      failureReason: candidate.failureReason ?? (cause instanceof WorkdirError ? cause.code : 'process_failure'),
      retryable: candidate.retryable === true,
    };
  }

  /** A follow-up that could not continue its session still needs to know which task it is about. */
  private promptFor(run: RunView): string {
    if (run.triggerType !== 'follow_up' || run.providerSessionId || !run.issueId) return run.prompt;
    const issue = this.host.db.prepare('SELECT identifier,title,description FROM issues WHERE id=? AND workspace_id=?')
      .get(run.issueId, run.workspaceId) as { identifier: string; title: string; description: string | null } | undefined;
    return issue ? `${taskHeader(issue)}\n\nAdditional request:\n\n${run.prompt}` : run.prompt;
  }

  private leaderInstructions(run: RunView, base: string): string {
    const context = this.squadLeaderContext(run);
    if (!context) return base;
    return base.trim() ? `${base}\n\n${context}` : context;
  }

  private squadLeaderContext(run: RunView): string | null {
    if (!run.squadId || !run.issueId || run.triggerType === 'chat' || !this.options.bridgeCliPath) return null;
    const squad = this.host.db.prepare('SELECT name,leader_agent_id FROM squads WHERE id=? AND workspace_id=? AND archived_at IS NULL')
      .get(run.squadId, run.workspaceId) as { name: string; leader_agent_id: string } | undefined;
    if (!squad || squad.leader_agent_id !== run.agentId) return null;
    const issue = this.host.db.prepare('SELECT identifier FROM issues WHERE id=? AND workspace_id=?')
      .get(run.issueId, run.workspaceId) as { identifier: string } | undefined;
    if (!issue) return null;
    const members = this.host.db.prepare(`SELECT a.id,a.name,a.description FROM squad_members sm JOIN agents a ON a.id=sm.agent_id AND a.workspace_id=?
      WHERE sm.squad_id=? AND a.archived_at IS NULL AND a.id<>? ORDER BY a.name,a.id`)
      .all(run.workspaceId, run.squadId, run.agentId) as unknown as SquadContextMember[];
    if (!members.length) return null;
    const delegateCommand = ensureBridgeCommand({ stateDir: this.options.stateDir, cliPath: this.options.bridgeCliPath });
    return buildSquadLeaderContext({ squadName: squad.name, issueId: run.issueId, issueIdentifier: issue.identifier, members, delegateCommand });
  }

  async execute(run: RunView): Promise<void> {
    if (this.stopping) {
      await this.runs.cancel(run.workspaceId, run.id);
      return;
    }
    if (this.active.has(run.id)) return;
    const controller = new AbortController();
    const active: ActiveRun = { controller, execution: null };
    this.active.set(run.id, active);
    const startedAt = Date.now();
    let secrets: string[] = [];
    mkdirSync(path.dirname(runLogPath(this.options.stateDir, run.id)), { recursive: true, mode: 0o700 });
    const rawLog = new FileRawLog(runLogPath(this.options.stateDir, run.id), { maxBytes: this.options.rawLogMaxBytes });
    let rawLogClosed = false;
    let requeued = false;
    let timedOut = false;
    const timeout = this.options.runTimeoutMs && this.options.runTimeoutMs > 0
      ? setTimeout(() => {
        timedOut = true;
        controller.abort(new Error(`Run exceeded ${this.options.runTimeoutMs}ms`));
      }, this.options.runTimeoutMs)
      : null;
    timeout?.unref();
    try {
      const permission = await this.permissions.confirmAndStart(run, async (approved) => {
        let prepared;
        try {
          prepared = await this.workdirs.prepare(approved, { inPlace: approved.workdirMode === 'in_place' });
        } catch (cause) {
          if (cause instanceof WorkdirError && cause.retryable && approved.lease) {
            await this.runs.requeue(approved.workspaceId, approved.id, approved.lease, cause.code);
            requeued = true;
            return null;
          }
          throw cause;
        }
        const current = this.runs.get(approved.workspaceId, approved.id)!;
        const agent = this.host.db.prepare('SELECT instructions,custom_args_json FROM agents WHERE id=? AND workspace_id=?')
          .get(current.agentId, current.workspaceId) as { instructions: string; custom_args_json: string };
        const runtimeRow = this.host.db.prepare('SELECT capabilities_json,executable_path FROM runtimes WHERE id=? AND workspace_id=?')
          .get(current.runtimeId, current.workspaceId) as { capabilities_json: string; executable_path: string | null } | undefined;
        const catalogState = runtimeRow ? (JSON.parse(runtimeRow.capabilities_json) as { modelCatalogState?: { status?: string; items?: Array<{ id: string; efforts: Array<{ id: string }> }> } }).modelCatalogState : undefined;
        if (catalogState?.status === 'ready' && Array.isArray(catalogState.items) && current.model) {
          const descriptor = catalogState.items.find((item) => item.id === current.model);
          if (!descriptor || (current.reasoningEffort && !descriptor.efforts.some((effort) => effort.id === current.reasoningEffort))) {
            const failure = new Error(`Selected model or reasoning effort is no longer available on this Runtime: ${current.model}`) as Error & { failureReason: string; retryable: boolean };
            failure.failureReason = 'model_error';
            failure.retryable = false;
            throw failure;
          }
        }
        const env = await this.options.loadSecrets(current.agentId);
        if (this.options.bridge && current.triggerType !== 'chat') {
          const bridge = await this.options.bridge.start(current.id);
          env.DSH_MULTICA_BRIDGE_SOCKET = bridge.socketPath;
          env.DSH_MULTICA_BRIDGE_TOKEN = bridge.token;
          env.DSH_MULTICA_RUN_ID = current.id;
          env.DSH_MULTICA_WORKSPACE_ID = current.workspaceId;
          env.DSH_MULTICA_AGENT_ID = current.agentId;
          if (current.issueId) env.DSH_MULTICA_ISSUE_ID = current.issueId;
        }
        secrets = Object.values(env);
        const adapter = await this.options.resolveAdapter(current.runtimeId);
        const execution = await adapter.execute({
          runId: current.id,
          issueId: current.issueId,
          prompt: this.promptFor(current),
          instructions: this.leaderInstructions(current, agent.instructions),
          model: current.model,
          reasoningEffort: current.reasoningEffort,
          customArgs: JSON.parse(agent.custom_args_json) as string[],
          executablePath: runtimeRow?.executable_path ?? undefined,
          cwd: prepared.actualPath,
          env,
          sessionId: current.providerSessionId,
          permissionMode: current.permissionMode,
          signal: controller.signal,
          rawLog,
          maxLineBytes: this.options.eventMaxBytes,
          terminateGraceMs: this.options.terminateGraceMs,
          cleanupConfirmMs: this.options.cleanupConfirmMs,
        });
        active.execution = execution;
        if (controller.signal.aborted || this.runs.get(current.workspaceId, current.id)?.status !== 'dispatched') {
          await execution.stop();
          return null;
        }
        const processFingerprint = execution.pid && this.options.captureFingerprint
          ? await this.options.captureFingerprint(execution.pid).catch(() => null)
          : null;
        await this.runs.transition(current.workspaceId, current.id, 'running', {
          lease: current.lease,
          pid: execution.pid,
          processStartedAt: execution.processStartedAt ?? new Date().toISOString(),
          processFingerprint,
        });
        return execution;
      });
      if (!permission.started || !permission.value || requeued || !active.execution) return;
      const execution = active.execution;
      const providerType = (event: { type: string; providerType?: string }) => event.type === 'unknown' ? event.providerType ?? 'unknown' : event.type;
      const consume = async () => {
        for await (const event of execution.events) {
          await this.runs.appendEvent(run.workspaceId, run.id, await this.providerId(run), providerType(event), event, {
            maxBytes: this.options.eventMaxBytes,
            secrets,
          });
        }
      };
      const [result] = await Promise.all([execution.result, consume()]);
      const cleanup = await execution.stop();
      await rawLog.close();
      rawLogClosed = true;
      if (!cleanup.confirmed) {
        await this.runs.finalize(run.workspaceId, run.id, {
          status: 'failed',
          error: cleanup.diagnostics.join('; ') || 'Process cleanup could not be confirmed',
          failureReason: 'cleanup_unconfirmed',
          processCleanupConfirmed: false,
        });
        return;
      }
      if (this.workdirs.existing(run.workspaceId, run.id)?.mode === 'worktree') {
        // The summary is a convenience: failing to compute it must not discard the Run's result.
        await this.workdirs.summarize(run.workspaceId, run.id).catch((cause) => {
          console.warn(`[multica] diff summary failed for Run ${run.id}: ${cause instanceof Error ? cause.message : String(cause)}`);
        });
      }
      if (timedOut) {
        await this.runs.finalize(run.workspaceId, run.id, {
          status: 'failed',
          error: `Run exceeded ${this.options.runTimeoutMs}ms`,
          failureReason: 'run_timeout',
          processCleanupConfirmed: true,
        });
        return;
      }
      await this.runs.finalize(run.workspaceId, run.id, {
        status: result.status,
        output: result.output,
        error: result.error,
        failureReason: result.failureReason,
        sessionId: result.sessionId,
        continuity: result.continuity,
        usage: result.usage,
        effectiveModel: result.effectiveModel ?? (Object.keys(result.usage ?? {}).filter((key) => key && key !== 'unknown').length === 1 ? Object.keys(result.usage ?? {}).find((key) => key && key !== 'unknown') ?? null : null),
        effectiveReasoningEffort: result.effectiveReasoningEffort ?? null,
        retryable: result.retryable,
        processCleanupConfirmed: true,
      });
    } catch (cause) {
      const details = this.errorDetails(cause);
      if (timedOut) {
        details.message = `Run exceeded ${this.options.runTimeoutMs}ms`;
        details.failureReason = 'run_timeout';
        details.retryable = false;
      }
      const message = redactText(details.message, secrets);
      const current = this.runs.get(run.workspaceId, run.id);
      if (current && !['completed', 'failed', 'cancelled'].includes(current.status)) {
        let cleanupConfirmed = true;
        if (active.execution) {
          try {
            const cleanup = await active.execution.stop();
            cleanupConfirmed = cleanup.confirmed;
            if (!cleanup.confirmed) details.message = [...cleanup.diagnostics, details.message].join('; ');
          } catch (cleanupCause) {
            cleanupConfirmed = false;
            details.message = `${details.message}; ${cleanupCause instanceof Error ? cleanupCause.message : String(cleanupCause)}`;
          }
        }
        try {
          await this.runs.appendEvent(run.workspaceId, run.id, await this.providerId(run), 'error', {
            type: 'error', message, retryable: details.retryable,
          }, { maxBytes: this.options.eventMaxBytes, secrets });
        } catch {
          // The final Run error remains available when event persistence itself fails.
        }
        await this.runs.finalize(run.workspaceId, run.id, {
          status: 'failed',
          error: redactText(details.message, secrets),
          failureReason: cleanupConfirmed ? details.failureReason : 'cleanup_unconfirmed',
          retryable: cleanupConfirmed && details.retryable,
          processCleanupConfirmed: cleanupConfirmed,
        });
      }
    } finally {
      if (timeout) clearTimeout(timeout);
      if (!rawLogClosed) await rawLog.close().catch(() => undefined);
      if (run.triggerType !== 'chat') await this.options.bridge?.stop(run.id).catch(() => undefined);
      this.workdirs.release(run.id);
      this.active.delete(run.id);
    }
  }

  private async providerId(run: RunView) {
    return (await this.options.resolveAdapter(run.runtimeId)).id;
  }

  async interrupt(run: RunView): Promise<{ confirmed: boolean; error?: string }> {
    const active = this.active.get(run.id);
    if (!active) return { confirmed: true };
    if (!active.execution) {
      active.controller.abort();
      return { confirmed: true };
    }
    let protocolError: string | undefined;
    try {
      await Promise.race([
        active.execution.interrupt(),
        new Promise<void>((resolve) => setTimeout(resolve, 2000)),
      ]);
    } catch (cause) {
      protocolError = cause instanceof Error ? cause.message : String(cause);
    }
    const cleanup = await active.execution.stop();
    active.controller.abort();
    return {
      confirmed: cleanup.confirmed,
      error: [...protocolError ? [protocolError] : [], ...cleanup.diagnostics].join('; ') || undefined,
    };
  }

  async steer(run: RunView, guidance: string): Promise<{ accepted: boolean; receipt?: string }> {
    const active = this.active.get(run.id);
    if (!active?.execution) return { accepted: false };
    return active.execution.steer(guidance);
  }

  async stopAll(timeoutMs = 12000): Promise<void> {
    this.stopping = true;
    const active = this.runs.repository().active();
    for (const run of active) {
      if (this.active.has(run.id)) await this.interrupt(run);
    }
    const deadline = Date.now() + timeoutMs;
    while (this.active.size > 0) {
      await Promise.all([...this.active.keys()].map(async (id) => {
        const run = this.host.db.prepare('SELECT workspace_id FROM runs WHERE id=?').get(id) as { workspace_id: string } | undefined;
        if (run) await this.runs.cancel(run.workspace_id, id);
      }));
      if (this.active.size > 0) await new Promise<void>((resolve) => setTimeout(resolve, 5));
      if (Date.now() >= deadline && this.active.size > 0) {
        throw new Error(`${this.active.size} managed Run(s) did not stop within ${timeoutMs}ms`);
      }
    }
  }
}
