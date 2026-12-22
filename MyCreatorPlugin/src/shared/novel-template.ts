export const FIRST_CHAPTER_OUTLINE_PATH = '大纲/细纲_第001章.md';

/** A pending creation pins this version, so published template text only changes with a bump. */
export const NOVEL_TEMPLATE_VERSION = 1;

/** Every built-in template in shelf order. */
export const NOVEL_TEMPLATE_IDS = [
  'three-act-structure',
  'heros-journey',
  'save-the-cat',
  'qi-cheng-zhuan-he',
  'snowflake-method',
  'wuxia-jinyong',
  'wuxia-gulong',
  'xianxia',
  'eastern-fantasy',
  'western-fantasy',
  'historical',
  'time-travel',
  'detective',
  'suspense',
  'spy',
  'science-fiction',
  'apocalypse',
  'urban-realism',
  'modern-romance',
  'historical-romance',
] as const;

export type NovelTemplateId = typeof NOVEL_TEMPLATE_IDS[number];

/** i18n key stem per template: `novelLibraryTemplate<Stem>[Description|Structure]`. */
export const NOVEL_TEMPLATE_KEY_STEMS: Readonly<Record<NovelTemplateId, string>> = {
  'three-act-structure': 'ThreeAct',
  'heros-journey': 'HerosJourney',
  'save-the-cat': 'SaveTheCat',
  'qi-cheng-zhuan-he': 'QiChengZhuanHe',
  'snowflake-method': 'Snowflake',
  'wuxia-jinyong': 'WuxiaJinyong',
  'wuxia-gulong': 'WuxiaGulong',
  'xianxia': 'Xianxia',
  'eastern-fantasy': 'EasternFantasy',
  'western-fantasy': 'WesternFantasy',
  'historical': 'Historical',
  'time-travel': 'TimeTravel',
  'detective': 'Detective',
  'suspense': 'Suspense',
  'spy': 'Spy',
  'science-fiction': 'ScienceFiction',
  'apocalypse': 'Apocalypse',
  'urban-realism': 'UrbanRealism',
  'modern-romance': 'ModernRomance',
  'historical-romance': 'HistoricalRomance',
};

export function novelTemplateLabelKey(id: NovelTemplateId): string {
  return `novelLibraryTemplate${NOVEL_TEMPLATE_KEY_STEMS[id]}`;
}

/** Optional on persisted works and their projections; blank novels have neither field. */
export interface NovelTemplateMetadata {
  templateId?: NovelTemplateId;
  templateVersion?: number;
}

export interface NovelTemplateOption {
  id: NovelTemplateId;
  version: number;
  labelKey: string;
  descriptionKey: string;
  structureKey: string;
}

export function isNovelTemplateId(value: unknown): value is NovelTemplateId {
  return typeof value === 'string' && (NOVEL_TEMPLATE_IDS as readonly string[]).includes(value);
}

export function isNovelTemplateVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
