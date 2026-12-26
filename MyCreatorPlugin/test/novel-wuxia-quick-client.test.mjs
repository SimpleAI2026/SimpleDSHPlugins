import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createConsoleLocale } from '../src/client/i18n.ts';

const require = createRequire(import.meta.url);
const { EN } = createConsoleLocale();
const t = (key) => EN[key] ?? key;
const { outputFiles: [client] } = await build({
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
  entryPoints: ['src/client/features/narrative/NovelQuickGenerate.tsx'],
  bundle: true,
  write: false,
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime'],
});

const firstChapter = { nextChapter: 1, stateRevision: 0, outline: { ready: true } };
const nextChapter = { nextChapter: 2, stateRevision: 1, outline: { ready: false, reason: 'missing', candidates: [] } };
const click = (button) => act(async () => button.click());

async function mount(context, {
  pickSession = async (_novelId, count) => `session-${count}`,
  runStart = async (_payload, count) => ({ runId: `run-${count}` }),
} = {}) {
  const dom = new JSDOM('<main id="mount"></main>', { url: 'http://localhost/' });
  const oldGlobals = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true })) {
    oldGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const module = { exports: {} };
  vm.runInNewContext(client.text, { module, exports: module.exports, require, window: dom.window, AbortController, crypto: webcrypto });
  const container = dom.window.document.getElementById('mount');
  const root = createRoot(container);
  const calls = [];
  const picked = [];
  const started = [];
  const refreshed = [];
  const render = async ({ novelId = 'borderlands', key = novelId, status = firstChapter, instruction, editorBusy, editorDirty, scriptMode } = {}) => {
    await act(async () => { root.render(React.createElement(module.exports.NovelQuickGenerate, {
      key, novelId, status, editorBusy, editorDirty, scriptMode, t, templateLabel: t('novelLibraryTemplateSaveTheCat'),
      onPickSession: () => {
        picked.push(novelId);
        return pickSession(novelId, picked.length);
      },
      onStarted: (runId) => started.push(runId),
      onRefresh: () => { refreshed.push(novelId); },
      call: (action, payload) => {
        calls.push({ action, payload: { ...payload } });
        return runStart(payload, calls.length);
      },
    })); });
    if (instruction !== undefined) container.querySelector('textarea').value = instruction;
  };
  const button = (key, chapter) => {
    const label = chapter === undefined ? t(key) : t(key).replace('{chapter}', String(chapter));
    const found = [...container.querySelectorAll('button')].find((node) => node.textContent.trim() === label);
    assert.ok(found, `Expected button: ${label}`);
    return found;
  };
  context.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [name, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  await render();
  return { container, button, calls, picked, started, refreshed, render, alert: () => container.querySelector('[role="alert"]')?.textContent };
}

function assertStart(call, {
  novelId = 'borderlands', chapter = 1, expectedStateRevision = 0, instruction = '', sessionId,
}) {
  const { action, payload: { requestId, ...payload } } = call;
  assert.equal(action, 'novel_run_start');
  assert.match(requestId, /^[A-Za-z0-9_-]{8,128}$/u);
  assert.deepEqual(payload, { novelId, chapter, expectedStateRevision, runAction: 'write_next', quick: true, instruction, sessionId });
  return requestId;
}

test('首章无需写作要求但须先选会话，连续点击只启动一章，同书重挂载后续用会话', async (context) => {
  const selection = Promise.withResolvers();
  const { button, container, calls, picked, started, render } = await mount(context, {
    pickSession: (novelId) => novelId === 'borderlands' ? selection.promise : Promise.resolve('other-session'),
  });
  assert.deepEqual(picked, []);
  assert.deepEqual(calls, []);
  assert.match(container.querySelector('.mc-novel-quick strong').textContent, /^Beat Sheet \(15 Beats\)$/, '快捷续写显示所属模板名称，而非固定的武侠模板');
  const first = button('novelQuickGenerateFirst');
  await act(async () => {
    first.click();
    first.click();
  });
  assert.deepEqual(picked, ['borderlands']);
  assert.deepEqual(calls, [], '用户未确认会话前不能启动');
  await act(async () => selection.resolve('session-1'));
  assert.equal(calls.length, 1);
  const firstRequest = assertStart(calls[0], { sessionId: 'session-1' });
  assert.deepEqual(started, ['run-1']);

  await render({ key: 'reopened-after-commit', status: nextChapter });
  assert.equal(calls.length, 1, '重开作品不自动生成');
  assert.ok(container.textContent.includes(t('novelQuickWillPrepareOutline')));
  const next = button('novelQuickGenerateNext', 2);
  await act(async () => {
    next.click();
    next.click();
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(picked, ['borderlands']);
  const secondRequest = assertStart(calls[1], { chapter: 2, expectedStateRevision: 1, sessionId: 'session-1' });
  assert.notEqual(secondRequest, firstRequest);
  assert.deepEqual(started, ['run-1', 'run-2']);

  await render({ novelId: 'other-novel' });
  assert.ok(!container.textContent.includes(t('novelQuickChangeSession')));
  await click(button('novelQuickGenerateFirst'));
  assert.deepEqual(picked, ['borderlands', 'other-novel']);
  assert.equal(calls.length, 3);
  assertStart(calls[2], { novelId: 'other-novel', sessionId: 'other-session' });
});

test('更换会话不启动运行，会话失效时只提示重选而不自动回退', async (context) => {
  const { alert, button, container, calls, picked, started, render } = await mount(context, {
    pickSession: async (_novelId, count) => count === 3 ? null : `session-${count}`,
    runStart: async ({ sessionId }, count) => {
      if (sessionId === 'session-2') throw Object.assign(new Error('Session was archived'), { code: 'novel_session_mismatch' });
      return { runId: `run-${count}` };
    },
  });
  await click(button('novelQuickGenerateFirst'));
  await render({ key: 'chapter-two', status: nextChapter });
  await click(button('novelQuickChangeSession'));
  assert.deepEqual(picked, ['borderlands', 'borderlands']);
  assert.equal(calls.length, 1, '更换会话只保存选择');

  await render({ key: 'changed-session', status: nextChapter });
  await click(button('novelQuickGenerateNext', 2));
  assert.equal(calls.length, 2);
  assertStart(calls[1], { chapter: 2, expectedStateRevision: 1, sessionId: 'session-2' });
  assert.deepEqual(picked, ['borderlands', 'borderlands'], '失效不自动打开会话选择或改投其他会话');
  assert.deepEqual(started, ['run-1']);
  assert.equal(alert(), t('novelQuickSessionInvalid'));
  assert.ok(!container.textContent.includes(t('novelQuickChangeSession')));

  await render({ key: 'after-invalid-session', status: nextChapter });
  await click(button('novelQuickGenerateNext', 2));
  assert.equal(picked.length, 3);
  assert.equal(calls.length, 2, '取消选择不回退到失效会话');
  await click(button('novelQuickGenerateNext', 2));
  assert.equal(picked.length, 4);
  assert.equal(calls.length, 3);
  assertStart(calls[2], { chapter: 2, expectedStateRevision: 1, sessionId: 'session-4' });
  assert.deepEqual(started, ['run-1', 'run-3']);
});

test('传输结果不确定时，重挂载不自动提交，显式重试复用请求 ID', async (context) => {
  const { alert, button, calls, picked, started, render } = await mount(context, {
    runStart: async (_payload, count) => {
      if (count === 1) throw new TypeError('Connection interrupted after submission');
      return { runId: 'original-run' };
    },
  });
  const instruction = '让信差自己作出选择。';
  await render({ instruction: `  ${instruction}  ` });
  await click(button('novelQuickGenerateFirst'));
  assert.equal(alert(), 'Connection interrupted after submission');
  assert.deepEqual(started, []);
  assert.equal(calls.length, 1);
  const requestId = assertStart(calls[0], { instruction, sessionId: 'session-1' });

  await render({ key: 'reopened-after-disconnect', instruction });
  assert.equal(calls.length, 1);
  await click(button('novelQuickGenerateFirst'));
  assert.equal(calls.length, 2);
  assert.equal(assertStart(calls[1], { instruction, sessionId: 'session-1' }), requestId);
  assert.deepEqual(picked, ['borderlands']);
  assert.deepEqual(started, ['original-run']);
});

test('旧 revision 只触发刷新，不自动重发或顺延目标章', async (context) => {
  const message = 'The work revision changed';
  const { alert, button, calls, started, refreshed, render } = await mount(context, {
    runStart: async () => { throw Object.assign(new Error(message), { code: 'state_revision_conflict' }); },
  });
  await click(button('novelQuickGenerateFirst'));
  assert.equal(alert(), message);
  assert.deepEqual(refreshed, ['borderlands']);
  assert.deepEqual(started, []);
  await render({ status: nextChapter });
  assert.equal(button('novelQuickGenerateNext', 2).disabled, false);
  assert.equal(calls.length, 1);
  assertStart(calls[0], { sessionId: 'session-1' });
});

test('待投影、待提交、运行中和不合格细纲阻止快捷生成', async (context) => {
  const { button, calls, container, picked, render } = await mount(context);
  for (const [status, message] of [
    [{ pendingProjection: true }, 'novelProjectionPending'],
    [{ runs: [{ status: 'awaiting_commit' }] }, 'novelAwaitingCommit'],
    [{ currentRun: { status: 'queued' } }, 'novelRunInProgress'],
    [{ outline: { ready: false, reason: 'shell', candidates: ['大纲/第001章.md'] } }, 'novelQuickOutlineBlocked'],
    [{ outline: { ready: false, reason: 'ambiguous', candidates: ['大纲/第001章.md', '大纲/第1章.md'] } }, 'novelQuickOutlineBlocked'],
  ]) {
    await render({ status: { ...firstChapter, ...status } });
    assert.ok(container.textContent.includes(t(message)));
    assert.ok(!container.textContent.includes(t('novelQuickWillPrepareOutline')));
    const generate = button('novelQuickGenerateFirst');
    assert.equal(generate.disabled, true);
    await click(generate);
    assert.deepEqual(picked, []);
    assert.deepEqual(calls, []);
  }
});

test('快捷生成等待当前文件保存，不使用可能过时的磁盘细纲', async (context) => {
  const { button, calls, picked, container, render } = await mount(context);
  for (const [props, hint] of [
    [{ editorDirty: true }, 'novelQuickUnsavedFile'],
    [{ editorBusy: true }, 'novelQuickSavingFile'],
  ]) {
    await render(props);
    const generate = button('novelQuickGenerateFirst');
    assert.equal(generate.disabled, true);
    assert.ok(container.textContent.includes(t(hint)));
    await click(generate);
  }
  assert.deepEqual(picked, []);
  assert.deepEqual(calls, []);
  await render();
  await click(button('novelQuickGenerateFirst'));
  assert.equal(calls.length, 1);
});

test('scriptMode 下按钮显示首集/下一集（第 N 集），发送的内部章号与动作载荷不变', async (context) => {
  const { container, button, calls, render } = await mount(context);
  await render({ scriptMode: true });
  assert.ok(button('novelQuickGenerateFirstEpisode'));
  assert.ok(container.querySelector('.mc-novel-quick').textContent.includes(t('novelQuickHintEpisode')));
  assert.ok(![...container.querySelectorAll('button')].some((node) => node.textContent.trim() === t('novelQuickGenerateFirst')));

  await click(button('novelQuickGenerateFirstEpisode'));
  assert.equal(calls.filter(({ action }) => action === 'novel_run_start').length, 1);
  assertStart(calls.find(({ action }) => action === 'novel_run_start'), {
    novelId: 'borderlands', chapter: 1, expectedStateRevision: 0, instruction: '', sessionId: 'session-1',
  });

  await render({ scriptMode: true, status: nextChapter });
  assert.ok(button('novelQuickGenerateNextEpisode', 2));
});
