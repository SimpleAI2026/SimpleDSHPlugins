import { FIRST_CHAPTER_OUTLINE_PATH } from '../../../shared/novel-template.ts';

/** One built-in outline. Every template is data; only this module knows the file layout. */
export interface NovelTemplateContent {
  /** Master outline below its title heading. */
  outline: string;
  chapter: { name: string; goal: string; conflict: string; events: string; hook: string };
  /** The three setting files, each with its own heading. */
  world: string;
  characters: string;
  style: string;
  /** Default writing guidance used by quick generation. */
  instruction: string;
}

export function renderNovelOutline(content: NovelTemplateContent, title: string): string {
  return `# ${title} 总纲\n\n${content.outline}`;
}

export function renderNovelTemplate(content: NovelTemplateContent, title: string): Array<[string, string]> {
  const { name, goal, conflict, events, hook } = content.chapter;
  return [
    ['大纲/总纲.md', renderNovelOutline(content, title)],
    [FIRST_CHAPTER_OUTLINE_PATH, `# 第1章 细纲 · ${name}\n\n- 本章目标：${goal}\n- 主要冲突：${conflict}\n- 关键事件：${events}\n- 结尾钩子：${hook}\n`],
    ['设定/世界观.md', content.world],
    ['设定/人物卡.md', content.characters],
    ['设定/文风基准.md', content.style],
  ];
}
