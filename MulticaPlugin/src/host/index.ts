import type { Context } from '@deepseek-ai/cordis';
import { fileURLToPath } from 'node:url';
import { Config, type MulticaConfig } from './config.ts';
import { createHostLifecycle } from './lifecycle.ts';
import { openDatabase } from './db/database.ts';
import { HostDatabase } from './db/transaction.ts';
import { pruneOutbox } from './db/outbox.ts';
import { createApiHandler, eventsPullAction } from './routes/api.ts';
import { registerRoutes } from './routes/register.ts';
import { WorkspaceService } from './modules/workspace/service.ts';
import { createWorkspaceActions } from './modules/workspace/actions.ts';
import { IssueService } from './modules/issue/service.ts';
import { createIssueActions } from './modules/issue/actions.ts';
import { CatalogService } from './modules/issue/catalog-service.ts';
import { createCatalogActions } from './modules/issue/catalog-actions.ts';
import { CommentService } from './modules/issue/comment-service.ts';
import { AttachmentService } from './modules/issue/attachment-service.ts';
import { createDiscussionActions } from './modules/issue/discussion-actions.ts';
import { InboxService } from './modules/inbox/service.ts';
import { InboxTriageService } from './modules/inbox/triage-service.ts';
import { createInboxActions } from './modules/inbox/actions.ts';
import { RunService } from './modules/run/service.ts';
import { createRunActions } from './modules/run/actions.ts';
import { createChatActions } from './modules/run/chat-actions.ts';
import { RunRecoveryService } from './modules/run/recovery.ts';
import { RunScheduler } from './modules/run/scheduler.ts';
import { HEARTBEAT_INTERVAL_MS, HostOwnership } from './modules/run/ownership.ts';
import { AgentSupervisor } from './agent/supervisor.ts';
import { RunPermissionService } from './agent/permissions.ts';
import { WorkdirService } from './agent/workdir.ts';
import { ChangeReader } from './agent/changes.ts';
import { WorkdirInventory } from './agent/workdir-inventory.ts';
import { ProviderRegistry, RuntimeService } from './agent/providers/registry.ts';
import { ClaudeAdapter } from './agent/providers/claude.ts';
import { CodexAdapter } from './agent/providers/codex.ts';
import { AntigravityAdapter } from './agent/providers/antigravity.ts';
import { KimiAdapter } from './agent/providers/kimi.ts';
import { DshAdapter } from './agent/providers/dsh.ts';
import type { ProviderId } from '../shared/runtime-protocol/index.ts';
import { captureProcessFingerprint } from './agent/process-inspector.ts';
import { AgentBridgeService } from './agent/bridge/service.ts';
import { AgentBridgeServer } from './agent/bridge/server.ts';
import { pruneRawLogs } from './agent/log-retention.ts';
import { createSecretStore } from './secrets.ts';
import { AgentService } from './modules/team/agent-service.ts';
import { SquadService } from './modules/team/squad-service.ts';
import { createTeamActions } from './modules/team/actions.ts';
import { registerMulticaTools } from './tools/register.ts';

export { Config } from './config.ts';
export const name = 'multica';
export const inject = ['tools'];

export function apply(ctx: Context, config: MulticaConfig): void {
  const lifecycle = createHostLifecycle(ctx, config);
  const database = new HostDatabase(openDatabase({ stateDir: lifecycle.stateDir }));
  const workspaces = new WorkspaceService(database, {
    defaultName: config.defaultWorkspaceName,
    issuePrefix: config.defaultIssuePrefix,
  });
  workspaces.initialize();
  const inbox = new InboxService(database);
  let runs: RunService;
  let supervisor: AgentSupervisor;
  const issues = new IssueService(database, workspaces, {
    notifications: inbox,
    stateDir: lifecycle.stateDir,
    dispatch: (input) => runs.dispatch(input),
    cancelRuns: async (workspaceId, issueId) => { await runs.cancelIssue(workspaceId, issueId); },
  });
  const inboxTriage = new InboxTriageService(database, inbox, issues);
  const catalogs = new CatalogService(database);
  const comments = new CommentService(database, workspaces, issues, inbox);
  const attachments = new AttachmentService(database, lifecycle.stateDir);
  const ownership = new HostOwnership(database);
  void ownership.register().catch((cause) => {
    console.error(`[multica] host registration failed: ${cause instanceof Error ? cause.message : String(cause)}`);
  });
  runs = new RunService(database, {
    workspaces,
    issues,
    inbox,
    comments,
    allowInPlace: config.allowInPlace,
    isolatedAutonomy: config.isolatedAutonomy,
    defaultWorkdir: () => {
      const service = ctx.get('workingDirectory') as unknown as { path?: unknown };
      return typeof service?.path === 'string' && service.path ? service.path : null;
    },
    interrupt: async (run) => supervisor.interrupt(run),
    steer: async (run, guidance) => supervisor.steer(run, guidance),
    ownerState: (run) => ownership.stateOf(run.ownerInstanceId),
  });
  const recovery = new RunRecoveryService(database, runs, undefined, ownership);
  ctx.effect(() => {
    // Picks up Runs whose Host died while this one keeps running.
    const timer = setInterval(() => {
      void ownership.heartbeat()
        .then(() => recovery.recoverAll({ startup: false }))
        .then(() => ownership.prune())
        .catch((cause) => console.error(`[multica] host heartbeat failed: ${cause instanceof Error ? cause.message : String(cause)}`));
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, 'multica: host heartbeat and abandoned run recovery');
  ctx.effect(() => {
    const pending = recovery.recoverAll().catch((cause) => {
      console.error(`[multica] run recovery failed: ${cause instanceof Error ? cause.message : String(cause)}`);
    });
    return async () => { await pending; };
  }, 'multica: run recovery');
  const registry = new ProviderRegistry({
    providerPaths: config.providerPaths,
    enabledProviders: config.enabledProviders,
    environment: process.env,
  });
  registry.register(new ClaudeAdapter(config.providerPaths.claude ?? 'claude'));
  registry.register(new CodexAdapter(config.providerPaths.codex ?? 'codex'));
  registry.register(new AntigravityAdapter(config.providerPaths.antigravity ?? 'agy', { stateDir: lifecycle.stateDir }));
  registry.register(new KimiAdapter(config.providerPaths.kimi ?? 'kimi', { baseEnv: process.env }));
  registry.register(new DshAdapter(config.providerPaths.dsh ?? 'dsh', { baseEnv: process.env, profileBundle: config.dshProfileBundle }));
  const runtimeService = new RuntimeService(database, registry, { defaultConcurrency: config.runtimeMaxConcurrentRuns });
  let probePending: Promise<unknown> = Promise.resolve();
  const probeRuntimes = () => {
    probePending = Promise.all(workspaces.repository().list().map((workspace) => runtimeService.scan(workspace.id))).catch((cause) => {
      console.error(`[multica] runtime probe failed: ${cause instanceof Error ? cause.message : String(cause)}`);
    });
    return probePending;
  };
  const workdirs = new WorkdirService(database, { stateDir: lifecycle.stateDir, allowInPlace: config.allowInPlace });
  const permissions = new RunPermissionService(database, runs, {
    allowInPlace: config.allowInPlace,
    isolatedAutonomy: config.isolatedAutonomy,
    confirm: async () => false,
  });
  const secrets = createSecretStore(ctx);
  const squadService = new SquadService(database);
  const agentService = new AgentService(database, {
    secrets,
    defaultConcurrency: config.agentMaxConcurrentRuns,
    cancelRuns: async (workspaceId, agentId) => {
      const active = runs.list(workspaceId, { agentId, limit: 200 }).filter((run) => ['queued', 'dispatched', 'running'].includes(run.status));
      for (const run of active) await runs.cancel(workspaceId, run.id);
      return active.length;
    },
  });
  const bridge = new AgentBridgeServer(lifecycle.stateDir, runs, new AgentBridgeService(database, {
    workspaces,
    issues,
    comments,
    runs,
  }));
  supervisor = new AgentSupervisor(database, runs, workdirs, permissions, {
    stateDir: lifecycle.stateDir,
    eventMaxBytes: config.runEventMaxBytes,
    runTimeoutMs: config.runTimeoutMs,
    terminateGraceMs: config.processTerminateGraceMs,
    cleanupConfirmMs: config.cleanupConfirmMs,
    captureFingerprint: captureProcessFingerprint,
    resolveAdapter: (runtimeId) => {
      const runtime = database.read((db) => db.prepare('SELECT provider FROM runtimes WHERE id=?').get(runtimeId) as { provider: ProviderId } | undefined);
      if (!runtime) throw new Error('Runtime not found');
      return registry.adapter(runtime.provider);
    },
    loadSecrets: (agentId) => secrets.loadAgentEnv(agentId),
    bridgeCliPath: fileURLToPath(new URL('./bridge-cli.js', import.meta.url)),
    bridge,
  });
  const pruneLogs = () => {
    const activeIds = new Set(runs.repository().active().map((run) => run.id));
    pruneRawLogs(lifecycle.stateDir, config.rawLogRetentionDays, activeIds);
  };
  const pruneEvents = async () => {
    pruneLogs();
    await database.write((db) => pruneOutbox(db)).catch((cause) => {
      console.error(`[multica] event retention failed: ${cause instanceof Error ? cause.message : String(cause)}`);
    });
  };
  ctx.effect(() => {
    void pruneEvents();
    const timer = setInterval(pruneEvents, 24 * 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, 'multica: raw log and event retention');
  const scheduler = new RunScheduler(runs, database, {
    globalMaxConcurrentRuns: config.globalMaxConcurrentRuns,
    ownerInstanceId: ownership.instanceId,
    onClaim: (run) => supervisor.execute(run),
    onError: (cause) => console.error(`[multica] scheduler error: ${cause instanceof Error ? cause.message : String(cause)}`),
  });
  const uiIntents = registerMulticaTools(ctx, {
    workspaces,
    issues,
    comments,
    inbox,
    runs,
    recovery,
    agents: agentService,
    runtimes: runtimeService,
    squads: squadService,
  });
  const routes = registerRoutes(ctx, createApiHandler({
    actions: {
      'events.pull': eventsPullAction(database, {
        eventBatchLimit: config.eventBatchLimit,
        pollMs: config.eventPollMs,
        hiddenPollMs: config.hiddenEventPollMs,
      }),
      'ui.heartbeat': uiIntents.action(),
      ...createWorkspaceActions(workspaces, { locale: config.locale }),
      ...createIssueActions(issues),
      ...createCatalogActions(catalogs),
      ...createDiscussionActions(comments, attachments),
      ...createInboxActions(inbox, workspaces, inboxTriage),
      ...createRunActions(runs, {
        ...config,
        recovery,
        workdirs: new WorkdirInventory(database, { stateDir: lifecycle.stateDir }),
        changes: new ChangeReader(database, { stateDir: lifecycle.stateDir, loadSecrets: (agentId) => secrets.loadAgentEnv(agentId) }),
      }),
      ...createChatActions(runs),
      ...createTeamActions(agentService, runtimeService, workspaces, squadService),
    },
    maxBodyBytes: 16 * 1024 * 1024,
    workspaceExists: (workspaceId) => database.read((db) => {
      const row = db.prepare('SELECT count(*) AS count FROM workspaces WHERE id=?').get(workspaceId) as { count: number };
      return row.count === 1;
    }),
  }));
  ctx.effect(() => {
    void probeRuntimes();
    const timer = setInterval(() => void probeRuntimes(), config.runtimeProbeIntervalMs);
    return () => clearInterval(timer);
  }, 'multica: runtime probes');
  const recoverInbox = () => inbox.recoverDue().catch((cause) => {
    console.error(`[multica] inbox snooze recovery failed: ${cause instanceof Error ? cause.message : String(cause)}`);
  });
  ctx.effect(() => {
    void recoverInbox();
    const timer = setInterval(() => void recoverInbox(), 30000);
    return () => clearInterval(timer);
  }, 'multica: inbox snooze recovery');
  scheduler.start();
  ctx.effect(() => async () => {
    const cleanup = async (label: string, work: () => Promise<unknown>) => {
      try { await work(); }
      catch (cause) { console.error(`[multica] ${label} failed during dispose: ${cause instanceof Error ? cause.message : String(cause)}`); }
    };
    await cleanup('scheduler claim shutdown', () => scheduler.stopClaiming());
    await cleanup('Run shutdown', () => supervisor.stopAll());
    await cleanup('bridge shutdown', () => bridge.stopAll());
    await cleanup('scheduler drain', () => scheduler.stop());
    await cleanup('runtime probe drain', () => probePending);
    await cleanup('route disposal', () => routes.dispose());
    await cleanup('host record removal', async () => ownership.unregister());
    await cleanup('database close', () => database.close());
  }, 'multica: routes, runs, and database cleanup');
  console.info(`[multica] plugin active; stateDir=${lifecycle.stateDir}`);
}

export default { name, inject, Config, apply };
