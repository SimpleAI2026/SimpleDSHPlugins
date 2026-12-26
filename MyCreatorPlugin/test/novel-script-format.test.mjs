import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeScriptText, estimateScriptDuration } from '../src/host/novel/script-format.ts';

test('scene-beat 行分类：场景头/人物列表/SFX 不计台词，对白去内联括注，唱段与屏幕字分开', () => {
  const text = [
    '# 第1集 怀表上的刻痕',
    '人物：程知夏、佟掌柜',
    '## 1-1 内 · 钟表铺 · 日',
    '△ 程知夏把放大镜推到一边，目光停在怀表背面的划痕上。',
    '程知夏（低声）：这刻痕不对。',
    '佟掌柜：哪里不对？',
    '[VO] 程知夏：有人动过我的工具。',
    '[OS] 门外声音：开门！',
    '[SFX] 怀表发条崩断声',
    '[画面文字] 三日后',
    '♪ 程知夏：时光不回头',
    '♪ 合唱副歌：一起把歌唱',
    '（本集完）',
  ].join('\n');
  const analysis = analyzeScriptText(text, 'scene-beat');
  assert.equal(analysis.sceneCount, 1);
  // 「这刻痕不对」5 + 「哪里不对」4 + VO「有人动过我的工具」8 + OS「开门」2 = 19 汉字
  assert.equal(analysis.speechZhUnits, 19);
  assert.equal(analysis.sfxCount, 1);
  assert.equal(analysis.screenChars, 3);
  assert.equal(analysis.songZhUnits, 5 + 5);
  assert.equal(analysis.hasEndMarker, true);
  // 动作 1 行 = 1 拍
  assert.equal(analysis.actionBeats, 1);
  // 唱段、场景头、SFX、人物列表、结束行均不进重复样本；动作、对白、VO、OS、画面文字进入
  assert.equal(analysis.repetitionLines.length, 6);
  assert.ok(analysis.repetitionLines.some((item) => item.text.includes('程知夏（低声）')));
});

test('scene-beat 支持英文台词计数与超长动作行拆拍、HTML 注释忽略', () => {
  const actionBody = '她穿过长长的走廊推开每一扇虚掩的房门检查窗台上的灰尘与脚印'.repeat(3); // >60 汉字
  const text = [
    '# 第1集 测试',
    '## 1-1 外 · 街角 · 夜',
    `△ ${actionBody}`,
    'Maya：Stop right there.',
    '<!-- 注释：旁白：这不是台词 -->',
    '（她点点头）',
  ].join('\n');
  const analysis = analyzeScriptText(text, 'scene-beat');
  assert.equal(analysis.speechEnWords, 3);
  assert.equal(analysis.speechZhUnits, 0);
  // 长动作拆多拍 + 舞台说明 1 拍
  assert.ok(analysis.actionBeats >= 3, `actionBeats=${analysis.actionBeats}`);
});

test('hollywood-spec 状态机：人物 cue、括注与多行对白分离，空行结束对白块', () => {
  const text = [
    '# 第1集 铅封钥匙',
    'FADE IN:',
    'INT. 修船厂质检室 - 夜',
    '',
    '陆沉舟（34）坐在灯下，把一枚铅封钥匙放在掌心翻看。门外传来两声敲门。',
    '',
    '**陆沉舟**',
    '（压低声音）',
    '进来之前，',
    '先报上你的名字。',
    '',
    '**访客 (V.O.)**',
    '我是船级社派来的，',
    '钥匙是我的。',
    '',
    '陆沉舟起身关掉台灯，只留下工作台上的应急灯。',
    'CUT TO:',
    'EXT. 修船厂码头 - 夜',
    '',
    '海风吹动缆绳。',
    'FADE OUT.',
  ].join('\n');
  const analysis = analyzeScriptText(text, 'hollywood-spec');
  assert.equal(analysis.sceneCount, 2);
  // 陆沉舟对白「进来之前先报上你的名字」11 字 + 访客对白「我是船级社派来的钥匙是我的」13 字 = 24
  assert.equal(analysis.speechZhUnits, 24);
  assert.equal(analysis.speechEnWords, 0);
  // 动作段 3 段（陆沉舟坐灯下、陆沉舟起身关灯、海风吹动缆绳）各 1 拍
  assert.equal(analysis.actionBeats, 3);
  assert.equal(analysis.hasEndMarker, true);
});

test('hollywood-spec 英文对白与长动作段按词数与 45 字阈值折算', () => {
  const longAction = 'Maya crosses the rain slick pier and checks every bollard for the hidden chalk mark ';
  const text = [
    'EXT. PIER - NIGHT',
    `${longAction}${longAction}`,
    '',
    '**MAYA**',
    '(whispers)',
    'I need more time.',
    'We are not safe here.',
    '',
    '**BOATMAN (O.S.)**',
    'Cast off now.',
  ].join('\n');
  const analysis = analyzeScriptText(text, 'hollywood-spec');
  assert.equal(analysis.speechEnWords, 4 + 5 + 3);
  assert.equal(analysis.speechZhUnits, 0);
  assert.ok(analysis.actionBeats >= 2);
});

const BASE_PROFILE = {
  format: 'scene-beat',
  durationTier: '15-30s',
  targetSeconds: { min: 15, max: 30 },
  speechCharsPerSecond: [4, 5],
  speechEnWordsPerSecond: [2, 4],
  actionBeatSeconds: [2, 3],
  songCharsPerSecond: [4, 5],
  onScreenCharsPerSecond: [4, 5],
};

test('时长估算无舍入精确例：40 字+4 拍=16–22（中点 19），120 字=32–42（中点 37）', () => {
  const shortAnalysis = {
    ...analyzeScriptText('## 1-1 内 · 屋 · 日\n' + '这是一句十个字以内的测试台词文本' , 'scene-beat'),
    speechZhUnits: 40,
    actionBeats: 4,
  };
  const est = estimateScriptDuration(shortAnalysis, BASE_PROFILE);
  assert.equal(est.estMinSeconds, 16);
  assert.equal(est.estMaxSeconds, 22);
  assert.equal(est.midpointSeconds, 19);
  assert.ok(est.midpointSeconds >= 15 && est.midpointSeconds <= 30);

  const longEst = estimateScriptDuration({ ...shortAnalysis, speechZhUnits: 120 }, BASE_PROFILE);
  assert.equal(longEst.estMinSeconds, 32);
  assert.equal(longEst.estMaxSeconds, 42);
  assert.equal(longEst.midpointSeconds, 37);
  assert.ok(longEst.midpointSeconds > 30);
});

test('时长估算中英混读、唱段、屏幕字共同计入且确定性一致', () => {
  const analysis = {
    ...analyzeScriptText('', 'scene-beat'),
    speechZhUnits: 40,
    speechEnWords: 8,
    songZhUnits: 20,
    songEnWords: 0,
    screenChars: 8,
    actionBeats: 4,
  };
  const a = estimateScriptDuration(analysis, BASE_PROFILE);
  const b = estimateScriptDuration(analysis, BASE_PROFILE);
  assert.deepEqual(a, b);
  // zh speech: 40/5=8 .. 40/4=10；en speech: 8/4=2 .. 8/2=4；song: 20/5=4 .. 20/4=5
  // action: 4*2=8 .. 4*3=12；screen: 8/5=1.6 .. 8/4=2
  assert.equal(a.estMinSeconds, 8 + 2 + 4 + 8 + 1.6);
  assert.equal(a.estMaxSeconds, 10 + 4 + 5 + 12 + 2);
});
