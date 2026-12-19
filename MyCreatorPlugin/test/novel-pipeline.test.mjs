import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const imp = (rel) => import(pathToFileURL(new URL(`../src/host/novel/${rel}`, import.meta.url).pathname).href);
const {
  validateNovelState,
  validateDelta,
  parseOutlineChapter,
  parseChapterFileName,
  outlineBodyChars,
  chapterFileName,
} = await imp('schema.ts');
const store = await imp('store.ts');
const { scaffoldNovel } = await imp('scaffold.ts');
const { decideOutlineGuard, isNovelGuardWorkspace } = await import(pathToFileURL(new URL('../src/host/hooks/outline-guard.ts', import.meta.url).pathname).href);
const { buildContextPack } = await imp('context-pack.ts');
const { runDeterministicChecks } = await imp('checks.ts');
const reviewModule = await imp('review.ts');
const { commitNovelState } = await imp('commit.ts');
const { createRun, writeRun } = await imp('ledger.ts');
const { writeProjection, buildNovelIndex } = await imp('projection.ts');

const RANDOM_POOL = '天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏闰余成岁律吕调阳云腾致雨露结为霜金生丽水玉出昆冈剑号巨阙珠称夜光果珍李柰菜重芥姜海咸河淡鳞潜羽翔龙师火帝鸟官人皇始制文字乃服衣裳推位让国有虞陶唐吊民伐罪周发殷汤坐朝问道垂拱平章爱育黎首臣伏戎羌遐迩一体率宾归王鸣凤在竹白驹食场化被草木赖及万方';
function randomProse(length = 2200, seed = 42) {
  let state = seed;
  const rnd = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const chars = [];
  for (let i = 0; i < length; i += 1) chars.push(RANDOM_POOL[Math.floor(rnd() * RANDOM_POOL.length)]);
  return `${chars.join('')}。`;
}
async function tempWorkspace(t, label = 'novel-unit-') {
  const root = await mkdtemp(join(tmpdir(), label));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 2 }));
  return root;
}

test('小说 v1 schema：合法状态、缺字段、错类型、非法枚举与章号细纲解析', async (t) => {
  const root = await tempWorkspace(t);
  const state = store.createInitialNovelState('测试书');
  assert.equal(validateNovelState(state).ok, true);
  assert.equal(validateNovelState({ ...state, state_revision: -1 }).ok, false);
  assert.equal(validateNovelState({ ...state, constraints: 'oops' }).ok, false);
  assert.equal(validateNovelState({ ...state, foreshadows: [{ id: 'F1', title: 'x', status: 'bogus' }] }).ok, false);
  assert.equal(validateNovelState({ ...state, timeline_events: [{ id: 'T1', chapter: 1, objective_fact: 'x', reader_knowledge: 'y', reveal_status: 'revealed' }] }).ok, true);
  const missing = { ...state };
  delete missing.chapter_summaries;
  assert.equal(validateNovelState(missing).ok, false);

  assert.equal(parseOutlineChapter('细纲_第001章.md'), 1);
  assert.equal(parseOutlineChapter('细纲_第00012章.md'), 12);
  assert.equal(parseOutlineChapter('细纲_第12章.md'), 12);
  assert.equal(parseOutlineChapter('细纲.md'), 1);
  assert.equal(parseOutlineChapter('细纲_第X章.md'), null);
  assert.equal(parseChapterFileName('正文/第003章.md'), 3);
  assert.equal(parseChapterFileName('第10章 风起.md'), 10);
  assert.equal(chapterFileName(7), '正文/第007章.md');
  assert.ok(outlineBodyChars('# 第1章 细纲\n\n- 本章目标：\n- 主要冲突：') < 40, '初始细纲模板必须为空壳');
  assert.ok(outlineBodyChars('# 第1章\n\n' + randomProse(80)) >= 40);

  await mkdir(join(root, '追踪'), { recursive: true });
  await writeFile(join(root, '追踪/state.json'), JSON.stringify(state), 'utf8');
  await mkdir(join(root, '大纲'), { recursive: true });
  await writeFile(join(root, '大纲/细纲_第001章.md'), '# 第1章 细纲\n\n' + randomProse(100), 'utf8');
  await writeFile(join(root, '大纲/细纲_第1章.md'), '# 第1章 细纲\n\n' + randomProse(100), 'utf8');
  const ambiguous = store.readOutlineState(root, 1);
  assert.equal(ambiguous.found, true);
  assert.equal(ambiguous.ambiguous, true);
  assert.equal(ambiguous.ready, false);
});

test('状态存储：原子写入、hash、路径防穿越与字数统计口径', async (t) => {
  const root = await tempWorkspace(t);
  store.writeNovelFile(root, '追踪/test.json', '{"a":1}');
  assert.equal(await readFile(join(root, '追踪/test.json'), 'utf8'), '{"a":1}');
  assert.match(store.contentHash('abcdef'), /^sha256-12:[a-f0-9]{12}$/);
  assert.equal(store.contentHash('a\r\nb'), store.contentHash('a\nb'));
  assert.throws(() => store.resolveNovelPath(root, '../outside.txt'), /路径越界/);
  assert.throws(() => store.resolveNovelPath(root, 'a/../../no.txt'), /路径越界/);

  const dirTarget = join(root, 'atomic-target');
  await mkdir(dirTarget);
  assert.throws(() => store.writeAtomic(dirTarget, 'data'));
  assert.equal(existsSync(dirTarget), true);
  assert.equal(readdirSync(root).some((name) => name.includes('atomic-target.tmp-')), false, '失败后不得留下临时文件');

  await store.writeNovelState(root, store.createInitialNovelState('书'));
  await mkdir(join(root, '正文'), { recursive: true });
  await mkdir(join(root, '.novel/runs/r1'), { recursive: true });
  await writeFile(join(root, '正文/第001章.md'), '一二三四五六七八九十', 'utf8');
  await writeFile(join(root, '.novel/runs/r1/draft.md'), 'x'.repeat(500), 'utf8');
  await writeFile(join(root, '追踪/上下文.md'), '投影内容'.repeat(100), 'utf8');
  const counted = store.countNovelWords(root);
  assert.equal(counted.chapterCount, 1);
  assert.equal(counted.totalWords, 10, '只统计正文章节字数，排除 .novel/、state.json 与派生视图');
  assert.throws(() => store.readNovelState(join(root, 'nope')), /缺少 追踪\/state.json/);
});

test('显式初始化：只补缺失、不生成正文、重复初始化不覆盖、旧文件冲突确认分支', async (t) => {
  const root = await tempWorkspace(t);
  const first = scaffoldNovel(root, { title: '长夜行舟' });
  assert.ok(first.created.includes('大纲/细纲_第001章.md'));
  assert.ok(first.created.includes('设定/文风基准.md'));
  assert.ok(first.created.includes('追踪/state.json'));
  assert.ok(first.created.includes('.novel/index.json'));
  assert.equal(existsSync(join(root, '正文')), false, '初始化不得创建正文文件或正文目录');
  const state = JSON.parse(await readFile(join(root, '追踪/state.json'), 'utf8'));
  assert.equal(state.state_revision, 0);
  assert.equal(state.last_chapter, 0);
  assert.match(await readFile(join(root, '追踪/上下文.md'), 'utf8'), /^> 由 MyCreator 投影生成 · 依据 state_revision=0/);
  assert.equal(store.readOutlineState(root, 1).ready, false, '初始细纲模板必须是空壳');

  await writeFile(join(root, '设定/世界观.md'), '作者自定义世界观', 'utf8');
  const body = await readFile(join(root, '追踪/state.json'), 'utf8');
  const second = scaffoldNovel(root);
  assert.equal(second.created.length, 0);
  assert.equal(await readFile(join(root, '设定/世界观.md'), 'utf8'), '作者自定义世界观', '既有文件内容不得被覆盖');
  assert.equal(await readFile(join(root, '追踪/state.json'), 'utf8'), body);

  const legacy = await tempWorkspace(t);
  await mkdir(join(legacy, '大纲'), { recursive: true });
  await mkdir(join(legacy, '追踪'), { recursive: true });
  await mkdir(join(legacy, '正文'), { recursive: true });
  await writeFile(join(legacy, '大纲/总纲.md'), '# 旧总纲\n\n旧内容', 'utf8');
  await writeFile(join(legacy, '正文/第001章.md'), '旧正文，不动。', 'utf8');
  await writeFile(join(legacy, '追踪/时间线.md'), '# 作者旧时间线\n\n旧内容不覆盖', 'utf8');
  const migrated = scaffoldNovel(legacy, { title: '旧书' });
  assert.equal(migrated.conflicts.includes('追踪/时间线.md'), true);
  assert.equal(migrated.requiresConfirm, true);
  assert.equal(await readFile(join(legacy, '追踪/时间线.md'), 'utf8'), '# 作者旧时间线\n\n旧内容不覆盖', '未确认前不得覆盖冲突文件');
  assert.equal(await readFile(join(legacy, '正文/第001章.md'), 'utf8'), '旧正文，不动。');
  assert.equal(existsSync(join(legacy, '追踪/state.json')), true);
  const confirmed = scaffoldNovel(legacy, { title: '旧书', confirm: true });
  assert.equal(confirmed.requiresConfirm, false);
  assert.ok(confirmed.backups.length > 0);
  assert.match(await readFile(join(legacy, '追踪/时间线.md'), 'utf8'), /^> 由 MyCreator 投影生成/);
  const backups = readdirSync(join(legacy, '.novel', 'backups'), { recursive: true });
  assert.ok(backups.length > 0, '确认覆盖前必须备份旧文件');
  const flat = await Promise.all(backups.filter((p) => String(p).endsWith('时间线.md')).map((p) => readFile(join(legacy, '.novel/backups', String(p)), 'utf8')));
  assert.ok(flat.some((text) => text.includes('旧内容不覆盖')));
});

test('大纲守卫：按章细纲非空壳 + 合法 state，已有正文/非小说/apply_patch 放行', async (t) => {
  const root = await tempWorkspace(t);
  assert.equal(isNovelGuardWorkspace(root), false);
  await scaffoldNovel(root, { title: '书' });
  assert.equal(isNovelGuardWorkspace(root), true);
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第001章.md' }, cwd: root }).kind, 'deny', '空壳细纲必须拒绝');
  await writeFile(join(root, '大纲/细纲_第001章.md'), '# 第1章 细纲\n\n' + randomProse(100), 'utf8');
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第001章.md' }, cwd: root }).kind, 'allow');
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: join(root, '正文/第001章.md') }, cwd: root }).kind, 'allow', '绝对路径在 cwd 内也生效');

  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第003章.md' }, cwd: root }).kind, 'deny', '缺少第 3 章细纲');
  await writeFile(join(root, '大纲/细纲_第0003章.md'), '# 第3章 细纲\n\n' + randomProse(90), 'utf8');
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第3章.md' }, cwd: root }).kind, 'allow', '支持前导零匹配');
  await writeFile(join(root, '大纲/细纲_第3章.md'), '# 第3章 细纲\n\n' + randomProse(90), 'utf8');
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第3章.md' }, cwd: root }).kind, 'deny', '同章多份细纲歧义必须拒绝');
  await rm(join(root, '大纲/细纲_第3章.md'));

  await writeFile(join(root, '追踪/state.json'), '{broken json', 'utf8');
  assert.match(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第001章.md' }, cwd: root }).reason, /state\.json/);
  assert.equal(decideOutlineGuard({ toolName: 'apply_patch', args: { patch: '*** Begin Patch\n*** Add File: 正文/第001章.md' }, cwd: root }).kind, 'allow');
  await mkdir(join(root, '正文'), { recursive: true });
  await writeFile(join(root, '正文/第9章.md'), '已有正文', 'utf8');
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第9章.md' }, cwd: root }).kind, 'allow', '已有正文编辑放行');

  const game = await tempWorkspace(t);
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第001章.md' }, cwd: game }).kind, 'allow');
  assert.equal(decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第001章.md' } }).kind, 'allow');
});

test('上下文包：优先级、预算省略、缺失来源与确定性 manifest', async (t) => {
  const root = await tempWorkspace(t);
  await mkdir(join(root, '大纲'), { recursive: true });
  await mkdir(join(root, '设定'), { recursive: true });
  await mkdir(join(root, '正文'), { recursive: true });
  await mkdir(join(root, '追踪'), { recursive: true });
  const state = store.createInitialNovelState('长夜行舟');
  state.state_revision = 3;
  state.last_chapter = 1;
  state.character_snapshots = { 沈砚: { as_of_chapter: 1, location: '长街', goal: '寻找师父', state: '警觉', knowledge: ['知道玉佩来自北境'], open_threads: ['追查师父'] } };
  state.foreshadows = [{ id: 'F001', title: '玉佩裂纹', status: 'open', planted_chapter: 1 }];
  state.constraints = ['沈砚此时不会御剑'];
  state.next_chapter_commitments = ['交代玉佩裂纹来历'];
  state.chapter_summaries = [{ chapter: 1, summary: '沈砚得到玉佩。', content_hash: store.contentHash('第一章正文'), state_revision: 1 }];
  await store.writeNovelState(root, state);
  await writeFile(join(root, '大纲/细纲_第002章.md'), '# 第2章 细纲\n\n' + randomProse(80), 'utf8');
  await writeFile(join(root, '大纲/总纲.md'), '总纲内容：' + randomProse(50), 'utf8');
  await writeFile(join(root, '大纲/卷纲_第1卷.md'), 'SECRET_VOLUME_CONTENT' + randomProse(80), 'utf8');
  await writeFile(join(root, '设定/文风基准.md'), '节制、冷峻、短句。', 'utf8');
  await writeFile(join(root, '设定/世界观.md'), '世界观：' + randomProse(700), 'utf8');
  await writeFile(join(root, '设定/人物卡.md'), '人物：' + randomProse(50), 'utf8');
  await writeFile(join(root, '正文/第001章.md'), '第一章正文', 'utf8');

  const input = { rootDir: root, state, chapter: 2, runId: 'r-test', instruction: '节奏收紧', generatedAt: '2026-12-16T00:00:00.000Z' };
  const first = buildContextPack(input);
  const second = buildContextPack(input);
  assert.deepEqual(first, second, '同一输入（含同一时间戳）必须字节级确定');
  const includedIds = first.manifest.sources.filter((s) => s.included).map((s) => s.id);
  for (const id of ['instruction', 'brief', 'style', 'state-facts', 'prev-tail', 'recent-summaries']) assert.ok(includedIds.includes(id), id);
  assert.ok(first.manifest.sources.find((s) => s.id === 'state-facts').chars > 0);
  assert.equal(first.manifest.sources.some((s) => s.path === '大纲/卷纲_第1卷.md' && s.included), false, '不得整读卷纲');
  assert.ok(first.manifest.omitted.some((o) => o.path === '大纲/卷纲_第1卷.md' && o.reason === 'volume_outline_not_read_whole'));
  assert.equal(first.markdown.includes('SECRET_VOLUME_CONTENT'), false);
  assert.equal(first.manifest.sources.find((s) => s.id === 'prev-tail').included, true);
  assert.equal(first.manifest.missing.length, 0);

  const small = buildContextPack({ ...input, state: { ...state, book: { ...state.book, context_budget_chars: 50 } } });
  assert.equal(small.manifest.budget.total, 50);
  const world = small.manifest.sources.find((s) => s.id === 'world');
  assert.equal(world.included, false);
  assert.ok(small.manifest.omitted.some((o) => o.path === '设定/世界观.md' && o.reason === 'budget_exceeded'));
  assert.ok(small.manifest.sources.find((s) => s.id === 'brief').included, '必含细纲必须保留，即使超出预算');

  await rm(join(root, '设定/世界观.md'));
  await rm(join(root, '设定/人物卡.md'));
  await rm(join(root, '大纲/总纲.md'));
  const missing = buildContextPack(input);
  assert.ok(missing.manifest.missing.includes('设定/世界观.md'));
  assert.ok(missing.manifest.missing.includes('设定/人物卡.md'));
  assert.equal(missing.manifest.sources.find((s) => s.id === 'world').included, false);
});

test('确定性检查：字数、截断、重复、占位、brief/tamper 与 state_drift 警告', async (t) => {
  const state = store.createInitialNovelState('书');
  state.book.min_words_per_chapter = 20;
  const short = runDeterministicChecks({ text: '太短。', chapter: 1, state, target: 'draft.md' });
  assert.ok(short.errors.some((e) => e.rule === 'length'));
  const clean = runDeterministicChecks({ text: randomProse(200, 7), chapter: 1, state, target: 'draft.md' });
  assert.equal(clean.errors.length, 0);
  const trunc = runDeterministicChecks({ text: randomProse(120, 8).slice(0, -1) + '，', chapter: 1, state, target: 'draft.md' });
  assert.ok(trunc.errors.some((e) => e.rule === 'truncation'));
  const unclosed = runDeterministicChecks({ text: '“没有闭合。' + randomProse(120, 9), chapter: 1, state, target: 'draft.md' });
  assert.ok(unclosed.errors.some((e) => e.rule === 'truncation' && /未闭合/.test(e.message)));
  const repeatedParagraph = '这是一段重复的段落，用来测试重复退化规则。'.repeat(2);
  const rep = runDeterministicChecks({ text: repeatedParagraph + '\n\n' + repeatedParagraph + '\n\n' + randomProse(50, 10), chapter: 1, state, target: 'draft.md' });
  assert.ok(rep.errors.some((e) => e.rule === 'repetition' && /重复段落/.test(e.message)));
  const placeholder = runDeterministicChecks({ text: randomProse(60, 11) + 'TODO 待补充。', chapter: 1, state, target: 'draft.md' });
  assert.ok(placeholder.errors.some((e) => e.rule === 'placeholder_leak'));
  const injected = runDeterministicChecks({ text: randomProse(120, 12), chapter: 1, state, target: 'draft.md', briefIssue: '章号不一致', tamperChanges: ['正文/第001章.md'] });
  assert.ok(injected.errors.some((e) => e.rule === 'brief_contract'));
  assert.ok(injected.errors.some((e) => e.rule === 'file_tamper'));
  assert.ok(injected.errors.every((e) => e.evidence.length > 0));

  const root = await tempWorkspace(t);
  await mkdir(join(root, '追踪'), { recursive: true });
  await mkdir(join(root, '正文'), { recursive: true });
  const s = store.createInitialNovelState('书');
  s.book.min_words_per_chapter = 1;
  s.chapter_summaries = [{ chapter: 1, summary: '摘要', content_hash: 'sha256-12:aaaaaaaaaaaa' }];
  await store.writeNovelState(root, s);
  await writeFile(join(root, '正文/第001章.md'), randomProse(80, 13), 'utf8');
  const drift = runDeterministicChecks({ rootDir: root, text: randomProse(80, 14), chapter: 2, state: s, target: 'draft.md' });
  assert.ok(drift.warnings.some((w) => w.rule === 'state_drift'));
  assert.equal(drift.errors.some((e) => e.rule === 'state_drift'), false);
});

test('审稿证据校验：逐字命中、未命中不阻断、重复 id/非法枚举与围栏 JSON', async (t) => {
  const text = '第一行。\n第二行证据在这里。\n第三行，结尾。';
  const review = {
    schema_version: 1,
    findings: [
      { id: 'R-1', severity: 'blocker', category: 'timeline', message: '冲突', suggestion: '改', evidence: { quote: '第二行证据在这里。' } },
      { id: 'R-2', severity: 'blocker', category: 'logic', message: '不命中', suggestion: '改', evidence: { quote: '完全不同的引用' } },
    ],
  };
  assert.equal(reviewModule.validateReview(review).ok, true);
  assert.equal(reviewModule.validateReview({ ...review, findings: [review.findings[0], { ...review.findings[0] }] }).ok, false, '重复 id 必须非法');
  assert.equal(reviewModule.validateReview({ ...review, findings: [{ ...review.findings[0], severity: 'critical' }] }).ok, false);
  assert.equal(reviewModule.validateReview({ ...review, findings: [{ ...review.findings[0], category: 'grammar' }] }).ok, false);
  assert.equal(reviewModule.validateReview({ ...review, findings: [{ ...review.findings[0], evidence: {} }] }).ok, false);
  const verified = reviewModule.verifyReviewFindings(review, text, { runId: 'r', chapter: 1, verifiedAt: '2026-12-16T00:00:00.000Z' });
  assert.equal(verified.findings[0].verified, true);
  assert.equal(verified.findings[0].source_line, 2);
  assert.equal(verified.findings[0].source_mismatch, false);
  assert.equal(verified.findings[1].verified, false);
  assert.equal(verified.findings[1].source_mismatch, true);
  assert.equal(verified.summary.source_mismatch, 1);
  assert.equal(verified.summary.blocker, 1, 'source_mismatch 不计入有效 blocker');
  const changedQuote = { ...review, findings: [{ ...review.findings[0], evidence: { quote: '第二行证据在这里！' } }] };
  assert.equal(reviewModule.verifyReviewFindings(changedQuote, text).findings[0].source_mismatch, true, '改标点不得命中');
  const acrossLines = { schema_version: 1, findings: [{ ...review.findings[0], evidence: { quote: '第一行。\n第二行证据' } }] };
  assert.equal(reviewModule.verifyReviewFindings(acrossLines, text).findings[0].verified, true, '跨行证据必须命中');
  assert.deepEqual(reviewModule.parseJsonLoose('```json\n{"a":1}\n```'), { ok: true, value: { a: 1 } });
  assert.equal(reviewModule.parseJsonLoose('not json').ok, false);

  const blockerReview = reviewModule.verifyReviewFindings(review, text);
  const noWaiver = reviewModule.assessFindings(blockerReview, { acceptedArtifact: 'draft.md' });
  assert.equal(noWaiver.effectiveBlockers.length, 1);
  assert.equal(noWaiver.effectiveBlockers[0].id, 'R-1');
  const waived = reviewModule.assessFindings(blockerReview, {
    acceptedArtifact: 'draft.md',
    waivers: [{ findingId: 'R-1', reason: '作者确认可保留' }],
  });
  assert.equal(waived.effectiveBlockers.length, 0);
  assert.deepEqual(waived.waived, ['R-1']);
  const resolved = reviewModule.assessFindings(blockerReview, {
    acceptedArtifact: 'revision.md',
    revisionNotes: { notes: [{ findingId: 'R-1', disposition: 'applied' }] },
  });
  assert.equal(resolved.effectiveBlockers.length, 0);
  assert.deepEqual(resolved.resolved, ['R-1']);
  const draftDoesNotResolve = reviewModule.assessFindings(blockerReview, {
    acceptedArtifact: 'draft.md',
    revisionNotes: { notes: [{ findingId: 'R-1', disposition: 'applied' }] },
  });
  assert.equal(draftDoesNotResolve.effectiveBlockers.length, 1, '采纳 draft 时修订建议不消除 blocker');
  assert.equal(validateDelta({
    chapter_summary: 'x', character_changes: [], foreshadow_changes: [], timeline_events: [], constraints: [], next_chapter_commitments: [],
  }).ok, true);
  assert.equal(validateDelta({ chapter_summary: '' }).ok, false);
  assert.equal(validateDelta({ chapter_summary: 'x', character_changes: 'bad' }).ok, false);
});

function goodDraft(seed = 21) {
  return '# 第1章 开端\n\n' + randomProse(2400, seed) + '\n\n' + randomProse(600, seed + 1);
}
function reviewFixture(draftText, findings = []) {
  return reviewModule.verifyReviewFindings({ schema_version: 1, chapter: 1, findings }, draftText, { runId: 'r-test', chapter: 1, verifiedAt: '2026-12-16T00:00:00.000Z' });
}
const deltaFixture = (summary = '沈砚在长街发现玉佩裂纹。') => ({
  schema_version: 1,
  chapter_summary: summary,
  character_changes: [{ name: '沈砚', changes: { location: '长街', state: '警觉', knowledge: ['玉佩有裂纹'], relationships: { 林晚: '同门师姐' } } }],
  foreshadow_changes: [{ action: 'upsert', id: 'F001', title: '玉佩裂纹', status: 'open', planted_chapter: 1, importance: 'high' }],
  timeline_events: [{ id: 'T001', chapter: 1, objective_fact: '沈砚发现玉佩裂纹', reader_knowledge: '知道玉佩有裂纹', reveal_status: 'partial' }],
  constraints: ['沈砚此时不会御剑'],
  next_chapter_commitments: ['第2章交代玉佩来历'],
});
async function prepareCommitWorkspace(t, { draftText = goodDraft(), findings = [], waivers = [], action = 'write_next', state: stateInput } = {}) {
  const root = await tempWorkspace(t, 'novel-commit-');
  const state = stateInput || store.createInitialNovelState('长夜行舟');
  await store.writeNovelState(root, state);
  await mkdir(join(root, '大纲'), { recursive: true });
  await writeFile(join(root, '大纲/细纲_第001章.md'), '# 第1章 细纲\n\n' + randomProse(90), 'utf8');
  const runId = 'r-test';
  const runDir = join(root, '.novel', 'runs', runId);
  await mkdir(runDir, { recursive: true });
  const verified = reviewFixture(draftText, findings);
  await writeFile(join(runDir, 'draft.md'), draftText, 'utf8');
  await writeFile(join(runDir, 'review-verified.json'), JSON.stringify(verified), 'utf8');
  await writeFile(join(runDir, 'review.json'), JSON.stringify({ schema_version: 1, findings }), 'utf8');
  await writeFile(join(runDir, 'delta.json'), JSON.stringify(deltaFixture()), 'utf8');
  const run = createRun({ runId, action, chapter: 1, instruction: '', sessionId: 's', stateRevisionAtStart: state.state_revision });
  run.status = 'awaiting_commit';
  run.currentStage = 'commit';
  for (const stage of ['brief', 'context_pack', 'draft', 'checks', 'review']) run.stages[stage] = { status: 'succeeded' };
  run.stages.commit = { status: 'waiting' };
  run.acceptedArtifact = 'draft.md';
  run.acceptedHashes = { 'draft.md': store.contentHash(draftText) };
  run.artifacts = ['draft.md', 'checks.json', 'review-verified.json', 'delta.json'];
  writeRun(root, run);
  return { root, run, verified, draftText, state };
}

test('状态提交：成功合并类型化 delta、CAS 冲突、阻断拒绝、写入失败回滚与幂等', async (t) => {
  const good = await prepareCommitWorkspace(t);
  assert.throws(
    () => commitNovelState({ rootDir: good.root, runId: 'r-test', expectedStateRevision: 99 }),
    (error) => error.code === 'state_revision_conflict',
  );
  assert.equal(JSON.parse(await readFile(join(good.root, '追踪/state.json'), 'utf8')).state_revision, 0, '冲突不得递增 revision');
  assert.equal(existsSync(join(good.root, '正文/第001章.md')), false, '冲突不得写入正文');

  const result = commitNovelState({ rootDir: good.root, runId: 'r-test', expectedStateRevision: 0 });
  assert.equal(result.idempotent, false);
  assert.equal(result.state.state_revision, 1);
  assert.equal(result.state.last_chapter, 1);
  assert.equal(await readFile(join(good.root, '正文/第001章.md'), 'utf8'), good.draftText);
  assert.equal(result.state.character_snapshots['沈砚'].location, '长街');
  assert.equal(result.state.character_snapshots['沈砚'].as_of_chapter, 1);
  assert.equal(result.state.character_snapshots['沈砚'].relationships['林晚'], '同门师姐');
  assert.equal(result.state.foreshadows[0].id, 'F001');
  assert.equal(result.state.timeline_events[0].chapter, 1);
  assert.deepEqual(result.state.constraints, ['沈砚此时不会御剑']);
  assert.deepEqual(result.state.next_chapter_commitments, ['第2章交代玉佩来历']);
  assert.equal(result.state.chapter_summaries[0].content_hash, store.contentHash(good.draftText));
  assert.equal(result.state.chapter_summaries[0].state_revision, 1);
  assert.equal(result.record.previousRevision, 0);
  assert.equal(result.record.newRevision, 1);
  assert.equal(result.record.acceptedArtifact, 'draft.md');
  assert.match(result.record.commitId, /^c-0001-rev1-[a-f0-9]{8}$/);
  assert.equal(existsSync(join(good.root, '.novel/commits', `${result.record.commitId}.json`)), true);
  const record = JSON.parse(await readFile(join(good.root, '.novel/commits', `${result.record.commitId}.json`), 'utf8'));
  assert.equal(record.contentHash, store.contentHash(good.draftText));
  assert.equal(record.runId, 'r-test');

  const again = commitNovelState({ rootDir: good.root, runId: 'r-test', expectedStateRevision: 1 });
  assert.equal(again.idempotent, true);
  assert.equal(again.record.commitId, result.record.commitId);
  assert.equal(JSON.parse(await readFile(join(good.root, '追踪/state.json'), 'utf8')).state_revision, 1, '幂等重放不得重复递增');

  // 未豁免 blocker 拒绝；填写原因后可提交且记录豁免。
  const draft2 = goodDraft(33);
  const quote = draft2.slice(draft2.indexOf('\n\n') + 2, draft2.indexOf('\n\n') + 34);
  const blocker = {
    id: 'R-1', severity: 'blocker', category: 'timeline', message: '与既有设定矛盾',
    suggestion: '改写', evidence: { quote },
  };
  const blocked = await prepareCommitWorkspace(t, { draftText: draft2, findings: [blocker] });
  assert.throws(
    () => commitNovelState({ rootDir: blocked.root, runId: 'r-test', expectedStateRevision: 0 }),
    (error) => error.code === 'novel_blocker_unwaived',
  );
  assert.equal(existsSync(join(blocked.root, '正文/第001章.md')), false);
  const waived = commitNovelState({
    rootDir: blocked.root, runId: 'r-test', expectedStateRevision: 0,
    waivers: [{ findingId: 'R-1', reason: '作者确认可保留' }],
  });
  assert.equal(waived.record.waivers[0].findingId, 'R-1');
  assert.equal(waived.record.waivers[0].reason, '作者确认可保留');
  assert.equal(waived.record.waivers[0].waivedAt.length > 10, true);
  assert.equal(waived.record.findingsSummary.blocker, 1);

  // 确定性检查 error 拒绝（草稿过短）
  const short = await prepareCommitWorkspace(t, { draftText: '# 第1章\n\n太短了。' });
  assert.throws(
    () => commitNovelState({ rootDir: short.root, runId: 'r-test', expectedStateRevision: 0 }),
    (error) => error.code === 'novel_commit_blocked' && error.details.errors.some((item) => item.rule === 'length'),
  );
  assert.equal(existsSync(join(short.root, '正文/第001章.md')), false);

  // 非法 delta 拒绝
  const badDelta = await prepareCommitWorkspace(t);
  await writeFile(join(badDelta.root, '.novel/runs/r-test/delta.json'), JSON.stringify({ chapter_summary: 'x' }), 'utf8');
  assert.throws(
    () => commitNovelState({ rootDir: badDelta.root, runId: 'r-test', expectedStateRevision: 0 }),
    (error) => error.code === 'novel_delta_invalid',
  );
  assert.equal(existsSync(join(badDelta.root, '正文/第001章.md')), false);

  // 写入中途失败必须回滚；重试只递增一次 revision。
  const fault = await prepareCommitWorkspace(t);
  const beforeState = await readFile(join(fault.root, '追踪/state.json'), 'utf8');
  assert.throws(
    () => commitNovelState({ rootDir: fault.root, runId: 'r-test', expectedStateRevision: 0, faultAt: 'state' }),
    (error) => error.code === 'novel_commit_write_failed',
  );
  assert.equal(await readFile(join(fault.root, '追踪/state.json'), 'utf8'), beforeState, '失败后 state 必须恢复');
  assert.equal(existsSync(join(fault.root, '正文/第001章.md')), false, '失败后新正文必须回滚');
  assert.deepEqual(readdirSync(join(fault.root, '.novel/commits'), { withFileTypes: true }).filter((entry) => entry.name.endsWith('.json')).length, 0);
  const retried = commitNovelState({ rootDir: fault.root, runId: 'r-test', expectedStateRevision: 0 });
  assert.equal(retried.state.state_revision, 1);
  assert.equal(existsSync(join(fault.root, '正文/第001章.md')), true);
});

test('投影与重建：派生视图一致、删除可恢复、手改被覆盖且不回写 state', async (t) => {
  const good = await prepareCommitWorkspace(t);
  const committed = commitNovelState({ rootDir: good.root, runId: 'r-test', expectedStateRevision: 0 });
  const state = committed.state;
  const stateRaw = await readFile(join(good.root, '追踪/state.json'), 'utf8');
  assert.match(await readFile(join(good.root, '正文/第001章.md'), 'utf8'), /^# 第1章/);

  await rm(join(good.root, '追踪/上下文.md'), { force: true });
  const rebuilt = writeProjection(good.root, state, '2026-12-16T00:00:00.000Z');
  assert.deepEqual(rebuilt.written.sort(), ['追踪/上下文.md', '追踪/伏笔.md', '追踪/时间线.md', '.novel/index.json'].sort());
  const context = await readFile(join(good.root, '追踪/上下文.md'), 'utf8');
  assert.match(context, /^> 由 MyCreator 投影生成 · 依据 state_revision=1 · 请勿手改/);
  assert.match(context, /沈砚/);
  assert.match(context, /玉佩裂纹/);
  const index = JSON.parse(await readFile(join(good.root, '.novel/index.json'), 'utf8'));
  assert.equal(index.state_revision, 1);
  assert.equal(index.chapters.length, 1);
  assert.equal(index.chapters[0].path, '正文/第001章.md');
  assert.equal(index.chapters[0].state_revision, 1);
  assert.ok(index.chapters[0].words > 2000);
  assert.equal(index.chapters[0].drift, false);

  await writeFile(join(good.root, '追踪/上下文.md'), '手改内容，不应回写', 'utf8');
  writeProjection(good.root, state, '2026-12-16T00:00:00.000Z');
  assert.match(await readFile(join(good.root, '追踪/上下文.md'), 'utf8'), /^> 由 MyCreator 投影生成/);
  assert.equal(await readFile(join(good.root, '追踪/state.json'), 'utf8'), stateRaw, '投影/重建不得改变 state.json');
  const builtIndex = buildNovelIndex(good.root, state);
  assert.equal(builtIndex.state_revision, 1);
});
