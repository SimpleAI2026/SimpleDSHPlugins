import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const hostUrl = pathToFileURL(new URL('../lib/index.js', import.meta.url).pathname).href;
const NOVEL_ID = 'test-novel';
const SESSION_ID = 'novel-session';
const POOL = '天地玄黄宇宙洪荒日月盈昃辰宿列张寒来暑往秋收冬藏闰余成岁律吕调阳云腾致雨露结为霜金生丽水玉出昆冈剑号巨阙珠称夜光果珍李柰菜重芥姜海咸河淡鳞潜羽翔龙师火帝鸟官人皇始制文字乃服衣裳推位让国有虞陶唐吊民伐罪周发殷汤坐朝问道垂拱平章爱育黎首臣伏戎羌遐迩一体率宾归王鸣凤在竹白驹食场化被草木赖及万方';
function randomProse(length = 2400, seed = 11) {
  let state = seed;
  const rnd = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const out = [];
  for (let i = 0; i < length; i += 1) out.push(POOL[Math.floor(rnd() * POOL.length)]);
  return `${out.join('')}。`;
}
const assistantResult = (text = '已完成') => ({
  reason: 'idle',
  output: { records: [{ type: 'event', event: { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } } }] },
});

async function setupHost(t, { sessionController = {}, services: extraServices = {}, config = {} } = {}) {
  const stateDir = await mkdtemp(join(tmpdir(), 'mc-novel-state-'));
  t.after(() => rm(stateDir, { recursive: true, force: true, maxRetries: 2 }));
  const tools = new Map();
  const routes = new Map();
  const cleanups = [];
  const workspaces = new Map();
  const workspaceEnvs = new Map();
  let nextWorkspaceSeq = 0;
  const mainDirOf = (workspace) => workspaceEnvs.get(workspace.defaultEnvironmentId).resources[0].path;
  const sessions = new Map();
  const sessionCreates = [];
  function addSession(workspaceId, id, { cwd, host = null, live = false } = {}) {
    const workspace = workspaces.get(workspaceId);
    assert.ok(workspace, `测试会话必须属于已注册空间：${workspaceId}`);
    const mainDir = mainDirOf(workspace);
    const entry = { session: { id, header: { cwd: mainDir } }, cwd: cwd ?? mainDir, host, live };
    workspace.sessionIds.push(id);
    sessions.set(id, entry);
    return entry;
  }
  const services = {
    ...extraServices,
    connection: {
      fetch: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } },
    },
    workspaceRegistry: {
      archivedSessionIds: [],
      get: (id) => workspaces.get(id),
      environments: {
        mainDirectory(envId) {
          const env = workspaceEnvs.get(envId);
          if (!env) throw Object.assign(new Error('unknown environment'), { code: 'ENVIRONMENT_UNKNOWN' });
          return env.resources[0].path;
        },
        get: (envId) => workspaceEnvs.get(envId),
      },
      async resolveByPath(path) {
        const canonical = await realpath(path);
        return [...workspaces.values()].find((workspace) => mainDirOf(workspace) === canonical);
      },
      async delete(id) {
        const workspace = workspaces.get(id);
        if (!workspace) return false;
        workspaces.delete(id);
        workspaceEnvs.delete(workspace.defaultEnvironmentId);
        return true;
      },
    },
    workspaceController: {
      async create({ path }) {
        const existing = await services.workspaceRegistry.resolveByPath(path);
        if (existing) return { created: false, workspace: { workspaceId: existing.id, defaultEnvironmentId: existing.defaultEnvironmentId, path: mainDirOf(existing) } };
        const id = `workspace-${++nextWorkspaceSeq}`;
        const defaultEnvironmentId = `env-${id}`;
        const canonical = await realpath(path);
        workspaces.set(id, { id, defaultEnvironmentId, title: id, sessionIds: [] });
        workspaceEnvs.set(defaultEnvironmentId, { resources: [{ kind: 'dir', path: canonical }] });
        return { created: true, workspace: { workspaceId: id, defaultEnvironmentId, path: canonical } };
      },
    },
    sessions: {
      get(id) { const entry = sessions.get(id); return entry?.live ? entry.session : undefined; },
    },
    workingDirectory: {
      get: (session) => sessions.get(session.id)?.cwd,
      host: (session) => sessions.get(session.id)?.host,
    },
    sessionController: {
      async create(request) {
        sessionCreates.push(request);
        const id = `created-session-${sessionCreates.length}`;
        addSession(request.workspaceId, id);
        return { sessionId: id };
      },
      async projections({ sessionId }, signal) {
        signal.throwIfAborted();
        const entry = sessions.get(sessionId);
        assert.ok(entry && !entry.live, `仅应选择冷会话投影：${sessionId}`);
        return { kind: 'sequenced', values: { workingDirectory: entry.cwd, workingDirectoryHost: entry.host } };
      },
      ...sessionController,
    },
  };
  const ctx = {
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    get: (name) => services[name],
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') cleanups.push(dispose); return dispose; },
    inject() {},
  };
  const mod = await import(hostUrl);
  await mod.apply(ctx, { stateDir, outputDir: join(stateDir, 'output'), channels: [], ...config });
  t.after(() => { for (const fn of cleanups.reverse()) fn(); });
  async function callApi(action, payload = {}) {
    const route = routes.get('/api/mycreator');
    const res = await route.fetch(new Request('http://127.0.0.1/api/mycreator', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    }));
    return { res, data: await res.json() };
  }
  function getAsset(workspace, path) {
    const url = new URL('http://127.0.0.1/api/mycreator/asset');
    url.search = new URLSearchParams({ workspace, path }).toString();
    return routes.get(url.pathname).fetch(new Request(url));
  }
  return { tools, callApi, getAsset, addSession, sessionCreates, archivedSessionIds: services.workspaceRegistry.archivedSessionIds };
}

async function pollRun(host, runId, stops, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const { data } = await host.callApi('novel_run_status', { novelId: NOVEL_ID, runId });
    if (!data.ok) throw new Error(JSON.stringify(data.error));
    last = data.run;
    if (last && stops.includes(last.status)) return last;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`run did not reach ${stops.join('/')}: ${JSON.stringify(last)}`);
}

async function createWork(host, path, { novelId = NOVEL_ID, title = '长街旧事', templateId } = {}) {
  const { data } = await host.callApi('novel_library_create', { novelId, title, path, templateId, confirm: true });
  assert.equal(data.ok, true, JSON.stringify(data.error));
  assert.equal(data.work.novelId, novelId);
  return data.work;
}

async function scaffoldReady(host, workspace) {
  const work = await createWork(host, workspace);
  const session = host.addSession(work.workspaceId, SESSION_ID);
  await writeFile(join(workspace, '大纲', '细纲_第001章.md'), '# 第1章 细纲\n\n' + randomProse(120), 'utf8');
  return session;
}

function goodDraft(seed = 17, chapter = 1) {
  return `# 第${chapter}章 开端\n\n` + randomProse(2400, seed) + '\n\n' + randomProse(400, seed + 1);
}
function deltaJson(summary = '沈砚在长街发现玉佩裂纹。') {
  return JSON.stringify({
    schema_version: 1,
    chapter_summary: summary,
    character_changes: [{ name: '沈砚', changes: { location: '长街', state: '警觉', knowledge: ['玉佩有裂纹'] } }],
    foreshadow_changes: [{ action: 'upsert', id: 'F001', title: '玉佩裂纹', status: 'open', planted_chapter: 1, importance: 'high' }],
    timeline_events: [{ id: 'T001', chapter: 1, objective_fact: '沈砚发现玉佩裂纹', reader_knowledge: '知道玉佩有裂纹', reveal_status: 'partial' }],
    constraints: ['沈砚此时不会御剑'],
    next_chapter_commitments: ['第2章交代玉佩来历'],
  });
}

function createSessionDriver() {
  let cursor = 100;
  let briefResponse = null;
  const prompts = [];
  const waits = [];
  const state = {
    draftSeed: 17,
    reviewFindings: null,
    reviewJson: null,
    delta: null,
    onDraft: null,
    onReview: null,
    onBrief: null,
    sessionState: {},
    waitLatencyMs: 0,
    waitBlockReview: false,
    waitTimeoutReview: false,
  };
  const controller = {
    async state(request) { return { cursor, ...state.sessionState }; },
    async prompt(request) {
      const text = request?.content?.[0]?.text || '';
      prompts.push({ request, text });
      const dirMatch = text.match(/运行目录（绝对路径）：(.+)/);
      const runDir = dirMatch?.[1]?.trim();
      const brief = /第 (\d+) 章 · 准备细纲（runId: ([^）\r\n]+)）/.exec(text);
      if (brief) {
        const chapter = Number(brief[1]);
        const outline = {
          runId: brief[2], chapter,
          goal: '信差在渡口封锁之前找到丢失的路线图，通知村里来不及上船的人。',
          conflict: '渡头船主只答应先走一船，他必须在交信与回到村口的承诺之间选择。',
          events: '他听出暗号不对，借空船引走盯梢，随木匠找到旧栈桥上的缺口。',
          hook: '他在火光里认出一只熟悉的灯笼，却发现提灯的人承担着另一份旧约。',
        };
        briefResponse = state.onBrief ? await state.onBrief({ outline, text }) : assistantResult(JSON.stringify(outline));
      } else if (text.includes('· 起草（runId')) {
        if (state.onDraft) await state.onDraft({ text, runDir });
        else await writeFile(join(runDir, 'draft.md'), goodDraft(state.draftSeed, Number(/第 (\d+) 章/.exec(text)?.[1] || 1)), 'utf8');
      } else if (text.includes('· 带证据审稿（runId')) {
        if (state.onReview) await state.onReview({ text, runDir });
        else {
          const draftText = await readFile(join(runDir, 'draft.md'), 'utf8');
          const quote = draftText.slice(draftText.indexOf('\n\n') + 2, draftText.indexOf('\n\n') + 30);
          const findings = state.reviewFindings === null ? [{
            id: 'R-001', severity: 'major', category: 'style', message: '细节可加强', suggestion: '补一笔触感',
            evidence: { quote },
          }] : state.reviewFindings;
          await writeFile(join(runDir, 'review.json'), state.reviewJson || JSON.stringify({ schema_version: 1, findings }), 'utf8');
          await writeFile(join(runDir, 'delta.json'), state.delta || deltaJson(), 'utf8');
        }
      }
      cursor += 1;
    },
    async wait(params, signal) {
      waits.push(params);
      if (state.waitLatencyMs >= params.timeoutMs) return { reason: 'timeout' };
      if (briefResponse) {
        const response = briefResponse;
        briefResponse = null;
        return typeof response === 'function' ? response(signal) : response;
      }
      if (state.waitBlockReview && state.reviewWaiting) {
        return new Promise((resolve, reject) => {
          const fail = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          if (signal?.aborted) fail();
          else signal?.addEventListener('abort', fail, { once: true });
        });
      }
      if (state.waitTimeoutReview && state.reviewWaiting) return { reason: 'timeout' };
      return assistantResult();
    },
  };
  return { controller, prompts, waits, state };
}

function quickIntent(chapter, revision, requestId) {
  return { novelId: NOVEL_ID, quick: true, runAction: 'write_next', chapter, expectedStateRevision: revision, requestId, sessionId: SESSION_ID };
}

async function createWuxia(t) {
  const workspace = await mkdtemp(join(tmpdir(), 'mc-wuxia-flow-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const host = await setupHost(t, { sessionController: driver.controller });
  const work = await createWork(host, workspace, { templateId: 'wuxia-jinyong' });
  host.addSession(work.workspaceId, SESSION_ID);
  assert.equal(work.templateId, 'wuxia-jinyong');
  return { workspace, driver, host };
}

async function commitFirst(host) {
  const { data } = await host.callApi('novel_run_start', quickIntent(1, 0, 'quick-first-commit'));
  assert.equal(data.ok, true, JSON.stringify(data.error));
  await pollRun(host, data.runId, ['awaiting_commit']);
  const committed = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId: data.runId, expectedStateRevision: 0, acceptedArtifact: 'draft.md' });
  assert.equal(committed.data.ok, true, JSON.stringify(committed.data.error));
  return data.runId;
}

test('武侠快捷生成：首章已有细纲，下一章缺失时同一运行补齐，不重跑或自动提交', async (t) => {
  const { workspace, driver, host } = await createWuxia(t);
  const status = (await host.callApi('novel_status', { novelId: NOVEL_ID })).data;
  assert.equal(status.templateId, 'wuxia-jinyong');
  assert.equal(status.outline.ready, true);
  const first = quickIntent(1, 0, 'quick-first-chapter');
  const calls = await Promise.all([host.callApi('novel_run_start', first), host.callApi('novel_run_start', first)]);
  assert.equal(calls[0].data.ok, true);
  const runId = calls[0].data.runId;
  assert.equal(calls[1].data.runId, runId);
  assert.equal(calls.filter(({ data }) => data.reused).length, 1);
  const firstRun = await pollRun(host, runId, ['awaiting_commit']);
  assert.ok(firstRun.instruction.trim());
  assert.equal(driver.prompts.filter(({ text }) => text.includes('准备细纲')).length, 0);
  const empty = (await host.callApi('novel_committed_summary', { novelId: NOVEL_ID })).data;
  assert.deepEqual(empty, { ok: true, chapters: [], counts: { chapterCount: 0, totalWords: 0 } });
  const committed = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId, expectedStateRevision: 0 });
  assert.equal(committed.data.ok, true, JSON.stringify(committed.data.error));
  assert.equal((await host.callApi('novel_run_start', first)).data.runId, runId, 'acknowledgement can be replayed even after commit');
  assert.equal((await host.callApi('novel_run_start', quickIntent(1, 0, 'quick-stale-title'))).data.error.code, 'state_revision_conflict');
  assert.equal((await host.callApi('novel_run_start', { ...first, instruction: '已修改' })).data.error.code, 'novel_quick_request_conflict');

  let notifyDraft;
  let allowDraft;
  const enteredDraft = new Promise((resolve) => { notifyDraft = resolve; });
  const finishDraft = new Promise((resolve) => { allowDraft = resolve; });
  driver.state.onDraft = async ({ runDir }) => {
    notifyDraft();
    await finishDraft;
    await writeFile(join(runDir, 'draft.md'), goodDraft(21, 2), 'utf8');
  };

  const next = await host.callApi('novel_run_start', { ...quickIntent(2, 1, 'quick-next-chapter'), instruction: '保留信差的犹豫，不直接交代密信来源。' });
  assert.equal(next.data.ok, true, JSON.stringify(next.data.error));
  await Promise.race([enteredDraft, new Promise((_, reject) => setTimeout(() => reject(new Error('未开始第 2 章起草')), 4000).unref())]);
  try {
    const save = await host.callApi('novel_file_write', { novelId: NOVEL_ID, path: '大纲/细纲_第002章.md', content: '作者应保留在编辑器中的草稿' });
    assert.equal(save.data.error.code, 'novel_editor_run_busy');
  } finally { allowDraft(); }
  const secondRun = await pollRun(host, next.data.runId, ['awaiting_commit', 'failed']);
  assert.equal(secondRun.status, 'awaiting_commit', JSON.stringify(secondRun.error));
  assert.match(secondRun.stages.brief.summary, /已准备细纲/);
  assert.ok(secondRun.artifacts.includes('brief-context.json'));
  assert.ok(secondRun.artifacts.includes('brief-candidate.json'));
  const briefPrompt = driver.prompts.find(({ text }) => text.includes('准备细纲'))?.text || '';
  assert.match(briefPrompt, /撤村|撤离/);
  assert.match(briefPrompt, /第2章交代玉佩来历/);
  assert.match(briefPrompt, /保留信差的犹豫/);
  assert.match(await readFile(join(workspace, '大纲/细纲_第002章.md'), 'utf8'), /结尾钩子/);
  assert.equal(existsSync(join(workspace, '正文/第002章.md')), false);
  assert.equal(existsSync(join(workspace, '大纲/细纲_第003章.md')), false);
  assert.equal(driver.prompts.length, 5);
  const summary = (await host.callApi('novel_committed_summary', { novelId: NOVEL_ID })).data;
  assert.deepEqual(summary.chapters.map((item) => item.chapter), [1]);
  assert.equal(summary.counts.totalWords, summary.chapters[0].words);
  assert.equal(((await host.callApi('novel_library_list')).data.works[0]).totalWords, summary.counts.totalWords);
  const standalonePath = join(workspace, '正文/第002章.md');
  await writeFile(standalonePath, '作者先前独立写下的第二章。', 'utf8');
  const denied = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId: next.data.runId, expectedStateRevision: 1 });
  assert.equal(denied.data.error.code, 'novel_quick_body_conflict');
  assert.equal(await readFile(standalonePath, 'utf8'), '作者先前独立写下的第二章。');
});

test('武侠补细纲：只补完全缺失项，错误章号、空壳与作者并发文件不覆盖', async (t) => {
  const { workspace, driver, host } = await createWuxia(t);
  await commitFirst(host);
  const second = join(workspace, '大纲/细纲_第002章.md');
  await writeFile(second, '# 第2章 细纲\n\n- 本章目标：');
  const shell = await host.callApi('novel_run_start', quickIntent(2, 1, 'quick-shell-chapter'));
  assert.equal(shell.data.error.code, 'novel_brief_invalid');
  assert.equal(driver.prompts.length, 2);
  await rm(second);
  driver.state.onBrief = ({ outline }) => assistantResult(JSON.stringify({ ...outline, chapter: 3 }));
  const bad = await host.callApi('novel_run_start', quickIntent(2, 1, 'quick-bad-outline'));
  const failed = await pollRun(host, bad.data.runId, ['failed']);
  assert.equal(failed.error.code, 'novel_outline_candidate_invalid');
  assert.equal(existsSync(second), false);
  assert.equal(existsSync(join(workspace, '正文/第002章.md')), false);
  assert.equal(driver.prompts.length, 3);

  const author = '# 第2章 细纲\n\n作者已确认的版本。' + randomProse(110);
  const alternate = join(workspace, '大纲/细纲_第2章.md');
  driver.state.onBrief = async ({ outline }) => {
    await writeFile(alternate, author);
    return assistantResult(JSON.stringify(outline));
  };
  assert.equal((await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId: bad.data.runId })).data.ok, true);
  const conflict = await pollRun(host, bad.data.runId, ['failed']);
  assert.equal(conflict.error.code, 'novel_outline_conflict');
  assert.equal(await readFile(alternate, 'utf8'), author);
  assert.equal(existsSync(second), false);
  assert.equal((await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId: bad.data.runId })).data.ok, true);
  const recovered = await pollRun(host, bad.data.runId, ['awaiting_commit', 'failed']);
  assert.equal(recovered.status, 'awaiting_commit', JSON.stringify(recovered.error));
  assert.equal(driver.prompts.filter(({ text }) => text.includes('准备细纲')).length, 2, '复用作者有效细纲，不再调用模型拟纲');
  assert.equal(existsSync(join(workspace, '正文/第002章.md')), false);
});

test('武侠补细纲：超时、待审批和取消保留原状态并可恢复', async (t) => {
  const { workspace, driver, host } = await createWuxia(t);
  driver.state.waitLatencyMs = 125_000;
  await commitFirst(host);
  const stateFile = join(workspace, '追踪/state.json');
  const before = await readFile(stateFile, 'utf8');
  driver.state.waitLatencyMs = 1_800_000;
  const started = await host.callApi('novel_run_start', quickIntent(2, 1, 'quick-wait-outline'));
  const runId = started.data.runId;
  const timedOut = await pollRun(host, runId, ['failed']);
  assert.equal(timedOut.error.code, 'novel_session_timeout');
  assert.match(timedOut.error.message, /30 分钟/);
  assert.equal(timedOut.error.details.timeoutMs, 1_800_000);
  assert.equal(driver.waits.at(-1).timeoutMs, 1_800_000);
  const promptCount = driver.prompts.length;
  for (const originalStillBusy of [{ running: true }, { queue: ['original'] }, { pendingInput: ['approval'] }]) {
    driver.state.sessionState = originalStillBusy;
    const blocked = await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
    assert.equal(blocked.data.error.code, 'novel_session_busy_retry');
    assert.match(blocked.data.error.message, /查看对话/);
    assert.equal(driver.prompts.length, promptCount);
    assert.equal((await host.callApi('novel_run_status', { novelId: NOVEL_ID, runId })).data.run.error.code, 'novel_session_timeout');
  }
  driver.state.sessionState = {};
  driver.state.waitLatencyMs = 125_000;
  driver.state.onBrief = () => () => { throw Object.assign(new Error('DSH deadline reached'), { code: 'session/wait-timeout' }); };
  await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal((await pollRun(host, runId, ['failed'])).error.code, 'novel_session_timeout');
  driver.state.onBrief = () => ({ reason: 'input-required' });
  await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal((await pollRun(host, runId, ['failed'])).error.code, 'novel_session_input_required');
  let entered;
  const waiting = new Promise((resolve) => { entered = resolve; });
  driver.state.onBrief = () => (signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), { once: true });
    entered();
  });
  await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  await waiting;
  await host.callApi('novel_run_cancel', { novelId: NOVEL_ID, runId });
  assert.equal((await pollRun(host, runId, ['cancelled'])).stages.draft.status, 'pending');
  assert.equal(await readFile(stateFile, 'utf8'), before);
  assert.equal(existsSync(join(workspace, '大纲/细纲_第002章.md')), false);
  assert.equal(existsSync(join(workspace, '正文/第002章.md')), false);
  driver.state.onBrief = null;
  await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal((await pollRun(host, runId, ['awaiting_commit', 'failed'])).status, 'awaiting_commit');
  assert.equal(await readFile(stateFile, 'utf8'), before);
});

test('小说 Host：显式登记、缺前置结构化错误与 mycreator_novel 共用作品边界', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-api-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const host = await setupHost(t);
  assert.deepEqual((await host.callApi('novel_library_list')).data, { ok: true, works: [] });
  for (const [action, args] of [
    ['novel_status', {}], ['novel_scan', {}], ['novel_library_read', {}], ['novel_library_cover', {}],
    ['novel_session_choices', {}], ['novel_session_create', {}], ['novel_file_read', { path: '追踪/state.json' }],
    ['novel_file_write', { path: '设定/测试.md', content: '无作品不能保存' }],
    ['novel_run_start', { runAction: 'write_next', chapter: 1, sessionId: SESSION_ID }],
    ['novel_run_status', {}], ['novel_run_resume', {}], ['novel_run_cancel', {}], ['novel_commit', {}], ['novel_project_rebuild', {}],
  ]) {
    const { data } = await host.callApi(action, { workspace: ws, ...args });
    assert.equal(data.ok, false, action);
    assert.equal(data.error.code, 'novel_id_invalid', action);
  }

  const work = await createWork(host, ws);
  host.addSession(work.workspaceId, SESSION_ID);
  assert.equal(work.chapterCount, 0);
  assert.equal(work.totalWords, 0);
  assert.equal(existsSync(join(ws, '正文')), false);
  assert.deepEqual(host.sessionCreates, [], '创建作品时不得自动开启会话');
  const statePath = join(ws, '追踪', 'state.json');
  const initialState = await readFile(statePath, 'utf8');
  await rm(statePath);

  const empty = await host.callApi('novel_status', { novelId: NOVEL_ID });
  assert.equal(empty.data.ok, true);
  assert.equal(empty.data.initialized, false);
  assert.ok(empty.data.missing.includes('追踪/state.json'));

  const preStart = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  assert.equal(preStart.data.ok, false);
  assert.equal(preStart.data.error.code, 'novel_state_missing');
  assert.equal(existsSync(join(ws, '.novel', 'runs')), false, '前置缺失不得创建运行目录');

  await writeFile(statePath, initialState, 'utf8');

  const shellStart = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  assert.equal(shellStart.data.ok, false);
  assert.equal(shellStart.data.error.code, 'novel_brief_invalid');
  assert.equal(existsSync(join(ws, '.novel', 'runs')), false);

  await writeFile(join(ws, '大纲', '细纲_第001章.md'), '# 第1章 细纲\n\n' + randomProse(100), 'utf8');
  const noSession = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x' });
  assert.equal(noSession.data.ok, false);
  assert.equal(noSession.data.error.code, 'novel_session_required');
  assert.equal(existsSync(join(ws, '.novel', 'runs')), false);

  assert.ok(host.tools.has('mycreator_novel'), '应注册面向模型的 defineTool 小说工具');
  const novelTool = host.tools.get('mycreator_novel');
  assert.ok(novelTool.parameters.properties.action.enum.includes('run_start'));
  assert.equal(novelTool.parameters.properties.workspace, undefined);
  assert.equal(novelTool.parameters.properties.action.enum.includes('create'), false);
  const exec = { signal: new AbortController().signal };
  const rawToolStatus = await novelTool.execute({ action: 'status', workspace: ws }, exec);
  assert.equal(rawToolStatus.ok, false);
  const toolStatus = await novelTool.execute({ action: 'status', novelId: NOVEL_ID }, exec);
  assert.equal(toolStatus.ok, true);
  assert.equal(toolStatus.initialized, true);
  assert.equal(toolStatus.stateRevision, 0);
  assert.deepEqual((await novelTool.execute({ action: 'list' }, exec)).works.map(({ novelId }) => novelId), [NOVEL_ID]);
  const badToolStart = await novelTool.execute({ action: 'run_start', novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x' }, exec);
  assert.equal(badToolStart.ok, false);
  assert.equal(badToolStart.error.code, 'novel_session_required');
});

test('小说 Host：文件、封面与旧游戏文件路由遵守作品边界', async (t) => {
  const parent = await mkdtemp(join(tmpdir(), 'mc-novel-isolation-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const ws = join(parent, 'book-a');
  const other = join(parent, 'book-b');
  await Promise.all([mkdir(ws), mkdir(other)]);
  const host = await setupHost(t);
  await createWork(host, ws);
  const otherId = 'other-novel';
  await createWork(host, other, { novelId: otherId, title: '雾里的港口' });

  const path = '设定/故事.md';
  const read = (novelId, args) => host.callApi('novel_file_read', { novelId, path, ...args });
  const write = (novelId, content, args) => host.callApi('novel_file_write', { novelId, path, content, ...args });
  assert.equal((await write(otherId, 'B 的文件')).data.ok, true);
  assert.equal((await write(NOVEL_ID, 'A 的文件', { workspace: other })).data.ok, true);
  assert.equal((await read(NOVEL_ID, { workspace: other })).data.content, 'A 的文件');
  assert.equal((await read(otherId)).data.content, 'B 的文件');
  const scan = (await host.callApi('novel_scan', { novelId: NOVEL_ID })).data;
  assert.equal(scan.ok, true);
  assert.ok(scan.files.some((entry) => entry.path === path));

  const statePath = '追踪/state.json';
  const stateBefore = await readFile(join(ws, statePath), 'utf8');
  assert.equal((await write(NOVEL_ID, '{}', { path: statePath })).data.error.code, 'novel_readonly');
  for (const target of [join(other, path), `../book-b/${path}`]) {
    assert.equal((await read(NOVEL_ID, { path: target })).data.error.code, 'novel_path_invalid');
  }
  for (const legacy of [{ workspace: ws, path: statePath }, { workspace: parent, path: `book-a/${statePath}` }]) {
    assert.equal((await host.callApi('workspace_read', legacy)).data.ok, false);
    assert.equal((await host.callApi('workspace_write', { ...legacy, content: '{}' })).data.ok, false);
    assert.equal((await host.getAsset(legacy.workspace, legacy.path)).status, 403);
  }
  assert.equal((await host.callApi('workspace_scan', { workspace: ws, mode: 'game' })).data.ok, false);
  assert.equal((await host.callApi('workspace_write', { workspace: parent, path: 'game-notes.md', content: '游戏文本' })).data.ok, true);
  const gameAsset = await host.getAsset(parent, 'game-notes.md');
  assert.equal(gameAsset.status, 200);
  assert.equal(await gameAsset.text(), '游戏文本');

  const stateAlias = '设定/状态别名.md';
  await symlink(join(ws, statePath), join(ws, stateAlias), 'file');
  assert.equal((await read(NOVEL_ID, { path: stateAlias })).data.ok, false);
  assert.equal((await write(NOVEL_ID, '{}', { path: stateAlias })).data.ok, false);
  assert.equal(await readFile(join(ws, statePath), 'utf8'), stateBefore);
  await symlink(other, join(ws, '设定', '其他作品'), 'dir');
  const outside = '设定/其他作品/尚无目录/禁止写入.md';
  assert.equal((await write(NOVEL_ID, '禁止写入', { path: outside })).data.ok, false);
  assert.equal(existsSync(join(other, '尚无目录')), false);

  const cover = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPg0YnQAAABkQC5JxqlggAAAABJRU5ErkJggg==';
  const getCover = async (novelId) => (await host.callApi('novel_library_cover', { novelId })).data;
  const saveCover = async (novelId, cover) => (await host.callApi('novel_library_cover', { novelId, cover })).data;
  assert.deepEqual(await getCover(NOVEL_ID), { ok: true, cover: null });
  assert.deepEqual(await saveCover(NOVEL_ID, cover), { ok: true, cover });
  assert.deepEqual(await getCover(otherId), { ok: true, cover: null });
  assert.equal((await saveCover(NOVEL_ID, 'https://example.com/cover.png')).ok, false);
  assert.deepEqual(await getCover(NOVEL_ID), { ok: true, cover });
  const works = (await host.callApi('novel_library_list')).data.works;
  assert.equal(works.find((work) => work.novelId === NOVEL_ID).hasCover, true);
  assert.equal(works.find((work) => work.novelId === otherId).hasCover, false);
  assert.deepEqual(await saveCover(NOVEL_ID, null), { ok: true, cover: null });
});

test('小说 Host：新会话绑定作品空间，拒绝跨书、归档、改目录与远端会话的实际派发', async (t) => {
  const parent = await mkdtemp(join(tmpdir(), 'mc-novel-sessions-'));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const ws = join(parent, 'book-a');
  const other = join(parent, 'book-b');
  await Promise.all([mkdir(ws), mkdir(other)]);
  const driver = createSessionDriver();
  const host = await setupHost(t, { sessionController: driver.controller });
  const current = await scaffoldReady(host, ws);
  const a = (await host.callApi('novel_library_list')).data.works[0];
  const b = await createWork(host, other, { novelId: 'other-novel', title: '雾里的港口' });
  assert.notEqual(a.workspaceId, b.workspaceId);

  const live = host.addSession(a.workspaceId, 'live-session', { live: true });
  const moved = host.addSession(a.workspaceId, 'moved-session', { cwd: other, live: true });
  host.addSession(a.workspaceId, 'remote-session', { host: { id: 'remote', cwd: current.cwd } });
  host.addSession(b.workspaceId, 'cross-book-session', { cwd: current.cwd });
  host.addSession(a.workspaceId, 'archived-session');
  host.archivedSessionIds.push('archived-session');
  const choices = await host.callApi('novel_session_choices', { novelId: NOVEL_ID });
  assert.deepEqual(choices.data, { ok: true, sessionIds: [SESSION_ID, 'live-session'] });
  const created = await host.callApi('novel_session_create', { novelId: NOVEL_ID });
  assert.deepEqual(created.data, { ok: true, sessionId: 'created-session-1' });
  assert.deepEqual(host.sessionCreates, [{ workspaceId: a.workspaceId }]);

  const params = { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1 };
  for (const sessionId of ['cross-book-session', 'moved-session', 'remote-session', 'archived-session']) {
    const { data } = await host.callApi('novel_run_start', { ...params, sessionId });
    assert.equal(data.ok, false, sessionId);
    assert.equal(data.error.code, 'novel_session_mismatch', sessionId);
  }
  const novelTool = host.tools.get('mycreator_novel');
  const bound = await novelTool.execute({ action: 'status' }, { agent: { session: live.session } });
  assert.equal(bound.ok, true);
  assert.equal(bound.initialized, true);
  const movedToolStatus = await novelTool.execute({ action: 'status' }, { agent: { session: moved.session } });
  assert.equal(movedToolStatus.ok, false);
  assert.equal(movedToolStatus.error.code, 'novel_session_mismatch');
  const toolData = await novelTool.execute({ action: 'run_start', ...params, sessionId: 'cross-book-session' }, {});
  assert.equal(toolData.ok, false);
  assert.equal(toolData.error.code, 'novel_session_mismatch');
  assert.deepEqual(driver.prompts, []);
  assert.equal(existsSync(join(ws, '.novel', 'runs')), false);

  driver.state.onDraft = async ({ runDir }) => {
    await writeFile(join(runDir, 'draft.md'), goodDraft(), 'utf8');
    current.cwd = other;
  };
  const started = await host.callApi('novel_run_start', { ...params, sessionId: SESSION_ID });
  assert.equal(started.data.ok, true, JSON.stringify(started.data.error));
  const run = await pollRun(host, started.data.run.runId, ['failed']);
  assert.equal(run.error.code, 'novel_session_mismatch');
  assert.equal(run.currentStage, 'review');
  assert.equal(run.stages.draft.status, 'succeeded');
  assert.equal(driver.prompts.length, 1, '起草后改目录不得投递审稿阶段');
  assert.equal(existsSync(join(other, '.novel', 'runs')), false);
  const crossWorkRun = await host.callApi('novel_run_status', { novelId: b.novelId, runId: run.runId });
  assert.equal(crossWorkRun.data.ok, false, '不能从另一部作品读取运行 ID');
});

test('小说 Host：会话目录在读取派发游标期间改变时不投递提示词', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-state-move-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  let selected;
  const readSessionState = driver.controller.state;
  driver.controller.state = async (request) => {
    assert.equal(request.sessionId, SESSION_ID);
    selected.cwd = tmpdir();
    return readSessionState(request);
  };
  const host = await setupHost(t, { sessionController: driver.controller });
  selected = await scaffoldReady(host, ws);
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, sessionId: SESSION_ID });
  assert.equal(started.data.ok, true, JSON.stringify(started.data.error));
  const failed = await pollRun(host, started.data.run.runId, ['failed']);
  assert.equal(failed.currentStage, 'draft');
  assert.equal(failed.error.code, 'novel_session_mismatch');
  assert.deepEqual(driver.prompts, []);
  assert.deepEqual(driver.waits, []);
  assert.equal(existsSync(join(ws, '.novel', 'runs', failed.runId, 'draft.md')), false);
});

test('小说 Host：会话归属可核验但缺少 AI 派发服务时，起草阶段失败且正文状态不变', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-nosession-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const host = await setupHost(t);
  await scaffoldReady(host, ws);
  const stateBefore = await readFile(join(ws, '追踪', 'state.json'), 'utf8');
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: '收紧节奏', sessionId: SESSION_ID });
  assert.equal(started.data.ok, true);
  const run = await pollRun(host, started.data.run.runId, ['failed']);
  assert.equal(run.currentStage, 'draft');
  assert.equal(run.stages.draft.status, 'failed');
  assert.equal(run.error.code, 'session_controller_unavailable');
  assert.equal(run.stages.checks.status, 'pending');
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false);
  assert.equal(await readFile(join(ws, '追踪', 'state.json'), 'utf8'), stateBefore);
  const runDir = join(ws, '.novel', 'runs', run.runId);
  assert.equal(existsSync(join(runDir, 'context-pack.md')), true);
  assert.equal(existsSync(join(runDir, 'draft.md')), false);
});

test('小说 Host：完整七阶段、会话参数、提交、投影与幂等', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-flow-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const host = await setupHost(t, { sessionController: driver.controller });
  await scaffoldReady(host, ws);
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: '节奏收紧', sessionId: SESSION_ID });
  assert.equal(started.data.ok, true);
  const runId = started.data.run.runId;
  const run = await pollRun(host, runId, ['awaiting_commit']);
  assert.equal(run.currentStage, 'commit');
  for (const stage of ['brief', 'context_pack', 'draft', 'checks', 'review']) assert.equal(run.stages[stage].status, 'succeeded', stage);
  assert.equal(run.stages.commit.status, 'waiting');
  assert.equal(run.stages.projection.status, 'pending');
  assert.equal(run.stateRevisionAtStart, 0);
  assert.equal(driver.prompts.length, 2, '正常链路只调用起草与审稿两次 AI');
  assert.ok(driver.prompts[0].text.includes('运行目录（绝对路径）：'));
  assert.ok(driver.prompts[0].text.includes(`/\.novel/runs/${runId}`.slice(1)));
  assert.match(driver.prompts[0].text, /draft\.md/);
  assert.match(driver.prompts[1].text, /review\.json/);
  assert.match(driver.prompts[1].text, /delta\.json/);
  assert.equal(driver.prompts[0].request.mode, 'queue');
  assert.equal(driver.prompts[0].request.sessionId, SESSION_ID);
  assert.equal(driver.waits[0].afterSeq, 100);
  assert.equal(driver.waits[0].timeoutMs, 1_800_000);
  assert.equal(driver.waits[0].maxMessages, 1);
  assert.equal(driver.waits[1].afterSeq, 101);

  assert.equal(JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8')).state_revision, 0, '提交前状态不变');
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false, '提交前不得写正文');
  assert.deepEqual((await host.callApi('novel_library_read', { novelId: NOVEL_ID })).data, { ok: true, chapters: [] });
  const runDir = join(ws, '.novel', 'runs', runId);
  for (const name of ['run.json', 'context-pack.json', 'context-pack.md', 'draft.md', 'checks.json', 'review.json', 'review-verified.json', 'delta.json']) {
    assert.equal(existsSync(join(runDir, name)), true, name);
  }

  const committed = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId, expectedStateRevision: 0, acceptedArtifact: 'draft.md', waivers: [] });
  assert.equal(committed.data.ok, true);
  assert.equal(committed.data.idempotent, false);
  assert.equal(committed.data.run.status, 'succeeded');
  assert.equal(committed.data.stateRevision, 1);
  const record = committed.data.commit;
  assert.match(record.commitId, /^c-0001-rev1-[a-f0-9]{8}$/);
  assert.equal(record.runId, runId);
  assert.equal(record.previousRevision, 0);
  assert.equal(record.newRevision, 1);
  assert.equal(record.chapterPath, '正文/第001章.md');
  assert.equal(record.acceptedArtifact, 'draft.md');
  assert.equal(record.waivers.length, 0);
  assert.ok(record.findingsSummary);
  assert.equal(existsSync(join(ws, '.novel', 'commits', `${record.commitId}.json`)), true);
  const state = JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8'));
  assert.equal(state.state_revision, 1);
  assert.equal(state.last_chapter, 1);
  assert.equal(state.character_snapshots['沈砚'].location, '长街');
  assert.equal(state.chapter_summaries[0].chapter, 1);
  assert.match(await readFile(join(ws, '正文', '第001章.md'), 'utf8'), /^# 第1章 开端/);
  assert.match(await readFile(join(ws, '追踪', '上下文.md'), 'utf8'), /依据 state_revision=1/);
  const index = JSON.parse(await readFile(join(ws, '.novel', 'index.json'), 'utf8'));
  assert.equal(index.state_revision, 1);
  assert.equal(index.chapters.length, 1);

  const chapterParams = { novelId: NOVEL_ID, chapter: 1 };
  const originalChapter = await readFile(join(ws, record.chapterPath), 'utf8');
  const count = async () => {
    const { data } = await host.callApi('novel_library_list');
    assert.equal(data.ok, true);
    assert.equal(data.works[0].novelId, NOVEL_ID);
    assert.equal(data.works[0].chapterCount, 1);
    return data.works[0].totalWords;
  };
  assert.equal(await count(), originalChapter.replace(/\s+/gu, '').length);
  assert.equal((await host.callApi('novel_library_read', chapterParams)).data.content, originalChapter);
  await writeFile(join(ws, '正文', '第002章.md'), '尚未提交的草稿', 'utf8');
  const edited = `${originalChapter}\n\n原地修订`;
  const saved = await host.callApi('novel_file_write', { novelId: NOVEL_ID, path: record.chapterPath, content: edited });
  assert.equal(saved.data.ok, true, JSON.stringify(saved.data.error));
  assert.equal(await count(), edited.replace(/\s+/gu, '').length);
  const toolRead = await host.tools.get('mycreator_novel').execute({ action: 'read', ...chapterParams }, {});
  assert.equal(toolRead.ok, true);
  assert.equal(toolRead.content, edited);
  assert.equal((await host.callApi('novel_library_read', { ...chapterParams, chapter: 2 })).data.error.code, 'novel_chapter_not_committed');

  // 删除并手改派生文件后重建：不递增 revision，也不改 state。
  const stateRaw = await readFile(join(ws, '追踪', 'state.json'), 'utf8');
  await rm(join(ws, '追踪', '上下文.md'));
  await writeFile(join(ws, '追踪', '伏笔.md'), '手改内容', 'utf8');
  await rm(join(ws, '.novel', 'index.json'));
  assert.equal((await host.callApi('novel_library_read', chapterParams)).data.content, edited, '派生索引缺失不影响已提交正文');
  const rebuilt = await host.callApi('novel_project_rebuild', { novelId: NOVEL_ID });
  assert.equal(rebuilt.data.ok, true);
  assert.equal(rebuilt.data.stateRevision, 1);
  assert.ok(rebuilt.data.written.includes('追踪/上下文.md'));
  assert.match(await readFile(join(ws, '追踪', '伏笔.md'), 'utf8'), /^> 由 MyCreator 投影生成/);
  assert.equal(existsSync(join(ws, '.novel', 'index.json')), true);
  assert.equal(await readFile(join(ws, '追踪', 'state.json'), 'utf8'), stateRaw);

  const replay = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId, expectedStateRevision: 1, acceptedArtifact: 'draft.md', waivers: [] });
  assert.equal(replay.data.ok, true);
  assert.equal(replay.data.idempotent, true);
  assert.equal(replay.data.stateRevision, 1, '幂等重放不重复递增 revision');
  const commits = readdirSync(join(ws, '.novel', 'commits')).filter((name) => name.endsWith('.json'));
  assert.equal(commits.length, 1);
});

test('小说 Host：审稿失败后从失败阶段恢复，不重复调用已成功的起草', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-resume-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  let reviewCount = 0;
  driver.state.onReview = async ({ runDir }) => {
    reviewCount += 1;
    const draftText = await readFile(join(runDir, 'draft.md'), 'utf8');
    const quote = draftText.slice(draftText.indexOf('\n\n') + 2, draftText.indexOf('\n\n') + 30);
    if (reviewCount === 1) {
      await writeFile(join(runDir, 'review.json'), JSON.stringify({ schema_version: 1, findings: [{ id: 'R-001', severity: 'blocker' }] }), 'utf8');
    } else {
      await writeFile(join(runDir, 'review.json'), JSON.stringify({ schema_version: 1, findings: [{ id: 'R-001', severity: 'major', category: 'style', message: '细节', suggestion: '补写', evidence: { quote } }] }), 'utf8');
      await writeFile(join(runDir, 'delta.json'), deltaJson(), 'utf8');
    }
  };
  const host = await setupHost(t, { sessionController: driver.controller });
  const session = await scaffoldReady(host, ws);
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  const runId = started.data.run.runId;
  const failed = await pollRun(host, runId, ['failed']);
  assert.equal(failed.currentStage, 'review');
  assert.equal(failed.error.code, 'novel_review_invalid');
  assert.equal(driver.prompts.length, 2);
  const draftBefore = await readFile(join(ws, '.novel', 'runs', runId, 'draft.md'), 'utf8');

  const cwd = session.cwd;
  session.cwd = tmpdir();
  const moved = await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal(moved.data.ok, false);
  assert.equal(moved.data.error.code, 'novel_session_mismatch');
  assert.equal(driver.prompts.length, 2, '会话目录已移走时不得恢复投递');
  assert.equal((await host.callApi('novel_run_status', { novelId: NOVEL_ID, runId })).data.run.status, 'failed');
  session.cwd = cwd;

  const resumed = await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal(resumed.data.ok, true);
  const done = await pollRun(host, runId, ['awaiting_commit']);
  assert.equal(done.stages.draft.status, 'succeeded');
  assert.equal(done.stages.review.status, 'succeeded');
  assert.equal(driver.prompts.length, 3, '恢复只重试失败阶段');
  assert.equal(driver.prompts.filter((item) => item.text.includes('· 起草（runId')).length, 1, '不得重复调用已成功的起草 AI');
  assert.equal(await readFile(join(ws, '.novel', 'runs', runId, 'draft.md'), 'utf8'), draftBefore);
  assert.equal(JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8')).state_revision, 0);
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false);
});

test('小说 Host：取消等待中的审稿阶段不改正文状态，并从失败阶段继续', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-cancel-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  driver.state.waitBlockReview = true;
  const enteredReviewWait = Promise.withResolvers();
  const origWait = driver.controller.wait.bind(driver.controller);
  driver.controller.wait = async (params, signal) => {
    const text = driver.prompts[driver.prompts.length - 1]?.text || '';
    if (driver.state.waitBlockReview && text.includes('带证据审稿')) {
      driver.state.reviewWaiting = true;
      return new Promise((resolve, reject) => {
        const fail = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (signal?.aborted) fail();
        else signal?.addEventListener('abort', fail, { once: true });
        enteredReviewWait.resolve();
      });
    }
    return origWait(params, signal);
  };
  const host = await setupHost(t, { sessionController: driver.controller });
  await scaffoldReady(host, ws);
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  const runId = started.data.run.runId;
  // 阶段标记为 running 可能早于 DSH 受理，须确认已进入真实等待再取消。
  await Promise.race([enteredReviewWait.promise, new Promise((_, reject) => {
    setTimeout(() => reject(new Error('审稿未进入 DSH 等待')), 5000).unref();
  })]);
  const { data: { run: live } } = await host.callApi('novel_run_status', { novelId: NOVEL_ID, runId });
  assert.equal(live.currentStage, 'review');
  const cancelled = await host.callApi('novel_run_cancel', { novelId: NOVEL_ID, runId });
  assert.equal(cancelled.data.ok, true);
  const afterCancel = await pollRun(host, runId, ['cancelled']);
  assert.equal(afterCancel.error.code, 'novel_run_cancelled');
  assert.equal(JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8')).state_revision, 0, '取消不得改状态');
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false, '取消不得写正文');
  assert.equal(existsSync(join(ws, '.novel', 'runs', runId, 'draft.md')), true, '已完成产物保留');

  driver.state.waitBlockReview = false;
  driver.state.reviewWaiting = false;
  const resumed = await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal(resumed.data.ok, true);
  const done = await pollRun(host, runId, ['awaiting_commit']);
  assert.equal(done.stages.review.status, 'succeeded');
  assert.equal(driver.prompts.filter((item) => item.text.includes('· 起草（runId')).length, 1, '恢复不重复起草');
  assert.equal(driver.prompts.filter((item) => item.text.includes('· 带证据审稿（runId')).length, 2, '仅重试被取消的审稿阶段');
});

test('小说 Host：审稿阶段模型越界修改受保护文件被拒绝并恢复原文件', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-tamper-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const stylePath = join(ws, '设定', '文风基准.md');
  driver.state.onReview = async ({ runDir }) => {
    await writeFile(stylePath, '被模型越界改写', 'utf8');
    const draftText = await readFile(join(runDir, 'draft.md'), 'utf8');
    await writeFile(join(runDir, 'review.json'), JSON.stringify({ schema_version: 1, findings: [] }), 'utf8');
    await writeFile(join(runDir, 'delta.json'), deltaJson(), 'utf8');
  };
  const host = await setupHost(t, { sessionController: driver.controller });
  await scaffoldReady(host, ws);
  const styleBefore = await readFile(stylePath, 'utf8');
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  const runId = started.data.run.runId;
  const failed = await pollRun(host, runId, ['failed']);
  assert.equal(failed.error.code, 'file_tamper');
  assert.equal(failed.currentStage, 'review');
  assert.equal(await readFile(stylePath, 'utf8'), styleBefore, '受保护文件必须恢复原内容');
  assert.equal(JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8')).state_revision, 0);
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false);
});

test('小说 Host：提交时 revision 冲突拒绝且零写入', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-conflict-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const host = await setupHost(t, { sessionController: driver.controller });
  await scaffoldReady(host, ws);
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  const runId = started.data.run.runId;
  await pollRun(host, runId, ['awaiting_commit']);
  const stateBefore = await readFile(join(ws, '追踪', 'state.json'), 'utf8');
  const rejected = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId, expectedStateRevision: 999, acceptedArtifact: 'draft.md', waivers: [] });
  assert.equal(rejected.data.ok, false);
  assert.equal(rejected.data.error.code, 'state_revision_conflict');
  assert.equal(await readFile(join(ws, '追踪', 'state.json'), 'utf8'), stateBefore);
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false);
  assert.equal(existsSync(join(ws, '.novel', 'commits')), false);
});

test('小说 Host：投影失败标记 projection_pending，重建不重复递增 revision', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-projection-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const host = await setupHost(t, { sessionController: driver.controller });
  await scaffoldReady(host, ws);
  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, instruction: 'x', sessionId: SESSION_ID });
  const runId = started.data.run.runId;
  await pollRun(host, runId, ['awaiting_commit']);

  await rm(join(ws, '追踪', '上下文.md'));
  await mkdir(join(ws, '追踪', '上下文.md')); // 目录占位让投影写入失败
  const committed = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId, expectedStateRevision: 0, acceptedArtifact: 'draft.md', waivers: [] });
  assert.equal(committed.data.ok, true);
  assert.equal(committed.data.run.status, 'projection_pending');
  assert.equal(committed.data.stateRevision, 1);
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), true, '提交本身已成功');
  assert.equal(JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8')).state_revision, 1);
  assert.equal((await host.callApi('novel_status', { novelId: NOVEL_ID })).data.pendingProjection, true);

  await rm(join(ws, '追踪', '上下文.md'), { recursive: true, force: true });
  const rebuilt = await host.callApi('novel_project_rebuild', { novelId: NOVEL_ID, runId });
  assert.equal(rebuilt.data.ok, true);
  assert.equal(rebuilt.data.stateRevision, 1, '重建不递增 revision');
  assert.equal(rebuilt.data.run.status, 'succeeded');
  assert.match(await readFile(join(ws, '追踪', '上下文.md'), 'utf8'), /依据 state_revision=1/);
  assert.equal(JSON.parse(await readFile(join(ws, '追踪', 'state.json'), 'utf8')).state_revision, 1);
  assert.equal((await host.callApi('novel_status', { novelId: NOVEL_ID })).data.pendingProjection, false);
});

test('模板总纲预览只读：内置标识返回正文，未知标识拒绝，不写入任何目录或空间', async (t) => {
  const host = await setupHost(t);
  const preview = await host.callApi('novel_template_preview', { templateId: 'historical' });
  assert.equal(preview.data.ok, true, JSON.stringify(preview.data.error));
  assert.match(preview.data.outline, /^## 题材要点\n/u);
  for (const templateId of ['wuxia-borderlands', 'constructor', '../总纲.md', undefined, null]) {
    const rejected = await host.callApi('novel_template_preview', { templateId });
    assert.equal(rejected.data.ok, false);
    assert.equal(rejected.data.error.code, 'novel_template_invalid');
  }
  assert.deepEqual((await host.callApi('novel_library_list')).data.works, []);
  assert.deepEqual(host.sessionCreates, []);
});

/* AI 协作模型：小说阶段投递前应用 */

function agentModelServices({ order = [], validate, resolve } = {}) {
  const selections = [];
  const agent = {
    model: {
      current: () => selections.at(-1),
      select: (selection) => { order.push('select'); selections.push({ ...selection }); },
    },
  };
  const llm = {
    listProviders: () => [{ id: 'deepseek-account', name: 'DeepSeek 账号' }],
    listModels: async () => [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner' }],
    resolveModelInfo: async (_provider, model) => ({
      reasoning: {
        efforts: model === 'deepseek-chat' ? [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }] : [{ id: 'max', name: 'Max' }],
        defaultEffort: model === 'deepseek-chat' ? 'high' : 'max',
      },
    }),
    resolveCallConfig: async (selection) => {
      order.push('validate');
      if (validate) return validate(selection);
      return selection;
    },
  };
  const resolveAgent = async (sessionId) => {
    order.push(`resolve:${sessionId}`);
    if (resolve) return resolve(sessionId);
    return { agent };
  };
  return { agent, llm, resolveAgent, selections, order };
}

function agentModelHost(t, driver, model, config) {
  const basePrompt = driver.controller.prompt;
  return setupHost(t, {
    sessionController: {
      ...driver.controller,
      prompt: async (request, signal) => {
        model.order.push('prompt');
        return basePrompt(request, signal);
      },
      ...(model.resolveAgent ? { resolveAgent: model.resolveAgent } : {}),
    },
    services: model.llm ? { llm: model.llm } : {},
    config,
  });
}

test('小说流水线每个阶段投递前应用 AI 模型偏好，运行中更换只影响下一次派发', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-agent-model-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const model = agentModelServices({ order: [] });
  const host = await agentModelHost(t, driver, model, { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' });
  await scaffoldReady(host, ws);
  driver.state.onDraft = async ({ runDir }) => {
    const saved = await host.callApi('config', { patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-reasoner', agentReasoningEffort: 'max' } });
    assert.equal(saved.data.ok, true, JSON.stringify(saved.data.error));
    await writeFile(join(runDir, 'draft.md'), goodDraft(), 'utf8');
  };

  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, sessionId: SESSION_ID });
  assert.equal(started.data.ok, true, JSON.stringify(started.data.error));
  const run = await pollRun(host, started.data.run.runId, ['awaiting_commit', 'failed']);
  assert.equal(run.status, 'awaiting_commit', JSON.stringify(run.error));
  assert.equal(driver.prompts.length, 2);
  assert.deepEqual(model.selections, [
    { provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' },
    { provider: 'deepseek-account', model: 'deepseek-reasoner', reasoningEffort: 'max' },
  ]);
  assert.deepEqual(model.order, [
    'validate', `resolve:${SESSION_ID}`, 'select', 'prompt',
    'validate', `resolve:${SESSION_ID}`, 'select', 'prompt',
  ]);
});

test('小说流水线从失败阶段恢复时应用当前 AI 模型偏好', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-agent-model-resume-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const model = agentModelServices({ order: [] });
  const host = await agentModelHost(t, driver, model, { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' });
  await scaffoldReady(host, ws);
  driver.state.onDraft = async () => { /* 不写 draft.md，让起草阶段失败 */ };

  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, sessionId: SESSION_ID });
  const runId = started.data.run.runId;
  const failed = await pollRun(host, runId, ['failed']);
  assert.equal(failed.error.code, 'novel_artifact_missing');
  assert.deepEqual(model.selections, [{ provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' }]);

  const saved = await host.callApi('config', { patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-reasoner', agentReasoningEffort: '' } });
  assert.equal(saved.data.ok, true, JSON.stringify(saved.data.error));
  driver.state.onDraft = null;
  const resumed = await host.callApi('novel_run_resume', { novelId: NOVEL_ID, runId });
  assert.equal(resumed.data.ok, true, JSON.stringify(resumed.data.error));
  const run = await pollRun(host, runId, ['awaiting_commit', 'failed']);
  assert.equal(run.status, 'awaiting_commit', JSON.stringify(run.error));
  assert.deepEqual(model.selections, [
    { provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' },
    { provider: 'deepseek-account', model: 'deepseek-reasoner' },
  ]);
  assert.equal(Object.hasOwn(model.selections[1], 'reasoningEffort'), false);
});

test('小说流水线应用 AI 模型偏好失败时阶段标记失败且不投递', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-agent-model-fail-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const model = agentModelServices({
    order: [],
    validate: () => { throw Object.assign(new Error('UNSUPPORTED_REASONING_EFFORT'), { code: 'UNSUPPORTED_REASONING_EFFORT' }); },
  });
  const host = await agentModelHost(t, driver, model, { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' });
  await scaffoldReady(host, ws);

  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, sessionId: SESSION_ID });
  const failed = await pollRun(host, started.data.run.runId, ['failed']);
  assert.equal(failed.currentStage, 'draft');
  assert.equal(failed.error.code, 'novel_agent_model_unavailable');
  assert.match(failed.error.message, /UNSUPPORTED_REASONING_EFFORT/);
  assert.deepEqual(driver.prompts, []);
  assert.equal(existsSync(join(ws, '正文', '第001章.md')), false);
});

test('DSH 缺少会话模型选择能力时小说阶段降级使用会话自身模型并照常派发', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-agent-model-degrade-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const driver = createSessionDriver();
  const order = [];
  const basePrompt = driver.controller.prompt;
  const host = await setupHost(t, {
    sessionController: { ...driver.controller, prompt: async (request, signal) => { order.push('prompt'); return basePrompt(request, signal); } },
    config: { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' },
  });
  await scaffoldReady(host, ws);

  const started = await host.callApi('novel_run_start', { novelId: NOVEL_ID, runAction: 'write_next', chapter: 1, sessionId: SESSION_ID });
  const run = await pollRun(host, started.data.run.runId, ['awaiting_commit', 'failed']);
  assert.equal(run.status, 'awaiting_commit', JSON.stringify(run.error));
  assert.equal(driver.prompts.length, 2);
  assert.deepEqual(order, ['prompt', 'prompt']);
});
