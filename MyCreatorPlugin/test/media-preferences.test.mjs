import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMediaPreferencesStore, mediaProfileStateDir } from '../src/host/config/media-preferences.ts';
import { savedMediaParameters } from '../src/shared/media-preferences.ts';
import { mediaContractFor, mediaInputIssue, referenceControls, resolveMediaParameters } from '../src/host/creator_api_sdk/core/media-capabilities.ts';
import { resolveModelChoice } from '../src/client/domain/model-capabilities.ts';
import { editableOwnedImage } from '../src/client/domain/media-reference-input.ts';
import { createCreatorClient, listProviderPresets } from '../src/host/creator_api_sdk/index.ts';

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'mycreator-media-preferences-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('media preferences survive reopening and isolate Profiles even with shared stateDir', async (t) => {
  const root = await workspace(t);
  const dirA = mediaProfileStateDir(root, { DSH_PROFILE_DIR: '/profile/a' });
  const dirB = mediaProfileStateDir(root, { DSH_PROFILE_DIR: '/profile/b' });
  assert.equal(mediaProfileStateDir(root, { DSH_PROFILE_DIR: '/profile/b', DSH_PROFILE: 'b' }, { dir: '/profile/a', name: 'a' }), dirA);
  assert.notEqual(mediaProfileStateDir(root, {}, { dir: '/profile/a', name: 'a' }), mediaProfileStateDir(root, {}, { dir: '/profile/b', name: 'b' }));
  const first = createMediaPreferencesStore(dirA);
  const otherWindow = createMediaPreferencesStore(dirA);
  first.write({ kind: 'image', modelKey: 'a::image-01', select: true, scene: 'text', params: { aspectRatio: '16:9', imageCount: 4 } });
  otherWindow.write({ kind: 'video', modelKey: 'movie::v', select: true, scene: 'reference', params: { duration: 8, aspectRatio: 'adaptive' } });
  first.write({ kind: 'video', modelKey: 'movie::v', scene: 'text', params: { aspectRatio: '16:9', generateAudio: false } });
  otherWindow.write({ kind: 'image', modelKey: 'b::image-01', select: true, params: { imageCount: 2 } });
  const restored = createMediaPreferencesStore(dirA).read();
  assert.equal(restored.image.lastModelKey, 'b::image-01');
  assert.equal(restored.video.lastModelKey, 'movie::v');
  assert.deepEqual(savedMediaParameters(restored, 'image', 'a::image-01', 'text'), { imageCount: 4, aspectRatio: '16:9' });
  assert.deepEqual(savedMediaParameters(restored, 'video', 'movie::v', 'reference'), { aspectRatio: 'adaptive', duration: 8, generateAudio: false });
  assert.equal(savedMediaParameters(restored, 'video', 'movie::v', 'text').aspectRatio, '16:9');
  assert.deepEqual(createMediaPreferencesStore(dirB).read().image.byModel, {});
  assert.ok(!JSON.stringify(restored).includes('/profile/'));
});

test('media preferences reject undeclared values and degrade on broken files', async (t) => {
  const root = await workspace(t);
  const directory = join(root, 'prefs');
  const store = createMediaPreferencesStore(directory);
  await mkdir(directory);
  await writeFile(join(directory, 'preferences.v1.json'), '{truncated');
  assert.equal(store.read().video.lastModelKey, '');
  assert.throws(() => store.write({ kind: 'video', modelKey: 'p::m', params: { apiKey: 'secret' } }), { code: 'media_preferences_invalid' });
  assert.throws(() => store.write({ kind: 'image', modelKey: 'p::https://secret', select: true }), { code: 'media_preferences_invalid' });
  assert.throws(() => store.write({ kind: 'image', modelKey: 'p::m', params: { imageCount: 30, duration: -9999 } }), { code: 'media_preferences_invalid' });
  store.write({ kind: 'image', modelKey: 'p::m', params: { imageCount: 2 } });
  assert.ok(!(await readFile(join(directory, 'preferences.v1.json'), 'utf8')).includes('secret'));
  const notDir = join(directory, 'preferences.v1.json');
  assert.throws(() => createMediaPreferencesStore(notDir).write({ kind: 'video', modelKey: 'p::m', select: true }), { code: 'media_preferences_unavailable' });
});

const ref = (role) => ({ role, type: 'image', url: 'https://example.test/a.png' });
const video = (id, provider = 'minimax') => ({ id, provider, channelId: provider, type: 'video', references: ['reference', 'first_frame', 'last_frame'].map((role) => ({ role, type: 'image', max_items: role === 'reference' ? 9 : 1 })), parameters: {
  aspect_ratio: { enum: ['adaptive', '1:1', '16:9'], default: 'adaptive' }, resolution: { enum: ['768P', '1080P'], default: '768P' }, duration: { enum: [6, 10], default: 10 },
} });

test('shared capability rules isolate providers and compute role/scene-specific options', () => {
  const model = video('MiniMax-H3');
  assert.equal(resolveMediaParameters(model, 'text', { aspectRatio: 'adaptive' }).params.aspect_ratio, '16:9');
  assert.equal(resolveMediaParameters(model, 'reference', {}).params.aspect_ratio, 'adaptive');
  assert.equal(resolveMediaParameters(model, 'pair', {}).params.aspect_ratio, undefined);
  assert.equal(mediaInputIssue(model, [ref('first_frame'), ref('reference')]).key, 'issueFramesAndRefs');
  assert.equal(mediaInputIssue(video('MiniMax-H3', 'metaso'), [ref('first_frame'), ref('reference')]), null);
  assert.equal(mediaInputIssue(video('MiniMax-H3-Max', 'minimax-cn'), [ref('last_frame')]).key, 'issueLastFrameNeedsFirst');
  assert.equal(mediaInputIssue(video('MiniMax-H3-Max'), [ref('last_frame')]), null);
  assert.equal(resolveMediaParameters(video('MiniMax-Hailuo-02'), 'pair', { resolution: '1080p', duration: 10 }).params.duration, 6);
  const noMetadata = { id: 'unknown', channelId: 'private', type: 'video' };
  assert.deepEqual(resolveMediaParameters(noMetadata, 'text', {}).params, {});
  assert.equal(referenceControls(noMetadata).maxRefs, 0);
  assert.equal(referenceControls(noMetadata).first, false);
});

test('unavailable composite model never matches another channel by model name', () => {
  const x = { id: 'same', channelId: 'x', type: 'video' };
  const y = { id: 'same', channelId: 'y', type: 'video' };
  const z = { id: 'default', channelId: 'z', type: 'video' };
  const models = { image: [], video: [x, y, z] };
  assert.equal(resolveModelChoice(models, 'video', null, 'y::same', null).model, y);
  assert.deepEqual(resolveModelChoice(models, 'video', null, 'dropped::same', { videoModel: 'default', videoChannelId: 'z' }), { model: z, fallback: true });
  assert.equal(mediaContractFor(video('wan3.0-video', 'aliyun'), { baseUrl: 'https://dashscope.aliyuncs.com/api/v1' }).status, 'requires_configuration');
});

test('all native rows expose documented contract status without revealing config or fabricating image roles', () => {
  for (const preset of listProviderPresets()) {
    const client = createCreatorClient({ provider: preset.id, apiKey: 'test-only', fetch: () => { throw new Error('model catalogue must not make network calls'); } });
    assert.ok(client.listModels().length > 0, preset.id);
    for (const model of client.listModels()) {
      assert.equal(model.mediaContract.provider, preset.id);
      assert.match(model.mediaContract.docsUrl, /^https:/);
      assert.ok(['verified', 'unverified', 'requires_configuration'].includes(model.mediaContract.status));
      assert.ok(model.mediaContract.route);
      assert.doesNotMatch(JSON.stringify(model), /test-only/);
      if (!model.references.length) assert.equal(referenceControls(model).maxRefs, 0);
    }
  }
});

test('private image read bridge accepts only a relative owned output, not another preview route operation', () => {
  assert.equal(editableOwnedImage('/api/mycreator/asset?path=photo.png'), true);
  assert.equal(editableOwnedImage('/api/mycreator/asset?url=http%3A%2F%2F127.0.0.1%2Fprivate'), false);
  assert.equal(editableOwnedImage('/api/mycreator/asset?path=picture.png&scope=workspace'), false);
  assert.equal(editableOwnedImage('/api/mycreator/asset?path=folder%2F..%2Foutside.png'), false);
  assert.equal(editableOwnedImage('/api/mycreator/asset?path=/tmp/outside.png'), false);
});
