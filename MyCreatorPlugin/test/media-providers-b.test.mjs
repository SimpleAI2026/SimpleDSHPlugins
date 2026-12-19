import assert from 'node:assert/strict';
import test from 'node:test';
import { createBaiduAdapter } from '../src/host/creator_api_sdk/providers/baidu.ts';
import { createGoogleAdapter } from '../src/host/creator_api_sdk/providers/google.ts';
import { createKlingAdapter } from '../src/host/creator_api_sdk/providers/kling.ts';
import { createOpenAiAdapter } from '../src/host/creator_api_sdk/providers/openai.ts';
import { createTencentAdapter } from '../src/host/creator_api_sdk/providers/tencent.ts';
import { createViduAdapter } from '../src/host/creator_api_sdk/providers/vidu.ts';
import { createZhipuAdapter } from '../src/host/creator_api_sdk/providers/zhipu.ts';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+WMpIAAAAASUVORK5CYII=';
const INLINE = `data:image/png;base64,${PNG}`;
const publicImage = (name) => `https://cdn.example/${name}.png`;
const ref = (url, role = 'reference', extra = {}) => ({ url, role, type: 'image', ...extra });
const channels = {
  kling: 'https://api-beijing.klingai.com',
  vidu: 'https://api.vidu.cn',
  zhipu: 'https://open.bigmodel.cn/api',
  tencent: 'https://tokenhub.tencentmaas.com',
  baidu: 'https://qianfan.baidubce.com',
  google: 'https://generativelanguage.googleapis.com',
  openai: 'https://api.openai.com',
  siliconflow: 'https://api.siliconflow.cn/v1',
};

function fixture(factory, provider, options = {}) {
  const calls = [];
  const dispatched = [];
  const channel = {
    id: provider, name: provider, driver: provider, provider, baseUrl: channels[provider],
    apiKey: 'fixture-secret', enabled: true, models: [],
    authScheme: provider === 'google' ? 'google' : provider === 'vidu' ? 'token' : 'bearer',
    ...options.channel,
    fetchImpl: async (url, init) => {
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      calls.push({ url: new URL(url), body, init });
      return Response.json(options.respond?.(calls.at(-1)) ?? { task_id: `task-${calls.length}` });
    },
  };
  const adapter = factory(new Map());
  const invoke = (kind, params) => adapter[kind](channel, {
    prompt: 'fixture prompt', onDispatch: () => { dispatched.push(calls.length); }, ...params,
  });
  return {
    calls, dispatched, catalog: () => adapter.catalog(channel),
    image: (params) => invoke('generateImage', params),
    video: (params) => invoke('generateVideo', params),
    task: (id, opts) => adapter.getTask(channel, id, opts),
  };
}

test('Kling Omni preserves image order, IDs and official create/query envelopes', async () => {
  const f = fixture(createKlingAdapter, 'kling', {
    respond: ({ init }) => init.method === 'POST' ? { data: { id: 'kling-1', status: 'submitted' } }
      : { data: [{ id: 'kling-1', status: 'succeeded', outputs: [
        { type: 'audio', mp3_url: 'https://cdn.example/audio.mp3' },
        { type: 'video', url: 'https://cdn.example/out.mp4' },
      ] }] },
  });
  const model = 'kling-4.0';
  const created = await f.video({ model, references: [ref(publicImage('a')), ref(publicImage('end'), 'last_frame'), ref(publicImage('b')), ref(publicImage('start'), 'first_frame')] });
  assert.equal(created.id, 'kling-1');
  assert.equal(f.calls[0].url.pathname, '/omni-video/kling-4.0');
  assert.deepEqual(f.calls[0].body.contents, [
    { type: 'prompt', text: 'fixture prompt' },
    { type: 'first_frame', url: publicImage('start') },
    { type: 'refer_image', url: publicImage('a'), id: 'image_1' },
    { type: 'refer_image', url: publicImage('b'), id: 'image_2' },
    { type: 'last_frame', url: publicImage('end') },
  ]);
  const result = await f.task(created.id, { type: 'video' });
  assert.deepEqual(result.artifacts.map((artifact) => artifact.url), ['https://cdn.example/out.mp4']);
  assert.equal(f.calls[1].url.searchParams.get('task_ids'), created.id);
});

test('Kling counts all image roles together and will not guess Base64 syntax', async () => {
  const f = fixture(createKlingAdapter, 'kling');
  const model = 'kling-4.0';
  await assert.rejects(f.video({ model, references: [...Array.from({ length: 9 }, (_, i) => ref(publicImage(`ref-${i}`))), ref(publicImage('start'), 'first_frame'), ref(publicImage('end'), 'last_frame')] }), { code: 'reference_count_exceeded' });
  await assert.rejects(f.image({ model, references: [ref(INLINE)] }), { code: 'reference_source_unsupported' });
  assert.deepEqual([f.calls.length, f.dispatched.length], [0, 0]);
});

test('Vidu chooses the exact model route and keeps ordered images and inline bytes', async () => {
  const f = fixture(createViduAdapter, 'vidu');
  await f.video({ model: 'viduq3-pro' });
  await f.video({ model: 'viduq3-pro', references: [ref(INLINE, 'first_frame')] });
  await f.video({ model: 'viduq3-pro', references: [ref(publicImage('end'), 'last_frame'), ref(INLINE, 'first_frame')] });
  await f.video({ model: 'viduq3-turbo', duration: 4, aspect_ratio: 'auto', references: [ref(INLINE), ref(publicImage('actor'))] });
  await f.video({ model: 'viduq2-pro', references: [ref(publicImage('actor'))] });
  await f.video({ model: 'viduq4-preview', references: [ref(publicImage('actor'))] });
  await f.video({ model: 'viduq1-classic', references: [ref(publicImage('start'), 'first_frame')] });
  assert.deepEqual(f.calls.map(({ url }) => url.pathname), [
    '/ent/v2/text2video', '/ent/v2/img2video', '/ent/v2/start-end2video', '/ent/v2/reference2video',
    '/ent/v2/reference2video', '/ent/v2/reference2video', '/ent/v2/img2video',
  ]);
  assert.deepEqual(f.calls.slice(0, 4).map(({ body }) => body.images), [undefined, [INLINE], [INLINE, publicImage('end')], [INLINE, publicImage('actor')]]);
  assert.equal(f.calls[2].body.aspect_ratio, undefined);
  assert.equal(f.calls[3].body.aspect_ratio, 'auto');
  assert.equal(f.calls[3].init.headers.Authorization, 'Token fixture-secret');
  await f.image({ model: 'viduq2' });
  await f.image({ model: 'viduq1', references: [ref(INLINE)] });
  assert.equal(f.calls[7].body.images, undefined);
  assert.deepEqual(f.calls[8].body.images, [INLINE]);
  assert.ok(!f.catalog().find((model) => model.id === 'viduq3-pro').references.some((r) => r.role === 'reference'));
});

test('Vidu rejects role mismatches instead of accidentally falling back to text generation', async () => {
  const f = fixture(createViduAdapter, 'vidu');
  for (const [model, references, code] of [
    ['viduq3-pro', [ref(INLINE)], 'reference_role_unsupported'],
    ['viduq2-turbo', [], 'reference_required'],
    ['viduq4-preview', [], 'reference_required'],
    ['viduq4-preview', [ref(INLINE, 'first_frame'), ref(INLINE, 'last_frame')], 'reference_role_unsupported'],
    ['viduq3-turbo', [ref(INLINE, 'last_frame')], 'reference_combination_invalid'],
    ['viduq3-turbo', [ref(INLINE, 'first_frame'), ref(publicImage('ordinary'))], 'reference_combination_invalid'],
    ['viduq4-preview', Array.from({ length: 8 }, (_, i) => ref(publicImage(`q4-${i}`))), 'reference_count_exceeded'],
  ]) await assert.rejects(f.video({ model, references }), { code });
  await assert.rejects(f.image({ model: 'viduq1' }), { code: 'reference_required' });
  assert.deepEqual([f.calls.length, f.dispatched.length], [0, 0]);
});

test('BigModel implements ordered CogVideo frames and ordinary Vidu reference arrays', async () => {
  const f = fixture(createZhipuAdapter, 'zhipu');
  await f.video({ model: 'vidu2-reference', duration: 4, aspect_ratio: '9:16', size: '1280x720', references: [ref(INLINE), ref(publicImage('second'))] });
  await f.video({ model: 'cogvideox-3', references: [ref(INLINE, 'first_frame')] });
  const [first, last] = [publicImage('start'), publicImage('end')];
  await f.video({ model: 'cogvideox-3', references: [ref(last, 'last_frame'), ref(first, 'first_frame')] });
  await f.video({ model: 'vidu2-start-end', references: [ref(last, 'last_frame'), ref(INLINE, 'first_frame')] });
  assert.deepEqual(f.calls.map(({ body }) => body.image_url), [[INLINE, publicImage('second')], INLINE, [first, last], [INLINE, last]]);
  assert.deepEqual(f.calls[0].body, { model: 'vidu2-reference', prompt: 'fixture prompt', image_url: [INLINE, publicImage('second')], size: '1280x720', aspect_ratio: '9:16', duration: 4 });
  assert.ok(f.calls.every(({ body }) => !('images' in body)));
  const attempts = f.calls.length;
  await assert.rejects(f.video({ model: 'vidu2-reference' }), { code: 'reference_required' });
  await assert.rejects(f.video({ model: 'vidu2-reference', references: Array.from({ length: 4 }, (_, i) => ref(publicImage(`ref-${i}`))) }), { code: 'reference_count_exceeded' });
  await assert.rejects(f.video({ model: 'cogvideox-3', references: [ref(INLINE, 'first_frame'), ref(last, 'last_frame')] }), { code: 'reference_source_unsupported' });
  await assert.rejects(f.image({ model: 'glm-image', references: [ref(INLINE)] }), { code: 'reference_role_unsupported' });
  assert.deepEqual([f.calls.length, f.dispatched.length], [attempts, attempts]);
});

test('Tencent Hunyuan sends separate fields for local and public first frames', async () => {
  const f = fixture(createTencentAdapter, 'tencent', {
    respond: ({ url }) => url.pathname.includes('hunyuan-image') ? { id: 'image', choices: [{ message: { image: { url: publicImage('output') } } }] } : undefined,
  });
  const model = 'hy-video-v1.5';
  await f.video({ model, aspect_ratio: '9:16' });
  await f.video({ model, references: [ref(INLINE, 'first_frame')] });
  await f.video({ model, references: [ref(publicImage('start'), 'first_frame')] });
  assert.deepEqual(f.calls.map(({ body }) => [body.aspect_ratio, body.image, body.image_url, body.duration, body.resolution]), [
    ['9:16', undefined, undefined, 5, '720p'],
    [undefined, INLINE, undefined, 5, '720p'],
    [undefined, undefined, publicImage('start'), 5, '720p'],
  ]);
  await f.image({ model: 'hy-image-v3.5-preview', references: [ref(INLINE)] });
  assert.deepEqual(f.calls[3].body.messages[0].content[1], { type: 'image_url', image_url: { url: INLINE } });
  await assert.rejects(f.video({ model, references: [ref(INLINE)] }), { code: 'reference_role_unsupported' });
  await assert.rejects(f.video({ model, aspect_ratio: '16:9', references: [ref(INLINE, 'first_frame')] }), { code: 'invalid_model_parameter' });
  assert.equal(f.calls.length, 4);
});

test('Baidu requires valid structured personas and shots, not generic refs', async () => {
  const f = fixture(createBaiduAdapter, 'baidu');
  const model = 'ernie-wizshot-me';
  const providerOptions = {
    personas: { Alice: { avatar_url: publicImage('alice'), mid: 'https://cdn.example/voice.wav', identity: 'host', temperament: 'calm' } },
    fragments: [{ shots: [{ camera_settings: { camera_movement: 'close-up', shot_image: publicImage('scene') }, characters: 'Alice', segments: [{ character_speaker: 'Alice', production_elements: { dialog: 'Welcome to the show.' } }] }] }],
  };
  await assert.rejects(f.video({ model }), { code: 'advanced_input_required' });
  await assert.rejects(f.video({ model, providerOptions: { ...providerOptions, fragments: [{ shots: [] }] } }), { code: 'advanced_input_required' });
  await assert.rejects(f.video({ model, providerOptions, references: [ref(INLINE, 'first_frame')] }), { code: 'reference_role_unsupported' });
  const inlineShot = structuredClone(providerOptions);
  inlineShot.fragments[0].shots[0].camera_settings.shot_image = INLINE;
  await assert.rejects(f.video({ model, providerOptions: inlineShot }), { code: 'reference_source_unsupported' });
  await assert.rejects(f.image({ model: 'musesteamer-air-image', references: [ref(publicImage('mock'))] }), { code: 'reference_role_unsupported' });
  assert.deepEqual([f.calls.length, f.dispatched.length], [0, 0]);
  await f.video({ model, providerOptions });
  assert.deepEqual(f.calls[0].body, { model, scene_type: 'podcast', ...providerOptions });
});

test('Gemini image items carry bare bytes and MIME or HTTPS uri and MIME', async () => {
  const f = fixture(createGoogleAdapter, 'google', {
    respond: ({ body }) => {
      const video = body.response_format.type === 'video';
      return { id: 'gemini', steps: [{ type: 'model_output', content: [{ type: video ? 'video' : 'image', mime_type: video ? 'video/mp4' : 'image/png', data: PNG }] }] };
    },
  });
  const model = 'gemini-nano-banana-3';
  const filesUri = 'https://generativelanguage.googleapis.com/v1beta/files/example';
  await f.image({ model, references: [ref(INLINE), ref(publicImage('thing')), ref(filesUri, 'reference', { mime_type: 'image/jpeg' })] });
  assert.deepEqual(f.calls[0].body.input, [
    { type: 'image', data: PNG, mime_type: 'image/png' },
    { type: 'image', uri: publicImage('thing'), mime_type: 'image/png' },
    { type: 'image', uri: filesUri, mime_type: 'image/jpeg' },
    { type: 'text', text: 'fixture prompt' },
  ]);
  const videoModel = 'gemini-omni-1.2-flash';
  await f.video({ model: videoModel, references: [ref(filesUri, 'last_frame', { mime_type: 'image/jpeg' }), ref(INLINE, 'first_frame')] });
  assert.deepEqual(f.calls[1].body.input.slice(0, 2), [
    { type: 'image', data: PNG, mime_type: 'image/png' },
    { type: 'image', uri: filesUri, mime_type: 'image/jpeg' },
  ]);
  await f.video({ model: videoModel, references: [ref(publicImage('subject'))] });
  await f.video({ model: videoModel });
  assert.deepEqual(f.calls.slice(1).map(({ body }) => body.generation_config?.video_config.task), ['image_to_video', 'reference_to_video', undefined]);
  assert.equal(f.calls[1].init.headers['Api-Revision'], '2026-05-20');
  assert.equal(f.calls[1].init.headers['x-goog-api-key'], 'fixture-secret');
  await assert.rejects(f.video({ model: videoModel, duration: 11, references: [ref(INLINE, 'first_frame'), ref(publicImage('end'), 'last_frame')] }), { code: 'invalid_model_parameter' });
  await assert.rejects(f.video({ model: videoModel, references: [ref(INLINE, 'first_frame'), ref(publicImage('subject'))] }), { code: 'reference_combination_invalid' });
  await assert.rejects(f.image({ model, references: [ref(filesUri)] }), { code: 'reference_source_unsupported' });
  assert.equal(f.calls.length, 4);
});

test('OpenAI keeps local images as multipart and uses official JSON for public URL or file ID', async () => {
  const model = 'gpt-image-2.6-flare';
  const f = fixture(createOpenAiAdapter, 'openai', { respond: () => ({ data: [{ b64_json: PNG }] }) });
  await f.image({ model, size: '1536x1024', quality: 'high', references: [ref(INLINE), ref(INLINE)] });
  const part = f.calls[0];
  assert.equal(part.url.pathname, '/v1/images/edits');
  const form = await new Response(part.body, { headers: part.init.headers }).formData();
  assert.equal(form.get('size'), '1536x1024');
  assert.equal(form.get('quality'), 'high');
  const files = form.getAll('image[]');
  assert.deepEqual(files.map((file) => [file.name, file.type]), [['reference-1.png', 'image/png'], ['reference-2.png', 'image/png']]);
  assert.deepEqual(Buffer.from(await files[0].arrayBuffer()), Buffer.from(PNG, 'base64'));
  await f.image({ model, references: [ref(INLINE), ref(publicImage('image')), { file_id: 'file-fixture' }] });
  assert.deepEqual(f.calls[1].body.images, [{ image_url: INLINE }, { image_url: publicImage('image') }, { file_id: 'file-fixture' }]);
  assert.deepEqual(f.dispatched, [0, 1]);
});

test('OpenAI compatible and native SiliconFlow are text-only; preflight never dispatches private assets', async () => {
  const model = 'gpt-image-2.6-flare';
  const custom = fixture(createOpenAiAdapter, 'openai', { channel: { models: [model], baseUrl: 'https://custom.example/v1' }, respond: () => ({ data: [{ b64_json: PNG }] }) });
  const silk = fixture(createOpenAiAdapter, 'siliconflow', { channel: { models: ['Kwai-Kolors/Kolors'] }, respond: () => ({ images: [{ url: publicImage('output') }] }) });
  const official = fixture(createOpenAiAdapter, 'openai');
  assert.deepEqual(custom.catalog()[0].references, []);
  assert.deepEqual(silk.catalog()[0].references, []);
  await assert.rejects(custom.image({ model, references: [ref(INLINE)] }), { code: 'reference_role_unsupported' });
  await assert.rejects(silk.image({ model: 'Kwai-Kolors/Kolors', references: [ref(INLINE)] }), { code: 'reference_role_unsupported' });
  await assert.rejects(official.image({ model, references: [ref('http://127.0.0.1:123/secret.png')] }), { code: 'reference_source_unsupported' });
  assert.equal(official.dispatched.length + silk.dispatched.length + custom.dispatched.length, 0);
  await custom.image({ model, size: '1024x1024' });
  assert.equal(custom.calls[0].body.size, '1024x1024');
  await silk.image({ model: 'Kwai-Kolors/Kolors', size: '1024x1024' });
  assert.equal(silk.calls[0].body.image_size, '1024x1024');
  assert.equal(silk.calls[0].url.pathname, '/v1/images/generations');
  assert.equal(silk.calls[0].body.images, undefined);
});
