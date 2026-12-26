import { homedir } from 'node:os';
import path from 'node:path';
import Schema from '@deepseek-ai/schemastery';
import { providerIdSchema, type ProviderId } from '../shared/runtime-protocol/index.ts';

export interface MulticaConfig {
  stateDir: string;
  defaultWorkspaceName: string;
  defaultIssuePrefix: string;
  enabledProviders: ProviderId[];
  providerPaths: Partial<Record<ProviderId, string>>;
  dshProfileBundle: string;
  globalMaxConcurrentRuns: number;
  runtimeMaxConcurrentRuns: number;
  agentMaxConcurrentRuns: number;
  allowInPlace: boolean;
  isolatedAutonomy: boolean;
  eventPollMs: number;
  hiddenEventPollMs: number;
  runtimeProbeIntervalMs: number;
  runTimeoutMs: number;
  processTerminateGraceMs: number;
  cleanupConfirmMs: number;
  eventBatchLimit: number;
  runEventMaxBytes: number;
  rawLogRetentionDays: number;
  locale: 'followDSH' | 'zh-CN' | 'en';
}

export const DEFAULT_CONFIG: MulticaConfig = {
  stateDir: '',
  defaultWorkspaceName: 'default',
  defaultIssuePrefix: 'MUL',
  enabledProviders: ['claude', 'codex', 'antigravity', 'kimi', 'dsh'],
  providerPaths: {},
  dshProfileBundle: '',
  globalMaxConcurrentRuns: 6,
  runtimeMaxConcurrentRuns: 3,
  agentMaxConcurrentRuns: 2,
  allowInPlace: false,
  isolatedAutonomy: false,
  eventPollMs: 1000,
  hiddenEventPollMs: 5000,
  runtimeProbeIntervalMs: 120000,
  runTimeoutMs: 0,
  processTerminateGraceMs: 2000,
  cleanupConfirmMs: 10000,
  eventBatchLimit: 200,
  runEventMaxBytes: 262144,
  rawLogRetentionDays: 30,
  locale: 'followDSH',
};

export const Config: Schema<MulticaConfig> = Schema.object({
  stateDir: Schema.string().default(''),
  defaultWorkspaceName: Schema.string().default('default'),
  defaultIssuePrefix: Schema.string().default('MUL'),
  enabledProviders: Schema.array(Schema.union(['claude', 'codex', 'antigravity', 'kimi', 'dsh'])).default(DEFAULT_CONFIG.enabledProviders),
  providerPaths: Schema.dict(Schema.string()).default({}),
  dshProfileBundle: Schema.string().max(512).default(''),
  globalMaxConcurrentRuns: Schema.number().min(1).default(6),
  runtimeMaxConcurrentRuns: Schema.number().min(1).default(3),
  agentMaxConcurrentRuns: Schema.number().min(1).default(2),
  allowInPlace: Schema.boolean().default(false),
  isolatedAutonomy: Schema.boolean().default(false),
  eventPollMs: Schema.number().min(250).default(1000),
  hiddenEventPollMs: Schema.number().min(250).default(5000),
  runtimeProbeIntervalMs: Schema.number().min(1000).default(120000),
  runTimeoutMs: Schema.number().min(0).default(0),
  processTerminateGraceMs: Schema.number().min(100).default(2000),
  cleanupConfirmMs: Schema.number().min(100).default(10000),
  eventBatchLimit: Schema.number().min(1).max(1000).default(200),
  runEventMaxBytes: Schema.number().min(1024).default(262144),
  rawLogRetentionDays: Schema.number().min(0).default(30),
  locale: Schema.union(['followDSH', 'zh-CN', 'en']).default('followDSH'),
});

function assertFiniteInteger(value: number, field: string, minimum: number): void {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < minimum) throw new Error(`Invalid Multica config: ${field} must be an integer >= ${minimum}`);
}

export function assertValidConfig(config: MulticaConfig): void {
  if (!config.defaultWorkspaceName.trim()) throw new Error('Invalid Multica config: defaultWorkspaceName is empty');
  if (!/^[A-Z][A-Z0-9]*$/.test(config.defaultIssuePrefix)) throw new Error('Invalid Multica config: defaultIssuePrefix must be uppercase');
  const providers = new Set(config.enabledProviders);
  if (providers.size !== config.enabledProviders.length) throw new Error('Invalid Multica config: enabledProviders contains duplicates');
  for (const provider of config.enabledProviders) if (!providerIdSchema.safeParse(provider).success) throw new Error(`Invalid Multica config: unsupported provider ${provider}`);
  for (const [provider, executable] of Object.entries(config.providerPaths)) {
    if (!providerIdSchema.safeParse(provider).success || !executable || !path.isAbsolute(executable)) throw new Error(`Invalid Multica config: providerPaths.${provider} must be an absolute executable path`);
  }
  if (config.dshProfileBundle && (/[\r\n\0]/.test(config.dshProfileBundle) || config.dshProfileBundle.trim().startsWith('-') || config.dshProfileBundle.length > 512)) {
    throw new Error('Invalid Multica config: dshProfileBundle is not a safe bundle source');
  }
  assertFiniteInteger(config.globalMaxConcurrentRuns, 'globalMaxConcurrentRuns', 1);
  assertFiniteInteger(config.runtimeMaxConcurrentRuns, 'runtimeMaxConcurrentRuns', 1);
  assertFiniteInteger(config.agentMaxConcurrentRuns, 'agentMaxConcurrentRuns', 1);
  assertFiniteInteger(config.eventPollMs, 'eventPollMs', 250);
  assertFiniteInteger(config.hiddenEventPollMs, 'hiddenEventPollMs', config.eventPollMs);
  assertFiniteInteger(config.runtimeProbeIntervalMs, 'runtimeProbeIntervalMs', 1000);
  assertFiniteInteger(config.runTimeoutMs, 'runTimeoutMs', 0);
  assertFiniteInteger(config.processTerminateGraceMs, 'processTerminateGraceMs', 100);
  assertFiniteInteger(config.cleanupConfirmMs, 'cleanupConfirmMs', config.processTerminateGraceMs);
  assertFiniteInteger(config.eventBatchLimit, 'eventBatchLimit', 1);
  if (config.eventBatchLimit > 1000) throw new Error('Invalid Multica config: eventBatchLimit must be <= 1000');
  assertFiniteInteger(config.runEventMaxBytes, 'runEventMaxBytes', 1024);
  assertFiniteInteger(config.rawLogRetentionDays, 'rawLogRetentionDays', 0);
}

export function resolveStateDir(config: MulticaConfig, environment: NodeJS.ProcessEnv = process.env): string {
  if (config.stateDir.trim()) return path.resolve(config.stateDir.trim());
  const home = environment.DSH_HOME?.trim() || path.join(homedir(), '.dsh');
  return path.resolve(home, 'plugins', 'dsh-multica-plugin');
}
