import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const hostUrl = pathToFileURL(new URL('../lib/index.js', import.meta.url).pathname).href;
const EXCLUDED_VIDEO_SOURCES = [
  'GokuScraper-seedance-2-prompts-datasets',
  'LearnPrompt-awesome-seedance',
  'awesome-seedance',
  'awesome-video-prompts',
  'lanshu-awesome-ai-video-kit',
  'awesome-minimax-h3-prompts',
  'awesome-MiniMax-H3-cases',
  'awesome-seedance-2.5-prompts-skills',
  'awesome-seedance-2.5-prompts',
  'xianyu110-awesome-minimax-h3-prompts',
  'awesome-seedance-prompts',
  'awesome_sora2_prompt',
  'Awesome-Veo3-Prompts',
  'awesome-veo3-videos',
  'awesome-tiktok-shop-video-prompts',
  'h3-prompt-journal',
  'awesome-image-video-prompts',
];

function apiRequest(action, payload = {}, requestInit = {}) {
  return new Request('http://127.0.0.1/api/mycreator', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
    ...requestInit,
  });
}

async function setupHost(t, rawConfig = {}, { delayedConnection = false, services = {}, workspaceDir, stateDir: providedStateDir } = {}) {
  const stateDir = providedStateDir || await mkdtemp(join(tmpdir(), 'mc-state-'));
  const outputDir = join(stateDir, 'output');
  t.after(() => rm(stateDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));

  const tools = new Map();
  const routes = new Map();
  const cleanups = [];
  let injectConnection = null;
  let connectionReady = !delayedConnection;

  const connection = {
    fetch: {
      register(route) {
        if (routes.has(route.path)) throw new Error(`duplicate route: ${route.path}`);
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
  };

  const ctx = {
    tools: {
      register(def) {
        tools.set(def.name, def);
        return () => tools.delete(def.name);
      },
    },
    get(name) {
      if (name === 'connection') return connectionReady ? connection : undefined;
      if (name === 'workingDirectory' && workspaceDir) return { current: () => workspaceDir };
      return services[name];
    },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === 'function') cleanups.push(dispose);
      return dispose;
    },
    inject(names, cb) {
      if (Array.isArray(names) && names.includes('connection')) {
        injectConnection = cb;
      }
    },
  };

  const mod = await import(hostUrl);
  const config = {
    stateDir,
    outputDir,
    channels: [
      { id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimaxi.com', apiKey: 'secret-test-key', enabled: true },
    ],
    ...rawConfig,
  };
  await mod.apply(ctx, config);

  const dispose = () => {
    for (const fn of cleanups.splice(0).reverse()) fn();
  };
  t.after(dispose);

  // DSH applies trust/admission in the exact Fetch carrier, not the plugin's callback.
  async function fetchExact(request, principal = { kind: 'owner' }) {
    if (principal === null) return new Response('unauthorized', { status: 401 });
    const route = routes.get(new URL(request.url).pathname);
    if (!route?.methods.includes(request.method)) return new Response('not found', { status: 404 });
    if (principal.kind !== 'owner') return new Response('forbidden', { status: 403 });
    return route.fetch(request);
  }

  async function callApi(action, payload = {}, requestInit = {}) {
    const res = await fetchExact(apiRequest(action, payload, requestInit));
    return { res, data: await res.json() };
  }

  return {
    mod,
    stateDir,
    outputDir,
    tools,
    routes,
    fetchExact,
    dispose,
    connect() {
      connectionReady = true;
      injectConnection?.(ctx);
    },
    callApi,
  };
}

test('Default config uses MiniMax Global and exposes all provider presets without secrets', async (t) => {
  const { mod } = await setupHost(t, { channels: undefined });
  const tools = new Map();
  const routes = new Map();
  const stateDir = await mkdtemp(join(tmpdir(), 'mc-def-'));
  t.after(() => rm(stateDir, { recursive: true, force: true }));

  await mod.apply({
    tools: { register: (d) => { tools.set(d.name, d); return () => {}; } },
    get: (name) => name === 'connection' ? { fetch: { register: (r) => { routes.set(r.path, r); return () => {}; } } } : undefined,
    effect: (fn) => fn(),
  }, { stateDir });

  const res = await routes.get('/api/mycreator').fetch(new Request('http://127.0.0.1/api/mycreator', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'state' }),
  }));
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.imageModel, 'image-01');
  assert.equal(data.videoModel, 'MiniMax-Hailuo-2.3');
  assert.equal(data.channels.length, 13);
  assert.deepEqual(data.channels[0], {
    id: 'minimax', name: 'MiniMax Global', driver: 'minimax', baseUrl: 'https://api.minimax.io',
    models: data.channels[0].models, enabled: true, configured: false, verified: false,
  });
  for (const id of ['metaso', 'volcengine', 'aliyun', 'kling', 'zhipu', 'vidu', 'tencent', 'baidu', 'google', 'openai', 'siliconflow']) {
    assert.ok(data.channels.some((channel) => channel.id === id), id);
  }
  assert.equal(data.providerPresets.length, 13);
  assert.equal(data.providerPresets.find((preset) => preset.id === 'metaso').docsUrl, 'https://metaso.cn/minimax-h3/api-docs');
  assert.equal(data.channels[0].enabled, true);
  assert.equal(JSON.stringify(data).includes('platform.sgt.site'), false);

  const openSchema = tools.get('mycreator_open').parameters.properties.mode.enum;
  assert.deepEqual(openSchema, ['image', 'video', 'inspiration', 'game', 'novel']);
});

test('README provider catalog matches SDK endpoints, defaults, docs and environment keys', async () => {
  const { listProviderPresets } = await import(pathToFileURL(new URL('../lib/creator_api_sdk/index.js', import.meta.url).pathname).href);
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  for (const preset of listProviderPresets()) {
    assert.ok(readme.includes(preset.docsUrl), `${preset.id} docs`);
    assert.ok(readme.includes(preset.envVar), `${preset.id} env`);
    assert.ok(readme.includes(preset.baseUrl), `${preset.id} baseUrl`);
    assert.ok(readme.includes(preset.imageModel), `${preset.id} image model`);
    if (preset.videoModel) assert.ok(readme.includes(preset.videoModel), `${preset.id} video model`);
  }
});

test('Saving channels clears a removed channel reference even when the patch omits it', async (t) => {
  const { callApi } = await setupHost(t, { imageChannelId: 'minimax' });
  const { res, data } = await callApi('config', { patch: { channels: [{ id: 'replacement' }] } });
  assert.equal(res.status, 200);
  assert.equal(data.imageChannelId, '');
  assert.deepEqual(data.channels.map((channel) => channel.id), ['replacement']);
});

test('Saving channels rejects blank IDs and retains the first duplicate with its previous key', async (t) => {
  const { callApi } = await setupHost(t);
  const rejected = await callApi('config', { patch: { channels: [{ id: ' ' }] } });
  assert.equal(rejected.res.status, 400);
  assert.equal(rejected.data.error.details[0].index, 0);
  assert.equal((await callApi('state')).data.channels[0].id, 'minimax');

  const saved = await callApi('config', { patch: { channels: [
    { id: 'minimax', baseUrl: 'https://api.minimax.io', apiKey: '' },
    { id: 'minimax', baseUrl: 'https://ignored.test', apiKey: 'ignored' },
  ] } });
  assert.equal(saved.res.status, 200);
  assert.equal(saved.data.channels.length, 1);
  assert.equal(saved.data.channels[0].baseUrl, 'https://api.minimax.io');
  assert.equal(saved.data.channels[0].configured, true);
  assert.equal(JSON.stringify(saved.data).includes('secret-test-key'), false);

  const reset = await callApi('config', { patch: { channels: [] } });
  assert.equal(reset.res.status, 200);
  assert.equal(reset.data.channels.length, 13);
  assert.equal(reset.data.channels[0].id, 'minimax');
  assert.ok(reset.data.channels.some((channel) => channel.id === 'metaso'));
});

test('Saving defaults validates provider, model type and channel binding', async (t) => {
  const { callApi, tools } = await setupHost(t);
  const channels = [{ id: 'metaso', name: 'Metaso', driver: 'metaso', baseUrl: 'https://metaso.cn', apiKey: 'metaso-secret', models: ['MiniMax-H3-Image', 'MiniMax-H3'], enabled: true }];
  const valid = await callApi('config', { patch: {
    channels, imageModel: 'MiniMax-H3-Image', videoModel: 'MiniMax-H3', imageChannelId: 'metaso', videoChannelId: 'metaso',
  } });
  assert.equal(valid.res.status, 200);
  assert.equal(valid.data.imageModel, 'MiniMax-H3-Image');
  assert.equal(valid.data.videoModel, 'MiniMax-H3');
  assert.equal(JSON.stringify(valid.data).includes('metaso-secret'), false);

  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/api/minimax/v2/image_generation')) {
      return new Response(JSON.stringify({ task_id: 'default-metaso-image' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);
  const generated = await tools.get('mycreator_image').execute({ prompt: 'default binding', save: false, wait_seconds: 0 }, {});
  assert.equal(generated.task.model, 'MiniMax-H3-Image');
  assert.ok(stub.calls[0].url.endsWith('/api/minimax/v2/image_generation'));
  assert.equal(stub.calls[0].body.model, 'MiniMax-H3-Image');

  const invalid = await callApi('config', { patch: { imageModel: 'image-01' } });
  assert.equal(invalid.res.status, 400);
  assert.match(invalid.data.error.message, /不属于渠道/);
  assert.equal((await callApi('state')).data.imageModel, 'MiniMax-H3-Image');
});

function stubMiniMax(handler) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const call = { url: String(url), method: init?.method || 'GET', headers: init?.headers || {}, signal: init?.signal, body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(call);
    return handler(call);
  };
  return { calls, restore: () => { globalThis.fetch = originalFetch; } };
}

test('H3 image generation posts size=auto with area and no images', async (t) => {
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/images/generations')) {
      return new Response(JSON.stringify({
        data: [{ url: 'https://cdn.minimax.cn/h3-0.jpg', size: '2720x1536' }],
        output_format: 'jpeg',
        request_id: 'req_h3_img',
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const host = await setupHost(t);
  const res = await host.tools.get('mycreator_image').execute({
    model: 'MiniMax-H3-Image',
    prompt: '一只橘猫趴在窗台上',
    resolution: '2K',
    aspect_ratio: '16:9',
    save: false,
  }, {});

  assert.equal(res.task.status, 'succeeded');
  assert.equal(res.task.artifacts[0].url, 'https://cdn.minimax.cn/h3-0.jpg');
  const create = stub.calls.find((call) => call.url.endsWith('/v1/images/generations'));
  assert.ok(create, 'must call /v1/images/generations');
  assert.equal(create.body.size, 'auto');
  assert.equal(create.body.area, '2K');
  assert.equal(create.body.aspect_ratio, '16:9');
  assert.equal(create.body.model, 'MiniMax-H3-Image');
  assert.equal(create.body.images, undefined);
  assert.equal(create.body.response_format, 'url');
});

test('H3 image edit posts reference images to /v1/images/edits', async (t) => {
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/images/edits')) {
      return new Response(JSON.stringify({
        data: [{ url: 'https://cdn.minimax.cn/h3-edit.jpg' }],
        request_id: 'req_h3_edit',
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const host = await setupHost(t);
  const res = await host.tools.get('mycreator_image').execute({
    model: 'MiniMax-H3-Image-Highspeed',
    prompt: '把猫换成柴犬',
    references: ['https://example.com/cat.jpg', 'https://example.com/dog.png'],
    save: false,
  }, {});

  assert.equal(res.task.status, 'succeeded');
  const edit = stub.calls.find((call) => call.url.endsWith('/v1/images/edits'));
  assert.ok(edit, 'must call /v1/images/edits');
  assert.deepEqual(edit.body.images, [
    { image_url: 'https://example.com/cat.jpg' },
    { image_url: 'https://example.com/dog.png' },
  ]);
  assert.equal(edit.body.model, 'MiniMax-H3-Image-Highspeed');
});

test('H3 image keeps successes when one item fails and fails fast when all fail', async (t) => {
  let round = 0;
  const stub = stubMiniMax((call) => {
    if (!call.url.endsWith('/v1/images/generations')) return new Response('{}', { status: 404 });
    round += 1;
    const data = round === 1
      ? [{ url: 'https://cdn.minimax.cn/ok.jpg' }, { error: { code: '1027', message: 'content safety' } }]
      : [{ error: { code: '1027', message: 'content safety' } }];
    return new Response(JSON.stringify({ data, request_id: `req_${round}` }), { status: 200 });
  });
  t.after(stub.restore);

  const host = await setupHost(t);
  const tool = host.tools.get('mycreator_image');
  const partial = await tool.execute({ model: 'MiniMax-H3-Image', prompt: '猫', save: false }, {});
  assert.equal(partial.task.status, 'succeeded');
  assert.equal(partial.task.artifacts.length, 1);
  assert.match(JSON.stringify(partial.task.warnings || []), /1027/);

  const failed = await tool.execute({ model: 'MiniMax-H3-Image', prompt: '猫', save: false }, {});
  assert.match(failed.error || '', /1027|content safety/);
});

test('H3 video creates and queries through the V2 endpoints', async (t) => {
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v2/video_generation')) {
      return new Response(JSON.stringify({ task_id: 'h3_vid_1' }), { status: 200 });
    }
    if (call.url.includes('/v2/query/video_generation/h3_vid_1')) {
      return new Response(JSON.stringify({
        task: {
          id: 'h3_vid_1',
          model: 'MiniMax-H3',
          status: 'succeeded',
          content: { url: 'https://cdn.minimax.cn/h3.mp4' },
          resolution: '768P',
          duration: 5,
          ratio: '16:9',
        },
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const host = await setupHost(t, { pollIntervalMs: 500 });
  const res = await host.tools.get('mycreator_video').execute({
    model: 'MiniMax-H3',
    prompt: '镜头推近',
    duration: 5,
    resolution: '768P',
    first_frame: 'https://example.com/first.png',
    last_frame: 'https://example.com/last.png',
    wait_seconds: 2,
  }, {});

  const create = stub.calls.find((call) => call.url.endsWith('/v2/video_generation'));
  assert.ok(create, 'must call /v2/video_generation');
  assert.deepEqual(create.body.content, [
    { type: 'text', text: '镜头推近' },
    { type: 'image_url', image_url: { url: 'https://example.com/first.png' }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: 'https://example.com/last.png' }, role: 'last_frame' },
  ]);
  assert.equal(create.body.resolution, '768P');
  assert.equal(create.body.duration, 5);
  assert.equal(create.body.ratio, 'adaptive');
  assert.equal(res.task.status, 'succeeded');
  assert.equal(res.task.artifacts[0].url, 'https://cdn.minimax.cn/h3.mp4');
});

test('Host exports Schemastery Config and fails loudly on invalid config', async (t) => {
  const { mod } = await setupHost(t);
  assert.ok(mod.Config, 'Config schema must be exported');
  assert.deepEqual(mod.inject, ['tools']);

  await assert.rejects(
    () => mod.apply({ tools: { register: () => () => {} }, effect: () => {} }, { baseUrl: 'ftp://invalid.test' }),
    /http or https/,
  );
  await assert.rejects(
    () => mod.apply({ tools: { register: () => () => {} }, effect: () => {} }, { pollIntervalMs: 100 }),
    /pollIntervalMs/,
  );
});

test('MiniMax driver executes image_generation and video_generation + query/files retrieve', async (t) => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    if (String(url).endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({
        id: 'img_req_1',
        data: { image_urls: ['https://cdn.minimaxi.com/out1.jpg'] },
        base_resp: { status_code: 0, status_msg: 'success' },
      }), { status: 200 });
    }
    if (String(url).endsWith('/v1/video_generation')) {
      return new Response(JSON.stringify({
        task_id: 'mm_vid_999',
        base_resp: { status_code: 0, status_msg: 'success' },
      }), { status: 200 });
    }
    if (String(url).includes('/v1/query/video_generation')) {
      return new Response(JSON.stringify({
        task_id: 'mm_vid_999',
        status: 'Success',
        file_id: 'file_777',
        base_resp: { status_code: 0, status_msg: 'success' },
      }), { status: 200 });
    }
    if (String(url).includes('/v1/files/retrieve')) {
      return new Response(JSON.stringify({
        file: { file_id: 'file_777', download_url: 'https://cdn.minimaxi.com/video.mp4' },
        base_resp: { status_code: 0, status_msg: 'success' },
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const host = await setupHost(t);
  const imgTool = host.tools.get('mycreator_image');
  const imgRes = await imgTool.execute({ prompt: '赛博朋克城市', save: false }, {});
  assert.equal(imgRes.task.status, 'succeeded');
  assert.equal(imgRes.task.artifacts[0].url, 'https://cdn.minimaxi.com/out1.jpg');

  const vidTool = host.tools.get('mycreator_video');
  const vidRes = await vidTool.execute({ prompt: '镜头推近', wait_seconds: 0 }, {});
  assert.equal(vidRes.task.id, 'mm_vid_999');
  assert.equal(vidRes.task.status, 'queued');

  const taskTool = host.tools.get('mycreator_task');
  const polled = await taskTool.execute({ action: 'status', task_id: 'mm_vid_999', wait_seconds: 0 }, {});
  assert.equal(polled.task.status, 'succeeded');
  assert.equal(polled.task.artifacts[0].url, 'https://cdn.minimaxi.com/video.mp4');
});

test('Host activates cleanly in minimal CLI profile without connection/webServer/skills', async (t) => {
  const host = await setupHost(t, {}, { delayedConnection: true });
  assert.equal(host.routes.size, 0);
  assert.ok(host.tools.has('mycreator_open'));
  assert.ok(host.tools.has('mycreator_image'));
  assert.ok(host.tools.has('mycreator_video'));
  assert.ok(host.tools.has('mycreator_task'));
  assert.ok(host.tools.has('mycreator_project'));
});

test('Runtime state lives in stateDir (not package root) and secrets are never leaked', async (t) => {
  const host = await setupHost(t);
  const pkgRootState = new URL('../.mote-state.json', import.meta.url).pathname;
  assert.equal(existsSync(pkgRootState), false);

  const stateRes = await host.callApi('state');
  assert.equal(stateRes.data.ok, true);
  assert.equal(stateRes.data.canEditConfig, false);
  assert.equal(JSON.stringify(stateRes.data).includes('secret-test-key'), false);

  const saved = await host.callApi('config', {
    patch: {
      channels: [{ id: 'minimax', name: 'MiniMax Renamed', driver: 'minimax', baseUrl: 'https://api.minimaxi.com', apiKey: '' }],
    },
  });
  assert.equal(saved.data.ok, true);
  assert.equal(saved.data.channels[0].configured, true);
  assert.equal(JSON.stringify(saved.data).includes('secret-test-key'), false);
  assert.equal(existsSync(join(host.stateDir, 'state.json')), true);
});

test('mycreator_open reports clientReady: false when headless and succeeds when heartbeat is live', async (t) => {
  const host = await setupHost(t);
  const openTool = host.tools.get('mycreator_open');
  const closeTool = host.tools.get('mycreator_close');

  const headlessRes = await openTool.execute({ mode: 'game' }, {});
  assert.equal(headlessRes.ok, false);
  assert.equal(headlessRes.clientReady, false);
  assert.equal(headlessRes.code, 'CLIENT_NOT_CONNECTED');

  await host.callApi('heartbeat', {
    clientId: 'browser-1',
    mainSlotReady: true,
    layoutAvailable: true,
    activePanelId: null,
    activeMode: 'image',
  });

  const gamePath = join(host.stateDir, 'game');
  const liveRes = await openTool.execute({ mode: 'novel', workspace: gamePath }, {});
  assert.equal(liveRes.ok, true);
  assert.equal(liveRes.clientReady, true);
  assert.equal(liveRes.mode, 'novel');
  assert.equal(liveRes.seq, 1);
  assert.equal((await host.callApi('state')).data.uiCommand.workspace, undefined, '旧小说目录不得随打开指令发给客户端');

  const closeRes = await closeTool.execute({}, {});
  assert.equal(closeRes.ok, true);
  assert.equal(closeRes.seq, 2);

  const game = await openTool.execute({ mode: 'game', workspace: gamePath }, {});
  assert.equal(game.ok, true);
  assert.equal((await host.callApi('state')).data.uiCommand.workspace, gamePath);
});

test('mycreator_open 接受 inspiration 模式并回报活动模式', async (t) => {
  const host = await setupHost(t);
  await host.callApi('heartbeat', {
    clientId: 'browser-inspiration',
    mainSlotReady: true,
    layoutAvailable: true,
    activePanelId: null,
    activeMode: 'image',
  });
  const openTool = host.tools.get('mycreator_open');
  const res = await openTool.execute({ mode: 'inspiration' }, {});
  assert.equal(res.ok, true);
  assert.equal(res.clientReady, true);
  assert.equal(res.mode, 'inspiration');
});

test('T26 mycreator_close 返回模式、工作区与会话；无客户端时如实失败', async (t) => {
  const host = await setupHost(t);
  const closeTool = host.tools.get('mycreator_close');
  const headless = await closeTool.execute({}, {});
  assert.equal(headless.ok, false);
  assert.equal(headless.clientReady, false);
  assert.equal(headless.mode, undefined);

  await host.callApi('heartbeat', {
    clientId: 'browser-close',
    mainSlotReady: true,
    layoutAvailable: true,
    activePanelId: 'mycreator',
    activeMode: 'game',
    activeWorkspace: '/tmp/game-handoff',
    sessionId: 'session-game',
  });
  const closed = await closeTool.execute({}, {});
  assert.equal(closed.ok, true);
  assert.equal(closed.clientReady, true);
  assert.equal(closed.mode, 'game');
  assert.equal(closed.workspace, '/tmp/game-handoff');
  assert.equal(closed.sessionId, 'session-game');
});

test('A1 repro: 确定性生成失败不得标记为 submissionUnknown', async (t) => {
  const host = await setupHost(t);
  const { data } = await host.callApi('generate', { submissionId: 'missing-submission' });
  assert.equal(data.ok, false);
  assert.equal(data.error.submissionUnknown, false, '确定性失败必须可重试，不得标成待核实（A1）');
});

/* ===== 阶段 3.11 异步可靠性测试 T7–T10 ===== */

test('T7 生成失败归类：确定性失败可重试，网络中断标待核实', async (t) => {
  const host = await setupHost(t);
  const deterministic = await host.callApi('generate', { submissionId: 'missing-submission' });
  assert.equal(deterministic.data.ok, false);
  assert.equal(deterministic.data.error.submissionUnknown, false, '确定性失败必须可重试');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  t.after(() => { globalThis.fetch = originalFetch; });

  const snapshot = { kind: 'image', channelId: 'minimax', model: 'image-01', prompt: '测试提示词', params: {}, references: [] };
  const prepared = await host.callApi('prepare', { submissionId: 'sub_t7', snapshot });
  assert.equal(prepared.data.ok, true);
  const unknown = await host.callApi('generate', { submissionId: 'sub_t7' });
  assert.equal(unknown.data.ok, false);
  assert.equal(unknown.data.error.submissionUnknown, true, '已发出但无法确认受理时必须标待核实');
});

test('T8 视频任务版本判定：登记 Hailuo 后只打 V1', async (t) => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).endsWith('/v1/video_generation')) {
      return new Response(JSON.stringify({ task_id: 'vid_v1', base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (String(url).includes('/v1/query/video_generation')) {
      return new Response(JSON.stringify({ task_id: 'vid_v1', status: 'Processing', base_resp: { status_code: 0 } }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const host = await setupHost(t);
  const created = await host.tools.get('mycreator_video').execute({ prompt: '镜头', model: 'MiniMax-Hailuo-2.3', wait_seconds: 0 }, {});
  assert.equal(created.task.id, 'vid_v1');

  const taskTool = host.tools.get('mycreator_task');
  await taskTool.execute({ action: 'status', task_id: 'vid_v1', wait_seconds: 0 }, {});
  await taskTool.execute({ action: 'status', task_id: 'vid_v1', wait_seconds: 0 }, {});

  assert.equal(urls.filter((u) => u.includes('/v2/query/video_generation')).length, 0, '登记为 Hailuo 的任务不得再请求 V2');
  assert.ok(urls.filter((u) => u.includes('/v1/query/video_generation')).length >= 2);
});

test('T9 V2 查询校验 base_resp：业务错误映射为 failed', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/v2/video_generation')) {
      return new Response(JSON.stringify({ task_id: 'vid_h3', base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (String(url).includes('/v2/query/video_generation')) {
      return new Response(JSON.stringify({ base_resp: { status_code: 1002, status_msg: 'rate limited' } }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const host = await setupHost(t);
  const created = await host.tools.get('mycreator_video').execute({ prompt: '镜头', model: 'MiniMax-H3', wait_seconds: 0 }, {});
  assert.equal(created.task.id, 'vid_h3');

  const polled = await host.tools.get('mycreator_task').execute({ action: 'status', task_id: 'vid_h3', wait_seconds: 0 }, {});
  assert.equal(polled.task.status, 'failed', '上游业务错误不得停留在 queued');
  assert.match(polled.task.error.message, /rate limited/);
});

test('T10 查询异常可见：上游 5xx 时带回 queryError', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/v1/video_generation')) {
      return new Response(JSON.stringify({ task_id: 'vid_err', base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (String(url).includes('/v1/query/video_generation')) {
      return new Response('upstream exploded', { status: 500 });
    }
    return new Response('{}', { status: 404 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const host = await setupHost(t, { pollIntervalMs: 500 });
  const res = await host.tools.get('mycreator_video').execute({ prompt: '镜头', model: 'MiniMax-Hailuo-2.3', wait_seconds: 2 }, {});
  assert.equal(res.task.status, 'queued');
  assert.ok(res.task.queryError, '查询失败必须带回可读原因');
  assert.match(String(res.task.queryError.message), /500|upstream|HTTP/i);
});

test('mycreator_task polling aborts immediately on exec.signal', async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ task_id: 'tsk_1', status: 'Processing', base_resp: { status_code: 0 } }), { status: 200 });
  t.after(() => { globalThis.fetch = originalFetch; });

  const host = await setupHost(t, { pollIntervalMs: 5000 });
  const taskTool = host.tools.get('mycreator_task');
  const ac = new AbortController();
  setTimeout(() => ac.abort(new Error('user cancelled')), 40);

  const res = await taskTool.execute({ action: 'status', task_id: 'tsk_1', wait_seconds: 30 }, { signal: ac.signal });
  assert.ok(res.cancelled || res.error, 'aborted polling must exit promptly');
});

test('Asset route rejects path traversal and disabled remote proxy', async (t) => {
  const host = await setupHost(t);
  await mkdir(host.outputDir, { recursive: true });
  await writeFile(join(host.outputDir, 'ok.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  await writeFile(join(host.stateDir, 'secret.txt'), 'sensitive');

  const assetRoute = host.routes.get('/api/mycreator/asset');
  const okRes = await assetRoute.fetch(new Request('http://127.0.0.1/api/mycreator/asset?path=ok.png'));
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get('content-type'), 'image/png');

  const travRes = await assetRoute.fetch(new Request('http://127.0.0.1/api/mycreator/asset?path=../secret.txt'));
  assert.equal(travRes.status, 403);

  const ssrfRes = await assetRoute.fetch(new Request('http://127.0.0.1/api/mycreator/asset?url=https://example.com/a.png'));
  assert.equal(ssrfRes.status, 403);
});

test('Workspace scan stays non-destructive on empty dirs and scaffolds/builds games + zip safely', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-ws-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const host = await setupHost(t, {}, { workspaceDir: ws });

  const projectTool = host.tools.get('mycreator_project');
  assert.deepEqual(projectTool.parameters.properties.mode.enum, ['game']);
  const emptyScan = await projectTool.execute({ action: 'scan', mode: 'game' }, {});
  assert.equal(emptyScan.ok, true);
  assert.equal(emptyScan.empty, true);

  const missingScan = await host.callApi('workspace_scan', { workspace: join(ws, 'nope'), mode: 'game' });
  assert.equal(missingScan.data.ok, true);
  assert.equal(missingScan.data.exists, false);
  assert.equal(missingScan.data.reason, 'missing');

  for (const action of ['scan', 'scaffold']) {
    const args = { mode: 'novel', workspace: ws };
    await assert.rejects(async () => projectTool.execute({ action, ...args }, {}), { code: 'INVALID_ARGS' });
    assert.equal((await host.callApi(`workspace_${action}`, args)).data.ok, false);
  }
  assert.deepEqual(await readdir(ws), [], '旧小说入口不得向裸目录写入骨架');

  const scaffoldRes = await projectTool.execute({ action: 'scaffold', mode: 'game', project: 'demo-game', template: 'collector' }, {});
  assert.equal(scaffoldRes.ok, true);
  assert.equal(existsSync(join(ws, 'demo-game', 'game.json')), true);
  assert.equal(existsSync(join(ws, 'demo-game', 'build', 'index.html')), true);

  const path = 'demo-game/notes.md';
  const content = '游戏工作区仍可写入。';
  assert.equal((await host.callApi('workspace_write', { workspace: ws, path, content })).data.ok, true);
  assert.equal((await host.callApi('workspace_read', { workspace: ws, path })).data.content, content);
  const traversalRes = await host.callApi('workspace_read', { workspace: ws, path: '../etc/passwd' });
  assert.equal(traversalRes.data.ok, false);

  const zipRes = await host.callApi('game_export_zip', { workspace: ws, project: 'demo-game' });
  assert.equal(zipRes.data.ok, true);
  assert.ok(zipRes.data.bytes > 100);
  const zipBuf = Buffer.from(zipRes.data.zipBase64, 'base64');
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50, 'exported ZIP must have valid PK header');
});

test('小说通过 DSH exact Fetch 访问，未获授权或未确认不创建，同一请求不重复注册', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-auth-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const path = await realpath(ws);
  const input = { novelId: 'auth-book', title: '潮声', path, confirm: true };
  const spaces = new Map();
  const spaceEnvs = new Map();
  const creates = [];
  const standaloneRoutes = [];
  const services = {
    webServer: { register(route) { standaloneRoutes.push(route.path); return () => {}; } },
    workspaceRegistry: {
      get: (id) => spaces.get(id),
      environments: {
        mainDirectory: (envId) => spaceEnvs.get(envId)?.resources[0]?.path,
        get: (envId) => spaceEnvs.get(envId),
      },
      async resolveByPath(path) { return [...spaces.values()].find((space) => spaceEnvs.get(space.defaultEnvironmentId)?.resources[0]?.path === path); },
      async delete(id) {
        const space = spaces.get(id);
        if (!space) return false;
        spaces.delete(id);
        spaceEnvs.delete(space.defaultEnvironmentId);
        return true;
      },
    },
    workspaceController: {
      async create(request) {
        creates.push(request);
        const id = `space-${creates.length}`;
        const defaultEnvironmentId = `env-${id}`;
        spaces.set(id, { id, defaultEnvironmentId, title: id, sessionIds: [] });
        spaceEnvs.set(defaultEnvironmentId, { resources: [{ kind: 'dir', path: request.path }] });
        return { created: true, workspace: { workspaceId: id, defaultEnvironmentId, path: request.path } };
      },
    },
  };
  const host = await setupHost(t, {}, { services });
  assert.ok(host.routes.get('/api/mycreator')?.methods.includes('POST'));
  assert.deepEqual(standaloneRoutes, ['/mycreator/status'], '作品接口不能绕开 DSH 传输授权');
  const stateEntriesBefore = (await readdir(host.stateDir, { recursive: true })).sort();
  const unauthenticated = await host.fetchExact(apiRequest('novel_library_create', input), null);
  assert.equal(unauthenticated.status, 401);
  const nonOwner = await host.fetchExact(apiRequest('novel_library_create', input), { kind: 'other' });
  assert.equal(nonOwner.status, 403);

  const noController = await setupHost(t, {}, { services: { workspaceRegistry: services.workspaceRegistry } });
  const missing = await noController.callApi('novel_library_create', input);
  assert.equal(missing.data.ok, false);
  assert.equal(missing.data.error.code, 'novel_workspace_unavailable');
  assert.deepEqual((await noController.callApi('novel_library_list')).data.works, []);

  for (const [patch, code] of [
    [{ confirm: false }, 'novel_create_confirmation_required'],
    [{ novelId: '../unsafe' }, 'novel_create_invalid'],
    [{ title: ' ' }, 'novel_create_invalid'],
    [{ path: 'relative/directory' }, 'novel_create_invalid'],
    [{ path: undefined, workspace: ws }, 'novel_create_invalid'],
  ]) {
    const invalid = await host.callApi('novel_library_create', { ...input, ...patch });
    assert.equal(invalid.data.ok, false);
    assert.equal(invalid.data.error.code, code);
  }
  assert.deepEqual(creates, []);
  assert.deepEqual(await readdir(ws), []);
  assert.deepEqual((await host.callApi('novel_library_list')).data.works, []);
  assert.deepEqual((await readdir(host.stateDir, { recursive: true })).sort(), stateEntriesBefore, '无效请求不得落盘登记意图');

  const [first, replay] = await Promise.all([
    host.callApi('novel_library_create', input), host.callApi('novel_library_create', input),
  ]);
  assert.equal(first.data.ok, true, JSON.stringify(first.data.error));
  assert.equal(replay.data.ok, true, JSON.stringify(replay.data.error));
  assert.deepEqual(replay.data.work, first.data.work);
  assert.deepEqual(creates, [{ path }]);
  assert.deepEqual((await host.callApi('novel_library_list')).data.works, [first.data.work]);
  const statePath = join(ws, '追踪', 'state.json');
  const initialState = await readFile(statePath, 'utf8');
  for (const [action, args] of [
    ['novel_library_list', {}],
    ['novel_library_read', {}],
    ['novel_library_cover', {}],
    ['novel_library_delete', { confirm: true }],
    ['novel_file_read', { path: '追踪/state.json' }],
    ['novel_file_write', { path: '设定/未经授权.md', content: '不应写入' }],
  ]) {
    const request = apiRequest(action, { novelId: input.novelId, ...args });
    const denied = await host.fetchExact(request, { kind: 'other' });
    assert.equal(denied.status, 403, action);
  }
  assert.equal(existsSync(join(ws, '设定', '未经授权.md')), false);
  assert.equal(await readFile(statePath, 'utf8'), initialState);

  // 移除作品：必须显式确认；只取消登记，不删除目录、空间或文件。
  const noConfirm = await host.callApi('novel_library_delete', { novelId: input.novelId });
  assert.equal(noConfirm.data.ok, false);
  assert.equal(noConfirm.data.error.code, 'novel_delete_confirmation_required');
  assert.equal((await host.callApi('novel_library_list')).data.works.length, 1);
  const removed = await host.callApi('novel_library_delete', { novelId: input.novelId, confirm: true });
  assert.equal(removed.data.ok, true, JSON.stringify(removed.data.error));
  assert.deepEqual((await host.callApi('novel_library_list')).data.works, []);
  assert.equal(await readFile(statePath, 'utf8'), initialState, '移除登记不得修改作品文件');
  assert.ok(spaces.size >= 1, '移除登记不得移除 DSH 空间');
  const again = await host.callApi('novel_library_delete', { novelId: input.novelId, confirm: true });
  assert.equal(again.data.ok, false);
  assert.equal(again.data.error.code, 'novel_not_found');
});

test('目录选择路由透传 request.signal，小说预检/未完成接口鉴权与数据契约正确', async (t) => {
  const ws = await mkdtemp(join(tmpdir(), 'mc-novel-dir-api-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const bookPath = join(ws, 'stuck-book');
  await mkdir(bookPath);
  const spaces = new Map();
  const spaceEnvs = new Map();
  let failCreateOnce = true;
  const seen = {};
  const services = {
    workspaceRegistry: {
      get: (id) => spaces.get(id),
      environments: {
        mainDirectory: (envId) => spaceEnvs.get(envId)?.resources[0]?.path,
        get: (envId) => spaceEnvs.get(envId),
      },
      async resolveByPath(path) { return [...spaces.values()].find((s) => spaceEnvs.get(s.defaultEnvironmentId)?.resources[0]?.path === path); },
      async delete(id) {
        const s = spaces.get(id);
        if (!s) return false;
        spaces.delete(id);
        spaceEnvs.delete(s.defaultEnvironmentId);
        return true;
      },
    },
    workspaceController: {
      async create({ path }) {
        if (failCreateOnce) { failCreateOnce = false; throw new Error('simulated controller failure'); }
        const id = `space-${spaces.size + 1}`;
        spaces.set(id, { id, defaultEnvironmentId: `env-${id}`, title: id, sessionIds: [] });
        spaceEnvs.set(`env-${id}`, { resources: [{ kind: 'dir', path }] });
        return { created: true, workspace: { workspaceId: id, path } };
      },
    },
    directoryPicker: {
      capability: () => ({
        kind: 'browse',
        list: async (path, signal) => {
          seen.list = signal;
          if (path === '/wait-abort') return new Promise((resolve) => {
            if (signal.aborted) { resolve({ aborted: true }); return; }
            signal.addEventListener('abort', () => resolve({ aborted: true }), { once: true });
          });
          return { path: path || '/tmp', home: '/tmp', crumbs: [], entries: [], truncated: false };
        },
        createDirectory: async (p, name) => `${p}/${name}`,
      }),
    },
  };
  const host = await setupHost(t, {}, { services });
  const nativeHost = await setupHost(t, {}, {
    services: {
      ...services,
      directoryPicker: {
        capability: () => ({
          kind: 'native',
          pick: (signal) => { seen.pick = signal; return new Promise((resolve) => { if (signal.aborted) { resolve(null); return; } signal.addEventListener('abort', () => resolve(null), { once: true }); }); },
        }),
      },
    },
  });

  const listAc = new AbortController();
  const listReq = apiRequest('list_output_directory', { path: '/wait-abort' }, { signal: listAc.signal });
  const listDone = host.fetchExact(listReq);
  listAc.abort();
  assert.deepEqual(await (await listDone).json(), { ok: true, aborted: true });
  assert.equal(seen.list, listReq.signal, 'list_output_directory 把同一个 request.signal 交给 capability.list');

  const pickAc = new AbortController();
  const pickReq = apiRequest('pick_output_directory', {}, { signal: pickAc.signal });
  const pickDone = nativeHost.fetchExact(pickReq);
  pickAc.abort();
  assert.deepEqual(await (await pickDone).json(), { ok: true, kind: 'native', path: '', cancelled: true });
  assert.equal(seen.pick, pickReq.signal, 'pick_output_directory 把同一个 request.signal 交给 capability.pick');

  for (const [action, payload] of [
    ['novel_library_pending', {}],
    ['novel_library_validate_directory', { path: bookPath }],
    ['novel_library_discard_pending', { novelId: 'x', confirm: true }],
  ]) {
    assert.equal((await host.fetchExact(apiRequest(action, payload), null)).status, 401, `${action} 未认证 401`);
    assert.equal((await host.fetchExact(apiRequest(action, payload), { kind: 'other' })).status, 403, `${action} 非 owner 403`);
  }

  const failed = await host.callApi('novel_library_create', { novelId: 'stuck-route', title: '路由卡死书', path: bookPath, confirm: true });
  assert.equal(failed.data.ok, false);
  assert.equal(failed.data.error.code, 'novel_workspace_create_failed');

  const overlap = await host.callApi('novel_library_create', { novelId: 'stuck-route-2', title: '另一本', path: bookPath, confirm: true });
  assert.equal(overlap.data.ok, false);
  assert.equal(overlap.data.error.code, 'novel_directory_overlap');
  assert.deepEqual(overlap.data.error.details, { conflictKind: 'pending', pendingNovelId: 'stuck-route' });

  const pre = await host.callApi('novel_library_validate_directory', { path: bookPath });
  assert.equal(pre.data.ok, true);
  assert.equal(pre.data.valid, false);
  assert.equal(pre.data.conflictKind, 'pending');

  const pendList = await host.callApi('novel_library_pending');
  assert.equal(pendList.data.ok, true);
  assert.equal(pendList.data.pending.length, 1);
  assert.equal(pendList.data.pending[0].novelId, 'stuck-route');

  const noConfirm = await host.callApi('novel_library_discard_pending', { novelId: 'stuck-route' });
  assert.equal(noConfirm.data.ok, false);
  assert.equal(noConfirm.data.error.code, 'novel_delete_confirmation_required');

  const discarded = await host.callApi('novel_library_discard_pending', { novelId: 'stuck-route', confirm: true });
  assert.equal(discarded.data.ok, true);
  assert.equal(discarded.data.novelId, 'stuck-route');
  assert.deepEqual((await host.callApi('novel_library_pending')).data.pending, []);
  const preAfter = await host.callApi('novel_library_validate_directory', { path: bookPath });
  assert.deepEqual(preAfter.data, { ok: true, valid: true, canonicalPath: await realpath(bookPath) });
});

test('Scoped novel outline guard only blocks brand-new chapters without usable outline', async (t) => {
  const novelWs = await mkdtemp(join(tmpdir(), 'mc-novel-'));
  const gameWs = await mkdtemp(join(tmpdir(), 'mc-game-'));
  t.after(() => Promise.all([
    rm(novelWs, { recursive: true, force: true }),
    rm(gameWs, { recursive: true, force: true }),
  ]));

  await mkdir(join(novelWs, '大纲'));
  await writeFile(join(novelWs, '大纲', '细纲_第002章.md'), '# 第2章\n待写', 'utf8');

  const guardUrl = pathToFileURL(new URL('../src/host/hooks/outline-guard.ts', import.meta.url).pathname).href;
  const { decideOutlineGuard } = await import(guardUrl);

  const denied = decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第002章.md' }, cwd: novelWs });
  assert.equal(denied.kind, 'deny');

  const allowedGame = decideOutlineGuard({ toolName: 'write', args: { file_path: '正文/第002章.md' }, cwd: gameWs });
  assert.equal(allowedGame.kind, 'allow');
});


test('本地产物目录命令按平台生成且不经过 shell', async () => {
  const { directoryOpenCommand } = await import(pathToFileURL(new URL('../src/host/media/artifacts.ts', import.meta.url).pathname).href);
  assert.deepEqual(directoryOpenCommand('/tmp/output', 'darwin'), { command: 'open', args: ['/tmp/output'] });
  assert.deepEqual(directoryOpenCommand('C:\\output', 'win32'), { command: 'explorer', args: ['C:\\output'] });
  assert.deepEqual(directoryOpenCommand('/tmp/output', 'linux'), { command: 'xdg-open', args: ['/tmp/output'] });
});

test('游戏创建可按产物索引下载并导入媒体到项目 assets', async (t) => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({
        id: 'img_import', data: { image_urls: ['https://cdn.minimaxi.com/import.png'] }, base_resp: { status_code: 0 },
      }), { status: 200 });
    }
    if (call.url === 'https://cdn.minimaxi.com/import.png') return new Response(png, { status: 200 });
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const ws = await mkdtemp(join(tmpdir(), 'mc-game-import-'));
  t.after(() => rm(ws, { recursive: true, force: true }));
  const host = await setupHost(t, {}, { workspaceDir: ws });
  const snapshot = { kind: 'image', channelId: 'minimax', model: 'image-01', prompt: '主角', params: {}, references: [] };
  await host.callApi('prepare', { submissionId: 'sub_game_asset', snapshot });
  const generated = await host.callApi('generate', { submissionId: 'sub_game_asset' });
  assert.equal(generated.data.ok, true);
  await host.callApi('workspace_scaffold', { workspace: ws, mode: 'game', name: 'asset-game', template: 'collector' });

  const imported = await host.callApi('game_import_assets', {
    workspace: ws,
    project: 'asset-game',
    assets: [{ submissionId: 'sub_game_asset', artifactIndex: 0, kind: 'image' }],
  });
  assert.equal(imported.data.ok, true);
  assert.equal(imported.data.assets.length, 1);
  assert.match(imported.data.assets[0].path, /^asset-game\/assets\/sub_game_asset-0\.jpg$/);
  assert.equal(existsSync(join(ws, 'asset-game', 'assets', 'sub_game_asset-0.jpg')), true);
});


test('revealDirectory 实际启动平台打开命令并传入保存目录', async (t) => {
  if (process.platform === 'win32') {
    t.skip('当前 Unix 测试环境不模拟 explorer');
    return;
  }
  const binDir = await mkdtemp(join(tmpdir(), 'mc-open-command-'));
  const logFile = join(binDir, 'opened-path.txt');
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const executable = join(binDir, command);
  await writeFile(executable, '#!/bin/sh\nprintf \'%s\' "$1" > "$MC_REVEAL_TEST_LOG"\n', 'utf8');
  await chmod(executable, 0o755);
  const previousPath = process.env.PATH;
  const previousLog = process.env.MC_REVEAL_TEST_LOG;
  process.env.PATH = `${binDir}:${previousPath || ''}`;
  process.env.MC_REVEAL_TEST_LOG = logFile;
  t.after(async () => {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    if (previousLog === undefined) delete process.env.MC_REVEAL_TEST_LOG;
    else process.env.MC_REVEAL_TEST_LOG = previousLog;
    await rm(binDir, { recursive: true, force: true });
  });

  const { revealDirectory } = await import(pathToFileURL(new URL('../src/host/media/artifacts.ts', import.meta.url).pathname).href);
  await revealDirectory('/tmp/mycreator saved works');
  assert.equal(await readFile(logFile, 'utf8'), '/tmp/mycreator saved works');
});


test('儿童游戏 CSV 完整转换为 1000 条确定性 JSON 模板', async () => {
  const { convertTemplates, parseCsv } = await import(pathToFileURL(new URL('../scripts/convert-game-templates.mjs', import.meta.url).pathname).href);
  assert.deepEqual(parseCsv('名称,提示词\r\n"带,逗号","第一行\r\n第二行"\r\n'), [
    ['名称', '提示词'],
    ['带,逗号', '第一行\r\n第二行'],
  ]);

  const csv = await readFile(new URL('../../docs/kids-game-prompts/儿童卡通经典小游戏提示词样例.csv', import.meta.url), 'utf8');
  const converted = convertTemplates(csv);
  const disk = JSON.parse(await readFile(new URL('../src/client/features/game/game-templates.json', import.meta.url), 'utf8'));
  assert.deepEqual(disk, converted, 'JSON 必须与 CSV 转换结果完全一致');
  assert.equal(converted.templates.length, 1000);
  assert.deepEqual(converted.difficulties.map(({ id, count }) => [id, count]), [
    ['simple', 400],
    ['medium', 301],
    ['complex', 200],
    ['hard', 99],
  ]);
  assert.equal(new Set(converted.templates.map((template) => template.id)).size, 1000);
  assert.equal(new Set(converted.templates.map((template) => template.projectName)).size, 1000);
  for (const template of converted.templates) {
    for (const key of ['title', 'category', 'coreGameplay', 'controls', 'artDirection', 'creationPoint', 'prompt']) {
      assert.equal(typeof template[key], 'string');
      assert.ok(template[key].length > 0, `${template.id} 缺少 ${key}`);
    }
  }
  const watermelon = converted.templates.find((template) => template.title === '合成大西瓜');
  assert.equal(watermelon.id, 'kids-game-702');
  assert.equal(watermelon.difficulty, 'complex');
  assert.match(watermelon.prompt, /相同水果相碰合成更大的水果/);
  assert.equal(converted.templates.at(-1).difficulty, 'hard');
  assert.equal(converted.templates.at(-1).difficultyLabel, '困难');
});


test('目录选择路由使用 DSH native 与 browse directoryPicker 能力', async (t) => {
  const native = await setupHost(t, {}, {
    services: {
      directoryPicker: {
        capability: () => ({ kind: 'native', pick: async () => '/tmp/native-selected' }),
      },
    },
  });
  const picked = await native.callApi('pick_output_directory');
  assert.deepEqual(picked.data, { ok: true, kind: 'native', path: '/tmp/native-selected', cancelled: false });

  const browse = await setupHost(t, {}, {
    services: {
      directoryPicker: {
        capability: () => ({
          kind: 'browse',
          list: async (path) => ({ path: path || '/tmp', home: '/tmp', crumbs: [], entries: [{ name: 'chosen', path: '/tmp/chosen', hidden: false }], truncated: false }),
          createDirectory: async (path, name) => `${path}/${name}`,
        }),
      },
    },
  });
  assert.equal((await browse.callApi('pick_output_directory')).data.kind, 'browse');
  const listing = await browse.callApi('list_output_directory', { path: '/tmp' });
  assert.equal(listing.data.entries[0].path, '/tmp/chosen');
  const created = await browse.callApi('create_output_directory', { path: '/tmp', name: 'new-folder' });
  assert.equal(created.data.path, '/tmp/new-folder');
});

test('下载路由把真实产物写入用户本次选择的目录', async (t) => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({
        id: 'img_selected_dir', data: { image_urls: ['https://cdn.minimaxi.com/selected.png'] }, base_resp: { status_code: 0 },
      }), { status: 200 });
    }
    if (call.url === 'https://cdn.minimaxi.com/selected.png') return new Response(png, { status: 200 });
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const host = await setupHost(t);
  const selectedDir = await mkdtemp(join(tmpdir(), 'mc-selected-output-'));
  t.after(() => rm(selectedDir, { recursive: true, force: true }));
  const snapshot = { kind: 'image', channelId: 'minimax', model: 'image-01', prompt: '保存到所选目录', params: {}, references: [] };
  await host.callApi('prepare', { submissionId: 'sub_selected_dir', snapshot });
  await host.callApi('generate', { submissionId: 'sub_selected_dir' });
  const saved = await host.callApi('download', { submissionId: 'sub_selected_dir', outputDir: selectedDir, reveal: false });
  assert.equal(saved.data.ok, true);
  assert.equal(saved.data.dir, selectedDir);
  assert.equal(saved.data.saved[0].path.startsWith(`${selectedDir}/`), true);
  assert.equal(existsSync(saved.data.saved[0].path), true);
});

test('已有 local_path 的缓存产物也会复制到新的保存目录', async (t) => {
  const sourceDir = await mkdtemp(join(tmpdir(), 'mc-local-source-'));
  const selectedDir = await mkdtemp(join(tmpdir(), 'mc-local-selected-'));
  t.after(() => Promise.all([
    rm(sourceDir, { recursive: true, force: true }),
    rm(selectedDir, { recursive: true, force: true }),
  ]));
  const source = join(sourceDir, 'cached.png');
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await writeFile(source, bytes);
  const { downloadTaskArtifacts } = await import(pathToFileURL(new URL('../src/host/media/artifacts.ts', import.meta.url).pathname).href);
  const result = await downloadTaskArtifacts({
    id: 'cached-task', type: 'image', artifacts: [{ index: 0, kind: 'image', mime_type: 'image/png', local_path: source }],
  }, selectedDir);
  assert.equal(result.saved[0].path, join(selectedDir, 'cached-task-0.png'));
  assert.deepEqual(await readFile(result.saved[0].path), bytes);
});


test('快速生成缺少 llm 服务时降级且不影响既有 Host 工具', async (t) => {
  const host = await setupHost(t);
  const catalog = await host.callApi('llm_models');
  assert.equal(catalog.data.ok, true);
  assert.equal(catalog.data.available, false);
  assert.deepEqual(catalog.data.models, []);
  const generated = await host.callApi('llm_generate', { provider: 'deepseek-official', model: 'deepseek-chat', prompt: '写一句文案' });
  assert.equal(generated.data.ok, false);
  assert.equal(generated.data.error.code, 'llm_unavailable');
  assert.ok(host.tools.has('mycreator_image'));
});

test('文本模型目录优先 DeepSeek 并隔离单 provider 失败，单次生成聚合文本与用量', async (t) => {
  let request;
  const llm = {
    listProviders: () => [
      { id: 'other', name: 'Other' },
      { id: 'broken', name: 'Broken' },
      { id: 'deepseek-official', name: 'DeepSeek API' },
    ],
    listModels: async (provider) => {
      if (provider === 'broken') throw new Error('catalog unavailable');
      return [{ id: provider === 'other' ? 'other-model' : 'deepseek-chat', name: provider === 'other' ? 'Other Model' : 'DeepSeek Chat' }];
    },
    stream: (options) => {
      request = options;
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: '你好' };
        yield { type: 'block-end', index: 0, block: { type: 'text', text: '你好' } };
        yield { type: 'block-end', index: 1, block: { type: 'text', text: '，创作者' } };
        yield { type: 'usage', usage: { inputTokens: 8, outputTokens: 4 } };
        yield { type: 'finish', reason: { kind: 'max-tokens' } };
      })();
    },
  };
  const host = await setupHost(t, {}, { services: { llm } });
  const catalog = await host.callApi('llm_models');
  assert.equal(catalog.data.available, true);
  assert.deepEqual(catalog.data.models.map((model) => model.provider), ['deepseek-official', 'other']);
  assert.equal(catalog.data.errors[0].provider, 'broken');

  const generated = await host.callApi('llm_generate', { provider: 'deepseek-official', model: 'deepseek-chat', prompt: '问候创作者', mode: 'novel' });
  assert.equal(generated.data.ok, true);
  assert.equal(generated.data.result.text, '你好，创作者');
  assert.equal(generated.data.result.truncated, true);
  assert.deepEqual(generated.data.result.usage, { inputTokens: 8, outputTokens: 4 });
  assert.equal(request.provider, 'deepseek-official');
  assert.equal(request.model, 'deepseek-chat');
  assert.match(request.system, /novel/);
  assert.equal(request.messages[0].id, undefined);
  assert.equal(request.messages[0].source, undefined);
  assert.equal(request.tools, undefined);
  assert.ok(request.signal instanceof AbortSignal);
});

test('快速生成对空响应、错误终态与工具调用请求返回明确失败', async (t) => {
  const cases = [
    { name: 'empty', chunks: [{ type: 'finish', reason: { kind: 'stop' } }], code: 'llm_empty_response' },
    { name: 'error', chunks: [{ type: 'finish', reason: { kind: 'error', failure: { message: 'provider failed', code: 'PROVIDER_ERROR' } } }], code: 'PROVIDER_ERROR' },
    { name: 'tools', chunks: [{ type: 'finish', reason: { kind: 'tool-calls' } }], code: 'llm_tool_calls_unsupported' },
  ];
  for (const item of cases) {
    await t.test(item.name, async (t) => {
      const host = await setupHost(t, {}, { services: { llm: { stream: () => (async function* () { for (const chunk of item.chunks) yield chunk; })() } } });
      const generated = await host.callApi('llm_generate', { provider: 'deepseek-official', model: 'deepseek-chat', prompt: '测试' });
      assert.equal(generated.data.ok, false);
      assert.equal(generated.data.error.code, item.code);
    });
  }
});

test('快速生成把 HTTP 取消信号传到模型流并返回中止错误', async (t) => {
  let markStarted;
  let modelSignal;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const llm = {
    stream: (options) => {
      modelSignal = options.signal;
      return (async function* () {
        markStarted();
        await new Promise((resolve) => {
          if (options.signal.aborted) resolve();
          else options.signal.addEventListener('abort', resolve, { once: true });
        });
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: '请求已取消', code: 'ABORTED' } } };
      })();
    },
  };
  const host = await setupHost(t, {}, { services: { llm } });
  const controller = new AbortController();
  const pending = host.callApi('llm_generate', { provider: 'deepseek-official', model: 'deepseek-chat', prompt: '等待取消' }, { signal: controller.signal });
  await started;
  controller.abort();
  const generated = await pending;
  assert.equal(generated.data.ok, false);
  assert.equal(generated.data.error.code, 'ABORTED');
  assert.equal(modelSignal.aborted, true);
});


test('T37 Host probe 使用存储或临时密钥且只记录已保存密钥的连接验证', async (t) => {
  const { callApi, tools, stateDir } = await setupHost(t);
  const before = (await callApi('state')).data;
  assert.equal(before.channels[0].verified, false);
  const stub = stubMiniMax((call) => {
    if (call.url.includes('/v1/files/list')) {
      return new Response(JSON.stringify({ base_resp: { status_code: 0 }, files: [] }), { status: 200 });
    }
    if (call.url.endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({ data: { image_urls: ['https://cdn.example/probe-cache.png'] } }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const temporary = await callApi('probe', {
    channelId: 'minimax', driver: 'minimax', baseUrl: 'https://api.minimax.io', apiKey: 'temporary-probe-secret',
  });
  assert.equal(temporary.data.ok, true);
  assert.equal(temporary.data.verifiedPersisted, false);
  assert.equal(Object.hasOwn(temporary.data, 'channels'), false);
  assert.equal(stub.calls[0].headers.Authorization, 'Bearer temporary-probe-secret');
  assert.deepEqual((await callApi('state')).data, before);

  const stored = await callApi('probe', { channelId: 'minimax' });
  assert.equal(stored.data.ok, true);
  assert.equal(stored.data.provider, 'minimax');
  assert.equal(stored.data.verifiedPersisted, true);
  assert.equal(stored.data.channels[0].verified, true);
  assert.equal(Object.hasOwn(stored.data, 'url'), false);
  assert.equal(JSON.stringify(stored.data).includes('secret-test-key'), false);
  assert.equal(stub.calls[1].url, 'https://api.minimaxi.com/v1/files/list?purpose=video_generation');
  assert.equal(stub.calls[1].headers.Authorization, 'Bearer secret-test-key');
  const verification = JSON.parse(await readFile(join(stateDir, 'verified.json'), 'utf8'));
  assert.deepEqual(verification.channels, { minimax: true });
  assert.equal(await readFile(join(stateDir, 'state.json'), 'utf8').catch(() => ''), '', 'probe must not write channel config');

  const afterStored = (await callApi('state')).data;
  assert.equal(afterStored.channels[0].verified, true);
  const stripVerified = (state) => ({
    ...state,
    channels: state.channels.map(({ verified, ...rest }) => rest),
  });
  assert.deepEqual(stripVerified(afterStored), stripVerified(before));

  await tools.get('mycreator_image').execute({ prompt: 'stored key remains active', save: false, wait_seconds: 0 }, {});
  const generated = stub.calls.find((call) => call.url.endsWith('/v1/image_generation'));
  assert.equal(generated.headers.Authorization, 'Bearer secret-test-key');
  assert.deepEqual((await callApi('state')).data, afterStored);
});

test('Host 连接验证独立持久化，设置保存保留、渠道删除清理', async (t) => {
  const { callApi, stateDir } = await setupHost(t, {
    channels: [
      { id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimaxi.com', apiKey: 'secret-test-key', enabled: true },
      { id: 'metaso', name: 'Metaso', driver: 'metaso', baseUrl: 'https://metaso.cn', apiKey: 'metaso-secret', enabled: true },
    ],
  });
  const stub = stubMiniMax((call) => {
    if (call.url.includes('/v1/files/list')) {
      return new Response(JSON.stringify({ base_resp: { status_code: 0 }, files: [] }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const probe = await callApi('probe', { channelId: 'minimax' });
  assert.equal(probe.data.verifiedPersisted, true);
  assert.equal((await callApi('state')).data.channels.find((channel) => channel.id === 'metaso').verified, false);

  const saved = await callApi('config', {
    patch: {
      channels: [
        { id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimaxi.com', apiKey: '', enabled: true },
        { id: 'metaso', name: 'Metaso', driver: 'metaso', baseUrl: 'https://metaso.cn', apiKey: '', enabled: true },
      ],
    },
  });
  assert.equal(saved.data.ok, true);
  let state = (await callApi('state')).data;
  assert.equal(state.channels.find((channel) => channel.id === 'minimax').verified, true);
  assert.equal(state.channels.find((channel) => channel.id === 'metaso').verified, false);
  const overlay = JSON.parse(await readFile(join(stateDir, 'state.json'), 'utf8'));
  assert.equal(overlay.channels.every((channel) => !Object.hasOwn(channel, 'verified')), true, 'channel config schema must not gain verified');
  const verification = JSON.parse(await readFile(join(stateDir, 'verified.json'), 'utf8'));
  assert.deepEqual(verification.channels, { minimax: true });

  const removed = await callApi('config', {
    patch: {
      channels: [
        { id: 'metaso', name: 'Metaso', driver: 'metaso', baseUrl: 'https://metaso.cn', apiKey: '', enabled: true },
      ],
    },
  });
  assert.equal(removed.data.ok, true);
  state = (await callApi('state')).data;
  assert.equal(state.channels.some((channel) => channel.id === 'minimax'), false);
  const verificationAfter = JSON.parse(await readFile(join(stateDir, 'verified.json'), 'utf8'));
  assert.deepEqual(verificationAfter.channels, {});
});

test('Host 保存新密钥时可携带已验证状态持久化', async (t) => {
  const { callApi, stateDir } = await setupHost(t, {
    channels: [
      { id: 'custom-test', name: 'Custom', driver: 'kling', baseUrl: 'https://api-beijing.klingai.com', apiKey: '', enabled: true },
    ],
  });
  const saved = await callApi('config', {
    patch: {
      channels: [
        { id: 'custom-test', name: 'Custom', driver: 'kling', baseUrl: 'https://api-beijing.klingai.com', apiKey: 'fresh-key', enabled: true },
      ],
      verifiedChannels: ['custom-test'],
    },
  });
  assert.equal(saved.data.ok, true);
  assert.equal(saved.data.channels[0].configured, true);
  assert.equal(saved.data.channels[0].verified, true);
  const state = (await callApi('state')).data;
  assert.equal(state.channels.find((channel) => channel.id === 'custom-test').verified, true);
  const verification = JSON.parse(await readFile(join(stateDir, 'verified.json'), 'utf8'));
  assert.deepEqual(verification.channels, { 'custom-test': true });
});

test('Host 已验证渠道后续探测失败不撤销验证', async (t) => {
  const { callApi } = await setupHost(t);
  let mode = 'ok';
  const stub = stubMiniMax((call) => {
    if (mode === 'fail') {
      return new Response(JSON.stringify({ base_resp: { status_code: 1004, status_msg: 'auth failed' } }), { status: 401 });
    }
    if (call.url.includes('/v1/files/list')) {
      return new Response(JSON.stringify({ base_resp: { status_code: 0 }, files: [] }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const first = await callApi('probe', { channelId: 'minimax' });
  assert.equal(first.data.verifiedPersisted, true);
  mode = 'fail';
  const failed = await callApi('probe', { channelId: 'minimax' });
  assert.equal(failed.data.ok, false);
  const state = (await callApi('state')).data;
  assert.equal(state.channels[0].verified, true);
});

test('T37 Host probe 将 Request.signal 传到上游', async (t) => {
  const { callApi } = await setupHost(t);
  let rejectUpstream;
  const stub = stubMiniMax(() => new Promise((_, reject) => { rejectUpstream = reject; }));
  t.after(stub.restore);
  const controller = new AbortController();
  const probing = callApi('probe', { channelId: 'minimax' }, { signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(stub.calls.length, 1);
  controller.abort();
  rejectUpstream(new DOMException('The operation was aborted', 'AbortError'));
  const { data } = await probing;
  assert.equal(data.ok, false);
  assert.equal(stub.calls[0].signal.aborted, true);
});

test('Host 已配置预置服务商全部可用并进入模型目录', async (t) => {
  const { callApi, tools } = await setupHost(t, {
    channels: [
      { id: 'minimax', name: 'MiniMax', driver: 'minimax', baseUrl: 'https://api.minimaxi.com', apiKey: 'mini-key', enabled: false },
      { id: 'google', name: 'Google Gemini', driver: 'google', baseUrl: 'https://generativelanguage.googleapis.com', apiKey: 'google-key', enabled: false },
      { id: 'legacy-mote', name: 'Legacy Mote', driver: 'mote', baseUrl: 'http://127.0.0.1:8188', apiKey: 'legacy-key', models: ['legacy-image'], enabled: false },
    ],
  });
  const state = (await callApi('state')).data;
  const byId = Object.fromEntries(state.channels.map((channel) => [channel.id, channel]));
  assert.equal(byId.minimax.enabled, true, 'configured provider preset must stay available');
  assert.equal(byId.minimax.configured, true);
  assert.equal(byId.google.enabled, true, 'configured provider preset must stay available');
  assert.equal(byId['legacy-mote'].enabled, false, 'legacy custom channel keeps its own enabled flag');
  assert.equal(byId['legacy-mote'].configured, true);

  const models = (await callApi('models', { category: 'image' })).data.models;
  const channelIds = new Set(models.map((model) => model.channelId));
  assert.ok(channelIds.has('minimax'));
  assert.ok(channelIds.has('google'));
  assert.equal(channelIds.has('legacy-mote'), false);
  const toolResult = await tools.get('mycreator_models').execute({ category: 'image' }, {});
  assert.ok(toolResult.models.some((model) => model.channelId === 'google'));
  assert.equal(toolResult.channels.find((channel) => channel.id === 'legacy-mote').enabled, false);
});


const SESSION_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const sessionDataUrl = (bytes = SESSION_PNG, mime = 'image/png') => `data:${mime};base64,${bytes.toString('base64')}`;

test('Host media route stages privately, resumes after restart, and passes Tencent only the correct first-frame field', async (t) => {
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/wand/hunyuan-video/generation')) return new Response(JSON.stringify({ task_id: 'hunyuan-media-test' }));
    if (call.url.endsWith('/v1/wand/hunyuan-video/tasks/hunyuan-media-test')) return new Response(JSON.stringify({ task_id: 'hunyuan-media-test', status: 'succeeded', videos: [{ url: 'https://fixtures.example/out.mp4' }] }));
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);
  const channels = [{ id: 'tencent', driver: 'tencent', baseUrl: 'https://tokenhub.tencentmaas.com', enabled: true, apiKey: 'no-real-secret' }];
  const first = await setupHost(t, { channels });
  assert.equal(first.routes.get('/api/mycreator').requestBody, 'buffered');
  const local = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=';
  const leaseId = 'lease-very-long-example-id';
  const stage = await first.callApi('media_stage_reference', { dataUrl: local, leaseId });
  assert.equal(stage.res.headers.get('cache-control'), 'no-store');
  assert.ok(stage.data.assetId);
  const snapshot = { kind: 'video', channelId: 'tencent', model: 'hy-video-v1.5', prompt: 'fixture', params: { resolution: '720p', duration: 5 }, references: [{ type: 'image', role: 'first_frame', stagedId: stage.data.assetId, leaseId }] };
  const submissionId = 'private-reference-integration';
  const prepared = await first.callApi('prepare', { submissionId, snapshot });
  assert.equal(prepared.data.submission.state, 'prepared');
  assert.equal(stub.calls.length, 0);
  await first.callApi('media_discard_reference_lease', { leaseId });
  first.dispose();

  const restarted = await setupHost(t, { channels, stateDir: first.stateDir });
  const draft = await restarted.callApi('submission', { submissionId, includeSnapshot: true });
  assert.deepEqual(draft.data.submission.snapshot.references, [{ type: 'image', role: 'first_frame', sourceSubmissionId: submissionId, referenceIndex: 0 }]);
  const photo = await restarted.callApi('media_submission_reference', { submissionId, referenceIndex: 0 });
  assert.equal(photo.data.dataUrl, local);
  const generated = await restarted.callApi('generate', { submissionId });
  assert.equal(generated.data.submission.state, 'accepted');
  const request = stub.calls.find((item) => item.method === 'POST');
  assert.equal(request.body.image, local);
  assert.equal(Object.hasOwn(request.body, 'image_url'), false);
  assert.equal(Object.hasOwn(request.body, 'aspect_ratio'), false);
  const queried = await restarted.callApi('submission', { submissionId });
  assert.equal(queried.data.submission.task.status, 'succeeded');
  await restarted.callApi('generate', { submissionId });
  assert.equal(stub.calls.filter((item) => item.method === 'POST').length, 1);
});

test('session_prepare_images 将上传图与作品图按角色落盘到工作区 attachments', async (t) => {
  const host = await setupHost(t);
  const workspace = await mkdtemp(join(tmpdir(), 'mc-session-ws-'));
  t.after(() => rm(workspace, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  await mkdir(host.outputDir, { recursive: true });
  const assetName = 'generated-work.png';
  await writeFile(join(host.outputDir, assetName), SESSION_PNG);
  const assetUrl = `/api/mycreator/asset?path=${encodeURIComponent(assetName)}`;

  const { data } = await host.callApi('session_prepare_images', {
    workspace,
    images: [
      { role: 'reference', name: 'upload.png', url: sessionDataUrl() },
      { role: 'reference', name: 'generated.png', url: assetUrl },
      { role: 'first_frame', name: 'first.png', url: sessionDataUrl() },
      { role: 'last_frame', name: 'last.png', url: sessionDataUrl() },
    ],
  });

  assert.equal(data.ok, true);
  assert.equal(data.images.length, 4);
  const expected = [
    { role: 'reference', name: 'upload.png', prefix: 'reference-' },
    { role: 'reference', name: 'generated.png', prefix: 'reference-' },
    { role: 'first_frame', name: 'first.png', prefix: 'first-frame-' },
    { role: 'last_frame', name: 'last.png', prefix: 'last-frame-' },
  ];
  const expectedDir = join(workspace, '.mycreator', 'attachments');
  for (const [index, item] of expected.entries()) {
    const image = data.images[index];
    assert.equal(image.role, item.role);
    assert.equal(image.name, item.name);
    assert.equal(isAbsolute(image.path), true);
    assert.equal(dirname(image.path), expectedDir);
    assert.ok(basename(image.path).startsWith(item.prefix));
    assert.match(basename(image.path), /^[a-z-]+-[0-9a-f-]+\.png$/);
    assert.deepEqual(await readFile(image.path), SESSION_PNG);
  }
});

test('session_prepare_images 无工作区时回退到插件 state 目录', async (t) => {
  const host = await setupHost(t);
  const { data } = await host.callApi('session_prepare_images', {
    images: [{ role: 'reference', name: 'upload.png', url: sessionDataUrl() }],
  });
  assert.equal(data.ok, true);
  assert.equal(data.images.length, 1);
  assert.equal(dirname(data.images[0].path), join(host.stateDir, 'attachments'));
  assert.deepEqual(await readFile(data.images[0].path), SESSION_PNG);
});

test('session_prepare_images 拒绝越界资产、外部地址、非图片与超限上传', async (t) => {
  const host = await setupHost(t);
  const workspace = await mkdtemp(join(tmpdir(), 'mc-session-reject-'));
  t.after(() => rm(workspace, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  await mkdir(host.outputDir, { recursive: true });
  await writeFile(join(host.outputDir, 'ok.png'), SESSION_PNG);
  await writeFile(join(host.stateDir, 'secret.png'), SESSION_PNG);

  const cases = [
    {
      name: 'traversal',
      image: { role: 'reference', url: `/api/mycreator/asset?path=${encodeURIComponent('../secret.png')}` },
      code: 'attachment_invalid_path',
    },
    {
      name: 'external',
      image: { role: 'reference', url: 'https://example.invalid/secret.png' },
      code: 'attachment_unsupported_source',
    },
    {
      name: 'not-image',
      image: { role: 'reference', url: 'data:image/png;base64,aGVsbG8=' },
      code: 'attachment_not_image',
    },
    {
      name: 'bad-role',
      image: { role: 'poster', url: sessionDataUrl() },
      code: 'attachment_invalid',
    },
  ];
  for (const item of cases) {
    const { data } = await host.callApi('session_prepare_images', { workspace, images: [item.image] });
    assert.equal(data.ok, false, item.name);
    assert.equal(data.error.code, item.code, item.name);
  }

  const huge = Buffer.concat([SESSION_PNG, Buffer.alloc(2 * 1024 * 1024)]);
  const tooLarge = await host.callApi('session_prepare_images', {
    workspace,
    images: [{ role: 'reference', url: sessionDataUrl(huge) }],
  });
  assert.equal(tooLarge.data.ok, false);
  assert.equal(tooLarge.data.error.code, 'attachment_too_large');
});

test('session_create 优先绑定已注册工作区并回退 cwd 或默认位置', async (t) => {
  const requests = [];
  const host = await setupHost(t, {}, {
    services: {
      sessionController: {
        create: async (request) => {
          requests.push(request);
          return { sessionId: `session-${requests.length}` };
        },
      },
      workspaceRegistry: {
        resolveByPath: async (path) => {
          if (path === '/tmp/broken-workspace') throw new Error('directory missing');
          if (path === '/tmp/registered') return { id: 'workspace-1', path };
          return undefined;
        },
      },
    },
  });

  const registered = await host.callApi('session_create', { workspace: '/tmp/registered' });
  assert.equal(registered.data.ok, true);
  assert.equal(registered.data.sessionId, 'session-1');
  assert.deepEqual(requests[0], { workspaceId: 'workspace-1' });
  assert.equal(Object.hasOwn(requests[0], 'cwd'), false);

  const broken = await host.callApi('session_create', { workspace: '/tmp/broken-workspace' });
  assert.equal(broken.data.ok, true);
  assert.deepEqual(requests[1], { cwd: '/tmp/broken-workspace' });

  const unowned = await host.callApi('session_create', { workspace: '/tmp/unowned' });
  assert.deepEqual(requests[2], { cwd: '/tmp/unowned' });

  const defaulted = await host.callApi('session_create', {});
  assert.deepEqual(requests[3], {});
  assert.equal(defaulted.data.sessionId, 'session-4');

  for (const request of requests) {
    assert.equal(Object.hasOwn(request, 'sessionId'), false);
    assert.equal(Object.hasOwn(request, 'agentPreset'), false);
  }
});

test('session_create 透传创建失败并在控制器缺失或未返回标识时给出明确错误', async (t) => {
  const failing = await setupHost(t, {}, {
    services: {
      sessionController: {
        create: async () => {
          throw Object.assign(new Error('会话冲突'), { code: 'session/conflict' });
        },
      },
    },
  });
  const failed = await failing.callApi('session_create', {});
  assert.equal(failed.data.ok, false);
  assert.equal(failed.data.error.code, 'session/conflict');
  assert.match(failed.data.error.message, /会话冲突/);

  const empty = await setupHost(t, {}, { services: { sessionController: { create: async () => ({}) } } });
  const missingId = await empty.callApi('session_create', {});
  assert.equal(missingId.data.ok, false);
  assert.equal(missingId.data.error.code, 'session_create_failed');

  const unavailable = await setupHost(t);
  const missing = await unavailable.callApi('session_create', {});
  assert.equal(missing.data.ok, false);
  assert.equal(missing.data.error.code, 'session_controller_unavailable');
});

test('session_prompt 使用客户端 requestId 投递完整文本并返回受理结果', async (t) => {
  const calls = [];
  const stateCalls = [];
  const host = await setupHost(t, {}, {
    services: {
      sessionController: {
        state: async (request, signal) => {
          stateCalls.push({ request, signal });
          return { cursor: 41, active: true, running: false, queue: null, pendingInput: [] };
        },
        prompt: async (request, signal) => {
          calls.push({ request, signal });
          return { accepted: true };
        },
      },
    },
  });

  const { data } = await host.callApi('session_prompt', {
    sessionId: ' session-1 ',
    prompt: '  请继续创作  ',
    requestId: 'client-request-1',
  });
  assert.equal(data.ok, true);
  assert.equal(data.accepted, true);
  assert.equal(data.beforeSeq, 41);
  assert.equal(stateCalls.length, 1);
  assert.deepEqual(stateCalls[0].request, { sessionId: 'session-1' });
  assert.equal(stateCalls[0].signal.aborted, false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].request, {
    requestId: 'client-request-1',
    sessionId: 'session-1',
    mode: 'queue',
    content: [{ type: 'text', text: '  请继续创作  ' }],
  });
  assert.equal(Object.hasOwn(calls[0].request, 'source'), false);
  assert.equal(calls[0].signal.aborted, false);

  const generated = await host.callApi('session_prompt', { sessionId: 'session-2', prompt: 'hello' });
  assert.equal(generated.data.ok, true);
  assert.equal(generated.data.beforeSeq, 41);
  assert.equal(typeof generated.data.requestId, 'string');
  assert.ok(generated.data.requestId.length > 0);
  assert.equal(calls[1].request.requestId, generated.data.requestId);
});

test('session_prompt 将 Request.signal 传到 Session Controller 取消受理', async (t) => {
  let receivedSignal;
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  let followups = 0;
  const host = await setupHost(t, {}, {
    services: {
      sessionController: {
        state: async () => ({ cursor: 5, active: true, running: false, queue: null, pendingInput: [] }),
        prompt: (_request, signal) => {
          receivedSignal = signal;
          started();
          return new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(Object.assign(new Error('请求已取消'), { code: 'ABORTED' })), { once: true });
          });
        },
      },
      agents: { get: () => ({ followup: () => { followups += 1; } }) },
    },
  });
  const controller = new AbortController();
  const pending = host.callApi('session_prompt', { sessionId: 'session-abort', prompt: '等待取消' }, { signal: controller.signal });
  await waiting;
  controller.abort();
  const { data } = await pending;
  assert.equal(data.ok, false);
  assert.equal(data.error.code, 'ABORTED');
  assert.equal(receivedSignal.aborted, true);
  assert.equal(followups, 0, '取消后不得回退重发');
});

test('session_prompt 拒绝空参数，并在控制器失败或缺失时不得回退 Agent', async (t) => {
  let followups = 0;
  const failing = await setupHost(t, {}, {
    services: {
      sessionController: {
        state: async () => ({ cursor: 0, active: true, running: false, queue: null, pendingInput: [] }),
        prompt: async () => {
          throw Object.assign(new Error('目标 Session 不存在'), { code: 'session/not-found' });
        },
      },
      agents: { get: () => ({ followup: () => { followups += 1; } }) },
    },
  });

  const emptyPrompt = await failing.callApi('session_prompt', { sessionId: 'session-1', prompt: '   ' });
  assert.equal(emptyPrompt.res.status, 400);
  assert.equal(emptyPrompt.data.error.message, 'prompt is required');
  const emptySession = await failing.callApi('session_prompt', { sessionId: ' ', prompt: '有效提示词' });
  assert.equal(emptySession.res.status, 400);
  assert.equal(emptySession.data.error.message, 'sessionId is required');

  const failed = await failing.callApi('session_prompt', { sessionId: 'missing-session', prompt: '不要重复发送' });
  assert.equal(failed.data.ok, false);
  assert.equal(failed.data.error.code, 'session/not-found');
  assert.match(failed.data.error.message, /目标 Session 不存在/);
  assert.equal(followups, 0);

  const unavailable = await setupHost(t, {}, {
    services: { agents: { get: () => ({ followup: () => { followups += 1; } }) } },
  });
  const missing = await unavailable.callApi('session_prompt', { sessionId: 'session-1', prompt: '有效提示词' });
  assert.equal(missing.data.ok, false);
  assert.equal(missing.data.error.code, 'session_controller_unavailable');
  assert.equal(followups, 0);
});

test('session_wait 等待空闲并提取最新助手消息的可见文本', async (t) => {
  const waits = [];
  let cancelCalls = 0;
  const host = await setupHost(t, {}, {
    services: {
      sessionController: {
        cancel: () => {
          cancelCalls += 1;
          return { accepted: true };
        },
        wait: async (request, signal) => {
          waits.push({ request, signal });
          return {
            reason: 'idle',
            state: { cursor: 12, active: true, running: false, queue: null, pendingInput: [] },
            output: {
              truncated: false,
              records: [{
                type: 'event',
                event: {
                  type: 'assistant/message',
                  seq: 12,
                  time: 1,
                  data: {
                    turn: 1,
                    step: 1,
                    message: {
                      role: 'assistant',
                      content: [
                        { type: 'reasoning', text: '不应返回的推理' },
                        { type: 'text', text: '  优化后的提示词 ' },
                        { type: 'tool-call', id: 'call-1', name: 'read', arguments: '{}' },
                        { type: 'text', text: '补充  ' },
                      ],
                    },
                  },
                },
              }],
            },
          };
        },
      },
    },
  });

  const { data } = await host.callApi('session_wait', { sessionId: ' session-1 ', afterSeq: 3 });
  assert.equal(data.ok, true);
  assert.equal(data.completed, true);
  assert.equal(data.reason, 'idle');
  assert.equal(data.text, '优化后的提示词 补充');
  assert.equal(waits.length, 1);
  assert.deepEqual(waits[0].request, {
    sessionId: 'session-1',
    afterSeq: 3,
    timeoutMs: 600_000,
    maxMessages: 1,
  });
  assert.equal(waits[0].signal.aborted, false);
  assert.equal(cancelCalls, 0, '等待不得取消 Agent');
});

test('session_wait 不将需要输入、超时或空文本当作完成', async (t) => {
  const results = [
    { reason: 'input-required', state: { cursor: 1, active: true, running: false, queue: null, pendingInput: ['approval'] }, output: { truncated: false, records: [] } },
    { reason: 'timeout', state: { cursor: 2, active: true, running: true, queue: null, pendingInput: [] }, output: { truncated: false, records: [] } },
    {
      reason: 'idle',
      state: { cursor: 3, active: true, running: false, queue: null, pendingInput: [] },
      output: {
        truncated: false,
        records: [{
          type: 'event',
          event: {
            type: 'assistant/message',
            seq: 3,
            time: 1,
            data: { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'reasoning', text: '只有推理' }] } },
          },
        }],
      },
    },
  ];
  let calls = 0;
  const host = await setupHost(t, {}, {
    services: {
      sessionController: {
        wait: async () => {
          if (calls === 3) { calls++; throw Object.assign(new Error('deadline waiting for state'), { code: 'session/wait-timeout' }); }
          return results[calls++];
        },
        cancel: () => {
          throw new Error('等待未完成时不得取消 Agent');
        },
      },
    },
  });

  const inputRequired = await host.callApi('session_wait', { sessionId: 'session-1', afterSeq: 0 });
  assert.equal(inputRequired.data.ok, true);
  assert.equal(inputRequired.data.completed, false);
  assert.equal(inputRequired.data.reason, 'input-required');
  const timedOut = await host.callApi('session_wait', { sessionId: 'session-1', afterSeq: 0 });
  assert.equal(timedOut.data.completed, false);
  assert.equal(timedOut.data.reason, 'timeout');
  const empty = await host.callApi('session_wait', { sessionId: 'session-1', afterSeq: 0 });
  assert.equal(empty.data.completed, false);
  assert.equal(empty.data.reason, 'empty');
  const deadline = await host.callApi('session_wait', { sessionId: 'session-1', afterSeq: 0 });
  assert.deepEqual(deadline.data, { ok: true, completed: false, reason: 'timeout', sessionId: 'session-1' });
  assert.equal(calls, 4);

  const missingSession = await host.callApi('session_wait', { afterSeq: 0 });
  assert.equal(missingSession.res.status, 400);
  assert.equal(missingSession.data.error.message, 'sessionId is required');
  const invalidAfter = await host.callApi('session_wait', { sessionId: 'session-1', afterSeq: 1.5 });
  assert.equal(invalidAfter.res.status, 400);
  assert.match(invalidAfter.data.error.message, /afterSeq/);
  assert.equal(calls, 4, '参数校验失败时不得开始等待');

  const missing = await (await setupHost(t)).callApi('session_wait', { sessionId: 'session-1', afterSeq: 0 });
  assert.equal(missing.data.ok, false);
  assert.equal(missing.data.error.code, 'session_controller_unavailable');
  const noWait = await (await setupHost(t, {}, { services: { sessionController: {} } })).callApi('session_wait', { sessionId: 'session-1', afterSeq: 0 });
  assert.equal(noWait.data.ok, false);
  assert.equal(noWait.data.error.code, 'session_controller_unavailable');
});

test('通用会话等待用可控时钟验证 120 秒后仍接收结果、10 分钟截止', async (t) => {
  let elapsedMs = 120_001;
  const host = await setupHost(t, {}, { services: { sessionController: {
    wait: async ({ timeoutMs }) => elapsedMs >= timeoutMs ? { reason: 'timeout' } : {
      reason: 'idle', output: { records: [{ type: 'event', event: { type: 'assistant/message',
        data: { message: { content: [{ type: 'text', text: '迟于旧上限的有效结果' }] } } } }] },
    },
  } } });
  const payload = { sessionId: 'slow-session', afterSeq: 7 };
  assert.equal((await host.callApi('session_wait', payload)).data.text, '迟于旧上限的有效结果');
  elapsedMs = 599_999;
  assert.equal((await host.callApi('session_wait', payload)).data.completed, true);
  elapsedMs = 600_000;
  assert.deepEqual((await host.callApi('session_wait', payload)).data, { ok: true, completed: false, reason: 'timeout', sessionId: 'slow-session' });
});

test('session_wait 将 Request.signal 传到等待读取且不取消 Agent', async (t) => {
  let receivedSignal;
  let started;
  let cancelCalls = 0;
  const waiting = new Promise((resolve) => { started = resolve; });
  const host = await setupHost(t, {}, {
    services: {
      sessionController: {
        wait: (_request, signal) => {
          receivedSignal = signal;
          started();
          return new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(Object.assign(new Error('等待已取消'), { code: 'ABORTED' })), { once: true });
          });
        },
        cancel: () => {
          cancelCalls += 1;
          return { accepted: true };
        },
      },
    },
  });
  const controller = new AbortController();
  const pending = host.callApi('session_wait', { sessionId: 'session-abort', afterSeq: 10 }, { signal: controller.signal });
  await waiting;
  controller.abort();
  const { data } = await pending;
  assert.equal(data.ok, false);
  assert.equal(data.error.code, 'ABORTED');
  assert.equal(receivedSignal.aborted, true);
  assert.equal(cancelCalls, 0, '中止等待不得取消 Agent');
});

test('灵感目录返回六库索引，案例按库从 zip 加载且不泄漏未纳入来源', async (t) => {
  const { callApi } = await setupHost(t);
  const { data } = await callApi('inspirations');
  assert.equal(data.ok, true);
  const catalog = data.catalog;
  assert.equal(catalog.schemaVersion, 2);
  assert.deepEqual(catalog.libraries.map((library) => library.id), ['gpt-images', 'nano-banana', 'styles', 'seedance', 'ad-video', 'other-videos']);
  assert.ok(catalog.libraries.every((library) => !('cases' in library)), '索引不得包含案例数组');
  assert.deepEqual(Object.fromEntries(catalog.libraries.map((library) => [library.id, library.caseCount])), {
    'gpt-images': 1634,
    'nano-banana': 616,
    styles: 626,
    seedance: 279,
    'ad-video': 52,
    'other-videos': 427,
  });
  assert.equal(catalog.total, 3634);
  assert.equal(catalog.total, catalog.libraries.reduce((sum, library) => sum + library.caseCount, 0));

  const fetched = {};
  const thumbnailCounts = {};
  for (const summary of catalog.libraries) {
    const result = await callApi('inspiration-library', { libraryId: summary.id });
    assert.equal(result.data.ok, true, `${summary.id} 必须可读取`);
    const library = result.data.library;
    fetched[summary.id] = library;
    assert.equal(library.schemaVersion, 2);
    assert.equal(library.id, summary.id);
    assert.equal(library.caseCount, summary.caseCount);
    assert.equal(library.cases.length, summary.caseCount);
    assert.deepEqual(library.sources, summary.sources);
    thumbnailCounts[summary.id] = library.cases.filter((item) => typeof item.thumbnail === 'string').length;
  }
  assert.deepEqual(thumbnailCounts, {
    'gpt-images': 1634,
    'nano-banana': 606,
    styles: 626,
    seedance: 279,
    'ad-video': 52,
    'other-videos': 427,
  });
  assert.ok(fetched['gpt-images'].cases.length >= 1300);
  assert.ok(fetched['nano-banana'].cases.length >= 600);
  assert.ok(fetched.styles.cases.length >= 620);
  assert.deepEqual(fetched['gpt-images'].sources.map((source) => source.id), [
    'awesome-gpt-image-2',
    'awesome-gpt-image-2-API-Prompts',
    'GPT-Image2-Skill',
    'awesome-gpt-image',
    'YouMind-OpenLab-awesome-gpt-image-2',
  ]);
  assert.deepEqual(fetched['nano-banana'].sources.map((source) => source.id), [
    'Awesome-Nano-Banana-images',
    'awesome-nano-banana-pro-prompts',
    'awesome-nanobanana-pro',
    'banana-prompt-quicker',
  ]);
  assert.deepEqual(fetched.styles.sources.map((source) => source.id), ['handraw-style']);
  assert.ok(['gpt-images', 'nano-banana', 'styles'].every((id) => fetched[id].cases.every((item) => item.type === 'image')));
  assert.ok(['seedance', 'ad-video', 'other-videos'].every((id) => fetched[id].cases.every((item) => item.type === 'video')), '三个视频库案例 type 必须为 video');
  assert.deepEqual(fetched.seedance.sources.map((source) => source.id), [
    'awesome-ai-video-prompts',
    'awesome-seedance-2-prompts',
    'awesome-seedance-2-5-prompts',
  ]);
  assert.deepEqual(fetched['ad-video'].sources.map((source) => source.id), ['awesome-ad-video-prompts']);
  assert.deepEqual(fetched['other-videos'].sources.map((source) => source.id), [
    'awesome-ai-video-prompts',
    'awesome-grok-imagine-prompts',
  ]);
  const videoCaseIds = ['seedance', 'ad-video', 'other-videos'].flatMap((id) => fetched[id].cases.map((item) => item.id));
  assert.equal(new Set(videoCaseIds).size, videoCaseIds.length, '同一视频案例不得出现在多个视频库');
  const allowed = new Set(Object.values(fetched).flatMap((library) => library.sources.map((source) => source.id)));
  for (const excluded of ['gpt4o-image-prompts', 'awesome-image-video-prompts', 'ai-image-prompts-skill']) {
    assert.equal(allowed.has(excluded), false);
    assert.equal(JSON.stringify(fetched).includes(`"${excluded}"`), false);
  }
  for (const excluded of EXCLUDED_VIDEO_SOURCES) {
    assert.equal(allowed.has(excluded), false, `${excluded} 不应出现在六库索引中`);
    assert.equal(JSON.stringify(fetched).includes(`"${excluded}"`), false);
  }
  const ofox = fetched.seedance.sources.find((source) => source.id === 'awesome-ai-video-prompts');
  assert.equal(ofox.license, 'CC0-1.0');
  assert.deepEqual(ofox, fetched['other-videos'].sources.find((source) => source.id === 'awesome-ai-video-prompts'));
  const required = ['id', 'name', 'type', 'prompt', 'description', 'source', 'sourceId', 'image', 'category'];
  for (const library of Object.values(fetched)) {
    for (const item of library.cases) {
      for (const key of required) assert.ok(typeof item[key] === 'string' && item[key].trim(), `${item.id} 缺少 ${key}`);
      assert.ok(item.type === 'image' || item.type === 'video');
      assert.equal(Object.prototype.hasOwnProperty.call(item, 'libraryId'), false, '案例 JSON 不得泄漏内部 libraryId');
      assert.match(item.id, new RegExp(`^${item.sourceId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}::`));
      assert.ok(item.description.length > 0);
      assert.ok(/^https?:\/\//.test(item.image) || /\.webp$/i.test(item.image));
      if (item.thumbnail !== undefined) assert.match(item.thumbnail, /^thumbnails\/[0-9a-f]{40}\.webp$/);
      assert.equal(item.category.toUpperCase().includes('NSFW'), false);
    }
  }
  assert.ok(fetched['gpt-images'].cases.some((item) => item.id === 'awesome-gpt-image-2::544'));
  assert.ok(fetched['gpt-images'].cases.some((item) => item.id === 'awesome-gpt-image-2::108'), '同来源重复 Prompt 的不同 native ID 也必须保留');
  assert.ok(fetched.styles.cases.some((item) => item.id === 'handraw-style::s-001'));
  assert.ok(fetched.styles.cases.some((item) => item.id === 'handraw-style::s-044'), '旧风格 ID 必须迁移');
  const first = fetched['gpt-images'].cases.find((item) => item.id === 'awesome-gpt-image-2::544');
  assert.ok(first?.prompt.includes('vocabulary'));
  assert.match(first?.image ?? '', /^https:\/\//);
  assert.match(first?.thumbnail ?? '', /^thumbnails\/[0-9a-f]{40}\.webp$/);
  assert.equal(fetched['nano-banana'].cases.find((item) => item.id === 'awesome-nanobanana-pro::1.17')?.thumbnail, undefined);
  const gptSource = fetched['gpt-images'].sources.find((source) => source.id === 'awesome-gpt-image-2');
  assert.equal(gptSource.license, 'MIT');
  assert.equal(fetched.styles.sources[0].license, 'MIT with Attribution Requirement');
  assert.equal(fetched['gpt-images'].sources.some((source) => source.license.includes('Apache-2.0')), false);
  assert.equal(fetched['nano-banana'].cases.filter((item) => item.sourceId === 'banana-prompt-quicker').length, 280);
  assert.equal(fetched.styles.cases.filter((item) => item.category.startsWith('风格 · ')).length, 396);
  assert.equal(fetched.styles.cases.filter((item) => item.category.startsWith('排版 · ')).length, 194);
  assert.equal(fetched.styles.cases.filter((item) => item.category.startsWith('单色 · ')).length, 36);
  const modelCategories = new Set([
    'Architecture & Spaces', 'Brand & Logos', 'Characters & People', 'Charts & Infographics',
    'Documents & Publishing', 'Game & Entertainment', 'History & Classical Themes', 'Illustration & Art',
    'Other Use Cases', 'Photography & Realism', 'Posters & Typography', 'Products & E-commerce',
    'Scenes & Storytelling', 'UI & Interfaces', 'Editing & Reference',
  ]);
  for (const libraryId of ['gpt-images', 'nano-banana', 'seedance', 'ad-video', 'other-videos']) {
    for (const item of fetched[libraryId].cases) assert.ok(modelCategories.has(item.category), `${item.id} category ${item.category}`);
  }
  assert.equal(new Set(fetched['gpt-images'].cases.map((item) => item.category)).size, 15);
  assert.ok(fetched['gpt-images'].cases.some((item) => item.additionalAttributions?.length), '跨来源重复 Prompt 应合并来源署名');
  const report = JSON.parse(await readFile(new URL('../scripts/inspiration/build-report.json', import.meta.url), 'utf8'));
  assert.equal(report.totals.thumbnails.available, 3624);
  assert.equal(report.totals.thumbnails.missing, 10);
  assert.ok(report.totals.thumbnails.bytes > 0 && report.totals.thumbnails.maxBytes <= 20 * 1024);
  assert.equal(report.totals.thumbnails.maxDimension, 280);
  const glidea = report.candidates.find((item) => item.id === 'banana-prompt-quicker');
  assert.equal(glidea.dropped.safety, 33);
  assert.ok(report.candidates.find((item) => item.id === 'awesome-gpt-image-2-API-Prompts').dropped.noImage > 0);
  assert.ok(report.candidates.find((item) => item.id === 'awesome-gpt-image-2-API-Prompts').dropped.noPrompt > 0);
  assert.equal(report.candidates.length, 34);
  assert.equal(report.candidates.filter((item) => item.included).length, 15);
  assert.equal(report.candidates.find((item) => item.id === 'GokuScraper-seedance-2-prompts-datasets').included, false);
  const ofoxReport = report.candidates.find((item) => item.id === 'awesome-ai-video-prompts');
  assert.deepEqual(ofoxReport.libraryCounts, { seedance: 151, 'other-videos': 324 });
});

test('灵感包只包含索引与六个案例库 zip，满足体积预算且不含旧数据入口', async (t) => {
  const root = new URL('../assets/inspiration/', import.meta.url);
  const files = (await readdir(root)).sort();
  assert.deepEqual(files, ['ad-video.zip', 'gpt-images.zip', 'index.json', 'nano-banana.zip', 'other-videos.zip', 'seedance.zip', 'styles.zip']);
  let total = 0;
  for (const name of files) total += (await stat(new URL(name, root))).size;
  assert.ok(total <= 50 * 1024 * 1024, `inspiration assets total ${total} > 50MB`);
  const index = JSON.parse(await readFile(new URL('index.json', root), 'utf8'));
  assert.equal(index.formatVersion, 1);
  assert.equal(index.libraries.length, 6);
  assert.ok(index.libraries.every((library) => !Array.isArray(library.cases)));
  assert.equal(existsSync(new URL('../assets/inspiration/awesome-gpt-image-2', import.meta.url)), false);
  assert.equal(existsSync(new URL('../assets/inspiration/handraw-style', import.meta.url)), false);
  assert.equal(existsSync(new URL('../src/host/inspiration/data', import.meta.url)), false);
  const runtime = await Promise.all([
    readFile(new URL('../src/host/inspiration/store.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/host/inspiration/zip.ts', import.meta.url), 'utf8'),
  ]);
  assert.equal(runtime.join('\n').includes('thirdparty/'), false);
  assert.equal(runtime.join('\n').includes('/data/'), false);
  const { callApi } = await setupHost(t);
  const result = await callApi('inspiration-library', { libraryId: 'not-a-library' });
  assert.equal(result.data.ok, false);
  assert.equal(result.data.error.code, 'inspiration-library-not-found');
});

test('灵感缩略图路由按案例返回本地 WebP，并拒绝跨源、任意 URL、未知案例与非法变体', async (t) => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response('unavailable', { status: 502 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const host = await setupHost(t);
  const route = host.routes.get('/api/mycreator/inspiration-image');
  assert.ok(route, '必须注册 /api/mycreator/inspiration-image');
  const base = 'http://127.0.0.1/api/mycreator/inspiration-image';
  const caseId = encodeURIComponent('awesome-gpt-image-2::544');
  assert.equal((await route.fetch(new Request(`${base}?libraryId=gpt-images&caseId=${caseId}&url=https://evil.example/a.jpg`))).status, 400);
  assert.equal((await route.fetch(new Request(`${base}?libraryId=unknown&caseId=${caseId}`))).status, 404);
  assert.equal((await route.fetch(new Request(`${base}?libraryId=gpt-images&caseId=unknown`))).status, 404);
  assert.equal((await route.fetch(new Request(`${base}?libraryId=gpt-images&caseId=${caseId}`, { headers: { origin: 'https://evil.example' } }))).status, 403);
  assert.equal((await route.fetch(new Request(`${base}?libraryId=gpt-images`))).status, 400);
  assert.equal((await route.fetch(new Request(`${base}?libraryId=gpt-images&caseId=${caseId}`))).status, 404, '当前案例使用远程 URL 时不得走 Host 图片路由');
  assert.equal((await route.fetch(new Request(`${base}?libraryId=gpt-images&caseId=${caseId}&variant=other`))).status, 400);
  const thumbnail = await route.fetch(new Request(`${base}?libraryId=gpt-images&caseId=${caseId}&variant=thumbnail`));
  assert.equal(thumbnail.status, 200);
  assert.equal(thumbnail.headers.get('content-type'), 'image/webp');
  assert.match(thumbnail.headers.get('cache-control'), /private, max-age=86400, immutable/);
  const thumbnailBytes = Buffer.from(await thumbnail.arrayBuffer());
  assert.ok(thumbnailBytes.length > 0 && thumbnailBytes.length <= 20 * 1024);
  assert.equal(thumbnailBytes.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(thumbnailBytes.subarray(8, 12).toString('ascii'), 'WEBP');
  const missingCaseId = encodeURIComponent('awesome-nanobanana-pro::1.17');
  assert.equal((await route.fetch(new Request(`${base}?libraryId=nano-banana&caseId=${missingCaseId}&variant=thumbnail`))).status, 404);
  assert.equal(calls.length, 0, 'Host 不得为被拒绝或远程图片请求访问外部网络');
  host.dispose();
  assert.equal(host.routes.has('/api/mycreator/inspiration-image'), false, '路由应在插件卸载时清理');
});

/* AI 协作模型：目录、偏好存储与派发前应用 */

const readHostState = async (host) => (await host.fetchExact(new Request('http://127.0.0.1/api/mycreator'))).json();

const agentModelLlm = (overrides = {}) => ({
  listProviders: () => [{ id: 'deepseek-account', name: 'DeepSeek 账号' }, { id: 'other', name: 'Other' }],
  listModels: async (provider) => provider === 'deepseek-account'
    ? [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', description: '推理模型' }]
    : [{ id: 'other-model', name: 'Other Model' }],
  resolveModelInfo: async (_provider, model) => model === 'deepseek-chat'
    ? { reasoning: { efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High', description: '默认平衡' }], defaultEffort: 'high' } }
    : { reasoning: { efforts: [{ id: 'max', name: 'Max' }], defaultEffort: 'max' } },
  resolveCallConfig: async (config) => config,
  ...overrides,
});

const agentModelAgent = () => {
  const selections = [];
  const agent = {
    model: {
      current: () => selections.at(-1),
      select: (selection) => { selections.push({ ...selection }); },
    },
  };
  return { agent, selections };
};

test('agent_models 列出全部已注册路由的模型与推理等级，并隔离单路由失败', async (t) => {
  const resolved = [];
  const llm = {
    listProviders: () => [
      { id: 'other', name: 'Other' },
      { id: 'deepseek-account', name: 'DeepSeek 账号' },
      { id: 'deepseek-official', name: 'DeepSeek API' },
      { id: 'deepseek-broken', name: 'DeepSeek Broken' },
    ],
    listModels: async (provider) => {
      if (provider === 'deepseek-broken') throw new Error('catalog unavailable');
      if (provider === 'deepseek-official') return [];
      if (provider === 'other') return [{ id: 'other-model', name: 'Other Model' }];
      return [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }, { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', description: '推理模型' }];
    },
    resolveModelInfo: async (provider, model) => {
      resolved.push([provider, model]);
      if (model === 'deepseek-chat') {
        return { reasoning: { efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }], defaultEffort: 'high' } };
      }
      return { reasoning: undefined };
    },
    resolveCallConfig: async (config) => config,
  };
  const host = await setupHost(t, {}, {
    services: {
      llm,
      sessionController: { resolveAgent: async () => ({ agent: agentModelAgent().agent }) },
      agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' }) },
    },
  });

  const { data } = await host.callApi('agent_models');
  assert.equal(data.ok, true);
  assert.equal(data.available, true);
  assert.equal(data.applySupported, true);
  assert.deepEqual(data.groups.map((group) => group.id), ['other', 'deepseek-account']);
  assert.deepEqual(data.groups[0].models.map((model) => model.id), ['other-model']);
  assert.deepEqual(data.groups[1].models.map((model) => model.id), ['deepseek-chat', 'deepseek-reasoner']);
  assert.deepEqual(data.groups[1].models[0].efforts, [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }]);
  assert.equal(data.groups[1].models[0].defaultEffort, 'high');
  assert.deepEqual(data.groups[1].models[1].efforts, []);
  assert.equal(data.groups[1].models[1].description, '推理模型');
  assert.deepEqual(data.failures.map((item) => item.id), ['deepseek-broken']);
  assert.match(data.failures[0].message, /catalog unavailable/);
  assert.deepEqual(data.dshDefault, { provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' });
  assert.deepEqual(resolved, [['other', 'other-model'], ['deepseek-account', 'deepseek-chat'], ['deepseek-account', 'deepseek-reasoner']]);
});

test('agent_models 在缺少目录能力或没有任何模型时如实报告不可用', async (t) => {
  const missing = await setupHost(t);
  const noService = await missing.callApi('agent_models');
  assert.equal(noService.data.ok, true);
  assert.equal(noService.data.available, false);
  assert.equal(noService.data.applySupported, false);
  assert.deepEqual(noService.data.groups, []);
  assert.equal(typeof noService.data.reason, 'string');

  const onlyOthers = await setupHost(t, {}, {
    services: {
      llm: {
        listProviders: () => [{ id: 'other', name: 'Other' }],
        listModels: async () => [{ id: 'other-model', name: 'Other Model' }],
        resolveModelInfo: async () => ({}),
        resolveCallConfig: async (config) => config,
      },
      sessionController: { resolveAgent: async () => ({ agent: agentModelAgent().agent }) },
    },
  });
  const others = await onlyOthers.callApi('agent_models');
  assert.equal(others.data.available, true, '非 DeepSeek 路由的模型同样列出');
  assert.deepEqual(others.data.groups.map((group) => group.id), ['other']);
  assert.equal(others.data.applySupported, true);

  const empty = await setupHost(t, {}, {
    services: {
      llm: {
        listProviders: () => [{ id: 'empty', name: 'Empty' }],
        listModels: async () => [],
        resolveModelInfo: async () => ({}),
        resolveCallConfig: async (config) => config,
      },
    },
  });
  const none = await empty.callApi('agent_models');
  assert.equal(none.data.available, false);
  assert.deepEqual(none.data.groups, []);
  assert.match(none.data.reason, /没有可用的模型/);
  assert.equal(/DeepSeek/.test(none.data.reason), false, '不可用原因不限定 DeepSeek 路由');

  const broken = await setupHost(t, {}, {
    services: { llm: { listProviders: () => { throw new Error('registry offline'); }, listModels: async () => [], resolveModelInfo: async () => ({}) } },
  });
  const failed = await broken.callApi('agent_models');
  assert.equal(failed.data.available, false);
  assert.match(failed.data.reason, /registry offline/);
});

test('AI 模型偏好默认跟随 DSH 默认，目录内模型与等级可保存并回显', async (t) => {
  const host = await setupHost(t, {}, { services: { llm: agentModelLlm() } });
  const initial = await readHostState(host);
  assert.equal(initial.agentProvider, '');
  assert.equal(initial.agentModel, '');
  assert.equal(initial.agentReasoningEffort, '');

  const saved = await host.callApi('config', { patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' } });
  assert.equal(saved.data.ok, true, JSON.stringify(saved.data.error));
  const after = await readHostState(host);
  assert.deepEqual([after.agentProvider, after.agentModel, after.agentReasoningEffort], ['deepseek-account', 'deepseek-chat', 'high']);

  const noEffort = await host.callApi('config', { patch: { agentProvider: ' deepseek-account ', agentModel: ' deepseek-reasoner ', agentReasoningEffort: '' } });
  assert.equal(noEffort.data.ok, true, JSON.stringify(noEffort.data.error));
  const trimmed = await readHostState(host);
  assert.deepEqual([trimmed.agentProvider, trimmed.agentModel, trimmed.agentReasoningEffort], ['deepseek-account', 'deepseek-reasoner', '']);

  const cleared = await host.callApi('config', { patch: { agentProvider: '', agentModel: '', agentReasoningEffort: '' } });
  assert.equal(cleared.data.ok, true, JSON.stringify(cleared.data.error));
  const empty = await readHostState(host);
  assert.deepEqual([empty.agentProvider, empty.agentModel, empty.agentReasoningEffort], ['', '', '']);
});

test('AI 模型偏好可保存自定义路由的模型，目录外、等级不匹配、不完整或目录不可用时被拒绝且原配置不变', async (t) => {
  const host = await setupHost(t, {}, { services: { llm: agentModelLlm() } });
  const seeded = await host.callApi('config', { patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' } });
  assert.equal(seeded.data.ok, true, JSON.stringify(seeded.data.error));

  const custom = await host.callApi('config', { patch: { agentProvider: 'other', agentModel: 'other-model', agentReasoningEffort: '' } });
  assert.equal(custom.data.ok, true, JSON.stringify(custom.data.error));
  const customState = await readHostState(host);
  assert.deepEqual([customState.agentProvider, customState.agentModel, customState.agentReasoningEffort], ['other', 'other-model', '']);
  const reseeded = await host.callApi('config', { patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' } });
  assert.equal(reseeded.data.ok, true, JSON.stringify(reseeded.data.error));

  const cases = [
    { name: '目录外的服务商', patch: { agentProvider: 'unknown-provider', agentModel: 'other-model', agentReasoningEffort: '' }, code: 'agent_model_provider_invalid' },
    { name: '目录外模型', patch: { agentProvider: 'deepseek-account', agentModel: 'missing-model', agentReasoningEffort: '' }, code: 'agent_model_invalid' },
    { name: '等级不属于模型', patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'max' }, code: 'agent_reasoning_effort_invalid' },
    { name: '只选服务商', patch: { agentProvider: 'deepseek-account', agentModel: '', agentReasoningEffort: '' }, code: 'agent_model_incomplete' },
    { name: '只设等级', patch: { agentProvider: '', agentModel: '', agentReasoningEffort: 'high' }, code: 'agent_model_incomplete' },
  ];
  for (const item of cases) {
    const { res, data } = await host.callApi('config', { patch: item.patch });
    assert.equal(res.status, 400, item.name);
    assert.equal(data.ok, false, item.name);
    assert.equal(data.error.code, item.code, item.name);
    assert.equal(typeof data.error.message, 'string', item.name);
    const state = await readHostState(host);
    assert.deepEqual([state.agentProvider, state.agentModel, state.agentReasoningEffort], ['deepseek-account', 'deepseek-chat', 'high'], item.name);
  }

  const offline = await setupHost(t);
  const rejected = await offline.callApi('config', { patch: { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: '' } });
  assert.equal(rejected.res.status, 400);
  assert.equal(rejected.data.error.code, 'agent_model_catalog_unavailable');
  assert.equal((await readHostState(offline)).agentModel, '');
  const cleared = await offline.callApi('config', { patch: { agentProvider: '', agentModel: '', agentReasoningEffort: '' } });
  assert.equal(cleared.data.ok, true, JSON.stringify(cleared.data.error));
  const other = await offline.callApi('config', { patch: { imageModel: 'image-01-live' } });
  assert.equal(other.data.ok, true, JSON.stringify(other.data.error));
  assert.equal((await readHostState(offline)).imageModel, 'image-01-live');
});

test('session_prompt 投递前对目标会话应用 AI 模型偏好，且不改动 DSH 全局默认模型', async (t) => {
  const order = [];
  const { agent, selections } = agentModelAgent();
  let selectModelCalls = 0;
  let saveSelectionCalls = 0;
  const host = await setupHost(t, { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' }, {
    services: {
      llm: { resolveCallConfig: async (config) => { order.push('validate'); return config; } },
      sessionController: {
        state: async () => { order.push('state'); return { cursor: 7, active: true, running: false, queue: null, pendingInput: [] }; },
        prompt: async () => { order.push('prompt'); return { accepted: true }; },
        resolveAgent: async (sessionId) => { order.push(`resolve:${sessionId}`); return { agent }; },
        selectModel: async () => { selectModelCalls += 1; return { selected: {} }; },
      },
      agentDefaultModel: {
        currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-chat' }),
        saveSelection: async () => { saveSelectionCalls += 1; },
      },
    },
  });

  const first = await host.callApi('session_prompt', { sessionId: 'session-1', prompt: '你好' });
  assert.equal(first.data.ok, true, JSON.stringify(first.data.error));
  assert.equal(first.data.accepted, true);
  assert.deepEqual(order, ['state', 'validate', 'resolve:session-1', 'prompt']);
  assert.deepEqual(selections, [{ provider: 'deepseek-account', model: 'deepseek-chat', reasoningEffort: 'high' }]);
  assert.equal(selectModelCalls, 0, '不得调用会保存全局默认模型的 selectModel');
  assert.equal(saveSelectionCalls, 0, '不得写入 DSH 默认模型配置');

  const second = await host.callApi('session_prompt', { sessionId: 'session-1', prompt: '再来' });
  assert.equal(second.data.ok, true, JSON.stringify(second.data.error));
  assert.deepEqual(order.slice(4), ['state', 'validate', 'resolve:session-1', 'prompt']);
  assert.equal(selections.length, 1, '已一致时不得重复记录模型选择');
});

test('session_prompt 对已有会话同样应用偏好，空等级时省略 reasoningEffort', async (t) => {
  const { agent, selections } = agentModelAgent();
  const host = await setupHost(t, { agentProvider: 'deepseek-account', agentModel: 'deepseek-reasoner' }, {
    services: {
      llm: { resolveCallConfig: async (config) => config },
      sessionController: {
        state: async () => ({ cursor: 0, active: true, running: false, queue: null, pendingInput: [] }),
        prompt: async () => ({ accepted: true }),
        resolveAgent: async () => ({ agent }),
      },
    },
  });

  const { data } = await host.callApi('session_prompt', { sessionId: 'existing-session', prompt: '润色' });
  assert.equal(data.ok, true, JSON.stringify(data.error));
  assert.deepEqual(selections, [{ provider: 'deepseek-account', model: 'deepseek-reasoner' }]);
  assert.equal(Object.hasOwn(selections[0], 'reasoningEffort'), false);
});

test('未设置 AI 模型偏好时 session_prompt 不调用任何模型选择能力', async (t) => {
  let resolveCalls = 0;
  let validateCalls = 0;
  const host = await setupHost(t, {}, {
    services: {
      llm: { resolveCallConfig: async (config) => { validateCalls += 1; return config; } },
      sessionController: {
        state: async () => ({ cursor: 3, active: true, running: false, queue: null, pendingInput: [] }),
        prompt: async () => ({ accepted: true }),
        resolveAgent: async () => { resolveCalls += 1; return { agent: agentModelAgent().agent }; },
      },
    },
  });

  const { data } = await host.callApi('session_prompt', { sessionId: 'session-1', prompt: '你好' });
  assert.equal(data.ok, true, JSON.stringify(data.error));
  assert.equal(data.beforeSeq, 3);
  assert.equal(resolveCalls, 0);
  assert.equal(validateCalls, 0);
});

test('AI 模型偏好应用失败时 session_prompt 不投递提示词并返回可读错误', async (t) => {
  const cases = [
    {
      name: '校验失败',
      llm: { resolveCallConfig: async () => { throw Object.assign(new Error('UNSUPPORTED_REASONING_EFFORT'), { code: 'UNSUPPORTED_REASONING_EFFORT' }); } },
      resolveAgent: async () => ({ agent: agentModelAgent().agent }),
      code: 'agent_model_unavailable',
      message: /UNSUPPORTED_REASONING_EFFORT/,
    },
    {
      name: '会话正忙',
      llm: { resolveCallConfig: async (config) => config },
      resolveAgent: async () => ({ error: { code: 'session/agent-busy', message: 'session is owned by subagent routing' } }),
      code: 'agent_model_session_unavailable',
      message: /session\/agent-busy/,
    },
    {
      name: '解析抛错',
      llm: { resolveCallConfig: async (config) => config },
      resolveAgent: async () => { throw Object.assign(new Error('目标 Session 不存在'), { code: 'session/not-found' }); },
      code: 'agent_model_session_unavailable',
      message: /目标 Session 不存在/,
    },
    {
      name: 'Agent 不支持模型选择',
      llm: { resolveCallConfig: async (config) => config },
      resolveAgent: async () => ({ agent: { id: 'session-1' } }),
      code: 'agent_model_session_unavailable',
      message: /无法切换会话模型/,
    },
  ];
  for (const item of cases) {
    await t.test(item.name, async (t) => {
      let promptCalls = 0;
      const host = await setupHost(t, { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' }, {
        services: {
          llm: item.llm,
          sessionController: {
            state: async () => ({ cursor: 1, active: true, running: false, queue: null, pendingInput: [] }),
            prompt: async () => { promptCalls += 1; return { accepted: true }; },
            resolveAgent: item.resolveAgent,
          },
        },
      });
      const { data } = await host.callApi('session_prompt', { sessionId: 'session-1', prompt: '不要发送' });
      assert.equal(data.ok, false);
      assert.equal(data.error.code, item.code);
      assert.match(data.error.message, item.message);
      assert.equal(promptCalls, 0, '应用失败时不得投递提示词');
      assert.equal(data.accepted, undefined, '不得报告已受理');
    });
  }
});

test('DSH 缺少会话模型选择能力时 session_prompt 降级使用会话自身模型并照常投递', async (t) => {
  for (const [name, services] of [
    ['控制器与 llm 都缺失', {}],
    ['控制器缺少 resolveAgent', { llm: { resolveCallConfig: async (config) => config } }],
    ['llm 缺少 resolveCallConfig', { sessionController: { resolveAgent: async () => ({ agent: agentModelAgent().agent }) } }],
  ]) {
    await t.test(name, async (t) => {
      let promptCalls = 0;
      const host = await setupHost(t, { agentProvider: 'deepseek-account', agentModel: 'deepseek-chat', agentReasoningEffort: 'high' }, {
        services: {
          ...services,
          sessionController: {
            state: async () => ({ cursor: 9, active: true, running: false, queue: null, pendingInput: [] }),
            prompt: async () => { promptCalls += 1; return { accepted: true }; },
            ...(services.sessionController || {}),
          },
        },
      });
      const { data } = await host.callApi('session_prompt', { sessionId: 'session-1', prompt: '照常发送' });
      assert.equal(data.ok, true, JSON.stringify(data.error));
      assert.equal(data.accepted, true);
      assert.equal(data.beforeSeq, 9);
      assert.equal(promptCalls, 1);
    });
  }
});

/* ===== add-mycreator-auto-download：配置与保存状态 ===== */

async function waitFor(check, { timeoutMs = 8000, intervalMs = 50, label = 'condition' } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

test('自动保存开关默认开启，随状态下发，保存布尔值后回显', async (t) => {
  const fresh = await setupHost(t, { outputDir: undefined });
  const freshState = await fresh.callApi('state');
  assert.equal(freshState.data.autoSaveEnabled, true, '全新配置默认开启');
  assert.equal(freshState.data.outputDirConfigured, '', '未配置目录时下发空值');

  const legacy = await setupHost(t, { outputDir: undefined, autoSaveEnabled: undefined });
  assert.equal((await legacy.callApi('state')).data.autoSaveEnabled, true, '历史配置缺少字段时默认开启');

  const off = await fresh.callApi('config', { patch: { autoSaveEnabled: false } });
  assert.equal(off.res.status, 200);
  assert.equal(off.data.autoSaveEnabled, false);
  assert.equal((await fresh.callApi('state')).data.autoSaveEnabled, false, '保存后状态回显');
  const on = await fresh.callApi('config', { patch: { autoSaveEnabled: true } });
  assert.equal(on.data.autoSaveEnabled, true);
});

test('保存目录必须是绝对路径，拒绝时原配置不变', async (t) => {
  const host = await setupHost(t, { outputDir: '/tmp/mc-configured-output' });
  const before = await host.callApi('state');
  assert.equal(before.data.outputDirConfigured, '/tmp/mc-configured-output');
  assert.equal(before.data.outputDir, '/tmp/mc-configured-output');

  const rejected = await host.callApi('config', { patch: { outputDir: 'relative/output' } });
  assert.equal(rejected.res.status, 400);
  assert.match(rejected.data.error.message, /绝对路径/);
  assert.equal((await host.callApi('state')).data.outputDirConfigured, '/tmp/mc-configured-output', '原目录配置保持不变');

  const restored = await host.callApi('config', { patch: { outputDir: '' } });
  assert.equal(restored.res.status, 200);
  assert.equal(restored.data.outputDirConfigured, '', '恢复默认后配置清空');
  assert.equal(restored.data.outputDir, join(host.stateDir, 'output'), '生效目录回到默认解析路径');
});

test('提交视图统一返回保存状态，保存成功后对所有来源记账', async (t) => {
  const { createSubmissionStore } = await import(pathToFileURL(new URL('../src/host/media/submissions.ts', import.meta.url).pathname).href);
  const dir = await mkdtemp(join(tmpdir(), 'mc-ledger-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const task = { id: 'task_save_view', type: 'image', status: 'succeeded', artifacts: [{ index: 0, kind: 'image', url: 'https://cdn.minimaxi.com/a.png' }] };
  const media = {
    channelById: () => ({ id: 'minimax', name: 'MiniMax', enabled: true, apiKey: 'k', baseUrl: 'https://api.minimaxi.com' }),
    validateGeneration: () => {},
    generateImage: async () => task,
    getTask: async () => task,
    resolveOutputDir: () => dir,
    saveArtifacts: async (_task, options) => ({
      dir: options.outputDir || dir,
      saved: [{ index: 0, kind: 'image', path: join(options.outputDir || dir, 'task_save_view-0.png'), bytes: 8, mime_type: 'image/png' }],
    }),
  };
  const store = createSubmissionStore(dir, media);
  const snapshot = { kind: 'image', channelId: 'minimax', model: 'image-01', prompt: '保存状态', params: {}, references: [] };
  await store.prepare('console_1', snapshot);
  await store.generate('console_1');
  await store.prepare('chat_1', snapshot, { source: 'chat' });
  await store.generate('chat_1');

  for (const id of ['console_1', 'chat_1']) {
    assert.deepEqual((await store.get(id)).save, { status: 'none' }, `${id} 未保存`);
  }

  store.setAutoSave('console_1', { status: 'saving', at: Date.now() });
  assert.equal((await store.get('console_1')).save.status, 'saving');
  store.setAutoSave('console_1', { status: 'failed', error: 'EACCES: permission denied', at: Date.now() });
  const failed = (await store.get('console_1')).save;
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /EACCES/);

  await store.save('console_1');
  const savedConsole = (await store.get('console_1')).save;
  assert.equal(savedConsole.status, 'saved', '手动保存成功后覆盖失败状态');
  assert.equal(savedConsole.dir, dir);
  assert.equal(savedConsole.files.length, 1);

  await store.save('chat_1');
  assert.equal((await store.get('chat_1')).save.status, 'saved', '对话来源提交同样记账');
  assert.equal(store.listChat()[0].save.status, 'saved');
  assert.equal((await store.get('console_1')).task.status, 'succeeded', '保存不改变任务状态');
});

/* ===== add-mycreator-auto-download：后台等待与自动保存 ===== */

const AUTO_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const autoVideoSnapshot = (prompt = '自动保存') => ({ kind: 'video', channelId: 'minimax', model: 'MiniMax-Hailuo-2.3', prompt, params: {}, references: [] });
const autoImageSnapshot = (prompt = '自动保存图片') => ({ kind: 'image', channelId: 'minimax', model: 'image-01', prompt, params: {}, references: [] });

function stubAutoVideo({ succeedAfter = 2, finalStatus = 'Success', artifactUrl = 'https://cdn.minimaxi.com/auto.mp4', taskId = 'vid_auto' } = {}) {
  let queries = 0;
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/video_generation')) {
      return new Response(JSON.stringify({ task_id: taskId, base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (call.url.includes('/v1/query/video_generation')) {
      queries += 1;
      if (queries < succeedAfter) {
        return new Response(JSON.stringify({ task_id: taskId, status: 'Processing', base_resp: { status_code: 0 } }), { status: 200 });
      }
      return new Response(JSON.stringify({
        task_id: taskId,
        status: finalStatus,
        ...(finalStatus === 'Success' ? { file_id: `file_${taskId}` } : {}),
        base_resp: { status_code: 0 },
      }), { status: 200 });
    }
    if (call.url.includes('/v1/files/retrieve')) {
      return new Response(JSON.stringify({ file: { download_url: artifactUrl } }), { status: 200 });
    }
    if (call.url === artifactUrl) return new Response(AUTO_PNG, { status: 200 });
    return new Response('{}', { status: 404 });
  });
  return { ...stub, get queries() { return queries; } };
}

function stubAutoImage({ urls = ['https://cdn.minimaxi.com/auto.png'], id = 'img_auto' } = {}) {
  return stubMiniMax((call) => {
    if (call.url.endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({ id, data: { image_urls: urls }, base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (urls.includes(call.url)) return new Response(AUTO_PNG, { status: 200 });
    return new Response('{}', { status: 404 });
  });
}

const submissionView = async (host, id) => (await host.callApi('submission', { submissionId: id })).data.submission;

test('后台自动保存：任务成功后保存到生效目录，控制台不再请求也完成', async (t) => {
  const stub = stubAutoVideo({ succeedAfter: 2 });
  t.after(stub.restore);
  const host = await setupHost(t, { pollIntervalMs: 500 });
  await host.callApi('prepare', { submissionId: 'sub_auto', snapshot: autoVideoSnapshot() });
  const generated = await host.callApi('generate', { submissionId: 'sub_auto' });
  assert.equal(generated.data.ok, true);
  // 之后不再发起任何请求：后台等待必须自行完成保存。
  await waitFor(() => stub.calls.some((call) => call.url === 'https://cdn.minimaxi.com/auto.mp4'), { label: '后台下载产物' });
  const view = await submissionView(host, 'sub_auto');
  assert.equal(view.task.status, 'succeeded');
  assert.equal(view.save.status, 'saved');
  assert.equal(view.save.dir, host.outputDir);
  assert.equal(view.save.files.length, 1);
  assert.equal(existsSync(join(host.outputDir, 'vid_auto-0.mp4')), true);
});

test('后台自动保存：同步完成的图片在受理后立即保存', async (t) => {
  const stub = stubAutoImage();
  t.after(stub.restore);
  const host = await setupHost(t);
  await host.callApi('prepare', { submissionId: 'sub_auto_img', snapshot: autoImageSnapshot() });
  await host.callApi('generate', { submissionId: 'sub_auto_img' });
  await waitFor(async () => (await submissionView(host, 'sub_auto_img')).save.status === 'saved', { label: '图片自动保存' });
  const view = await submissionView(host, 'sub_auto_img');
  assert.equal(view.save.dir, host.outputDir);
  assert.equal(view.save.files.length, 1);
  assert.equal(existsSync(view.save.files[0].path), true);
});

test('后台自动保存：任务失败时不保存', async (t) => {
  const stub = stubAutoVideo({ succeedAfter: 1, finalStatus: 'Fail' });
  t.after(stub.restore);
  const host = await setupHost(t, { pollIntervalMs: 500 });
  await host.callApi('prepare', { submissionId: 'sub_auto_failed', snapshot: autoVideoSnapshot() });
  await host.callApi('generate', { submissionId: 'sub_auto_failed' });
  await waitFor(() => stub.queries >= 1, { label: '后台查询' });
  await new Promise((resolve) => setTimeout(resolve, 600));
  const view = await submissionView(host, 'sub_auto_failed');
  assert.equal(view.task.status, 'failed');
  assert.deepEqual(view.save, { status: 'none' });
  assert.equal(stub.calls.some((call) => call.url.includes('/v1/files/retrieve')), false, '失败任务不得发起保存');
});

test('后台自动保存：开关关闭时不保存', async (t) => {
  const stub = stubAutoVideo({ succeedAfter: 1 });
  t.after(stub.restore);
  const host = await setupHost(t, { pollIntervalMs: 500, autoSaveEnabled: false });
  await host.callApi('prepare', { submissionId: 'sub_auto_off', snapshot: autoVideoSnapshot() });
  const generated = await host.callApi('generate', { submissionId: 'sub_auto_off' });
  assert.equal(generated.data.submission.save.status, 'none', '开关关闭时 generate 视图不应进入 saving');
  await waitFor(async () => {
    const current = await host.callApi('submissions', { ids: ['sub_auto_off'] });
    return current.data.submissions[0]?.submission?.task?.status === 'succeeded';
  }, { label: '客户端轮询到任务完成' });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const view = await submissionView(host, 'sub_auto_off');
  assert.equal(view.task.status, 'succeeded');
  assert.deepEqual(view.save, { status: 'none' });
  assert.equal(stub.calls.some((call) => call.url === 'https://cdn.minimaxi.com/auto.mp4'), false, '开关关闭时不得下载产物');
});

test('后台自动保存：同一提交只等待与保存一次', async (t) => {
  const stub = stubAutoVideo({ succeedAfter: 3 });
  t.after(stub.restore);
  const host = await setupHost(t, { pollIntervalMs: 500 });
  await host.callApi('prepare', { submissionId: 'sub_auto_once', snapshot: autoVideoSnapshot() });
  await host.callApi('generate', { submissionId: 'sub_auto_once' });
  await host.callApi('generate', { submissionId: 'sub_auto_once' });
  await waitFor(async () => (await submissionView(host, 'sub_auto_once')).save.status === 'saved', { label: '自动保存' });
  await host.callApi('generate', { submissionId: 'sub_auto_once' });
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.equal(stub.calls.filter((call) => call.url === 'https://cdn.minimaxi.com/auto.mp4').length, 1, '产物只保存一次');
  assert.equal((await submissionView(host, 'sub_auto_once')).save.status, 'saved');
});

test('后台自动保存：目录不可写记为失败且任务状态不变', async (t) => {
  const stub = stubAutoImage();
  t.after(stub.restore);
  const host = await setupHost(t);
  const blocker = join(host.stateDir, 'blocker');
  await writeFile(blocker, 'not a directory');
  const blocked = await host.callApi('config', { patch: { outputDir: join(blocker, 'output') } });
  assert.equal(blocked.res.status, 200);
  await host.callApi('prepare', { submissionId: 'sub_auto_blocked', snapshot: autoImageSnapshot() });
  await host.callApi('generate', { submissionId: 'sub_auto_blocked' });
  await waitFor(async () => (await submissionView(host, 'sub_auto_blocked')).save.status === 'failed', { label: '保存失败' });
  const view = await submissionView(host, 'sub_auto_blocked');
  assert.equal(view.task.status, 'succeeded', '作品仍显示为生成成功');
  assert.match(view.save.error, /ENOTDIR|EEXIST|not a directory|ENOENT/i);
});

test('后台自动保存：部分产物失败保留已写入文件', async (t) => {
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({
        id: 'img_partial',
        data: { image_urls: ['https://cdn.minimaxi.com/partial-ok.png', 'https://cdn.minimaxi.com/partial-missing.png'] },
        base_resp: { status_code: 0 },
      }), { status: 200 });
    }
    if (call.url === 'https://cdn.minimaxi.com/partial-ok.png') return new Response(AUTO_PNG, { status: 200 });
    if (call.url === 'https://cdn.minimaxi.com/partial-missing.png') return new Response('gone', { status: 404 });
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);
  const host = await setupHost(t);
  await host.callApi('prepare', { submissionId: 'sub_auto_partial', snapshot: autoImageSnapshot() });
  await host.callApi('generate', { submissionId: 'sub_auto_partial' });
  await waitFor(async () => (await submissionView(host, 'sub_auto_partial')).save.status === 'failed', { label: '部分失败' });
  const view = await submissionView(host, 'sub_auto_partial');
  assert.match(view.save.error, /404/);
  assert.equal(view.save.files.length, 1, '已成功写入的文件保留');
  assert.equal(existsSync(view.save.files[0].path), true);
});

test('后台自动保存：连续查询失败达到上限后停止且不记录保存失败', async (t) => {
  let queries = 0;
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/video_generation')) {
      return new Response(JSON.stringify({ task_id: 'vid_auto_flaky', base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (call.url.includes('/v1/query/video_generation')) {
      queries += 1;
      return new Response('upstream exploded', { status: 500 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);
  const host = await setupHost(t, { pollIntervalMs: 500 });
  await host.callApi('prepare', { submissionId: 'sub_auto_flaky', snapshot: autoVideoSnapshot() });
  await host.callApi('generate', { submissionId: 'sub_auto_flaky' });
  await waitFor(() => queries >= 10, { timeoutMs: 15000, label: '查询失败上限' });
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.equal(queries, 10, '达到上限后不再查询');
  const view = await submissionView(host, 'sub_auto_flaky');
  assert.deepEqual(view.save, { status: 'none' });
});

test('后台等待：已完成才保存，取消的任务不保存，jobs 优先注册，插件卸载中止等待', async () => {
  const { createAutoSave } = await import(pathToFileURL(new URL('../src/host/media/auto-save.ts', import.meta.url).pathname).href);
  const entries = new Map();
  const saves = [];
  const jobs = [];
  const submissions = {
    get: async (id) => {
      const entry = entries.get(id);
      return { id, task: entry.task, ...(entry.queryError ? { queryError: entry.queryError } : {}) };
    },
    entry: (id) => entries.get(id),
    setAutoSave: (id, patch) => { entries.get(id).autoSave = patch; },
    save: async (id) => { saves.push(id); return { dir: '/tmp/auto', saved: [{ index: 0, path: '/tmp/auto/x.png' }] }; },
    listPendingConsole: () => [...entries.entries()].filter(([, entry]) => entry.pending && !entry.chat).map(([id]) => ({ id })),
  };
  const media = { getConfig: () => ({ pollIntervalMs: 10 }) };
  const ctx = { get: (name) => (name === 'jobs' ? { start: (job) => jobs.push(job) } : undefined) };
  const autoSave = createAutoSave({ ctx, media, submissions, isEnabled: () => true });

  entries.set('done', { task: { id: 't0', status: 'succeeded' }, pending: true });
  entries.set('pending', { task: { id: 't2', status: 'running' }, pending: true });
  entries.set('chat', { task: { id: 't3', status: 'running' }, pending: true, chat: true });
  entries.set('willCancel', { task: { id: 't1', status: 'running' }, pending: true });
  entries.set('cancelled', { task: { id: 't9', status: 'cancelled' } });
  assert.equal(autoSave.start('done'), true);
  assert.equal(autoSave.start('done'), false, '同一提交只保留一个等待');
  assert.equal(autoSave.start('cancelled'), false, '已取消的任务没有可等待的后台工作');
  autoSave.resumePending();
  assert.deepEqual(jobs.map((job) => job.kind), ['mycreator-media-auto-save', 'mycreator-media-auto-save', 'mycreator-media-auto-save'], '对话来源提交不恢复');
  await jobs[0].run().done;
  entries.get('willCancel').task = { id: 't1', status: 'cancelled' };
  await jobs[2].run().done;
  assert.deepEqual(saves, ['done'], '只有成功的任务保存；取消的任务不保存');
  assert.equal(entries.get('done').autoSave?.status, 'saved');
  assert.equal(entries.get('cancelled').autoSave, undefined);
  autoSave.dispose();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(saves, ['done']);

  // 插件卸载：进行中的等待被中止，切换为终态后也不再保存。
  const again = [];
  const later = createAutoSave({ ctx: { get: () => undefined }, media, submissions: { ...submissions, save: async (id) => { again.push(id); return { dir: '/tmp/auto', saved: [{ index: 0, path: '/tmp/auto/x.png' }] }; } }, isEnabled: () => true });
  entries.set('unloaded', { task: { id: 't4', status: 'running' }, pending: true });
  later.start('unloaded');
  entries.get('unloaded').task = { id: 't4', status: 'succeeded' };
  later.dispose();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.deepEqual(again, [], '卸载后不再保存');
  assert.equal(entries.get('unloaded').autoSave?.status, 'saving', '卸载中保留 saving 供重启恢复');
});

test('重启恢复：仍在进行中的控制台提交恢复等待，对话来源提交不恢复', async (t) => {
  const stateDir = await mkdtemp(join(tmpdir(), 'mc-restart-'));
  t.after(() => rm(stateDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  let succeed = false;
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/video_generation')) {
      const chat = call.body?.prompt === '对话来源';
      return new Response(JSON.stringify({ task_id: chat ? 'vid_chat' : 'vid_restart', base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (call.url.includes('/v1/query/video_generation')) {
      const chat = call.url.includes('vid_chat');
      if (!succeed) return new Response(JSON.stringify({ task_id: chat ? 'vid_chat' : 'vid_restart', status: 'Processing', base_resp: { status_code: 0 } }), { status: 200 });
      return new Response(JSON.stringify({ task_id: chat ? 'vid_chat' : 'vid_restart', status: 'Success', file_id: chat ? 'file_chat' : 'file_restart', base_resp: { status_code: 0 } }), { status: 200 });
    }
    if (call.url.includes('/v1/files/retrieve')) {
      return new Response(JSON.stringify({ file: { download_url: call.url.includes('file_chat') ? 'https://cdn.minimaxi.com/chat.mp4' : 'https://cdn.minimaxi.com/restart.mp4' } }), { status: 200 });
    }
    if (call.url === 'https://cdn.minimaxi.com/restart.mp4' || call.url === 'https://cdn.minimaxi.com/chat.mp4') return new Response(AUTO_PNG, { status: 200 });
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const first = await setupHost(t, { stateDir, pollIntervalMs: 5000 }, { stateDir });
  await first.callApi('prepare', { submissionId: 'sub_restart', snapshot: autoVideoSnapshot('控制台来源') });
  await first.callApi('generate', { submissionId: 'sub_restart' });
  await first.callApi('prepare', { submissionId: 'sub_restart_chat', snapshot: autoVideoSnapshot('对话来源') });
  await first.callApi('generate', { submissionId: 'sub_restart_chat' });
  // 把第二个提交改写为对话来源（工具发起的提交带 context.source = 'chat'）。
  const findLedgerFiles = async (dir, depth = 0) => {
    const found = [];
    if (depth > 5) return found;
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return found; }
    for (const item of entries) {
      const full = join(dir, item.name);
      if (item.isDirectory()) found.push(...await findLedgerFiles(full, depth + 1));
      else if (item.name.endsWith('.json')) found.push(full);
    }
    return found;
  };
  let chatRecordFound = false;
  for (const file of await findLedgerFiles(stateDir)) {
    let record;
    try { record = JSON.parse(await readFile(file, 'utf8')); } catch { continue; }
    if (record?.id !== 'sub_restart_chat') continue;
    record.context = { source: 'chat' };
    delete record.autoSave; // 对话来源提交在真实路径中不会写入 autoSave 字段
    await writeFile(file, JSON.stringify(record));
    chatRecordFound = true;
  }
  assert.equal(chatRecordFound, true, '必须能定位对话来源提交的账本记录');
  first.dispose();

  succeed = true;
  const second = await setupHost(t, { stateDir, pollIntervalMs: 500 }, { stateDir });
  await waitFor(() => stub.calls.some((call) => call.url === 'https://cdn.minimaxi.com/restart.mp4'), { label: '重启后自动保存' });
  const view = await submissionView(second, 'sub_restart');
  assert.equal(view.save.status, 'saved');
  assert.equal(view.save.dir, second.outputDir);
  assert.equal(stub.calls.filter((call) => call.url === 'https://cdn.minimaxi.com/restart.mp4').length, 1, '只保存一次');
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.equal(stub.calls.some((call) => call.url === 'https://cdn.minimaxi.com/chat.mp4'), false, '对话来源提交不恢复');
  assert.deepEqual((await submissionView(second, 'sub_restart_chat')).save, { status: 'none' });
});

test('回归：generate 响应即带 saving 状态，客户端轮询直到 saved，手动保存不抹掉记录', async (t) => {
  let delayDownload = false;
  let releaseDownload = null;
  const gate = new Promise((resolve) => { releaseDownload = resolve; });
  const stub = stubMiniMax((call) => {
    if (call.url.endsWith('/v1/image_generation')) {
      return new Response(JSON.stringify({
        id: 'img_race', data: { image_urls: ['https://cdn.minimaxi.com/race.png'] }, base_resp: { status_code: 0 },
      }), { status: 200 });
    }
    if (call.url === 'https://cdn.minimaxi.com/race.png') {
      if (delayDownload) return gate.then(() => new Response(AUTO_PNG, { status: 200 }));
      return new Response(AUTO_PNG, { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });
  t.after(stub.restore);

  const host = await setupHost(t);
  delayDownload = true;
  await host.callApi('prepare', { submissionId: 'sub_race_save', snapshot: autoImageSnapshot() });
  const generated = await host.callApi('generate', { submissionId: 'sub_race_save' });
  assert.equal(generated.data.ok, true);
  assert.equal(generated.data.submission.task.status, 'succeeded', '图片任务在响应里已完成');
  assert.equal(generated.data.submission.save.status, 'saving', 'generate 响应必须反映自动保存正在进行，客户端才能继续轮询');

  // 模拟客户端按「任务进行中或 save.status === saving」条件轮询 submissions
  const firstPoll = await host.callApi('submissions', { ids: ['sub_race_save'] });
  assert.equal(firstPoll.data.submissions[0].submission.save.status, 'saving', '第一次轮询仍处于保存中');

  releaseDownload();
  const saved = await waitFor(async () => {
    const res = await host.callApi('submissions', { ids: ['sub_race_save'] });
    const view = res.data.submissions[0].submission;
    return view.save.status === 'saved' ? view : null;
  }, { label: '轮询看到已保存' });
  assert.equal(saved.save.files.length, 1);
  assert.ok(existsSync(saved.save.files[0].path), '产物已写入生效目录');

  // 手动再次保存不会抹掉保存状态
  await host.callApi('download', { submissionId: 'sub_race_save', reveal: false });
  assert.equal((await submissionView(host, 'sub_race_save')).save.status, 'saved', '后续保存后仍是已保存');
});
