import {
  isScriptNovelTemplate,
  scriptTemplateMeta,
  type NovelTemplateOption,
  type ScriptShelfFilter,
} from '../../../shared/novel-template.ts';

export type NovelTemplateShelfTab = 'all' | 'outline' | ScriptShelfFilter;

export const NOVEL_TEMPLATE_SHELF_TABS: readonly NovelTemplateShelfTab[] = ['all', 'outline', 'base', 'hollywood', 'kids'];

const TAB_LABEL_KEYS: Readonly<Record<NovelTemplateShelfTab, string>> = {
  all: 'novelTemplateFilterAll',
  outline: 'novelTemplateFilterNovel',
  base: 'novelTemplateFilterBase',
  hollywood: 'novelTemplateFilterHollywood',
  kids: 'novelTemplateFilterKids',
};

export function templateTabLabelKey(tab: NovelTemplateShelfTab): string {
  return TAB_LABEL_KEYS[tab];
}

export function filterNovelTemplatesByTab(
  templates: readonly NovelTemplateOption[],
  tab: NovelTemplateShelfTab,
): NovelTemplateOption[] {
  if (tab === 'all') return [...templates];
  if (tab === 'outline') return templates.filter((item) => !isScriptNovelTemplate(item.id));
  return templates.filter((item) => scriptTemplateMeta(item.id)?.shelfFilter === tab);
}
