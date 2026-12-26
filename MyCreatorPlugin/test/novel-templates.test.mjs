import assert from 'node:assert/strict';
import test from 'node:test';
import { outlineBodyChars } from '../src/host/novel/schema.ts';
import { listNovelTemplates, novelTemplateDefaultInstruction, novelTemplateFiles } from '../src/host/novel/templates.ts';
import { createConsoleLocale } from '../src/client/i18n.ts';
import { FIRST_CHAPTER_OUTLINE_PATH, NOVEL_TEMPLATE_IDS } from '../src/shared/novel-template.ts';

const PATHS = [FIRST_CHAPTER_OUTLINE_PATH, '大纲/总纲.md', '设定/人物卡.md', '设定/世界观.md', '设定/文风基准.md'].sort();
// Titles, people, places, sects and techniques of the works whose style two templates borrow.
const BORROWED = /射雕|神雕|倚天|天龙八部|笑傲江湖|鹿鼎|郭靖|黄蓉|杨过|小龙女|张无忌|令狐冲|韦小宝|乔峰|萧峰|段誉|虚竹|九阴|九阳|降龙|丐帮|少林|武当|峨眉|明教|桃花岛|华山|全真|古墓派|黄药师|欧阳锋|洪七公|杨康|襄阳|江南七怪|楚留香|陆小凤|李寻欢|小李飞刀|阿飞|沈浪|王怜花|萧十一郎|傅红雪|叶开|西门吹雪|叶孤城|花满楼|司空摘星|胡铁花|林仙儿|上官金虹|绝代双骄|小鱼儿|花无缺|兵器谱|移花宫|青龙会|万马堂|圆月弯刀|丁鹏|孔雀翎|长生剑/u;

function seed(id) {
  const files = novelTemplateFiles('书名', id, 1);
  return { files, byPath: Object.fromEntries(files), instruction: novelTemplateDefaultInstruction(id, 1) };
}

test('每个模板齐备五类资料、首章细纲通过门槛、总纲互不相同且不借用原作专名', () => {
  const outlines = new Map();
  for (const { id } of listNovelTemplates()) {
    const { files, byPath, instruction } = seed(id);
    assert.deepEqual(files.map(([path]) => path).sort(), PATHS, id);
    for (const [path, text] of files) assert.ok(text.startsWith('# ') && text.endsWith('\n'), `${id} ${path}`);
    const brief = byPath[FIRST_CHAPTER_OUTLINE_PATH];
    assert.ok(outlineBodyChars(brief) >= 40, id);
    for (const field of ['本章目标', '主要冲突', '关键事件', '结尾钩子']) {
      const lines = [...brief.matchAll(new RegExp(`^- ${field}：(.+)$`, 'gmu'))];
      assert.equal(lines.length, 1, `${id} ${field}`);
      assert.ok(lines[0][1].match(/\p{L}/gu).length >= 30, `${id} substantive ${field}`);
    }
    const master = byPath['大纲/总纲.md'];
    assert.match(master, /^# 书名 总纲\n/u, id);
    assert.match(master, /示例，请替换/u, id);
    assert.match(instruction, /已保存的本章细纲.*已提交正文/u, id);
    assert.match(instruction, /只写本章/u, id);
    const material = [instruction, ...files.map(([, text]) => text)].join('\n');
    assert.doesNotMatch(material, BORROWED, id);
    assert.doesNotMatch(material, /金庸|古龙|!\[|https?:\/\/|\$\{/u, id);
    const body = master.slice(master.indexOf('\n'));
    assert.equal(outlines.has(body), false, `${id} duplicates ${outlines.get(body)}`);
    outlines.set(body, id);
  }
});

test('模板清单标识唯一，中英文名称、简介和标签齐全', () => {
  const list = listNovelTemplates();
  assert.deepEqual(list.map(({ id }) => id), [...NOVEL_TEMPLATE_IDS]);
  assert.equal(new Set(NOVEL_TEMPLATE_IDS).size, list.length);
  const locale = createConsoleLocale();
  for (const dictionary of [locale.ZH, locale.EN]) {
    for (const option of list) {
      for (const key of [option.labelKey, option.descriptionKey, option.structureKey]) assert.ok(dictionary[key], `${option.id} ${key}`);
    }
    assert.equal(new Set(list.map((option) => dictionary[option.labelKey])).size, list.length);
  }
});

test('清单为三十二个模板：前二十个小说提纲顺序不变，后十二个为剧本模板固定顺序', () => {
  assert.deepEqual(listNovelTemplates().map(({ id }) => id), [
    'three-act-structure', 'heros-journey', 'save-the-cat', 'qi-cheng-zhuan-he', 'snowflake-method',
    'wuxia-jinyong', 'wuxia-gulong', 'xianxia', 'eastern-fantasy', 'western-fantasy',
    'historical', 'time-travel', 'detective', 'suspense', 'spy',
    'science-fiction', 'apocalypse', 'urban-realism', 'modern-romance', 'historical-romance',
    'script-short-drama', 'script-long-series', 'script-film-sequences',
    'script-hollywood-spec', 'script-hw-action', 'script-hw-scifi', 'script-hw-thriller', 'script-hw-romcom',
    'script-kids-adventure', 'script-kids-science', 'script-kids-musical', 'script-kids-toddler',
  ]);
  for (const option of listNovelTemplates()) assert.equal(option.version, 1, option.id);
});

test('剧本模板元数据与筛选类、时长档、格式分布匹配规格', async () => {
  const { SCRIPT_TEMPLATE_META, isScriptNovelTemplate, scriptTemplateMeta, NOVEL_TEMPLATE_VERSION } = await import('../src/shared/novel-template.ts');
  assert.equal(NOVEL_TEMPLATE_VERSION, 1);
  const scriptIds = NOVEL_TEMPLATE_IDS.filter((id) => isScriptNovelTemplate(id));
  assert.equal(scriptIds.length, 12);
  assert.equal(Object.keys(SCRIPT_TEMPLATE_META).length, 12);
  for (const id of scriptIds) {
    const meta = scriptTemplateMeta(id);
    assert.ok(meta, id);
    assert.equal(meta.format, meta.bookProfile.format);
    assert.equal(meta.durationTier, meta.bookProfile.durationTier);
    assert.equal(meta.contextBudgetChars, 24000);
    assert.equal(meta.minWordsPerChapter, meta.bookProfile ? meta.minWordsPerChapter : 0);
  }
  // 各 meta 的 bookProfile 引用互不共享可变数组
  const p1 = scriptTemplateMeta('script-hw-action').bookProfile;
  const p2 = scriptTemplateMeta('script-hw-scifi').bookProfile;
  assert.notEqual(p1, p2);
  assert.notEqual(p1.speechCharsPerSecond, p2.speechCharsPerSecond);

  const countBy = (fn) => scriptIds.reduce((acc, id) => {
    const k = fn(scriptTemplateMeta(id));
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(countBy((m) => m.shelfFilter), { base: 3, hollywood: 5, kids: 4 });
  assert.deepEqual(countBy((m) => m.durationTier), { '15-30s': 2, '5m': 4, '10m': 6 });
  assert.deepEqual(countBy((m) => m.format), { 'scene-beat': 7, 'hollywood-spec': 5 });

  // 未选中的早期草拟 ID 不能被当成合法模板
  assert.equal(scriptTemplateMeta('script-short-revenge'), undefined);
  assert.equal(scriptTemplateMeta('script-hw-western'), undefined);
});
