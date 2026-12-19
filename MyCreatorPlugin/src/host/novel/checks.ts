/**
 * Layer 1 确定性质量门禁。所有规则为纯函数，不调用模型。
 * 输出 checks.json 的 errors / warnings 均带规则 id 与定位证据。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  normalizeText,
  contentHash,
  readBodyChapterText,
  tryReadNovelState,
} from './store.ts';
import type { NovelState } from './schema.ts';

export type CheckRule =
  | 'length'
  | 'truncation'
  | 'repetition'
  | 'placeholder_leak'
  | 'brief_contract'
  | 'file_tamper'
  | 'state_drift';

export interface CheckEvidence {
  path?: string;
  line?: number;
  offset?: number;
  excerpt?: string;
}

export interface CheckIssue {
  rule: CheckRule;
  message: string;
  evidence: CheckEvidence[];
}

export interface CheckStats {
  chars: number;
  paragraphs: number;
  repetitionRatio: number;
}

export interface CheckReport {
  schema_version: 1;
  runId?: string;
  chapter?: number;
  target: string;
  checkedAt: string;
  errors: CheckIssue[];
  warnings: CheckIssue[];
  stats: CheckStats;
}

const SENTENCE_END = /[。！？!?…」』”’]$/u;
const PLACEHOLDER_RE = /TODO|TBD|待补充|在此撰写|在此填写|占位|第\s*[XxNn]\s*章|待写|请填写|在此写作/gu;

export function countReadableChars(text: string): number {
  return normalizeText(text).replace(/\s+/g, '').length;
}

function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function evidenceFor(text: string, offset: number, path?: string, span = 60): CheckEvidence {
  const normalized = normalizeText(text);
  const start = Math.max(0, offset);
  const excerpt = normalized.slice(start, start + span).replace(/\n/g, '⏎');
  return {
    ...(path ? { path } : {}),
    line: lineAt(normalized, start),
    offset: start,
    excerpt,
  };
}

function addIssue(issues: CheckIssue[], rule: CheckRule, message: string, evidence: CheckEvidence[]): void {
  issues.push({ rule, message, evidence });
}

export function checkTruncation(text: string, path?: string): CheckIssue[] {
  const normalized = normalizeText(text);
  const trimmed = normalized.trimEnd();
  const errors: CheckIssue[] = [];
  if (!trimmed) return errors;
  const last = trimmed.slice(-1);
  if (!SENTENCE_END.test(last)) {
    addIssue(errors, 'truncation', `结尾停在「${last}」，疑似截断（需要句末标点或闭合引号）`, [
      { ...evidenceFor(normalized, Math.max(0, trimmed.length - 30), path, 30), offset: Math.max(0, trimmed.length - 1) },
    ]);
  }
  const pairs: Array<[string, string]> = [['“', '”'], ['「', '」'], ['『', '』'], ['（', '）'], ['(', ')'], ['【', '】']];
  for (const [open, close] of pairs) {
    const openCount = [...normalized].filter((ch) => ch === open).length;
    const closeCount = [...normalized].filter((ch) => ch === close).length;
    if (openCount !== closeCount) {
      addIssue(errors, 'truncation', `引号/括号未闭合：${open} ${openCount} 个，${close} ${closeCount} 个`, [
        { ...(path ? { path } : {}), offset: 0, excerpt: `${open}${openCount} / ${close}${closeCount}` },
      ]);
    }
  }
  const asciiQuotes = [...normalized].filter((ch) => ch === '"').length;
  if (asciiQuotes % 2 !== 0) {
    addIssue(errors, 'truncation', '英文双引号未成对闭合', [{ ...(path ? { path } : {}), offset: 0, excerpt: '"' }]);
  }
  return errors;
}

function countGram(text: string, size: number): { total: number; repeated: number; ratio: number; firstOffset: number | null } {
  const source = text.replace(/\s+/g, '');
  if (source.length < size) return { total: 0, repeated: 0, ratio: 0, firstOffset: null };
  const seen = new Map<string, number>();
  let repeated = 0;
  let firstOffset: number | null = null;
  for (let i = 0; i + size <= source.length; i += 1) {
    const gram = source.slice(i, i + size);
    const hit = seen.get(gram);
    if (hit !== undefined) {
      repeated += 1;
      if (firstOffset === null) firstOffset = i;
    } else {
      seen.set(gram, i);
    }
  }
  const total = Math.max(0, source.length - size + 1);
  return { total, repeated, ratio: total > 0 ? repeated / total : 0, firstOffset };
}

export function checkRepetition(text: string, path?: string): { issues: CheckIssue[]; ratio: number; paragraphs: number } {
  const normalized = normalizeText(text);
  const issues: CheckIssue[] = [];
  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, '').trim())
    .filter((p) => p.length > 0);
  const seen = new Map<string, number>();
  for (const paragraph of paragraphs) {
    if (paragraph.length < 20) continue;
    const count = (seen.get(paragraph) || 0) + 1;
    seen.set(paragraph, count);
    if (count === 2) {
      const offset = normalized.indexOf(paragraph);
      issues.push({
        rule: 'repetition',
        message: `重复段落（≥20 字）出现多次：${paragraph.slice(0, 24)}…`,
        evidence: [{ ...evidenceFor(normalized, Math.max(0, offset), path), offset: Math.max(0, offset) }],
      });
    }
  }
  const grams = countGram(normalized, 12);
  if (grams.ratio > 0.15) {
    issues.push({
      rule: 'repetition',
      message: `12-gram 重复率 ${(grams.ratio * 100).toFixed(1)}% 超过 15%，疑似退化`,
      evidence: [{
        ...evidenceFor(normalized, grams.firstOffset ?? 0, path),
        ...(grams.firstOffset === null ? {} : { offset: grams.firstOffset }),
      }],
    });
  }
  return { issues, ratio: grams.ratio, paragraphs: paragraphs.length };
}

export function checkPlaceholders(text: string, path?: string): CheckIssue[] {
  const normalized = normalizeText(text);
  const issues: CheckIssue[] = [];
  const seen = new Set<string>();
  for (const match of normalized.matchAll(PLACEHOLDER_RE)) {
    const hit = match[0];
    if (seen.has(hit)) continue;
    seen.add(hit);
    const offset = match.index ?? 0;
    issues.push({
      rule: 'placeholder_leak',
      message: `草稿残留模板/工程词「${hit}」`,
      evidence: [evidenceFor(normalized, offset, path)],
    });
  }
  return issues;
}

export function collectStateDriftWarnings(rootDir: string, state: NovelState): CheckIssue[] {
  const warnings: CheckIssue[] = [];
  for (const summary of state.chapter_summaries) {
    if (!summary.content_hash) continue;
    const body = readBodyChapterText(rootDir, summary.chapter);
    if (!body) {
      warnings.push({
        rule: 'state_drift',
        message: `第 ${summary.chapter} 章在 state.chapter_summaries 中有摘要，但正文文件缺失`,
        evidence: [],
      });
      continue;
    }
    if (contentHash(body.text) !== summary.content_hash) {
      warnings.push({
        rule: 'state_drift',
        message: `正文/${summary.chapter} 章与 state.json content_hash 不一致（手改正文后状态可能过期）`,
        evidence: [{ path: body.path, offset: 0, excerpt: summary.content_hash }],
      });
    }
  }
  return warnings;
}

export interface DeterministicCheckInput {
  rootDir?: string;
  text: string;
  chapter?: number;
  runId?: string;
  target?: string;
  state?: NovelState | null;
  checkedAt?: string;
  briefIssue?: string;
  tamperChanges?: string[];
  path?: string;
}

export function runDeterministicChecks(input: DeterministicCheckInput): CheckReport {
  const normalized = normalizeText(input.text);
  const state = input.state ?? (input.rootDir && existsSync(join(input.rootDir, '追踪', 'state.json'))
    ? tryReadNovelState(input.rootDir).state
    : null);
  const path = input.path || input.target || 'draft.md';
  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];

  const minWords = state?.book?.min_words_per_chapter && Number(state.book.min_words_per_chapter) > 0
    ? Number(state.book.min_words_per_chapter)
    : 2000;
  const chars = countReadableChars(normalized);
  if (chars < minWords) {
    addIssue(errors, 'length', `去空白字数 ${chars} 低于下限 ${minWords}`, [{
      path,
      offset: 0,
      excerpt: `chars=${chars}<${minWords}`,
    }]);
  }
  errors.push(...checkTruncation(normalized, path));
  const repetition = checkRepetition(normalized, path);
  errors.push(...repetition.issues);
  errors.push(...checkPlaceholders(normalized, path));

  if (input.briefIssue) {
    addIssue(errors, 'brief_contract', input.briefIssue, [{ path: input.briefIssue }]);
  }
  if (input.tamperChanges && input.tamperChanges.length > 0) {
    addIssue(errors, 'file_tamper', `阶段期间受保护文件发生变化：${input.tamperChanges.join('、')}`, [{
      path: input.tamperChanges[0],
      offset: 0,
      excerpt: input.tamperChanges.join(', '),
    }]);
  }
  if (input.rootDir && state) {
    warnings.push(...collectStateDriftWarnings(input.rootDir, state));
  }

  return {
    schema_version: 1,
    ...(input.runId ? { runId: input.runId } : {}),
    ...(input.chapter !== undefined ? { chapter: input.chapter } : {}),
    target: input.target || path,
    checkedAt: input.checkedAt || new Date().toISOString(),
    errors,
    warnings,
    stats: {
      chars,
      paragraphs: repetition.paragraphs,
      repetitionRatio: Number(repetition.ratio.toFixed(4)),
    },
  };
}

export function summarizeChecks(report: CheckReport): { errors: number; warnings: number; rules: Record<string, number> } {
  const rules: Record<string, number> = {};
  for (const issue of [...report.errors, ...report.warnings]) {
    rules[issue.rule] = (rules[issue.rule] || 0) + 1;
  }
  return { errors: report.errors.length, warnings: report.warnings.length, rules };
}
