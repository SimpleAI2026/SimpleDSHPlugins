import type { ModelCatalogResult, ProviderCapabilities, ProviderEvent, ProviderId, ProviderResult } from '../../../shared/runtime-protocol/index.ts';
import type { ProcessCleanupResult } from '../process-tree.ts';
import type { RawLog } from '../stream.ts';

export interface ProviderExecutionInput {
  runId: string;
  issueId: string | null;
  prompt: string;
  instructions: string;
  model: string | null;
  reasoningEffort?: string | null;
  customArgs: string[];
  executablePath?: string;
  cwd: string;
  env: Record<string, string>;
  secretValues?: string[];
  sessionId: string | null;
  permissionMode: string;
  signal: AbortSignal;
  rawLog: RawLog;
  maxLineBytes: number;
  terminateGraceMs?: number;
  cleanupConfirmMs?: number;
}

export interface ProviderExecution {
  readonly pid: number | null;
  readonly processStartedAt: string | null;
  readonly ready?: Promise<void>;
  events: AsyncIterable<ProviderEvent>;
  result: Promise<ProviderResult>;
  steer(guidance: string): Promise<{ accepted: boolean; receipt?: string }>;
  interrupt(): Promise<{ accepted: boolean; receipt?: string }>;
  stop(): Promise<ProcessCleanupResult>;
}

export interface ProviderProbeDetails {
  status?: 'online' | 'offline' | 'unavailable';
  version: string;
  capabilities: ProviderCapabilities;
  models: string[];
  modelError?: string;
  profileVerdict?: string;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  execute(input: ProviderExecutionInput): Promise<ProviderExecution>;
  probe?(executable: string, options?: { baseEnv?: NodeJS.ProcessEnv; signal?: AbortSignal }): Promise<ProviderProbeDetails>;
  models?(options?: { executablePath?: string; signal?: AbortSignal; baseEnv?: NodeJS.ProcessEnv }): Promise<ModelCatalogResult>;
}
