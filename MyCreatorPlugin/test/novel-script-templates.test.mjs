import assert from 'node:assert/strict';
import test from 'node:test';
import { renderNovelTemplate } from '../src/host/novel/templates/render.ts';
import { outlineBodyChars } from '../src/host/novel/schema.ts';
import { countReadableChars } from '../src/host/novel/checks.ts';
import { analyzeScriptText } from '../src/host/novel/script-format.ts';
import { FIRST_CHAPTER_OUTLINE_PATH } from '../src/shared/novel-template.ts';
import { makeScriptBookProfile, SCRIPT_SHELF_FILTERS, SCRIPT_DURATION_TIERS, SCRIPT_FORMAT_KINDS } from '../src/shared/novel-script.ts';
import { buildScriptStyle, buildScriptInstruction, buildScriptOutlineHeader } from '../src/host/novel/templates/script-common.ts';

import { scriptShortDrama } from '../src/host/novel/templates/script-short-drama.ts';
import { scriptLongSeries } from '../src/host/novel/templates/script-long-series.ts';
import { scriptFilmSequences } from '../src/host/novel/templates/script-film-sequences.ts';
import { scriptHollywoodSpec } from '../src/host/novel/templates/script-hollywood-spec.ts';
import { scriptHwAction } from '../src/host/novel/templates/script-hw-action.ts';
import { scriptHwScifi } from '../src/host/novel/templates/script-hw-scifi.ts';
import { scriptHwThriller } from '../src/host/novel/templates/script-hw-thriller.ts';
import { scriptHwRomcom } from '../src/host/novel/templates/script-hw-romcom.ts';
import { scriptKidsAdventure } from '../src/host/novel/templates/script-kids-adventure.ts';
import { scriptKidsScience } from '../src/host/novel/templates/script-kids-science.ts';
import { scriptKidsMusical } from '../src/host/novel/templates/script-kids-musical.ts';
import { scriptKidsToddler } from '../src/host/novel/templates/script-kids-toddler.ts';

const EXPECTED_SCRIPT_IDS = [
  'script-short-drama', 'script-long-series', 'script-film-sequences',
  'script-hollywood-spec', 'script-hw-action', 'script-hw-scifi', 'script-hw-thriller', 'script-hw-romcom',
  'script-kids-adventure', 'script-kids-science', 'script-kids-musical', 'script-kids-toddler',
];

const EXPECTED_META = {
  'script-short-drama': { shelf: 'base', tier: '15-30s', format: 'scene-beat', episodes: 30, minWords: 120 },
  'script-long-series': { shelf: 'base', tier: '5m', format: 'scene-beat', episodes: 12, minWords: 1000 },
  'script-film-sequences': { shelf: 'base', tier: '10m', format: 'scene-beat', episodes: 10, minWords: 2200 },
  'script-hollywood-spec': { shelf: 'hollywood', tier: '10m', format: 'hollywood-spec', episodes: 10, minWords: 2200 },
  'script-hw-action': { shelf: 'hollywood', tier: '10m', format: 'hollywood-spec', episodes: 10, minWords: 2200 },
  'script-hw-scifi': { shelf: 'hollywood', tier: '10m', format: 'hollywood-spec', episodes: 10, minWords: 2200 },
  'script-hw-thriller': { shelf: 'hollywood', tier: '10m', format: 'hollywood-spec', episodes: 10, minWords: 2200 },
  'script-hw-romcom': { shelf: 'hollywood', tier: '10m', format: 'hollywood-spec', episodes: 10, minWords: 2200 },
  'script-kids-adventure': { shelf: 'kids', tier: '5m', format: 'scene-beat', episodes: 12, minWords: 1000 },
  'script-kids-science': { shelf: 'kids', tier: '5m', format: 'scene-beat', episodes: 12, minWords: 1000 },
  'script-kids-musical': { shelf: 'kids', tier: '5m', format: 'scene-beat', episodes: 12, minWords: 1000 },
  'script-kids-toddler': { shelf: 'kids', tier: '15-30s', format: 'scene-beat', episodes: 30, minWords: 80 },
};

const PROFILE_BUILD = {
  'script-short-drama': makeScriptBookProfile({ format: 'scene-beat', durationTier: '15-30s', targetSeconds: { min: 15, max: 30 }, speechCharsPerSecond: [3.8, 4.5], actionBeatSeconds: [1.5, 2.8] }),
  'script-long-series': makeScriptBookProfile({ format: 'scene-beat', durationTier: '5m', targetSeconds: { min: 240, max: 360 }, speechCharsPerSecond: [3.8, 4.5], actionBeatSeconds: [2.0, 3.5] }),
  'script-film-sequences': makeScriptBookProfile({ format: 'scene-beat', durationTier: '10m', targetSeconds: { min: 510, max: 690 }, speechCharsPerSecond: [3.6, 4.3], actionBeatSeconds: [2.2, 4.0] }),
  'script-kids-adventure': makeScriptBookProfile({ format: 'scene-beat', durationTier: '5m', targetSeconds: { min: 240, max: 360 }, speechCharsPerSecond: [3.2, 4.0], actionBeatSeconds: [2.2, 3.6] }),
  'script-kids-science': makeScriptBookProfile({ format: 'scene-beat', durationTier: '5m', targetSeconds: { min: 240, max: 360 }, speechCharsPerSecond: [3.2, 4.0], actionBeatSeconds: [2.2, 3.6] }),
  'script-kids-musical': makeScriptBookProfile({ format: 'scene-beat', durationTier: '5m', targetSeconds: { min: 240, max: 360 }, speechCharsPerSecond: [3.2, 4.0], actionBeatSeconds: [2.2, 3.6], songCharsPerSecond: [2.6, 3.3] }),
  'script-kids-toddler': makeScriptBookProfile({ format: 'scene-beat', durationTier: '15-30s', targetSeconds: { min: 15, max: 30 }, speechCharsPerSecond: [2.5, 3.2], actionBeatSeconds: [2.0, 3.5] }),
};
const HW_PROFILE = makeScriptBookProfile({ format: 'hollywood-spec', durationTier: '10m', targetSeconds: { min: 510, max: 690 }, speechCharsPerSecond: [3.6, 4.3], actionBeatSeconds: [2.2, 4.0] });
PROFILE_BUILD['script-hollywood-spec'] = HW_PROFILE;
PROFILE_BUILD['script-hw-action'] = HW_PROFILE;
PROFILE_BUILD['script-hw-scifi'] = HW_PROFILE;
PROFILE_BUILD['script-hw-thriller'] = HW_PROFILE;
PROFILE_BUILD['script-hw-romcom'] = HW_PROFILE;

const MODULES = [
  ['script-short-drama', scriptShortDrama],
  ['script-long-series', scriptLongSeries],
  ['script-film-sequences', scriptFilmSequences],
  ['script-hollywood-spec', scriptHollywoodSpec],
  ['script-hw-action', scriptHwAction],
  ['script-hw-scifi', scriptHwScifi],
  ['script-hw-thriller', scriptHwThriller],
  ['script-hw-romcom', scriptHwRomcom],
  ['script-kids-adventure', scriptKidsAdventure],
  ['script-kids-science', scriptKidsScience],
  ['script-kids-musical', scriptKidsMusical],
  ['script-kids-toddler', scriptKidsToddler],
];

const PATHS = [FIRST_CHAPTER_OUTLINE_PATH, '大纲/总纲.md', '设定/人物卡.md', '设定/世界观.md', '设定/文风基准.md'].sort();
const BORROWED = /射雕|神雕|倚天|天龙八部|笑傲江湖|鹿鼎|郭靖|黄蓉|杨过|小龙女|张无忌|令狐冲|韦小宝|乔峰|萧峰|段誉|虚竹|九阴|九阳|降龙|丐帮|少林|武当|峨眉|明教|桃花岛|华山|全真|古墓派|黄药师|欧阳锋|洪七公|杨康|襄阳|江南七怪|楚留香|陆小凤|李寻欢|小李飞刀|阿飞|沈浪|王怜花|萧十一郎|傅红雪|叶开|西门吹雪|叶孤城|花满楼|司空摘星|胡铁花|林仙儿|上官金虹|绝代双骄|小鱼儿|花无缺|兵器谱|移花宫|青龙会|万马堂|圆月弯刀|丁鹏|孔雀翎|长生剑/u;
const MODERN_IP = /哈利波特|霍格沃茨|钢铁侠|托尼史塔克|蝙蝠侠|蜘蛛侠|小丑|美国队长|复仇者联盟|米老鼠|米奇|唐老鸭|小猪佩奇|汪汪队|奥特曼|冰雪奇缘|泰坦尼克|盗梦空间|星际穿越|无间道|功夫熊猫|流浪地球|哪吒之魔童|疯狂动物城|冰雪奇缘|哈利·波特/u;

test('script-common 构造器输出满足 instruction 正则与文风预算边界', () => {
  const profile = PROFILE_BUILD['script-short-drama'];
  const style = buildScriptStyle({
    heading: '测试格式基准',
    profile,
    minWordsPerChapter: 120,
    speechBudget: '净台词 45–80 字、动作拍 4–7 个',
    rules: ['测试规则一', '测试规则二'],
  });
  assert.ok(style.startsWith('# ') && style.endsWith('\n'));
  assert.ok(style.length <= 2400, `style length=${style.length}`);
  const head = style.slice(0, 2200);
  for (const marker of ['## ', '△', '[VO]', '[OS]', '[SFX]', '[画面文字]', '（本集完）', '15–30']) {
    assert.ok(head.includes(marker), `style head missing ${marker}`);
  }
  const instruction = buildScriptInstruction(profile, 120, '按类型推进。');
  assert.match(instruction, /已保存的本章细纲.*已提交正文/u);
  assert.match(instruction, /只写本章/u);
  assert.ok(instruction.length <= 500);

  const header = buildScriptOutlineHeader({
    durationText: '每集 15–30 秒',
    targetWindowText: '15–30 秒',
    defaultEpisodes: 3,
    formatName: 'scene-beat',
    independentNote: '单集独立',
    episodes: ['第一集内容', '第二集内容', '第三集收束'],
  });
  for (let k = 1; k <= 3; k += 1) assert.ok(header.includes(`- 第${k}集：`));
});

test('12 个剧本模板模块齐备、元数据与清单规划一致', () => {
  assert.deepEqual(MODULES.map(([id]) => id), EXPECTED_SCRIPT_IDS);
  assert.equal(SCRIPT_SHELF_FILTERS.length, 3);
  assert.equal(SCRIPT_DURATION_TIERS.length, 3);
  assert.equal(SCRIPT_FORMAT_KINDS.length, 2);
  const tally = (fn) => MODULES.reduce((acc, [id]) => {
    const key = fn(EXPECTED_META[id]);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(tally((m) => m.shelf), { base: 3, hollywood: 5, kids: 4 });
  assert.deepEqual(tally((m) => m.tier), { '15-30s': 2, '5m': 4, '10m': 6 });
  assert.deepEqual(tally((m) => m.format), { 'scene-beat': 7, 'hollywood-spec': 5 });
});

test('12 个剧本模板逐一验证五类资料、细纲四字段、时间轴与预算位置', () => {
  const outlineBodies = new Map();
  for (const [id, content] of MODULES) {
    const meta = EXPECTED_META[id];
    const profile = PROFILE_BUILD[id];
    assert.equal(profile.format, meta.format, `${id} format`);
    assert.equal(profile.durationTier, meta.tier, `${id} tier`);
    assert.equal(profile.targetSeconds.min <= profile.targetSeconds.max, true);

    const files = renderNovelTemplate(content, '书名');
    assert.deepEqual(files.map(([path]) => path).sort(), PATHS, id);
    const byPath = Object.fromEntries(files);
    for (const [path, text] of files) {
      assert.ok(text.startsWith('# ') && text.endsWith('\n'), `${id} ${path} heading/newline`);
    }

    const brief = byPath[FIRST_CHAPTER_OUTLINE_PATH];
    assert.ok(outlineBodyChars(brief) >= 40, id);
    for (const field of ['本章目标', '主要冲突', '关键事件', '结尾钩子']) {
      const lines = [...brief.matchAll(new RegExp(`^- ${field}：(.+)$`, 'gmu'))];
      assert.equal(lines.length, 1, `${id} ${field} count`);
      assert.ok((lines[0][1].match(/\p{L}/gu) || []).length >= 30, `${id} ${field} letters`);
    }

    const goal = content.chapter.goal;
    assert.ok(goal.includes(`默认 ${meta.episodes} 集`) || goal.includes(`默认${meta.episodes}集`), `${id} goal episode count`);
    assert.match(goal, /时长|秒|分钟/u, `${id} goal duration`);

    const events = content.chapter.events;
    assert.ok(events.includes('；'), `${id} events separator`);
    if (meta.tier === '15-30s') {
      assert.ok(events.includes('0–3秒'), `${id} events 0-3s hook`);
      const ranges = [...events.matchAll(/(\d+)\s*–\s*(\d+)\s*秒/gu)].map((m) => [Number(m[1]), Number(m[2])]);
      assert.ok(ranges.length >= 3, `${id} events second ranges`);
      const lastEnd = ranges[ranges.length - 1][1];
      assert.ok(lastEnd >= 15 && lastEnd <= 30, `${id} last second end=${lastEnd}`);
    } else {
      const ranges = [...events.matchAll(/(\d+):(\d{2})–(\d+):(\d{2})/gu)].map((m) => [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])]);
      assert.ok(ranges.length >= 4, `${id} events min:sec ranges`);
      const lastEnd = ranges[ranges.length - 1][1];
      assert.ok(lastEnd >= profile.targetSeconds.min && lastEnd <= profile.targetSeconds.max, `${id} last time end=${lastEnd}s`);
    }

    const master = byPath['大纲/总纲.md'];
    assert.match(master, /^# 书名 总纲\n/u, id);
    assert.match(master, /示例，请替换/u, id);
    const masterHead = master.slice(0, 2800);
    for (let k = 1; k <= meta.episodes; k += 1) {
      assert.ok(masterHead.includes(`- 第${k}集：`), `${id} episode ${k} missing in first 2800 chars`);
    }
    assert.equal(outlineBodies.has(master), false, `${id} duplicate outline`);
    outlineBodies.set(master, id);

    const world = byPath['设定/世界观.md'];
    const chars = byPath['设定/人物卡.md'];
    assert.ok(countReadableChars(world) <= 1400 && world.length <= 1480, `${id} world too long`);
    assert.ok(countReadableChars(chars) <= 1400 && chars.length <= 1480, `${id} characters too long`);

    const style = byPath['设定/文风基准.md'];
    assert.ok(style.length <= 2400, `${id} style length=${style.length}`);
    const styleHead = style.slice(0, 2200);
    if (meta.format === 'scene-beat') {
      for (const marker of ['## ', '△', '：', '[VO]', '[OS]', '[SFX]', '[画面文字]', '（本集完）']) {
        assert.ok(styleHead.includes(marker), `${id} style missing ${marker}`);
      }
    } else {
      for (const marker of ['INT.', 'EXT.', '**', '短括注', 'FADE IN:', 'FADE OUT.', '1 页≈1 分钟']) {
        assert.ok(styleHead.includes(marker), `${id} hw style missing ${marker}`);
      }
      assert.ok(styleHead.includes('(V.O.)') || styleHead.includes('O.S.'), `${id} V.O./O.S. missing`);
    }
    if (id === 'script-kids-musical') {
      assert.ok(styleHead.includes('♪'), 'musical style missing ♪ in first 2200 chars');
    }
    assert.ok(styleHead.includes(String(profile.targetSeconds.min)) && styleHead.includes(String(profile.targetSeconds.max)), `${id} target window missing in style head`);

    const instruction = content.instruction;
    assert.match(instruction, /已保存的本章细纲.*已提交正文/u, id);
    assert.match(instruction, /只写本章/u, id);
    assert.ok(instruction.includes(String(profile.targetSeconds.min)) && instruction.includes(String(profile.targetSeconds.max)), `${id} instruction window`);
    assert.ok(instruction.includes(String(meta.minWords)), `${id} instruction minWords`);
  }
});

test('全部 12 个剧本模板内容原创：禁词、现代影视专名与跨模板防换皮重合检查', () => {
  const nonHeadingLines = new Map();
  for (const [id, content] of MODULES) {
    const files = renderNovelTemplate(content, '书名');
    const material = [content.instruction, ...files.map(([, text]) => text)].join('\n');
    assert.doesNotMatch(material, BORROWED, `${id} borrowed wuxia names`);
    assert.doesNotMatch(material, MODERN_IP, `${id} modern IP names`);
    assert.doesNotMatch(material, /金庸|古龙|!\[|https?:\/\/|\$\{|好莱圬/u, `${id} banned tokens`);

    const lines = new Set(
      content.outline.split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length >= 12 && !l.startsWith('#')),
    );
    nonHeadingLines.set(id, lines);
  }
  for (let i = 0; i < MODULES.length; i += 1) {
    for (let j = i + 1; j < MODULES.length; j += 1) {
      const [idA] = MODULES[i];
      const [idB] = MODULES[j];
      const setA = nonHeadingLines.get(idA);
      const setB = nonHeadingLines.get(idB);
      const shared = [...setA].filter((line) => setB.has(line)).length;
      const ratio = shared / Math.max(1, Math.min(setA.size, setB.size));
      assert.ok(ratio < 0.3, `${idA} vs ${idB} outline line overlap ${(ratio * 100).toFixed(1)}%`);
    }
  }
});

test('儿童适龄边界：幼儿模板纯正向无惊吓元素，音乐剧唱段样例可被解析器识别', () => {
  const toddler = MODULES.find(([id]) => id === 'script-kids-toddler')[1];
  const toddlerMaterial = [toddler.instruction, ...renderNovelTemplate(toddler, '幼儿').map(([, t]) => t)].join('\n');
  assert.doesNotMatch(toddlerMaterial, /血腥|恐怖|杀人|怪物|鬼怪|欺负|辱骂|惩罚/u);

  const musical = MODULES.find(([id]) => id === 'script-kids-musical')[1];
  const songSample = [
    '# 第1集 测试',
    '## 1-1 外 · 草地 · 夜',
    '△ 米粒轻轻摇沙锤。',
    '♪ 米粒：小溪水，往前走',
    '♪ 合唱：啦啦啦，跟着唱',
    '（本集完）',
  ].join('\n');
  const analysis = analyzeScriptText(songSample, 'scene-beat');
  assert.equal(analysis.songZhUnits, 6 + 6);
  assert.equal(analysis.actionBeats, 1);
  assert.ok(musical.style.includes('♪ 角色名：歌词') || musical.style.includes('♪ 角色：歌词'));
});
