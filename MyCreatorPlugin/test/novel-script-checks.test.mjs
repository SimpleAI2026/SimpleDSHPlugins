import assert from 'node:assert/strict';
import test from 'node:test';
import { runDeterministicChecks, summarizeChecks, resolveChapterMinWords } from '../src/host/novel/checks.ts';
import { createInitialNovelState } from '../src/host/novel/store.ts';
import { makeScriptBookProfile } from '../src/shared/novel-script.ts';
import { analyzeScriptText, estimateScriptDuration } from '../src/host/novel/script-format.ts';


function stateWithProfile(profile, overrides = {}) {
  const state = createInitialNovelState('剧本测试');
  state.book.script = structuredClone(profile);
  state.book.min_words_per_chapter = overrides.minWords ?? 120;
  state.book.context_budget_chars = 24000;
  if (overrides.removeMinWords) delete state.book.min_words_per_chapter;
  return state;
}

// 用固定种子生成词汇与句序充分打散的中文句子，避免测试构造文本自身触发 12-gram 退化阈值
function buildVariedSpeech(targetZhChars) {
  const subjects = ['掌柜', '学徒', '船工', '医生', '画师', '律师', '农人', '司机', '教师', '警察', '商人', '工匠', '歌手', '猎人', '渔民'];
  const verbs = ['推开', '收起', '擦拭', '点亮', '合上', '递出', '拆开', '修好', '藏起', '辨认', '核对', '翻阅', '扣紧', '解开', '转交'];
  const objects = ['铜钥匙', '旧账本', '蓝布包', '铁盒', '钢笔', '车票', '钥匙扣', '怀表', '名册', '木箱', '信笺', '船票', '手电', '徽章', '放大镜'];
  const tails = ['然后望向窗外', '不再说一句话', '嘴角动了一下', '把灯挪近了些', '叹了口气起身', '抬头看了看钟', '手指微微一顿', '转身走向门口', '低声说了句什么', '点了点头坐下'];
  const lines = [];
  let zh = 0;
  let seed = 42;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  while (zh < targetZhChars) {
    const s = subjects[rand(subjects.length)];
    const v = verbs[rand(verbs.length)];
    const o = objects[rand(objects.length)];
    const t = tails[lines.length % tails.length];
    const sentence = `${s}${v}${o}，${t}`;
    lines.push(`${s}：${sentence}。`);
    zh += (sentence.match(/\p{Script=Han}/gu) || []).length;
  }
  return lines;
}

const SHORT_PROFILE = makeScriptBookProfile({
  format: 'scene-beat',
  durationTier: '15-30s',
  targetSeconds: { min: 15, max: 30 },
  speechCharsPerSecond: [3.8, 4.5],
  speechEnWordsPerSecond: [2.4, 3.0],
  actionBeatSeconds: [1.5, 2.8],
});

test('15–30 秒剧本达标样本不被 2000 字下限误杀，也不报 duration warning', () => {
  const text = [
    '# 第1集 表盖内侧',
    '## 1-1 内 · 典当行柜台 · 日',
    '人物：程知夏、佟掌柜',
    '△ 佟掌柜把怀表重重放在柜台上，指尖敲了敲玻璃台面。',
    '佟掌柜：修完还慢了两分，这叫什么手艺？',
    '△ 程知夏没接话，只拿起目镜贴近表盖边缘。',
    '程知夏：先看表盖里面，再谈快慢。',
    '△ 她把表盖翻转过来，推到灯光正下方。',
    '[VO] 程知夏：这行刻痕，不是我留的。',
    '△ 佟掌柜凑近半步，手指停在半空。',
    '程知夏：封存编号被人刮过一层。',
    '（本集完）',
  ].join('\n');
  const report = runDeterministicChecks({ text, state: stateWithProfile(SHORT_PROFILE, { minWords: 120 }), target: 'draft.md' });
  assert.ok(report.stats.chars >= 120 && report.stats.chars < 2000, `chars=${report.stats.chars}`);
  assert.deepEqual(report.errors, []);
  assert.equal(report.warnings.filter((w) => w.rule === 'duration' || w.rule === 'length').length, 0, JSON.stringify(report.warnings));
  assert.ok(report.stats.scriptDuration);
  assert.ok(report.stats.scriptDuration.midpointSeconds >= 15 && report.stats.scriptDuration.midpointSeconds <= 30);
  assert.deepEqual(summarizeChecks(report).errors, 0);
});

test('好莱坞英文句点 FADE OUT. 与中文结束行均不报 truncation；唱段重复三次不报 repetition', () => {
  const hwProfile = makeScriptBookProfile({
    format: 'hollywood-spec',
    durationTier: '10m',
    targetSeconds: { min: 1, max: 900 },
    speechCharsPerSecond: [3.6, 4.3],
    actionBeatSeconds: [2.2, 4.0],
  });
  const hwText = [
    'INT. 修船厂质检室 - 夜',
    '陆沉舟把铅封钥匙放在灯下，指腹擦过封蜡边缘。',
    '**陆沉舟**',
    '（低声）',
    '这蜡封昨天还不是这个颜色。',
    '',
    '**访客**',
    '你最好把它交给我。',
    '',
    '陆沉舟把钥匙收进内袋，抬手按灭台灯。',
    'FADE OUT.',
  ].join('\n');
  const hwReport = runDeterministicChecks({ text: hwText, state: stateWithProfile(hwProfile, { minWords: 50 }) });
  assert.equal(hwReport.errors.filter((e) => e.rule === 'truncation').length, 0, JSON.stringify(hwReport.errors));

  const musicalProfile = makeScriptBookProfile({
    format: 'scene-beat',
    durationTier: '5m',
    targetSeconds: { min: 1, max: 900 },
    speechCharsPerSecond: [3.2, 4.0],
    actionBeatSeconds: [2.2, 3.6],
    songCharsPerSecond: [2.6, 3.3],
  });
  const chorus = '♪ 小乐队：月光洒在溪谷的小路上我们一起向前方走去';
  const musicText = [
    '# 第1集 月光合唱',
    '## 1-1 外 · 溪谷草地 · 夜',
    '△ 咚咚把小手鼓放在石头上，呦呦举起草叶笛吹出第一个音。',
    chorus,
    '△ 米粒从树洞后探出脑袋，跟着节拍拍了两下爪子。',
    chorus,
    '咚咚：轮到米粒吹一句啦！',
    '△ 米粒深吸一口气，拿起一片干净的树叶放到嘴边。',
    chorus,
    '△ 三个伙伴相视一笑，溪水流过石头哗啦啦响着。',
    '（本集完）',
  ].join('\n');
  const musicReport = runDeterministicChecks({ text: musicText, state: stateWithProfile(musicalProfile, { minWords: 50 }) });
  assert.deepEqual(musicReport.errors, [], JSON.stringify(musicReport.errors));
});

test('时长中点越界只产生 warning 不阻断，字数低于下限产生 length error', () => {
  const seriesProfile = makeScriptBookProfile({
    format: 'scene-beat',
    durationTier: '5m',
    targetSeconds: { min: 240, max: 360 },
    speechCharsPerSecond: [3.8, 4.5],
    actionBeatSeconds: [2.0, 3.5],
  });
  // 台词约 1550 汉字 → 中点远超 360 秒；动作补足非空白字数且打散重复
  const speechLines = buildVariedSpeech(1550);
  const longText = [
    '# 第1集 长夜',
    '## 1-1 内 · 值班室 · 夜',
    ...speechLines,
    '△ 值班员起身把窗户推开一条缝，远处传来鸣笛声。',
    '（本集完）',
  ].join('\n');
  const overReport = runDeterministicChecks({ text: longText, state: stateWithProfile(seriesProfile, { minWords: 1000 }) });
  assert.ok(overReport.stats.chars >= 1000, `chars=${overReport.stats.chars}`);
  assert.deepEqual(overReport.errors, [], JSON.stringify(overReport.errors));
  assert.ok(overReport.stats.scriptDuration.midpointSeconds > 360, JSON.stringify(overReport.stats.scriptDuration));
  assert.ok(overReport.warnings.some((w) => w.rule === 'duration'));
  assert.match(overReport.warnings.find((w) => w.rule === 'duration').message, /非实测成片时长/);
  assert.equal(summarizeChecks(overReport).rules.duration >= 1, true);

  const shortDraft = '## 1-1 内 · 值班室 · 夜\n△ 许照推开门走进来。\n许照：今晚不停航。\n（本集完）';
  const underReport = runDeterministicChecks({ text: shortDraft, state: stateWithProfile(seriesProfile, { minWords: 1000 }) });
  assert.ok(underReport.errors.some((e) => e.rule === 'length'));
});

test('非唱段长段落复制仍报 repetition 且 evidence 可在原文逐字定位', () => {
  const repeatedAction = '△ 程知夏沿着柜台边缘慢慢走了一圈，又低头检查了一遍抽屉里的铜锁与封条。';
  const others = buildVariedSpeech(60).map((line) => line.replace(/^.*：/, '程知夏：'));
  const text = [
    '# 第1集 重复测试',
    '## 1-1 内 · 钟表铺 · 夜',
    repeatedAction,
    ...others.slice(0, 3),
    repeatedAction,
    ...others.slice(3),
    '（本集完）',
  ].join('\n');
  const report = runDeterministicChecks({ text, state: stateWithProfile(SHORT_PROFILE, { minWords: 50 }), path: 'draft.md' });
  const rep = report.errors.find((e) => e.rule === 'repetition' && e.message.includes('重复段落'));
  assert.ok(rep, JSON.stringify(report.errors));
  const ev = rep.evidence[0];
  assert.equal(text.slice(ev.offset, ev.offset + ev.excerpt.length), ev.excerpt);
  assert.equal(text.split('\n')[ev.line - 1].trim(), repeatedAction);
});

test('无 script 的小说作品严格保留旧规则（2000 字下限与 FADE OUT. 截断报错）', () => {
  const novelState = createInitialNovelState('旧小说');
  const shortText = '林雪推开门走了进来，屋里没有开灯。';
  const report = runDeterministicChecks({ text: shortText, state: novelState });
  assert.ok(report.errors.some((e) => e.rule === 'length'));
  assert.equal(report.stats.scriptDuration, undefined);

  const fadeOutReport = runDeterministicChecks({ text: `${shortText}\nFADE OUT.`, state: novelState });
  assert.ok(fadeOutReport.errors.some((e) => e.rule === 'truncation'));
  assert.equal(resolveChapterMinWords(novelState), 2000);
});

test('作者手动删掉 min_words_per_chapter 时，剧本按 durationTier 兜底而非退回 2000', () => {
  assert.equal(resolveChapterMinWords(stateWithProfile(SHORT_PROFILE, { removeMinWords: true })), 80);
});

test('六组剧本参数（G1–G6）参考组合的中点均落在各自目标窗口内', () => {
  const mk = (format, durationTier, targetSeconds, speechCharsPerSecond, actionBeatSeconds, extra = {}) =>
    makeScriptBookProfile({ format, durationTier, targetSeconds, speechCharsPerSecond, actionBeatSeconds, ...extra });
  const g1 = mk('scene-beat', '15-30s', { min: 15, max: 30 }, [3.8, 4.5], [1.5, 2.8]);
  const g2 = mk('scene-beat', '5m', { min: 240, max: 360 }, [3.8, 4.5], [2.0, 3.5]);
  const g3 = mk('scene-beat', '10m', { min: 510, max: 690 }, [3.6, 4.3], [2.2, 4.0]);
  const g4 = mk('scene-beat', '5m', { min: 240, max: 360 }, [3.2, 4.0], [2.2, 3.6]);
  const g5 = mk('scene-beat', '5m', { min: 240, max: 360 }, [3.2, 4.0], [2.2, 3.6], { songCharsPerSecond: [2.6, 3.3] });
  const g6 = mk('scene-beat', '15-30s', { min: 15, max: 30 }, [2.5, 3.2], [2.0, 3.5]);

  const base = analyzeScriptText('', 'scene-beat');
  const makeA = (speech, action, song = 0) => ({ ...base, speechZhUnits: speech, actionBeats: action, songZhUnits: song });
  const combos = [
    [g1, makeA(60, 5)],
    [g2, makeA(800, 45)],
    [g3, makeA(1400, 75)],
    [g4, makeA(680, 45)],
    [g5, makeA(360, 42, 280)],
    [g6, makeA(36, 4)],
  ];
  for (const [profile, analysis] of combos) {
    const est = estimateScriptDuration(analysis, profile);
    assert.ok(est.midpointSeconds >= profile.targetSeconds.min && est.midpointSeconds <= profile.targetSeconds.max,
      `mid=${est.midpointSeconds} not in ${profile.targetSeconds.min}-${profile.targetSeconds.max}`);
  }
});
