/**
 * 状态投影与可重建索引。
 * 输入永远是 state.json + 已提交正文；绝不从派生 Markdown 回写 state.json。
 * 重建不改变 state_revision。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentHash, listBodyChapters, normalizeText, writeNovelFile } from './store.ts';
import type { NovelState } from './schema.ts';

export const PROJECTION_HEADER_PREFIX = '> 由 MyCreator 投影生成 · 依据 state_revision=';

export function projectionHeader(stateRevision: number): string {
  return `> 由 MyCreator 投影生成 · 依据 state_revision=${stateRevision} · 请勿手改`;
}

function renderContextView(state: NovelState): string {
  const lines: string[] = [projectionHeader(state.state_revision), '# 上下文', ''];
  lines.push(`- 书名：${state.book?.title || '未命名小说'}`);
  lines.push(`- 状态版本：state_revision=${state.state_revision}`);
  lines.push(`- 已写到最后：第 ${state.last_chapter} 章`);
  lines.push('');
  lines.push('## 当前角色快照');
  const snapshots = Object.entries(state.character_snapshots || {});
  if (snapshots.length === 0) lines.push('（暂无角色快照）');
  for (const [name, snapshot] of snapshots) {
    lines.push(`### ${name}（截至第 ${snapshot.as_of_chapter} 章）`);
    const fields: Array<[string, string | undefined]> = [
      ['身份', snapshot.identity],
      ['位置', snapshot.location],
      ['目标', snapshot.goal],
      ['状态', snapshot.state],
      ['能力/资源', snapshot.abilities_resources],
    ];
    for (const [label, value] of fields) if (value) lines.push(`- ${label}：${value}`);
    if (snapshot.knowledge?.length) lines.push(`- 已知：${snapshot.knowledge.join('；')}`);
    if (snapshot.open_threads?.length) lines.push(`- 未结线索：${snapshot.open_threads.join('；')}`);
    if (snapshot.relationships && Object.keys(snapshot.relationships).length > 0) {
      lines.push(`- 关系：${Object.entries(snapshot.relationships).map(([who, what]) => `${who} → ${what}`).join('；')}`);
    }
    lines.push('');
  }
  lines.push('## 下一章承诺');
  if (!state.next_chapter_commitments?.length) lines.push('（无）');
  for (const item of state.next_chapter_commitments || []) lines.push(`- ${item}`);
  lines.push('');
  lines.push('## 未回收伏笔');
  const open = (state.foreshadows || []).filter((item) => item.status !== 'resolved' && item.status !== 'superseded');
  if (open.length === 0) lines.push('（无）');
  for (const item of open) {
    lines.push(`- ${item.id} ${item.title}（${item.status}${item.planned_payoff_chapter ? ` · 计划第 ${item.planned_payoff_chapter} 章回收` : ''}）`);
  }
  lines.push('');
  lines.push('## 最近摘要');
  const summaries = [...(state.chapter_summaries || [])].sort((a, b) => a.chapter - b.chapter).slice(-5);
  if (summaries.length === 0) lines.push('（无）');
  for (const item of summaries) lines.push(`- 第 ${item.chapter} 章：${item.summary}`);
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function renderForeshadowsView(state: NovelState): string {
  const lines: string[] = [projectionHeader(state.state_revision), '# 伏笔', ''];
  if (!state.foreshadows?.length) {
    lines.push('（暂无伏笔记录）');
  } else {
    lines.push('| ID | 标题 | 状态 | 埋设章 | 计划回收章 | 重要度 | 备注 |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const item of [...state.foreshadows].sort((a, b) => a.id.localeCompare(b.id))) {
      const escape = (value: unknown) => String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
      lines.push(`| ${escape(item.id)} | ${escape(item.title)} | ${escape(item.status)} | ${escape(item.planted_chapter ?? '')} | ${escape(item.planned_payoff_chapter ?? '')} | ${escape(item.importance ?? '')} | ${escape(item.notes ?? '')} |`);
    }
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function renderTimelineView(state: NovelState): string {
  const lines: string[] = [projectionHeader(state.state_revision), '# 时间线', ''];
  const events = [...(state.timeline_events || [])].sort((a, b) => (a.chapter - b.chapter) || a.id.localeCompare(b.id));
  if (events.length === 0) {
    lines.push('（暂无时间线事件）');
  } else {
    for (const event of events) {
      lines.push(`## 第 ${event.chapter} 章 · ${event.id}`);
      lines.push(`- 客观事实：${event.objective_fact}`);
      if (event.reader_knowledge) lines.push(`- 读者已知：${event.reader_knowledge}`);
      lines.push(`- 揭示状态：${event.reveal_status}`);
      lines.push('');
    }
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

export interface NovelIndexChapter {
  chapter: number;
  path: string;
  words: number;
  content_hash: string;
  summary?: string;
  state_revision?: number;
  drift: boolean;
}

export interface NovelIndex {
  schema_version: 1;
  state_revision: number;
  last_chapter: number;
  generatedAt: string;
  totalWords: number;
  chapters: NovelIndexChapter[];
}

export function buildNovelIndex(rootDir: string | null, state: NovelState, generatedAt = new Date().toISOString()): NovelIndex {
  const summaries = new Map((state.chapter_summaries || []).map((item) => [item.chapter, item]));
  const chapters: NovelIndexChapter[] = (rootDir === null ? [] : listBodyChapters(rootDir)).map((entry) => {
    let text = '';
    try {
      text = readFileSync(join(rootDir!, entry.path), 'utf8');
    } catch {
      text = '';
    }
    const summary = summaries.get(entry.chapter);
    const hash = contentHash(normalizeText(text));
    const words = normalizeText(text).replace(/\s+/g, '').length;
    return {
      chapter: entry.chapter,
      path: entry.path,
      words,
      content_hash: hash,
      ...(summary?.summary ? { summary: summary.summary } : {}),
      ...(summary?.state_revision !== undefined ? { state_revision: summary.state_revision } : {}),
      drift: Boolean(summary?.content_hash && summary.content_hash !== hash),
    };
  });
  return {
    schema_version: 1,
    state_revision: state.state_revision,
    last_chapter: state.last_chapter,
    generatedAt,
    totalWords: chapters.reduce((sum, item) => sum + item.words, 0),
    chapters,
  };
}

export function buildProjectionFiles(
  rootDir: string | null,
  state: NovelState,
  generatedAt = new Date().toISOString(),
): { views: Record<string, string>; index: NovelIndex } {
  return {
    views: {
      '追踪/上下文.md': renderContextView(state),
      '追踪/伏笔.md': renderForeshadowsView(state),
      '追踪/时间线.md': renderTimelineView(state),
    },
    index: buildNovelIndex(rootDir, state, generatedAt),
  };
}

export function writeProjection(
  rootDir: string,
  state: NovelState,
  generatedAt = new Date().toISOString(),
): { written: string[]; index: NovelIndex } {
  const { views, index } = buildProjectionFiles(rootDir, state, generatedAt);
  const written: string[] = [];
  for (const [rel, content] of Object.entries(views)) {
    writeNovelFile(rootDir, rel, content);
    written.push(rel);
  }
  writeNovelFile(rootDir, '.novel/index.json', `${JSON.stringify(index, null, 2)}\n`);
  written.push('.novel/index.json');
  return { written, index };
}

export function readNovelIndex(rootDir: string): NovelIndex | null {
  const file = join(rootDir, '.novel', 'index.json');
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as NovelIndex;
  } catch {
    return null;
  }
}
