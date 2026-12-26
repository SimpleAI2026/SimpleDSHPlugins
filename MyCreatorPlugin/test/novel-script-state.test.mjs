import assert from 'node:assert/strict';
import test from 'node:test';
import { validateNovelState } from '../src/host/novel/schema.ts';
import { createInitialNovelState } from '../src/host/novel/store.ts';
import { makeScriptBookProfile } from '../src/shared/novel-script.ts';

function validProfile() {
  return makeScriptBookProfile({
    format: 'scene-beat',
    durationTier: '15-30s',
    targetSeconds: { min: 15, max: 30 },
    speechCharsPerSecond: [3.8, 4.5],
    actionBeatSeconds: [1.5, 2.8],
  });
}

test('book.script：合法配置通过，无 script 的旧小说状态完全不变', () => {
  const legacy = createInitialNovelState('旧小说');
  assert.equal(legacy.book.script, undefined);
  assert.deepEqual(validateNovelState(legacy), { ok: true, errors: [] });

  const withScript = structuredClone(legacy);
  withScript.book.script = validProfile();
  withScript.book.min_words_per_chapter = 120;
  withScript.book.context_budget_chars = 24000;
  const result = validateNovelState(withScript);
  assert.deepEqual(result, { ok: true, errors: [] });
});

test('book.script：非法枚举、颠倒区间、非递增元组与坏类型均报明确错误', () => {
  const cases = [
    ['script 非对象', null, 'book.script 必须是对象'],
    ['format 非法', { ...validProfile(), format: 'prose' }, 'book.script.format'],
    ['durationTier 非法', { ...validProfile(), durationTier: '2m' }, 'book.script.durationTier'],
    ['targetSeconds 颠倒', { ...validProfile(), targetSeconds: { min: 30, max: 15 } }, 'book.script.targetSeconds'],
    ['targetSeconds 非正', { ...validProfile(), targetSeconds: { min: 0, max: 30 } }, 'book.script.targetSeconds'],
    ['语速递减', { ...validProfile(), speechCharsPerSecond: [4.5, 3.8] }, 'book.script.speechCharsPerSecond'],
    ['动作拍时非二元', { ...validProfile(), actionBeatSeconds: [1] }, 'book.script.actionBeatSeconds'],
    ['唱段语速为负', { ...validProfile(), songCharsPerSecond: [-1, 2] }, 'book.script.songCharsPerSecond'],
  ];
  for (const [label, script, expected] of cases) {
    const state = createInitialNovelState('测试');
    state.book.script = script;
    const result = validateNovelState(state);
    assert.equal(result.ok, false, label);
    assert.ok(result.errors.some((msg) => msg.includes(expected)), `${label}: ${result.errors.join('; ')}`);
  }
});

test('book.script：允许作者合法调整 targetSeconds 窗口而不强制档位默认值', () => {
  const state = createInitialNovelState('调整窗口');
  const custom = validProfile();
  custom.targetSeconds = { min: 18, max: 28 };
  state.book.script = custom;
  assert.equal(validateNovelState(state).ok, true);
});

import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialNovelSkeleton } from '../src/host/novel/scaffold.ts';
import { writeNovelState, contentHash } from '../src/host/novel/store.ts';
import { createRun, writeRun } from '../src/host/novel/ledger.ts';
import { commitNovelState } from '../src/host/novel/commit.ts';
import { verifyReviewFindings } from '../src/host/novel/review.ts';
import { runDeterministicChecks } from '../src/host/novel/checks.ts';

test('initialNovelSkeleton：剧本模板写入 book.script 与档位参数，旧小说与空白完全不写 script', () => {
  const now = '2026-12-25T10:00:00.000Z';
  const cases = [
    ['script-short-drama', '15-30s', 120, 15, 30],
    ['script-kids-toddler', '15-30s', 80, 15, 30],
    ['script-long-series', '5m', 1000, 240, 360],
    ['script-film-sequences', '10m', 2200, 510, 690],
  ];
  for (const [templateId, tier, minWords, minS, maxS] of cases) {
    const files = initialNovelSkeleton('剧本名', now, { templateId, templateVersion: 1 });
    const map = Object.fromEntries(files);
    const state = JSON.parse(map['追踪/state.json']);
    assert.equal(state.state_revision, 0);
    assert.equal(state.last_chapter, 0);
    assert.equal(state.book.min_words_per_chapter, minWords, templateId);
    assert.equal(state.book.context_budget_chars, 24000, templateId);
    assert.equal(state.book.script.durationTier, tier, templateId);
    assert.deepEqual(state.book.script.targetSeconds, { min: minS, max: maxS });
    assert.deepEqual(validateNovelState(state), { ok: true, errors: [] });
    assert.equal(map['大纲/总纲.md'].startsWith('# 剧本名 总纲\n'), true);
    assert.equal(Object.keys(map).some((p) => p.startsWith('正文/')), false, '建书不预写正文');
  }

  const blank = JSON.parse(Object.fromEntries(initialNovelSkeleton('空白书', now))['追踪/state.json']);
  assert.equal('script' in blank.book, false);
  assert.equal(blank.book.min_words_per_chapter, 2000);
  const novelTpl = JSON.parse(Object.fromEntries(initialNovelSkeleton('小说', now, { templateId: 'three-act-structure', templateVersion: 1 }))['追踪/state.json']);
  assert.equal('script' in novelTpl.book, false);
  assert.equal(novelTpl.book.min_words_per_chapter, 2000);
});

test('剧本作品从骨架建目录到 commitNovelState 全链路：提交重跑不被小说默认规则拦截', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'mycreator-script-commit-'));
  t.after(async () => { await rm(root, { recursive: true, force: true }); });
  const now = '2026-12-25T10:00:00.000Z';
  const files = initialNovelSkeleton('修表行短剧', now, { templateId: 'script-short-drama', templateVersion: 1 });
  for (const [rel, text] of files) {
    const abs = join(root, rel);
    await mkdir(join(abs, '..'), { recursive: true });
    await writeFile(abs, text, 'utf8');
  }

  const draftText = [
    '# 第1集 表盖内侧的刻痕',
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
    '△ 柜台外的人群忽然安静下来，谁也没有先说话。',
    '（本集完）',
  ].join('\n');

  const state = JSON.parse(await readFile(join(root, '追踪/state.json'), 'utf8'));
  assert.equal(state.book.min_words_per_chapter, 120);

  const runId = 'r-script-1';
  const runDir = join(root, '.novel', 'runs', runId);
  await mkdir(runDir, { recursive: true });
  const findings = [];
  const verified = verifyReviewFindings({ schema_version: 1, chapter: 1, findings }, draftText, {
    runId, chapter: 1, verifiedAt: now,
  });
  const delta = {
    schema_version: 1,
    chapter_summary: '程知夏用表盖内侧刻痕自证，发现封存编号被刮改。',
    character_changes: [{ name: '程知夏', changes: { location: '典当行柜台', state: '冷静核对' } }],
    foreshadow_changes: [{ action: 'upsert', id: 'F001', title: '被刮改的封存编号', status: 'open', planted_chapter: 1, importance: 'high' }],
    timeline_events: [{ id: 'T001', chapter: 1, objective_fact: '表盖刻痕不属于知夏修复记录', reader_knowledge: '发现调包线索', reveal_status: 'partial' }],
    constraints: ['表盖刻痕在刮改前已由知夏拍照存档'],
    next_chapter_commitments: ['第2集核对取表凭条外盒编号'],
  };
  await writeFile(join(runDir, 'draft.md'), draftText, 'utf8');
  await writeFile(join(runDir, 'review.json'), JSON.stringify({ schema_version: 1, findings }), 'utf8');
  await writeFile(join(runDir, 'review-verified.json'), JSON.stringify(verified), 'utf8');
  await writeFile(join(runDir, 'delta.json'), JSON.stringify(delta), 'utf8');

  const run = createRun({ runId, action: 'write_next', chapter: 1, instruction: '', sessionId: 's', stateRevisionAtStart: 0 });
  run.status = 'awaiting_commit';
  run.currentStage = 'commit';
  for (const stage of ['brief', 'context_pack', 'draft', 'checks', 'review']) run.stages[stage] = { status: 'succeeded' };
  run.stages.commit = { status: 'waiting' };
  run.acceptedArtifact = 'draft.md';
  run.acceptedHashes = { 'draft.md': contentHash(draftText) };
  run.artifacts = ['draft.md', 'checks.json', 'review-verified.json', 'delta.json'];
  writeRun(root, run);

  const result = commitNovelState({ rootDir: root, runId, expectedStateRevision: 0 });
  assert.equal(result.idempotent, false);
  assert.equal(result.state.state_revision, 1);
  assert.equal(result.state.last_chapter, 1);
  assert.equal(await readFile(join(root, '正文/第001章.md'), 'utf8'), draftText);
  assert.equal(existsSync(join(root, '正文/第001集.md')), false, '底层文件名仍保持第NNN章契约');
  assert.equal(result.state.chapter_summaries[0].content_hash, contentHash(draftText));

  // 手改 state 配置调高下限后再次检查能读到作者修改后的参数
  const raised = structuredClone(state);
  raised.book.min_words_per_chapter = 500;
  assert.ok(runDeterministicChecks({ text: draftText, state: raised }).errors.some((e) => e.rule === 'length'));
});
