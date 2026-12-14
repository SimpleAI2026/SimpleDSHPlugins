import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const hostUrl = pathToFileURL(new URL('../lib/index.js', import.meta.url).pathname).href;

async function setupHost(t, rawConfig = {}, { delayedConnection = false, services = {}, workspaceDir } = {}) {
  const stateDir = await mkdtemp(join(tmpdir(), 'mc-state-'));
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

  async function callApi(action, payload = {}, requestInit = {}) {
    const route = routes.get('/api/mycreator');
    const res = await route.fetch(new Request('http://127.0.0.1/api/mycreator', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
      ...requestInit,
    }));
    return { res, data: await res.json() };
  }

  return {
    mod,
    stateDir,
    outputDir,
    tools,
    routes,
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
    models: data.channels[0].models, enabled: true, configured: false,
  });
  for (const id of ['metaso', 'volcengine', 'aliyun', 'kling', 'zhipu', 'vidu', 'tencent', 'baidu', 'google', 'openai', 'siliconflow']) {
    assert.ok(data.channels.some((channel) => channel.id === id), id);
  }
  assert.equal(data.providerPresets.length, 13);
  assert.equal(data.providerPresets.find((preset) => preset.id === 'metaso').docsUrl, 'https://metaso.cn/minimax-h3/api-docs');
  assert.equal(data.channels[0].enabled, true);
  assert.equal(JSON.stringify(data).includes('platform.sgt.site'), false);

  const openSchema = tools.get('mycreator_open').parameters.properties.mode.enum;
  assert.deepEqual(openSchema, ['image', 'video', 'game', 'novel']);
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
  const { callApi } = await setupHost(t);
  const channels = [{ id: 'metaso', name: 'Metaso', driver: 'metaso', baseUrl: 'https://metaso.cn', apiKey: 'metaso-secret', models: ['MiniMax-H3-Image', 'MiniMax-H3'], enabled: true }];
  const valid = await callApi('config', { patch: {
    channels, imageModel: 'MiniMax-H3-Image', videoModel: 'MiniMax-H3', imageChannelId: 'metaso', videoChannelId: 'metaso',
  } });
  assert.equal(valid.res.status, 200);
  assert.equal(valid.data.imageModel, 'MiniMax-H3-Image');
  assert.equal(valid.data.videoModel, 'MiniMax-H3');
  assert.equal(JSON.stringify(valid.data).includes('metaso-secret'), false);

  const invalid = await callApi('config', { patch: { imageModel: 'image-01' } });
  assert.equal(invalid.res.status, 400);
  assert.match(invalid.data.error.message, /不属于渠道/);
  assert.equal((await callApi('state')).data.imageModel, 'MiniMax-H3-Image');
});

function stubMiniMax(handler) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const call = { url: String(url), method: init?.method || 'GET', body: init?.body ? JSON.parse(String(init.body)) : null };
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
    aspect_ratio: '16:9',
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
  assert.equal(create.body.ratio, '16:9');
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

  const liveRes = await openTool.execute({ mode: 'novel' }, {});
  assert.equal(liveRes.ok, true);
  assert.equal(liveRes.clientReady, true);
  assert.equal(liveRes.mode, 'novel');
  assert.equal(liveRes.seq, 1);

  const closeRes = await closeTool.execute({}, {});
  assert.equal(closeRes.ok, true);
  assert.equal(closeRes.seq, 2);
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
  const emptyScan = await projectTool.execute({ action: 'scan', mode: 'novel' }, {});
  assert.equal(emptyScan.ok, true);
  assert.equal(emptyScan.empty, true);

  // 路径不存在与无权限必须可区分，供界面给出可操作提示（4.10）
  const missingScan = await host.callApi('workspace_scan', { workspace: join(ws, 'nope'), mode: 'novel' });
  assert.equal(missingScan.data.ok, true);
  assert.equal(missingScan.data.exists, false);
  assert.equal(missingScan.data.reason, 'missing');

  const scaffoldRes = await projectTool.execute({ action: 'scaffold', mode: 'game', project: 'demo-game', template: 'collector' }, {});
  assert.equal(scaffoldRes.ok, true);
  assert.equal(existsSync(join(ws, 'demo-game', 'game.json')), true);
  assert.equal(existsSync(join(ws, 'demo-game', 'build', 'index.html')), true);

  const traversalRes = await host.callApi('workspace_read', { workspace: ws, path: '../etc/passwd' });
  assert.equal(traversalRes.data.ok, false);

  const zipRes = await host.callApi('game_export_zip', { workspace: ws, project: 'demo-game' });
  assert.equal(zipRes.data.ok, true);
  assert.ok(zipRes.data.bytes > 100);
  const zipBuf = Buffer.from(zipRes.data.zipBase64, 'base64');
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50, 'exported ZIP must have valid PK header');
});

test('Scoped novel outline guard only blocks brand-new chapters without usable outline', async (t) => {
  const novelWs = await mkdtemp(join(tmpdir(), 'mc-novel-'));
  const gameWs = await mkdtemp(join(tmpdir(), 'mc-game-'));
  t.after(() => Promise.all([
    rm(novelWs, { recursive: true, force: true }),
    rm(gameWs, { recursive: true, force: true }),
  ]));

  const host = await setupHost(t, {}, { workspaceDir: novelWs });
  const projectTool = host.tools.get('mycreator_project');
  await projectTool.execute({ action: 'scaffold', mode: 'novel', workspace: novelWs }, {});
  // Replace outline with a stub shorter than 40 chars to verify the guard triggers cleanly.
  await writeFile(join(novelWs, '大纲', '总纲.md'), '# 总纲\n待写', 'utf8');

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

  const csv = await readFile(new URL('../../docs/儿童卡通经典小游戏提示词样例.csv', import.meta.url), 'utf8');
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
