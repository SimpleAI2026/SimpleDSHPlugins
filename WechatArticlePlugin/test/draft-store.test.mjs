import assert from 'node:assert/strict';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { loadBundled } from './helpers/load-ts.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let DraftSession;

before(async () => {
  ({ DraftSession } = await loadBundled(path.join(root, 'src/client/draft-store.ts')));
});

function clone(value) {
  return structuredClone(value);
}

/** 内存版 Host：与 routes/storage 相同的 revision、活动指针与冲突语义。 */
function createServer() {
  let tick = 0;
  const stamp = () => new Date(Date.UTC(2026, 11, 28, 0, 0, tick++)).toISOString();
  const state = { drafts: new Map(), activeDraftId: null, ui: { previewDeviceId: 'auto' } };
  const calls = [];
  const failures = [];
  let nextId = 1;
  let concurrentSaves = 0;
  let maxConcurrentSaves = 0;
  let saveGate = null;

  const sorted = () => [...state.drafts.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
    .map((d) => ({ id: d.id, title: d.title, titleMode: d.titleMode, ...(d.sourcePath ? { sourcePath: d.sourcePath } : {}), createdAt: d.createdAt, updatedAt: d.updatedAt, revision: d.revision }));
  const library = () => ({ drafts: sorted(), activeDraftId: state.activeDraftId, ui: clone(state.ui) });
  const computeTitle = (markdown) => {
    const m = markdown.match(/^#\s+(.+)$/m);
    return m ? m[1].replace(/\s+#+\s*$/, '').trim() : '未命名文章';
  };

  function seedDraft(overrides = {}) {
    const now = stamp();
    const id = overrides.id ?? `d${nextId++}`;
    const draft = {
      id,
      title: overrides.title ?? '草稿',
      titleMode: overrides.titleMode ?? 'auto',
      markdown: overrides.markdown ?? '',
      themeId: overrides.themeId ?? 'default',
      themeParams: overrides.themeParams ?? {},
      linkToFootnote: overrides.linkToFootnote ?? true,
      createdAt: now,
      updatedAt: now,
      revision: overrides.revision ?? 1,
      ...(overrides.sourcePath ? { sourcePath: overrides.sourcePath } : {}),
    };
    state.drafts.set(id, draft);
    state.activeDraftId = id;
    return draft;
  }

  function applyPatch(draft, patch) {
    const next = clone(draft);
    if (patch.markdown !== undefined) next.markdown = patch.markdown;
    if (patch.themeId !== undefined) next.themeId = patch.themeId;
    if (patch.themeParams !== undefined) next.themeParams = clone(patch.themeParams);
    if (patch.linkToFootnote !== undefined) next.linkToFootnote = patch.linkToFootnote;
    if (patch.sourcePath === null) delete next.sourcePath;
    else if (patch.sourcePath !== undefined) next.sourcePath = patch.sourcePath;
    if (patch.titleMode !== undefined) next.titleMode = patch.titleMode;
    if (patch.title !== undefined) next.title = patch.title.trim() || computeTitle(next.markdown);
    else if (next.titleMode === 'auto' && patch.markdown !== undefined) next.title = computeTitle(next.markdown);
    next.revision = draft.revision + 1;
    next.updatedAt = stamp();
    return next;
  }

  const api = {
    async call(action, payload = {}) {
      calls.push({ action, payload: clone(payload) });
      if (action === 'draft.save') {
        concurrentSaves += 1;
        maxConcurrentSaves = Math.max(maxConcurrentSaves, concurrentSaves);
        try {
          if (saveGate) {
            const gate = saveGate;
            saveGate = null;
            await gate;
          }
          const failure = failures.find((f) => f.action === action);
          if (failure) {
            failures.splice(failures.indexOf(failure), 1);
            throw failure.error;
          }
          const draft = state.drafts.get(payload.id ?? state.activeDraftId);
          if (!draft) throw { code: 'NOT_FOUND', message: '草稿不存在' };
          if (payload.expectedRevision !== draft.revision) {
            throw { code: 'DRAFT_CONFLICT', message: '草稿已被其他窗口更新', details: { currentDraft: clone(draft) } };
          }
          const next = applyPatch(draft, payload.patch);
          state.drafts.set(next.id, next);
          return { result: { draft: clone(next) } };
        } finally {
          concurrentSaves -= 1;
        }
      }
      const failure = failures.find((f) => f.action === action);
      if (failure) {
        failures.splice(failures.indexOf(failure), 1);
        throw failure.error;
      }
      switch (action) {
        case 'draft.list':
          return { result: library() };
        case 'draft.get': {
          const id = payload.id ?? state.activeDraftId;
          const draft = id ? state.drafts.get(id) : undefined;
          return { result: { draft: draft ? clone(draft) : null, ui: clone(state.ui) } };
        }
        case 'draft.create': {
          const active = state.activeDraftId ? state.drafts.get(state.activeDraftId) : undefined;
          const style = payload.style ?? (active
            ? { themeId: active.themeId, themeParams: clone(active.themeParams), linkToFootnote: active.linkToFootnote }
            : { themeId: 'default', themeParams: {}, linkToFootnote: true });
          const draft = seedDraft({ ...style, markdown: payload.markdown ?? '', title: payload.title ?? computeTitle(payload.markdown ?? '') });
          return { result: { draft: clone(draft), ...library() } };
        }
        case 'draft.save': {
          const draft = state.drafts.get(payload.id);
          if (!draft) throw { code: 'NOT_FOUND', message: '草稿不存在' };
          if (payload.expectedRevision !== draft.revision) {
            throw { code: 'DRAFT_CONFLICT', message: '草稿已被其他窗口更新', details: { currentDraft: clone(draft) } };
          }
          const next = applyPatch(draft, payload.patch);
          state.drafts.set(next.id, next);
          return { result: { draft: clone(next) } };
        }
        case 'draft.rename': {
          const draft = state.drafts.get(payload.id);
          if (!draft) throw { code: 'NOT_FOUND', message: '草稿不存在' };
          if (payload.expectedRevision !== draft.revision) {
            throw { code: 'DRAFT_CONFLICT', message: '草稿已被其他窗口更新', details: { currentDraft: clone(draft) } };
          }
          const next = applyPatch(draft, { title: payload.title, titleMode: 'manual' });
          state.drafts.set(next.id, next);
          return { result: { draft: clone(next) } };
        }
        case 'draft.delete': {
          const draft = state.drafts.get(payload.id);
          if (!draft) throw { code: 'NOT_FOUND', message: '草稿不存在' };
          if (payload.expectedRevision !== draft.revision) {
            throw { code: 'DRAFT_CONFLICT', message: '草稿已被其他窗口更新', details: { currentDraft: clone(draft) } };
          }
          state.drafts.delete(payload.id);
          if (state.activeDraftId === payload.id) state.activeDraftId = sorted()[0]?.id ?? null;
          return { result: { drafts: sorted(), activeDraftId: state.activeDraftId } };
        }
        case 'draft.setActive': {
          if (!state.drafts.has(payload.id)) throw { code: 'NOT_FOUND', message: '草稿不存在' };
          state.activeDraftId = payload.id;
          return { result: { activeDraftId: state.activeDraftId } };
        }
        case 'prefs.save': {
          state.ui = { ...state.ui, previewDeviceId: payload.previewDeviceId };
          return { result: { ui: clone(state.ui) } };
        }
        default:
          throw { code: 'INVALID_INPUT', message: `Unknown action: ${action}` };
      }
    },
  };

  return {
    api,
    state,
    calls,
    seedDraft,
    sorted,
    current: () => state.drafts.get(state.activeDraftId),
    saveCalls: () => calls.filter((c) => c.action === 'draft.save'),
    failures,
    failNext(action, error) { failures.push({ action, error }); },
    holdNextSave() {
      let release;
      const promise = new Promise((resolve) => { release = resolve; });
      saveGate = promise;
      return release;
    },
    bumpRemote(id, patch) {
      const draft = state.drafts.get(id);
      const next = { ...clone(draft), ...clone(patch), revision: draft.revision + 1, updatedAt: stamp() };
      state.drafts.set(id, next);
      return next;
    },
    get maxConcurrentSaves() { return maxConcurrentSaves; },
  };
}

function createClock() {
  let now = 0;
  let seq = 1;
  const timers = new Map();
  return {
    setTimer(fn, ms) {
      const id = seq++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    pending() {
      return timers.size;
    },
    async advance(ms) {
      now += ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
        if (due.length === 0) break;
        const [id, timer] = due[0];
        timers.delete(id);
        timer.fn();
        await settle();
      }
      await settle();
    },
  };
}

async function settle() {
  for (let i = 0; i < 30; i++) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  for (let i = 0; i < 30; i++) await Promise.resolve();
}

function createSession(server) {
  const clock = createClock();
  const notices = [];
  const session = new DraftSession({
    api: { call: (action, payload) => server.api.call(action, payload) },
    onNotice: (kind, text) => notices.push({ kind, text }),
    setTimer: (fn, ms) => clock.setTimer(fn, ms),
    clearTimer: (id) => clock.clearTimer(id),
  });
  return { session, clock, notices };
}

describe('DraftSession state machine', () => {
  it('loads the library, active draft and preview preference', async () => {
    const server = createServer();
    const draft = server.seedDraft({ markdown: '# 恢复的文章', themeId: 'lapis', themeParams: { primaryColor: '#123456' } });
    server.state.ui.previewDeviceId = 'pc-narrow';
    const { session } = createSession(server);
    await session.load();
    const state = session.getState();
    assert.equal(state.loaded, true);
    assert.equal(state.active.id, draft.id);
    assert.equal(state.active.markdown, '# 恢复的文章');
    assert.equal(state.active.themeId, 'lapis');
    assert.equal(state.ui.previewDeviceId, 'pc-narrow');
    assert.equal(state.drafts.length, 1);
    assert.equal(state.saveStatus, 'idle');
  });

  it('debounces style edits, auto-saves without manual save and never carries markdown in a style-only patch', async () => {
    const server = createServer();
    const draft = server.seedDraft({ markdown: '保留正文' });
    const { session, clock } = createSession(server);
    await session.load();

    session.setStyle({ themeId: 'lapis', themeParams: { primaryColor: '#111111', fontSize: 17 }, linkToFootnote: false });
    assert.equal(session.getState().active.themeId, 'lapis', 'memory value updates immediately');
    assert.equal(session.getState().saveStatus, 'pending');
    assert.equal(server.saveCalls().length, 0, 'not saved before debounce');
    await clock.advance(400);
    await settle();

    const saves = server.saveCalls();
    assert.equal(saves.length, 1);
    const patch = saves[0].payload.patch;
    assert.equal(patch.themeId, 'lapis');
    assert.deepEqual(patch.themeParams, { primaryColor: '#111111', fontSize: 17 });
    assert.equal(patch.linkToFootnote, false);
    assert.equal('markdown' in patch, false, 'style patch must not carry markdown');
    assert.equal(server.current().markdown, '保留正文');
    assert.equal(server.current().revision, draft.revision + 1);
    assert.equal(session.getState().saveStatus, 'saved');
  });

  it('combines content and style dirty fields into one save and derives the title', async () => {
    const server = createServer();
    server.seedDraft({ markdown: '旧' });
    const { session, clock } = createSession(server);
    await session.load();

    session.editMarkdown('# 新的标题\n\n正文');
    session.setStyle({ themeId: 'orangeheart' });
    assert.equal(session.getState().active.title, '新的标题');
    await clock.advance(400);
    await settle();
    assert.equal(server.saveCalls().length, 1, 'earlier style timer flushes all pending fields at once');
    const patch = server.saveCalls()[0].payload.patch;
    assert.equal(patch.markdown, '# 新的标题\n\n正文');
    assert.equal(patch.title, '新的标题');
    assert.equal(patch.themeId, 'orangeheart');
    assert.equal(server.current().markdown, '# 新的标题\n\n正文');
    assert.equal(server.current().title, '新的标题');
    await clock.advance(1000);
    assert.equal(server.saveCalls().length, 1, 'no duplicate save after timers cleared');
    assert.equal(session.getState().saveStatus, 'saved');
  });

  it('serializes saves: an edit made while a save is in flight is sent after it without overlap', async () => {
    const server = createServer();
    server.seedDraft({ markdown: '' });
    const { session } = createSession(server);
    await session.load();

    const release = server.holdNextSave();
    session.editMarkdown('a');
    const first = session.flush();
    await settle();
    assert.equal(server.saveCalls().length, 1);
    session.editMarkdown('ab');
    assert.equal(session.getState().active.markdown, 'ab', 'local value stays newest while saving');
    release();
    const ok = await first;
    await settle();
    assert.equal(ok, true);
    assert.equal(server.saveCalls().length, 2);
    assert.equal(server.maxConcurrentSaves, 1, 'never two draft.save calls in flight');
    assert.equal(server.current().markdown, 'ab');
    assert.equal(session.getState().active.markdown, 'ab');
    assert.equal(session.getState().active.revision, server.current().revision, 'revision follows the latest server response');
    assert.equal(session.getState().saveStatus, 'saved');
  });

  it('keeps local input on save failure and retries successfully', async () => {
    const server = createServer();
    server.seedDraft({ markdown: '旧内容' });
    const { session } = createSession(server);
    await session.load();

    server.failNext('draft.save', { code: 'INTERNAL_ERROR', message: 'boom' });
    session.editMarkdown('新内容');
    const ok = await session.flush();
    assert.equal(ok, false);
    assert.equal(session.getState().active.markdown, '新内容', 'input preserved');
    assert.equal(session.getState().saveStatus, 'error');
    assert.match(session.getState().saveError, /boom/);
    assert.equal(server.current().markdown, '旧内容', 'server kept old content');

    const retried = await session.retrySave();
    assert.equal(retried, true);
    assert.equal(server.current().markdown, '新内容');
    assert.equal(session.getState().saveStatus, 'saved');
    assert.equal(session.getState().saveError, null);
  });

  it('reports DRAFT_CONFLICT without overwriting, blocks further auto saves, and can reload the server draft', async () => {
    const server = createServer();
    const draft = server.seedDraft({ markdown: 'base' });
    const { session } = createSession(server);
    await session.load();

    session.editMarkdown('local');
    server.bumpRemote(draft.id, { markdown: 'remote' });
    const ok = await session.flush();
    assert.equal(ok, false);
    assert.equal(session.getState().saveStatus, 'conflict');
    assert.equal(session.getState().conflict.serverDraft.markdown, 'remote');
    assert.equal(session.getState().conflict.local.markdown, 'local');
    assert.equal(server.current().markdown, 'remote', 'server draft is not overwritten');
    const savesAfterConflict = server.saveCalls().length;

    session.editMarkdown('local again');
    assert.equal(await session.flush(), false, 'further flushes stay blocked while conflict is unresolved');
    assert.equal(server.saveCalls().length, savesAfterConflict, 'no overwrite attempt is sent');

    session.reloadFromConflict();
    assert.equal(session.getState().active.markdown, 'remote');
    assert.equal(session.getState().saveStatus, 'saved');
    assert.equal(session.getState().conflict, null);
    assert.equal(session.getState().drafts.find((d) => d.id === draft.id).revision, server.current().revision);
  });

  it('saves conflicting local content as a new draft, keeping both versions', async () => {
    const server = createServer();
    const draft = server.seedDraft({ markdown: 'base', themeId: 'lapis' });
    const { session } = createSession(server);
    await session.load();

    session.editMarkdown('local conflict content');
    server.bumpRemote(draft.id, { markdown: 'remote' });
    assert.equal(await session.flush(), false);
    assert.equal(session.getState().saveStatus, 'conflict');

    const ok = await session.saveConflictAsNew();
    assert.equal(ok, true);
    assert.equal(server.state.drafts.size, 2);
    assert.equal(server.state.drafts.get(draft.id).markdown, 'remote');
    const active = session.getState().active;
    assert.notEqual(active.id, draft.id);
    assert.equal(active.markdown, 'local conflict content');
    assert.equal(active.themeId, 'lapis');
    assert.equal(session.getState().saveStatus, 'saved');
    assert.equal(session.getState().conflict, null);
    assert.equal(session.getState().drafts.length, 2);
  });

  it('does not switch or create when flushing the current draft fails', async () => {
    const server = createServer();
    const first = server.seedDraft({ markdown: 'A', title: 'A' });
    server.seedDraft({ markdown: 'B', title: 'B' }); // active becomes B
    server.state.activeDraftId = first.id;
    const { session } = createSession(server);
    await session.load();

    server.failNext('draft.save', { code: 'INTERNAL_ERROR', message: 'disk full' });
    session.editMarkdown('A unsaved');
    assert.equal(await session.createDraft(), false);
    assert.equal(session.getState().active.id, first.id);
    assert.equal(server.state.drafts.size, 2, 'no new draft created');
    assert.equal(session.getState().active.markdown, 'A unsaved', 'local content preserved');

    // 重试成功后才新建；新草稿继承当前样式
    session.setStyle({ themeId: 'lapis' });
    server.failNext('draft.save', { code: 'INTERNAL_ERROR', message: 'disk full again' });
    assert.equal(await session.createDraft(), false);
    assert.equal(await session.createDraft(), true);
    await settle();
    assert.equal(server.state.drafts.size, 3);
    assert.equal(server.current().markdown, '');
    assert.equal(server.current().themeId, 'lapis');
    assert.equal(server.state.drafts.get(first.id).markdown, 'A unsaved', 'old draft kept its content');
  });

  it('flushes pending edits before switching and restores the target draft', async () => {
    const server = createServer();
    const a = server.seedDraft({ markdown: 'A', title: 'A' });
    const b = server.seedDraft({ markdown: 'B', title: 'B' }); // active B
    const { session } = createSession(server);
    await session.load();
    assert.equal(session.getState().active.id, b.id);

    session.editMarkdown('B edited');
    assert.equal(await session.switchDraft(a.id), true);
    assert.equal(server.state.drafts.get(b.id).markdown, 'B edited', 'old draft flushed before switching');
    assert.equal(session.getState().active.id, a.id);
    assert.equal(session.getState().active.markdown, 'A');
    assert.equal(server.state.activeDraftId, a.id);

    assert.equal(await session.switchDraft(b.id), true);
    assert.equal(session.getState().active.markdown, 'B edited');
  });

  it('keeps a manual title when markdown H1 changes', async () => {
    const server = createServer();
    const draft = server.seedDraft({ markdown: '# 自动标题' });
    const { session } = createSession(server);
    await session.load();

    assert.equal(await session.renameDraft(draft.id, '  年终总结  '), true);
    await settle();
    assert.equal(session.getState().active.title, '年终总结');
    assert.equal(session.getState().active.titleMode, 'manual');
    assert.equal(server.current().title, '年终总结');

    session.editMarkdown('# 另一个自动标题\n\n正文');
    await session.flush();
    assert.equal(server.current().title, '年终总结');
    assert.equal(server.current().markdown, '# 另一个自动标题\n\n正文');
  });

  it('renames and deletes non-active drafts by id; deleting the active draft activates a remaining one', async () => {
    const server = createServer();
    const a = server.seedDraft({ markdown: 'A', title: 'A' });
    // 追加时间，确保排序确定
    const b = server.seedDraft({ markdown: 'B', title: 'B' }); // active B, most recent
    const { session } = createSession(server);
    await session.load();

    assert.equal(await session.renameDraft(a.id, 'A 新名字'), true);
    assert.equal(server.state.drafts.get(a.id).title, 'A 新名字');
    assert.equal(server.state.drafts.get(a.id).titleMode, 'manual');
    assert.equal(session.getState().active.id, b.id, 'renaming non-active draft does not switch');
    assert.ok(session.getState().drafts.some((d) => d.id === a.id && d.title === 'A 新名字'));

    assert.equal(await session.deleteDraft(b.id), true);
    assert.equal(server.state.drafts.size, 1);
    assert.equal(session.getState().active.id, a.id);
    assert.equal(session.getState().activeDraftId, a.id);
    assert.equal(session.getState().drafts.length, 1);

    assert.equal(await session.deleteDraft(a.id), true);
    assert.equal(server.state.drafts.size, 0);
    assert.equal(session.getState().active, null);
    assert.equal(session.getState().activeDraftId, null);
    assert.deepEqual(session.getState().drafts, []);
  });

  it('remembers the preview device separately and keeps it on prefs failure', async () => {
    const server = createServer();
    server.seedDraft({ markdown: 'x' });
    const { session, clock, notices } = createSession(server);
    await session.load();
    const revisionsBefore = server.current().revision;

    session.setPreviewDevice('pc-wide');
    assert.equal(session.getState().ui.previewDeviceId, 'pc-wide');
    assert.equal(server.saveCalls().length, 0, 'device change never saves the draft');
    await clock.advance(300);
    await settle();
    assert.equal(server.state.ui.previewDeviceId, 'pc-wide');
    assert.equal(server.calls.filter((c) => c.action === 'prefs.save').length, 1);
    assert.equal(server.current().revision, revisionsBefore);

    server.failNext('prefs.save', { code: 'INTERNAL_ERROR', message: 'nope' });
    session.setPreviewDevice('ipad-mini');
    await clock.advance(300);
    await settle();
    assert.equal(session.getState().ui.previewDeviceId, 'ipad-mini', 'local preference kept on failure');
    assert.equal(server.state.ui.previewDeviceId, 'pc-wide');
    assert.ok(notices.some((n) => n.text.includes('预览设备偏好保存失败')));
    assert.equal(session.getState().saveStatus, 'idle', 'draft save status is unaffected');
  });

  it('exposes settled state after adoptDraft and flushPrefs', async () => {
    const server = createServer();
    server.seedDraft({ markdown: 'old' });
    const { session, clock } = createSession(server);
    await session.load();

    const fresh = { ...server.state.drafts.values().next().value, id: 'd9', markdown: 'from file', title: 'from file', revision: 1 };
    server.state.drafts.set('d9', fresh);
    server.state.activeDraftId = 'd9';
    await session.adoptDraft(fresh);
    assert.equal(session.getState().active.id, 'd9');
    assert.equal(session.getState().drafts.length, 2);

    session.setPreviewDevice('nest-hub-max');
    await session.flushPrefs();
    assert.equal(server.state.ui.previewDeviceId, 'nest-hub-max');
    assert.equal(clock.pending(), 0);
  });
});

describe('DraftSession actions on any draft', () => {
  it('reads other drafts without switching or saving, and the active one from memory', async () => {
    const server = createServer();
    const a = server.seedDraft({ markdown: 'A', title: 'A' });
    const b = server.seedDraft({ markdown: 'B', title: 'B' }); // active
    const { session } = createSession(server);
    await session.load();
    session.editMarkdown('B unsaved');
    const before = server.calls.length;

    const mine = await session.resolveDraft(b.id);
    assert.equal(mine.markdown, 'B unsaved', 'active draft comes from memory');
    assert.equal(server.calls.length, before);

    const other = await session.resolveDraft(a.id);
    assert.equal(other.markdown, 'A');
    assert.deepEqual(server.calls.slice(before).map((c) => c.action), ['draft.get']);
    assert.equal(session.getState().active.id, b.id);
  });

  it('applies a file binding without dropping unsaved edits', async () => {
    const server = createServer();
    const a = server.seedDraft({ markdown: 'A' });
    const { session } = createSession(server);
    await session.load();
    session.editMarkdown('A unsaved');
    session.applyFileBinding({ ...a, sourcePath: '/tmp/a.md', sourceVersion: 'v1' });
    const { active, drafts } = session.getState();
    assert.equal(active.markdown, 'A unsaved');
    assert.equal(active.sourcePath, '/tmp/a.md');
    assert.equal(active.sourceVersion, 'v1');
    assert.equal(drafts[0].sourcePath, '/tmp/a.md');
  });
});
