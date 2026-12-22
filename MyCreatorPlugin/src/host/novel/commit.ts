/**
 * 事务化状态提交：CAS（expected_state_revision）+ 类型化 delta + 原子顺序写入
 * 「正文 → 追踪/state.json → .novel/commits/<commitId>.json」+ 失败回滚 + 同 runId 幂等。
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { dirname, join } from 'node:path';
import { NovelError } from './errors.ts';
import { runDeterministicChecks, type CheckReport } from './checks.ts';
import { readRun, type NovelRunRecord } from './ledger.ts';
import {
  assessFindings,
  parseJsonLoose,
  validateDeltaFromValue,
  validateRevisionNotes,
  validateReview,
  validateWaivers,
  type RevisionNotes,
  type VerifiedReview,
  type Waiver,
} from './review.ts';
import type { NovelDelta, NovelState, Foreshadow } from './schema.ts';
import {
  contentHash,
  findBodyChapter,
  normalizeText,
  readJsonIfExists,
  readNovelState,
  resolveNovelPath,
  shortHash,
  stateFile,
  targetChapterPath,
  writeAtomic,
  writeNovelFile,
} from './store.ts';

export interface CommitRecord {
  schema_version: 1;
  commitId: string;
  runId: string;
  chapter: number;
  committedAt: string;
  previousRevision: number;
  newRevision: number;
  chapterPath: string;
  acceptedArtifact: 'draft.md' | 'revision.md';
  draftHash: string;
  contentHash: string;
  delta: NovelDelta;
  waivers: Waiver[];
  findingsSummary: Record<string, unknown>;
  retconOfChapter?: number;
  [key: string]: unknown;
}

export interface CommitNovelInput {
  rootDir: string;
  runId: string;
  expectedStateRevision: number;
  acceptedArtifact?: 'draft.md' | 'revision.md';
  waivers?: unknown;
  delta?: unknown;
  retconOfChapter?: number;
  now?: string;
  /** 仅测试使用的故障注入点：模拟写到一半失败以验证回滚。 */
  faultAt?: 'chapter' | 'state' | 'commit';
}

export interface CommitNovelResult {
  idempotent: boolean;
  record: CommitRecord;
  state: NovelState;
  run: NovelRunRecord;
  checks: CheckReport;
  chapterPath: string;
  chapterText: string;
}

export function listCommitRecords(rootDir: string): CommitRecord[] {
  const dir = join(rootDir, '.novel', 'commits');
  if (!existsSync(dir)) return [];
  const out: CommitRecord[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(dir, name), 'utf8')) as CommitRecord;
      if (parsed && typeof parsed.runId === 'string') out.push(parsed);
    } catch {
      /* 忽略损坏记录（属于未完成临时文件或异常手工文件） */
    }
  }
  return out.sort((a, b) => String(a.committedAt).localeCompare(String(b.committedAt)));
}

export function findCommitByRun(rootDir: string, runId: string): CommitRecord | null {
  return listCommitRecords(rootDir).find((record) => record.runId === runId) || null;
}

function validateCharacterChanges(value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'object' || item === null) continue;
    const changes = (item as any).changes;
    if (typeof changes !== 'object' || changes === null) continue;
    for (const field of ['identity', 'location', 'goal', 'state', 'abilities_resources']) {
      if (changes[field] !== undefined && typeof changes[field] !== 'string') {
        throw new NovelError('novel_delta_invalid', `character_changes[${index}].changes.${field} 必须是字符串`);
      }
    }
    if (changes.relationships !== undefined) {
      if (typeof changes.relationships !== 'object' || changes.relationships === null || Array.isArray(changes.relationships)
        || !Object.values(changes.relationships).every((v) => typeof v === 'string')) {
        throw new NovelError('novel_delta_invalid', `character_changes[${index}].changes.relationships 必须是字符串映射`);
      }
    }
    for (const field of ['knowledge', 'open_threads']) {
      if (changes[field] !== undefined) {
        if (!Array.isArray(changes[field]) || !(changes[field] as unknown[]).every((v) => typeof v === 'string')) {
          throw new NovelError('novel_delta_invalid', `character_changes[${index}].changes.${field} 必须是字符串数组`);
        }
      }
    }
  }
}

/**
 * 合并类型化 delta。这里做字段级校验（校验失败抛 NovelError），
 * 成功后返回新 state，不改传入对象。
 */
export function mergeDeltaIntoState(
  state: NovelState,
  delta: NovelDelta,
  chapter: number,
  hash: string,
  newRevision: number,
  options: { retconOfChapter?: number } = {},
): NovelState {
  const next = JSON.parse(JSON.stringify(state)) as NovelState;
  if (typeof delta.chapter_summary !== 'string' || !delta.chapter_summary.trim()) {
    throw new NovelError('novel_delta_invalid', 'delta.chapter_summary 不能为空');
  }
  validateCharacterChanges(delta.character_changes);
  for (const [index, change] of (delta.character_changes || []).entries()) {
    if (typeof change.name !== 'string' || !change.name.trim()) {
      throw new NovelError('novel_delta_invalid', `character_changes[${index}].name 必须是非空字符串`);
    }
    const previous = next.character_snapshots[change.name] || { as_of_chapter: chapter };
    const merged: Record<string, any> = { ...previous };
    for (const field of ['identity', 'location', 'goal', 'state', 'abilities_resources']) {
      if (change.changes[field] !== undefined) merged[field] = change.changes[field];
    }
    if (change.changes.relationships !== undefined) merged.relationships = { ...(previous.relationships || {}), ...(change.changes.relationships as Record<string, string>) };
    if (change.changes.knowledge !== undefined) merged.knowledge = change.changes.knowledge;
    if (change.changes.open_threads !== undefined) merged.open_threads = change.changes.open_threads;
    merged.as_of_chapter = chapter;
    next.character_snapshots[change.name] = merged as NovelState['character_snapshots'][string];
  }

  for (const [index, change] of (delta.foreshadow_changes || []).entries()) {
    if (typeof change.id !== 'string' || !change.id.trim()) {
      throw new NovelError('novel_delta_invalid', `foreshadow_changes[${index}].id 必须是非空字符串`);
    }
    const existingIndex = next.foreshadows.findIndex((item) => item.id === change.id);
    const patch: Record<string, any> = { ...change };
    delete patch.action;
    if (patch.status !== undefined && !['open', 'progressing', 'deferred', 'resolved', 'superseded'].includes(patch.status)) {
      throw new NovelError('novel_delta_invalid', `foreshadow_changes[${index}].status 非法`);
    }
    if (change.action === 'upsert') {
      if (existingIndex >= 0) {
        next.foreshadows[existingIndex] = { ...next.foreshadows[existingIndex], ...patch } as Foreshadow;
      } else {
        if (typeof patch.title !== 'string' || !patch.title.trim()) {
          throw new NovelError('novel_delta_invalid', `foreshadow_changes[${index}] 新建伏笔必须提供 title`);
        }
        next.foreshadows.push({
          id: change.id,
          title: patch.title,
          status: patch.status || 'open',
          ...patch,
        } as Foreshadow);
      }
      continue;
    }
    if (existingIndex < 0) {
      throw new NovelError('novel_delta_invalid', `foreshadow_changes[${index}] 引用了不存在的伏笔 ${change.id}`);
    }
    const found = next.foreshadows[existingIndex]!;
    if (change.action === 'advance') {
      next.foreshadows[existingIndex] = { ...found, ...patch, status: patch.status || 'progressing' } as Foreshadow;
    } else if (change.action === 'resolve') {
      next.foreshadows[existingIndex] = { ...found, ...patch, status: 'resolved', resolved_chapter: chapter } as Foreshadow;
    } else if (change.action === 'abandon') {
      next.foreshadows[existingIndex] = { ...found, ...patch, status: 'superseded' } as Foreshadow;
    }
  }

  const retcon = options.retconOfChapter !== undefined;
  if (retcon) {
    next.timeline_events = next.timeline_events.filter((event) => event.chapter !== chapter);
  }
  for (const [index, event] of (delta.timeline_events || []).entries()) {
    if (typeof event.id !== 'string' || !event.id.trim()) {
      throw new NovelError('novel_delta_invalid', `timeline_events[${index}].id 必须是非空字符串`);
    }
    if (event.chapter !== undefined && !Number.isInteger(event.chapter)) {
      throw new NovelError('novel_delta_invalid', `timeline_events[${index}].chapter 必须是整数`);
    }
    if (event.chapter !== undefined && event.chapter !== chapter) {
      throw new NovelError('novel_delta_invalid', `timeline_events[${index}].chapter 必须等于目标章 ${chapter}`);
    }
    const normalizedEvent = {
      ...event,
      chapter,
      reader_knowledge: typeof event.reader_knowledge === 'string' ? event.reader_knowledge : '',
    };
    const existingIndex = next.timeline_events.findIndex((item) => item.id === event.id);
    if (existingIndex >= 0) next.timeline_events[existingIndex] = normalizedEvent;
    else next.timeline_events.push(normalizedEvent);
  }

  for (const constraint of delta.constraints || []) {
    if (typeof constraint !== 'string') {
      throw new NovelError('novel_delta_invalid', 'delta.constraints 必须是字符串数组');
    }
    if (constraint.trim() && !next.constraints.includes(constraint)) next.constraints.push(constraint);
  }
  next.next_chapter_commitments = [...(delta.next_chapter_commitments || [])];

  next.chapter_summaries = next.chapter_summaries.filter((item) => item.chapter !== chapter);
  next.chapter_summaries.push({
    chapter,
    summary: delta.chapter_summary,
    content_hash: hash,
    state_revision: newRevision,
  });
  next.chapter_summaries.sort((a, b) => a.chapter - b.chapter);
  next.state_revision = newRevision;
  next.last_chapter = Math.max(next.last_chapter, chapter);
  return next;
}

/** review.ts 里的 delta 校验（与 schema.validateDelta 等价），集中导出便于提交前验证。 */
function validateDeltaStrict(value: unknown): NovelDelta {
  const result = validateDeltaFromValue(value);
  if (!result.ok) throw new NovelError('novel_delta_invalid', `delta.json 校验失败：${result.errors.slice(0, 6).join('；')}`, result.errors);
  return value as NovelDelta;
}

function readRunArtifact(rootDir: string, runId: string, name: string): string {
  const file = join(rootDir, '.novel', 'runs', runId, name);
  if (!existsSync(file)) throw new NovelError('novel_artifact_missing', `运行 ${runId} 缺少产物 ${name}`);
  return readFileSync(file, 'utf8');
}

function readOptionalRunArtifact(rootDir: string, runId: string, name: string): string | null {
  const file = join(rootDir, '.novel', 'runs', runId, name);
  if (!existsSync(file)) return null;
  return readFileSync(file, 'utf8');
}

export function parseVerifiedReview(text: string): VerifiedReview {
  const parsed = parseJsonLoose(text);
  if (!parsed.ok) throw new NovelError('novel_review_invalid', `review-verified.json 不是合法 JSON：${parsed.error}`);
  const value = parsed.value;
  if (!value || typeof value !== 'object' || !Array.isArray(value.findings)) {
    throw new NovelError('novel_review_invalid', 'review-verified.json 缺少 findings');
  }
  return value as VerifiedReview;
}

export function commitNovelState(input: CommitNovelInput): CommitNovelResult {
  const { rootDir, runId } = input;
  const run = readRun(rootDir, runId);
  const state = readNovelState(rootDir);

  // 幂等：同一 runId 已有提交记录，直接返回既有记录（不重复应用 delta、不重复递增 revision）。
  const existing = findCommitByRun(rootDir, runId);
  if (existing) {
    const record = existing;
    const draftText = readRunArtifact(rootDir, runId, 'draft.md');
    return {
      idempotent: true,
      record,
      state,
      run,
      checks: runDeterministicChecks({
        rootDir,
        text: draftText,
        chapter: run.chapter,
        runId,
        state,
        target: record.acceptedArtifact,
      }),
      chapterPath: record.chapterPath,
      chapterText: (() => {
        try {
          return readFileSync(resolveNovelPath(rootDir, record.chapterPath), 'utf8');
        } catch {
          return '';
        }
      })(),
    };
  }

  if (run.status !== 'awaiting_commit') {
    throw new NovelError('novel_run_not_awaiting_commit', `运行当前状态为 ${run.status}，不在等待作者裁决（awaiting_commit）`);
  }
  if (run.action === 'review_chapter') {
    throw new NovelError('novel_commit_not_applicable', '审校当前章节的运行不产生状态提交');
  }
  const expected = input.expectedStateRevision;
  if (!Number.isInteger(expected) || (expected as number) < 0) {
    throw new NovelError('novel_expected_revision_required', 'expectedStateRevision 必须是非负整数');
  }
  if (expected !== state.state_revision || run.stateRevisionAtStart !== state.state_revision) {
    throw new NovelError('state_revision_conflict', `状态版本冲突：提交期望 rev ${expected}，运行起始 rev ${run.stateRevisionAtStart}，当前 rev ${state.state_revision}`, {
      expected,
      runStart: run.stateRevisionAtStart,
      current: state.state_revision,
    });
  }

  const acceptedArtifact = input.acceptedArtifact || run.acceptedArtifact || 'draft.md';
  if (acceptedArtifact !== 'draft.md' && acceptedArtifact !== 'revision.md') {
    throw new NovelError('novel_artifact_invalid', `不支持的 acceptedArtifact：${String(acceptedArtifact)}`);
  }
  const draftText = readRunArtifact(rootDir, runId, 'draft.md');
  const acceptedText = acceptedArtifact === 'draft.md' ? draftText : readRunArtifact(rootDir, runId, 'revision.md');
  if (!acceptedText.trim()) throw new NovelError('novel_artifact_empty', `${acceptedArtifact} 为空，不能提交`);
  const acceptedHash = contentHash(acceptedText);
  if (run.acceptedHashes && run.acceptedHashes[acceptedArtifact] && run.acceptedHashes[acceptedArtifact] !== acceptedHash) {
    throw new NovelError('novel_artifact_stale', `${acceptedArtifact} 在审稿后发生变化，请重新运行审稿后再提交`);
  }

  const verifiedText = readOptionalRunArtifact(rootDir, runId, 'review-verified.json');
  if (!verifiedText) throw new NovelError('novel_review_missing', '缺少 review-verified.json，请先完成带证据审稿');
  const verified = parseVerifiedReview(verifiedText);
  if (verified.targetHash !== contentHash(draftText)) {
    throw new NovelError('novel_review_stale', '审稿证据对应的 draft.md 已变化，请重新运行审稿');
  }
  const revisionNotesText = readOptionalRunArtifact(rootDir, runId, 'revision-notes.json');
  let revisionNotes: RevisionNotes | null = null;
  if (revisionNotesText) {
    const parsed = parseJsonLoose(revisionNotesText);
    if (!parsed.ok) throw new NovelError('novel_revision_notes_invalid', `revision-notes.json 不是合法 JSON：${parsed.error}`);
    const notesValidation = validateRevisionNotes(parsed.value);
    if (!notesValidation.ok) {
      throw new NovelError('novel_revision_notes_invalid', `revision-notes.json 校验失败：${notesValidation.errors.slice(0, 4).join('；')}`);
    }
    revisionNotes = { schema_version: 1, notes: notesValidation.notes };
  } else if (acceptedArtifact === 'revision.md') {
    throw new NovelError('novel_revision_notes_missing', '采纳 revision.md 时必须提供 revision-notes.json');
  }

  const waiversValidation = validateWaivers(input.waivers);
  if (!waiversValidation.ok) {
    throw new NovelError('novel_waiver_invalid', `豁免参数不合法：${waiversValidation.errors.slice(0, 4).join('；')}`);
  }
  const waivers: Waiver[] = waiversValidation.waivers.map((item) => ({ ...item, waivedAt: item.waivedAt || input.now || new Date().toISOString() }));

  const assessment = assessFindings(verified, { acceptedArtifact, revisionNotes, waivers });
  if (assessment.unknownWaiverIds.length > 0) {
    throw new NovelError('novel_waiver_unknown_finding', `豁免了不存在的 Finding：${assessment.unknownWaiverIds.join('、')}`);
  }
  if (assessment.effectiveBlockers.length > 0) {
    throw new NovelError('novel_blocker_unwaived', `仍有 ${assessment.effectiveBlockers.length} 条未豁免的 blocker，不能提交`, {
      blockers: assessment.effectiveBlockers.map((item) => ({ id: item.id, message: item.message })),
    });
  }

  const checks = runDeterministicChecks({
    rootDir,
    text: acceptedText,
    chapter: run.chapter,
    runId,
    state,
    target: acceptedArtifact,
  });
  if (checks.errors.length > 0) {
    throw new NovelError('novel_commit_blocked', `确定性检查存在 ${checks.errors.length} 个 error，不能提交`, { errors: checks.errors });
  }

  const deltaText = readOptionalRunArtifact(rootDir, runId, 'delta.json');
  if (!deltaText) throw new NovelError('novel_delta_missing', '缺少 delta.json，无法合并状态');
  const parsedDelta = parseJsonLoose(deltaText);
  if (!parsedDelta.ok) throw new NovelError('novel_delta_invalid', `delta.json 不是合法 JSON：${parsedDelta.error}`);
  if (input.delta !== undefined && !isDeepStrictEqual(input.delta, parsedDelta.value)) {
    throw new NovelError('novel_delta_mismatch', '请求中的 delta 与运行目录 delta.json 不一致，拒绝提交');
  }
  const delta = validateDeltaStrict(parsedDelta.value);

  const existingBody = findBodyChapter(rootDir, run.chapter);
  if (existingBody && run.quickRequest) {
    throw new NovelError('novel_quick_body_conflict', `第 ${run.chapter} 章已有正文章节文件；快捷续写不会覆盖它。请先处理现有文件，再重试提交。`);
  }
  let retconOfChapter = input.retconOfChapter;
  if (retconOfChapter !== undefined) {
    if (retconOfChapter !== run.chapter || !existingBody) {
      throw new NovelError('novel_retcon_invalid', 'retconOfChapter 只能等于目标章，且该章必须已经存在');
    }
  } else if (existingBody) {
    retconOfChapter = run.chapter;
  }

  const newRevision = state.state_revision + 1;
  const newState = mergeDeltaIntoState(state, delta, run.chapter, acceptedHash, newRevision, { retconOfChapter });
  const chapterPath = targetChapterPath(rootDir, run.chapter);
  if (!(chapterPath.startsWith('正文/') || chapterPath === '正文.md')) {
    throw new NovelError('novel_chapter_path_invalid', `正文章节路径必须在 正文/ 内：${chapterPath}`);
  }
  const chapterTarget = resolveNovelPath(rootDir, chapterPath);
  const commitId = `c-${String(run.chapter).padStart(4, '0')}-rev${newRevision}-${shortHash(acceptedText).slice(0, 8)}`;
  const now = input.now || new Date().toISOString();
  const record: CommitRecord = {
    schema_version: 1,
    commitId,
    runId,
    chapter: run.chapter,
    committedAt: now,
    previousRevision: state.state_revision,
    newRevision,
    chapterPath,
    acceptedArtifact,
    draftHash: contentHash(draftText),
    contentHash: acceptedHash,
    delta,
    waivers,
    findingsSummary: {
      ...verified.summary,
      waived: assessment.waived.length,
      resolved: assessment.resolved.length,
      effective_blocker: assessment.effectiveBlockers.length,
    },
    ...(retconOfChapter !== undefined ? { retconOfChapter } : {}),
  };

  const stateTarget = stateFile(rootDir);
  const commitTarget = join(rootDir, '.novel', 'commits', `${commitId}.json`);
  const previousChapter = existsSync(chapterTarget) ? readFileSync(chapterTarget) : null;
  const previousState = existsSync(stateTarget) ? readFileSync(stateTarget) : null;
  const tempChapter = `${chapterTarget}.tmp-commit-${randomBytes(4).toString('hex')}`;
  const tempState = `${stateTarget}.tmp-commit-${randomBytes(4).toString('hex')}`;
  const tempCommit = `${commitTarget}.tmp-commit-${randomBytes(4).toString('hex')}`;
  let chapterRenamed = false;
  let stateRenamed = false;
  let commitRenamed = false;
  try {
    mkdirSync(join(rootDir, '.novel', 'commits'), { recursive: true });
    mkdirSync(dirname(chapterTarget), { recursive: true });
    writeFileSync(tempChapter, acceptedText, 'utf8');
    writeFileSync(tempState, `${JSON.stringify(newState, null, 2)}\n`, 'utf8');
    writeFileSync(tempCommit, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    if (input.faultAt === 'chapter') throw new Error('fault injected at chapter');
    renameSync(tempChapter, chapterTarget);
    chapterRenamed = true;
    if (input.faultAt === 'state') throw new Error('fault injected at state');
    renameSync(tempState, stateTarget);
    stateRenamed = true;
    if (input.faultAt === 'commit') throw new Error('fault injected at commit record');
    renameSync(tempCommit, commitTarget);
    commitRenamed = true;
  } catch (error) {
    // 回滚：恢复旧正文与旧 state（若为新建章节则删除）；清理临时文件与未完成 commit。
    try {
      if (chapterRenamed) {
        if (previousChapter !== null) writeAtomic(chapterTarget, previousChapter);
        else rmSync(chapterTarget, { force: true });
      }
      if (stateRenamed && previousState !== null) writeAtomic(stateTarget, previousState);
      if (commitRenamed) rmSync(commitTarget, { force: true });
    } finally {
      for (const tmp of [tempChapter, tempState, tempCommit]) {
        try {
          rmSync(tmp, { force: true });
        } catch {
          /* ignore */
        }
      }
    }
    throw new NovelError('novel_commit_write_failed', `状态提交写入失败并已回滚：${error instanceof Error ? error.message : String(error)}`);
  }

  return {
    idempotent: false,
    record,
    state: newState,
    run,
    checks,
    chapterPath,
    chapterText: acceptedText,
  };
}

export function recordCommitRunSuccess(rootDir: string, run: NovelRunRecord, record: CommitRecord, now = new Date()): NovelRunRecord {
  run.acceptedArtifact = record.acceptedArtifact;
  run.acceptedHashes = { ...(run.acceptedHashes || {}), [record.acceptedArtifact]: record.contentHash };
  run.commitId = record.commitId;
  run.waivers = record.waivers;
  return run;
}
