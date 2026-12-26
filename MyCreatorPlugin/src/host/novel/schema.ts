/**
 * MyCreator 小说流水线 v1 数据契约。
 *
 * 这里只做轻量、确定性的 schema 校验，不引入额外依赖。
 * state.json 是唯一权威状态；派生视图与索引永远由 state.json / 正文重算。
 */

export const NOVEL_SCHEMA_VERSION = 1 as const;
export const NOVEL_STAGE_ORDER = ['brief', 'context_pack', 'draft', 'checks', 'review', 'commit', 'projection'] as const;
export type NovelStageId = (typeof NOVEL_STAGE_ORDER)[number];

export const STAGE_STATUSES = ['pending', 'running', 'succeeded', 'failed', 'skipped', 'waiting'] as const;
export type NovelStageStatus = (typeof STAGE_STATUSES)[number];

export const RUN_STATUSES = ['queued', 'running', 'awaiting_commit', 'succeeded', 'failed', 'cancelled', 'projection_pending'] as const;
export type NovelRunStatus = (typeof RUN_STATUSES)[number];

export const RUN_ACTIONS = ['write_next', 'rewrite_chapter', 'review_chapter'] as const;
export type NovelRunAction = (typeof RUN_ACTIONS)[number];

export const FORESHADOW_STATUSES = ['open', 'progressing', 'deferred', 'resolved', 'superseded'] as const;
export type ForeshadowStatus = (typeof FORESHADOW_STATUSES)[number];
export const FORESHADOW_IMPORTANCE = ['low', 'medium', 'high'] as const;
export type ForeshadowImportance = (typeof FORESHADOW_IMPORTANCE)[number];
export const REVEAL_STATUSES = ['hidden', 'partial', 'revealed'] as const;
export type RevealStatus = (typeof REVEAL_STATUSES)[number];

export const REVIEW_SEVERITIES = ['blocker', 'major', 'minor'] as const;
export type ReviewSeverity = (typeof REVIEW_SEVERITIES)[number];
export const REVIEW_CATEGORIES = ['setting', 'timeline', 'continuity', 'character', 'logic', 'foreshadow', 'style'] as const;
export type ReviewCategory = (typeof REVIEW_CATEGORIES)[number];

import { isScriptDurationTier, isScriptFormatKind, type ScriptBookProfile } from '../../shared/novel-script.ts';

export interface NovelBookConfig {
  title?: string;
  min_words_per_chapter?: number;
  target_words_per_chapter?: number;
  context_budget_chars?: number;
  script?: ScriptBookProfile;
  [key: string]: unknown;
}

export interface CharacterSnapshot {
  as_of_chapter: number;
  identity?: string;
  location?: string;
  goal?: string;
  state?: string;
  abilities_resources?: string;
  relationships?: Record<string, string>;
  knowledge?: string[];
  open_threads?: string[];
  [key: string]: unknown;
}

export interface Foreshadow {
  id: string;
  title: string;
  status: ForeshadowStatus;
  planted_chapter?: number;
  planned_payoff_chapter?: number;
  importance?: ForeshadowImportance;
  notes?: string;
  resolved_chapter?: number;
  [key: string]: unknown;
}

export interface TimelineEvent {
  id: string;
  chapter: number;
  objective_fact: string;
  reader_knowledge: string;
  reveal_status: RevealStatus;
  [key: string]: unknown;
}

export interface ChapterSummary {
  chapter: number;
  summary: string;
  content_hash?: string;
  state_revision?: number;
  [key: string]: unknown;
}

export interface NovelState {
  schema_version: 1;
  state_revision: number;
  last_chapter: number;
  book: NovelBookConfig;
  character_snapshots: Record<string, CharacterSnapshot>;
  foreshadows: Foreshadow[];
  timeline_events: TimelineEvent[];
  constraints: string[];
  next_chapter_commitments: string[];
  chapter_summaries: ChapterSummary[];
  [key: string]: unknown;
}

export interface DeltaCharacterChange {
  name: string;
  changes: Record<string, unknown>;
}

export interface DeltaForeshadowChange {
  action: 'upsert' | 'advance' | 'resolve' | 'abandon';
  id: string;
  [key: string]: unknown;
}

export interface NovelDelta {
  schema_version?: 1;
  chapter_summary: string;
  character_changes: DeltaCharacterChange[];
  foreshadow_changes: DeltaForeshadowChange[];
  timeline_events: TimelineEvent[];
  constraints: string[];
  next_chapter_commitments: string[];
}

export interface NovelValidation {
  ok: boolean;
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isPositiveRangeTuple(value: unknown): boolean {
  return Array.isArray(value) && value.length === 2
    && isPositiveNumber(value[0]) && isPositiveNumber(value[1])
    && (value[0] as number) <= (value[1] as number);
}

function validateScriptBookConfig(value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push('book.script 必须是对象');
    return;
  }
  if (!isScriptFormatKind(value.format)) errors.push(`book.script.format 必须是 ${['scene-beat', 'hollywood-spec'].join(' 或 ')}`);
  if (!isScriptDurationTier(value.durationTier)) errors.push('book.script.durationTier 必须是 15-30s、5m 或 10m');
  if (!isRecord(value.targetSeconds)
    || !isPositiveNumber(value.targetSeconds.min) || !isPositiveNumber(value.targetSeconds.max)
    || value.targetSeconds.min > value.targetSeconds.max) {
    errors.push('book.script.targetSeconds 必须是 min<=max 的正数区间');
  }
  if (!isPositiveRangeTuple(value.speechCharsPerSecond)) {
    errors.push('book.script.speechCharsPerSecond 必须是递增正数二元组');
  }
  if (!isPositiveRangeTuple(value.actionBeatSeconds)) {
    errors.push('book.script.actionBeatSeconds 必须是递增正数二元组');
  }
  for (const key of ['speechEnWordsPerSecond', 'songCharsPerSecond', 'onScreenCharsPerSecond'] as const) {
    if (value[key] !== undefined && !isPositiveRangeTuple(value[key])) {
      errors.push(`book.script.${key} 必须是递增正数二元组`);
    }
  }
}

/** 允许枚举值外的历史脏数据？不：枚举非法必须确定性拒绝。 */
export function validateNovelState(value: unknown): NovelValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['state 必须是 JSON 对象'] };
  if (value.schema_version !== NOVEL_SCHEMA_VERSION) errors.push(`schema_version 必须为 ${NOVEL_SCHEMA_VERSION}`);
  if (!isNonNegativeInt(value.state_revision)) errors.push('state_revision 必须是非负整数');
  if (!isNonNegativeInt(value.last_chapter)) errors.push('last_chapter 必须是非负整数');
  if (!isRecord(value.book)) {
    errors.push('book 必须是对象');
  } else {
    if (value.book.title !== undefined && typeof value.book.title !== 'string') errors.push('book.title 必须是字符串');
    if (value.book.min_words_per_chapter !== undefined && !isPositiveNumber(value.book.min_words_per_chapter)) {
      errors.push('book.min_words_per_chapter 必须是正数');
    }
    if (value.book.target_words_per_chapter !== undefined && !isPositiveNumber(value.book.target_words_per_chapter)) {
      errors.push('book.target_words_per_chapter 必须是正数');
    }
    if (value.book.context_budget_chars !== undefined && !isPositiveNumber(value.book.context_budget_chars)) {
      errors.push('book.context_budget_chars 必须是正数');
    }
    if (value.book.script !== undefined) validateScriptBookConfig(value.book.script, errors);
  }

  if (!isRecord(value.character_snapshots)) {
    errors.push('character_snapshots 必须是对象');
  } else {
    for (const [name, snapshot] of Object.entries(value.character_snapshots)) {
      if (!isRecord(snapshot)) {
        errors.push(`character_snapshots.${name} 必须是对象`);
        continue;
      }
      if (!isNonNegativeInt(snapshot.as_of_chapter)) errors.push(`character_snapshots.${name}.as_of_chapter 必须是非负整数`);
      for (const field of ['identity', 'location', 'goal', 'state', 'abilities_resources']) {
        if (snapshot[field] !== undefined && typeof snapshot[field] !== 'string') {
          errors.push(`character_snapshots.${name}.${field} 必须是字符串`);
        }
      }
      if (snapshot.relationships !== undefined) {
        if (!isRecord(snapshot.relationships) || !Object.values(snapshot.relationships).every((v) => typeof v === 'string')) {
          errors.push(`character_snapshots.${name}.relationships 必须是字符串映射`);
        }
      }
      for (const field of ['knowledge', 'open_threads']) {
        if (snapshot[field] !== undefined && !isStringArray(snapshot[field])) {
          errors.push(`character_snapshots.${name}.${field} 必须是字符串数组`);
        }
      }
    }
  }

  if (!Array.isArray(value.foreshadows)) {
    errors.push('foreshadows 必须是数组');
  } else {
    value.foreshadows.forEach((item: unknown, index: number) => {
      if (!isRecord(item)) {
        errors.push(`foreshadows[${index}] 必须是对象`);
        return;
      }
      if (typeof item.id !== 'string' || !item.id) errors.push(`foreshadows[${index}].id 必须是非空字符串`);
      if (typeof item.title !== 'string') errors.push(`foreshadows[${index}].title 必须是字符串`);
      if (!FORESHADOW_STATUSES.includes(item.status)) errors.push(`foreshadows[${index}].status 非法`);
      if (item.planted_chapter !== undefined && !isNonNegativeInt(item.planted_chapter)) {
        errors.push(`foreshadows[${index}].planted_chapter 必须是非负整数`);
      }
      if (item.planned_payoff_chapter !== undefined && !isNonNegativeInt(item.planned_payoff_chapter)) {
        errors.push(`foreshadows[${index}].planned_payoff_chapter 必须是非负整数`);
      }
      if (item.importance !== undefined && !FORESHADOW_IMPORTANCE.includes(item.importance)) {
        errors.push(`foreshadows[${index}].importance 非法`);
      }
    });
  }

  if (!Array.isArray(value.timeline_events)) {
    errors.push('timeline_events 必须是数组');
  } else {
    value.timeline_events.forEach((item: unknown, index: number) => {
      if (!isRecord(item)) {
        errors.push(`timeline_events[${index}] 必须是对象`);
        return;
      }
      if (typeof item.id !== 'string' || !item.id) errors.push(`timeline_events[${index}].id 必须是非空字符串`);
      if (!isNonNegativeInt(item.chapter)) errors.push(`timeline_events[${index}].chapter 必须是非负整数`);
      if (typeof item.objective_fact !== 'string') errors.push(`timeline_events[${index}].objective_fact 必须是字符串`);
      if (typeof item.reader_knowledge !== 'string') errors.push(`timeline_events[${index}].reader_knowledge 必须是字符串`);
      if (!REVEAL_STATUSES.includes(item.reveal_status)) errors.push(`timeline_events[${index}].reveal_status 非法`);
    });
  }

  if (!isStringArray(value.constraints)) errors.push('constraints 必须是字符串数组');
  if (!isStringArray(value.next_chapter_commitments)) errors.push('next_chapter_commitments 必须是字符串数组');
  if (!Array.isArray(value.chapter_summaries)) {
    errors.push('chapter_summaries 必须是数组');
  } else {
    value.chapter_summaries.forEach((item: unknown, index: number) => {
      if (!isRecord(item)) {
        errors.push(`chapter_summaries[${index}] 必须是对象`);
        return;
      }
      if (!isNonNegativeInt(item.chapter)) errors.push(`chapter_summaries[${index}].chapter 必须是非负整数`);
      if (typeof item.summary !== 'string') errors.push(`chapter_summaries[${index}].summary 必须是字符串`);
      if (item.content_hash !== undefined && typeof item.content_hash !== 'string') {
        errors.push(`chapter_summaries[${index}].content_hash 必须是字符串`);
      }
      if (item.state_revision !== undefined && !isNonNegativeInt(item.state_revision)) {
        errors.push(`chapter_summaries[${index}].state_revision 必须是非负整数`);
      }
    });
  }

  return { ok: errors.length === 0, errors };
}

export function validateDelta(value: unknown): NovelValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['delta 必须是 JSON 对象'] };
  if (value.schema_version !== undefined && value.schema_version !== 1) errors.push('delta.schema_version 必须为 1');
  if (typeof value.chapter_summary !== 'string' || !value.chapter_summary.trim()) errors.push('chapter_summary 必须是非空字符串');
  if (!Array.isArray(value.character_changes)) {
    errors.push('character_changes 必须是数组');
  } else {
    value.character_changes.forEach((item: unknown, index: number) => {
      if (!isRecord(item) || typeof item.name !== 'string' || !item.name.trim()) {
        errors.push(`character_changes[${index}].name 必须是非空字符串`);
        return;
      }
      if (!isRecord(item.changes)) errors.push(`character_changes[${index}].changes 必须是对象`);
    });
  }
  if (!Array.isArray(value.foreshadow_changes)) {
    errors.push('foreshadow_changes 必须是数组');
  } else {
    value.foreshadow_changes.forEach((item: unknown, index: number) => {
      if (!isRecord(item)) {
        errors.push(`foreshadow_changes[${index}] 必须是对象`);
        return;
      }
      if (!['upsert', 'advance', 'resolve', 'abandon'].includes(String(item.action))) {
        errors.push(`foreshadow_changes[${index}].action 非法`);
      }
      if (typeof item.id !== 'string' || !item.id) errors.push(`foreshadow_changes[${index}].id 必须是非空字符串`);
      if (item.status !== undefined && !FORESHADOW_STATUSES.includes(item.status)) {
        errors.push(`foreshadow_changes[${index}].status 非法`);
      }
    });
  }
  if (!Array.isArray(value.timeline_events)) {
    errors.push('timeline_events 必须是数组');
  } else {
    value.timeline_events.forEach((item: unknown, index: number) => {
      if (!isRecord(item)) {
        errors.push(`timeline_events[${index}] 必须是对象`);
        return;
      }
      if (typeof item.id !== 'string' || !item.id) errors.push(`timeline_events[${index}].id 必须是非空字符串`);
      if (item.chapter !== undefined && !isNonNegativeInt(item.chapter)) errors.push(`timeline_events[${index}].chapter 必须是非负整数`);
      if (typeof item.objective_fact !== 'string') errors.push(`timeline_events[${index}].objective_fact 必须是字符串`);
      if (item.reader_knowledge !== undefined && typeof item.reader_knowledge !== 'string') {
        errors.push(`timeline_events[${index}].reader_knowledge 必须是字符串`);
      }
      if (!REVEAL_STATUSES.includes(item.reveal_status)) errors.push(`timeline_events[${index}].reveal_status 非法`);
    });
  }
  if (!isStringArray(value.constraints)) errors.push('constraints 必须是字符串数组');
  if (!isStringArray(value.next_chapter_commitments)) errors.push('next_chapter_commitments 必须是字符串数组');
  return { ok: errors.length === 0, errors };
}

/** 细纲文件名 → 章号（支持任意前导零；细纲.md 仅作为第 1 章候选）。 */
export function parseOutlineChapter(fileName: string): number | null {
  const base = String(fileName).replace(/\\/g, '/').split('/').pop() || '';
  if (base === '细纲.md') return 1;
  const match = base.match(/^细纲_?第\s*0*(\d+)\s*章.*\.md$/u);
  if (!match) return null;
  const chapter = Number.parseInt(match[1] || '', 10);
  return Number.isFinite(chapter) && chapter > 0 ? chapter : null;
}

/** 正文章节文件名 → 章号。仅识别 `第N章*.md` 与根级 `正文.md`。 */
export function parseChapterFileName(fileName: string): number | null {
  const norm = String(fileName).replace(/\\/g, '/');
  const base = norm.split('/').pop() || '';
  if (base === '正文.md') return 1;
  const match = base.match(/^第\s*0*(\d+)\s*章.*\.md$/u);
  if (!match) return null;
  const chapter = Number.parseInt(match[1] || '', 10);
  return Number.isFinite(chapter) && chapter > 0 ? chapter : null;
}

/** 用于「非空壳细纲」的正文计数：去标题、去占位标记与空白。 */
export function outlineBodyText(text: string): string {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/^#{1,6}[^\n]*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(TODO|TBD|待补充|在此撰写|在此填写|占位|待写|请填写|待细化|待展开)/gi, '')
    .replace(/^\s*[-*+]\s*/gm, '')
    .replace(/[>*_`~]/g, '')
    .replace(/\s+/g, '');
}

export function outlineBodyChars(text: string): number {
  return outlineBodyText(text).length;
}

export function chapterFileName(chapter: number): string {
  const width = Math.max(3, String(chapter).length);
  return `正文/第${String(chapter).padStart(width, '0')}章.md`;
}

export function formatChapterLabel(chapter: number): string {
  return `第 ${String(chapter).padStart(3, '0')} 章`;
}
