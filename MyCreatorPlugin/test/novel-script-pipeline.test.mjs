import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const hostUrl = pathToFileURL(new URL('../lib/index.js', import.meta.url).pathname).href;
const NOVEL_ID = '11111111-2222-4333-8444-555555555555';
const SESSION_ID = 'script-session-1';

const assistantResult = (text = '已完成') => ({
  reason: 'idle',
  output: { records: [{ type: 'event', event: { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } } }] },
});

async function setupHost(t, sessionController) {
  const stateDir = await mkdtemp(join(tmpdir(), 'mc-script-state-'));
  t.after(() => rm(stateDir, { recursive: true, force: true, maxRetries: 2 }));
  const tools = new Map();
  const routes = new Map();
  const cleanups = [];
  const workspaces = new Map();
  const workspaceEnvs = new Map();
  let nextWorkspaceSeq = 0;
  const mainDirOf = (workspace) => workspaceEnvs.get(workspace.defaultEnvironmentId).resources[0].path;
  const sessions = new Map();
  const services = {
    connection: { fetch: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } } },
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
    sessions: { get(id) { const entry = sessions.get(id); return entry?.live ? entry.session : undefined; } },
    workingDirectory: {
      get: (session) => sessions.get(session.id)?.cwd,
      host: (session) => sessions.get(session.id)?.host,
    },
    sessionController: {
      async create(request) {
        const id = `created-session-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
        const ws = workspaces.get(request.workspaceId);
        addSession(ws.id, id);
        return { sessionId: id };
      },
      async projections({ sessionId }, signal) {
        signal.throwIfAborted();
        const entry = sessions.get(sessionId);
        return { kind: 'sequenced', values: { workingDirectory: entry.cwd, workingDirectoryHost: entry.host } };
      },
      ...sessionController,
    },
  };
  function addSession(workspaceId, id, { cwd, host = null, live = false } = {}) {
    const workspace = workspaces.get(workspaceId);
    const mainDir = mainDirOf(workspace);
    const entry = { session: { id, header: { cwd: mainDir } }, cwd: cwd ?? mainDir, host, live };
    workspace.sessionIds.push(id);
    sessions.set(id, entry);
    return entry;
  }
  const ctx = {
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    get: (name) => services[name],
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') cleanups.push(dispose); return dispose; },
    inject() {},
  };
  const mod = await import(hostUrl);
  await mod.apply(ctx, { stateDir, outputDir: join(stateDir, 'output'), channels: [] });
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
  return { callApi, addSession };
}

function scriptDraft(chapter) {
  return [
    `# 第${chapter}集 第${chapter}夜的怀表`,
    `## ${chapter}-1 内 · 典当行柜台 · 日`,
    '人物：程知夏、佟掌柜',
    `△ 第${chapter}次交锋前，程知夏把放大镜轻轻搁在绒布边缘，目光落在表壳背面。`,
    `佟掌柜（第${chapter}次开口）：这表你得今天给我个说法。`,
    '△ 她拿起镊子夹起表壳翻过来，没有看他的眼睛。',
    `程知夏：先看刻痕，再谈说法（第${chapter}次复核）。`,
    `[VO] 程知夏：第${chapter}道暗记还在原来的位置。`,
    '△ 门外忽然响起脚步声，停在门槛外没有进来。',
    `程知夏：第${chapter}笔账，我们今天当面算清。`,
    '（本集完）',
  ].join('\n');
}

function createDriver() {
  let cursor = 100;
  let briefResponse = null;
  const prompts = [];
  const controller = {
    async state() { return { cursor }; },
    async prompt(request) {
      const text = request?.content?.[0]?.text || '';
      prompts.push(text);
      const runDir = text.match(/运行目录（绝对路径）：(.+)/)?.[1]?.trim();
      const brief = /第 (\d+) 章 · 准备细纲（runId: ([^）\r\n]+)）/.exec(text);
      if (brief) {
        const chapter = Number(brief[1]);
        briefResponse = assistantResult(JSON.stringify({
          runId: brief[2],
          chapter,
          goal: `本集为默认 30 集中的第 ${chapter} 集，处于第一折筹码升级段，目标成片时长窗口 15–30 秒；程知夏要在当铺伙计换班前核对被刮改的表盒编号。`,
          conflict: '伙计按佟掌柜吩咐想提前收走怀表，知夏必须在不撕破脸的前提下扣下表盒并完成编号比对，双方争夺的是这只表今晚由谁保管。',
          events: `0–3秒：伙计伸手抽走绒布上的怀表盒；3–10秒：知夏按住盒角让他拿出换班交接单核对；10–22秒：她对照表壳刻字指出盒面编号是后刻的第 ${chapter} 号；22–28秒：伙计脸色发白转身往后屋跑去`,
          hook: '后屋门帘掀开一条缝，佟掌柜站在门后没有出来，只把手伸出来朝伙计比了一个收声的手势，知夏在柜台前看得一清二楚。',
        }));
        return;
      }
      if (text.includes('· 起草（runId')) {
        const chapter = Number(/第 (\d+) 章/.exec(text)?.[1] || 1);
        await writeFile(join(runDir, 'draft.md'), scriptDraft(chapter), 'utf8');
        return;
      }
      if (text.includes('· 带证据审稿（runId')) {
        const chapter = Number(/第 (\d+) 章/.exec(text)?.[1] || 1);
        await writeFile(join(runDir, 'review.json'), JSON.stringify({ schema_version: 1, runId: 'r', chapter, findings: [] }), 'utf8');
        await writeFile(join(runDir, 'delta.json'), JSON.stringify({
          schema_version: 1,
          chapter_summary: `第${chapter}集程知夏用刻痕证据推进对账`,
          character_changes: [{ name: '程知夏', changes: { location: '典当行柜台', state: `第${chapter}集主动追问` } }],
          foreshadow_changes: [],
          timeline_events: [{ id: `T${chapter}`, chapter, objective_fact: `第${chapter}集完成柜台核对`, reader_knowledge: '知夏掌握新编号证据', reveal_status: 'partial' }],
          constraints: ['表壳暗记未被刮除'],
          next_chapter_commitments: ['下一集追查后屋手势的含义'],
        }), 'utf8');
      }
      cursor += 1;
    },
    async wait(params, signal) {
      if (briefResponse) {
        const r = briefResponse;
        briefResponse = null;
        return r;
      }
      signal?.throwIfAborted();
      return assistantResult();
    },
  };
  return { controller, prompts };
}

async function pollRun(host, runId) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const { data } = await host.callApi('novel_run_status', { novelId: NOVEL_ID, runId });
    assert.equal(data.ok, true, JSON.stringify(data.error));
    const run = data.run;
    if (['awaiting_commit', 'failed', 'cancelled', 'succeeded'].includes(run?.status)) return run;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('run poll timeout');
}

test('打包 Host 剧本模板全链路：快捷首集（含七阶段）提交、第2集缺细纲自动补齐并提交', async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), 'mc-script-flow-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));
  const driver = createDriver();
  const host = await setupHost(t, driver.controller);
  const created = await host.callApi('novel_library_create', {
    novelId: NOVEL_ID, title: '怀表追更小短剧', path: workspace, templateId: 'script-short-drama', confirm: true,
  });
  assert.equal(created.data.ok, true, JSON.stringify(created.data.error));
  host.addSession(created.data.work.workspaceId, SESSION_ID);

  const q1 = { novelId: NOVEL_ID, quick: true, runAction: 'write_next', chapter: 1, expectedStateRevision: 0, requestId: 'script-quick-0001', sessionId: SESSION_ID };
  const started1 = await host.callApi('novel_run_start', q1);
  assert.equal(started1.data.ok, true, JSON.stringify(started1.data.error));
  const run1Id = started1.data.run?.runId ?? started1.data.runId;
  const run1 = await pollRun(host, run1Id);
  assert.equal(run1.status, 'awaiting_commit', JSON.stringify(run1.error));
  assert.equal(driver.prompts.length, 2, '首集已有细纲，只需起草和审稿两次 AI');
  const draftPrompt1 = driver.prompts.find((text) => text.includes('· 起草（'));
  assert.ok(draftPrompt1.includes('不得低于 120 字'));
  assert.ok(draftPrompt1.includes('15–30'));
  assert.ok(draftPrompt1.includes('scene-beat'));
  assert.ok(!draftPrompt1.includes('默认 2000 字'));

  const checks1 = JSON.parse(await readFile(join(workspace, `.novel/runs/${run1Id}/checks.json`), 'utf8'));
  assert.deepEqual(checks1.errors, [], JSON.stringify(checks1.errors));
  assert.ok(checks1.stats.scriptDuration);

  const committed1 = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId: run1Id, expectedStateRevision: 0 });
  assert.equal(committed1.data.ok, true, JSON.stringify(committed1.data.error));
  assert.equal(existsSync(join(workspace, '正文', '第001章.md')), true);
  assert.equal(JSON.parse(await readFile(join(workspace, '追踪/state.json'), 'utf8')).state_revision, 1);

  // 第 2 集细纲完全缺失，同一快捷运行先自动补细纲再起草审稿，不自动提交
  const q2 = { novelId: NOVEL_ID, quick: true, runAction: 'write_next', chapter: 2, expectedStateRevision: 1, requestId: 'script-quick-0002', sessionId: SESSION_ID };
  const started2 = await host.callApi('novel_run_start', q2);
  assert.equal(started2.data.ok, true, JSON.stringify(started2.data.error));
  const run2Id = started2.data.run?.runId ?? started2.data.runId;
  const run2 = await pollRun(host, run2Id);
  assert.equal(run2.status, 'awaiting_commit', JSON.stringify(run2.error));
  assert.equal(run2.stages.brief.status, 'succeeded');
  assert.ok(driver.prompts.some((text) => text.includes('准备细纲') && text.includes('【剧本单集特别要求】')));
  assert.equal(existsSync(join(workspace, '大纲', '细纲_第002章.md')), true);
  const ep2Brief = await readFile(join(workspace, '大纲', '细纲_第002章.md'), 'utf8');
  assert.ok(ep2Brief.includes('0–3秒') && ep2Brief.includes('- 本章目标：'));

  const beforeCommit2List = (await host.callApi('novel_library_list')).data;
  const workBefore2 = beforeCommit2List.works.find((w) => w.novelId === NOVEL_ID);
  assert.equal(workBefore2.chapterCount, 1, '第2集未提交前书架只计已提交第1集');

  const committed2 = await host.callApi('novel_commit', { novelId: NOVEL_ID, runId: run2Id, expectedStateRevision: 1 });
  assert.equal(committed2.data.ok, true, JSON.stringify(committed2.data.error));
  assert.equal(existsSync(join(workspace, '正文', '第002章.md')), true);
  const summary = (await host.callApi('novel_committed_summary', { novelId: NOVEL_ID })).data;
  assert.equal(summary.counts.chapterCount, 2);
  assert.ok(summary.counts.totalWords > 120);
});
