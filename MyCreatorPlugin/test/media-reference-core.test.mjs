import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertPublicReferenceUrl,
  inlineReferences,
  parseImageDataUrl,
  toReferences,
} from '../src/host/creator_api_sdk/core/references.ts';
import { request } from '../src/host/creator_api_sdk/core/request.ts';
import { referenceUrls } from '../src/host/creator_api_sdk/providers/helpers.ts';
import { createMoteDriver } from '../src/host/channels/mote.ts';

const png = 'data:image/png;base64,iVBORw0KGgo=';
const channel = { name: 'test', baseUrl: 'https://api.example.test', apiKey: 'test-key' };
const response = (value, status) => new Response(JSON.stringify(value), { status });

test('reference normalization preserves provider URI, type, MIME, role and order without fetching', async () => {
  const references = toReferences([
    png,
    'mm_file://test-file',
    { role: 'reference_audio', url: 'https://cdn.example.test/audio.wav', mime_type: 'audio/wav' },
    { role: 'first-frame', url: 'asset://test-asset' },
    { role: 'last', url: 'oss://dashscope-instant/reference.jpg' },
    { type: 'image', file_id: 'file-test' },
    { asset_id: 'asset-test' },
    'legacy-bare-file',
  ]);
  assert.deepEqual(references, [
    { role: 'reference', type: 'image', url: png },
    { role: 'reference', type: 'image', url: 'mm_file://test-file' },
    { role: 'reference', type: 'audio', url: 'https://cdn.example.test/audio.wav', mime_type: 'audio/wav' },
    { role: 'first_frame', type: 'image', url: 'asset://test-asset' },
    { role: 'last_frame', type: 'image', url: 'oss://dashscope-instant/reference.jpg' },
    { role: 'reference', type: 'image', file_id: 'file-test' },
    { role: 'reference', type: 'image', asset_id: 'asset-test' },
    { role: 'reference', type: 'image', file_id: 'legacy-bare-file' },
  ]);
  assert.deepEqual(await inlineReferences(references), { references, inlined: 0 });
  assert.equal(parseImageDataUrl(png).byteLength, 8);
  assert.throws(() => referenceUrls(references), { code: 'reference_source_unsupported' });
  assert.deepEqual(referenceUrls(references, 'first_frame'), [references[3]]);
});

test('normalization rejects ambiguous, malformed and local sources without echoing data', async () => {
  for (const url of [
    'http://localhost./signed?token=secret', 'https://127.0.0.1/test', 'http://[::1]/test',
    'http://[::ffff:7f00:1]/test', 'https://[fc00::1]/test', 'https://169.254.169.254/test',
    'http://10.2.3.4/test', 'https://service.internal/test', 'http://printer/test',
    'https://cdn.example.test/dsh/api/mycreator/asset?path=secret',
    'https://cdn.example.test/dsh/api/%6dycreator/asset?path=secret',
    'https://user:secret@cdn.example.test/secret', 'file:///secret', 'blob:https://cdn.example.test/secret',
    '/api/mycreator/asset?path=secret', 'ftp://cdn.example.test/secret', 'oss://other-bucket/secret',
  ]) {
    await assert.rejects(inlineReferences([{ url }]), (error) => (
      error.code === 'reference_source_unsupported' && error.submissionUnknown === false && !error.message.includes('secret')
    ));
  }
  assert.doesNotThrow(() => assertPublicReferenceUrl('https://cdn.example.test/pic?t=example'));
  for (const input of [
    null, 'file-id', [{}], [{ url: png, file_id: 'some-file' }], [{ role: 'not-a-role', url: png }],
    [{ role: 'first_frame', type: 'audio', url: png }], [{ mime_type: 'image/jpeg', url: png }],
    ['data:image/svg+xml;base64,AAAA'], ['data:image/png;base64,AAA==='], ['data:image/png;base64,A'],
  ]) assert.throws(() => toReferences(input));
});

test('case-insensitive carriers have canonical lowercase prefixes without changing image bytes or signed URL data', () => {
  const rows = toReferences([
    { url: 'DATA:IMAGE/JPG;BASE64,iVBORw0KGgo=', mime_type: 'image/jpeg' },
    'HTTPS://CDN.example.test/AbC%2F%20.JPG?Sig=CaSe%3d',
    'ASSET://AbCd',
    'OSS://DASHSCOPE-INSTANT/Example%20Case.jpg',
  ]);
  assert.deepEqual(rows.map((row) => row.url), [
    'data:image/jpeg;base64,iVBORw0KGgo=',
    'https://CDN.example.test/AbC%2F%20.JPG?Sig=CaSe%3d',
    'asset://AbCd',
    'oss://dashscope-instant/Example%20Case.jpg',
  ]);
});

test('JSON enforces UTF-8 request bytes immediately before dispatch and has no implicit 4 MiB limit', async () => {
  const body = { prompt: '上海' };
  const numBytes = Buffer.byteLength(JSON.stringify(body));
  const events = [];
  const sdk = { ...channel, fetchImpl: async (_url, init) => {
    events.push('fetch');
    assert.equal(init.redirect, 'manual');
    return response({ length: Buffer.byteLength(init.body) }, 200);
  } };
  const onDispatch = () => { events.push('dispatch'); };
  await assert.rejects(request(sdk, '/create', { method: 'POST', body, onDispatch, maxBodyBytes: numBytes - 1 }), {
    code: 'media_request_too_large', submissionUnknown: false,
  });
  assert.deepEqual(events, []);
  assert.deepEqual(await request(sdk, '/create', { method: 'POST', body, onDispatch, maxBodyBytes: numBytes }), { length: numBytes });
  assert.deepEqual(events, ['dispatch', 'fetch']);
  const large = { value: 'x'.repeat(4 * 1024 * 1024 + 2) };
  assert.equal((await request(sdk, '/create', { method: 'POST', body: large, onDispatch })).length, Buffer.byteLength(JSON.stringify(large)));
});

test('multipart budget includes boundaries and exactly the serialized bytes are sent', async () => {
  const form = new FormData();
  form.append('prompt', '上海');
  form.append('image[]', new Blob([Uint8Array.of(1, 2, 3)], { type: 'image/png' }), '示例.png');
  let dispatches = 0;
  let fetches = 0;
  const sdk = { ...channel, fetchImpl: async (_url, init) => {
    fetches += 1;
    assert.match(init.headers['Content-Type'], /^multipart\/form-data; boundary=/);
    const data = await new Response(init.body, { headers: init.headers }).formData();
    assert.equal(data.get('prompt'), '上海');
    assert.equal(data.get('image[]').name, '示例.png');
    assert.deepEqual(new Uint8Array(await data.get('image[]').arrayBuffer()), Uint8Array.of(1, 2, 3));
    return response({ length: init.body.size }, 200);
  } };
  const options = { method: 'POST', body: form, onDispatch: () => { dispatches += 1; } };
  await assert.rejects(request(sdk, '/edit', { ...options, maxBodyBytes: 64 }), { code: 'media_request_too_large' });
  assert.equal(dispatches, 0);
  const { length } = await request(sdk, '/edit', { ...options, maxBodyBytes: 4096 });
  assert.ok(length > 64);
  assert.equal(dispatches, 1);
  assert.equal(fetches, 1);
  await assert.rejects(request(sdk, '/edit', { ...options, maxBodyBytes: length - 1 }), { code: 'media_request_too_large' });
  assert.equal(dispatches, 1);
});

test('only certain rejections are definite after dispatch; never retry paid mutations', async () => {
  for (const [status, unknown] of [[400, false], [413, false], [429, false], [307, true], [408, true], [409, true], [425, true], [500, true]]) {
    let dispatches = 0;
    let fetches = 0;
    const sdk = { ...channel, fetchImpl: async () => {
      fetches += 1;
      return response({ error: { code: 'test_error', message: `Secret test-key with ${png} and https://cdn.example.test/pic?sig=hidden` } }, status);
    } };
    await assert.rejects(request(sdk, '/create', { method: 'POST', body: { refs: [png] }, retries: 2, onDispatch: () => { dispatches += 1; } }), (error) => {
      assert.equal(error.httpStatus, status);
      assert.equal(error.submissionUnknown, unknown);
      assert.doesNotMatch(error.message, /test-key|iVBORw0KGgo|sig|hidden/);
      return true;
    });
    assert.equal(dispatches, 1);
    assert.equal(fetches, 1);
  }
  const lost = { ...channel, fetchImpl: async () => { throw new Error('lost'); } };
  await assert.rejects(request(lost, '/create', { method: 'POST', onDispatch() {} }), { submissionUnknown: true });
  const invalid = { ...channel, fetchImpl: async () => new Response('not JSON', { status: 200 }) };
  await assert.rejects(request(invalid, '/create', { method: 'POST', onDispatch() {} }), {
    code: 'upstream_invalid_response', submissionUnknown: true,
  });
});

test('abort after bookkeeping but before dispatch is known and performs no outbound call', async () => {
  const controller = new AbortController();
  const sdk = { ...channel, fetchImpl: async () => assert.fail('cancelled before fetch') };
  await assert.rejects(request(sdk, '/create', {
    method: 'POST', signal: controller.signal, onDispatch: () => controller.abort(),
  }), { name: 'AbortError', submissionUnknown: false });
});

test('legacy Mote preserves supported typed input and rejects private or foreign URI before dispatch', async () => {
  const calls = [];
  const driver = createMoteDriver({
    request: async (_channel, path, options) => {
      calls.push({ path, options });
      await options.onDispatch?.();
      return { id: 'task-1' };
    },
    settle: async (task) => task,
  });
  let dispatches = 0;
  const onDispatch = () => { dispatches += 1; };
  await assert.rejects(driver.generateVideo(channel, { references: ['http://localhost/picture'], onDispatch }), { code: 'reference_source_unsupported' });
  await assert.rejects(driver.generateVideo(channel, { references: ['asset://foreign-id'], onDispatch }), { code: 'reference_source_unsupported' });
  assert.equal(calls.length, 0);
  await driver.generateVideo(channel, { references: [{ role: 'first_frame', url: png }, { asset_id: 'legacy-asset' }], onDispatch });
  assert.deepEqual(calls[0].options.body.references, [
    { role: 'first_frame', type: 'image', url: png },
    { role: 'reference', type: 'image', asset_id: 'legacy-asset' },
  ]);
  assert.equal(dispatches, 1);
});
