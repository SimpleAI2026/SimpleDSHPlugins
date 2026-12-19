import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sdk = await import('dsh-mycreator-plugin/creator_api_sdk');

function fetchStub(handler) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const call = { url: String(url), init, body: init.body && !(init.body instanceof FormData) ? JSON.parse(String(init.body)) : init.body };
    calls.push(call);
    return handler(call, calls.length);
  };
  return { calls, fetch };
}

test('SDK imports independently and generates a default MiniMax image with only provider and apiKey', async () => {
  const stub = fetchStub(() => new Response(JSON.stringify({ data: { image_urls: ['https://cdn.example/image.png'] } }), { status: 200 }));
  const client = sdk.createCreatorClient({ provider: 'minimax', apiKey: 'secret-test', fetch: stub.fetch });
  assert.equal(typeof document, 'undefined');
  assert.equal(client.preset.baseUrl, 'https://api.minimax.io');
  assert.ok(client.listModels({ type: 'image' }).some((model) => model.id === 'MiniMax-H3-Image'));
  const task = await client.generateImage({ prompt: 'cat' });
  assert.equal(task.status, 'succeeded');
  assert.equal(task.model, 'image-01');
  assert.equal(task.artifacts[0].url, 'https://cdn.example/image.png');
  assert.equal(stub.calls[0].url, 'https://api.minimax.io/v1/image_generation');
  assert.equal(stub.calls[0].init.headers.Authorization, 'Bearer secret-test');
  assert.equal(stub.calls[0].body.model, 'image-01');
  assert.equal(stub.calls.length, 1);
});

test('SDK maps MiniMax V1 video creation, query and file retrieval', async () => {
  const stub = fetchStub((call) => {
    if (call.url.endsWith('/v1/video_generation')) return new Response(JSON.stringify({ task_id: 'video-1' }), { status: 200 });
    if (call.url.includes('/v1/query/video_generation')) return new Response(JSON.stringify({ task_id: 'video-1', status: 'Success', file_id: 'file-1' }), { status: 200 });
    if (call.url.includes('/v1/files/retrieve')) return new Response(JSON.stringify({ file: { download_url: 'https://cdn.example/video.mp4' } }), { status: 200 });
    return new Response('{}', { status: 404 });
  });
  const client = sdk.createCreatorClient({ provider: 'minimax', apiKey: 'secret-test', pollIntervalMs: 1, fetch: stub.fetch });
  const task = await client.generateVideo({ prompt: 'boat', waitSeconds: 1 });
  assert.equal(task.status, 'succeeded');
  assert.equal(task.artifacts[0].url, 'https://cdn.example/video.mp4');
  assert.equal(stub.calls[0].body.model, 'MiniMax-Hailuo-2.3');
  assert.equal(stub.calls[1].init.method, 'GET');
  assert.equal(stub.calls.length, 3);
});

test('SDK normalizes OpenAI Base64 images and never retries a paid submission', async () => {
  const stub = fetchStub(() => new Response(JSON.stringify({ data: [{ b64_json: 'aW1hZ2U=' }] }), { status: 200 }));
  const client = sdk.createCreatorClient({ provider: 'openai', apiKey: 'secret-test', fetch: stub.fetch });
  const task = await client.generateImage({ prompt: 'otter' });
  assert.equal(task.model, 'gpt-image-2.6-flare');
  assert.equal(task.artifacts[0].url, 'data:image/png;base64,aW1hZ2U=');
  assert.equal(stub.calls[0].url, 'https://api.openai.com/v1/images/generations');
  await assert.rejects(client.generateVideo({ prompt: 'no video' }), /不支持视频/);
  assert.equal(stub.calls.length, 1);

  const failure = fetchStub(() => new Response(JSON.stringify({ error: { message: 'temporary secret-test failure' } }), { status: 500 }));
  const failing = sdk.createCreatorClient({ provider: 'openai', apiKey: 'secret-test', fetch: failure.fetch });
  await assert.rejects(failing.generateImage({ prompt: 'no retry' }), (error) => {
    assert.equal(error.message.includes('secret-test'), false);
    assert.match(error.message, /HTTP 500/);
    return true;
  });
  assert.equal(failure.calls.length, 1);
});

test('SDK validates initialization and aborts waiting without claiming remote cancellation', async () => {
  assert.throws(() => sdk.createCreatorClient({ provider: 'unknown', apiKey: 'x' }), /未知创作者服务商/);
  assert.throws(() => sdk.createCreatorClient({ provider: 'minimax', apiKey: ' ' }), /非空 API Key/);
  const stub = fetchStub((call) => {
    if (call.url.endsWith('/v1/video_generation')) return new Response(JSON.stringify({ task_id: 'pending-1' }), { status: 200 });
    return new Response(JSON.stringify({ task_id: 'pending-1', status: 'Processing' }), { status: 200 });
  });
  const client = sdk.createCreatorClient({ provider: 'minimax', apiKey: 'secret-test', pollIntervalMs: 100, fetch: stub.fetch });
  const accepted = await client.generateVideo({ prompt: 'wait', waitSeconds: 0 });
  assert.equal(accepted.status, 'queued');
  const controller = new AbortController();
  const waiting = client.waitForTask(accepted.id, { waitSeconds: 30, signal: controller.signal });
  controller.abort();
  await assert.rejects(waiting, (error) => error.name === 'AbortError');
  assert.notEqual(accepted.status, 'cancelled');
});

test('SDK preserves partial image failures and returns pending tasks when the wait budget expires', async () => {
  const partial = fetchStub(() => new Response(JSON.stringify({
    data: [{ url: 'https://cdn.example/ok.jpg' }, { error: { code: 1027, message: 'blocked' } }],
    output_format: 'jpeg', request_id: 'partial-1',
  }), { status: 200 }));
  const client = sdk.createCreatorClient({ provider: 'minimax', apiKey: 'secret-test', fetch: partial.fetch });
  const task = await client.generateImage({ model: 'MiniMax-H3-Image', prompt: 'partial' });
  assert.equal(task.status, 'succeeded');
  assert.equal(task.artifacts.length, 1);
  assert.equal(task.warnings[0].code, '1027');

  const pending = fetchStub((call) => {
    if (call.url.endsWith('/v2/video_generation')) return new Response(JSON.stringify({ task_id: 'slow-1' }), { status: 200 });
    return new Response(JSON.stringify({ task: { id: 'slow-1', model: 'MiniMax-H3', status: 'running' } }), { status: 200 });
  });
  const slow = sdk.createCreatorClient({ provider: 'minimax', apiKey: 'secret-test', pollIntervalMs: 1, fetch: pending.fetch });
  const accepted = await slow.generateVideo({ model: 'MiniMax-H3', prompt: 'slow', waitSeconds: 0 });
  const result = await slow.waitForTask(accepted.id, { waitSeconds: 0.001 });
  assert.equal(result.status, 'running');
  assert.equal(result.id, 'slow-1');
});

test('SDK declaration output exposes the public client factory', async () => {
  const declaration = await readFile(new URL('../lib/creator_api_sdk/index.d.ts', import.meta.url), 'utf8');
  const clientDeclaration = await readFile(new URL('../lib/creator_api_sdk/client.d.ts', import.meta.url), 'utf8');
  const typesDeclaration = await readFile(new URL('../lib/creator_api_sdk/types.d.ts', import.meta.url), 'utf8');
  assert.match(declaration, /createCreatorClient/);
  assert.match(clientDeclaration, /CreatorClientConfig/);
  assert.match(typesDeclaration, /interface CreatorClient/);
});


test('SDK exposes all eleven documented providers plus SiliconFlow without secrets', () => {
  const presets = sdk.listProviderPresets();
  assert.equal(presets.length, 13);
  for (const id of ['minimax', 'metaso', 'volcengine', 'aliyun', 'kling', 'zhipu', 'vidu', 'tencent', 'baidu', 'openai', 'google', 'siliconflow']) {
    assert.ok(presets.some((preset) => preset.id === id), id);
  }
  assert.equal(JSON.stringify(presets).includes('secret-test'), false);
  assert.ok(presets.every((preset) => preset.docsUrl.startsWith('https://')));
});

const imageCases = [
  {
    provider: 'volcengine', create: '/api/v3/images/generations',
    response: { id: 'vol-img', data: [{ url: 'https://cdn.example/vol.png' }] },
  },
  {
    provider: 'aliyun', create: '/api/v1/services/aigc/multimodal-generation/generation',
    response: { request_id: 'ali-img', output: { choices: [{ message: { content: [{ image: 'https://cdn.example/ali.png' }] } }] } },
  },
  {
    provider: 'zhipu', create: '/api/paas/v4/images/generations',
    response: { request_id: 'z-img', data: [{ url: 'https://cdn.example/z.png' }] },
  },
  {
    provider: 'tencent', create: '/v1/wand/hunyuan-image/v35-generation',
    response: { request_id: 't-img', choices: [{ delta: { image: { url: 'https://cdn.example/t.png' } } }] },
  },
  {
    provider: 'baidu', create: '/v2/musesteamer/images/generations',
    response: { id: 'b-img', data: [{ url: 'https://cdn.example/b.png' }] },
  },
];

for (const item of imageCases) {
  test(`SDK maps ${item.provider} synchronous image protocol`, async () => {
    const stub = fetchStub(() => new Response(JSON.stringify(item.response), { status: 200 }));
    const client = sdk.createCreatorClient({ provider: item.provider, apiKey: 'secret-test', fetch: stub.fetch });
    const task = await client.generateImage({ prompt: 'image' });
    assert.equal(task.status, 'succeeded');
    assert.ok(task.artifacts[0].url.endsWith('.png'));
    assert.ok(stub.calls[0].url.endsWith(item.create));
    assert.equal(stub.calls[0].init.headers.Authorization, 'Bearer secret-test');
    assert.equal(stub.calls.length, 1);
  });
}

const asyncImageCases = [
  {
    provider: 'metaso', create: '/api/minimax/v2/image_generation', query: '/api/minimax/v2/query/image_generation/met-img',
    createResponse: { task_id: 'met-img' },
    queryResponse: { task: { id: 'met-img', status: 'succeeded', content: { url: 'https://cdn.example/met.png', file_id: 'f1' } } },
  },
  {
    provider: 'kling', create: '/image-generation/kling-4.0', query: '/tasks?task_ids=k-img',
    createResponse: { task_id: 'k-img' },
    queryResponse: { task: { id: 'k-img', status: 'succeeded', result: { images: [{ url: 'https://cdn.example/k.png' }] } } },
  },
  {
    provider: 'vidu', create: '/ent/v2/reference2image', query: '/ent/v2/tasks/v-img/creations',
    createResponse: { id: 'v-img' },
    queryResponse: { state: 'success', creations: [{ url: 'https://cdn.example/v.png' }] },
  },
];

for (const item of asyncImageCases) {
  test(`SDK maps ${item.provider} asynchronous image submission and query`, async () => {
    const stub = fetchStub((call) => new Response(JSON.stringify(call.init.method === 'POST' ? item.createResponse : item.queryResponse), { status: 200 }));
    const client = sdk.createCreatorClient({ provider: item.provider, apiKey: 'secret-test', fetch: stub.fetch });
    const accepted = await client.generateImage({ prompt: 'image', waitSeconds: 0 });
    assert.equal(accepted.status, 'queued');
    const task = await client.getTask(accepted.id, { type: 'image' });
    assert.equal(task.status, 'succeeded');
    assert.ok(task.artifacts[0].url.endsWith('.png'));
    assert.ok(stub.calls[0].url.endsWith(item.create));
    assert.ok(stub.calls[1].url.endsWith(item.query));
    if (item.provider === 'vidu') assert.equal(stub.calls[0].init.headers.Authorization, 'Token secret-test');
    if (item.provider === 'metaso') assert.match(stub.calls[0].init.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
  });
}

const videoCases = [
  {
    provider: 'metaso', create: '/api/minimax/v2/video_generation', query: '/api/minimax/v2/query/video_generation/met-vid',
    createResponse: { task_id: 'met-vid' }, queryResponse: { task: { id: 'met-vid', status: 'succeeded', content: { url: 'https://cdn.example/met.mp4' } } },
  },
  {
    provider: 'volcengine', create: '/api/v3/contents/generations/tasks', query: '/api/v3/contents/generations/tasks/vol-vid',
    createResponse: { id: 'vol-vid' }, queryResponse: { id: 'vol-vid', status: 'succeeded', content: { video_url: 'https://cdn.example/vol.mp4' } },
  },
  {
    provider: 'aliyun', create: '/api/v1/services/aigc/video-generation/video-synthesis', query: '/api/v1/tasks/ali-vid',
    baseUrl: 'https://llm-test.cn-beijing.maas.aliyuncs.com/api/v1',
    createResponse: { output: { task_id: 'ali-vid' } }, queryResponse: { output: { task_id: 'ali-vid', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/ali.mp4' } },
  },
  {
    provider: 'kling', create: '/omni-video/kling-4.0', query: '/tasks?task_ids=k-vid',
    createResponse: { task_id: 'k-vid' }, queryResponse: { task: { id: 'k-vid', status: 'succeeded', result: { videos: [{ url: 'https://cdn.example/k.mp4' }] } } },
  },
  {
    provider: 'zhipu', create: '/api/paas/v4/videos/generations', query: '/api/paas/v4/async-result/z-vid',
    createResponse: { id: 'z-vid' }, queryResponse: { id: 'z-vid', task_status: 'SUCCESS', video_result: [{ url: 'https://cdn.example/z.mp4' }] },
  },
  {
    provider: 'vidu', create: '/ent/v2/text2video', query: '/ent/v2/tasks/v-vid/creations',
    createResponse: { id: 'v-vid' }, queryResponse: { state: 'success', creations: [{ url: 'https://cdn.example/v.mp4' }] },
  },
  {
    provider: 'tencent', create: '/v1/wand/hunyuan-video/generation', query: '/v1/wand/hunyuan-video/tasks/t-vid',
    createResponse: { task_id: 't-vid' }, queryResponse: { task_id: 't-vid', status: 'succeeded', videos: [{ url: 'https://cdn.example/t.mp4' }] },
  },
  {
    provider: 'baidu', create: '/v2/mm/ernie/ernie-wizshot-me', query: '/v2/mm/ernie/tasks?task_id=b-vid',
    createResponse: { task_id: 'b-vid' }, queryResponse: { task_id: 'b-vid', status: 'succeeded', content: { video_url: 'https://cdn.example/b.mp4' } },
    input: { providerOptions: {
      personas: { Alice: { avatar_url: 'https://cdn.example/person.png', mid: 'https://cdn.example/voice.wav', identity: 'host', temperament: 'calm' } },
      fragments: [{ shots: [{ camera_settings: { camera_movement: 'close-up', shot_image: 'https://cdn.example/scene.png' }, characters: 'Alice', segments: [{ character_speaker: 'Alice', production_elements: { dialog: 'Welcome to the show.' } }] }] }],
    } },
  },
];

for (const item of videoCases) {
  test(`SDK maps ${item.provider} video submission and query`, async () => {
    const stub = fetchStub((call) => new Response(JSON.stringify(call.init.method === 'POST' ? item.createResponse : item.queryResponse), { status: 200 }));
    const client = sdk.createCreatorClient({ provider: item.provider, apiKey: 'secret-test', baseUrl: item.baseUrl, fetch: stub.fetch });
    const accepted = await client.generateVideo({ prompt: 'video', waitSeconds: 0, ...(item.input || {}) });
    assert.equal(accepted.status, 'queued');
    const task = await client.getTask(accepted.id, { type: 'video' });
    assert.equal(task.status, 'succeeded');
    assert.ok(task.artifacts[0].url.endsWith('.mp4'));
    assert.ok(stub.calls[0].url.endsWith(item.create));
    assert.ok(stub.calls[1].url.endsWith(item.query));
    if (item.provider === 'aliyun') assert.equal(stub.calls[0].init.headers['X-DashScope-Async'], 'enable');
    if (item.provider === 'vidu') assert.equal(stub.calls[0].init.headers.Authorization, 'Token secret-test');
  });
}

test('SDK maps Google image and video Base64 with dedicated authentication', async () => {
  const stub = fetchStub((call) => {
    const video = call.body.model === 'gemini-omni-1.2-flash';
    return new Response(JSON.stringify({
      id: video ? 'g-vid' : 'g-img',
      steps: [{ type: 'model_output', content: [{ type: video ? 'video' : 'image', mime_type: video ? 'video/mp4' : 'image/png', data: 'bWVkaWE=' }] }],
    }), { status: 200 });
  });
  const client = sdk.createCreatorClient({ provider: 'google', apiKey: 'secret-test', fetch: stub.fetch });
  const image = await client.generateImage({ prompt: 'image' });
  const video = await client.generateVideo({ prompt: 'video' });
  assert.equal(image.status, 'succeeded');
  assert.equal(video.status, 'succeeded');
  assert.match(image.artifacts[0].url, /^data:image\/png;base64,/);
  assert.match(video.artifacts[0].url, /^data:video\/mp4;base64,/);
  assert.equal(stub.calls[0].init.headers['x-goog-api-key'], 'secret-test');
  assert.equal(stub.calls[0].init.headers['Api-Revision'], '2026-05-20');
});

test('Metaso reuses idempotency keys, rejects changed parameters and cancels remote video', async () => {
  const stub = fetchStub((call) => {
    if (call.init.method === 'DELETE') return new Response(JSON.stringify({ task_id: 'met-vid', status: 'cancelled' }), { status: 200 });
    if (call.init.method === 'POST') return new Response(JSON.stringify({ task_id: 'met-vid' }), { status: 200 });
    return new Response(JSON.stringify({ task: { id: 'met-vid', status: 'succeeded', content: { url: 'https://cdn.example/met.mp4' } } }), { status: 200 });
  });
  const client = sdk.createCreatorClient({ provider: 'metaso', apiKey: 'secret-test', fetch: stub.fetch });
  const input = { prompt: 'same', idempotencyKey: '550e8400-e29b-41d4-a716-446655440000', waitSeconds: 0 };
  const first = await client.generateVideo(input);
  const second = await client.generateVideo(input);
  assert.equal(first.id, second.id);
  assert.equal(stub.calls[0].init.headers['Idempotency-Key'], input.idempotencyKey);
  assert.equal(stub.calls[1].init.headers['Idempotency-Key'], input.idempotencyKey);
  await assert.rejects(client.generateVideo({ ...input, prompt: 'changed' }), /不能用于不同参数/);
  const cancelled = await client.cancelTask(first.id, { type: 'video' });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(stub.calls.at(-1).init.method, 'DELETE');
  await assert.rejects(client.cancelTask(first.id, { type: 'image' }), /未提供已核实/);
});

test('Baidu rejects simplified video input before any network request', async () => {
  const stub = fetchStub(() => new Response('{}', { status: 200 }));
  const client = sdk.createCreatorClient({ provider: 'baidu', apiKey: 'secret-test', fetch: stub.fetch });
  await assert.rejects(client.generateVideo({ prompt: 'person speaking' }), /结构化输入/);
  assert.equal(stub.calls.length, 0);
});


test('T36 SDK 使用真实非付费接口探测且静态目录不支持伪成功', async () => {
  const cases = [
    { provider: 'minimax', url: 'https://api.minimax.io/v1/files/list?purpose=video_generation', response: { base_resp: { status_code: 0 }, files: [] } },
    { provider: 'openai', url: 'https://api.openai.com/v1/models', response: { data: [{ id: 'gpt-image-2.6-flare', type: 'image' }] } },
    { provider: 'siliconflow', url: 'https://api.siliconflow.cn/v1/models', response: { data: [{ id: 'Kwai-Kolors/Kolors', type: 'image' }] } },
    { provider: 'metaso', url: 'https://metaso.cn/api/minimax/v1/models', response: { data: [{ id: 'MiniMax-H3-Image' }] } },
  ];
  for (const item of cases) {
    const stub = fetchStub(() => new Response(JSON.stringify(item.response), { status: 200 }));
    const client = sdk.createCreatorClient({ provider: item.provider, apiKey: 'secret-test', fetch: stub.fetch });
    assert.equal(typeof client.probeConnection, 'function', item.provider);
    const result = await client.probeConnection();
    assert.equal(result.provider, item.provider);
    assert.ok(result.models.length > 0);
    assert.equal(stub.calls[0].url, item.url);
    assert.equal(stub.calls[0].init.method, 'GET');
    assert.equal(stub.calls[0].init.headers.Authorization, 'Bearer secret-test');
    assert.equal(stub.calls.length, 1, `${item.provider} 只能产生一次非付费请求`);
  }

  const unsupportedStub = fetchStub(() => new Response('{}', { status: 200 }));
  const unsupported = sdk.createCreatorClient({ provider: 'volcengine', apiKey: 'secret-test', fetch: unsupportedStub.fetch });
  await assert.rejects(unsupported.probeConnection(), (error) => {
    assert.equal(error.code, 'probe_unsupported');
    return true;
  });
  assert.equal(unsupportedStub.calls.length, 0);

  const declaration = await readFile(new URL('../lib/creator_api_sdk/types.d.ts', import.meta.url), 'utf8');
  assert.match(declaration, /ConnectionProbeResult/);
  assert.match(declaration, /probeConnection/);
});

test('T36 SDK 探测支持超时、取消与错误脱敏', async () => {
  const businessFailure = fetchStub(() => new Response(JSON.stringify({ base_resp: { status_code: 1004, status_msg: 'bad secret-test' } }), { status: 200 }));
  const minimax = sdk.createCreatorClient({ provider: 'minimax', apiKey: 'secret-test', fetch: businessFailure.fetch });
  await assert.rejects(minimax.probeConnection(), (error) => {
    assert.match(error.message, /1004/);
    assert.equal(error.message.includes('secret-test'), false);
    return true;
  });
  assert.equal(businessFailure.calls.length, 1);

  const pending = fetchStub((call) => new Promise((_, reject) => {
    call.init.signal?.addEventListener('abort', () => reject(call.init.signal.reason), { once: true });
  }));
  const controller = new AbortController();
  const client = sdk.createCreatorClient({ provider: 'openai', apiKey: 'secret-test', fetch: pending.fetch });
  const probing = client.probeConnection({ signal: controller.signal });
  controller.abort();
  await assert.rejects(probing, (error) => error.name === 'AbortError');
  assert.equal(pending.calls.length, 1);

  const timeout = sdk.createCreatorClient({ provider: 'openai', apiKey: 'secret-test', timeoutMs: 5, fetch: pending.fetch });
  await assert.rejects(timeout.probeConnection(), /timeout|timed out/i);
});
