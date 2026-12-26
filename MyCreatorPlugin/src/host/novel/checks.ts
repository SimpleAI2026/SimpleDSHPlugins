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
import {
  analyzeScriptText,
  estimateScriptDuration,
  END_MARKER_RE,
  type ScriptAnalysis,
} from './script-format.ts';

export type CheckRule =
  | 'length'
  | 'truncation'
  | 'repetition'
  | 'placeholder_leak'
  | 'brief_contract'
  | 'file_tamper'
  | 'state_drift'
  | 'duration';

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

export interface CheckScriptDurationStats {
  estMinSeconds: number;
  estMaxSeconds: number;
  midpointSeconds: number;
  targetMinSeconds: number;
  targetMaxSeconds: number;
  speechZhUnits: number;
  speechEnWords: number;
  songZhUnits: number;
  songEnWords: number;
  actionBeats: number;
  screenChars: number;
  sceneCount: number;
}

export interface CheckStats {
  chars: number;
  paragraphs: number;
  repetitionRatio: number;
  scriptDuration?: CheckScriptDurationStats;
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
const SCRIPT_SENTENCE_END = /[。！？!?…」』”’.]$/u;
const PLACEHOLDER_RE = /TODO|TBD|待补充|在此撰写|在此填写|占位|第\s*[XxNn]\s*章|待写|请填写|在此写作/gu;

export function resolveChapterMinWords(state: NovelState | null | undefined): number {
  const configured = Number(state?.book?.min_words_per_chapter);
  if (Number.isFinite(configured) && configured > 0) return configured;
  const script = state?.book?.script;
  if (script) {
    if (script.durationTier === '5m') return 1000;
    if (script.durationTier === '10m') return 2200;
    return 80;
  }
  return 2000;
}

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

function checkScriptTruncation(text: string, path: string): CheckIssue[] {
  const normalized = normalizeText(text);
  const errors: CheckIssue[] = [];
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

  const rawLines = normalized.split('\n');
  let end = rawLines.length;
  while (end > 0 && !(rawLines[end - 1] ?? '').trim()) end -= 1;
  let stripped = 0;
  while (end > 0 && stripped < 2 && END_MARKER_RE.test((rawLines[end - 1] ?? '').trim())) {
    end -= 1;
    stripped += 1;
    while (end > 0 && !(rawLines[end - 1] ?? '').trim()) end -= 1;
  }
  let tailText = rawLines.slice(0, end).join('\n').trimEnd();
  while (tailText.endsWith('**')) tailText = tailText.slice(0, -2).trimEnd();
  if (!tailText) {
    if (normalized.trim()) {
      addIssue(errors, 'truncation', '剧本缺少结束标记之前的正文内容', [
        { path, offset: Math.max(0, normalized.trimEnd().length - 1), excerpt: normalized.trim().slice(0, 40) },
      ]);
    }
    return errors;
  }
  const last = tailText.slice(-1);
  if (!SCRIPT_SENTENCE_END.test(last)) {
    const offset = normalized.lastIndexOf(last, normalized.trimEnd().length - 1);
    addIssue(errors, 'truncation', `剧本结尾停在「${last}」，疑似截断（需要句末标点、闭合引号或剧本结束标记）`, [
      { ...evidenceFor(normalized, Math.max(0, offset), path, 30), offset: Math.max(0, offset) },
    ]);
  }
  return errors;
}

function checkScriptRepetition(analysis: ScriptAnalysis, normalized: string, path: string): { issues: CheckIssue[]; ratio: number; paragraphs: number } {
  const issues: CheckIssue[] = [];
  const lines = analysis.repetitionLines;
  const seen = new Map<string, number>();
  for (const item of lines) {
    const compact = item.text.replace(/\s+/g, '');
    if (compact.length < 20) continue;
    const count = (seen.get(compact) || 0) + 1;
    seen.set(compact, count);
    if (count === 2) {
      const trimStart = item.text.length - item.text.trimStart().length;
      const offset = item.startOffset + trimStart;
      issues.push({
        rule: 'repetition',
        message: `剧本重复段落（非唱段/场景头，≥20 字）出现多次：${compact.slice(0, 24)}…`,
        evidence: [{ path, line: item.lineNumber, offset, excerpt: item.text.trim().slice(0, 40) }],
      });
    }
  }

  const sourceChars: string[] = [];
  const originOffsets: number[] = [];
  for (const item of lines) {
    for (let i = 0; i < item.text.length; i += 1) {
      const ch = item.text[i] ?? '';
      if (/\s/u.test(ch)) continue;
      sourceChars.push(ch);
      originOffsets.push(item.startOffset + i);
    }
  }
  const source = sourceChars.join('');
  const size = 12;
  let ratio = 0;
  if (source.length >= size) {
    const seenGrams = new Map<string, number>();
    let repeated = 0;
    let firstOffset: number | null = null;
    for (let i = 0; i + size <= source.length; i += 1) {
      const gram = source.slice(i, i + size);
      const hit = seenGrams.get(gram);
      if (hit !== undefined) {
        repeated += 1;
        if (firstOffset === null) firstOffset = i;
      } else {
        seenGrams.set(gram, i);
      }
    }
    const total = Math.max(0, source.length - size + 1);
    ratio = total > 0 ? repeated / total : 0;
    if (ratio > 0.15 && firstOffset !== null) {
      const originalOffset = originOffsets[firstOffset] ?? 0;
      issues.push({
        rule: 'repetition',
        message: `剧本 12-gram 重复率 ${(ratio * 100).toFixed(1)}% 超过 15%，疑似退化`,
        evidence: [evidenceFor(normalized, originalOffset, path)],
      });
    }
  }
  return { issues, ratio, paragraphs: lines.length };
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

  const scriptProfile = state?.book?.script;
  const minWords = resolveChapterMinWords(state);
  const chars = countReadableChars(normalized);
  if (chars < minWords) {
    addIssue(errors, 'length', `去空白字数 ${chars} 低于下限 ${minWords}`, [{
      path,
      offset: 0,
      excerpt: `chars=${chars}<${minWords}`,
    }]);
  }
  let repetition: { issues: CheckIssue[]; ratio: number; paragraphs: number };
  let scriptDurationStats: CheckScriptDurationStats | undefined;
  if (scriptProfile) {
    errors.push(...checkScriptTruncation(normalized, path));
    const analysis = analyzeScriptText(normalized, scriptProfile.format);
    repetition = checkScriptRepetition(analysis, normalized, path);
    const estimate = estimateScriptDuration(analysis, scriptProfile);
    scriptDurationStats = {
      ...estimate,
      speechZhUnits: analysis.speechZhUnits,
      speechEnWords: analysis.speechEnWords,
      songZhUnits: analysis.songZhUnits,
      songEnWords: analysis.songEnWords,
      actionBeats: analysis.actionBeats,
      screenChars: analysis.screenChars,
      sceneCount: analysis.sceneCount,
    };
    if (estimate.midpointSeconds < estimate.targetMinSeconds || estimate.midpointSeconds > estimate.targetMaxSeconds) {
      addIssue(warnings, 'duration',
        `剧本时长估算约 ${estimate.estMinSeconds}–${estimate.estMaxSeconds} 秒（中点 ${estimate.midpointSeconds} 秒），偏离目标窗口 ${estimate.targetMinSeconds}–${estimate.targetMaxSeconds} 秒。估算基于净台词 ${analysis.speechZhUnits} 字、动作拍 ${analysis.actionBeats} 个及设定语速参数，非实测成片时长；建议压缩过场/重复对白或补充有效动作节拍，作者确认估算合理可不处理。`,
        [{ path, line: 1, offset: 0, excerpt: `est=${estimate.estMinSeconds}-${estimate.estMaxSeconds}s mid=${estimate.midpointSeconds}s` }],
      );
    }
  } else {
    errors.push(...checkTruncation(normalized, path));
    repetition = checkRepetition(normalized, path);
  }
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
      ...(scriptDurationStats ? { scriptDuration: scriptDurationStats } : {}),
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
