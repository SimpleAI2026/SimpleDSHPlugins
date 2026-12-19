/**
 * 确定性上下文包组装：固定优先级 P0 指令 → P1 细纲 → P2 硬事实 →
 * P3 上一章结尾与最近摘要 → P4 可选片段。
 * 预算单位是「去空白字符数」，同一输入（除时间戳）产生字节级一致结果。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NovelError } from './errors.ts';
import { collectStateDriftWarnings } from './checks.ts';
import {
  contentHash,
  findOutlineCandidates,
  normalizeText,
  readBodyChapterText,
  readJsonFile,
  stateFile,
} from './store.ts';
import type { NovelState } from './schema.ts';

export type ContextPriority = 'P0' | 'P1' | 'P2' | 'P3' | 'P4';

export interface ContextSource {
  id: string;
  kind: string;
  path: string;
  priority: ContextPriority;
  hash: string;
  chars: number;
  included: boolean;
  reason: string;
  truncated?: boolean;
  section?: string;
  title?: string;
}

export interface ContextOmitted {
  path: string;
  section?: string;
  reason: string;
}

export interface ContextPackManifest {
  schema_version: 1;
  runId: string;
  chapter: number;
  stateRevision: number;
  generatedAt: string;
  budget: { unit: 'chars'; total: number; used: number };
  sources: ContextSource[];
  missing: string[];
  omitted: ContextOmitted[];
  warnings: string[];
}

export interface BuiltContextPack {
  manifest: ContextPackManifest;
  markdown: string;
}

export interface BuildContextPackInput {
  rootDir: string;
  state: NovelState;
  chapter: number;
  runId: string;
  instruction?: string;
  generatedAt?: string;
}

function chars(text: string): number {
  return normalizeText(text).replace(/\s+/g, '').length;
}

/** 按段落截断到预算；返回已处理文本与实际是否截断。 */
function clipByParagraphs(text: string, limit: number): { text: string; truncated: boolean } {
  const normalized = normalizeText(text).trim();
  if (chars(normalized) <= limit) return { text: normalized, truncated: false };
  const paragraphs = normalized.split(/\n{2,}/);
  const out: string[] = [];
  let used = 0;
  for (const paragraph of paragraphs) {
    const c = chars(paragraph);
    if (used + c > limit) {
      if (out.length === 0) {
        // 单段超长时按字符硬截断，保证确定性。
        const hard = normalized.replace(/\s+/g, '').slice(0, limit);
        return { text: hard, truncated: true };
      }
      break;
    }
    out.push(paragraph);
    used += c;
  }
  return { text: out.join('\n\n'), truncated: true };
}

function readOptionalText(path: string): string | null {
  if (!existsSync(path)) return null;
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function renderStateFacts(state: NovelState): string {
  const lines: string[] = [];
  const snapshots = Object.entries(state.character_snapshots || {});
  if (snapshots.length > 0) {
    lines.push('### 角色快照');
    for (const [name, snapshot] of snapshots) {
      const bits: string[] = [`- ${name}（截至第 ${snapshot.as_of_chapter} 章）`];
      for (const [key, label] of [
        ['identity', '身份'],
        ['location', '位置'],
        ['goal', '目标'],
        ['state', '状态'],
        ['abilities_resources', '能力/资源'],
      ] as const) {
        const value = snapshot[key];
        if (typeof value === 'string' && value.trim()) bits.push(`${label}：${value}`);
      }
      if (snapshot.knowledge && snapshot.knowledge.length > 0) bits.push(`knows：${snapshot.knowledge.join('；')}`);
      if (snapshot.open_threads && snapshot.open_threads.length > 0) bits.push(`未结线索：${snapshot.open_threads.join('；')}`);
      if (snapshot.relationships && Object.keys(snapshot.relationships).length > 0) {
        bits.push(`关系：${Object.entries(snapshot.relationships).map(([who, what]) => `${who}→${what}`).join('；')}`);
      }
      lines.push(bits.join('；'));
    }
  }
  if (state.constraints?.length) {
    lines.push('### 硬约束');
    for (const item of state.constraints) lines.push(`- ${item}`);
  }
  const openForeshadows = (state.foreshadows || []).filter((item) => item.status !== 'resolved' && item.status !== 'superseded');
  if (openForeshadows.length) {
    lines.push('### 未回收伏笔');
    for (const item of openForeshadows) {
      lines.push(`- ${item.id} ${item.title}（${item.status}${item.planned_payoff_chapter ? `，预计第 ${item.planned_payoff_chapter} 章回收` : ''}${item.importance ? `，${item.importance}` : ''}）${item.notes ? `：${item.notes}` : ''}`);
    }
  }
  if (state.next_chapter_commitments?.length) {
    lines.push('### 下一章承诺');
    for (const item of state.next_chapter_commitments) lines.push(`- ${item}`);
  }
  return lines.join('\n');
}

function renderRecentSummaries(state: NovelState, chapter: number): string {
  const rows = (state.chapter_summaries || [])
    .filter((item) => item.chapter < chapter)
    .sort((a, b) => a.chapter - b.chapter)
    .slice(-5);
  return rows.map((item) => `- 第 ${item.chapter} 章：${item.summary}`).join('\n');
}

export function buildContextPack(input: BuildContextPackInput): BuiltContextPack {
  const { rootDir, state, chapter, runId } = input;
  const totalBudget = Number.isFinite(Number(state.book?.context_budget_chars)) && Number(state.book?.context_budget_chars) > 0
    ? Number(state.book.context_budget_chars)
    : 12000;
  const generatedAt = input.generatedAt || new Date().toISOString();

  type Draft = {
    source: Omit<ContextSource, 'included' | 'chars' | 'reason' | 'truncated'>;
    text: string;
    mandatory: boolean;
    cap: number;
    absentReason?: string;
  };
  const drafts: Draft[] = [];
  const missing: string[] = [];
  const warnings: string[] = [];
  const omitted: ContextOmitted[] = [];
  const pushOptionalText = (
    meta: Omit<ContextSource, 'included' | 'chars' | 'reason' | 'truncated' | 'hash'> & { path: string },
    file: string,
    opts: { mandatory: boolean; cap: number; missingKey?: string; emptyReason?: string },
  ) => {
    const text = readOptionalText(file);
    if (text === null || !text.trim()) {
      if (opts.missingKey) missing.push(opts.missingKey);
      drafts.push({
        source: { ...meta, hash: contentHash('') },
        text: '',
        mandatory: false,
        cap: opts.cap,
        absentReason: opts.emptyReason || 'missing',
      });
      return;
    }
    drafts.push({
      source: { ...meta, hash: contentHash(text) },
      text: normalizeText(text),
      mandatory: opts.mandatory,
      cap: opts.cap,
    });
  };

  // P0 用户写作要求（可空，不编造）
  const instruction = normalizeText(input.instruction || '').trim();
  drafts.push({
    source: {
      id: 'instruction',
      kind: 'user_instruction',
      path: '(user)',
      priority: 'P0',
      hash: contentHash(instruction),
      title: '用户写作要求',
      section: 'instruction',
    },
    text: instruction,
    mandatory: instruction.length > 0,
    cap: 1500,
    ...(instruction.length === 0 ? { absentReason: 'not_provided' } : {}),
  });

  // P1 目标章细纲（必含；缺失直接失败）
  const outlineMatches = findOutlineCandidates(rootDir, chapter);
  if (outlineMatches.length === 0) {
    throw new NovelError('novel_outline_missing', `缺少第 ${chapter} 章细纲（大纲/细纲_第${String(chapter).padStart(3, '0')}章.md）`);
  }
  if (outlineMatches.length > 1) {
    throw new NovelError('novel_outline_ambiguous', `第 ${chapter} 章存在多份细纲，存在歧义：${outlineMatches.map((item) => item.path).join('、')}`, outlineMatches);
  }
  const outlinePath = outlineMatches[0]!.path;
  const outlineText = normalizeText(readFileSync(join(rootDir, outlinePath), 'utf8'));
  drafts.push({
    source: {
      id: 'brief',
      kind: 'outline_brief',
      path: outlinePath,
      priority: 'P1',
      hash: contentHash(outlineText),
      title: '本章细纲',
      section: 'brief',
    },
    text: outlineText,
    mandatory: true,
    cap: 8000,
  });

  // P2 硬事实
  const stylePath = '设定/文风基准.md';
  pushOptionalText(
    { id: 'style', kind: 'style_baseline', path: stylePath, priority: 'P2', title: '文风基准', section: 'style' },
    join(rootDir, stylePath),
    { mandatory: true, cap: 2500, missingKey: stylePath, emptyReason: 'missing' },
  );
  const stateText = `state_revision=${state.state_revision} · last_chapter=${state.last_chapter}\n${renderStateFacts(state)}`;
  drafts.push({
    source: {
      id: 'state-facts',
      kind: 'state_facts',
      path: '追踪/state.json',
      priority: 'P2',
      hash: contentHash(stateFileExists(rootDir) ? readOptionalText(stateFile(rootDir)) || '' : stateText),
      title: '追踪状态硬事实',
      section: 'state',
    },
    text: stateText,
    mandatory: true,
    cap: 4500,
  });
  pushOptionalText(
    { id: 'world', kind: 'world_settings', path: '设定/世界观.md', priority: 'P2', title: '世界观设定', section: 'settings' },
    join(rootDir, '设定/世界观.md'),
    { mandatory: false, cap: 1500, missingKey: '设定/世界观.md' },
  );
  pushOptionalText(
    { id: 'characters', kind: 'character_settings', path: '设定/人物卡.md', priority: 'P2', title: '人物设定', section: 'settings' },
    join(rootDir, '设定/人物卡.md'),
    { mandatory: false, cap: 1500, missingKey: '设定/人物卡.md' },
  );

  // P3 上一章结尾 + 最近摘要
  let prevTail = '';
  let prevPath = '';
  if (chapter > 1) {
    const prev = readBodyChapterText(rootDir, chapter - 1);
    if (prev && prev.text.trim()) {
      prevPath = prev.path;
      const compact = normalizeText(prev.text).trim();
      prevTail = compact.length > 800 ? compact.slice(-800) : compact;
    } else {
      missing.push(`正文/第${String(chapter - 1).padStart(3, '0')}章.md`);
    }
  }
  drafts.push({
    source: {
      id: 'prev-tail',
      kind: 'chapter_tail',
      path: prevPath || `正文/第${String(Math.max(0, chapter - 1)).padStart(3, '0')}章.md`,
      priority: 'P3',
      hash: contentHash(prevTail),
      title: '上一章结尾',
      section: 'prev',
    },
    text: prevTail,
    mandatory: prevTail.length > 0,
    cap: 800,
    ...(!prevTail ? { absentReason: chapter <= 1 ? 'no_previous_chapter' : 'missing' } : {}),
  });
  const summaries = renderRecentSummaries(state, chapter);
  drafts.push({
    source: {
      id: 'recent-summaries',
      kind: 'chapter_summaries',
      path: '追踪/state.json',
      priority: 'P3',
      hash: contentHash(summaries),
      title: '最近章节摘要',
      section: 'summaries',
    },
    text: summaries,
    mandatory: summaries.length > 0,
    cap: 2500,
    ...(!summaries ? { absentReason: 'empty' } : {}),
  });

  // P4 总纲片段（可选，在剩余预算内）
  const masterPath = '大纲/总纲.md';
  const masterText = readOptionalText(join(rootDir, masterPath));
  if (masterText === null || !masterText.trim()) {
    if (masterText === null) missing.push(masterPath);
    drafts.push({
      source: {
        id: 'master-outline',
        kind: 'master_outline_excerpt',
        path: masterPath,
        priority: 'P4',
        hash: contentHash(''),
        title: '总纲片段',
        section: 'master',
      },
      text: '',
      mandatory: false,
      cap: 0,
      absentReason: 'missing',
    });
  } else {
    drafts.push({
      source: {
        id: 'master-outline',
        kind: 'master_outline_excerpt',
        path: masterPath,
        priority: 'P4',
        hash: contentHash(masterText),
        title: '总纲片段',
        section: 'master',
      },
      text: normalizeText(masterText),
      mandatory: false,
      cap: Number.POSITIVE_INFINITY,
    });
  }

  // 卷纲永不被整本读入：只在 manifest 记录
  try {
    const outlineDir = join(rootDir, '大纲');
    for (const name of readdirSync(outlineDir)) {
      if (/^卷纲/.test(name) && name.endsWith('.md')) {
        omitted.push({ path: `大纲/${name}`, reason: 'volume_outline_not_read_whole' });
      }
    }
  } catch {
    /* ignore */
  }

  const sources: ContextSource[] = [];
  let used = 0;
  for (const draft of drafts) {
    const base: ContextSource = {
      ...draft.source,
      chars: 0,
      included: false,
      reason: draft.absentReason || 'not_included',
    };
    if (!draft.text.trim()) {
      sources.push(base);
      continue;
    }
    const originalChars = chars(draft.text);
    if (draft.mandatory) {
      const clip = clipByParagraphs(draft.text, draft.cap);
      const includedChars = chars(clip.text);
      sources.push({
        ...base,
        chars: includedChars,
        included: true,
        reason: clip.truncated ? `truncated:${draft.cap}` : 'full',
        ...(clip.truncated ? { truncated: true } : {}),
      });
      used += includedChars;
      if (clip.truncated) {
        omitted.push({ path: draft.source.path, section: draft.source.section, reason: `truncated:${draft.cap}` });
        warnings.push(`context_truncated: ${draft.source.path} 超过 ${draft.cap} 字，已按段落截断（原 ${originalChars} 字）`);
      }
      draft.text = clip.text;
      continue;
    }
    const remaining = Math.max(0, totalBudget - used);
    if (remaining <= 0) {
      sources.push({ ...base, included: false, reason: 'budget_exceeded' });
      omitted.push({ path: draft.source.path, ...(draft.source.section ? { section: draft.source.section } : {}), reason: 'budget_exceeded' });
      continue;
    }
    const clip = clipByParagraphs(draft.text, Math.min(draft.cap, remaining));
    const includedChars = chars(clip.text);
    if (includedChars === 0) {
      sources.push({ ...base, included: false, reason: 'budget_exceeded' });
      omitted.push({ path: draft.source.path, ...(draft.source.section ? { section: draft.source.section } : {}), reason: 'budget_exceeded' });
      continue;
    }
    sources.push({
      ...base,
      chars: includedChars,
      included: true,
      reason: clip.truncated ? 'budget_excerpt' : 'full',
      ...(clip.truncated ? { truncated: true } : {}),
    });
    used += includedChars;
    if (clip.truncated) {
      omitted.push({ path: draft.source.path, ...(draft.source.section ? { section: draft.source.section } : {}), reason: 'budget_excerpt' });
    }
    draft.text = clip.text;
  }

  // 追加 state drift 警告（纯确定性）
  for (const warning of collectStateDriftWarnings(rootDir, state)) {
    warnings.push(`state_drift: ${warning.message}`);
  }
  for (const item of state.chapter_summaries || []) {
    // drift warning already collected above; 保留状态摘要信息用于调试
    void item;
  }

  const manifest: ContextPackManifest = {
    schema_version: 1,
    runId,
    chapter,
    stateRevision: state.state_revision,
    generatedAt,
    budget: { unit: 'chars', total: totalBudget, used },
    sources,
    missing,
    omitted,
    warnings,
  };

  const included = drafts.filter((draft) => draft.text.trim().length > 0);
  const parts: string[] = [
    `# 第 ${chapter} 章上下文包`,
    '',
    `> runId: ${runId} · state_revision: ${state.state_revision} · 预算 ${used}/${totalBudget} 字（去空白字符）`,
    '> 本文件由 Host 确定性组装；来源、hash 与省略原因见 context-pack.json。',
    '',
  ];
  for (const priority of ['P0', 'P1', 'P2', 'P3', 'P4'] as const) {
    const group = drafts.filter((draft) => draft.source.priority === priority && draft.text.trim().length > 0);
    for (const draft of group) {
      parts.push(`## ${priority} · ${draft.source.title || draft.source.id}`);
      parts.push('');
      parts.push(`> 来源：${draft.source.path} · hash ${draft.source.hash}`);
      parts.push('');
      parts.push(draft.text.trim());
      parts.push('');
    }
  }
  return { manifest, markdown: `${parts.join('\n')}\n` };
}

function stateFileExists(rootDir: string): boolean {
  return existsSync(stateFile(rootDir));
}

export function readContextPack(rootDir: string, runId: string): BuiltContextPack | null {
  const dir = join(rootDir, '.novel', 'runs', runId);
  const mf = join(dir, 'context-pack.json');
  const md = join(dir, 'context-pack.md');
  if (!existsSync(mf) || !existsSync(md)) return null;
  try {
    return { manifest: readJsonFile<ContextPackManifest>(mf), markdown: readFileSync(md, 'utf8') };
  } catch {
    return null;
  }
}
