import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { ASSET_PATH } from '../src/host/media/artifacts.ts';
import {
  createPrivateAssetStore, imageFromDataUrl, MAX_STAGED_IMAGE_BYTES,
} from '../src/host/media/private-assets.ts';
import { createSubmissionStore } from '../src/host/media/submissions.ts';

const BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=';
const PNG = Buffer.from(BASE64, 'base64');
const dataUrl = (data = PNG) => `data:image/png;base64,${data.toString('base64')}`;
const ref = (assetId, leaseId, role = 'reference') => ({ role, type: 'image', stagedId: assetId, leaseId });
const recordName = (id) => `${createHash('sha256').update(id).digest('hex')}.json`;
const snapshot = (references = []) => ({ kind: 'video', channelId: 'configured', model: 'nullable', prompt: 'fixture prompt', references, params: { waitSeconds: 0 } });

async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'mycreator-private-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const outputDir = join(root, 'outputs');
  const state = join(root, 'submissions');
  await mkdir(outputDir);
  const providerInputs = [];
  const media = {
    resolveOutputDir: () => outputDir,
    channelById: (id) => id === 'configured' ? { id, enabled: true, apiKey: 'test-placeholder-only' } : null,
    generateVideo: async (input) => {
      providerInputs.push(input);
      if (options.generate) return options.generate(input);
      await input.onDispatch();
      return { id: 'provider-1', type: 'video', status: 'succeeded', artifacts: [] };
    },
    ...options.media,
  };
  const privatePath = join(root, 'profile-private');
  const assets = createPrivateAssetStore(privatePath, options.assets);
  return { root, outputDir, state, privatePath, assets, providerInputs, media, store: createSubmissionStore(state, media, { privateAssets: assets }) };
}

function pngWithAncillaryData(bytes) {
  // The fixture includes an ancillary tEXt record to exercise byte budgets without large pixels.
  const chunk = Buffer.alloc(12 + bytes, 0x61);
  chunk.writeUInt32BE(bytes, 0);
  chunk.write('tEXt', 4, 'ascii');
  chunk.write('comment\0', 8, 'ascii');
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, -4)) {
    crc ^= byte;
    for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4);
  return Buffer.concat([PNG.subarray(0, 33), chunk, PNG.subarray(33)]);
}

test('stage validates decoded raster, MIME and measured byte limits before storage', async (t) => {
  const { assets } = await setup(t);
  const lease = randomUUID();
  const invalid = [
    'data:image/svg+xml;base64,PHN2Zz4=', `data:image/jpeg;base64,${BASE64}`,
    `data:image/png;base64,${BASE64}garbage`, `data:image/png;base64,${BASE64.slice(0, 12)}`,
    `data:image/png;base64,${BASE64.slice(0, 14)}\n${BASE64.slice(14)}`,
  ];
  for (const value of invalid) assert.throws(() => assets.stageReference(value, lease), { code: 'invalid_reference' });
  assert.throws(() => assets.stageReference(dataUrl(), '../invalid-lease-id'), { code: 'invalid_reference' });
  assert.throws(() => assets.stageReference(dataUrl(Buffer.alloc(MAX_STAGED_IMAGE_BYTES + 1)), lease), { code: 'reference_too_large' });
  const large = pngWithAncillaryData(2 * 1024 * 1024);
  const { assetId } = assets.stageReference(dataUrl(large), lease);
  assert.equal(assets.getStaged(assetId, lease).size, large.length, 'the old 2 MiB original file cap must not gate valid staging');
  assert.deepEqual(imageFromDataUrl(dataUrl()).bytes, PNG);
});

test('lease and profile isolation, stage deduplication, quotas and expiry', async (t) => {
  let clock = 1_000;
  const { root, assets } = await setup(t, { assets: { now: () => clock, ttlMs: 300_000, maxLeaseItems: 1, maxProfileItems: 2 } });
  const another = createPrivateAssetStore(join(root, 'other-profile'));
  const a = randomUUID();
  const b = randomUUID();
  const c = randomUUID();
  const first = assets.stageReference(dataUrl(), a);
  assert.deepEqual(assets.stageReference(dataUrl(), a), first);
  assert.throws(() => assets.getStaged(first.assetId, b), { code: 'reference_expired' });
  assert.throws(() => another.getStaged(first.assetId, a), { code: 'reference_expired' });
  assert.throws(() => assets.stageReference(dataUrl(pngWithAncillaryData(10)), a), { code: 'reference_quota_exceeded' });
  assets.stageReference(dataUrl(), b);
  assert.throws(() => assets.stageReference(dataUrl(), c), { code: 'reference_quota_exceeded' });
  assets.discardReferenceLease(a);
  const third = assets.stageReference(dataUrl(), c);
  clock += 300_001;
  assets.collectExpired();
  assert.throws(() => assets.getStaged(third.assetId, c), { code: 'reference_expired' });
  assert.notEqual(assets.stageReference(dataUrl(), c).assetId, third.assetId);
  assets.discardReferenceLease(c);
});

test('multi-image prepare is compact, exclusive and restart-safe; edit and retry preserve exact bytes', async (t) => {
  const { store, assets, privatePath, state, providerInputs, media } = await setup(t);
  const lease = randomUUID();
  const first = pngWithAncillaryData(2 * 1024 * 1024);
  const last = PNG;
  const third = pngWithAncillaryData(1024 * 1024);
  const a = store.stageReference(dataUrl(first), lease);
  const b = store.stageReference(dataUrl(last), lease);
  const c = store.stageReference(dataUrl(third), lease);
  const input = snapshot([ref(a.assetId, lease, 'first_frame'), ref(c.assetId, lease), ref(b.assetId, lease, 'last_frame')]);
  assert.equal(store.prepare('submission-1', input).state, 'prepared');
  assets.discardReferenceLease(lease);
  const next = createSubmissionStore(state, media, { privateAssets: createPrivateAssetStore(privatePath) });
  assert.equal(next.prepare('submission-1', input).state, 'prepared', 'repeating original intent does not depend on active lease');
  assert.throws(() => next.prepare('submission-1', { ...input, prompt: 'changed prompt' }), { code: 'submission_conflict' });
  const path = join(state, recordName('submission-1'));
  const raw = await readFile(path, 'utf8');
  assert.ok(raw.length < 4096);
  assert.equal(JSON.parse(raw).snapshot, undefined, 'an older plugin cannot dispatch a v2 private reference absent its bytes');
  assert.equal(JSON.parse(raw).snapshotV2.references[0].privateImage.digest, createHash('sha256').update(first).digest('hex'));
  assert.equal(raw.includes('base64'), false);
  const view = await next.get('submission-1', { includeSnapshot: true });
  assert.deepEqual(view.snapshot.references[2], { role: 'last_frame', type: 'image', sourceSubmissionId: 'submission-1', referenceIndex: 2 });
  assert.equal(JSON.stringify(view).includes('base64'), false);
  assert.equal(next.referenceForEdit('submission-1', 0).dataUrl, dataUrl(first));
  assert.equal((await next.generate('submission-1')).state, 'accepted');
  assert.equal(providerInputs.length, 1);
  assert.equal(providerInputs[0].references[0].url, dataUrl(first));
  assert.equal(providerInputs[0].references[1].url, dataUrl(third));
  assert.equal(providerInputs[0].references[2].url, dataUrl(last));
  assert.deepEqual(providerInputs[0].references.map(({ role }) => role), ['first_frame', 'reference', 'last_frame']);
  await next.generate('submission-1');
  assert.equal(providerInputs.length, 1, 'an accepted id is never paid twice');
  assert.equal(next.prepare('explicit-retry-new-id', view.snapshot).state, 'prepared');
  await next.generate('explicit-retry-new-id');
  assert.equal(providerInputs.length, 2);
  assert.notEqual(providerInputs[0].idempotencyKey, providerInputs[1].idempotencyKey);
  assert.equal(providerInputs[1].references[0].url, dataUrl(first));
});

test('owned works are read only under the output root and immutable after preparation', async (t) => {
  const { root, store, outputDir, providerInputs } = await setup(t);
  const file = join(outputDir, 'source.png');
  const outside = join(root, 'external.png');
  await writeFile(file, PNG);
  await writeFile(outside, PNG);
  await symlink(outside, join(outputDir, 'linked.png'));
  const owned = (query) => ({ role: 'first_frame', type: 'image', url: `${ASSET_PATH}?${query}` });
  for (const query of ['path=..%2Fexternal.png', 'path=linked.png', 'path=source.png&workspace=outside', 'url=https%3A%2F%2Fexample.invalid%2Fimg.png']) {
    assert.throws(() => store.prepare('invalid-path', snapshot([owned(query)])), { code: 'reference_source_unsupported' });
  }
  assert.throws(() => store.prepare('raw-file-uri', snapshot([{ ...owned(''), url: 'file:///invalid.png' }])), { code: 'reference_source_unsupported' });
  assert.throws(() => store.prepare('mixed-sources', snapshot([{ ...owned('path=source.png'), file_id: 'second-source' }])), { code: 'invalid_reference' });
  assert.equal(store.prepare('owned', snapshot([owned('path=source.png')])).state, 'prepared');
  await writeFile(file, pngWithAncillaryData(32));
  await store.generate('owned');
  assert.equal(providerInputs[0].references[0].url, dataUrl());
});

test('an old inline receipt is readable, editable and resumable with its existing ID', async (t) => {
  const { store, state, providerInputs } = await setup(t);
  const oldInput = snapshot([{ role: 'first_frame', type: 'image', url: dataUrl() }]);
  await mkdir(state);
  await writeFile(join(state, recordName('legacy')), JSON.stringify({
    id: 'legacy', snapshot: oldInput, fingerprint: 'legacy', upstreamKey: randomUUID(), state: 'prepared', dispatched: false,
  }));
  assert.deepEqual((await store.get('legacy', { includeSnapshot: true })).snapshot, oldInput);
  assert.equal(store.referenceForEdit('legacy', 0).dataUrl, dataUrl());
  await store.generate('legacy');
  assert.equal(providerInputs[0].references[0].url, dataUrl());
});

test('legacy records remain queryable but invalid inline bytes or local preview URLs cannot be dispatched', async (t) => {
  const { store, state, providerInputs } = await setup(t);
  await mkdir(state);
  for (const [id, url, code] of [
    ['legacy-malformed', 'data:image/png;base64,YWJjZA==', 'invalid_reference'],
    ['legacy-preview', `${ASSET_PATH}?path=changed.png`, 'reference_source_unsupported'],
  ]) {
    await writeFile(join(state, recordName(id)), JSON.stringify({
      id, snapshot: snapshot([{ type: 'image', role: 'first_frame', url }]), fingerprint: 'legacy',
      upstreamKey: randomUUID(), state: 'prepared', dispatched: false,
    }));
    assert.equal((await store.get(id)).state, 'prepared');
    await assert.rejects(store.generate(id), { code, submissionUnknown: false });
    assert.equal((await store.get(id)).state, 'failed');
  }
  assert.equal(providerInputs.length, 0);
});

test('missing frozen bytes are a deterministic zero-dispatch failure, not unknown', async (t) => {
  const { store, state, privatePath, providerInputs } = await setup(t);
  const lease = randomUUID();
  const { assetId } = store.stageReference(dataUrl(), lease);
  store.prepare('missing', snapshot([ref(assetId, lease, 'first_frame')]));
  store.discardReferenceLease(lease);
  const record = JSON.parse(await readFile(join(state, recordName('missing')), 'utf8'));
  await rm(join(privatePath, 'frozen', record.assetBundleId, record.snapshotV2.references[0].privateImage.digest));
  await assert.rejects(store.generate('missing'), { code: 'reference_expired', submissionUnknown: false });
  assert.equal(providerInputs.length, 0);
  assert.equal((await store.get('missing')).state, 'failed');
});

test('private image history requires the owning profile, even if a legacy ledger directory is shared', async (t) => {
  const { store, root, state, media } = await setup(t);
  const lease = randomUUID();
  const { assetId } = store.stageReference(dataUrl(), lease);
  store.prepare('from-profile-a', snapshot([ref(assetId, lease)]));
  store.discardReferenceLease(lease);
  const different = createSubmissionStore(state, media, { privateAssets: createPrivateAssetStore(join(root, 'profile-b')) });
  assert.throws(() => different.referenceForEdit('from-profile-a', 0), { code: 'reference_expired' });
  assert.throws(() => different.prepare('from-profile-b', snapshot([
    { type: 'image', role: 'reference', sourceSubmissionId: 'from-profile-a', referenceIndex: 0 },
  ])), { code: 'reference_expired' });
});

test('aggregate host budget counts each selected occurrence and abort prevents publication', async (t) => {
  const { store, state, privatePath, providerInputs } = await setup(t);
  const lease = randomUUID();
  const { assetId } = store.stageReference(dataUrl(pngWithAncillaryData(2 * 1024 * 1024)), lease);
  const many = snapshot(Array.from({ length: 24 }, () => ref(assetId, lease)));
  assert.throws(() => store.prepare('aggregate', many), { code: 'media_request_too_large', details: { referenceIndex: 23, limitBytes: 48 * 1024 * 1024 } });
  const reason = new Error('stopped before prepare');
  assert.throws(() => store.prepare('abort', snapshot([ref(assetId, lease)]), undefined, { signal: AbortSignal.abort(reason) }), reason);
  await assert.rejects(readdir(privatePath), { code: 'ENOENT' });
  await assert.rejects(readdir(state), { code: 'ENOENT' });
  assert.equal(providerInputs.length, 0);
  store.discardReferenceLease(lease);
});

test('synchronous prepare validation cannot leave a prepared ledger or a frozen bundle', async (t) => {
  let validated = 0;
  const { store, providerInputs, privatePath, state } = await setup(t, { media: {
    validateGeneration(input, kind) {
      validated++;
      assert.equal(kind, 'video');
      assert.equal(input.references[0].url, dataUrl());
      throw Object.assign(new Error('scene not supported'), { code: 'reference_role_unsupported' });
    },
  } });
  const lease = randomUUID();
  const { assetId } = store.stageReference(dataUrl(), lease);
  assert.throws(() => store.prepare('invalid', snapshot([ref(assetId, lease)])), { code: 'reference_role_unsupported' });
  assert.equal(validated, 1);
  await assert.rejects(readdir(privatePath), { code: 'ENOENT' });
  await assert.rejects(readdir(state), { code: 'ENOENT' });
  assert.equal(providerInputs.length, 0);
  store.discardReferenceLease(lease);
});

test('definite upstream denial is redacted and not unknown, response loss remains unknown', async (t) => {
  for (const status of [422, 408, 409, 425, 503]) {
    const { store, providerInputs } = await setup(t, { generate: async (input) => {
      await input.onDispatch();
      throw Object.assign(new Error(`denied test-placeholder-only https://example.invalid/img?sig=private ${dataUrl()}`), { httpStatus: status, code: 'vendor_denial' });
    } });
    store.prepare('denial', snapshot());
    const unknown = status !== 422;
    await assert.rejects(store.generate('denial'), (e) => {
      assert.equal(e.submissionUnknown, unknown);
      assert.equal(e.message.includes('sig=private'), false);
      assert.equal(e.message.includes('test-placeholder-only'), false);
      assert.equal(e.message.includes(BASE64), false);
      return true;
    });
    assert.equal((await store.get('denial')).state, unknown ? 'unknown' : 'failed');
    if (unknown) await assert.rejects(store.generate('denial'), { submissionUnknown: true });
    else await store.generate('denial');
    assert.equal(providerInputs.length, 1);
  }
});

test('error after durable acceptance preserves receipt, and same ID joins active dispatch', async (t) => {
  let release;
  const resume = new Promise((resolve) => { release = resolve; });
  const { store, providerInputs } = await setup(t, { generate: async (input) => {
    await input.onDispatch();
    await resume;
    await input.onAccepted({ id: 'accepted-once', type: 'video', status: 'succeeded', artifacts: [] });
    throw new Error('result transport failed after acceptance');
  } });
  store.prepare('parallel', snapshot());
  const a = store.generate('parallel');
  const b = store.generate('parallel');
  release();
  const rows = await Promise.all([a, b]);
  assert.deepEqual(rows.map(({ state }) => state), ['accepted', 'accepted']);
  assert.equal(providerInputs.length, 1);
});
