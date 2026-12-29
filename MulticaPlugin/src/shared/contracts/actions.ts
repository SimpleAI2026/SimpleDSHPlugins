import { z } from 'zod';
import { RUN_STATUSES } from '../domain/index.ts';
import type { RunEvent, TokenUsage } from '../runtime-protocol/index.ts';
import { idSchema, type Run } from './index.ts';

/**
 * Action contracts shared by the Host registration and the Client `HostCall`. Inputs are the schemas the
 * Host validates with; results are what the Client may rely on.
 */

/** `reuse` continues the previous worktree of the same Issue and Agent; `new` branches from the source again. */
export const workdirPolicySchema = z.enum(['reuse', 'new']);
export type WorkdirPolicy = z.infer<typeof workdirPolicySchema>;

export const runListInput = z.object({ issueId: idSchema.optional(), status: z.enum(RUN_STATUSES).optional(), active: z.boolean().optional(), agentId: idSchema.optional(), runtimeId: idSchema.optional(), limit: z.number().int().min(1).max(200).default(100) }).strict();
export const runGetInput = z.object({ id: idSchema }).strict();
export const runEventsInput = z.object({ runId: idSchema, afterSequence: z.number().int().nonnegative().default(0), limit: z.number().int().min(1).max(1000).default(500) }).strict();
export const runDispatchInput = z.object({ issueId: idSchema, assigneeType: z.enum(['agent', 'squad']), assigneeId: idSchema, prompt: z.string().min(1).max(65536).optional(), workdir: workdirPolicySchema.optional(), authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict();
/** `queuedOnly` withdraws a Run that has not started and leaves a started one running. */
export const runCancelInput = z.object({ id: idSchema, queuedOnly: z.boolean().optional() }).strict();
export const runRetryInput = z.object({ id: idSchema, fresh: z.boolean().default(false), workdir: workdirPolicySchema.optional(), authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict();
/** `queue` skips steering and always adds a follow-up Run. */
export const runSteerInput = z.object({ id: idSchema, guidance: z.string().min(1).max(65536), mode: z.enum(['steer', 'queue']).optional(), authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict();

/** A Run as returned to the Client. Optional members are absent from some queries or older Hosts. */
export interface RunDto extends Run {
  triggerType: string;
  workdirPath: string;
  branch: string | null;
  permissionMode: string;
  continuity: 'new' | 'resumed' | 'fresh-fallback' | null;
  output: string | null;
  error: string | null;
  usage: Record<string, TokenUsage>;
  revision: number;
  startedAt: string | null;
  model?: string | null;
  reasoningEffort?: string | null;
  effectiveModel?: string | null;
  effectiveReasoningEffort?: string | null;
  issueIdentifier?: string | null;
  prompt?: string;
  activity?: string;
  changes?: { files: number; additions: number; deletions: number };
  workdirMode?: 'worktree' | 'in_place';
  /** Why a queued Run has not started yet, when the Host can tell. */
  queueReason?: 'waiting_previous' | 'workdir_busy' | 'cleanup_unconfirmed' | null;
}

export const runChangesInput = z.object({ runId: idSchema }).strict();
export const runChangesFileInput = z.object({ runId: idSchema, path: z.string().min(1).max(4096) }).strict();

export const reviewNoteSchema = z.object({
  path: z.string().min(1).max(4096),
  line: z.number().int().positive(),
  side: z.enum(['old', 'new']),
  quote: z.string().max(500),
  body: z.string().trim().min(1).max(4000),
}).strict();
export type ReviewNote = z.infer<typeof reviewNoteSchema>;

export const REVIEW_TEXT_LIMIT = 48000;

export const requestChangesInput = z.object({
  issueId: idSchema,
  sourceRunId: idSchema,
  feedback: z.string().max(16000).default(''),
  notes: z.array(reviewNoteSchema).max(100).default([]),
  authorized: z.boolean().optional(),
  inPlaceAuthorized: z.boolean().optional(),
}).strict()
  .refine((value) => value.feedback.trim().length > 0 || value.notes.length > 0, { message: 'Feedback or at least one line note is required', path: ['feedback'] })
  .refine((value) => value.feedback.length + value.notes.reduce((sum, note) => sum + note.path.length + note.quote.length + note.body.length, 0) <= REVIEW_TEXT_LIMIT, { message: 'The review is too long', path: ['notes'] });

export type RequestChangesResult =
  /** `continuity: new` means the original session could not be continued. */
  | { status: 'queued'; runId: string; continuity: 'resumed' | 'new' }
  | { status: 'blocked'; reason: string };

export interface WorkdirChangeSummary {
  filesChanged: number;
  additions: number;
  deletions: number;
  untrackedFiles: number;
}

export interface ChangedFile {
  path: string;
  oldPath?: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'type_changed';
  /** Null when Git cannot count lines, or the file is too large to count. */
  additions: number | null;
  deletions: number | null;
  binary: boolean;
}

/** Cumulative changes of a Run's worktree against the commit its lineage started from. */
export type RunChanges =
  | {
    available: true;
    baseCommit: string;
    branch: string | null;
    path: string;
    files: ChangedFile[];
    omittedFiles: number;
    /** Git's own output was cut off, so the list may be incomplete. */
    incomplete: boolean;
    totals: { files: number; additions: number; deletions: number };
  }
  | { available: false; reason: 'in_place' | 'not_prepared' | 'workdir_missing'; summary: WorkdirChangeSummary | null };

export interface RunFileDiff {
  path: string;
  /** Unified diff of one file; empty for content that is not shown. */
  diff: string;
  truncated: boolean;
  binary: boolean;
  note?: 'symlink' | 'not_a_file';
}

/** Wakes the Issue's assignee for a comment that could not do so without confirmation. */
export const issueWakeInput = z.object({ issueId: idSchema, commentId: idSchema, authorized: z.boolean().optional(), inPlaceAuthorized: z.boolean().optional() }).strict();

export const workdirListInput = z.object({}).strict();
export const workdirRemoveInput = z.object({ path: z.string().min(1).max(4096), confirm: z.literal(true), discardChanges: z.boolean().optional() }).strict();

/** `unknown` means uncommitted work cannot be ruled out. */
export type WorkdirState = 'clean' | 'dirty' | 'unknown';

export interface ManagedWorkdir {
  path: string;
  branch: string | null;
  issueIdentifier: string | null;
  issueTitle: string | null;
  agentName: string | null;
  lastUsedAt: string;
  state: WorkdirState;
  /** Null when it could not be measured in time. */
  sizeBytes: number | null;
  /** Queued or running Runs that use this directory. */
  inUseBy: string[];
}

export interface RunOutcomeDto {
  status: 'queued' | 'coalesced' | 'blocked' | 'unavailable' | string;
  runId?: string;
  reason?: string;
}

export interface RunSteerResult {
  accepted: boolean;
  receipt?: string;
  runId?: string;
  queuedRunId?: string;
  reason?: string;
  permissionRequired?: string;
}

export interface MulticaActions {
  'run.list': { input: z.input<typeof runListInput>; result: RunDto[] };
  'run.get': { input: z.input<typeof runGetInput>; result: RunDto | null };
  'run.events': { input: z.input<typeof runEventsInput>; result: RunEvent[] };
  'run.dispatch': { input: z.input<typeof runDispatchInput>; result: RunOutcomeDto };
  'run.cancel': { input: z.input<typeof runCancelInput>; result: { run: RunDto; unchanged: boolean } };
  'run.retry': { input: z.input<typeof runRetryInput>; result: RunDto };
  'run.steer': { input: z.input<typeof runSteerInput>; result: RunSteerResult };
  'issue.requestChanges': { input: z.input<typeof requestChangesInput>; result: RequestChangesResult };
  'issue.wake': { input: z.input<typeof issueWakeInput>; result: RunOutcomeDto };
  'workdir.list': { input: z.input<typeof workdirListInput>; result: { items: ManagedWorkdir[] } };
  'workdir.remove': { input: z.input<typeof workdirRemoveInput>; result: { removed: true } };
  'run.changes': { input: z.input<typeof runChangesInput>; result: RunChanges };
  'run.changes.file': { input: z.input<typeof runChangesFileInput>; result: RunFileDiff };
}

export type MulticaActionName = keyof MulticaActions;
