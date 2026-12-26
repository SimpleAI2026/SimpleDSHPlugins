/**
 * 显式初始化/迁移小说目录骨架：
 * - 只创建缺失项，绝不覆盖已有文件；
 * - 不创建任何正文文件；
 * - 旧工作区里与派生视图同名、但并非投影生成的文件先列为冲突并等待确认。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { FIRST_CHAPTER_OUTLINE_PATH, scriptTemplateMeta, type NovelTemplateMetadata } from '../../shared/novel-template.ts';
import { cloneScriptBookProfile } from '../../shared/novel-script.ts';
import { createInitialNovelState, isProjectionFile, readNovelState, stateFile, tryReadNovelState, writeAtomic } from './store.ts';
import { buildProjectionFiles } from './projection.ts';
import { validateNovelState, type NovelState } from './schema.ts';
import { novelTemplateFiles } from './templates.ts';

const DERIVED_RELATIVE = ['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md'] as const;

function masterOutlineTemplate(title: string): string {
  return `# ${title} 总纲

## 核心设定
- 题材风格：
- 主角核心目标：
- 主线冲突：

## 卷纲规划
1. 第一卷：
2. 第二卷：
`;
}

function chapterBriefTemplate(chapter: number): string {
  const padded = String(chapter).padStart(3, '0');
  return `# 第${chapter}章 细纲

- 本章目标：
- 主要冲突：
- 关键事件：
- 结尾钩子：

<!-- 补全以上细纲（去标题与占位后不少于 40 字）后再开始写正文。 -->
`;
}

function styleTemplate(): string {
  return `# 文风基准

## 叙述视角与人称
- 视角：

## 语言质感
- 句式节奏：
- 禁用表达：

## 校准段落
（粘贴一段代表本书文风的文字）
`;
}

function worldTemplate(): string {
  return `# 世界观设定

## 力量体系 / 社会规则
- 基础规则：
- 关键势力：
`;
}

function charactersTemplate(): string {
  return `# 人物设定

## 主角
- 姓名：
- 性格与执念：
- 金手指/核心能力：
`;
}

function novelTemplates(title: string): Array<[string, string]> {
  return [
    ['大纲/总纲.md', masterOutlineTemplate(title)],
    [FIRST_CHAPTER_OUTLINE_PATH, chapterBriefTemplate(1)],
    ['设定/世界观.md', worldTemplate()],
    ['设定/人物卡.md', charactersTemplate()],
    ['设定/文风基准.md', styleTemplate()],
  ];
}

/** 纯生成：书库创建自行验证并非覆盖式发布；不读取或写入所选目录。 */
export function initialNovelSkeleton(title: string, createdAt: string, { templateId, templateVersion }: NovelTemplateMetadata = {}): Array<[string, string]> {
  const state = createInitialNovelState(title);
  const scriptMeta = templateId === undefined ? undefined : scriptTemplateMeta(templateId);
  if (scriptMeta) {
    state.book.script = cloneScriptBookProfile(scriptMeta.bookProfile);
    state.book.min_words_per_chapter = scriptMeta.minWordsPerChapter;
    state.book.context_budget_chars = scriptMeta.contextBudgetChars;
    state.book.target_words_per_chapter = scriptMeta.durationTier === '15-30s'
      ? (scriptMeta.minWordsPerChapter === 80 ? 220 : 380)
      : scriptMeta.durationTier === '5m' ? 1700 : 3400;
  }
  const projection = buildProjectionFiles(null, state, createdAt);
  return [
    ...(templateId === undefined ? novelTemplates(title) : novelTemplateFiles(title, templateId, templateVersion)),
    ['追踪/state.json', `${JSON.stringify(state, null, 2)}\n`],
    ...Object.entries(projection.views),
    ['.novel/index.json', `${JSON.stringify(projection.index, null, 2)}\n`],
  ];
}

export interface ScaffoldNovelResult {
  mode: 'novel';
  project: '.';
  created: string[];
  existing: string[];
  conflicts: string[];
  requiresConfirm: boolean;
  backups: string[];
  stateValid?: boolean;
  stateRevision?: number;
}

export function scaffoldNovel(
  rootDir: string,
  options: { title?: string; confirm?: boolean; now?: string } = {},
): ScaffoldNovelResult {
  const title = (options.title || '').trim() || '未命名小说';
  const created: string[] = [];
  const existing: string[] = [];
  const conflicts: string[] = [];
  const backups: string[] = [];

  const stateInfo = tryReadNovelState(rootDir);
  let state: NovelState | null = stateInfo.state;
  for (const [rel, body] of novelTemplates(title)) {
    const target = join(rootDir, rel);
    if (existsSync(target)) {
      existing.push(rel);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, body, 'utf8');
    created.push(rel);
  }

  const statePath = stateFile(rootDir);
  if (!existsSync(statePath)) {
    state = createInitialNovelState(title);
    writeAtomic(statePath, `${JSON.stringify(state, null, 2)}\n`);
    created.push('追踪/state.json');
  } else {
    existing.push('追踪/state.json');
    if (!state) {
      // 既有 state 非法：不覆盖、不伪造。派生视图冲突检查按“未验证”处理。
      return {
        mode: 'novel',
        project: '.',
        created,
        existing,
        conflicts,
        requiresConfirm: false,
        backups,
        stateValid: false,
        stateRevision: undefined,
      };
    }
  }

  // 派生视图/索引：已有且非投影产物 → 冲突，确认后备份并覆盖。
  const projection = buildProjectionFiles(rootDir, state!, options.now || new Date().toISOString());
  const targets: Array<[string, string]> = [
    ...DERIVED_RELATIVE.map((rel) => [rel, projection.views[rel]!] as [string, string]),
    ['.novel/index.json', `${JSON.stringify(projection.index, null, 2)}\n`],
  ];
  for (const [rel, content] of targets) {
    const target = join(rootDir, rel);
    if (!existsSync(target)) {
      mkdirSync(dirname(target), { recursive: true });
      writeAtomic(target, content);
      created.push(rel);
      continue;
    }
    existing.push(rel);
    if (rel.startsWith('追踪/') && !isProjectionFile(rootDir, rel)) {
      conflicts.push(rel);
      if (options.confirm === true) {
        const backupDir = join(rootDir, '.novel', 'backups', `scaffold-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
        mkdirSync(backupDir, { recursive: true });
        const backup = join(backupDir, rel.replace(/\//g, '__'));
        try {
          writeFileSync(backup, readFileSync(target));
          renameSync(backup, backup); // 明确文件已落盘
        } catch {
          /* ignore backup error: 仍不覆盖原文件 */
          continue;
        }
        writeAtomic(target, content);
        backups.push(`.novel/backups/${backup.split('.novel/backups/')[1]}`);
      }
    } else if (rel === '.novel/index.json' || isProjectionFile(rootDir, rel)) {
      writeAtomic(target, content);
    }
  }

  const validation = validateNovelState(state);
  return {
    mode: 'novel',
    project: '.',
    created,
    existing,
    conflicts,
    requiresConfirm: conflicts.length > 0 && options.confirm !== true,
    backups,
    stateValid: validation.ok,
    stateRevision: state.state_revision,
  };
}
