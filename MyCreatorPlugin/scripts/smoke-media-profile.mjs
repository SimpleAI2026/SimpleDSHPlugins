// Optional real DSH Host smoke. Uses no provider API and never modifies an existing profile.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = process.argv[2] || 'dsh';
const tempRoot = await realpath(tmpdir());
const root = await mkdtemp(join(tempRoot, 'mycreator-media-smoke-'));
const patch = join(root, 'fixture.patch.yml');
const entry = fileURLToPath(new URL('../lib/index.js', import.meta.url));
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=';
const leaseId = 'mycreator-smoke-lease-12345';
const submissionId = 'mycreator-smoke-a-receipt';
const modelKey = 'tencent::hy-video-v1.5';
const env = { ...process.env, DSH_HOME: root, DSH_TELEMETRY_DISABLED: '1' };
delete env.DSH_PROFILE;
delete env.DSH_PROFILE_DIR;

function maxLocalPng() {
  const small = Buffer.from(png.split(',')[1], 'base64');
  const chunk = Buffer.alloc(2 * 1024 * 1024 - small.length, 0x61);
  chunk.writeUInt32BE(chunk.length - 12, 0);
  chunk.write('tEXtComment\0', 4, 'ascii');
  let crc = -1;
  for (let at = 4; at < chunk.length - 4; at++) {
    crc ^= chunk[at];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  chunk.writeUInt32BE((crc ^ -1) >>> 0, chunk.length - 4);
  return `data:image/png;base64,${Buffer.concat([small.subarray(0, 33), chunk, small.subarray(33)]).toString('base64')}`;
}

async function runProfile(profile, initialize, check) {
  const child = spawn(cli, [
    '--profile', profile, '--patch', patch, ...(initialize ? ['--from-default-profile', 'web'] : []),
    '--host', '127.0.0.1', '--port', '0', '--no-open',
  ], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = new Promise((resolve) => { child.once('close', resolve); child.once('error', resolve); });
  try {
    const bootUrl = await new Promise((resolve, reject) => {
      let output = '';
      const clock = setTimeout(() => reject(new Error('Timeout waiting for the isolated Web profile')), 20_000);
      const stop = (error) => { clearTimeout(clock); reject(error); };
      const onChunk = (chunk) => {
        output = (output + String(chunk)).slice(-8192);
        const hit = /http:\/\/127\.0\.0\.1:\d+\/\?[^\s\u001b]+/.exec(output);
        if (!hit) return;
        clearTimeout(clock);
        resolve(new URL(hit[0]));
      };
      child.stdout.on('data', onChunk);
      child.stderr.on('data', onChunk);
      child.once('error', stop);
      child.once('close', (code) => stop(new Error(`Isolated Web profile exited (${code})`)));
    });
    console.log(`${profile}: testing ${bootUrl.origin}`); // never print auth token / cookie
    const api = new URL('/api/mycreator', bootUrl);
    const send = (name, payload = {}, cookie = '') => fetch(api, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify({ action: name, ...payload }), signal: AbortSignal.timeout(6000),
    });
    const denied = await send('media_preferences');
    assert.ok([401, 403].includes(denied.status), `anonymous request returned ${denied.status}`);
    await denied.body?.cancel();
    const entered = await fetch(bootUrl, { redirect: 'manual', signal: AbortSignal.timeout(6000) });
    assert.equal(entered.status, 303);
    const cookie = entered.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(cookie);
    await entered.body?.cancel();
    await check(async (name, payload) => {
      const result = await send(name, payload, cookie);
      assert.equal(result.status, 200, `${name} failed`);
      return result.json();
    });
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const clock = setTimeout(() => child.kill('SIGKILL'), 6000);
    try { await exit; } finally { clearTimeout(clock); }
  }
}

try {
  await writeFile(patch, [
    '- insert:', '    - id: mycreator-media-smoke', `      name: ${JSON.stringify(entry)}`, '      config:',
    `        stateDir: ${JSON.stringify(join(root, 'shared-state'))}`, '        channels:', '          - id: tencent',
    '            driver: tencent', '            baseUrl: https://tokenhub.tencentmaas.com',
    '            apiKey: offline-smoke-only', '            enabled: true', '',
  ].join('\n'), { mode: 0o600 });
  await runProfile('media-smoke-a', true, async (api) => {
    const selected = await api('media_preferences_write', { kind: 'video', modelKey, select: true, scene: 'text', params: { aspectRatio: '16:9' } });
    assert.equal(selected.preferences.video.lastModelKey, modelKey);
    const maximum = maxLocalPng();
    assert.ok((await api('media_stage_reference', { dataUrl: maximum, leaseId })).assetId, 'buffered route must accept the actual 2 MiB reference upload');
    assert.equal((await api('session_prepare_images', { images: [{ role: 'reference', url: maximum }] })).ok, true);
    const staged = await api('media_stage_reference', { dataUrl: png, leaseId });
    assert.ok(staged.assetId);
    const prepared = await api('prepare', { submissionId, snapshot: {
      kind: 'video', channelId: 'tencent', model: 'hy-video-v1.5', prompt: 'offline fixture', params: { duration: 5 },
      references: [{ type: 'image', role: 'first_frame', stagedId: staged.assetId, leaseId }],
    } });
    assert.equal(prepared.submission.state, 'prepared');
    assert.equal((await api('media_discard_reference_lease', { leaseId })).ok, true);
  });
  await runProfile('media-smoke-b', true, async (api) => {
    assert.equal((await api('media_preferences')).preferences.video.lastModelKey, '', 'Profile B must not see Profile A preferences');
    assert.equal((await api('submission', { submissionId })).ok, false, 'Profile B must not see Profile A receipt');
  });
  await runProfile('media-smoke-a', false, async (api) => {
    assert.equal((await api('media_preferences')).preferences.video.lastModelKey, modelKey);
    assert.equal((await api('submission', { submissionId })).submission.state, 'prepared');
    assert.equal((await api('media_submission_reference', { submissionId, referenceIndex: 0 })).dataUrl, png);
  });
  console.log('Anonymous denied; authenticated stage, Profile isolation and restart persistence passed. No provider API called.');
} finally {
  const resolved = await realpath(root);
  assert.equal(resolved, root);
  assert.equal(dirname(resolved), tempRoot);
  assert.ok(basename(resolved).startsWith('mycreator-media-smoke-'));
  await rm(resolved, { recursive: true, force: true });
}
