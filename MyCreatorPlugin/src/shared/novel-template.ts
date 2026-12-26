import {
  makeScriptBookProfile,
  makeScriptTemplateMeta,
  type ScriptBookProfile,
  type ScriptDurationTier,
  type ScriptFormatKind,
  type ScriptShelfFilter,
  type ScriptTemplateMeta,
} from './novel-script.ts';

export {
  SCRIPT_DURATION_TIERS,
  SCRIPT_FORMAT_KINDS,
  SCRIPT_SHELF_FILTERS,
  isScriptDurationTier,
  isScriptFormatKind,
  isScriptShelfFilter,
} from './novel-script.ts';
export type {
  ScriptBookProfile,
  ScriptDurationTier,
  ScriptFormatKind,
  ScriptShelfFilter,
  ScriptTemplateMeta,
} from './novel-script.ts';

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
  'script-short-drama',
  'script-long-series',
  'script-film-sequences',
  'script-hollywood-spec',
  'script-hw-action',
  'script-hw-scifi',
  'script-hw-thriller',
  'script-hw-romcom',
  'script-kids-adventure',
  'script-kids-science',
  'script-kids-musical',
  'script-kids-toddler',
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
  'script-short-drama': 'ShortDrama',
  'script-long-series': 'LongSeries',
  'script-film-sequences': 'FilmSequences',
  'script-hollywood-spec': 'HollywoodSpec',
  'script-hw-action': 'HwAction',
  'script-hw-scifi': 'HwScifi',
  'script-hw-thriller': 'HwThriller',
  'script-hw-romcom': 'HwRomcom',
  'script-kids-adventure': 'KidsAdventure',
  'script-kids-science': 'KidsScience',
  'script-kids-musical': 'KidsMusical',
  'script-kids-toddler': 'KidsToddler',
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

function profileFor(
  format: ScriptFormatKind,
  durationTier: ScriptDurationTier,
  targetSeconds: { min: number; max: number },
  speechCharsPerSecond: [number, number],
  speechEnWordsPerSecond: [number, number],
  actionBeatSeconds: [number, number],
  songCharsPerSecond?: [number, number],
): ScriptBookProfile {
  return makeScriptBookProfile({
    format,
    durationTier,
    targetSeconds,
    speechCharsPerSecond,
    speechEnWordsPerSecond,
    actionBeatSeconds,
    ...(songCharsPerSecond ? { songCharsPerSecond } : {}),
  });
}

const SHORT_STANDARD = profileFor('scene-beat', '15-30s', { min: 15, max: 30 }, [3.8, 4.5], [2.4, 3.0], [1.5, 2.8]);
const SERIES_5M = profileFor('scene-beat', '5m', { min: 240, max: 360 }, [3.8, 4.5], [2.4, 3.0], [2.0, 3.5]);
const FILM_10M_SCENE = profileFor('scene-beat', '10m', { min: 510, max: 690 }, [3.6, 4.3], [2.3, 2.9], [2.2, 4.0]);
const FILM_10M_HW = profileFor('hollywood-spec', '10m', { min: 510, max: 690 }, [3.6, 4.3], [2.3, 2.9], [2.2, 4.0]);
const KIDS_5M = profileFor('scene-beat', '5m', { min: 240, max: 360 }, [3.2, 4.0], [2.0, 2.7], [2.2, 3.6]);
const KIDS_MUSICAL_5M = profileFor('scene-beat', '5m', { min: 240, max: 360 }, [3.2, 4.0], [2.0, 2.7], [2.2, 3.6], [2.6, 3.3]);
const TODDLER_15S = profileFor('scene-beat', '15-30s', { min: 15, max: 30 }, [2.5, 3.2], [1.8, 2.4], [2.0, 3.5]);

export const SCRIPT_TEMPLATE_META: Readonly<Partial<Record<NovelTemplateId, ScriptTemplateMeta>>> = {
  'script-short-drama': makeScriptTemplateMeta('base', SHORT_STANDARD, 30, 120),
  'script-long-series': makeScriptTemplateMeta('base', SERIES_5M, 12, 1000),
  'script-film-sequences': makeScriptTemplateMeta('base', FILM_10M_SCENE, 10, 2200),
  'script-hollywood-spec': makeScriptTemplateMeta('hollywood', FILM_10M_HW, 10, 2200),
  'script-hw-action': makeScriptTemplateMeta('hollywood', FILM_10M_HW, 10, 2200),
  'script-hw-scifi': makeScriptTemplateMeta('hollywood', FILM_10M_HW, 10, 2200),
  'script-hw-thriller': makeScriptTemplateMeta('hollywood', FILM_10M_HW, 10, 2200),
  'script-hw-romcom': makeScriptTemplateMeta('hollywood', FILM_10M_HW, 10, 2200),
  'script-kids-adventure': makeScriptTemplateMeta('kids', KIDS_5M, 12, 1000),
  'script-kids-science': makeScriptTemplateMeta('kids', KIDS_5M, 12, 1000),
  'script-kids-musical': makeScriptTemplateMeta('kids', KIDS_MUSICAL_5M, 12, 1000),
  'script-kids-toddler': makeScriptTemplateMeta('kids', TODDLER_15S, 30, 80),
};

export function scriptTemplateMeta(templateId: unknown): ScriptTemplateMeta | undefined {
  return isNovelTemplateId(templateId) ? SCRIPT_TEMPLATE_META[templateId] : undefined;
}

export function isScriptNovelTemplate(templateId: unknown): boolean {
  return scriptTemplateMeta(templateId) !== undefined;
}

export function scriptShelfFilterOf(templateId: unknown): ScriptShelfFilter | undefined {
  return scriptTemplateMeta(templateId)?.shelfFilter;
}
