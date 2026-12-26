import {
  NOVEL_TEMPLATE_IDS, NOVEL_TEMPLATE_VERSION, isNovelTemplateId, novelTemplateLabelKey,
  type NovelTemplateId, type NovelTemplateOption,
} from '../../shared/novel-template.ts';
import { NovelError } from './errors.ts';
import { apocalypse } from './templates/apocalypse.ts';
import { detective } from './templates/detective.ts';
import { easternFantasy } from './templates/eastern-fantasy.ts';
import { herosJourney } from './templates/heros-journey.ts';
import { historicalRomance } from './templates/historical-romance.ts';
import { historical } from './templates/historical.ts';
import { modernRomance } from './templates/modern-romance.ts';
import { qiChengZhuanHe } from './templates/qi-cheng-zhuan-he.ts';
import { renderNovelTemplate, type NovelTemplateContent } from './templates/render.ts';
import { saveTheCat } from './templates/save-the-cat.ts';
import { scienceFiction } from './templates/science-fiction.ts';
import { snowflakeMethod } from './templates/snowflake-method.ts';
import { spy } from './templates/spy.ts';
import { suspense } from './templates/suspense.ts';
import { threeActStructure } from './templates/three-act-structure.ts';
import { timeTravel } from './templates/time-travel.ts';
import { urbanRealism } from './templates/urban-realism.ts';
import { westernFantasy } from './templates/western-fantasy.ts';
import { wuxiaGulong } from './templates/wuxia-gulong.ts';
import { wuxiaJinyong } from './templates/wuxia-jinyong.ts';
import { xianxia } from './templates/xianxia.ts';
import { scriptShortDrama } from './templates/script-short-drama.ts';
import { scriptLongSeries } from './templates/script-long-series.ts';
import { scriptFilmSequences } from './templates/script-film-sequences.ts';
import { scriptHollywoodSpec } from './templates/script-hollywood-spec.ts';
import { scriptHwAction } from './templates/script-hw-action.ts';
import { scriptHwScifi } from './templates/script-hw-scifi.ts';
import { scriptHwThriller } from './templates/script-hw-thriller.ts';
import { scriptHwRomcom } from './templates/script-hw-romcom.ts';
import { scriptKidsAdventure } from './templates/script-kids-adventure.ts';
import { scriptKidsScience } from './templates/script-kids-science.ts';
import { scriptKidsMusical } from './templates/script-kids-musical.ts';
import { scriptKidsToddler } from './templates/script-kids-toddler.ts';

const CONTENT: Readonly<Record<NovelTemplateId, NovelTemplateContent>> = {
  'three-act-structure': threeActStructure,
  'heros-journey': herosJourney,
  'save-the-cat': saveTheCat,
  'qi-cheng-zhuan-he': qiChengZhuanHe,
  'snowflake-method': snowflakeMethod,
  'wuxia-jinyong': wuxiaJinyong,
  'wuxia-gulong': wuxiaGulong,
  'xianxia': xianxia,
  'eastern-fantasy': easternFantasy,
  'western-fantasy': westernFantasy,
  'historical': historical,
  'time-travel': timeTravel,
  'detective': detective,
  'suspense': suspense,
  'spy': spy,
  'science-fiction': scienceFiction,
  'apocalypse': apocalypse,
  'urban-realism': urbanRealism,
  'modern-romance': modernRomance,
  'historical-romance': historicalRomance,
  'script-short-drama': scriptShortDrama,
  'script-long-series': scriptLongSeries,
  'script-film-sequences': scriptFilmSequences,
  'script-hollywood-spec': scriptHollywoodSpec,
  'script-hw-action': scriptHwAction,
  'script-hw-scifi': scriptHwScifi,
  'script-hw-thriller': scriptHwThriller,
  'script-hw-romcom': scriptHwRomcom,
  'script-kids-adventure': scriptKidsAdventure,
  'script-kids-science': scriptKidsScience,
  'script-kids-musical': scriptKidsMusical,
  'script-kids-toddler': scriptKidsToddler,
};

function option(id: NovelTemplateId): NovelTemplateOption {
  const key = novelTemplateLabelKey(id);
  return { id, version: NOVEL_TEMPLATE_VERSION, labelKey: key, descriptionKey: `${key}Description`, structureKey: `${key}Structure` };
}

export function listNovelTemplates(): NovelTemplateOption[] {
  return NOVEL_TEMPLATE_IDS.map(option);
}

export function currentNovelTemplate(templateId: unknown): NovelTemplateOption | undefined {
  return isNovelTemplateId(templateId) ? option(templateId) : undefined;
}

function templateContent(templateId: unknown, version: number | undefined): NovelTemplateContent | undefined {
  if (!isNovelTemplateId(templateId) || (version ?? NOVEL_TEMPLATE_VERSION) !== NOVEL_TEMPLATE_VERSION) return;
  return CONTENT[templateId];
}

/** Read-only outline shown before a work exists; the page supplies the heading. */
export function novelTemplateOutline(templateId: unknown): string | undefined {
  return templateContent(templateId, undefined)?.outline;
}

export function novelTemplateDefaultInstruction(templateId: unknown, templateVersion?: number): string | undefined {
  return templateContent(templateId, templateVersion)?.instruction;
}

export function novelTemplateFiles(title: string, templateId: NovelTemplateId, templateVersion?: number): Array<[string, string]> {
  const content = templateVersion === undefined ? undefined : templateContent(templateId, templateVersion);
  if (!content) throw new NovelError('novel_template_version_unavailable', '本次创建锁定的小说模板版本不可用；不会改用其他版本或覆盖已有文件。');
  return renderNovelTemplate(content, title);
}
