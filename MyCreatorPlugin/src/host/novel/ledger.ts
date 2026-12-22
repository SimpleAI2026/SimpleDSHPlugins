/**
 * 运行账本：`.novel/runs/<runId>/run.json` 是运行状态的磁盘权威。
 * 每次状态变化立即原子写盘；进程重启后从磁盘恢复。
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NovelError } from './errors.ts';
import {
  NOVEL_STAGE_ORDER,
  RUN_ACTIONS,
  RUN_STATUSES,
  STAGE_STATUSES,
  type NovelRunAction,
  type NovelRunStatus,
  type NovelStageId,
  type NovelStageStatus,
} from './schema.ts';
import { writeNovelFile } from './store.ts';

export interface NovelStageRecord {
  status: NovelStageStatus;
  startedAt?: string;
  endedAt?: string;
  error?: string;
  code?: string;
  summary?: string;
  [key: string]: unknown;
}

export interface NovelRunError {
  code: string;
  message: string;
  details?: unknown;
  stage?: NovelStageId;
}

export interface NovelRunRecord {
  schema_version: 1;
  runId: string;
  action: NovelRunAction;
  chapter: number;
  instruction: string;
  status: NovelRunStatus;
  currentStage: NovelStageId;
  sessionId: string;
  stateRevisionAtStart: number;
  quickRequest?: { id: string; templateId: string; templateVersion: number; instruction: string };
  acceptedArtifact?: 'draft.md' | 'revision.md';
  waivers?: unknown[];
  startedAt: string;
  updatedAt: string;
  stages: Record<NovelStageId, NovelStageRecord>;
  artifacts: string[];
  error?: NovelRunError;
  outlinePath?: string;
  acceptedHashes?: Record<string, string>;
  reviewSummary?: Record<string, unknown>;
  commitId?: string;
  history?: Array<{ at: string; event: string; detail?: string }>;
  [key: string]: unknown;
}

export const STAGE_LABELS: Record<NovelStageId, string> = {
  brief: '细纲',
  context_pack: '上下文包',
  draft: '起草',
  checks: '确定性检查',
  review: '带证据审稿',
  commit: '状态提交',
  projection: '投影',
};

export function isSafeRunId(runId: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(runId) && !runId.includes('..');
}

export function newRunId(now = new Date()): string {
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  return `r-${stamp}-${randomBytes(3).toString('hex')}`;
}

export function runDirectory(rootDir: string, runId: string): string {
  if (!isSafeRunId(runId)) throw new NovelError('novel_run_id_invalid', `非法 runId：${runId}`);
  return join(rootDir, '.novel', 'runs', runId);
}

export function runFile(rootDir: string, runId: string): string {
  return join(runDirectory(rootDir, runId), 'run.json');
}

export function stageRecord(status: NovelStageStatus = 'pending'): NovelStageRecord {
  return { status };
}

export function createRun(input: {
  runId?: string;
  action: NovelRunAction;
  chapter: number;
  instruction?: string;
  sessionId: string;
  stateRevisionAtStart: number;
  now?: Date;
}): NovelRunRecord {
  const at = (input.now || new Date()).toISOString();
  const stages = Object.fromEntries(NOVEL_STAGE_ORDER.map((stage) => [stage, stageRecord()])) as Record<NovelStageId, NovelStageRecord>;
  return {
    schema_version: 1,
    runId: input.runId || newRunId(input.now),
    action: input.action,
    chapter: input.chapter,
    instruction: input.instruction || '',
    status: 'queued',
    currentStage: 'brief',
    sessionId: input.sessionId,
    stateRevisionAtStart: input.stateRevisionAtStart,
    startedAt: at,
    updatedAt: at,
    stages,
    artifacts: [],
    history: [{ at, event: 'created' }],
  };
}

export function validateRunRecord(value: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, errors: ['run.json 必须是对象'] };
  const record = value as Record<string, any>;
  if (record.schema_version !== 1) errors.push('run.schema_version 必须为 1');
  if (typeof record.runId !== 'string' || !isSafeRunId(record.runId)) errors.push('run.runId 非法');
  if (!RUN_ACTIONS.includes(record.action)) errors.push('run.action 非法');
  if (!Number.isInteger(record.chapter) || record.chapter < 1) errors.push('run.chapter 必须为正整数');
  if (!RUN_STATUSES.includes(record.status)) errors.push('run.status 非法');
  if (!NOVEL_STAGE_ORDER.includes(record.currentStage)) errors.push('run.currentStage 非法');
  if (typeof record.sessionId !== 'string') errors.push('run.sessionId 必须是字符串');
  if (!Number.isInteger(record.stateRevisionAtStart) || record.stateRevisionAtStart < 0) errors.push('run.stateRevisionAtStart 必须是非负整数');
  if (record.quickRequest !== undefined && (!record.quickRequest || record.action !== 'write_next'
    || typeof record.quickRequest.templateId !== 'string' || typeof record.quickRequest.instruction !== 'string'
    || !Number.isSafeInteger(record.quickRequest.templateVersion) || record.quickRequest.templateVersion < 1
    || typeof record.quickRequest.id !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/u.test(record.quickRequest.id))) {
    errors.push('run.quickRequest 非法');
  }
  if (typeof record.stages !== 'object' || record.stages === null) errors.push('run.stages 必须是对象');
  else {
    for (const stage of NOVEL_STAGE_ORDER) {
      const item = record.stages[stage];
      if (!item || !STAGE_STATUSES.includes(item.status)) errors.push(`run.stages.${stage}.status 非法`);
    }
  }
  if (!Array.isArray(record.artifacts)) errors.push('run.artifacts 必须是数组');
  return { ok: errors.length === 0, errors };
}

export function readRun(rootDir: string, runId: string): NovelRunRecord {
  const file = runFile(rootDir, runId);
  if (!existsSync(file)) throw new NovelError('novel_run_not_found', `未找到运行 ${runId}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new NovelError('novel_run_invalid', `run.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
  const validation = validateRunRecord(parsed);
  if (!validation.ok) throw new NovelError('novel_run_invalid', `run.json 校验失败：${validation.errors.slice(0, 5).join('；')}`);
  return parsed as NovelRunRecord;
}

export function listRunIds(rootDir: string): string[] {
  const dir = join(rootDir, '.novel', 'runs');
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && isSafeRunId(entry.name))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

export function listRuns(rootDir: string): NovelRunRecord[] {
  const out: NovelRunRecord[] = [];
  for (const runId of listRunIds(rootDir)) {
    try {
      out.push(readRun(rootDir, runId));
    } catch {
      /* 损坏的旧运行不阻塞工作台；状态查询里由调用方按需报告 */
    }
  }
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || b.runId.localeCompare(a.runId));
}

export function writeRun(rootDir: string, run: NovelRunRecord, now = new Date()): NovelRunRecord {
  run.updatedAt = now.toISOString();
  writeNovelFile(rootDir, `.novel/runs/${run.runId}/run.json`, `${JSON.stringify(run, null, 2)}\n`);
  return run;
}

export function touchRun(rootDir: string, run: NovelRunRecord, event: string, detail?: string): NovelRunRecord {
  const at = new Date().toISOString();
  run.updatedAt = at;
  run.history = [...(run.history || []), { at, event, ...(detail ? { detail } : {}) }].slice(-80);
  return writeRun(rootDir, run);
}

export function addArtifact(run: NovelRunRecord, name: string): void {
  if (!run.artifacts.includes(name)) run.artifacts.push(name);
}

export function markStage(
  run: NovelRunRecord,
  stage: NovelStageId,
  status: NovelStageStatus,
  patch: Partial<NovelStageRecord> = {},
): void {
  const current = run.stages[stage] || { status: 'pending' };
  run.stages[stage] = {
    ...current,
    ...patch,
    status,
    ...(status === 'running' ? { startedAt: patch.startedAt || new Date().toISOString(), endedAt: undefined } : {}),
    ...(status === 'failed' || status === 'succeeded' || status === 'skipped' ? { endedAt: patch.endedAt || new Date().toISOString() } : {}),
  };
}

export function summarizeRun(run: NovelRunRecord): Record<string, unknown> {
  return {
    runId: run.runId,
    action: run.action,
    chapter: run.chapter,
    status: run.status,
    currentStage: run.currentStage,
    sessionId: run.sessionId,
    stateRevisionAtStart: run.stateRevisionAtStart,
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
    artifacts: [...run.artifacts],
    error: run.error,
    outlinePath: run.outlinePath,
    acceptedArtifact: run.acceptedArtifact,
    reviewSummary: run.reviewSummary,
    commitId: run.commitId,
    stages: run.stages,
  };
}

export function resetStage(run: NovelRunRecord, stage: NovelStageId): void {
  run.stages[stage] = { status: 'pending' };
}

export function resetStagesFrom(run: NovelRunRecord, fromStage: NovelStageId): void {
  const index = NOVEL_STAGE_ORDER.indexOf(fromStage);
  NOVEL_STAGE_ORDER.forEach((stage, i) => {
    if (i >= index) {
      run.stages[stage] = { status: 'pending' };
    }
  });
}

export function firstIncompleteStage(run: NovelRunRecord): NovelStageId | null {
  for (const stage of NOVEL_STAGE_ORDER) {
    const status = run.stages[stage]?.status;
    if (status !== 'succeeded' && status !== 'skipped') return stage;
  }
  return null;
}
