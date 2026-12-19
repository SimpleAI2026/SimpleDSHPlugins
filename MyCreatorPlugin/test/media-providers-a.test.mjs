import assert from 'node:assert/strict';
import test from 'node:test';

import { createCreatorClient } from '../src/host/creator_api_sdk/client.ts';
import { request } from '../src/host/creator_api_sdk/core/request.ts';
import { createMiniMaxDriver, minimaxCatalog } from '../src/host/creator_api_sdk/providers/minimax.ts';
import { createMetasoAdapter } from '../src/host/creator_api_sdk/providers/metaso.ts';
import { createVolcengineAdapter } from '../src/host/creator_api_sdk/providers/volcengine.ts';
import { createAliyunAdapter } from '../src/host/creator_api_sdk/providers/aliyun.ts';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jBK0AAAAASUVORK5CYII=';
const JPEG_URL = 'https://cdn.example.com/reference.jpg';
const VIDEO_URL = 'https://cdn.example.com/completed.mp4';
const ASSET = 'asset://registered-asset';
const MM_FILE = 'mm_file://12345';
const ALI_OSS = 'oss://dashscope-instant/account/object.png';
const UUID = '550e8400-e29b-41d4-a716-446655440000';
const seedance25 = 'doubao-seedance-2-5-260628';
const seedanceFlash = 'doubao-seedance-2-5-flash-261115';
const seedance20 = 'doubao-seedance-2-0-260128';

function ref(url, role = 'reference') {
  return { role, type: 'image', url };
}

function offline(provider, baseUrl, responseFor) {
  const calls = [];
  const channel = {
    id: provider, driver: provider, name: provider, provider, baseUrl, apiKey: 'fixture-key', models: [], enabled: true,
    async fetchImpl(url, init = {}) {
      const call = { url: new URL(String(url)), method: init.method, headers: new Headers(init.headers), body: init.body ? JSON.parse(init.body) : undefined };
      calls.push(call);
      return Response.json(responseFor(call, calls.length));
    },
  };
  return { channel, calls };
}

function minimax() {
  return createMiniMaxDriver({ request, settle: async (task) => task, localTasks: new Map() });
}

test('MiniMax H3 Image sends exact autosizing and ordered Data URL or registered references by operation', async () => {
  const adapter = minimax();
  const { channel, calls } = offline('minimax', 'https://api.minimax.io', () => ({ data: [{ url: JPEG_URL }] }));
  const model = 'MiniMax-H3-Image';
  await adapter.generateImage(channel, { model, prompt: 'new photo' });
  await adapter.generateImage(channel, { model, prompt: 'edit photos', resolution: '2K', references: [PNG, { file_id: '12345' }] });
  assert.deepEqual(calls.map((call) => call.url.pathname), ['/v1/images/generations', '/v1/images/edits']);
  assert.deepEqual(calls[0].body, { model, prompt: 'new photo', n: 1, size: 'auto', aspect_ratio: 'auto', response_format: 'url' });
  assert.deepEqual(calls[1].body, {
    model, prompt: 'edit photos', n: 1, size: 'auto', aspect_ratio: 'auto', area: '2K', response_format: 'url',
    images: [{ image_url: PNG }, { image_url: MM_FILE }],
  });
  await adapter.generateImage(channel, { model, prompt: 'explicit pixels', size: '1024x1536' });
  assert.deepEqual(calls[2].body, { model, prompt: 'explicit pixels', n: 1, size: '1024x1536', response_format: 'url' });
  await assert.rejects(adapter.generateImage(channel, { model, prompt: 'invalid pixels', size: '1024x1536', aspect_ratio: 'auto' }), { code: 'parameter_unsupported' });
  await assert.rejects(adapter.generateImage(channel, { model, prompt: 'no guessing', references: [{ asset_id: 'not-minimax-file' }] }), { code: 'reference_source_unsupported' });
  assert.equal(calls.length, 3);
});

test('MiniMax remote V2 uses scene-specific ratio, materials and query, and rejects illegal requests before dispatch', async () => {
  const adapter = minimax();
  const { channel, calls } = offline('minimax', 'https://api.minimax.io', (call, index) => call.method === 'GET'
    ? { task: { id: 'v2-3', status: 'succeeded', content: { url: VIDEO_URL } } }
    : { task_id: `v2-${index}` });
  const text = { model: 'MiniMax-H3', prompt: 'motion' };
  await adapter.generateVideo(channel, text);
  await adapter.generateVideo(channel, { ...text, references: [ref(JPEG_URL, 'last_frame'), ref(PNG, 'first_frame')] });
  const third = await adapter.generateVideo(channel, { ...text, references: [ref(MM_FILE)] });
  await adapter.generateVideo(channel, { ...text, model: 'MiniMax-H3-Lite', references: [ref(PNG)] });
  assert.deepEqual(calls.map((call) => call.body.ratio), ['16:9', 'adaptive', 'adaptive', '16:9']);
  assert.deepEqual(calls[1].body.content, [
    { type: 'text', text: 'motion' },
    { type: 'image_url', image_url: { url: PNG }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: JPEG_URL }, role: 'last_frame' },
  ]);
  assert.deepEqual(calls[2].body.content[1], { type: 'image_url', image_url: { url: MM_FILE }, role: 'reference_image' });
  assert.equal((await adapter.queryVideoTask(channel, third.id)).artifacts[0].url, VIDEO_URL);
  assert.equal(calls.at(-1).url.pathname, '/v2/query/video_generation/v2-3');
  const rejects = (input, expected) => assert.rejects(adapter.generateVideo(channel, {
    ...text, ...input, onDispatch: () => assert.fail('invalid request dispatched'),
  }), expected);
  await rejects({ aspect_ratio: 'adaptive' }, { code: 'parameter_unsupported' });
  await rejects({ model: 'MiniMax-H3-Lite', aspect_ratio: 'adaptive', references: [ref(PNG)] }, { code: 'parameter_unsupported' });
  await rejects({ references: [ref(PNG, 'first_frame'), ref(JPEG_URL)] }, /不能混用/);
  await rejects({ references: [ref(PNG), ref(ASSET)] }, { code: 'reference_source_unsupported' });
  assert.equal(calls.length, 5);
});

test('MiniMax CN Max-only tail exception does not affect Global Max', async () => {
  const adapter = minimax();
  const input = { model: 'MiniMax-H3-Max', prompt: 'motion', references: [ref(JPEG_URL, 'last_frame')] };
  const cn = offline('minimax-cn', 'https://api.minimax.cn', () => assert.fail('illegal request'));
  await assert.rejects(adapter.generateVideo(cn.channel, input), { code: 'reference_combination_invalid' });
  assert.equal(cn.calls.length, 0);
  const global = offline('minimax', 'https://api.minimax.io', () => ({ task_id: 'max-with-tail' }));
  await adapter.generateVideo(global.channel, input);
  assert.equal(global.calls[0].body.content[1].role, 'last_frame');
});

test('MiniMax Hailuo V1 uses distinct image-only/last-frame modes and exact parameter constraints', async () => {
  const driver = minimax();
  const { channel, calls } = offline('minimax', 'https://api.minimax.io', (_call, i) => ({ task_id: `v1-${i}` }));
  const prompt = 'move forward';
  await driver.generateVideo(channel, { model: 'MiniMax-Hailuo-2.3-Fast', prompt, references: [ref(PNG, 'first_frame')] });
  await driver.generateVideo(channel, { model: 'MiniMax-Hailuo-02', prompt, resolution: '768p', duration: 10, references: [ref(JPEG_URL, 'last_frame'), ref(PNG, 'first_frame')] });
  await driver.generateVideo(channel, { model: 'MiniMax-Hailuo-02', prompt, resolution: '1080P', references: [ref(JPEG_URL, 'last_frame')] });
  assert.deepEqual(calls.map((call) => call.url.pathname), Array(3).fill('/v1/video_generation'));
  assert.equal(calls[0].body.first_frame_image, PNG);
  assert.equal('last_frame_image' in calls[0].body, false);
  assert.deepEqual(calls[1].body, { model: 'MiniMax-Hailuo-02', prompt, duration: 10, resolution: '768P', first_frame_image: PNG, last_frame_image: JPEG_URL, prompt_optimizer: true });
  assert.equal('first_frame_image' in calls[2].body, false);
  assert.equal(calls[2].body.last_frame_image, JPEG_URL);
  const models = minimaxCatalog(channel);
  assert.deepEqual(models.find((item) => item.id === 'MiniMax-Hailuo-2.3').references.map((item) => item.role), ['first_frame']);
  assert.equal('aspect_ratio' in models.find((item) => item.id === 'MiniMax-Hailuo-2.3').parameters, false);
  await assert.rejects(driver.generateVideo(channel, { model: 'MiniMax-Hailuo-2.3-Fast', prompt }), { code: 'reference_combination_invalid' });
  await assert.rejects(driver.generateVideo(channel, { model: 'MiniMax-Hailuo-2.3', prompt, references: [ref(JPEG_URL, 'last_frame')] }), { code: 'reference_role_unsupported' });
  await assert.rejects(driver.generateVideo(channel, { model: 'MiniMax-Hailuo-02', prompt, resolution: '512P', references: [ref(JPEG_URL, 'last_frame')] }), { code: 'parameter_unsupported' });
  await assert.rejects(driver.generateVideo(channel, { model: 'MiniMax-Hailuo-02', prompt, resolution: '1080P', duration: 10 }), { code: 'parameter_unsupported' });
  assert.equal(calls.length, 3);
});

test('MiniMax known V1 task recovery queries V1 directly via model hint and classifies genuine refusal separately from timeouts', async () => {
  const driver = minimax();
  const fixture = offline('minimax', 'https://api.minimax.io', (call, i) => call.method === 'GET'
    ? { task_id: 'existing', status: 'Processing' }
    : { base_resp: { status_code: i === 2 ? 2013 : 1001, status_msg: `invalid fixture-key ${JPEG_URL}?signature=secret ${PNG}` } });
  await driver.queryVideoTask(fixture.channel, 'existing', undefined, 'MiniMax-Hailuo-02');
  assert.equal(fixture.calls[0].url.pathname, '/v1/query/video_generation');
  assert.equal(fixture.calls[0].url.searchParams.get('task_id'), 'existing');
  const input = { model: 'MiniMax-Hailuo-2.3', prompt: 'motion', onDispatch: () => {} };
  await assert.rejects(driver.generateVideo(fixture.channel, input), (error) => {
    assert.equal(error.code, '2013');
    assert.equal(error.submissionUnknown, false);
    assert.doesNotMatch(error.message, /fixture-key|signature=secret|base64,/);
    return true;
  });
  await assert.rejects(driver.generateVideo(fixture.channel, input), { code: '1001', submissionUnknown: true });
});

test('Metaso native H3 keeps mixed frame and reference roles, UUID retry, image URL input and DELETE cancellation', async () => {
  const adapter = createMetasoAdapter(new Map());
  const { channel, calls } = offline('metaso', 'https://metaso.cn', (call) => call.method === 'DELETE'
    ? { task_id: 'meta-1', status: 'cancelled' } : { task_id: 'meta-1' });
  const input = { model: 'MiniMax-H3', prompt: 'mixed', idempotencyKey: UUID, references: [ref(JPEG_URL), ref(PNG, 'first_frame'), ref(MM_FILE, 'last_frame')] };
  await adapter.generateVideo(channel, input);
  await adapter.generateVideo(channel, input);
  assert.deepEqual(calls.map((call) => call.headers.get('Idempotency-Key')), [UUID, UUID]);
  assert.deepEqual(calls[0].body, calls[1].body);
  assert.deepEqual(calls[0].body.content.slice(1), [
    { type: 'image_url', image_url: { url: PNG }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: MM_FILE }, role: 'last_frame' },
    { type: 'image_url', image_url: { url: JPEG_URL }, role: 'reference_image' },
  ]);
  assert.equal(calls[0].body.ratio, 'adaptive');
  await assert.rejects(adapter.generateVideo(channel, { ...input, prompt: 'other' }), /不能用于不同参数/);
  await assert.rejects(adapter.generateVideo(channel, { ...input, idempotencyKey: undefined, model: 'happywan' }), { code: 'reference_combination_invalid' });
  await assert.rejects(adapter.generateVideo(channel, { ...input, idempotencyKey: undefined, resolution: '2k', duration: 16 }), { code: 'parameter_unsupported' });
  await adapter.generateImage(channel, { model: 'MiniMax-H3-Image', prompt: 'image', references: [ref(PNG), ref(MM_FILE)] });
  assert.equal(calls[2].url.pathname, '/api/minimax/v2/image_generation');
  assert.deepEqual(calls[2].body.images, [{ image_url: PNG }, { image_url: MM_FILE }]);
  assert.equal((await adapter.cancelTask(channel, 'meta-1', { type: 'video' })).status, 'cancelled');
  assert.equal(calls[3].method, 'DELETE');
  assert.equal(calls[3].url.pathname, '/api/minimax/v2/video_generation/meta-1');
});

test('Ark sends fixed 2.5 frame ratio, 4k, smart duration, ordered frames and exact reference role; Seedream still accepts Data URL', async () => {
  const adapter = createVolcengineAdapter(new Map());
  const { channel, calls } = offline('volcengine', 'https://ark.cn-beijing.volces.com/api/v3', (call, index) => call.url.pathname.includes('/images/')
    ? { id: 'image-1', data: [{ url: JPEG_URL }] } : { id: `ark-${index}` });
  await adapter.generateVideo(channel, { model: seedance25, prompt: 'frames', resolution: '4K', references: [ref(JPEG_URL, 'last_frame'), ref(PNG, 'first_frame')] });
  await adapter.generateVideo(channel, { model: seedance20, prompt: 'frames', aspect_ratio: '9:16', duration: 5, references: [ref(PNG, 'first_frame')] });
  await adapter.generateVideo(channel, { model: seedanceFlash, prompt: 'references', references: [{ asset_id: 'registered-asset' }, ref(PNG)] });
  assert.equal(calls[0].url.pathname, '/api/v3/contents/generations/tasks');
  assert.equal(calls[0].body.resolution, '4k');
  assert.equal(calls[0].body.ratio, 'adaptive');
  assert.equal(calls[0].body.duration, -1);
  assert.deepEqual(calls[0].body.content.slice(1), [
    { type: 'image_url', image_url: { url: PNG }, role: 'first_frame' },
    { type: 'image_url', image_url: { url: JPEG_URL }, role: 'last_frame' },
  ]);
  assert.equal(calls[1].body.ratio, '9:16');
  assert.deepEqual(calls[2].body.content.slice(1), [ASSET, PNG].map((url) => ({ type: 'image_url', image_url: { url }, role: 'reference_image' })));
  const models = adapter.catalog(channel);
  const max = (id) => models.find((item) => item.id === id).references.find((item) => item.role === 'reference').max_items;
  assert.deepEqual([seedance25, seedanceFlash, seedance20].map(max), [30, 10, 9]);
  for (const model of [seedance25, seedanceFlash, seedance20]) {
    await assert.rejects(adapter.generateVideo(channel, { model, prompt: 'too many', references: Array.from({ length: max(model) + 1 }, () => ref(JPEG_URL)) }), { code: 'reference_count_exceeded' });
  }
  await assert.rejects(adapter.generateVideo(channel, { model: seedance25, prompt: 'fixed', aspect_ratio: '16:9', references: [ref(PNG, 'first_frame')] }), { code: 'parameter_unsupported' });
  await assert.rejects(adapter.generateVideo(channel, { model: seedance25, prompt: 'mixed', references: [ref(PNG, 'first_frame'), ref(JPEG_URL)] }), { code: 'reference_combination_invalid' });
  await adapter.generateImage(channel, { model: 'doubao-seedream-5-5-261028', prompt: 'edit', references: [PNG] });
  assert.equal(calls[3].url.pathname, '/api/v3/images/generations');
  assert.equal(calls[3].body.image, PNG);
  assert.equal(calls.length, 4);
});

test('Aliyun Wan3 and HappyWan use workspace create/query, correct media fields and OSS header without uploading', async () => {
  const adapter = createAliyunAdapter(new Map());
  const { channel, calls } = offline('aliyun', 'https://llm-fixture.cn-beijing.maas.aliyuncs.com', (call) => call.method === 'GET'
    ? { output: { task_id: 'ali-1', task_status: 'SUCCEEDED', video_url: VIDEO_URL } }
    : { output: { task_id: 'ali-1' } });
  const prompt = 'reference action';
  const model = 'wan3.0-video';
  await adapter.generateVideo(channel, { model, prompt, references: [ref(PNG), ref(ALI_OSS)] });
  const first = calls[0];
  assert.equal(first.url.href, 'https://llm-fixture.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis');
  assert.equal(first.headers.get('X-DashScope-Async'), 'enable');
  assert.equal(first.headers.get('X-DashScope-OssResourceResolve'), 'enable');
  assert.equal(first.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(first.body, { model, input: { prompt, media: [PNG, ALI_OSS].map((url) => ({ type: 'reference_image', url })) }, parameters: { resolution: '1080P', ratio: 'adaptive', duration: 5 } });
  assert.equal((await adapter.getTask(channel, 'ali-1', { model, type: 'video' })).artifacts[0].url, VIDEO_URL);
  assert.equal(calls[1].url.href, 'https://llm-fixture.cn-beijing.maas.aliyuncs.com/api/v1/tasks/ali-1');
  await adapter.generateVideo(channel, { model: 'happywan-prime', prompt, references: [ref(PNG, 'last_frame')] });
  assert.deepEqual(calls[2].body.input.media, [{ type: 'last_frame', url: PNG }]);
  assert.equal(calls[2].body.parameters.duration, -1);
  assert.equal(calls[2].headers.has('X-DashScope-OssResourceResolve'), false);
  await assert.rejects(adapter.generateVideo(channel, { model, prompt, references: [ref(PNG, 'last_frame')] }), { code: 'reference_combination_invalid' });
  await assert.rejects(adapter.generateVideo(channel, { model, prompt, references: Array.from({ length: 11 }, () => ref(JPEG_URL)) }), { code: 'reference_count_exceeded' });
  await assert.rejects(adapter.generateVideo(channel, { model, prompt, references: [ref(PNG, 'first_frame'), ref(JPEG_URL)] }), { code: 'reference_combination_invalid' });
  assert.equal(calls.length, 3);
});

test('Aliyun rejects unconfigured video and invalid OSS regional scope; Qwen keeps exact image envelopes', async () => {
  const adapter = createAliyunAdapter(new Map());
  const legacy = offline('aliyun', 'https://dashscope.aliyuncs.com/api/v1', () => ({ request_id: 'qwen-1', output: { choices: [{ message: { content: [{ image: JPEG_URL }] } }] } }));
  const video = { model: 'wan3.0-video', prompt: 'video', onDispatch: () => assert.fail('must not dispatch video') };
  await assert.rejects(adapter.generateVideo(legacy.channel, video), { code: 'channel_endpoint_required' });
  assert.equal(legacy.calls.length, 0);
  const us = offline('aliyun', 'https://fixture.us-east-1.maas.aliyuncs.com/api/v1', () => assert.fail('must not dispatch invalid OSS'));
  await assert.rejects(adapter.generateVideo(us.channel, { ...video, references: [ALI_OSS] }), { code: 'reference_source_unsupported' });
  assert.equal(us.calls.length, 0);
  const model = 'qwen-image-3.0-pro';
  await adapter.generateImage(legacy.channel, { model, prompt: 'edit', references: [PNG, JPEG_URL] });
  assert.deepEqual(legacy.calls[0].body, {
    model, input: { messages: [{ role: 'user', content: [{ image: PNG }, { image: JPEG_URL }, { text: 'edit' }] }] }, parameters: { n: 1 },
  });
  assert.equal(legacy.calls[0].url.pathname, '/api/v1/services/aigc/multimodal-generation/generation');
});

test('public SDK preflight and paid adapters agree on scene-specific fixed/default parameters and provider IDs', async () => {
  const mini = offline('minimax', 'https://api.minimax.io', (call) => call.url.pathname.includes('/images/')
    ? { data: [{ url: JPEG_URL }] } : { task_id: 'sdk-minimax' });
  const minimaxClient = createCreatorClient({ provider: 'minimax', apiKey: 'fixture-key', fetch: mini.channel.fetchImpl });
  await minimaxClient.generateImage({ model: 'MiniMax-H3-Image', prompt: 'edit', size: '1024x1536', references: [{ file_id: '12345' }] });
  assert.deepEqual(mini.calls[0].body, { model: 'MiniMax-H3-Image', prompt: 'edit', n: 1, size: '1024x1536', response_format: 'url', images: [{ image_url: MM_FILE }] });
  await minimaxClient.generateVideo({ model: 'MiniMax-H3', prompt: 'frames', references: [ref(JPEG_URL, 'first_frame')] });
  assert.equal(mini.calls[1].body.ratio, 'adaptive');
  await minimaxClient.generateVideo({ model: 'MiniMax-H3', prompt: 'references', references: [ref(JPEG_URL)] });
  assert.equal(mini.calls[2].body.ratio, 'adaptive');

  const ark = offline('volcengine', 'https://ark.cn-beijing.volces.com/api/v3', () => ({ id: 'sdk-ark' }));
  const arkClient = createCreatorClient({ provider: 'volcengine', apiKey: 'fixture-key', fetch: ark.channel.fetchImpl });
  await arkClient.generateVideo({ model: seedance25, prompt: 'frames', references: [ref(JPEG_URL, 'first_frame')] });
  assert.equal(ark.calls[0].body.duration, -1);
  assert.equal(ark.calls[0].body.ratio, 'adaptive');

  const aliyun = offline('aliyun', 'https://llm-fixture.cn-beijing.maas.aliyuncs.com/api/v1', () => ({ output: { task_id: 'sdk-aliyun' } }));
  const aliClient = createCreatorClient({ provider: 'aliyun', apiKey: 'fixture-key', baseUrl: aliyun.channel.baseUrl, fetch: aliyun.channel.fetchImpl });
  await aliClient.generateVideo({ model: 'happywan', prompt: 'references', references: [ALI_OSS] });
  assert.equal(aliyun.calls[0].headers.get('X-DashScope-OssResourceResolve'), 'enable');
  assert.equal(aliyun.calls[0].body.parameters.duration, -1);
});
