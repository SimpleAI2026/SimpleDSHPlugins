// Real DSH Web Host smoke: isolated test profiles, no model calls or desktop mutations.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = process.argv[2] || 'dsh';
const tmp = await realpath(tmpdir());
const root = await mkdtemp(join(tmp, 'mycreator-novel-smoke-'));
const patch = join(root, 'fixture.patch.yml');
const entry = fileURLToPath(new URL('../lib/index.js', import.meta.url));
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNg/G//HwAEgwI/IvrfEQAAAABJRU5ErkJggg==';
const env = { ...process.env, DSH_HOME: root, DSH_TELEMETRY_DISABLED: '1', SSH_TTY: 'isolated-browse-fixture' };
delete env.DSH_PROFILE;
delete env.DSH_PROFILE_DIR;

async function withProfile(profile, fresh, verify) {
  const child = spawn(cli, ['--profile', profile, '--patch', patch, ...(fresh ? ['--from-default-profile', 'web'] : []),
    '--host', '127.0.0.1', '--port', '0', '--no-open'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const ended = new Promise((resolve) => { child.once('close', resolve); child.once('error', resolve); });
  try {
    const url = await new Promise((resolve, reject) => {
      let buffer = '';
      const timer = setTimeout(() => reject(new Error('Isolated DSH Web Host did not start')), 20_000);
      const handle = (chunk) => {
        buffer = (buffer + String(chunk)).slice(-8192);
        const hit = /http:\/\/127\.0\.0\.1:\d+\/\?[^\s\u001b]+/.exec(buffer);
        if (!hit) return;
        clearTimeout(timer);
        resolve(new URL(hit[0]));
      };
      child.stdout.on('data', handle);
      child.stderr.on('data', handle);
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('close', (code) => { clearTimeout(timer); reject(new Error(`Isolated DSH exited (${code})`)); });
    });
    console.log(`${profile}: smoke at ${url.origin}`);
    const endpoint = new URL('/api/mycreator', url);
    const send = (action, payload = {}, cookie) => fetch(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ action, ...payload }), signal: AbortSignal.timeout(8000),
    });
    const denied = await send('novel_library_list');
    assert.ok([401, 403].includes(denied.status), `anonymous received ${denied.status}`);
    await denied.body?.cancel();
    const boot = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    assert.equal(boot.status, 303);
    const cookie = boot.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(cookie);
    await boot.body?.cancel();
    const request = async (action, payload, ok = true) => {
      const result = await send(action, payload, cookie);
      assert.equal(result.status, 200, `${action}: HTTP ${result.status} ${await result.clone().text()}`);
      const data = await result.json();
      assert.equal(data.ok, ok, `${action}: ${JSON.stringify(data.error)}`);
      return data;
    };
    await verify(request);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 6000);
    try { await ended; } finally { clearTimeout(timer); }
  }
}

try {
  await writeFile(patch, ['- insert:', '    - id: mycreator-novel-smoke', `      name: ${JSON.stringify(entry)}`, '      config:',
    `        stateDir: ${JSON.stringify(join(root, 'state'))}`, '        channels: []', ''].join('\n'), { mode: 0o600 });
  await mkdir(join(root, 'books'));
  const a = { novelId: 'book-smoke-a', title: '独立作品甲', path: join(root, 'books', 'book-a'), templateId: 'wuxia-jinyong', templateLaunch: true, confirm: true };
  const b = { novelId: 'book-smoke-b', title: '独立作品乙', path: join(root, 'books', 'book-b'), confirm: true };
  let aSession;
  let workspaceIds;
  await withProfile('novel-smoke-a', true, async (api) => {
    assert.deepEqual((await api('novel_library_list')).works, []);
    const { templates } = await api('novel_library_templates');
    assert.equal(templates.length, 20);
    assert.ok(templates.some((item) => item.id === a.templateId));
    assert.match((await api('novel_template_preview', { templateId: a.templateId })).outline, /^## 题材要点/u);
    assert.equal((await api('novel_template_preview', { templateId: 'wuxia-borderlands' }, false)).error.code, 'novel_template_invalid');
    assert.deepEqual(await api('novel_template_target', { templateId: a.templateId }), { ok: true, state: 'empty' });
    assert.equal((await api('pick_output_directory')).kind, 'browse', 'use the real non-native directory picker');
    const parent = join(root, 'books');
    assert.equal((await api('list_output_directory', { path: parent })).path, parent);
    assert.equal((await api('create_output_directory', { path: parent, name: 'book-a' })).path, a.path);
    assert.equal((await api('create_output_directory', { path: parent, name: 'book-b' })).path, b.path);
    const aWork = (await api('novel_library_create', a)).work;
    const bWork = (await api('novel_library_create', b)).work;
    const templateTarget = await api('novel_template_target', { templateId: a.templateId });
    assert.equal(templateTarget.state, 'ready');
    assert.equal(templateTarget.work.novelId, a.novelId);
    workspaceIds = [aWork.workspaceId, bWork.workspaceId];
    assert.notEqual(...workspaceIds);
    assert.equal((await api('novel_library_create', a)).work.workspaceId, aWork.workspaceId);
    assert.equal(aWork.chapterCount, 0);
    assert.equal(aWork.totalWords, 0);
    assert.equal(aWork.templateId, a.templateId);
    assert.equal(bWork.templateId, undefined);
    const status = await api('novel_status', { novelId: a.novelId });
    assert.equal(status.templateId, a.templateId);
    assert.equal(status.outline.ready, true);
    assert.equal(status.currentRun, null, 'must not call a model or start a session at creation');
    assert.equal(JSON.parse(await readFile(join(b.path, '追踪/state.json'), 'utf8')).state_revision, 0);
    assert.deepEqual((await api('novel_library_read', { novelId: a.novelId })).chapters, []);
    assert.deepEqual((await api('novel_committed_summary', { novelId: a.novelId })).counts, { chapterCount: 0, totalWords: 0 });
    aSession = (await api('novel_session_create', { novelId: a.novelId })).sessionId;
    const bSession = (await api('novel_session_create', { novelId: b.novelId })).sessionId;
    assert.notEqual(aSession, bSession);
    assert.deepEqual(await api('session_wait', { sessionId: aSession, afterSeq: -1 }),
      { ok: true, completed: false, reason: 'empty', sessionId: aSession });
    assert.deepEqual((await api('novel_session_choices', { novelId: a.novelId })).sessionIds, [aSession]);
    assert.deepEqual((await api('novel_session_choices', { novelId: b.novelId })).sessionIds, [bSession]);
    assert.equal((await api('novel_run_start', { novelId: a.novelId, chapter: 1, runAction: 'write_next', sessionId: bSession,
      quick: true, expectedStateRevision: 0, requestId: 'wuxia-smoke-cross-book' }, false)).error.code, 'novel_session_mismatch');
    assert.equal((await api('novel_library_cover', { novelId: a.novelId, cover: png })).cover, png);
    assert.equal((await api('novel_library_cover', { novelId: b.novelId })).cover, null);
    assert.equal((await api('workspace_read', { workspace: parent, path: 'book-a/追踪/state.json' }, false)).error.code, 'novel_library_required');
    assert.equal((await api('workspace_scan', { workspace: root, mode: 'game' })).ok, true);
  });
  await withProfile('novel-smoke-b', true, async (api) => {
    assert.deepEqual((await api('novel_library_list')).works, []);
    assert.deepEqual(await api('novel_template_target', { templateId: a.templateId }), { ok: true, state: 'empty' });
    assert.equal((await api('novel_library_cover', { novelId: a.novelId }, false)).error.code, 'novel_not_found');
  });
  await withProfile('novel-smoke-a', false, async (api) => {
    assert.deepEqual((await api('novel_library_list')).works.map((work) => work.workspaceId).sort(), [...workspaceIds].sort());
    assert.equal((await api('novel_template_target', { templateId: a.templateId })).work.novelId, a.novelId);
    assert.deepEqual((await api('novel_session_choices', { novelId: a.novelId })).sessionIds, [aSession]);
    assert.equal((await api('novel_library_cover', { novelId: a.novelId })).cover, png);
  });
  console.log('Real Web directory browse, template entry/creation, DSH session wait and isolation, private covers and restart persistence passed. No model API called.');
} finally {
  const resolved = await realpath(root);
  assert.equal(resolved, root);
  assert.equal(dirname(resolved), tmp);
  assert.ok(basename(resolved).startsWith('mycreator-novel-smoke-'));
  await rm(resolved, { recursive: true, force: true });
}
