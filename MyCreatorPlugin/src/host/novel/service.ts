/**
 * 小说流水线 Host 能力：状态摘要、运行编排（七阶段）、会话派发、提交、投影重建、取消/恢复。
 *
 * 不变量：
 * - 阶段 1–5 不写 正文/ 与 追踪/state.json；提交是唯一写入口；
 * - AI 阶段只通过既有 ctx.sessionController.state/prompt/wait 派发，产物写 run 目录；
 * - 账本以磁盘 run.json 为准，后台执行优先注册 ctx.jobs（缺失时插件内降级）。
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDshSessionWaitDeadline, NOVEL_SESSION_WAIT_MINUTES, NOVEL_SESSION_WAIT_MS } from '../session/wait-budget.ts';
import { NovelError, novelErrorPayload } from './errors.ts';
import {
  countReadableChars,
  resolveChapterMinWords,
  runDeterministicChecks,
  summarizeChecks,
  type CheckReport,
} from './checks.ts';
import { buildContextPack } from './context-pack.ts';
import { commitNovelState, findCommitByRun, mergeDeltaIntoState, type CommitRecord } from './commit.ts';
import {
  addArtifact,
  createRun,
  firstIncompleteStage,
  listRuns,
  markStage,
  newRunId,
  readRun,
  runFile,
  resetStagesFrom,
  summarizeRun,
  touchRun,
  writeRun,
  type NovelRunRecord,
  type NovelStageRecord,
} from './ledger.ts';
import { writeProjection } from './projection.ts';
import { novelTemplateDefaultInstruction } from './templates.ts';
import {
  OUTLINE_CANDIDATE_ARTIFACT, OUTLINE_CONTEXT_ARTIFACT, outlinePreparationPrompt, parsePreparedOutline,
  prepareOutlineContext, publishPreparedOutline,
} from './outline-preparation.ts';
import {
  parseJsonLoose,
  validateDeltaFromValue,
  validateRevisionNotes,
  validateReview,
  verifyReviewFindings,
  type ReviewFile,
} from './review.ts';
import {
  NOVEL_STAGE_ORDER,
  RUN_ACTIONS,
  outlineBodyChars,
  type NovelRunAction,
  type NovelStageId,
  type NovelState,
} from './schema.ts';
import {
  contentHash,
  diffProtected,
  findBodyChapter,
  findOutlineCandidates,
  listBodyChapters,
  listDerivedMissing,
  listOutlineCandidates,
  readBodyChapterText,
  readJsonIfExists,
  readNovelState,
  readOutlineState,
  restoreProtected,
  snapshotProtected,
  tryReadNovelState,
  writeNovelFile,
  writeNovelState,
  listFilePathsRecursive,
} from './store.ts';

function abortError(): Error {
  const error = new Error('aborted');
  error.name = 'AbortError';
  return error;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || /abort/i.test(error.message));
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => {});
    return Promise.reject(abortError());
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort);
      promise.catch(() => {});
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) reject(abortError());
        else reject(error);
      },
    );
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractAssistantText(output: unknown): string {
  const records = (output as any)?.records;
  if (!Array.isArray(records) || records.length === 0) return '';
  const texts: string[] = [];
  for (const record of records) {
    if (record?.type !== 'event' || record?.event?.type !== 'assistant/message') continue;
    const content = record.event.data?.message?.content;
    if (!Array.isArray(content)) continue;
    const text = content
      .filter((block: any) => block?.type === 'text' && typeof block.text === 'string')
      .map((block: any) => block.text)
      .join('')
      .trim();
    if (text) texts.push(text);
  }
  if (texts.length > 0) return texts.join('\n').trim();
  // 兼容 records[0] 形态（既有 session_wait 行为）
  const first = records[0];
  if (first?.type === 'event' && first?.event?.type === 'assistant/message') {
    const content = first.event.data?.message?.content;
    if (Array.isArray(content)) {
      return content
        .filter((block: any) => block?.type === 'text' && typeof block.text === 'string')
        .map((block: any) => block.text)
        .join('')
        .trim();
    }
  }
  return '';
}

interface SessionWaitResult {
  text: string;
  requestId: string;
}

function requireSessionController(ctx: any): any {
  const controller = ctx.get?.('sessionController') ?? ctx.sessionController;
  if (!controller || typeof controller.state !== 'function' || typeof controller.prompt !== 'function' || typeof controller.wait !== 'function') {
    throw new NovelError('session_controller_unavailable', '当前 DSH 环境未提供会话控制器（需要 state / prompt / wait）');
  }
  return controller;
}

async function readDispatchState(controller: any, sessionId: string, signal?: AbortSignal) {
  let state: any;
  try {
    state = await raceAbort(Promise.resolve(controller.state({ sessionId }, signal)), signal);
  } catch (error: any) {
    if (isAbortError(error) || signal?.aborted) throw abortError();
    throw new NovelError('novel_session_state_failed', `无法读取会话状态：${error?.message || error}`);
  }
  if (!Number.isSafeInteger(state?.cursor)) {
    throw new NovelError('novel_session_state_invalid', '会话状态未返回有效 cursor');
  }
  return state;
}

function assertDispatchIdle(state: any, preparing = false): void {
  if (state.running === true || state.queue?.length || state.pendingInput?.length) {
    throw new NovelError(preparing ? 'novel_outline_session_busy' : 'novel_session_busy_retry',
      '作品会话仍有运行、排队或待处理的输入。请先查看对话，处理后从该阶段恢复。');
  }
}

function novelWaitDeadline(): NovelError {
  return new NovelError('novel_session_timeout',
    `等待 AI 会话超时（${NOVEL_SESSION_WAIT_MINUTES} 分钟）。原会话可能仍在处理，请先查看对话，再从该阶段恢复。`,
    { reason: 'timeout', timeoutMs: NOVEL_SESSION_WAIT_MS });
}

async function dispatchSessionPhase(
  ctx: any,
  options: {
    sessionId: string;
    text: string;
    signal: AbortSignal;
    beforePrompt?: () => Promise<void>;
    requireIdle?: 'brief' | 'resume';
    applyAgentModel?: (sessionId: string) => Promise<unknown>;
  },
): Promise<SessionWaitResult> {
  const controller = requireSessionController(ctx);
  const { sessionId, text, signal } = options;
  const state = await readDispatchState(controller, sessionId, signal);
  if (options.requireIdle) {
    assertDispatchIdle(state, options.requireIdle === 'brief');
  }
  await options.beforePrompt?.();
  const cursor = state.cursor;
  signal.throwIfAborted();
  if (options.applyAgentModel) {
    try {
      await options.applyAgentModel(sessionId);
    } catch (error: any) {
      if (isAbortError(error) || signal?.aborted) throw abortError();
      throw new NovelError('novel_agent_model_unavailable', error?.message || String(error), { code: error?.code });
    }
    signal.throwIfAborted();
  }
  const requestId = randomUUID();
  try {
    await raceAbort(Promise.resolve(controller.prompt({
      requestId,
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text }],
    }, signal)), signal);
  } catch (error: any) {
    if (isAbortError(error) || signal.aborted) throw abortError();
    throw new NovelError('novel_session_prompt_failed', `会话投递失败：${error?.message || error}`);
  }
  let result: any;
  try {
    result = await raceAbort(Promise.resolve(controller.wait({
      sessionId,
      afterSeq: cursor,
      timeoutMs: NOVEL_SESSION_WAIT_MS,
      maxMessages: 1,
    }, signal)), signal);
  } catch (error: any) {
    if (isAbortError(error) || signal.aborted) throw abortError();
    if (isDshSessionWaitDeadline(error)) throw novelWaitDeadline();
    throw new NovelError('novel_session_wait_failed', `等待会话失败：${error?.message || error}`);
  }
  if (signal.aborted) throw abortError();
  const reason = typeof result?.reason === 'string' ? result.reason : 'incomplete';
  if (reason === 'timeout') throw novelWaitDeadline();
  if (reason !== 'idle') {
    const code = reason === 'input-required'
      ? 'novel_session_input_required'
      : 'novel_session_incomplete';
    const message = reason === 'input-required'
      ? 'AI 会话需要你确认或回答（input-required），请查看对话后从失败阶段重试'
      : `会话等待未完成（${reason}）`;
    throw new NovelError(code, message, { reason });
  }
  const textResult = extractAssistantText(result?.output);
  if (!textResult) {
    throw new NovelError('novel_session_empty', 'AI 会话没有返回可用文本，可从失败阶段重试');
  }
  return { text: textResult, requestId };
}

function stageErrorMessage(outline: ReturnType<typeof readOutlineState>): string {
  if (outline.reason === 'missing') {
    return `缺少第 ${outline.chapter} 章细纲：请先创建 大纲/细纲_第${String(outline.chapter).padStart(3, '0')}章.md 并补全（去标题与占位后 ≥ 40 字）`;
  }
  if (outline.reason === 'ambiguous') return `第 ${outline.chapter} 章存在多份细纲，存在歧义：${outline.candidates.join('、')}`;
  if (outline.reason === 'shell') return `${outline.path} 仍为空壳（去标题与占位后 ${outline.chars} 字 < 40 字）`;
  if (outline.reason === 'unreadable') return `无法读取第 ${outline.chapter} 章细纲 ${outline.path}`;
  return `第 ${outline.chapter} 章细纲尚未就绪（${outline.reason}）`;
}

export function buildDraftPrompt(input: {
  rootDir: string;
  run: NovelRunRecord;
  state?: NovelState | null;
}): string {
  const { rootDir, run } = input;
  const relDir = `.novel/runs/${run.runId}`;
  const absDir = join(rootDir, relDir);
  const lines = [
    `MyCreator 小说流水线 · 第 ${run.chapter} 章 · 起草（runId: ${run.runId}）`,
    '',
    `运行目录（绝对路径）：${absDir}`,
    `运行目录（相对工作区）：${relDir}`,
    '',
    '请先读取运行目录中的 context-pack.md（全部上下文，含细纲、硬事实、上一章结尾与摘要）。',
    '然后只在该运行目录写出完整的章节候选文件 draft.md（UTF-8，纯正文，不含解释性前后缀）。',
    '',
    `用户写作要求（可空）：${run.instruction ? run.instruction : '（未提供）'}`,
    '',
    '硬约束：',
    '- 只允许在运行目录内写 draft.md；不得修改 正文/、追踪/、大纲/、设定/ 中任何文件。',
    '- 不得修改 追踪/state.json 或跳过作者裁决直接提交。',
    '- 遵守 context-pack.md 里的本章细纲、角色快照、约束、伏笔与文风基准。',
    '- 字数不得低于细纲/状态配置要求（默认 2000 字，去空白）；结尾必须完整，不留 TODO/占位/工程词。',
    '- 正文不得引用“第X章”“在此撰写”等模板占位表达。',
    '',
    '完成后用一两句话说明 draft.md 已写好，不要粘贴全文。',
  ];
  const script = input.state?.book?.script;
  if (script) {
    const minWords = resolveChapterMinWords(input.state);
    const lengthIdx = lines.findIndex((line) => line.startsWith('- 字数不得低于'));
    if (lengthIdx >= 0) {
      lines[lengthIdx] = `- 字数不得低于 ${minWords} 字（去空白总字符）；本集目标成片时长窗口为 ${script.targetSeconds.min}–${script.targetSeconds.max} 秒，按 context-pack 中文风基准的语速与动作拍预算控制净台词字数与动作拍数；结尾按格式契约完整收束，不留 TODO/占位/工程词。`;
    }
    const formatRule = script.format === 'hollywood-spec'
      ? '- 本作品为剧本单集：严格使用 context-pack 文风基准约定的 hollywood-spec 格式（INT./EXT. 场景头、现在时动作段且段间空行、独立加粗人物 cue 如「**角色名**」+ 可选短括注 + 对白块且空行结束对白块），不在对白块里用「角色：台词」冒号行代替；只写剧本正文，不写小说心理旁白段落、分镜表或视频提示词。'
      : '- 本作品为剧本单集：严格使用 context-pack 文风基准约定的 scene-beat 格式（## 场景头、△ 动作拍行、「角色（提示）：台词」对白行、[VO]/[OS]/[SFX]/[画面文字] 行首标记，音乐剧唱段用「♪ 角色：歌词」行）；只写剧本正文，不写小说心理旁白段落、分镜表或视频提示词。';
    const insertAt = lines.findIndex((line) => line.startsWith('完成后用一两句话说明'));
    lines.splice(insertAt > 0 ? insertAt - 1 : lines.length, 0, formatRule);
  }
  return lines.join('\n');
}

export function buildReviewPrompt(input: {
  rootDir: string;
  run: NovelRunRecord;
  state?: NovelState | null;
}): string {
  const { rootDir, run } = input;
  const relDir = `.novel/runs/${run.runId}`;
  const absDir = join(rootDir, relDir);
  const needsDelta = run.action !== 'review_chapter';
  const lines = [
    `MyCreator 小说流水线 · 第 ${run.chapter} 章 · 带证据审稿（runId: ${run.runId}）`,
    '',
    `运行目录（绝对路径）：${absDir}`,
    `运行目录（相对工作区）：${relDir}`,
    '',
    '请读取运行目录中的 context-pack.md、draft.md、checks.json，对 draft.md 做带原文证据的审稿。',
    '',
    '必须写出 review.json（只允许在运行目录写文件）：',
    '{',
    '  "schema_version": 1,',
    `  "runId": "${run.runId}",`,
    `  "chapter": ${run.chapter},`,
    '  "findings": [',
    '    { "id": "R-001", "severity": "blocker|major|minor",',
    '      "category": "setting|timeline|continuity|character|logic|foreshadow|style",',
    '      "message": "问题说明", "suggestion": "修改建议",',
    '      "evidence": { "quote": "从 draft.md 逐字复制的原文片段" } }',
    '  ]',
    '}',
    '',
    '证据要求：evidence.quote 必须是 draft.md 中逐字存在的连续原文（不得同义改写、不得改标点）；找不到原文证据的判读会被 Host 标记 source_mismatch 且不作为阻断。',
    '每个 Finding 必须有唯一 id；severity / category 只能取上述枚举；review.json 必须是合法 JSON（不要用代码围栏包裹）。',
    '',
  ];
  if (needsDelta) {
    lines.push(
      '同时必须写出 delta.json（类型化状态增量，仅依据选定稿实际发生的事件）：',
      '{',
      '  "schema_version": 1,',
      '  "chapter_summary": "本章摘要（必填）",',
      '  "character_changes": [ { "name": "角色名", "changes": { "location": "…", "state": "…", "knowledge": ["…"] } } ],',
      '  "foreshadow_changes": [ { "action": "upsert|advance|resolve|abandon", "id": "F001", "title": "…", "status": "open|progressing|deferred|resolved|superseded" } ],',
      '  "timeline_events": [ { "id": "T001", "chapter": ' + run.chapter + ', "objective_fact": "…", "reader_knowledge": "…", "reveal_status": "hidden|partial|revealed" } ],',
      '  "constraints": ["新增硬约束"],',
      '  "next_chapter_commitments": ["下一章必须承接的事项"]',
      '}',
      '',
    );
  }
  lines.push(
    '按需修订（可选但推荐）：若有一个可信的修订方案，另写 revision.md（完整修订稿）与 revision-notes.json：',
    '{ "schema_version": 1, "notes": [ { "findingId": "R-001", "disposition": "applied|not_applied|waived", "note": "…" } ] }',
    'revision.md 必须是完整章节（字数、结尾、占位等规则与 draft.md 相同）；revision-notes.json 必须为每条已处理的 Finding 记录 disposition。',
  );
  const script = input.state?.book?.script;
  if (script) {
    lines.push(
      '',
      '剧本单集审稿补充（Finding 的 category 仍用上述枚举，rule 对应关系不新增 category）：',
      `- 时长与字数：读取 checks.json 的 stats.scriptDuration 与本档目标窗口（${script.targetSeconds.min}–${script.targetSeconds.max} 秒），若时长偏短或偏长（duration warning）分析是净台词字数、动作拍数量还是过场水分导致，suggestion 给出具体压稿或补动作拍方案。`,
      `- 格式与可演性：核对是否遵循 ${script.format === 'hollywood-spec' ? 'hollywood-spec（INT./EXT. 场景头、现在时动作段、独立加粗人物 cue 与对白块）' : 'scene-beat（## 场景头、△ 动作拍、角色：台词与行首方括号标记）'}；把大段不可拍心理旁白、镜头术语/分镜提示词或格式混写标为 style 类 Finding。`,
      '- 钩子与适龄：核对开场钩子与集尾卡点（或终集闭合收束）是否兑现细纲；儿童题材另检查是否适龄、无恐吓羞辱教育或危险动作细节（若有则标 logic 或 style 并说明）。',
    );
  }
  lines.push(
    '',
    '硬约束：',
    '- 不得修改 draft.md；不得修改 正文/、追踪/、大纲/、设定/ 中任何文件。',
    '- 只诊断、不改稿：draft.md 保持原样；修订只能写入 revision.md。',
    '- review.json、delta.json 等必须只使用运行目录路径。',
    '',
    '完成后用一两句话说明已写出的文件名，不要粘贴全文。',
  );
  return lines.join('\n');
}

interface StageOutcome {
  stageStatus: 'succeeded' | 'skipped';
  summary?: string;
  halt?: boolean;
  runStatus?: NovelRunRecord['status'];
  currentStage?: NovelStageId;
}

interface NovelStartInput {
  action: unknown;
  chapter: unknown;
  instruction?: unknown;
  sessionId?: unknown;
  quick?: unknown;
  expectedStateRevision?: unknown;
  requestId?: unknown;
}

export interface NovelService {
  status(workspace: string): Record<string, any>;
  runStatus(workspace: string, runId?: string): Record<string, any>;
  assertEditorWritable(workspace: string, path: unknown): void;
  /** True while a chapter run is queued, running, awaiting commit or has a pending projection. */
  hasActiveRun(workspace: string): boolean;
  start(workspace: string, input: NovelStartInput): Promise<Record<string, any>>;
  resume(workspace: string, runId: string): Promise<Record<string, any>>;
  cancel(workspace: string, runId: string): Promise<Record<string, any>>;
  commit(workspace: string, input: {
    runId: unknown;
    expectedStateRevision: unknown;
    acceptedArtifact?: unknown;
    waivers?: unknown;
    delta?: unknown;
    retconOfChapter?: unknown;
  }): Promise<Record<string, any>>;
  rebuild(workspace: string, runId?: string): Promise<Record<string, any>>;
}

const ACTIVE_RUN_STATUSES: readonly string[] = ['queued', 'running', 'awaiting_commit', 'projection_pending'];

function workspacePath(workspace: string): string {
  return String(workspace || '').trim();
}

function ensureWorkspaceDir(root: string): void {
  if (!root) throw new NovelError('workspace_required', '当前未选定工作区，请先选择工作区目录');
  if (!existsSync(root)) throw new NovelError('workspace_missing', `工作区不存在：${root}`);
}

export function createNovelService(ctx: any, options: {
  assertSession?: (root: string, sessionId: string, signal?: AbortSignal) => Promise<void>;
  assertRunRoot?: (root: string) => Promise<void>;
  templateForRoot?: (root: string) => Promise<{ templateId: string; templateVersion: number } | undefined>;
  /** 投递前把目标会话切到已保存的 AI 模型偏好；失败时抛出可读错误，本阶段不投递。 */
  applyAgentModel?: (sessionId: string, signal?: AbortSignal) => Promise<unknown>;
} = {}): NovelService {
  const activeControllers = new Map<string, AbortController>();
  const activePromises = new Map<string, Promise<void>>();
  const locks = new Map<string, Promise<any>>();
  const activeKey = (root: string, runId: string) => `${root}\u0000${runId}`;

  async function withLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
    const prev = locks.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    locks.set(key, next.catch(() => {}));
    return next;
  }

  function snapshotRun(root: string, run: NovelRunRecord): Record<string, any> {
    return {
      ...run,
      active: activeControllers.has(activeKey(root, run.runId)),
    };
  }

  function currentRuns(root: string): Record<string, any>[] {
    return listRuns(root).map((run) => snapshotRun(root, run));
  }

  function assertEditorWritable(root: string, rawPath: unknown): void {
    if (typeof rawPath !== 'string' || !/^(?:大纲\/|设定\/|追踪\/|正文\/|正文\.md$)/iu.test(rawPath.trim())) return;
    if (listRuns(root).some((run) => activeControllers.has(activeKey(root, run.runId)) && run.status === 'running'
      && (run.currentStage === 'draft' || run.currentStage === 'review'))) {
      throw new NovelError('novel_editor_run_busy', '正在起草或审稿，暂不能保存创作资料。请保留草稿，等待当前阶段结束后再保存。');
    }
  }

  function readRunArtifactOrNull(root: string, runId: string, name: string): string | null {
    const file = join(root, '.novel', 'runs', runId, name);
    if (!existsSync(file)) return null;
    try {
      return readFileSync(file, 'utf8');
    } catch {
      return null;
    }
  }

  function writeRunArtifact(root: string, runId: string, name: string, content: string): void {
    writeNovelFile(root, `.novel/runs/${runId}/${name}`, content);
  }

  function cancelRunRecord(root: string, runId: string, reason = '运行已取消'): void {
    let run: NovelRunRecord;
    try {
      run = readRun(root, runId);
    } catch {
      return;
    }
    const stage = firstIncompleteStage(run) || run.currentStage;
    if (stage && run.stages[stage]?.status === 'running') {
      markStage(run, stage, 'failed', { code: 'novel_run_cancelled', error: reason });
    }
    run.status = 'cancelled';
    run.error = { code: 'novel_run_cancelled', message: reason, stage };
    touchRun(root, run, 'cancelled', reason);
  }

  async function stageBrief(root: string, run: NovelRunRecord, signal: AbortSignal): Promise<StageOutcome> {
    const state = readNovelState(root);
    if (state.state_revision !== run.stateRevisionAtStart) {
      throw new NovelError('state_revision_conflict', `状态版本已变化（运行起始 rev ${run.stateRevisionAtStart}，当前 rev ${state.state_revision}），请重新发起运行`);
    }
    if (run.action === 'review_chapter' || run.action === 'rewrite_chapter') {
      if (!findBodyChapter(root, run.chapter)) {
        throw new NovelError('novel_chapter_missing', `第 ${run.chapter} 章正文章节不存在，无法${run.action === 'review_chapter' ? '审校' : '重写'}`);
      }
    }
    let outline = readOutlineState(root, run.chapter);
    let prepared = false;
    if (run.quickRequest && outline.reason === 'missing' && outline.candidates.length === 0) {
      const template = await options.templateForRoot?.(root);
      if (!template || template.templateId !== run.quickRequest.templateId || template.templateVersion !== run.quickRequest.templateVersion) {
        throw new NovelError('novel_quick_template_required', '此运行绑定的小说模板不可用，不能自动生成细纲。');
      }
      const context = await prepareOutlineContext(root, state, run.chapter, run.instruction, signal);
      markStage(run, 'brief', 'running', { startedAt: run.stages.brief.startedAt, summary: '本章没有细纲，正在准备目标章的细纲' });
      writeRunArtifact(root, run.runId, OUTLINE_CONTEXT_ARTIFACT, `${JSON.stringify(context, null, 2)}\n`);
      addArtifact(run, OUTLINE_CONTEXT_ARTIFACT);
      touchRun(root, run, 'brief:preparing');
      let text: string | undefined;
      const previous = readRunArtifactOrNull(root, run.runId, OUTLINE_CANDIDATE_ARTIFACT);
      if (previous) {
        try {
          const candidate = JSON.parse(previous);
          if (candidate.contextDigest === context.digest && typeof candidate.text === 'string') {
            parsePreparedOutline(candidate.text, run.runId, run.chapter);
            text = candidate.text;
          }
        } catch { /* an old or malformed candidate is not reusable */ }
      }
      if (text === undefined) {
        const waited = await dispatchSessionPhase(ctx, {
          sessionId: run.sessionId, text: outlinePreparationPrompt(run.runId, context, state.book.script), signal, requireIdle: 'brief',
          applyAgentModel: (sessionId) => options.applyAgentModel?.(sessionId, signal) ?? Promise.resolve(),
          beforePrompt: async () => {
            await options.assertRunRoot?.(root);
            await options.assertSession?.(root, run.sessionId, signal);
            if (findOutlineCandidates(root, run.chapter).length) {
              throw new NovelError('novel_outline_conflict', '准备细纲时作者已创建同章文件；未投递提示词，请检查后恢复。');
            }
          },
        });
        text = waited.text;
      }
      await options.assertRunRoot?.(root);
      signal.throwIfAborted();
      const markdown = parsePreparedOutline(text, run.runId, run.chapter);
      const now = readNovelState(root);
      if (now.state_revision !== run.stateRevisionAtStart || now.last_chapter + 1 !== run.chapter) {
        throw new NovelError('state_revision_conflict', '作品进度已变化，未采用候选细纲。请刷新后重新发起。');
      }
      const updated = await prepareOutlineContext(root, now, run.chapter, run.instruction, signal);
      if (updated.digest !== context.digest) {
        throw new NovelError('novel_outline_source_changed', '准备细纲期间创作资料已改变，未采用候选。请从细纲阶段重试。');
      }
      writeRunArtifact(root, run.runId, OUTLINE_CANDIDATE_ARTIFACT, `${JSON.stringify({ contextDigest: context.digest, text, markdown }, null, 2)}\n`);
      addArtifact(run, OUTLINE_CANDIDATE_ARTIFACT);
      touchRun(root, run, 'brief:validated');
      publishPreparedOutline(root, run.chapter, markdown, signal);
      outline = readOutlineState(root, run.chapter);
      prepared = true;
    }
    if (!outline.ready) throw new NovelError('novel_brief_invalid', stageErrorMessage(outline), { outline });
    run.outlinePath = outline.path || undefined;
    return { stageStatus: 'succeeded', summary: `${prepared ? '已准备细纲 · ' : ''}第 ${run.chapter} 章 · ${outline.path} · ${outline.chars} 字` };
  }

  async function stageContextPack(root: string, run: NovelRunRecord): Promise<StageOutcome> {
    const state = readNovelState(root);
    const built = buildContextPack({
      rootDir: root,
      state,
      chapter: run.chapter,
      runId: run.runId,
      instruction: run.instruction,
    });
    writeRunArtifact(root, run.runId, 'context-pack.json', `${JSON.stringify(built.manifest, null, 2)}\n`);
    writeRunArtifact(root, run.runId, 'context-pack.md', built.markdown);
    addArtifact(run, 'context-pack.json');
    addArtifact(run, 'context-pack.md');
    const included = built.manifest.sources.filter((item) => item.included).length;
    return { stageStatus: 'succeeded', summary: `${included} 个来源 · ${built.manifest.budget.used}/${built.manifest.budget.total} 字 · 省略 ${built.manifest.omitted.length} 项` };
  }

  async function stageDraft(root: string, run: NovelRunRecord, signal: AbortSignal): Promise<StageOutcome> {
    const relDraft = `.novel/runs/${run.runId}/draft.md`;
    if (run.action === 'review_chapter') {
      const body = readBodyChapterText(root, run.chapter);
      if (!body) throw new NovelError('novel_chapter_missing', `第 ${run.chapter} 章正文不存在`);
      writeRunArtifact(root, run.runId, 'draft.md', body.text);
      addArtifact(run, 'draft.md');
      return { stageStatus: 'skipped', summary: '审校当前章：使用当前正文快照，不调用起草 AI' };
    }
    const protectedBefore = snapshotProtected(root);
    const prompt = buildDraftPrompt({ rootDir: root, run, state: readNovelState(root) });
    const waited = await dispatchSessionPhase(ctx, {
      sessionId: run.sessionId, text: prompt, signal,
      requireIdle: run.history?.some((entry) => entry.event === 'resume') ? 'resume' : undefined,
      applyAgentModel: (sessionId) => options.applyAgentModel?.(sessionId, signal) ?? Promise.resolve(),
      beforePrompt: async () => {
        await options.assertRunRoot?.(root);
        await options.assertSession?.(root, run.sessionId, signal);
      },
    });
    await options.assertRunRoot?.(root);
    const changes = diffProtected(protectedBefore, root);
    if (changes.length > 0) {
      restoreProtected(protectedBefore, root);
      throw new NovelError('file_tamper', `起草阶段模型越界修改了受保护文件：${changes.map((item) => item.path).join('、')}（已恢复原文件）`, { changes });
    }
    const draft = readRunArtifactOrNull(root, run.runId, 'draft.md');
    if (draft === null || !draft.trim()) {
      throw new NovelError('novel_artifact_missing', '起草阶段未在运行目录写出非空 draft.md');
    }
    addArtifact(run, 'draft.md');
    return { stageStatus: 'succeeded', summary: `已写出 draft.md（${countReadableChars(draft)} 字；响应 ${waited.text.slice(0, 30)}）` };
  }

  async function stageChecks(root: string, run: NovelRunRecord): Promise<StageOutcome> {
    const draft = readRunArtifactOrNull(root, run.runId, 'draft.md');
    if (draft === null) throw new NovelError('novel_artifact_missing', '缺少 draft.md，无法执行确定性检查');
    const state = readNovelState(root);
    const report = runDeterministicChecks({
      rootDir: root,
      text: draft,
      chapter: run.chapter,
      runId: run.runId,
      state,
      target: 'draft.md',
    });
    writeRunArtifact(root, run.runId, 'checks.json', `${JSON.stringify(report, null, 2)}\n`);
    addArtifact(run, 'checks.json');
    const summary = summarizeChecks(report);
    return { stageStatus: 'succeeded', summary: `${summary.errors} error · ${summary.warnings} warning` };
  }

  async function stageReview(root: string, run: NovelRunRecord, signal: AbortSignal): Promise<StageOutcome> {
    const draftText = readRunArtifactOrNull(root, run.runId, 'draft.md');
    if (draftText === null) throw new NovelError('novel_artifact_missing', '缺少 draft.md，无法审稿');
    const protectedBefore = snapshotProtected(root);
    const prompt = buildReviewPrompt({ rootDir: root, run, state: readNovelState(root) });
    await dispatchSessionPhase(ctx, {
      sessionId: run.sessionId, text: prompt, signal,
      requireIdle: run.history?.some((entry) => entry.event === 'resume') ? 'resume' : undefined,
      applyAgentModel: (sessionId) => options.applyAgentModel?.(sessionId, signal) ?? Promise.resolve(),
      beforePrompt: async () => {
        await options.assertRunRoot?.(root);
        await options.assertSession?.(root, run.sessionId, signal);
      },
    });
    await options.assertRunRoot?.(root);
    const changes = diffProtected(protectedBefore, root);
    if (changes.length > 0) {
      restoreProtected(protectedBefore, root);
      throw new NovelError('file_tamper', `审稿阶段模型越界修改了受保护文件：${changes.map((item) => item.path).join('、')}（已恢复原文件）`, { changes });
    }
    const draftNow = readRunArtifactOrNull(root, run.runId, 'draft.md');
    if (draftNow !== null && contentHash(draftNow) !== contentHash(draftText)) {
      writeRunArtifact(root, run.runId, 'draft.md', draftText);
      throw new NovelError('novel_draft_tampered', '审稿阶段不得修改 draft.md；已恢复原文，请重试审稿');
    }
    const reviewText = readRunArtifactOrNull(root, run.runId, 'review.json');
    if (reviewText === null) throw new NovelError('novel_review_missing', '审稿阶段未写出 review.json');
    const parsed = parseJsonLoose(reviewText);
    if (!parsed.ok) throw new NovelError('novel_review_invalid', `review.json 不是合法 JSON：${parsed.error}`);
    const validation = validateReview(parsed.value);
    if (!validation.ok) {
      throw new NovelError('novel_review_invalid', `review.json 校验失败：${validation.errors.slice(0, 5).join('；')}`, validation.errors);
    }
    const review = parsed.value as ReviewFile;
    const verified = verifyReviewFindings(review, draftText, { runId: run.runId, chapter: run.chapter });
    writeRunArtifact(root, run.runId, 'review-verified.json', `${JSON.stringify(verified, null, 2)}\n`);
    addArtifact(run, 'review.json');
    addArtifact(run, 'review-verified.json');
    run.acceptedHashes = { 'draft.md': contentHash(draftText) };
    run.reviewSummary = { ...verified.summary };

    const revisionText = readRunArtifactOrNull(root, run.runId, 'revision.md');
    if (revisionText && revisionText.trim()) {
      const notesText = readRunArtifactOrNull(root, run.runId, 'revision-notes.json');
      if (!notesText) throw new NovelError('novel_revision_notes_missing', '写入了 revision.md 但缺少 revision-notes.json');
      const notesParsed = parseJsonLoose(notesText);
      if (!notesParsed.ok) throw new NovelError('novel_revision_notes_invalid', `revision-notes.json 不是合法 JSON：${notesParsed.error}`);
      const notesValidation = validateRevisionNotes(notesParsed.value);
      if (!notesValidation.ok) {
        throw new NovelError('novel_revision_notes_invalid', `revision-notes.json 校验失败：${notesValidation.errors.slice(0, 4).join('；')}`);
      }
      run.acceptedHashes['revision.md'] = contentHash(revisionText);
      run.acceptedArtifact = 'revision.md';
      const revisionChecks = runDeterministicChecks({
        rootDir: root,
        text: revisionText,
        chapter: run.chapter,
        runId: run.runId,
        state: readNovelState(root),
        target: 'revision.md',
      });
      writeRunArtifact(root, run.runId, 'checks-revision.json', `${JSON.stringify(revisionChecks, null, 2)}\n`);
      addArtifact(run, 'revision.md');
      addArtifact(run, 'revision-notes.json');
      addArtifact(run, 'checks-revision.json');
    } else {
      run.acceptedArtifact = 'draft.md';
    }

    const deltaText = readRunArtifactOrNull(root, run.runId, 'delta.json');
    if (run.action !== 'review_chapter') {
      if (!deltaText) throw new NovelError('novel_delta_missing', '审稿阶段未写出 delta.json（状态提交需要类型化状态增量）');
      const deltaParsed = parseJsonLoose(deltaText);
      if (!deltaParsed.ok) throw new NovelError('novel_delta_invalid', `delta.json 不是合法 JSON：${deltaParsed.error}`);
      const deltaValidation = validateDeltaFromValue(deltaParsed.value);
      if (!deltaValidation.ok) {
        throw new NovelError('novel_delta_invalid', `delta.json 校验失败：${deltaValidation.errors.slice(0, 5).join('；')}`, deltaValidation.errors);
      }
      addArtifact(run, 'delta.json');
    } else if (deltaText) {
      addArtifact(run, 'delta.json');
    }

    const summary = `${verified.summary.findings} 条 Finding · ${verified.summary.blocker} blocker · ${verified.summary.source_mismatch} 来源不匹配`;
    if (run.action === 'review_chapter') {
      run.stages.commit = { status: 'skipped', summary: '审校不提交状态' };
      run.stages.projection = { status: 'skipped', summary: '审校不触发投影' };
      run.status = 'succeeded';
      run.currentStage = 'review';
      return { stageStatus: 'succeeded', summary, halt: true };
    }
    run.status = 'awaiting_commit';
    run.currentStage = 'commit';
    run.stages.commit = { status: 'waiting', summary: '等待作者查看证据并确认提交' };
    return { stageStatus: 'succeeded', summary, halt: true };
  }

  async function stageProjection(root: string, run: NovelRunRecord): Promise<StageOutcome> {
    const state = readNovelState(root);
    const result = writeProjection(root, state);
    run.status = 'succeeded';
    run.currentStage = 'projection';
    run.error = undefined;
    return { stageStatus: 'succeeded', summary: `投影 ${result.written.length} 个文件 · state_revision=${state.state_revision}`, halt: true };
  }

  const stageRunners: Record<NovelStageId, (root: string, run: NovelRunRecord, signal: AbortSignal) => Promise<StageOutcome>> = {
    brief: (root, run, signal) => stageBrief(root, run, signal),
    context_pack: (root, run) => stageContextPack(root, run),
    draft: (root, run, signal) => stageDraft(root, run, signal),
    checks: (root, run) => stageChecks(root, run),
    review: (root, run, signal) => stageReview(root, run, signal),
    commit: async () => {
      throw new NovelError('novel_commit_not_automatic', 'commit 阶段只能由作者确认提交触发');
    },
    projection: (root, run) => stageProjection(root, run),
  };

  async function continueRun(root: string, runId: string, signal: AbortSignal): Promise<void> {
    let run: NovelRunRecord;
    try {
      await options.assertRunRoot?.(root);
      run = readRun(root, runId);
    } catch {
      return;
    }
    if (run.status === 'awaiting_commit' || run.status === 'succeeded' || run.status === 'cancelled') return;
    run.status = 'running';
    run.error = undefined;
    touchRun(root, run, 'running');
    for (;;) {
      await options.assertRunRoot?.(root);
      if (signal.aborted) {
        cancelRunRecord(root, runId);
        return;
      }
      const stage = firstIncompleteStage(run);
      if (!stage) break;
      run.currentStage = stage;
      markStage(run, stage, 'running');
      touchRun(root, run, 'stage:start', stage);
      try {
        const outcome = await stageRunners[stage](root, run, signal);
        markStage(run, stage, outcome.stageStatus, {
          ...(outcome.summary ? { summary: outcome.summary } : {}),
        });
        if (outcome.runStatus) run.status = outcome.runStatus;
        if (outcome.currentStage) run.currentStage = outcome.currentStage;
        touchRun(root, run, 'stage:end', stage);
        if (outcome.halt || run.status !== 'running') return;
      } catch (error) {
        await options.assertRunRoot?.(root);
        if (signal.aborted || isAbortError(error)) {
          run.stages[stage] = { ...run.stages[stage], status: 'failed', code: 'novel_run_cancelled', error: '运行已取消', endedAt: new Date().toISOString() };
          cancelRunRecord(root, runId);
          return;
        }
        const info = novelErrorPayload(error);
        markStage(run, stage, 'failed', { code: info.code, error: info.message });
        run.status = stage === 'projection' ? 'projection_pending' : 'failed';
        run.error = { code: info.code, message: info.message, ...(info.details === undefined ? {} : { details: info.details }), stage };
        touchRun(root, run, 'stage:failed', info.message);
        return;
      }
    }
    // 所有阶段已完成但尚未设置终态（正常不会走到这里）
    if (run.status === 'running') {
      run.status = 'succeeded';
      touchRun(root, run, 'completed');
    }
  }

  function launch(root: string, runId: string): void {
    const key = activeKey(root, runId);
    if (activeControllers.has(key)) return;
    const controller = new AbortController();
    activeControllers.set(key, controller);
    let driver: Promise<void> | null = null;
    const startDriver = () => {
      if (driver) return driver;
      driver = (async () => {
        try {
          await continueRun(root, runId, controller.signal);
        } catch (error) {
          try {
            await options.assertRunRoot?.(root);
            const failedRun = readRun(root, runId);
            const info = novelErrorPayload(error);
            failedRun.status = 'failed';
            failedRun.error = {
              code: info.code || 'novel_runtime_error',
              message: info.message || (error instanceof Error ? error.message : String(error)),
              ...(info.details === undefined ? {} : { details: info.details }),
            };
            touchRun(root, failedRun, 'runtime:failed');
          } catch {
            /* ignore */
          }
        } finally {
          activeControllers.delete(key);
          activePromises.delete(key);
        }
      })();
      activePromises.set(key, driver);
      return driver;
    };

    const jobs = ctx.get?.('jobs') ?? ctx.jobs;
    if (jobs && typeof jobs.start === 'function') {
      try {
        jobs.start({
          kind: 'mycreator-novel',
          label: `MyCreator 小说 · ${runId}`,
          run: () => {
            const done = startDriver().then(() => {
              let finalStatus = 'completed';
              try {
                const finalRun = readRun(root, runId);
                if (finalRun.status === 'cancelled') finalStatus = 'killed';
                else if (finalRun.status === 'failed' || finalRun.status === 'projection_pending') finalStatus = 'failed';
              } catch {
                /* ignore */
              }
              return { status: finalStatus } as any;
            });
            return {
              cancel: (reason?: string) => {
                controller.abort(reason || 'cancelled');
              },
              done,
            };
          },
        });
        return;
      } catch {
        /* jobs 不可用（例如未加载 tool-jobs controller）：降级到插件内执行器 */
      }
    }
    // 插件内降级：自有取消信号 + 持久化账本。这里不等待 driver。
    void startDriver();
  }

  function buildStatus(root: string): Record<string, any> {
    const exists = existsSync(root);
    if (!exists) {
      return {
        exists: false,
        initialized: false,
        workspace: root,
        stateRevision: 0,
        lastChapter: 0,
        nextChapter: 1,
        chapters: [],
        outlines: [],
        outline: null,
        runs: [],
        currentRun: null,
        missing: ['追踪/state.json'],
        missingDerived: [],
        legacy: false,
        pendingProjection: false,
        counts: { chapterCount: 0, totalWords: 0 },
        openForeshadows: 0,
      };
    }
    const stateInfo = tryReadNovelState(root);
    const state = stateInfo.state;
    const initialized = Boolean(state && stateInfo.exists);
    const runs = currentRuns(root);
    const nonTerminal = runs.filter((run) => ['running', 'queued', 'awaiting_commit', 'projection_pending'].includes(run.status));
    const currentRun = nonTerminal[0] || runs[0] || null;
    const outlinesByChapter = new Map<number, ReturnType<typeof readOutlineState>>();
    for (const candidate of listOutlineCandidates(root)) {
      if (!outlinesByChapter.has(candidate.chapter)) outlinesByChapter.set(candidate.chapter, readOutlineState(root, candidate.chapter));
    }
    const outlines = [...outlinesByChapter.values()].map((item) => ({
      chapter: item.chapter,
      found: item.found,
      ready: item.ready,
      path: item.path,
      chars: item.chars,
      ambiguous: item.ambiguous,
      candidates: item.candidates,
      reason: item.reason,
    }));
    const body = listBodyChapters(root);
    const summaryMap = new Map((state?.chapter_summaries || []).map((item) => [item.chapter, item]));
    const chapters = body.map((entry) => {
      let words = 0;
      try {
        words = countReadableChars(readFileSync(join(root, entry.path), 'utf8'));
      } catch {
        words = 0;
      }
      const summary = summaryMap.get(entry.chapter);
      return {
        chapter: entry.chapter,
        path: entry.path,
        name: entry.fileName,
        words,
        state_revision: summary?.state_revision,
        summary: summary?.summary,
      };
    });
    const lastChapter = state?.last_chapter ?? 0;
    const nextChapter = lastChapter + 1;
    const outline = readOutlineState(root, nextChapter);
    const maxChapter = Math.max(
      1,
      lastChapter + 1,
      ...outlines.map((item) => item.chapter),
      ...chapters.map((item) => item.chapter),
    );
    const missing: string[] = [];
    if (!stateInfo.exists) missing.push('追踪/state.json');
    else if (!state) missing.push('追踪/state.json（校验失败）');
    const missingDerived = state ? listDerivedMissing(root) : ['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md'];
    if (state && missingDerived.length) missing.push(...missingDerived);
    if (state && !existsSync(join(root, '.novel', 'index.json'))) missing.push('.novel/index.json');
    if (state && !outline.ready && !outlines.some((item) => item.chapter === nextChapter && item.ready)) {
      if (outline.reason === 'missing') missing.push(`大纲/细纲_第${String(nextChapter).padStart(3, '0')}章.md`);
    }
    const legacy = !initialized && ['大纲', '设定', '正文', '追踪', '.novel'].some((name) => existsSync(join(root, name)));
    return {
      exists: true,
      initialized,
      stateValid: Boolean(state),
      stateError: state ? null : (stateInfo.errors || []).slice(0, 6).join('；'),
      workspace: root,
      book: state?.book || {},
      stateRevision: state?.state_revision ?? 0,
      state_revision: state?.state_revision ?? 0,
      lastChapter,
      last_chapter: lastChapter,
      nextChapter,
      maxChapter,
      chapters,
      outlines,
      outline,
      outlineReady: Boolean(outline.ready),
      outlinePath: outline.path,
      state: state ?? null,
      openForeshadows: state ? state.foreshadows.filter((item) => item.status !== 'resolved' && item.status !== 'superseded').length : 0,
      constraints: state?.constraints || [],
      nextChapterCommitments: state?.next_chapter_commitments || [],
      runs,
      currentRun,
      missing,
      missingDerived,
      legacy,
      pendingProjection: runs.some((run) => run.status === 'projection_pending'),
      counts: {
        chapterCount: chapters.length,
        totalWords: chapters.reduce((sum, item) => sum + item.words, 0),
      },
      files: exists ? listFilePathsRecursive(join(root, '.novel'), join(root)).slice(0, 400) : [],
    };
  }

  function parseStartInput(input: { action: unknown; chapter: unknown; instruction?: unknown; sessionId?: unknown }): {
    action: NovelRunAction;
    chapter: number;
    instruction: string;
    sessionId: string;
  } {
    const action = String(input?.action || '') as NovelRunAction;
    if (!RUN_ACTIONS.includes(action)) throw new NovelError('novel_action_invalid', `不支持的动作：${String(input?.action)}`);
    const chapter = Number(input?.chapter);
    if (!Number.isInteger(chapter) || chapter < 1) throw new NovelError('novel_chapter_invalid', 'chapter 必须是正整数');
    const instruction = typeof input?.instruction === 'string' ? input.instruction.trim() : '';
    if (instruction.length > 1500) throw new NovelError('novel_instruction_too_long', '写作要求不得超过 1500 字');
    const sessionId = typeof input?.sessionId === 'string' ? input.sessionId.trim() : '';
    if (!sessionId) throw new NovelError('novel_session_required', '请先选择要使用的 DeepSeek 会话');
    return { action, chapter, instruction, sessionId };
  }

  async function start(workspace: string, input: NovelStartInput): Promise<Record<string, any>> {
    const root = workspacePath(workspace);
    ensureWorkspaceDir(root);
    const parsed = parseStartInput(input);
    const quick = input.quick === true;
    const expected = input.expectedStateRevision;
    const requestId = input.requestId;
    let requestRunId: string | undefined;
    if (quick) {
      if (parsed.action !== 'write_next' || typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 0
        || typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/u.test(requestId)) {
        throw new NovelError('novel_quick_request_invalid', '快捷生成需要合法的目标章号、作品进度和生成请求标识。');
      }
      requestRunId = `r-quick-${createHash('sha256').update(requestId).digest('hex').slice(0, 40)}`;
    }
    return withLock(`start:${root}`, async () => {
      if (quick && requestRunId && existsSync(runFile(root, requestRunId))) {
        const existing = readRun(root, requestRunId);
        if (existing.quickRequest?.id !== requestId || existing.quickRequest?.instruction !== parsed.instruction
          || existing.chapter !== parsed.chapter || existing.stateRevisionAtStart !== expected || existing.sessionId !== parsed.sessionId) {
          throw new NovelError('novel_quick_request_conflict', '该生成请求标识已用于不同的章节、会话或写作要求。');
        }
        return { run: snapshotRun(root, existing), runId: existing.runId, reused: true };
      }
      await options.assertSession?.(root, parsed.sessionId);
      const state = readNovelState(root);
      let quickRequest: NovelRunRecord['quickRequest'];
      let instruction = parsed.instruction;
      if (quick) {
        const template = await options.templateForRoot?.(root);
        const defaultInstruction = template && novelTemplateDefaultInstruction(template.templateId, template.templateVersion);
        if (!template || !defaultInstruction) throw new NovelError('novel_quick_template_required', '只有内置武侠模板作品支持快捷生成。');
        if (state.state_revision !== expected || state.last_chapter + 1 !== parsed.chapter) {
          throw new NovelError('state_revision_conflict', '作品进度已变化；请刷新确认下一目标章，不会自动顺延请求。');
        }
        quickRequest = { id: requestId as string, ...template, instruction };
        if (!instruction) instruction = defaultInstruction;
      }
      const runs = listRuns(root);
      const busy = runs.find((run) => ['queued', 'running', 'awaiting_commit'].includes(run.status));
      if (busy) {
        throw new NovelError('novel_run_busy', `当前工作区已有未完成的运行（${busy.runId} · ${busy.status}），请先处理或取消`, { runId: busy.runId, status: busy.status });
      }
      const pendingProjection = runs.find((run) => run.status === 'projection_pending');
      if (pendingProjection) {
        throw new NovelError('novel_projection_pending', `上一次提交的状态投影尚未完成（${pendingProjection.runId}），请先重建投影`, { runId: pendingProjection.runId });
      }
      if (parsed.action === 'review_chapter' || parsed.action === 'rewrite_chapter') {
        if (!findBodyChapter(root, parsed.chapter)) {
          throw new NovelError('novel_chapter_missing', `第 ${parsed.chapter} 章正文不存在`);
        }
      }
      const outline = readOutlineState(root, parsed.chapter);
      if (!outline.ready && !(quick && outline.reason === 'missing' && outline.candidates.length === 0)) {
        throw new NovelError('novel_brief_invalid', stageErrorMessage(outline), { outline });
      }

      const now = new Date();
      const run = createRun({
        runId: requestRunId || newRunId(now),
        action: parsed.action,
        chapter: parsed.chapter,
        instruction,
        sessionId: parsed.sessionId,
        stateRevisionAtStart: state.state_revision,
        now,
      });
      if (quickRequest) run.quickRequest = quickRequest;
      writeRun(root, run, now);
      launch(root, run.runId);
      return {
        run: snapshotRun(root, readRun(root, run.runId)),
        runId: run.runId,
      };
    });
  }

  async function resume(workspace: string, runId: string): Promise<Record<string, any>> {
    const root = workspacePath(workspace);
    ensureWorkspaceDir(root);
    if (!runId) throw new NovelError('novel_run_id_required', 'runId is required');
    return withLock(`start:${root}`, () => resumeRun(root, runId));
  }

  async function resumeRun(root: string, runId: string): Promise<Record<string, any>> {
    const run = readRun(root, runId);
    const key = activeKey(root, runId);
    if (activeControllers.has(key)) {
      throw new NovelError('novel_run_active', `运行 ${runId} 仍在进行中`);
    }
    if (run.status === 'awaiting_commit' || run.status === 'succeeded') {
      return { run: snapshotRun(root, run), runId: run.runId, resumed: false };
    }
    const other = listRuns(root).find((item) => item.runId !== runId && ['queued', 'running', 'awaiting_commit', 'projection_pending'].includes(item.status));
    if (other) throw new NovelError('novel_run_busy', `此作品已有未完成的运行（${other.runId}），请先处理或取消。`);
    if (run.quickRequest && run.status !== 'projection_pending') {
      const state = readNovelState(root);
      if (state.state_revision !== run.stateRevisionAtStart || state.last_chapter + 1 !== run.chapter) {
        throw new NovelError('state_revision_conflict', '作品进度已变化，不能继续此旧运行。请刷新后重新选择目标章。');
      }
    }
    if (run.action !== 'review_chapter' && !run.sessionId) {
      throw new NovelError('novel_session_required', '运行缺少会话，无法恢复 AI 阶段');
    }
    if (run.status !== 'projection_pending') await options.assertSession?.(root, run.sessionId);
    // 已完成 AI 阶段产物缺失时从该阶段重跑（不重复已完成的其他阶段）。
    if (run.stages.draft.status === 'succeeded' && !existsSync(join(root, '.novel', 'runs', runId, 'draft.md'))) {
      resetStagesFrom(run, 'draft');
    } else if (run.stages.checks.status === 'succeeded' && !existsSync(join(root, '.novel', 'runs', runId, 'checks.json'))) {
      resetStagesFrom(run, 'checks');
    } else if (run.stages.review.status === 'succeeded' && !existsSync(join(root, '.novel', 'runs', runId, 'review-verified.json'))) {
      resetStagesFrom(run, 'review');
    }
    const first = firstIncompleteStage(run) || 'brief';
    if (run.status !== 'projection_pending' && first !== 'commit' && first !== 'projection') {
      assertDispatchIdle(await readDispatchState(requireSessionController(ctx), run.sessionId, new AbortController().signal));
    }
    if (run.status !== 'projection_pending') {
      resetStagesFrom(run, first);
      // 如果前面是 commit succeeded 但 projection 没开始，resetStagesFrom(projection) 不会动 commit
    }
    run.status = 'running';
    run.error = undefined;
    run.currentStage = first;
    touchRun(root, run, 'resume', `from ${first}`);
    launch(root, runId);
    return { run: snapshotRun(root, readRun(root, runId)), runId, resumed: true };
  }

  async function cancel(workspace: string, runId: string): Promise<Record<string, any>> {
    const root = workspacePath(workspace);
    ensureWorkspaceDir(root);
    if (!runId) throw new NovelError('novel_run_id_required', 'runId is required');
    const run = readRun(root, runId);
    const key = activeKey(root, runId);
    const controller = activeControllers.get(key);
    if (controller) {
      controller.abort('user-cancelled');
      const active = activePromises.get(key);
      if (active) await Promise.race([active, delay(400)]);
    } else if (run.status === 'queued' || run.status === 'running') {
      cancelRunRecord(root, runId);
    } else if (['succeeded', 'failed', 'cancelled', 'projection_pending', 'awaiting_commit'].includes(run.status)) {
      if (run.status === 'awaiting_commit') {
        throw new NovelError('novel_run_not_cancellable', '运行已进入等待作者裁决，不能取消；可直接关闭或等待处理');
      }
      return { run: snapshotRun(root, readRun(root, runId)), runId, cancelled: run.status === 'cancelled' };
    }
    const after = readRun(root, runId);
    return { run: snapshotRun(root, after), runId, cancelled: after.status === 'cancelled' };
  }

  async function commit(workspace: string, input: {
    runId: unknown;
    expectedStateRevision: unknown;
    acceptedArtifact?: unknown;
    waivers?: unknown;
    delta?: unknown;
    retconOfChapter?: unknown;
  }): Promise<Record<string, any>> {
    const root = workspacePath(workspace);
    ensureWorkspaceDir(root);
    const runId = typeof input?.runId === 'string' ? input.runId.trim() : '';
    if (!runId) throw new NovelError('novel_run_id_required', 'runId is required');
    const expectedStateRevision = Number(input?.expectedStateRevision);
    if (!Number.isInteger(expectedStateRevision)) throw new NovelError('novel_expected_revision_required', 'expectedStateRevision 必须是非负整数');
    const acceptedArtifact = input?.acceptedArtifact === 'revision.md'
      ? 'revision.md'
      : input?.acceptedArtifact === 'draft.md'
        ? 'draft.md'
        : undefined;
    const retcon = input?.retconOfChapter === undefined || input?.retconOfChapter === null
      ? undefined
      : Number(input.retconOfChapter);

    return withLock(`commit:${root}`, async () => {
      const result = commitNovelState({
        rootDir: root,
        runId,
        expectedStateRevision,
        ...(acceptedArtifact ? { acceptedArtifact } : {}),
        waivers: input?.waivers,
        delta: input?.delta,
        ...(retcon !== undefined ? { retconOfChapter: retcon } : {}),
      });
      let run = readRun(root, runId);
      const alreadyCommitted = run.commitId === result.record.commitId && run.stages.commit.status === 'succeeded';
      if (!alreadyCommitted) {
        run.commitId = result.record.commitId;
        run.acceptedArtifact = result.record.acceptedArtifact;
        run.acceptedHashes = { ...(run.acceptedHashes || {}), [result.record.acceptedArtifact]: result.record.contentHash };
        run.waivers = result.record.waivers;
        markStage(run, 'commit', 'succeeded', { summary: `commit ${result.record.commitId} · rev ${result.record.previousRevision} → ${result.record.newRevision}` });
        run.currentStage = 'projection';
        run.status = 'running';
        run.error = undefined;
        touchRun(root, run, 'commit:ok', result.record.commitId);
        await applyProjectionAfterCommit(root, run, result.state);
      }
      run = readRun(root, runId);
      return {
        run: snapshotRun(root, run),
        commit: result.record,
        idempotent: result.idempotent,
        stateRevision: readNovelState(root).state_revision,
        checks: result.checks,
      };
    });
  }

  async function applyProjectionAfterCommit(root: string, run: NovelRunRecord, state: NovelState): Promise<void> {
    markStage(run, 'projection', 'running');
    touchRun(root, run, 'stage:start', 'projection');
    try {
      const result = writeProjection(root, state);
      markStage(run, 'projection', 'succeeded', { summary: `投影 ${result.written.length} 个文件 · rev ${state.state_revision}` });
      run.status = 'succeeded';
      run.currentStage = 'projection';
      run.error = undefined;
      touchRun(root, run, 'stage:end', 'projection');
    } catch (error) {
      const info = novelErrorPayload(error);
      markStage(run, 'projection', 'failed', { code: info.code, error: info.message });
      run.status = 'projection_pending';
      run.error = { code: 'novel_projection_failed', message: info.message, stage: 'projection' };
      touchRun(root, run, 'stage:failed', info.message);
    }
  }

  async function rebuild(workspace: string, runId?: string): Promise<Record<string, any>> {
    const root = workspacePath(workspace);
    ensureWorkspaceDir(root);
    const state = readNovelState(root);
    let written: string[] = [];
    try {
      written = writeProjection(root, state).written;
    } catch (error) {
      throw new NovelError('novel_projection_failed', `投影重建失败：${error instanceof Error ? error.message : String(error)}`);
    }
    let updatedRun: NovelRunRecord | null = null;
    const runs = listRuns(root);
    const target = runId
      ? runs.find((run) => run.runId === runId) || null
      : runs.find((run) => run.status === 'projection_pending') || null;
    if (target && target.status === 'projection_pending') {
      target.stages.projection = { status: 'succeeded', summary: `rebuild · rev ${state.state_revision}`, endedAt: new Date().toISOString() };
      target.status = 'succeeded';
      target.currentStage = 'projection';
      target.error = undefined;
      touchRun(root, target, 'projection:rebuilt');
      updatedRun = target;
    }
    return {
      written,
      stateRevision: state.state_revision,
      run: updatedRun ? snapshotRun(root, updatedRun) : null,
    };
  }

  return {
    assertEditorWritable,
    status(workspace: string) {
      return buildStatus(workspacePath(workspace));
    },
    runStatus(workspace: string, runId?: string) {
      const root = workspacePath(workspace);
      ensureWorkspaceDir(root);
      const runs = currentRuns(root);
      let run: Record<string, any> | null = null;
      if (runId) run = runs.find((item) => item.runId === runId) || snapshotRun(root, readRun(root, runId));
      else run = runs[0] || null;
      return { run, runs };
    },
    /** True while a chapter run is queued, running, awaiting commit or has a pending projection. */
    hasActiveRun(workspace: string): boolean {
      const root = workspacePath(workspace);
      if (!root || !existsSync(root)) return false;
      return listRuns(root).some((run) => ACTIVE_RUN_STATUSES.includes(run.status));
    },
    start,
    resume,
    cancel,
    commit,
    rebuild,
  };
}
