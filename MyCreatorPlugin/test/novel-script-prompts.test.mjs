import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDraftPrompt, buildReviewPrompt } from '../src/host/novel/service.ts';
import { outlinePreparationPrompt, parsePreparedOutline } from '../src/host/novel/outline-preparation.ts';
import { createInitialNovelState } from '../src/host/novel/store.ts';
import { outlineBodyChars } from '../src/host/novel/schema.ts';
import { scriptTemplateMeta } from '../src/shared/novel-template.ts';

function runRecord(instruction = '') {
  return { runId: 'r-prompt-1', chapter: 1, instruction, action: 'write_next' };
}

test('剧本作品起草 prompt 使用真实字数下限与时长窗口，小说作品 prompt 保持原文本', () => {
  const novelState = createInitialNovelState('普通小说');
  const novelDraft = buildDraftPrompt({ rootDir: '/tmp/book', run: runRecord(), state: novelState });
  assert.ok(novelDraft.includes('默认 2000 字'));
  assert.ok(!novelDraft.includes('本作品为剧本单集'));
  assert.ok(!buildReviewPrompt({ rootDir: '/tmp/book', run: runRecord(), state: novelState }).includes('剧本单集审稿补充'));

  const meta = scriptTemplateMeta('script-short-drama');
  const scriptState = createInitialNovelState('短剧作品');
  scriptState.book.script = structuredClone(meta.bookProfile);
  scriptState.book.min_words_per_chapter = meta.minWordsPerChapter;
  const scriptDraft = buildDraftPrompt({ rootDir: '/tmp/book', run: runRecord(), state: scriptState });
  assert.ok(scriptDraft.includes('不得低于 120 字'));
  assert.ok(scriptDraft.includes('15–30 秒'));
  assert.ok(scriptDraft.includes('scene-beat'));
  assert.ok(scriptDraft.includes('△ 动作拍行'));
  assert.ok(!scriptDraft.includes('默认 2000 字'));

  const review = buildReviewPrompt({ rootDir: '/tmp/book', run: runRecord(), state: scriptState });
  assert.ok(review.includes('剧本单集审稿补充'));
  assert.ok(review.includes('stats.scriptDuration'));
  assert.ok(review.includes('category'));
  assert.ok(review.includes('setting|timeline|continuity|character|logic|foreshadow|style'));

  const hwState = createInitialNovelState('好莱坞作品');
  hwState.book.script = structuredClone(scriptTemplateMeta('script-hw-action').bookProfile);
  hwState.book.min_words_per_chapter = 2200;
  const hwDraft = buildDraftPrompt({ rootDir: '/tmp/book', run: runRecord(), state: hwState });
  assert.ok(hwDraft.includes('hollywood-spec'));
  assert.ok(hwDraft.includes('**角色名**'));
  assert.ok(hwDraft.includes('不得低于 2200 字'));
});

test('补细纲 prompt 在剧本作品下注入时间轴与终集规则，四字段协议保持不变', () => {
  const context = {
    chapter: 2, revision: 1, previous: 1, stateDigest: 'abc', instruction: '',
    recent: [{ chapter: 1, summary: '首集自证成功' }], foreshadows: [], commitments: [], constraints: [], sources: [], digest: 'd',
  };
  const basePrompt = outlinePreparationPrompt('r-1', context);
  assert.ok(!basePrompt.includes('【剧本单集特别要求】'));

  const script = scriptTemplateMeta('script-short-drama').bookProfile;
  const scriptPrompt = outlinePreparationPrompt('r-1', context, script);
  assert.ok(scriptPrompt.includes('【剧本单集特别要求】'));
  assert.ok(scriptPrompt.includes('15–30 秒'));
  assert.ok(scriptPrompt.includes('0–3秒'));
  assert.ok(scriptPrompt.includes('终集'));

  const modelReply = JSON.stringify({
    runId: 'r-1',
    chapter: 2,
    goal: '本集为默认 30 集中的第 2 集，处于第一折追更升级段，目标成片时长窗口 15–30 秒；程知夏要在巡查到场前核对取表凭条外盒编号并揭穿编号错配。',
    conflict: '陌生男人催她交表想立刻离场，佟掌柜想收回存根掩盖换盒事实；程知夏必须用手头登记卡和表壳刻痕当筹码顶住两人。',
    events: '0–3秒：陌生男人伸手抢柜台上怀表被程知夏用目镜盒挡住；3–10秒：佟掌柜递来存根让她签收交接，程知夏翻到背面比对编号；10–22秒：她发现外盒刻号与凭条墨字差一位，当众念出刻号让众人核对；22–28秒：男人脸色骤变伸手去夺登记册残页',
    hook: '程知夏把登记册举高避开他的手，残页边缘在灯光下露出一行被撕剩的蓝黑墨水日期——正是半个月前那个男人第一次来店里踩点的日子。',
  });
  const markdown = parsePreparedOutline(modelReply, 'r-1', 2);
  assert.ok(markdown.includes('- 本章目标：'));
  assert.ok(markdown.includes('0–3秒：'));
  assert.ok(outlineBodyChars(markdown) >= 40);
  assert.equal(markdown.trim().split('\n').filter((l) => l.startsWith('- ')).length, 4);
});
