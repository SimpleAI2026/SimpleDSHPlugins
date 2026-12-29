import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createConsoleLocale } from '../src/client/i18n.ts';
import { paginateNovelChapter } from '../src/client/features/narrative/novel-library-model.ts';
import { listNovelTemplates } from '../src/host/novel/templates.ts';
import { MAX_NOVEL_COVER_BYTES } from '../src/shared/novel-cover.ts';
import { FIRST_CHAPTER_OUTLINE_PATH } from '../src/shared/novel-template.ts';
import { filterNovelTemplatesByTab } from '../src/client/features/narrative/novel-template-filter.ts';

const require = createRequire(import.meta.url);
const { EN } = createConsoleLocale();
const tEnglish = (key) => EN[key] ?? key;
const templateCatalog = async () => ({ templates: listNovelTemplates() });
const STYLE_TEMPLATE_ID = 'wuxia-jinyong';
const template = listNovelTemplates().find(({ id }) => id === STYLE_TEMPLATE_ID);
const templateLabel = tEnglish(template.labelKey);
const templateId = STYLE_TEMPLATE_ID;
const { outputFiles: [client] } = await build({
  absWorkingDir: new URL('..', import.meta.url).pathname,
  stdin: {
    contents: `export { NovelLibrary } from './src/client/features/narrative/NovelLibrary.tsx';
      export { DirectoryPickerDialog } from './src/client/features/media/DirectoryPickerDialog.tsx';
      export { createConsoleShell } from './src/client/app/ConsoleShell.tsx';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true,
  write: false,
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-dom'],
  loader: { '.css': 'text' },
});

const work = (novelId, title, overrides = {}) => ({
  novelId, title, workspaceId: `space-${novelId}`, createdAt: '2026-12-01T08:50:20.000Z',
  hasCover: false, available: true, chapterCount: 0, totalWords: 0, ...overrides,
});
const templateWork = (novelId, title, overrides) => work(novelId, title, { templateId, templateVersion: template.version, ...overrides });
const click = (button) => act(async () => button.click());
const byButton = (element, name) => {
  const button = [...element.querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? node.textContent.trim()) === name);
  assert.ok(button, `Expected button: ${name}`);
  return button;
};
const card = (container, title) => container.querySelector(`article[aria-label="${title}"]`);
const dialog = (container) => container.querySelector('[role="dialog"]:not([aria-hidden="true"])');
const launch = (container) => container.querySelector('.mc-novel-template-launch');
const createCalls = (calls) => calls.filter(({ action }) => action === 'novel_library_create');
const targetCalls = (calls) => calls.filter(({ action }) => action === 'novel_template_target').map(({ payload }) => ({ ...payload }));
const openTemplate = (container) => click(byButton(container, templateLabel));
const backToWorks = (container) => click(byButton(container, '← My Works'));
const key = (dom, node, value, extra) => act(async () => {
  node.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...extra }));
});
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

class TestFileReader {
  readAsDataURL(blob) {
    void blob.arrayBuffer().then((bytes) => {
      this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;
      this.onload?.();
    }, () => this.onerror?.());
  }
  abort() { this.onabort?.(); }
}

async function mount(testContext, routes, options = {}) {
  const dom = new JSDOM('<main id="mount"></main>', { url: 'http://localhost/' });
  const oldGlobals = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true })) {
    oldGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};
  const module = { exports: {} };
  vm.runInNewContext(client.text, {
    module, exports: module.exports, require, window: dom.window, document: dom.window.document,
    Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, AbortController, DOMException,
    crypto: options.crypto ?? { randomUUID: globalThis.crypto.randomUUID.bind(globalThis.crypto) },
    IntersectionObserver: options.IntersectionObserver, FileReader: TestFileReader,
  });
  const container = dom.window.document.getElementById('mount');
  const root = createRoot(container);
  const calls = [];
  const opened = [];
  const unexpected = [];
  const call = async (action, payload, signal) => {
    calls.push({ action, payload, signal });
    const handler = routes[action] ?? {
      novel_library_templates: async () => options.shell ? templateCatalog() : { templates: [] },
      novel_template_preview: async () => ({ outline: '## 预览\n\nSeeded outline preview' }),
      state: async () => ({ configured: false }),
      media_preferences: async () => ({}),
      novel_library_pending: async () => ({ ok: true, pending: [] }),
      novel_library_validate_directory: async (payload) => ({ ok: true, valid: true, canonicalPath: payload?.path }),
      novel_scan: async () => ({ scan: { exists: true, files: [{ path: FIRST_CHAPTER_OUTLINE_PATH, name: '细纲_第001章.md', size: 27 }] } }),
      novel_status: async () => ({ initialized: true, nextChapter: 1, outline: { ready: true, path: FIRST_CHAPTER_OUTLINE_PATH }, templateId }),
      novel_committed_summary: async () => ({ chapters: [], counts: { chapterCount: 0, totalWords: 0 } }),
      novel_file_read: async () => ({ content: 'Seeded first-chapter outline' }),
    }[action];
    if (!handler) unexpected.push(action);
    assert.ok(handler, `Unexpected action: ${action}`);
    return handler(payload, signal);
  };
  const Shell = options.shell ? module.exports.createConsoleShell({
    t: tEnglish, call, storage: { loadMode: () => 'novel', loadModeVisibility: () => ({ novel: true }) },
    getIdeas: () => [], isLayoutAvailable: () => true, returnToChat: () => true, openSession: () => 'opened',
    subscribeCommand: () => () => {}, reportActiveState: () => {},
  }) : null;
  const app = async (key = 'initial', focusOnMount = false) => act(async () => root.render(Shell
    ? React.createElement(Shell, { key })
    : React.createElement(module.exports.NovelLibrary, { key, t: tEnglish, onOpenWork: (book) => opened.push(book), focusOnMount, call })));
  testContext.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [name, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    assert.deepEqual(unexpected, [], 'Only expected host actions are used');
  });
  await app();
  return { dom, container, calls, opened, app };
}

async function mountPicker(testContext, props) {
  const dom = new JSDOM('<main id="mount"></main>', { url: 'http://localhost/' });
  const oldGlobals = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true })) {
    oldGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};
  const mod = { exports: {} };
  vm.runInNewContext(client.text, {
    module: mod, exports: mod.exports, require, window: dom.window, document: dom.window.document,
    Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, AbortController, DOMException,
    crypto: { randomUUID: globalThis.crypto.randomUUID.bind(globalThis.crypto) }, FileReader: TestFileReader,
  });
  const container = dom.window.document.getElementById('mount');
  const root = createRoot(container);
  let unmounted = false;
  const listCalls = [];
  const call = props.call;
  const wrappedCall = (action, payload, signal) => {
    if (action === 'list_output_directory') listCalls.push({ payload, signal });
    return call(action, payload, signal);
  };
  const unmount = async () => {
    if (unmounted) return;
    unmounted = true;
    await act(async () => root.unmount());
  };
  await act(async () => {
    root.render(React.createElement(mod.exports.DirectoryPickerDialog, {
      t: tEnglish, onClose: () => {}, onSelect: async () => {}, ...props, call: wrappedCall,
    }));
  });
  testContext.after(async () => {
    await unmount();
    dom.window.close();
    for (const [name, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  return { dom, container, listCalls, unmount };
}

const pickerDefaultEntries = [
  { name: '.git', path: '/home/u/.git', hidden: true },
  { name: 'sub', path: '/home/u/sub', hidden: false },
];

test('目录选择器默认不滤隐藏项且默认从 home 列举', async (context) => {
  const def = await mountPicker(context, {
    call: async () => ({ path: '/home/u', home: '/home/u', crumbs: [{ name: 'u', path: '/home/u' }], entries: pickerDefaultEntries, truncated: false }),
  });
  assert.deepEqual({ ...def.listCalls[0].payload }, {});
  assert.deepEqual([...def.container.querySelectorAll('.mc-directory-entry')].map((n) => n.textContent.slice(1)), ['.git', 'sub']);
});

test('目录选择器 hideHidden 过滤列表保留面包屑且从 initialPath 开始', async (context) => {
  const scoped = await mountPicker(context, {
    initialPath: '/a/b',
    hideHidden: true,
    call: async (action, payload) => {
      assert.equal(action, 'list_output_directory');
      return {
        path: payload?.path || '/home/u', home: '/home/u',
        crumbs: [{ name: '/', path: '/' }, { name: 'a', path: '/a' }, { name: 'b', path: '/a/b' }],
        entries: pickerDefaultEntries.map((e) => ({ ...e, path: `${payload?.path || ''}/${e.name}` })), truncated: false,
      };
    },
  });
  assert.deepEqual({ ...scoped.listCalls[0].payload }, { path: '/a/b' });
  assert.deepEqual([...scoped.container.querySelectorAll('.mc-directory-entry')].map((n) => n.textContent.slice(1)), ['sub']);
  assert.deepEqual([...scoped.container.querySelectorAll('.mc-directory-crumb button')].map((n) => n.textContent), ['/', 'a', 'b']);
});

test('目录选择器 initialPath 失效回退 home 且不保留首屏错误', async (context) => {
  const listed = [];
  const fallback = await mountPicker(context, {
    initialPath: '/gone/path',
    call: async (action, payload) => {
      listed.push(payload);
      if (payload?.path === '/gone/path') throw Object.assign(new Error('cannot list /gone/path: ENOENT'), { code: 'directory-unreadable' });
      return { path: '/home/u', home: '/home/u', crumbs: [], entries: [], truncated: false };
    },
  });
  assert.deepEqual(listed.map((p) => p?.path ?? null), ['/gone/path', null]);
  assert.equal(fallback.container.querySelector('.mc-directory-current').textContent, '/home/u');
  assert.equal(fallback.container.querySelector('[role="alert"]'), null);
});

test('目录选择器新建文件夹同名错误使用本地化提示', async (context) => {
  const existsErr = await mountPicker(context, {
    call: async (action) => {
      if (action === 'list_output_directory') return { path: '/home/u', home: '/home/u', crumbs: [], entries: [], truncated: false };
      throw Object.assign(new Error('/home/u/dup already exists: cannot create'), { code: 'directory-exists' });
    },
  });
  await setTitle(existsErr.dom, existsErr.container, 'dup');
  await click(byButton(existsErr.container, 'Create'));
  const alertText = existsErr.container.querySelector('[role="alert"]').textContent;
  assert.match(alertText, /A folder with this name already exists/);
  assert.doesNotMatch(alertText, /cannot create|already exists:/);
});

test('目录选择器关闭时中止进行中的列举且不显示中止错误', async (context) => {
  let signalOfFirst;
  const first = deferred();
  let closed = false;
  const handle = await mountPicker(context, {
    onClose: () => { closed = true; },
    call: async (action, payload, signal) => {
      signalOfFirst = signal;
      return first.promise;
    },
  });
  assert.equal(handle.container.querySelector('[role="alert"]'), null);
  await click(byButton(handle.container, 'Cancel'));
  assert.equal(closed, true);
  await handle.unmount();
  assert.equal(signalOfFirst.aborted, true, '关闭选择器中止进行中的 list_output_directory 请求');
  await act(async () => first.resolve({ path: '/slow', crumbs: [], entries: [] }));
});

async function setTitle(dom, container, value) {
  const input = (dialog(container) ?? launch(container)).querySelector('input:not([type="radio"])');
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    input.dispatchEvent(new dom.window.Event('keyup', { bubbles: true }));
  });
}

test('书架区分作品加载失败和空列表，空作品书架仍独立展示可聚焦模板卡', async (context) => {
  let listCalls = 0;
  const { container, dom } = await mount(context, {
    novel_library_list: async () => {
      listCalls++;
      if (listCalls === 1) throw new Error('Registry cannot be opened');
      return { works: [] };
    },
    novel_library_templates: templateCatalog,
  });
  assert.match(container.querySelector('[role="alert"]').textContent, /Registry cannot be opened/);
  const shelf = container.querySelector('.mc-novel-template-shelf');
  assert.equal(shelf.querySelector('h2').textContent, 'Templates');
  byButton(shelf, templateLabel).focus();
  assert.equal(dom.window.document.activeElement, byButton(shelf, templateLabel));
  await click(byButton(container, 'Retry'));
  assert.equal(container.querySelector('h1').textContent, 'My Works');
  assert.equal(container.querySelector('[role="alert"]'), null);
  assert.equal(container.querySelector('.mc-novel-library-grid').textContent.trim(), '+Create Novel');
  assert.equal(container.querySelector('article'), null);
  assert.ok(byButton(shelf, templateLabel));
  assert.equal(listCalls, 2);
});

test('作品统计受限时不显示假的零，阅读和设置不会打开创作详情，返回后重新取摘要', async (context) => {
  let listCalls = 0;
  const { dom, container, opened, app } = await mount(context, {
    novel_library_list: async () => ({ works: [
      work('a', 'Book A', { chapterCount: ++listCalls, totalWords: 127 }),
      work('b', 'Book B', { available: false, error: { code: 'missing', message: 'Workspace was deleted' } }),
      work('c', 'Book C', { chapterCount: undefined, totalWords: undefined }),
    ] }),
    novel_library_read: async () => ({ chapters: [] }),
    novel_library_cover: async () => ({ cover: null }),
  });
  assert.match(card(container, 'Book A').textContent, /Chapters: 1.*Text characters: 127/);
  assert.match(card(container, 'Book B').textContent, /Work unavailable.*Workspace was deleted/);
  assert.doesNotMatch(card(container, 'Book B').textContent, /Chapters: 0/);
  assert.equal(byButton(card(container, 'Book B'), 'Book B').disabled, true);
  assert.match(card(container, 'Book C').textContent, /Chapter statistics unavailable/);
  await click(byButton(container, 'Reading Mode: Book A'));
  assert.match(dialog(container).textContent, /No completed chapters yet/);
  assert.ok(byButton(dialog(container), 'Previous Page').disabled && byButton(dialog(container), 'Next Page').disabled);
  await click(byButton(dialog(container), 'Close'));
  await click(byButton(container, 'Settings: Book A'));
  assert.ok(dialog(container));
  assert.deepEqual(opened, []);
  await click(byButton(dialog(container), 'Cancel'));
  await click(byButton(container, 'Book A'));
  assert.deepEqual(opened.map((book) => book.novelId), ['a']);
  assert.match(byButton(container, 'Book A').textContent, /Continue Writing/);
  await app('returned-to-library', true);
  assert.match(card(container, 'Book A').textContent, /Chapters: 2/);
  assert.equal(dom.window.document.activeElement, container.querySelector('h1'));
});

test('原生目录取消不创建；显式确认失败重试复用作品 ID，并留在书架', async (context) => {
  let pickCalls = 0;
  let list = [];
  let creates = 0;
  const { dom, container, calls, opened, app } = await mount(context, {
    novel_library_list: async () => ({ works: list }),
    novel_library_templates: templateCatalog,
    pick_output_directory: async () => ++pickCalls === 1 ? { kind: 'native', cancelled: true } : { kind: 'native', path: '/books/a' },
    novel_library_create: async ({ novelId, title }) => {
      if (++creates === 1) throw new Error('Connection was interrupted');
      list = [work(novelId, title)];
      return { work: list[0] };
    },
  });
  const createCard = container.querySelector('.mc-novel-library-create');
  await click(createCard);
  await setTitle(dom, container, '  Book A  ');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.ok(byButton(dialog(container), 'Confirm Creation').disabled);
  await click(byButton(dialog(container), 'Cancel'));
  assert.equal(dom.window.document.activeElement, createCard);
  assert.equal(calls.filter((entry) => entry.action === 'novel_library_create').length, 0);
  await click(createCard);
  await setTitle(dom, container, '  Book A  ');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.match(dialog(container).textContent, /\/books\/a.*only for this novel.*dedicated DeepSeek Harness workspace/);
  assert.equal(creates, 0);
  await click(byButton(dialog(container), 'Confirm Creation'));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Connection was interrupted/);
  assert.equal(card(container, 'Book A'), null);
  const stored = dom.window.sessionStorage.getItem('mycreator.novel.create-receipts.v1');
  const [receipt] = JSON.parse(stored);
  assert.match(receipt.key, /^(?:sha256|fnv64):/);
  assert.doesNotMatch(stored, /\/books\/a|Book A/);
  assert.deepEqual(Object.keys(receipt), ['key', 'novelId']);
  await app('reloaded-after-failure');
  assert.equal(dialog(container), null);
  assert.equal(creates, 1, 'loading the library never submits a pending attempt');
  await click(container.querySelector('.mc-novel-library-create'));
  await setTitle(dom, container, 'Book A');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.equal(creates, 1, 're-selecting the same inputs still requires confirmation');
  await click(byButton(dialog(container), 'Confirm Creation'));
  assert.equal(dialog(container), null);
  assert.match(card(container, 'Book A').textContent, /Chapters: 0.*Text characters: 0/);
  const [first, second] = calls.filter((entry) => entry.action === 'novel_library_create');
  assert.equal(receipt.novelId, first.payload.novelId);
  assert.deepEqual(JSON.parse(dom.window.sessionStorage.getItem('mycreator.novel.create-receipts.v1')), []);
  assert.match(first.payload.novelId, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
  assert.deepEqual(first.payload, second.payload);
  assert.deepEqual({ ...first.payload }, { novelId: first.payload.novelId, title: 'Book A', path: '/books/a', confirm: true });
  assert.deepEqual(opened, []);
});

test('模板卡立即进入续写页；首次原生选目录显式确认，重试沿用确认并同页打开真实续写工作台', async (context) => {
  const firstTarget = deferred();
  let resolutions = 0;
  let picks = 0;
  let firstRequest;
  const works = [work('another', 'Existing Work', { chapterCount: 2, totalWords: 218 })];
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works }),
    novel_template_target: async () => ++resolutions === 1 ? firstTarget.promise : { state: 'empty' },
    pick_output_directory: async () => ++picks === 1 ? { kind: 'native', cancelled: true } : { kind: 'native', path: '/books/borderlands' },
    novel_library_create: async (payload) => {
      if (!firstRequest) {
        firstRequest = payload;
        throw new Error('Connection was interrupted after confirmation');
      }
      const created = templateWork(payload.novelId, payload.title);
      works.push(created);
      return { work: created };
    },
  }, { shell: true });
  const receipts = () => JSON.parse(dom.window.sessionStorage.getItem('mycreator.novel.create-receipts.v1') ?? '[]');
  await openTemplate(container);
  assert.equal(container.querySelector('h1').textContent, templateLabel);
  assert.equal(dom.window.document.activeElement, container.querySelector('h1'));
  assert.equal(container.querySelector('.mc-novel-template-shelf'), null);
  assert.equal(dialog(container), null);
  assert.ok(launch(container).textContent.includes(tEnglish('novelTemplateTargetLoading')));
  assert.equal(calls.some(({ action }) => action === 'novel_status'), false);
  await act(async () => firstTarget.resolve({ state: 'empty' }));
  assert.equal(launch(container).querySelector('input').value, '');
  assert.ok(launch(container).textContent.includes(tEnglish(template.descriptionKey)));
  assert.ok(launch(container).textContent.includes(tEnglish('novelLibraryTemplatePrefill')));
  await click(byButton(launch(container), 'Choose Novel Folder'));
  assert.ok(byButton(launch(container), 'Confirm Creation').disabled);
  await backToWorks(container);
  assert.equal(dom.window.document.activeElement, container.querySelector('h1'));
  assert.equal(createCalls(calls).length, 0);
  assert.deepEqual(receipts(), []);

  await openTemplate(container);
  const heading = container.querySelector('h1');
  await setTitle(dom, container, '  Rain at the Ferry  ');
  await click(byButton(launch(container), 'Choose Novel Folder'));
  assert.match(launch(container).textContent, /\/books\/borderlands.*dedicated DeepSeek Harness workspace/);
  assert.equal(createCalls(calls).length, 0);
  await click(byButton(launch(container), 'Confirm Creation'));
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /Connection was interrupted/);
  assert.deepEqual(receipts().map(({ novelId }) => novelId), [firstRequest.novelId]);
  assert.equal(calls.some(({ action }) => action === 'novel_status'), false);

  const confirm = byButton(launch(container), 'Confirm Creation');
  await act(async () => { confirm.click(); confirm.click(); });
  assert.deepEqual(createCalls(calls).map(({ payload }) => ({ ...payload })), Array(2).fill({
    templateId, templateLaunch: true, novelId: firstRequest.novelId, title: 'Rain at the Ferry', path: '/books/borderlands', confirm: true,
  }));
  assert.deepEqual(receipts(), []);
  assert.equal(container.querySelector('h1'), heading, 'the same detail shell becomes the registered work');
  assert.equal(heading.textContent, 'Rain at the Ferry');
  assert.equal(dom.window.document.activeElement, heading);
  assert.equal(launch(container), null);
  assert.equal(dialog(container), null);
  assert.ok(container.querySelector('.mc-novel-files'));
  assert.equal(calls.find(({ action }) => action === 'novel_file_read').payload.path, FIRST_CHAPTER_OUTLINE_PATH);
  assert.match(container.querySelector('.mc-novel-files').textContent, /Seeded first-chapter outline/);
  assert.equal(calls.some(({ action }) => /session|^novel_(?:run_start|commit)$/u.test(action)), false);
  await backToWorks(container);
  assert.match(card(container, 'Existing Work').textContent, /Chapters: 2.*Text characters: 218/);
  assert.match(card(container, 'Rain at the Ferry').textContent, /Chapters: 0.*Text characters: 0/);
});

test('模板目录错误和重试独立于作品，空白创建不读取或展示模板选项', async (context) => {
  const late = deferred();
  let requests = 0;
  let listRequests = 0;
  const { dom, container, calls, app } = await mount(context, {
    novel_library_list: async () => { listRequests++; return { works: [work('book', 'Old book')] }; },
    novel_library_templates: async () => {
      if (++requests === 1) return late.promise;
      if (requests === 2) throw new Error('Catalog is unavailable');
      return templateCatalog();
    },
    pick_output_directory: async () => ({ kind: 'native', path: '/books/blank' }),
    novel_library_create: async ({ novelId, title }) => ({ work: work(novelId, title) }),
  });
  assert.equal(container.querySelector('.mc-novel-template-shelf [role="status"]').textContent, tEnglish('novelLibraryTemplatesLoading'));
  await app('reloaded');
  assert.equal(calls.find(({ action }) => action === 'novel_library_templates').signal.aborted, true);
  await act(async () => late.resolve(await templateCatalog()));
  const shelf = container.querySelector('.mc-novel-template-shelf');
  assert.match(shelf.querySelector('[role="alert"]').textContent, /Catalog is unavailable/);
  assert.equal(shelf.querySelector('.mc-novel-template-card'), null);
  assert.ok(card(container, 'Old book'));

  await click(container.querySelector('.mc-novel-library-create'));
  assert.doesNotMatch(dialog(container).textContent, /Templates|Borderlands/);
  assert.equal(requests, 2, 'opening the blank modal does not load the template catalog');
  await setTitle(dom, container, 'Blank work');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.equal(calls.some(({ action }) => action === 'novel_library_create'), false);
  await click(byButton(dialog(container), 'Confirm Creation'));
  assert.equal(Object.hasOwn(calls.find(({ action }) => action === 'novel_library_create').payload, 'templateId'), false);
  assert.equal(dialog(container), null);
  const beforeRetry = listRequests;
  await click(byButton(shelf, 'Retry'));
  assert.equal(shelf.querySelector('[role="alert"]'), null);
  assert.ok(byButton(shelf, templateLabel));
  assert.equal(listRequests, beforeRetry, 'retrieving templates again does not reload the works');
});

test('Web 目录浏览可取消读取、显示失败并重试，选择目录本身不创建作品', async (context) => {
  const loading = deferred();
  let reads = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
    pick_output_directory: async () => ({ kind: 'browse' }),
    list_output_directory: async () => {
      if (++reads === 1) return loading.promise;
      if (reads === 2) throw new Error('Directory is not accessible');
      return { path: '/books/web', home: '/books', crumbs: [], entries: [] };
    },
  });
  await click(container.querySelector('.mc-novel-library-create'));
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.ok(byButton(dialog(container), 'Select This Directory').disabled);
  await click(byButton(dialog(container), 'Cancel'));
  assert.equal(calls.find((entry) => entry.action === 'list_output_directory').signal.aborted, true);
  assert.equal(dom.window.document.activeElement, byButton(dialog(container), 'Choose Novel Folder'));
  await act(async () => loading.resolve({ path: '/obsolete', crumbs: [], entries: [] }));
  await setTitle(dom, container, 'Web book');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Directory is not accessible/);
  assert.doesNotMatch(dialog(container).textContent, /Loading workspace/);
  assert.equal(byButton(dialog(container), 'Select This Directory').disabled, true);
  await click(byButton(dialog(container), 'Retry'));
  await click(byButton(dialog(container), 'Select This Directory'));
  assert.match(dialog(container).textContent, /\/books\/web/);
  assert.equal(calls.some((entry) => entry.action === 'novel_library_create'), false);
  await click(byButton(dialog(container), 'Cancel'));
});

test('系统目录选择取消或失败后恢复丢失的焦点，但不抢走作者主动移动的焦点', async (context) => {
  const cancelled = deferred();
  const failed = Promise.withResolvers();
  const deliberatelyMoved = Promise.withResolvers();
  const replies = [cancelled, failed, deliberatelyMoved];
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_template_target: async () => ({ state: 'empty' }),
    pick_output_directory: async () => replies.shift().promise,
  }, { shell: true });
  await openTemplate(container);
  const trigger = byButton(launch(container), 'Choose Novel Folder');
  trigger.focus();
  await click(trigger);
  assert.equal(trigger.disabled, true);
  trigger.blur();
  await act(async () => cancelled.resolve({ kind: 'native', cancelled: true }));
  assert.equal(dom.window.document.activeElement, trigger);

  await click(trigger);
  trigger.blur();
  await act(async () => failed.reject(new Error('Native picker unavailable')));
  assert.equal(dom.window.document.activeElement, trigger);
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /Native picker unavailable/);

  await click(trigger);
  const title = launch(container).querySelector('input');
  title.focus();
  await act(async () => deliberatelyMoved.reject(new Error('Still unavailable')));
  assert.equal(dom.window.document.activeElement, title);
  assert.equal(createCalls(calls).length, 0);
});

test('原生选定重叠目录即时预检禁用提交，改选合法目录后放行创建', async (context) => {
  const picks = ['/books/conflict', '/books/good'];
  let created = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
    pick_output_directory: async () => ({ kind: 'native', path: picks.shift() }),
    novel_library_validate_directory: async ({ path }) => path === '/books/conflict'
      ? { ok: true, valid: false, code: 'novel_directory_overlap', message: '所选文件夹与已登记小说「已有书」的目录重叠', conflictKind: 'work' }
      : { ok: true, valid: true, canonicalPath: path },
    novel_library_create: async ({ novelId, title, path }) => { created += 1; return { work: work(novelId, title) }; },
  });
  await click(container.querySelector('.mc-novel-library-create'));
  await setTitle(dom, container, 'New Book');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.match(dialog(container).textContent, /\/books\/conflict/);
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /已登记小说/);
  assert.equal(byButton(dialog(container), 'Confirm Creation').disabled, true);
  assert.equal(createCalls(calls).length, 0);

  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.equal(byButton(dialog(container), 'Confirm Creation').disabled, false);
  await click(byButton(dialog(container), 'Confirm Creation'));
  assert.equal(created, 1);
  assert.equal(createCalls(calls)[0].payload.path, '/books/good');
});

test('浏览选非空目录就地报错不关闭不回填，改选子目录合法后关闭并回填', async (context) => {
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
    pick_output_directory: async () => ({ kind: 'browse' }),
    list_output_directory: async (payload) => {
      const current = payload?.path || '/books/parent';
      return {
        path: current, home: '/books',
        crumbs: [{ name: 'books', path: '/books' }, { name: 'parent', path: '/books/parent' }],
        entries: [{ name: 'child', path: '/books/parent/child', hidden: false }], truncated: false,
      };
    },
    novel_library_validate_directory: async ({ path }) => path === '/books/parent'
      ? { ok: true, valid: false, code: 'novel_directory_not_empty', message: '该文件夹非空，不能用于创建新小说。' }
      : { ok: true, valid: true, canonicalPath: path },
  });
  await click(container.querySelector('.mc-novel-library-create'));
  await setTitle(dom, container, 'Browse Book');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.ok(container.querySelector('.mc-directory-modal'));
  await click(byButton(container.querySelector('.mc-directory-modal'), 'Select This Directory'));
  assert.ok(container.querySelector('.mc-directory-modal'), '预检失败时浏览选择器保持打开');
  assert.match(container.querySelector('.mc-directory-modal [role="alert"]').textContent, /该文件夹非空/);
  assert.equal(dialog(container).querySelector('output'), null, '无效目录不回填到创建表单');
  assert.equal(createCalls(calls).length, 0);

  await click(byButton(container.querySelector('.mc-directory-list'), '▸child'));
  await click(byButton(container.querySelector('.mc-directory-modal'), 'Select This Directory'));
  assert.equal(container.querySelector('.mc-directory-modal'), null, '合法目录预检通过后浏览选择器关闭');
  assert.equal(dialog(container).querySelector('output').textContent, '/books/parent/child');
  assert.equal(createCalls(calls).length, 0);
});

test('小说重开浏览从已选目录开始、隐藏子目录不显示且面包屑完整', async (context) => {
  const listPayloads = [];
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
    pick_output_directory: async () => ({ kind: 'browse' }),
    list_output_directory: async (payload) => {
      listPayloads.push(payload);
      return {
        path: payload?.path || '/books/last', home: '/books',
        crumbs: [{ name: 'books', path: '/books' }, { name: 'last', path: '/books/last' }],
        entries: [
          { name: '.git', path: `${payload?.path || '/books/last'}/.git`, hidden: true },
          { name: 'sub', path: `${payload?.path || '/books/last'}/sub`, hidden: false },
        ],
        truncated: false,
      };
    },
  });
  await click(container.querySelector('.mc-novel-library-create'));
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.deepEqual([...container.querySelector('.mc-directory-modal').querySelectorAll('.mc-directory-entry')].map((n) => n.textContent.slice(1)), ['sub']);
  await click(byButton(container.querySelector('.mc-directory-modal'), 'Select This Directory'));
  assert.equal(dialog(container).querySelector('output').textContent, '/books/last');

  listPayloads.length = 0;
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.equal(listPayloads.length, 1);
  assert.equal(listPayloads[0].path, '/books/last', '重开浏览从当前已选目录开始列举');
  const entries = [...container.querySelector('.mc-directory-modal').querySelectorAll('.mc-directory-entry')].map((n) => n.textContent.slice(1));
  assert.deepEqual(entries, ['sub']);
  assert.deepEqual([...container.querySelector('.mc-directory-modal').querySelectorAll('.mc-directory-crumb button')].map((n) => n.textContent), ['books', 'last']);
  await click(byButton(container.querySelector('.mc-directory-modal'), 'Cancel'));
});

test('原生取消与浏览中途关闭都不报错也不触发预检或创建', async (context) => {
  const deferredList = deferred();
  let listSignal;
  const picks = [{ kind: 'native', cancelled: true }, { kind: 'browse' }];
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
    pick_output_directory: async () => picks.shift(),
    list_output_directory: async (payload, signal) => { listSignal = signal; return deferredList.promise; },
  });
  await click(container.querySelector('.mc-novel-library-create'));
  await setTitle(dom, container, 'Cancel Book');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.equal(calls.some((entry) => entry.action === 'novel_library_validate_directory'), false);
  assert.equal(createCalls(calls).length, 0);
  assert.equal(dialog(container).querySelector('[role="alert"]'), null);

  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.ok(container.querySelector('.mc-directory-modal'));
  await click(byButton(container.querySelector('.mc-directory-modal'), 'Cancel'));
  assert.equal(container.querySelector('.mc-directory-modal'), null, '浏览选择器已关闭');
  assert.equal(listSignal.aborted, true, '关闭浏览中止进行中的列举');
  await act(async () => deferredList.resolve({ path: '/late', home: '/', crumbs: [], entries: [] }));
  assert.equal(dialog(container).querySelector('output'), null, '迟到响应不写入表单');
  assert.equal(calls.some((entry) => entry.action === 'novel_library_validate_directory'), false);
  assert.equal(createCalls(calls).length, 0);
  assert.equal(container.querySelector('[role="alert"]'), null);
  await click(byButton(dialog(container), 'Cancel'));
});

test('创建对话框展示并安全清理未完成记录，清理后重叠目录预检转绿可原地建书', async (context) => {
  let pending = [
    { novelId: 'p1', title: '卡死甲', path: '/books/stuck-a', createdAt: '2026-12-28T01:00:00.000Z' },
    { novelId: 'p2', title: '模板未完', path: '/books/stuck-b', createdAt: '2026-12-28T01:05:00.000Z', templateId, templateLaunch: true },
  ];
  let works = [];
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works }),
    novel_library_templates: templateCatalog,
    novel_library_pending: async () => ({ ok: true, pending }),
    novel_library_discard_pending: async ({ novelId, confirm }) => {
      assert.equal(confirm, true);
      pending = pending.filter((item) => item.novelId !== novelId);
      return { ok: true, novelId, workspaceRemoved: true };
    },
    pick_output_directory: async () => ({ kind: 'native', path: '/books/stuck-a' }),
    novel_library_validate_directory: async ({ path }) => pending.some((item) => item.path === path)
      ? { ok: true, valid: false, code: 'novel_directory_overlap', message: '与未完成的创建「卡死甲」重叠', conflictKind: 'pending' }
      : { ok: true, valid: true, canonicalPath: path },
    novel_library_create: async ({ novelId, title, path }) => {
      const w = work(novelId, title);
      works = [w];
      return { ok: true, work: w };
    },
  });
  assert.equal(calls.some((entry) => entry.action === 'novel_library_pending'), false, '书架挂载不预取清理列表');
  await click(container.querySelector('.mc-novel-library-create'));
  assert.ok(dialog(container).querySelector('.mc-novel-pending-list'), '清理列表在创建对话框内');
  assert.equal(container.querySelector('.mc-novel-library-grid .mc-novel-pending-list'), null);
  assert.match(dialog(container).querySelector('.mc-novel-pending-list').textContent, /卡死甲.*stuck-a.*模板未完.*wuxia-jinyong/);

  await setTitle(dom, container, '原地重建');
  await click(byButton(dialog(container), 'Choose Novel Folder'));
  assert.equal(byButton(dialog(container), 'Confirm Creation').disabled, true, '被未完成记录重叠占用时禁用提交');

  const rowP1 = () => dialog(container).querySelector('.mc-novel-pending-item[data-novel-id="p1"]');
  const discardCalls = () => calls.filter((entry) => entry.action === 'novel_library_discard_pending');
  await click(byButton(rowP1(), 'Discard'));
  await click(byButton(rowP1(), 'Cancel'));
  assert.equal(discardCalls().length, 0, '内联确认取消不发放弃请求');
  assert.ok(rowP1());

  await click(byButton(rowP1(), 'Discard'));
  await click(byButton(rowP1(), 'Confirm discard'));
  assert.equal(discardCalls().length, 1);
  assert.equal(rowP1(), null, '已清理项从列表移除');
  assert.ok(dialog(container).querySelector('.mc-novel-pending-item[data-novel-id="p2"]'), '未操作的其它记录保留');
  assert.equal(byButton(dialog(container), 'Confirm Creation').disabled, false, '清理后目录预检刷新并放行');

  await click(byButton(dialog(container), 'Confirm Creation'));
  assert.equal(dialog(container), null);
  assert.ok(card(container, '原地重建'));
  assert.equal(container.querySelector('.mc-novel-pending-list'), null);
});

test('无未完成记录时创建对话框不显示清理区块', async (context) => {
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [work('w1', 'Existing')] }),
    novel_library_templates: templateCatalog,
  });
  await click(container.querySelector('.mc-novel-library-create'));
  assert.equal(dialog(container).querySelector('.mc-novel-pending-list'), null);
  assert.ok(card(container, 'Existing'));
  await click(byButton(dialog(container), 'Cancel'));
});

test('模板续写使用页内 Web 目录浏览，取消或选好目录后返回均不登记作品', async (context) => {
  const old = deferred();
  let reads = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_template_target: async () => ({ state: 'empty' }),
    pick_output_directory: async () => ({ kind: 'browse' }),
    list_output_directory: async () => {
      if (++reads === 1) return old.promise;
      if (reads === 2) throw new Error('Cannot browse this directory');
      return { path: '/books/web', home: '/books', crumbs: [], entries: [] };
    },
  }, { shell: true });
  await openTemplate(container);
  await setTitle(dom, container, 'Web Folder Novel');
  const picker = () => container.querySelector('.mc-novel-directory-picker');
  const selectFolder = byButton(launch(container), 'Choose Novel Folder');
  await click(selectFolder);
  assert.ok(picker());
  assert.equal(dialog(container), null);
  assert.equal(container.querySelector('.mc-modal-backdrop'), null);
  assert.equal(dom.window.document.activeElement, picker().querySelector('h3'));
  assert.ok(byButton(launch(container), 'Confirm Creation').disabled);
  await key(dom, dom.window.document.activeElement, 'Escape');
  assert.equal(calls.find(({ action }) => action === 'list_output_directory').signal.aborted, true);
  assert.equal(dom.window.document.activeElement, selectFolder);
  await act(async () => old.resolve({ path: '/obsolete', crumbs: [], entries: [] }));
  assert.equal(picker(), null);
  await click(selectFolder);
  assert.match(picker().querySelector('[role="alert"]').textContent, /Cannot browse this directory/);
  assert.ok(byButton(picker(), 'Select This Directory').disabled);
  await click(byButton(picker(), 'Retry'));
  await click(byButton(picker(), 'Select This Directory'));
  assert.equal(picker(), null);
  assert.equal(dom.window.document.activeElement, selectFolder);
  assert.equal(launch(container).querySelector('output').textContent, '/books/web');
  assert.equal(byButton(launch(container), 'Confirm Creation').disabled, false);
  await backToWorks(container);
  assert.equal(createCalls(calls).length, 0);
});

test('刷新后未完成的确认展示原书名原目录并预填，一键按原作品 ID 重试', async (context) => {
  let pending = false;
  let request;
  const { dom, container, calls, app } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: async () => ({ templates: [{ ...template, version: pending ? template.version + 1 : template.version }] }),
    novel_template_target: async () => pending ? { state: 'empty', pending: true } : { state: 'empty' },
    novel_library_pending: async () => ({
      ok: true,
      pending: request ? [{ novelId: request.novelId, title: request.title, path: request.path, createdAt: '2026-12-28T01:00:00.000Z', templateId, templateLaunch: true }] : [],
    }),
    pick_output_directory: async () => ({ kind: 'native', path: '/books/resume' }),
    novel_library_create: async (payload) => {
      if (!pending) {
        pending = true;
        request = payload;
        throw new Error('Workspace creation was interrupted');
      }
      return { work: templateWork(request.novelId, request.title) };
    },
  }, { shell: true });
  await openTemplate(container);
  await setTitle(dom, container, 'Original title');
  await click(byButton(launch(container), 'Choose Novel Folder'));
  await click(byButton(launch(container), 'Confirm Creation'));
  assert.equal(createCalls(calls).length, 1);
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /Workspace creation was interrupted/);

  await app('browser-reloaded');
  await openTemplate(container);
  assert.ok(launch(container).textContent.includes(tEnglish('novelTemplateRetryOriginal')));
  const titleInput = launch(container).querySelector('input');
  assert.equal(titleInput.value, 'Original title', '自动预填原书名');
  assert.equal(titleInput.readOnly, true, '续作模式锁定原书名');
  assert.equal(launch(container).querySelector('output').textContent, '/books/resume', '展示并预填原目录');
  assert.equal([...launch(container).querySelectorAll('button')].some((b) => b.textContent.trim() === 'Choose Novel Folder'), false, '续作模式不提供换目录入口');
  await act(async () => {});
  assert.equal(createCalls(calls).length, 1, '预填与预检不会自动重放创建');
  assert.equal(byButton(launch(container), 'Confirm Creation').disabled, false);
  await click(byButton(launch(container), 'Confirm Creation'));
  assert.equal(createCalls(calls).length, 2);
  assert.deepEqual({ ...createCalls(calls)[1].payload }, { ...request, resumePending: true });
  assert.equal(container.querySelector('h1').textContent, 'Original title');
  assert.ok(container.querySelector('.mc-novel-files'));
});

test('丢失本地确认回执时按预填原值恢复原 ID；resume_mismatch 后可一键还原原值重试', async (context) => {
  const original = templateWork('original-host-id', 'Original Title');
  let failNext = true;
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_template_target: async () => ({ state: 'empty', pending: true }),
    novel_library_pending: async () => ({
      ok: true,
      pending: [{ novelId: original.novelId, title: original.title, path: '/books/resume', createdAt: '2026-12-28T01:00:00.000Z', templateId, templateLaunch: true }],
    }),
    novel_library_create: async () => {
      if (failNext) {
        failNext = false;
        throw Object.assign(new Error('No matching unfinished confirmation'), { code: 'novel_template_resume_mismatch' });
      }
      return { work: original };
    },
  }, { shell: true });
  await openTemplate(container);
  await act(async () => {});
  assert.equal(launch(container).querySelector('input').value, original.title);
  assert.equal(launch(container).querySelector('output').textContent, '/books/resume');
  assert.equal(byButton(launch(container), 'Confirm Creation').disabled, false);

  await click(byButton(launch(container), 'Confirm Creation'));
  assert.equal(createCalls(calls).length, 1);
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /No matching unfinished confirmation/);
  assert.equal(calls.some(({ action }) => action === 'novel_status'), false);
  assert.ok(byButton(launch(container), 'Restore original title and folder'));
  assert.ok(byButton(launch(container), 'Discard and start over'));

  await click(byButton(launch(container), 'Restore original title and folder'));
  await act(async () => {});
  await click(byButton(launch(container), 'Confirm Creation'));
  assert.equal(createCalls(calls).length, 2);
  for (const { payload } of createCalls(calls)) {
    assert.equal(payload.resumePending, true);
    assert.equal(payload.templateLaunch, true);
    assert.equal(payload.confirm, true);
    assert.match(payload.novelId, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
    assert.notEqual(payload.novelId, original.novelId);
  }
  assert.equal(container.querySelector('h1').textContent, original.title);
  assert.equal(calls.find(({ action }) => action === 'novel_status').payload.novelId, original.novelId);
});

test('模板未完成页可显式放弃后用新书名新目录创建该模板', async (context) => {
  const stuckItem = { novelId: 'old-template-pending-id', title: 'Old Stuck Title', path: '/books/old-stuck', createdAt: '2026-12-28T01:00:00.000Z', templateId, templateLaunch: true };
  let hasPending = true;
  let discardPayload;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_template_target: async () => hasPending ? { state: 'empty', pending: true } : { state: 'empty' },
    novel_library_pending: async () => ({ ok: true, pending: hasPending ? [stuckItem] : [] }),
    novel_library_discard_pending: async (payload) => {
      discardPayload = payload;
      hasPending = false;
      return { ok: true, novelId: payload.novelId, workspaceRemoved: true };
    },
    pick_output_directory: async () => ({ kind: 'native', path: '/books/brand-new-folder' }),
    novel_library_create: async (payload) => ({ work: templateWork(payload.novelId, payload.title) }),
  }, { shell: true });
  await openTemplate(container);
  assert.equal(launch(container).querySelector('input').value, 'Old Stuck Title');
  assert.ok(launch(container).textContent.includes('/books/old-stuck'));

  await click(byButton(launch(container), 'Discard and start over'));
  assert.equal(discardPayload, undefined, '未二次确认前不发放弃请求');
  await click(byButton(launch(container), 'Confirm discard'));
  assert.deepEqual({ ...discardPayload }, { novelId: stuckItem.novelId, confirm: true });
  await act(async () => {});

  const freshTitle = launch(container).querySelector('input');
  assert.equal(freshTitle.value, '', '放弃后重新检查模板目标并回到空白表单');
  assert.equal(freshTitle.readOnly, false);
  await setTitle(dom, container, 'Fresh Title');
  await click(byButton(launch(container), 'Choose Novel Folder'));
  await act(async () => {});
  assert.equal(byButton(launch(container), 'Confirm Creation').disabled, false);
  await click(byButton(launch(container), 'Confirm Creation'));

  const lastCreate = createCalls(calls).at(-1).payload;
  assert.equal(lastCreate.title, 'Fresh Title');
  assert.equal(lastCreate.path, '/books/brand-new-folder');
  assert.equal(lastCreate.templateId, templateId);
  assert.equal(Object.hasOwn(lastCreate, 'resumePending'), false, '放弃后新建是普通首次创建而非 resumePending');
  assert.notEqual(lastCreate.novelId, stuckItem.novelId);
});

test('模板多条 pending 报 initialization_pending 时逐项放弃直至回到正常表单', async (context) => {
  let items = [
    { novelId: 'p-one', title: 'First Pending', path: '/books/p1', createdAt: '2026-12-28T01:00:00.000Z', templateId, templateLaunch: true },
    { novelId: 'p-two', title: 'Second Pending', path: '/books/p2', createdAt: '2026-12-28T01:01:00.000Z', templateId, templateLaunch: true },
  ];
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_template_target: async () => {
      if (items.length > 1) throw Object.assign(new Error('template initialization pending'), { code: 'novel_template_initialization_pending' });
      return items.length === 1 ? { state: 'empty', pending: true } : { state: 'empty' };
    },
    novel_library_pending: async () => ({ ok: true, pending: items }),
    novel_library_discard_pending: async ({ novelId }) => {
      items = items.filter((item) => item.novelId !== novelId);
      return { ok: true, novelId, workspaceRemoved: true };
    },
  }, { shell: true });
  await openTemplate(container);
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /template initialization pending/);
  assert.equal(launch(container).querySelectorAll('.mc-novel-pending-item').length, 2, '列出该模板全部未完成记录而非只有重试按钮');

  const rowOne = () => launch(container).querySelector('.mc-novel-pending-item[data-novel-id="p-one"]');
  await click(byButton(rowOne(), 'Discard'));
  await click(byButton(rowOne(), 'Confirm discard'));
  await act(async () => {});

  assert.equal(launch(container).querySelector('input').value, 'Second Pending', '剩余一条未完成项自动进入预填续作表单');
  assert.equal(launch(container).querySelector('output').textContent, '/books/p2');
  await act(async () => {});
  assert.equal(byButton(launch(container), 'Confirm Creation').disabled, false);
});

test('多候选需明确选择确认，已确认关联再次进入直达同一作品而无需目录选择', async (context) => {
  const first = templateWork('first', 'Duplicate Title');
  const second = templateWork('second', 'Duplicate Title');
  const unavailable = templateWork('missing', 'Lost Book', { available: false, error: { code: 'missing', message: 'Folder is missing' } });
  let saved;
  const { dom, container, calls, app } = await mount(context, {
    novel_library_list: async () => ({ works: [first, second, unavailable] }),
    novel_template_target: async ({ novelId }) => {
      if (novelId) saved = [first, second].find((book) => book.novelId === novelId);
      return saved ? { state: 'ready', work: saved } : { state: 'choose', works: [first, second, unavailable] };
    },
  }, { shell: true });
  await openTemplate(container);
  assert.equal(dialog(container), null);
  assert.match(launch(container).textContent, /Choose a novel to continue.*space-first.*space-second.*Folder is missing/);
  assert.equal(launch(container).querySelector('input[value="missing"]').disabled, true);
  assert.equal(launch(container).querySelectorAll('input:checked').length, 0);
  assert.ok(byButton(launch(container), 'Confirm and Continue').disabled);
  await click(launch(container).querySelector('input[value="second"]'));
  assert.deepEqual(targetCalls(calls), [{ templateId }]);
  assert.equal(byButton(launch(container), 'Confirm and Continue').disabled, false);
  await click(byButton(launch(container), 'Confirm and Continue'));
  assert.equal(container.querySelector('h1').textContent, 'Duplicate Title');
  assert.equal(dom.window.document.activeElement, container.querySelector('h1'));
  await app('reloaded-after-choice');
  await openTemplate(container);
  assert.equal(launch(container), null);
  assert.ok(container.querySelector('.mc-novel-files'));
  assert.deepEqual(targetCalls(calls), [{ templateId }, { templateId, novelId: second.novelId }, { templateId }]);
  assert.deepEqual(calls.filter(({ action }) => action === 'novel_status').map(({ payload }) => payload.novelId), [second.novelId, second.novelId]);
});

test('候选均失联时可在续写页重新检查，恢复后仍须明确选择', async (context) => {
  const missing = templateWork('missing', 'Lost Book', { available: false, error: { code: 'missing', message: 'Folder is missing' } });
  const disconnected = templateWork('restored', 'Restored Book', { available: false, error: { code: 'missing', message: 'Workspace is missing' } });
  let reads = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [missing, disconnected] }),
    novel_template_target: async () => ({
      state: 'choose', works: [missing, ++reads === 1 ? disconnected : { ...disconnected, available: true, error: undefined }],
    }),
  }, { shell: true });
  await openTemplate(container);
  assert.equal(launch(container).querySelectorAll('input[type="radio"]:disabled').length, 2);
  await click(byButton(launch(container), 'Retry'));
  assert.equal(dom.window.document.activeElement, launch(container));
  assert.equal(launch(container).querySelector('input[value="restored"]').disabled, false);
  assert.equal(launch(container).querySelectorAll('input:checked').length, 0);
  assert.ok(byButton(launch(container), 'Confirm and Continue').disabled);
  assert.deepEqual(targetCalls(calls), [{ templateId }, { templateId }]);
});

test('多页同时确认同一模板时，冲突保持页内错误，只有作者主动重新检查才打开当前关联', async (context) => {
  const otherTab = templateWork('other', 'Other Tab Novel');
  const selected = templateWork('mine', 'Current Choice');
  let nowAssigned = false;
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [otherTab, selected] }),
    novel_template_target: async ({ novelId }) => {
      if (novelId) {
        nowAssigned = true;
        throw Object.assign(new Error('Another tab linked a different novel'), { code: 'novel_template_target_conflict' });
      }
      return nowAssigned ? { state: 'ready', work: otherTab } : { state: 'choose', works: [otherTab, selected] };
    },
  }, { shell: true });
  await openTemplate(container);
  await click(launch(container).querySelector('input[value="mine"]'));
  await click(byButton(launch(container), 'Confirm and Continue'));
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /Another tab linked a different novel/);
  assert.equal(calls.some(({ action }) => action === 'novel_status'), false);
  assert.deepEqual(targetCalls(calls), [{ templateId }, { templateId, novelId: selected.novelId }]);
  await click(byButton(launch(container), 'Retry'));
  assert.equal(container.querySelector('h1').textContent, 'Other Tab Novel');
  assert.deepEqual(targetCalls(calls), [{ templateId }, { templateId, novelId: selected.novelId }, { templateId }]);
});

test('另一个页面先完成首次初始化时，保持当前表单并允许重新检查，不自动切换', async (context) => {
  const otherTab = templateWork('other', 'Other Tab Novel');
  let initialized = false;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_template_target: async () => initialized ? { state: 'ready', work: otherTab } : { state: 'empty' },
    pick_output_directory: async () => ({ kind: 'native', path: '/books/intended' }),
    novel_library_create: async () => {
      initialized = true;
      throw Object.assign(new Error('Another tab initialized this template'), { code: 'novel_template_work_exists' });
    },
  }, { shell: true });
  await openTemplate(container);
  await setTitle(dom, container, 'Intended Novel');
  await click(byButton(launch(container), 'Choose Novel Folder'));
  await click(byButton(launch(container), 'Confirm Creation'));
  assert.match(launch(container).querySelector('[role="alert"]').textContent, /Another tab initialized this template/);
  assert.equal(launch(container).querySelector('output').textContent, '/books/intended');
  assert.equal(calls.some(({ action }) => action === 'novel_status'), false);
  assert.deepEqual(targetCalls(calls), [{ templateId }]);
  await click(byButton(launch(container), 'Retry'));
  assert.equal(container.querySelector('h1').textContent, 'Other Tab Novel');
  assert.deepEqual(targetCalls(calls), [{ templateId }, { templateId }]);
  assert.equal(createCalls(calls).length, 1);
});

test('模板关联失联时只提示原空间或目录及重新检查；过期查询不会导航到其他作品', async (context) => {
  const stale = deferred();
  const missing = templateWork('same', 'Same Bound Novel', { available: false, error: { code: 'missing', message: 'Workspace was deleted' } });
  let count = 0;
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [missing] }),
    novel_template_target: async () => {
      if (++count === 1) return stale.promise;
      return { state: 'ready', work: count === 2 ? missing : { ...missing, available: true, error: undefined } };
    },
  }, { shell: true });
  await openTemplate(container);
  await backToWorks(container);
  assert.equal(calls.find(({ action }) => action === 'novel_template_target').signal.aborted, true);
  await openTemplate(container);
  await act(async () => stale.resolve({ state: 'ready', work: templateWork('other', 'Outdated Result') }));
  const alert = launch(container).querySelector('[role="alert"]');
  assert.match(alert.textContent, /Check its original folder or DeepSeek Harness workspace.*Same Bound Novel.*Workspace was deleted/);
  assert.equal(launch(container).querySelector('form'), null);
  assert.equal(calls.some(({ action }) => action === 'novel_status'), false);
  await click(byButton(alert, 'Retry'));
  assert.equal(container.querySelector('h1').textContent, 'Same Bound Novel');
  assert.ok(container.querySelector('.mc-novel-files'));
  assert.deepEqual(calls.filter(({ action }) => action === 'novel_status').map(({ payload }) => payload.novelId), ['same']);
});

test('单换行和超长段落都分页，完整保留源文本、字素和围栏代码', () => {
  const cluster = '👩🏽‍💻';
  const huge = cluster.repeat(500);
  const source = `A paragraph\r\n${huge}\r\n\r\n\`\`\`txt\nalpha\n\n${'z'.repeat(1500)}\n\`\`\`\n\nFinal paragraph`;
  const pages = paginateNovelChapter(source);
  assert.equal(pages.join(''), source);
  assert.ok(pages.length >= 5);
  assert.equal(pages.some((page) => page.includes(huge)), false, 'ordinary long prose is paginated');
  assert.equal(pages.filter((page) => page.startsWith('👩')).every((page) => page.startsWith(cluster)), true);
  assert.ok(pages.some((page) => /```txt[\s\S]+```/.test(page)));
  assert.deepEqual(paginateNovelChapter(`${'A'.repeat(15)}\n${'B'.repeat(15)}\n`, 20), [`${'A'.repeat(15)}\n`, `${'B'.repeat(15)}\n`]);
  const withInline = `${'a'.repeat(18)} **important emphasis** ${'b'.repeat(20)}`;
  assert.ok(paginateNovelChapter(withInline, 24).some((page) => page.includes('**important emphasis**')));
});

test('只读阅读器支持章内、跨章和反向翻页，键盘边界、焦点及低动态行为', async (context) => {
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Novel')] }),
    novel_library_read: async ({ chapter }) => chapter ? {
      chapter, title: chapter === 2 ? 'First' : 'Second',
      content: chapter === 2 ? `First paragraph: ${'a'.repeat(1200)}\n\nLast paragraph: ${'b'.repeat(1200)}` : 'End of the novel',
    } : { chapters: [{ chapter: 10, title: 'Second' }, { chapter: 2, title: 'First' }] },
  });
  const trigger = byButton(container, 'Reading Mode: Novel');
  await click(trigger);
  const reader = dialog(container);
  const close = byButton(reader, 'Close');
  const prev = byButton(reader, 'Previous Page');
  const next = byButton(reader, 'Next Page');
  assert.equal(dom.window.document.activeElement, close);
  assert.match(reader.textContent, /Chapter 2 · First.*Page 1 of 2.*First paragraph/);
  assert.equal(prev.disabled, true);
  await key(dom, close, 'Tab', { shiftKey: true });
  assert.equal(dom.window.document.activeElement, next);
  const selector = byButton(reader, 'Chapter');
  await click(selector);
  await key(dom, selector, 'ArrowRight');
  assert.match(reader.textContent, /Page 1 of 2/);
  await key(dom, selector, 'Escape');
  assert.equal(selector.getAttribute('aria-expanded'), 'false');
  assert.ok(dialog(container), 'Escape closes the chapter list before the reader');
  next.focus();
  await key(dom, next, 'ArrowRight');
  assert.match(reader.textContent, /Page 2 of 2.*Last paragraph/);
  await key(dom, next, 'ArrowRight');
  assert.match(reader.textContent, /Page 1 of 1.*End of the novel/);
  assert.equal(next.disabled, true);
  assert.ok(reader.contains(dom.window.document.activeElement));
  await key(dom, dom.window.document.activeElement, 'ArrowLeft');
  assert.match(reader.textContent, /Page 2 of 2.*Last paragraph/);
  await click(prev);
  assert.match(reader.textContent, /Page 1 of 2.*First paragraph/);
  assert.equal(prev.disabled, true);
  await key(dom, dom.window.document.activeElement, 'Escape');
  assert.equal(dialog(container), null);
  assert.equal(dom.window.document.activeElement, trigger);
  assert.match(container.querySelector('style').textContent, /prefers-reduced-motion: reduce[\s\S]*animation: none/);
  assert.deepEqual(calls.filter(({ action }) => action === 'novel_library_read').map(({ action, payload }) => [action, payload.chapter]), [
    ['novel_library_read', undefined], ['novel_library_read', 2], ['novel_library_read', 10], ['novel_library_read', 2],
  ]);
});

test('快速切章取消过期读取；列表和正文错误均可重试，关闭会取消请求', async (context) => {
  const old = deferred();
  const last = deferred();
  let manifestAttempts = 0;
  let bodyAttempts = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Novel')] }),
    novel_library_read: async ({ chapter }) => {
      if (!chapter) {
        if (++manifestAttempts === 1) throw new Error('Manifest not readable');
        return { chapters: [{ chapter: 2, title: 'First' }, { chapter: 10, title: 'Second' }, { chapter: 11, title: 'Third' }] };
      }
      if (chapter === 2) return old.promise;
      if (chapter === 11) return last.promise;
      if (++bodyAttempts === 1) throw new Error('Committed body missing');
      return { chapter, title: 'Second', content: 'Second-page content' };
    },
  });
  await click(byButton(container, 'Reading Mode: Novel'));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Manifest not readable/);
  await click(byButton(dialog(container), 'Retry'));
  const select = byButton(dialog(container), 'Chapter');
  assert.equal(container.querySelector('select'), null);
  const choose = async (title) => {
    await click(select);
    const option = [...container.querySelectorAll('[role="option"]')].find((node) => node.textContent === title);
    assert.ok(option, `Expected chapter option: ${title}`);
    await click(option);
  };
  await choose('Chapter 10 · Second');
  assert.equal(calls.find((entry) => entry.payload?.chapter === 2).signal.aborted, true);
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Committed body missing/);
  await click(byButton(dialog(container), 'Retry'));
  assert.match(dialog(container).textContent, /Second-page content/);
  await act(async () => old.resolve({ chapter: 2, title: 'First', content: 'Stale content' }));
  assert.doesNotMatch(dialog(container).textContent, /Stale content/);
  await choose('Chapter 11 · Third');
  await click(byButton(dialog(container), 'Close'));
  assert.equal(calls.find((entry) => entry.payload?.chapter === 11).signal.aborted, true);
  await act(async () => last.resolve({ chapter: 11, title: 'Third', content: 'Also stale' }));
  assert.equal(dialog(container), null);
});

const validPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPg0YnQAAABkQC5JxqlggAAAABJRU5ErkJggg==', 'base64');
const dataUrl = (bytes) => `data:image/png;base64,${bytes.toString('base64')}`;

test('封面验证输入，预览不写入；保存失败保留旧图，重试、重新挂载和移除仅影响一部作品', async (context) => {
  const previous = dataUrl(validPng);
  const replacement = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const next = dataUrl(replacement);
  const covers = { a: previous, b: null };
  let writes = 0;
  const { dom, container, app, opened } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Book A', { hasCover: !!covers.a }), work('b', 'Book B', { hasCover: !!covers.b })] }),
    novel_library_cover: async (payload) => {
      if ('cover' in payload) {
        assert.equal(payload.novelId, 'a');
        if (++writes === 1) throw new Error('Unable to persist cover');
        covers[payload.novelId] = payload.cover;
      }
      return { cover: covers[payload.novelId] };
    },
  });
  assert.equal(card(container, 'Book A').querySelector('img').src, previous);
  assert.equal(card(container, 'Book B').querySelector('img'), null);
  await click(byButton(container, 'Settings: Book A'));
  const upload = (file) => act(async () => {
    const input = dialog(container).querySelector('input[type="file"]');
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  });
  await upload(new File(['<svg/>'], 'cover.svg', { type: 'image/svg+xml' }));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Unsupported format/);
  await upload(new File([new Uint8Array(MAX_NOVEL_COVER_BYTES + 1)], 'cover.png', { type: 'image/png' }));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /file is too large/);
  const largeEdge = Buffer.from(validPng);
  largeEdge.writeUInt32BE(4097, 16);
  await upload(new File([largeEdge], 'cover.png', { type: 'image/png' }));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /pixel|dimension/i);
  await upload(new File([replacement], 'cover.png', { type: 'image/png' }));
  assert.equal(dialog(container).querySelector('img').src, next);
  assert.match(dialog(container).textContent, /unsaved/);
  assert.equal(writes, 0);
  assert.equal(byButton(dialog(container), 'Save Cover').disabled, true);
  await act(async () => dialog(container).querySelector('img').dispatchEvent(new dom.window.Event('load')));
  await click(byButton(dialog(container), 'Save Cover'));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Unable to persist cover/);
  assert.equal(card(container, 'Book A').querySelector('img').src, previous);
  await click(byButton(dialog(container), 'Save Cover'));
  assert.equal(dialog(container), null);
  assert.equal(card(container, 'Book A').querySelector('img').src, next);
  await app('reload');
  assert.equal(card(container, 'Book A').querySelector('img').src, next);
  assert.equal(card(container, 'Book B').querySelector('img'), null);
  await click(byButton(container, 'Settings: Book A'));
  await click(byButton(dialog(container), 'Remove Cover'));
  assert.equal(card(container, 'Book A').querySelector('img'), null);
  assert.deepEqual(opened, []);
});

test('仅可见作品加载私有封面，离屏时取消并忽略过期响应', async (context) => {
  const observed = new Map();
  class Observer {
    constructor(callback) { this.callback = callback; }
    observe(element) { this.element = element; observed.set(element, this.callback); }
    disconnect() { observed.delete(this.element); }
  }
  const old = deferred();
  let requests = 0;
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Book A', { hasCover: true }), work('b', 'Book B', { hasCover: true })] }),
    novel_library_cover: async () => ++requests === 1 ? old.promise : { cover: 'https://outside.example/cover.png' },
  }, { IntersectionObserver: Observer });
  assert.equal(requests, 0);
  const element = card(container, 'Book A');
  const observe = observed.get(element);
  assert.ok(observe);
  await act(async () => observe([{ isIntersecting: true }]));
  assert.equal(requests, 1);
  await act(async () => observe([{ isIntersecting: false }]));
  assert.equal(calls.find(({ action }) => action === 'novel_library_cover').signal.aborted, true);
  await act(async () => old.resolve({ cover: dataUrl(validPng) }));
  assert.equal(element.querySelector('img'), null);
  await act(async () => observe([{ isIntersecting: true }]));
  assert.equal(requests, 2);
  assert.equal(element.querySelector('img'), null, 'never load a host-supplied external URL');
  assert.ok(calls.filter(({ action }) => action === 'novel_library_cover').every(({ payload }) => payload.novelId === 'a'));
});

test('作品卡删除按钮使用与图片视频一致的 mc-tile-remove 与 ×，点击不进入作品', async (context) => {
  const { container, opened } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Book A'), work('gone', 'Lost Book', { available: false, error: { code: 'novel_directory_missing', message: 'moved' } })] }),
    novel_library_templates: templateCatalog,
  });
  for (const [title, expectedLabel] of [['Book A', 'Remove from shelf: Book A'], ['Lost Book', 'Remove from shelf: Lost Book']]) {
    const btn = byButton(card(container, title), expectedLabel);
    assert.ok(btn.classList.contains('mc-tile-remove'));
    assert.equal(btn.textContent, '×');
    assert.equal(btn.querySelector('svg'), null);
    assert.equal(btn.getAttribute('title'), 'Delete');
    assert.equal(btn.disabled, false);
    await click(btn);
    assert.ok(dialog(container), '点击 × 打开确认弹窗');
    await click(byButton(dialog(container), 'Cancel'));
    assert.deepEqual(opened, [], '点击删除入口不触发 onOpenWork');
  }
  assert.equal(container.querySelector('.mc-novel-library-delete'), null, '旧方框垃圾桶按钮类已移除');
});

test('删除确认弹窗与图片视频同构；取消/Escape/遮罩零请求，失败重试成功', async (context) => {
  let list = [work('a', 'Book A'), work('b', 'Book B', { available: false, error: { code: 'novel_directory_missing', message: 'Folder was moved' } })];
  let deletes = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: list }),
    novel_library_templates: templateCatalog,
    novel_library_delete: async ({ novelId, confirm }) => {
      assert.equal(confirm, true);
      if (++deletes === 1) throw new Error('Registry is read-only');
      list = list.filter((entry) => entry.novelId !== novelId);
      return { ok: true, novelId };
    },
  });
  const deleteCalls = () => calls.filter(({ action }) => action === 'novel_library_delete');
  assert.ok(byButton(card(container, 'Book A'), 'Remove from shelf: Book A'));
  assert.ok(byButton(card(container, 'Book B'), 'Remove from shelf: Book B'), 'an unavailable work can still be removed');

  await click(byButton(container, 'Remove from shelf: Book A'));
  const dlg = dialog(container);
  assert.equal(dlg.getAttribute('aria-label'), 'Delete Record');
  assert.ok(dlg.classList.contains('mc-confirm-modal'));
  assert.equal(dlg.querySelector('.mc-modal-head').querySelectorAll('button').length, 0, '头部无额外关闭按钮');
  const foot = dlg.querySelector('.mc-modal-foot');
  assert.equal(foot.children.length, 2, '底栏直接排列两个按钮');
  assert.deepEqual([...foot.children].map((b) => b.textContent), ['Cancel', 'Remove']);
  assert.equal(dlg.querySelectorAll('.mc-modal-body .mc-hint').length, 3);
  assert.match(dlg.textContent, /only removes the novel from the shelf.*not deleted/s);

  await click(byButton(dlg, 'Cancel'));
  assert.equal(dialog(container), null);
  assert.equal(deleteCalls().length, 0, 'cancel must not call the Host');
  assert.ok(card(container, 'Book A'));
  await click(byButton(container, 'Remove from shelf: Book A'));
  await key(dom, dialog(container), 'Escape');
  assert.equal(dialog(container), null);
  assert.equal(deleteCalls().length, 0, 'Escape must not call the Host');
  await click(byButton(container, 'Remove from shelf: Book A'));
  await click(dialog(container).parentElement);
  assert.equal(dialog(container), null, '点击遮罩关闭确认弹窗');
  assert.equal(deleteCalls().length, 0, 'backdrop click must not call the Host');

  await click(byButton(container, 'Remove from shelf: Book A'));
  await click(byButton(dialog(container), 'Remove'));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /Registry is read-only/);
  assert.ok(card(container, 'Book A'), 'a failed removal keeps the card');
  await click(byButton(dialog(container), 'Retry'));
  assert.equal(deleteCalls().length, 2);
  assert.deepEqual(deleteCalls().map(({ payload }) => ({ ...payload })), [{ novelId: 'a', confirm: true }, { novelId: 'a', confirm: true }]);
  assert.equal(dialog(container), null);
  assert.equal(card(container, 'Book A'), null);
  assert.ok(card(container, 'Book B'), 'other works are untouched');

  await click(byButton(container, 'Remove from shelf: Book B'));
  await click(byButton(dialog(container), 'Remove'));
  assert.equal(card(container, 'Book B'), null, '目录丢失的失联作品也可移除登记');
  assert.match(container.querySelector('.mc-novel-library-announce').textContent, /Removed "Book B" from the shelf/);
});

test('删除忙碌期间防重复提交且 Escape/取消/遮罩均不关闭弹窗，成功后复位焦点', async (context) => {
  let list = [work('a', 'Busy Book'), work('b', 'Other Book')];
  const gate = deferred();
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: list }),
    novel_library_templates: templateCatalog,
    novel_library_delete: async ({ novelId }) => { list = list.filter((item) => item.novelId !== novelId); return gate.promise; },
  });
  await click(byButton(container, 'Remove from shelf: Busy Book'));
  await click(byButton(dialog(container), 'Remove'));
  const dlg = () => dialog(container);
  assert.ok(dlg(), '请求进行中弹窗保持打开');
  await click(byButton(dlg(), 'Removing…'));
  await key(dom, dlg(), 'Escape');
  await click(byButton(dlg(), 'Cancel'));
  await click(dlg().parentElement);
  assert.ok(dlg(), '忙碌期间取消/Escape/遮罩均不关闭弹窗');
  assert.equal(byButton(dlg(), 'Cancel').disabled, true);
  assert.equal(calls.filter((c) => c.action === 'novel_library_delete').length, 1, '忙碌期间只发送一次删除请求');

  await act(async () => gate.resolve({ ok: true, novelId: 'a' }));
  assert.equal(dlg(), null);
  assert.equal(card(container, 'Busy Book'), null);
  assert.ok(card(container, 'Other Book'));
  assert.equal(dom.window.document.activeElement, container.querySelector('h1'));
});

test('删除最后一部作品后书架仅剩新建入口和模板，无错误提示', async (context) => {
  let list = [work('only', 'Only Book')];
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: list }),
    novel_library_templates: templateCatalog,
    novel_library_delete: async ({ novelId }) => { list = []; return { ok: true, novelId }; },
  });
  await click(byButton(container, 'Remove from shelf: Only Book'));
  await click(byButton(dialog(container), 'Remove'));
  assert.equal(container.querySelector('article'), null);
  assert.equal(container.querySelector('[role="alert"]'), null);
  assert.equal(container.querySelector('.mc-novel-library-grid').textContent.trim(), '+Create Novel');
  assert.ok(container.querySelector('.mc-novel-template-shelf'));
});

test('Host 拒绝移除（如有进行中的运行）时显示原因并保留作品卡', async (context) => {
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [work('busy', 'Busy Book')] }),
    novel_library_templates: templateCatalog,
    novel_library_delete: async () => { throw Object.assign(new Error('This novel still has an unfinished run.'), { code: 'novel_delete_run_active' }); },
  });
  await click(byButton(container, 'Remove from shelf: Busy Book'));
  await click(byButton(dialog(container), 'Remove'));
  assert.match(dialog(container).querySelector('[role="alert"]').textContent, /unfinished run/);
  await click(byButton(dialog(container), 'Cancel'));
  assert.ok(card(container, 'Busy Book'));
});

test('模板区是单一清单：默认全部三十二张卡、无分组，是否已有作品决定入口文案', async (context) => {
  let works = [];
  const { container, dom, app } = await mount(context, {
    novel_library_list: async () => ({ works }),
    novel_library_templates: templateCatalog,
    novel_library_delete: async ({ novelId }) => { works = []; return { novelId }; },
  });
  const shelf = () => container.querySelector('.mc-novel-template-shelf');
  const hint = () => byButton(shelf(), templateLabel).querySelector('.mc-novel-library-open-hint').textContent.trim();
  assert.equal(shelf().querySelectorAll('h2').length, 1);
  assert.equal(shelf().querySelectorAll('h3').length, 0);
  const cards = [...shelf().querySelectorAll('button.mc-novel-template-card')];
  assert.equal(cards.length, 32);
  assert.deepEqual(cards.map((node) => node.getAttribute('aria-label')), listNovelTemplates().map(({ labelKey }) => tEnglish(labelKey)));
  assert.ok(cards.every((node) => node.querySelector('.mc-novel-template-tag').textContent));
  assert.match(hint(), /^Use Template/);
  cards[2].focus();
  assert.equal(dom.window.document.activeElement, cards[2]);

  works = [templateWork('mine', 'My Ferry')];
  await app('reloaded');
  assert.match(hint(), /^Continue Writing/);
  await click(byButton(container, 'Remove from shelf: My Ferry'));
  await click(byButton(dialog(container), 'Remove'));
  assert.match(hint(), /^Use Template/);
});

test('模板启动页先给出只读总纲预览，书名默认空，预览失败可重试且不挡建书', async (context) => {
  let previews = 0;
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
    novel_template_target: async () => ({ state: 'empty' }),
    novel_template_preview: async () => {
      if (++previews === 1) throw new Error('Preview offline');
      return { outline: '## 题材要点\n\n- A readable outline' };
    },
  }, { shell: true });
  await click(byButton(container, 'Three-Act Structure'));
  const page = launch(container);
  assert.match(page.textContent, /Structure: 3 acts · turning points/);
  assert.match(page.textContent, /No chapters are generated and no model is called/);
  assert.equal(page.querySelector('input').value, '');
  assert.match(page.querySelector('.mc-novel-template-preview [role="alert"]').textContent, /Preview offline/);
  assert.ok(byButton(page, 'Choose Novel Folder'));
  await click(byButton(page.querySelector('.mc-novel-template-preview'), 'Retry'));
  const body = page.querySelector('.mc-novel-template-preview-body');
  assert.equal(body.querySelector('h2').textContent, '题材要点');
  assert.equal(body.querySelector('li').textContent, 'A readable outline');
  assert.equal(body.querySelector('textarea, input'), null);
  assert.deepEqual(calls.filter(({ action }) => action === 'novel_template_preview').map(({ payload }) => payload.templateId), ['three-act-structure', 'three-act-structure']);
  assert.deepEqual(targetCalls(calls), [{ templateId: 'three-act-structure' }]);
  assert.equal(createCalls(calls).length, 0);
});

test('阅读器不重复显示章节标题：正文以一级标题开头时只保留正文标题', async (context) => {
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Novel')] }),
    novel_library_read: async ({ chapter }) => chapter ? {
      chapter, title: 'First', content: '# Chapter 2 · First\n\nBody paragraph',
    } : { chapters: [{ chapter: 2, title: 'First' }] },
  });
  await click(byButton(container, 'Reading Mode: Novel'));
  const page = container.querySelector('.mc-novel-library-reader-page');
  const headings = [...page.querySelectorAll('h1, h2, h3')];
  assert.equal(headings.length, 1, '章节标题只出现一次');
  assert.equal(headings[0].tagName, 'H1');
  assert.match(headings[0].textContent, /Chapter 2 · First/);
});

test('正文没有一级标题时阅读器保留页面标题', async (context) => {
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Novel')] }),
    novel_library_read: async ({ chapter }) => chapter ? {
      chapter, title: 'First', content: 'Body paragraph without a heading',
    } : { chapters: [{ chapter: 2, title: 'First' }] },
  });
  await click(byButton(container, 'Reading Mode: Novel'));
  const page = container.querySelector('.mc-novel-library-reader-page');
  const headings = [...page.querySelectorAll('h1, h2, h3')];
  assert.equal(headings.length, 1);
  assert.equal(headings[0].tagName, 'H2');
  assert.match(headings[0].textContent, /Chapter 2 · First/);
});

test('封面设置用按钮触发文件选择，原生文件输入框不直接显示', async (context) => {
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [work('a', 'Book A')] }),
    novel_library_cover: async () => ({ cover: null }),
  });
  await click(byButton(container, 'Settings: Book A'));
  const settings = dialog(container);
  assert.ok(byButton(settings, 'Choose Local Cover'), '文件选择由按钮触发');
  assert.equal(settings.querySelector('input[type="file"]').hidden, true, '原生文件输入框不直接显示');
});

test('模板筛选纯函数：5 个筛选标签对应 32/20/3/5/4 张卡且基础体裁恰含三张', () => {
  const all = listNovelTemplates();
  assert.equal(all.length, 32);
  const counts = {};
  for (const tab of ['all', 'outline', 'base', 'hollywood', 'kids']) {
    counts[tab] = filterNovelTemplatesByTab(all, tab).length;
  }
  assert.deepEqual(counts, { all: 32, outline: 20, base: 3, hollywood: 5, kids: 4 });
  assert.deepEqual(filterNovelTemplatesByTab(all, 'base').map(({ id }) => id), [
    'script-short-drama', 'script-long-series', 'script-film-sequences',
  ]);
  assert.ok(filterNovelTemplatesByTab(all, 'hollywood').every(({ id }) => id.startsWith('script-h')));
  assert.ok(filterNovelTemplatesByTab(all, 'kids').every(({ id }) => id.startsWith('script-kids-')));
});

test('书架筛选标签 DOM：单一 h2 与单一 grid、aria-pressed 切换、切筛选零 Host 调用', async (context) => {
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
    novel_library_templates: templateCatalog,
  });
  const shelf = container.querySelector('.mc-novel-template-shelf');
  const cardCount = () => shelf.querySelectorAll('button.mc-novel-template-card').length;
  const tabs = () => [...shelf.querySelectorAll('button[data-template-tab]')];
  assert.equal(shelf.querySelectorAll('h2').length, 1);
  assert.equal(shelf.querySelectorAll('h3').length, 0);
  assert.equal(shelf.querySelectorAll('.mc-novel-template-grid').length, 1);
  assert.equal(cardCount(), 32);
  assert.equal(tabs().length, 5);
  assert.equal(tabs()[0].getAttribute('aria-pressed'), 'true');

  const beforeCalls = calls.length;
  for (const [tab, expected] of [['outline', 20], ['base', 3], ['hollywood', 5], ['kids', 4], ['all', 32]]) {
    await click(shelf.querySelector(`button[data-template-tab="${tab}"]`));
    assert.equal(cardCount(), expected, tab);
    assert.equal(shelf.querySelectorAll('.mc-novel-template-grid').length, 1);
    assert.equal(tabs().filter((node) => node.getAttribute('aria-pressed') === 'true').length, 1);
    assert.equal(shelf.querySelector('button[data-template-tab].active')?.getAttribute('data-template-tab'), tab);
    assert.equal(shelf.querySelectorAll('h2').length, 1);
  }
  assert.equal(calls.length, beforeCalls, '切换筛选标签不发起任何 Host 请求');
});

test('剧本作品在书架作品卡与阅读器中显示「集」，小说作品仍显示「章」', async (context) => {
  const scriptWork = work('s1', 'ShortScript', { templateId: 'script-short-drama', templateVersion: 1, chapterCount: 1, totalWords: 260 });
  const novelBook = work('n1', 'NovelBook', { templateId: 'three-act-structure', templateVersion: 1, chapterCount: 3, totalWords: 6500 });
  const { container } = await mount(context, {
    novel_library_list: async () => ({ works: [scriptWork, novelBook] }),
    novel_library_templates: templateCatalog,
    novel_library_read: async ({ novelId, chapter }) => chapter
      ? { chapter, title: novelId === 's1' ? '表盖刻痕' : '开场', content: '正文第一行，没有一级标题。' }
      : { chapters: novelId === 's1' ? [{ chapter: 1, title: '表盖刻痕' }] : [{ chapter: 3, title: '开场' }] },
  });
  assert.match(card(container, 'ShortScript').querySelector('.mc-novel-library-summary').textContent, /Episodes: 1/);
  assert.match(card(container, 'NovelBook').querySelector('.mc-novel-library-summary').textContent, /Chapters: 3/);

  await click(byButton(container, 'Reading Mode: ShortScript'));
  assert.match(dialog(container).textContent, /Episode 1 · 表盖刻痕/);
  assert.ok(byButton(dialog(container), 'Episodes'), '剧本阅读器选择器文案为剧集');
  await click(byButton(dialog(container), 'Close'));

  await click(byButton(container, 'Reading Mode: NovelBook'));
  assert.match(dialog(container).textContent, /Chapter 3 · 开场/);
});

test('shell 打开剧本作品进入工作台：快捷按钮与动作显示「集」，小说模板作品仍显示「章」', async (context) => {
  const scriptWork = work('sw', 'ScriptWork', { templateId: 'script-short-drama', templateVersion: 1 });
  const { container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [scriptWork] }),
    novel_library_templates: templateCatalog,
    novel_status: async () => ({
      initialized: true, nextChapter: 1, stateRevision: 0,
      outline: { ready: true, path: FIRST_CHAPTER_OUTLINE_PATH }, templateId: 'script-short-drama',
    }),
  }, { shell: true });
  await click(byButton(container, 'ScriptWork'));
  assert.ok(container.querySelector('.mc-novel-quick'), '进入快捷续写工作台');
  assert.ok(byButton(container, 'Generate First Episode'), '首集按钮文案');
  assert.match(container.querySelector('.mc-novel-quick').textContent, /Draft one episode/);
  assert.equal(calls.filter(({ action }) => action === 'novel_run_start').length, 0, '打开页面不自动启动生成');
});
