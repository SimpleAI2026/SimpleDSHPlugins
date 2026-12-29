// 工作台 UI 行为：空状态/新建/草稿列表/搜索/样式即时预览/设备外壳/删除确认。
// 用 esbuild 把 Workbench 打成 CJS（渲染器替身），在 JSDOM 中挂载 React。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const pluginRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(pluginRoot, 'package.json'));

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'Node', 'Element', 'KeyboardEvent', 'MouseEvent', 'Event']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;
let WechatWorkbench;

before(async () => {
  const result = await build({
    entryPoints: [path.join(pluginRoot, 'src/client/WechatWorkbench.tsx')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node22',
    jsx: 'automatic',
    write: false,
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    plugins: [{
      name: 'stub-renderer-client',
      setup(builder) {
        builder.onResolve({ filter: /renderer-client\.ts$/ }, () => ({ path: path.join(pluginRoot, 'test/helpers/stub-renderer-client.mjs') }));
        builder.onResolve({ filter: /^@wenyan-md\/core$/ }, () => ({ path: path.join(pluginRoot, 'test/helpers/stub-wenyan-core.mjs') }));
      },
    }],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  WechatWorkbench = module.exports.WechatWorkbench;
});

const originalFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = originalFetch;
  dom.window.close();
});

// ---- 内存版 Host（与 draft-store.test 相同的语义，最小实现） ----
function createServer() {
  let tick = 0;
  const stamp = () => new Date(Date.UTC(2026, 11, 28, 0, 0, tick++)).toISOString();
  const state = { drafts: new Map(), activeId: null, ui: { previewDeviceId: 'auto' }, pickerKind: 'native', pickedFolder: '/tmp', folders: { '/tmp': ['a.md', 'b.md'], '/home/posts': ['post.md'] } };
  let nextId = 1;
  const sorted = () => [...state.drafts.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
    .map((d) => ({ ...(d.sourcePath ? { sourcePath: d.sourcePath } : {}), id: d.id, title: d.title, titleMode: d.titleMode, createdAt: d.createdAt, updatedAt: d.updatedAt, revision: d.revision }));
  const titleOf = (md) => md.match(/^#\s+(.+)$/m)?.[1]?.trim() || '未命名文章';
  const clone = (v) => structuredClone(v);
  const calls = [];
  function applyPatch(d, p) {
    const n = clone(d);
    if (p.markdown !== undefined) n.markdown = p.markdown;
    if (p.themeId !== undefined) n.themeId = p.themeId;
    if (p.themeParams !== undefined) n.themeParams = clone(p.themeParams);
    if (p.linkToFootnote !== undefined) n.linkToFootnote = p.linkToFootnote;
    if (p.titleMode !== undefined) n.titleMode = p.titleMode;
    if (p.title !== undefined) n.title = p.title.trim() || titleOf(n.markdown);
    else if (n.titleMode === 'auto' && p.markdown !== undefined) n.title = titleOf(n.markdown);
    n.revision = d.revision + 1;
    n.updatedAt = stamp();
    return n;
  }
  async function call(action, payload = {}) {
    calls.push({ action, payload: clone(payload) });
    switch (action) {
      case 'draft.list':
        return { drafts: sorted(), activeDraftId: state.activeId, ui: clone(state.ui) };
      case 'draft.get': {
        const id = payload.id ?? state.activeId;
        const d = id ? state.drafts.get(id) : undefined;
        return { draft: d ? clone(d) : null, ui: clone(state.ui) };
      }
      case 'draft.create': {
        const active = state.activeId ? state.drafts.get(state.activeId) : undefined;
        const style = active
          ? { themeId: active.themeId, themeParams: clone(active.themeParams), linkToFootnote: active.linkToFootnote }
          : { themeId: 'default', themeParams: {}, linkToFootnote: true };
        const now = stamp();
        const draft = { id: `d${nextId++}`, title: '未命名文章', titleMode: 'auto', markdown: '', ...style, createdAt: now, updatedAt: now, revision: 1 };
        state.drafts.set(draft.id, draft);
        state.activeId = draft.id;
        return { draft: clone(draft), drafts: sorted(), activeDraftId: state.activeId, ui: clone(state.ui) };
      }
      case 'draft.save': {
        const d = state.drafts.get(payload.id ?? state.activeId);
        if (!d) throw { code: 'NOT_FOUND', message: '草稿不存在' };
        if (payload.expectedRevision !== d.revision) throw { code: 'DRAFT_CONFLICT', message: '冲突', details: { currentDraft: clone(d) } };
        const next = applyPatch(d, payload.patch);
        state.drafts.set(next.id, next);
        return { draft: clone(next) };
      }
      case 'draft.rename': {
        const d = state.drafts.get(payload.id);
        if (!d) throw { code: 'NOT_FOUND', message: '草稿不存在' };
        const next = applyPatch(d, { title: payload.title, titleMode: 'manual' });
        state.drafts.set(next.id, next);
        return { draft: clone(next) };
      }
      case 'draft.delete': {
        const d = state.drafts.get(payload.id);
        if (!d) throw { code: 'NOT_FOUND', message: '草稿不存在' };
        state.drafts.delete(payload.id);
        if (state.activeId === payload.id) state.activeId = sorted()[0]?.id ?? null;
        return { drafts: sorted(), activeDraftId: state.activeId };
      }
      case 'draft.setActive':
        if (!state.drafts.has(payload.id)) throw { code: 'NOT_FOUND', message: '草稿不存在' };
        state.activeId = payload.id;
        return { activeDraftId: state.activeId };
      case 'prefs.save':
        state.ui = { ...state.ui, previewDeviceId: payload.previewDeviceId };
        return { ui: clone(state.ui) };
      case 'folder.pick':
        return state.pickerKind === 'browse' ? { kind: 'browse' } : { kind: 'native', path: state.pickedFolder };
      case 'folder.browse': {
        const at = payload.path ?? '/home';
        return { path: at, crumbs: [{ name: 'home', path: '/home' }], entries: at === '/home' ? [{ name: 'posts', path: '/home/posts' }] : [], truncated: false };
      }
      case 'folder.files':
        return { path: payload.path, truncated: false, files: (state.folders[payload.path] ?? []).map((name) => ({ name, path: `${payload.path}/${name}`, sizeBytes: 1, updatedAt: stamp() })) };
      case 'file.open': {
        const now = stamp();
        const draft = { id: `d${nextId++}`, title: '来自文件', titleMode: 'auto', markdown: '# 来自文件', sourcePath: payload.path, sourceVersion: 'v1', themeId: 'default', themeParams: {}, linkToFootnote: true, createdAt: now, updatedAt: now, revision: 1 };
        state.drafts.set(draft.id, draft);
        state.activeId = draft.id;
        return { status: 'created', draftId: draft.id, path: payload.path, draft: clone(draft), file: { content: draft.markdown, version: 'v1' } };
      }
      case 'export.html':
        return { path: payload.outputPath, bytes: payload.documentHtml.length };
      case 'file.saveAs': {
        const d = state.drafts.get(payload.draftId);
        Object.assign(d, { sourcePath: payload.path, sourceVersion: 'v1' });
        return { path: payload.path, version: 'v1', draft: clone(d) };
      }
      case 'file.save': {
        const d = state.drafts.get(payload.draftId);
        if (state.stale) throw { code: 'STALE_VERSION', message: '源文件已被修改' };
        d.sourceVersion = `${payload.expectedVersion}+1`;
        return { path: payload.path, version: d.sourceVersion, draft: clone(d) };
      }
      default:
        throw { code: 'INVALID_INPUT', message: `Unknown action: ${action}` };
    }
  }
  return { state, calls, call };
}

function installFetch(server) {
  globalThis.fetch = async (_url, init) => {
    const req = JSON.parse(init.body);
    try {
      const result = await server.call(req.action, req.payload ?? {});
      return { ok: true, status: 200, json: async () => ({ ok: true, result, compatProfileVersion: 'test' }) };
    } catch (err) {
      return { ok: false, status: 409, json: async () => ({ ok: false, error: { code: err.code ?? 'INTERNAL_ERROR', message: err.message ?? String(err), details: err.details } }) };
    }
  };
}

async function waitFor(check, timeout = 3000) {
  const start = Date.now();
  for (;;) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
    const value = check();
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error('waitFor timeout');
  }
}

function setNativeValue(el, value) {
  const proto = Object.getPrototypeOf(el);
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter.call(el, value);
}
async function typeInto(el, value, eventName = 'input') {
  await act(async () => {
    setNativeValue(el, value);
    el.dispatchEvent(new window.Event(eventName, { bubbles: true }));
  });
}
async function click(el) {
  assert.ok(el, 'element to click exists');
  await act(async () => {
    el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}
function buttonByText(root, text) {
  return [...root.querySelectorAll('button')].find((b) => b.textContent.replace(/\s+/g, '') === text.replace(/\s+/g, ''));
}

async function openMenu(view, draftId) {
  await click(view.host.querySelector(`[data-draft-id="${draftId}"] .wx-draft-more`));
  return document.querySelector('[role="menu"]');
}
async function chooseAction(view, draftId, action) {
  const menu = await openMenu(view, draftId);
  await click(menu.querySelector(`[data-action="${action}"]`));
}
const topDialog = () => [...document.querySelectorAll('.dshx-dialog')].at(-1);
/** 在保存弹窗里选文件夹（走系统对话框）、按需改文件名并确认。 */
async function saveInto(confirmLabel, fileName) {
  const dialog = await waitFor(() => topDialog()?.querySelector('.wx-folder-field') && topDialog());
  if (dialog.querySelector('.wx-folder-path').textContent === '尚未选择文件夹') {
    assert.equal(buttonByText(dialog, confirmLabel).disabled, true, 'a folder is required');
    await click(buttonByText(dialog, '选择文件夹…'));
    await waitFor(() => dialog.querySelector('.wx-folder-path').textContent !== '尚未选择文件夹');
  }
  if (fileName) await typeInto(dialog.querySelector('input'), fileName);
  await click(buttonByText(dialog, confirmLabel));
}

async function mountWorkbench() {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => { root.render(h(WechatWorkbench, { scope: 'wechat-article' })); });
  return {
    host,
    unmount: async () => { await act(async () => root.unmount()); host.remove(); },
  };
}

describe('WechatWorkbench UI', () => {
  it('shows an empty state, creates drafts, keeps old drafts on new and switches back', async () => {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    try {
      await waitFor(() => view.host.querySelector('.wx-empty')?.textContent.includes('还没有草稿'));
      await click(buttonByText(view.host, '新建草稿'));
      const textarea = await waitFor(() => view.host.querySelector('textarea[aria-label="文章 Markdown 编辑器"]'));
      assert.equal(server.state.drafts.size, 1);

      await typeInto(textarea, '# 我的文章\n\n正文 A');
      await waitFor(() => server.state.activeId && server.state.drafts.get(server.state.activeId).title === '我的文章', 4000);
      assert.equal(server.state.drafts.get(server.state.activeId).markdown, '# 我的文章\n\n正文 A');

      // 新建第二份：旧稿保留在列表与存储里
      await click(buttonByText(view.host.querySelector('.wx-drafts-entry'), '新建'));
      await waitFor(() => server.state.drafts.size === 2);
      await waitFor(() => view.host.querySelector('textarea')?.value === '');
      const items = () => [...view.host.querySelectorAll('.wx-draft-item')];
      await waitFor(() => items().some((el) => el.textContent.includes('我的文章')) && items().some((el) => el.textContent.includes('未命名文章')));
      const old = server.state.drafts.get('d1');
      assert.equal(old.markdown, '# 我的文章\n\n正文 A', 'old draft content survived the new action');

      // 切换回旧稿
      await click(items().find((el) => el.textContent.includes('我的文章')).querySelector('.wx-draft-main'));
      await waitFor(() => view.host.querySelector('textarea')?.value === '# 我的文章\n\n正文 A');
      assert.equal(server.state.activeId, 'd1');
    } finally {
      await view.unmount();
    }
  });

  it('filters the draft list by title without changing the active draft', async () => {
    const server = createServer();
    installFetch(server);
    const settle = async (ms) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
    let view;
    try {
      // 先通过 UI 创建两份标题不同的草稿
      view = await mountWorkbench();
      await waitFor(() => view.host.querySelector('.wx-empty'));
      await click(buttonByText(view.host, '新建草稿'));
      let textarea = await waitFor(() => view.host.querySelector('textarea'));
      await typeInto(textarea, '# 年终总结\n\nA');
      await waitFor(() => [...view.host.querySelectorAll('.wx-draft-item')].some((el) => el.textContent.includes('年终总结')), 4000);
      await click(buttonByText(view.host.querySelector('.wx-drafts-entry'), '新建'));
      await waitFor(() => server.state.drafts.size === 2);
      await waitFor(() => view.host.querySelector('textarea')?.value === '');

      const activeBefore = server.state.activeId;
      const search = view.host.querySelector('input[aria-label="搜索草稿标题"]');
      await typeInto(search, '年终');
      const visible = [...view.host.querySelectorAll('.wx-draft-item')];
      assert.equal(visible.length, 1);
      assert.ok(visible[0].textContent.includes('年终总结'));
      assert.equal(server.state.activeId, activeBefore, 'search does not change active draft');

      await typeInto(search, '不存在的标题');
      assert.equal(view.host.querySelectorAll('.wx-draft-item').length, 0);
      assert.ok(view.host.querySelector('.wx-drafts-empty').textContent.includes('没有匹配'));

      await typeInto(search, '');
      assert.equal(view.host.querySelectorAll('.wx-draft-item').length, 2);
      await settle(10);
    } finally {
      if (view) await view.unmount();
    }
  });

  it('updates the preview immediately for style changes, auto-saves them, and keeps the style panel open', async () => {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    try {
      await waitFor(() => view.host.querySelector('.wx-empty'));
      await click(buttonByText(view.host, '新建草稿'));
      const textarea = await waitFor(() => view.host.querySelector('textarea'));
      await typeInto(textarea, '# 样式测试\n\n正文');
      // 切到仅预览，保证预览元素存在（分栏在 JSDOM 中也存在，但仅预览更直接）
      const previewBtn = buttonByText(view.host, '仅预览');
      await click(previewBtn);
      const rendered = await waitFor(() => view.host.querySelector('#wenyan[data-theme="default"]'));

      const styleButton = buttonByText(view.host, '样式');
      styleButton.focus();
      await click(styleButton);
      const dialog = () => document.querySelector('[role="dialog"] .wx-style-dialog')?.closest('[role="dialog"]');
      assert.ok(dialog(), 'style settings open in a modal');
      assert.equal(view.host.querySelector('.wx-style-dialog'), null, 'the modal is not inside the panel layout');
      assert.equal(document.activeElement.value, 'default', 'focus starts on the current theme');

      await click(dialog().querySelector('input[type="radio"][value="lapis"]'));
      await waitFor(() => view.host.querySelector('#wenyan[data-theme="lapis"]'));
      assert.ok(dialog(), 'modal stays open after a change');

      await typeInto(dialog().querySelector('input[aria-label="主题主色"]'), '#123456', 'input');
      await waitFor(() => view.host.querySelector('#wenyan[data-color="#123456"]'));
      await click(buttonByText(dialog().querySelector('.wx-size-control'), '18'));
      await waitFor(() => view.host.querySelector('#wenyan[data-size="18"]'));
      await click(dialog().querySelector('input[aria-label="外链转脚注"]'));
      await waitFor(() => view.host.querySelector('#wenyan[data-footnote="0"]'));

      await act(async () => { document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
      assert.equal(dialog(), undefined, 'Escape closes the modal');
      assert.equal(document.activeElement, styleButton, 'focus returns to the style button');

      // 自动保存：无需点击任何保存按钮
      await waitFor(() => {
        const d = server.state.drafts.get(server.state.activeId);
        return d && d.themeId === 'lapis' && d.themeParams.primaryColor === '#123456' && d.themeParams.fontSize === 18 && d.linkToFootnote === false;
      }, 4000);
      const saved = server.state.drafts.get(server.state.activeId);
      assert.equal(saved.markdown, '# 样式测试\n\n正文', 'content was kept while style was saved');
      assert.ok(rendered, 'preview rendered before the style edits');
    } finally {
      await view.unmount();
    }
  });

  it('switches device frames (phone, PC, responsive) and persists the device preference without saving drafts', async () => {
    const server = createServer();
    installFetch(server);
    let view = await mountWorkbench();
    try {
      await waitFor(() => view.host.querySelector('.wx-empty'));
      await click(buttonByText(view.host, '新建草稿'));
      await waitFor(() => view.host.querySelector('textarea'));
      await click(buttonByText(view.host, '仅预览'));
      await waitFor(() => view.host.querySelector('.wx-responsive-preview'));
      assert.equal(view.host.querySelector('.wx-device'), null, 'adaptive mode has no device shell');

      const saveCallsBefore = server.calls.filter((c) => c.action === 'draft.save').length;
      const revisionBefore = server.state.drafts.get(server.state.activeId).revision;

      const openPicker = async () => {
        const trigger = view.host.querySelector('button[aria-label="选择预览设备"]');
        await click(trigger);
        return document.querySelector('.wx-device-menu');
      };
      let menu = await openPicker();
      const groupLabels = [...menu.querySelectorAll('.wx-device-group-label')].map((el) => el.textContent);
      assert.deepEqual(groupLabels, ['自适应', '移动设备', '可折叠设备', '平板电脑和桌面设备', '智能显示屏', 'PC']);

      await click(menu.querySelector('[data-device-id="iphone-16"]'));
      await waitFor(() => view.host.querySelector('.wx-device[data-device="iphone-16"] .wx-device-screen'));
      assert.ok(view.host.querySelector('.wx-device-island .wx-cutout-island'), 'iPhone 16 shows an island');
      assert.equal(view.host.querySelector('.wx-device-scroll').style.height, `${852 - 50 - 28}px`, 'article scrolls between the safe areas');
      assert.equal(view.host.querySelector('.wx-article .wx-cutout-island'), null);
      const inScreen = await waitFor(() => view.host.querySelector('.wx-device-screen .wx-article #wenyan'));
      assert.equal(inScreen.getAttribute('data-theme'), 'default', 'article HTML is rendered inside the screen');
      const phoneScreen = view.host.querySelector('.wx-device-screen');
      assert.equal(phoneScreen.style.width, '393px');
      assert.equal(phoneScreen.style.height, '852px');

      menu = await openPicker();
      assert.equal(menu.querySelector('[aria-selected="true"]').dataset.deviceId, 'iphone-16');
      assert.ok(menu.querySelector('[aria-selected="true"] .wx-device-check svg'), 'selected row is ticked');
      assert.equal(document.activeElement.dataset.deviceId, 'iphone-16', 'selected row is focused');
      const key = (name) => act(async () => { document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });
      await key('ArrowDown');
      assert.equal(document.activeElement.dataset.deviceId, 'iphone-16-pro-max');
      await key('ArrowDown');
      assert.equal(document.activeElement.dataset.deviceId, 'pixel-9');
      // Enter 在按钮上触发 click 是浏览器行为，JSDOM 中直接点击当前焦点。
      await click(document.activeElement);
      await waitFor(() => view.host.querySelector('.wx-device-punch[data-device="pixel-9"] .wx-cutout-punch'));
      assert.equal(view.host.querySelector('.wx-cutout-island'), null);
      assert.equal(document.querySelector('.wx-device-menu'), null, 'menu closes after choosing');
      assert.equal(document.activeElement.getAttribute('aria-label'), '选择预览设备');

      menu = await openPicker();
      await click(menu.querySelector('[data-device-id="iphone-se"]'));
      await waitFor(() => view.host.querySelector('.wx-device-classic .wx-device-homebutton'));
      assert.equal(view.host.querySelector('.wx-cutout-punch'), null);

      menu = await openPicker();
      await click(menu.querySelector('[data-device-id="pc-narrow"]'));
      await waitFor(() => view.host.querySelector('.wx-device-desktop[data-device="pc-narrow"] .wx-device-titlebar'));
      assert.equal(view.host.querySelector('.wx-device-screen').style.width, '1024px');

      menu = await openPicker();
      await click(menu.querySelector('[data-device-id="auto"]'));
      await waitFor(() => view.host.querySelector('.wx-responsive-preview') && !view.host.querySelector('.wx-device'));

      await waitFor(() => server.state.ui.previewDeviceId === 'auto', 2000);
      assert.equal(server.state.ui.previewDeviceId, 'auto');
      assert.equal(server.calls.filter((c) => c.action === 'draft.save').length, saveCallsBefore, 'device switching never saves the draft');
      assert.equal(server.state.drafts.get(server.state.activeId).revision, revisionBefore);

      // 选择 iPad Mini 并等待偏好落盘，然后重新挂载（模拟重新打开面板）恢复上次设备偏好
      menu = await openPicker();
      await click(menu.querySelector('[data-device-id="ipad-mini"]'));
      await waitFor(() => view.host.querySelector('.wx-device[data-device="ipad-mini"]'));
      await waitFor(() => server.state.ui.previewDeviceId === 'ipad-mini', 2000);
      await view.unmount();
      view = await mountWorkbench();
      await waitFor(() => view.host.querySelector('.wx-device[data-device="ipad-mini"]'));
    } finally {
      await view.unmount();
    }
  });

  it('asks for confirmation before deleting and removes the draft only after confirming', async () => {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    try {
      await waitFor(() => view.host.querySelector('.wx-empty'));
      await click(buttonByText(view.host, '新建草稿'));
      await waitFor(() => view.host.querySelector('textarea'));
      const draftId = server.state.activeId;

      await chooseAction(view, draftId, 'delete');
      await waitFor(() => document.querySelector('.dshx-dialog'));
      // 取消
      await click(buttonByText(document.querySelector('.dshx-dialog'), '取消'));
      await waitFor(() => !document.querySelector('.dshx-dialog'));
      assert.ok(server.state.drafts.has(draftId), 'cancel keeps the draft');

      await chooseAction(view, draftId, 'delete');
      await waitFor(() => document.querySelector('.dshx-dialog'));
      await click(buttonByText(document.querySelector('.dshx-dialog'), '删除'));
      await waitFor(() => !server.state.drafts.has(draftId));
      await waitFor(() => view.host.querySelector('.wx-empty')?.textContent.includes('还没有草稿'));
    } finally {
      await view.unmount();
    }
  });
});

describe('draft item menu', () => {
  /** 记录剪贴板写入；与浏览器一样接受值为 Promise 的 ClipboardItem。 */
  function installClipboard() {
    const writes = [];
    globalThis.ClipboardItem = class { constructor(items) { this.items = items; } };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          async write([item]) {
            const entry = {};
            for (const [type, blob] of Object.entries(item.items)) entry[type] = await (await blob).text();
            writes.push(entry);
          },
        },
      },
    });
    return writes;
  }

  async function twoDrafts() {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    await waitFor(() => view.host.querySelector('.wx-empty'));
    await click(buttonByText(view.host, '新建草稿'));
    await typeInto(await waitFor(() => view.host.querySelector('textarea')), '# 文章甲\n\n甲正文');
    await waitFor(() => server.state.drafts.get('d1')?.title === '文章甲', 4000);
    await click(buttonByText(view.host.querySelector('.wx-drafts-entry'), '新建'));
    await waitFor(() => view.host.querySelector('textarea')?.value === '');
    await typeInto(view.host.querySelector('textarea'), '# 文章乙\n\n乙正文');
    await waitFor(() => server.state.drafts.get('d2')?.title === '文章乙', 4000);
    return { server, view };
  }

  it('has no file dropdown, and both entry points exist in the list head and empty state', async () => {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    try {
      await waitFor(() => view.host.querySelector('.wx-empty-actions'));
      assert.equal(view.host.querySelector('button[aria-label="文件"]'), null);
      for (const selector of ['.wx-empty-actions', '.wx-drafts-entry']) {
        const labels = [...view.host.querySelector(selector).querySelectorAll('button')].map((b) => b.textContent.replace(/\s+/g, ''));
        assert.ok(labels.some((l) => l.startsWith('新建')) && labels.includes('打开文件夹'), selector);
      }
      assert.equal(buttonByText(view.host, '样式').disabled, true, 'style needs a draft');
      // 系统对话框里取消：什么也不弹
      server.state.pickedFolder = null;
      await click(buttonByText(view.host.querySelector('.wx-empty-actions'), '打开文件夹'));
      await waitFor(() => server.calls.some((c) => c.action === 'folder.pick'));
      assert.equal(document.querySelector('.dshx-dialog'), null);
      assert.equal(server.calls.some((c) => c.action === 'folder.files'), false);
    } finally {
      await view.unmount();
    }
  });

  it('lists the actions, hiding save-to-source for drafts without a file', async () => {
    const { server, view } = await twoDrafts();
    try {
      const actions = async (id) => [...(await openMenu(view, id)).querySelectorAll('[role="menuitem"]')].map((b) => b.dataset.action);
      assert.deepEqual(await actions('d1'), ['copy-wechat', 'copy-markdown', 'copy-html', 'save-as', 'export-html', 'rename', 'delete']);
      assert.equal(server.state.activeId, 'd2', 'opening a menu does not switch drafts');
      await click(document.querySelector('[role="menu"] [data-action="save-as"]'));
      await saveInto('保存', 'a.md');
      await waitFor(() => server.state.drafts.get('d1').sourcePath === '/tmp/a.md');
      await waitFor(() => view.host.querySelector('[data-draft-id="d1"]').textContent.includes('本地文件'));
      assert.deepEqual(await actions('d1'), ['copy-wechat', 'copy-markdown', 'copy-html', 'save-source', 'save-as', 'export-html', 'rename', 'delete']);
      assert.equal(view.host.querySelector('textarea').value, '# 文章乙\n\n乙正文');
    } finally {
      await view.unmount();
    }
  });

  it('copies and exports a non-active draft without touching the editor, and uses unsaved text for the active one', async () => {
    const { server, view } = await twoDrafts();
    const writes = installClipboard();
    try {
      const before = server.calls.length;
      await chooseAction(view, 'd1', 'copy-markdown');
      await waitFor(() => writes.length === 1);
      assert.equal(writes[0]['text/plain'], '# 文章甲\n\n甲正文');

      await chooseAction(view, 'd1', 'copy-wechat');
      await waitFor(() => writes.length === 2);
      assert.ok(writes[1]['text/html'].includes('甲正文') && writes[1]['text/html'].startsWith('<section'));
      assert.ok(writes[1]['text/plain'].includes('甲正文') && !writes[1]['text/plain'].includes('<section'));

      await chooseAction(view, 'd1', 'copy-html');
      await waitFor(() => writes.length === 3);
      assert.ok(writes[2]['text/plain'].startsWith('<section'));

      await chooseAction(view, 'd1', 'export-html');
      await saveInto('导出');
      const exported = await waitFor(() => server.calls.find((c) => c.action === 'export.html'));
      assert.ok(exported.payload.documentHtml.includes('甲正文') && !exported.payload.documentHtml.includes('乙正文'));
      assert.match(exported.payload.outputPath, /^\/tmp\/文章甲-wechat-\d{4}-\d{4}\.html$/, 'chosen folder plus a default name');

      const since = server.calls.slice(before).map((c) => c.action);
      assert.equal(since.includes('draft.setActive'), false);
      assert.equal(since.includes('draft.save'), false);
      assert.equal(server.state.activeId, 'd2');
      assert.equal(view.host.querySelector('textarea').value, '# 文章乙\n\n乙正文');

      await typeInto(view.host.querySelector('textarea'), '# 文章乙\n\n刚输入还没保存');
      await chooseAction(view, 'd2', 'copy-markdown');
      await waitFor(() => writes.length === 4);
      assert.equal(writes[3]['text/plain'], '# 文章乙\n\n刚输入还没保存');
    } finally {
      delete globalThis.ClipboardItem;
      await view.unmount();
    }
  });

  it('asks for a theme instead of substituting one for a draft whose theme is unavailable', async () => {
    const { server, view } = await twoDrafts();
    const writes = installClipboard();
    try {
      server.state.drafts.get('d1').themeId = 'gone';
      await chooseAction(view, 'd1', 'copy-wechat');
      await waitFor(() => document.body.textContent.includes('请先为该草稿重新选择主题'));
      await chooseAction(view, 'd1', 'export-html');
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      assert.equal(document.querySelector('.dshx-dialog'), null, 'no export prompt');
      assert.equal(writes.length, 0);
    } finally {
      delete globalThis.ClipboardItem;
      await view.unmount();
    }
  });

  it('keeps the disk file on a stale save-back and offers save-as or reload', async () => {
    const { server, view } = await twoDrafts();
    try {
      await chooseAction(view, 'd1', 'save-as');
      await saveInto('保存', 'a.md');
      await waitFor(() => view.host.querySelector('[data-draft-id="d1"]').textContent.includes('本地文件'));
      await click(view.host.querySelector('[data-draft-id="d1"] .wx-draft-main'));
      await waitFor(() => view.host.querySelector('textarea')?.value.includes('甲正文'));
      await chooseAction(view, 'd1', 'save-source');
      await waitFor(() => server.state.drafts.get('d1').sourceVersion === 'v1+1');
      await chooseAction(view, 'd1', 'save-source');
      await waitFor(() => server.state.drafts.get('d1').sourceVersion === 'v1+1+1');

      server.state.stale = true;
      await chooseAction(view, 'd1', 'save-source');
      const dialog = await waitFor(() => [...document.querySelectorAll('.dshx-dialog')].find((d) => d.textContent.includes('源文件已被修改')));
      assert.ok(buttonByText(dialog, '另存为…') && buttonByText(dialog, '用磁盘内容覆盖草稿'));
      await click(buttonByText(dialog, '取消'));
      assert.equal(server.state.drafts.get('d1').sourceVersion, 'v1+1+1');
    } finally {
      await view.unmount();
    }
  });

  it('shows the save failure inside the style dialog and retries there', async () => {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    try {
      await waitFor(() => view.host.querySelector('.wx-empty'));
      await click(buttonByText(view.host, '新建草稿'));
      await waitFor(() => view.host.querySelector('textarea'));
      const call = server.call;
      let failing = true;
      server.call = async (action, payload) => {
        if (failing && action === 'draft.save') throw { code: 'INTERNAL_ERROR', message: '磁盘已满' };
        return call(action, payload);
      };
      await click(buttonByText(view.host, '样式'));
      await click(document.querySelector('.wx-style-dialog input[value="orangeheart"]'));
      const status = () => document.querySelector('.wx-style-status');
      await waitFor(() => status()?.dataset.status === 'error');
      assert.equal(document.querySelector('.wx-style-dialog input[value="orangeheart"]').checked, true);
      failing = false;
      await click(status());
      await waitFor(() => server.state.drafts.get('d1').themeId === 'orangeheart' && status().dataset.status === 'saved');
      await click(buttonByText(document.querySelector('.dshx-dialog'), '完成'));
      assert.equal(document.querySelector('.wx-style-dialog'), null);
    } finally {
      await view.unmount();
    }
  });
});

describe('opening a folder', () => {
  async function mountEmpty() {
    const server = createServer();
    installFetch(server);
    const view = await mountWorkbench();
    await waitFor(() => view.host.querySelector('.wx-empty-actions'));
    return { server, view };
  }
  const open = (view) => click(buttonByText(view.host.querySelector('.wx-drafts-entry'), '打开文件夹'));

  it('lists the markdown files of the chosen folder and opens the clicked one', async () => {
    const { server, view } = await mountEmpty();
    try {
      await open(view);
      const row = await waitFor(() => document.querySelector('.wx-file-row[data-file="b.md"]'));
      assert.equal(document.querySelector('.dshx-dialog input'), null, 'no path typing');
      assert.equal(document.querySelectorAll('.wx-file-row').length, 2);
      await click(row);
      await waitFor(() => view.host.querySelector('textarea')?.value === '# 来自文件');
      assert.equal(server.calls.find((c) => c.action === 'file.open').payload.path, '/tmp/b.md');
      assert.equal(document.querySelector('.dshx-dialog'), null);
    } finally {
      await view.unmount();
    }
  });

  it('says so when the folder has no markdown and lets the user pick another', async () => {
    const { server, view } = await mountEmpty();
    try {
      server.state.pickedFolder = '/empty';
      await open(view);
      await waitFor(() => document.body.textContent.includes('这个文件夹里没有 Markdown 文件'));
      server.state.pickedFolder = '/tmp';
      await click(buttonByText(topDialog(), '换个文件夹…'));
      await waitFor(() => document.querySelector('.wx-file-row[data-file="a.md"]'));
    } finally {
      await view.unmount();
    }
  });

  it('browses folders in the app when the host has no system dialog', async () => {
    const { server, view } = await mountEmpty();
    try {
      server.state.pickerKind = 'browse';
      await open(view);
      await click(await waitFor(() => buttonByText(document.body, 'posts')));
      await waitFor(() => topDialog().textContent.includes('没有子文件夹'));
      await click(buttonByText(topDialog(), '选择此文件夹'));
      await waitFor(() => document.querySelector('.wx-file-row[data-file="post.md"]'));
    } finally {
      await view.unmount();
    }
  });
});
