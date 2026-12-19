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
import { MAX_NOVEL_COVER_BYTES } from '../src/shared/novel-cover.ts';

const require = createRequire(import.meta.url);
const { EN } = createConsoleLocale();
const tEnglish = (key) => EN[key] ?? key;
const { outputFiles: [client] } = await build({
  absWorkingDir: new URL('..', import.meta.url).pathname,
  entryPoints: ['src/client/features/narrative/NovelLibrary.tsx'],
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
const click = (button) => act(async () => button.click());
const byButton = (element, name) => {
  const button = [...element.querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? node.textContent.trim()) === name);
  assert.ok(button, `Expected button: ${name}`);
  return button;
};
const card = (container, title) => container.querySelector(`article[aria-label="${title}"]`);
const dialog = (container) => container.querySelector('[role="dialog"]:not([aria-hidden="true"])');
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
  const app = async (key = 'initial', focusOnMount = false) => act(async () => root.render(React.createElement(module.exports.NovelLibrary, {
    key, t: tEnglish, onOpenWork: (book) => opened.push(book), focusOnMount,
    call: async (action, payload, signal) => {
      calls.push({ action, payload, signal });
      const handler = routes[action];
      assert.ok(handler, `Unexpected action: ${action}`);
      return handler(payload, signal);
    },
  })));
  testContext.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [name, descriptor] of oldGlobals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  await app();
  return { dom, container, calls, opened, app };
}

async function setTitle(dom, container, value) {
  const input = dialog(container).querySelector('input');
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    input.dispatchEvent(new dom.window.Event('keyup', { bubbles: true }));
  });
}

test('书架区分加载失败和空列表，且空书架只显示创建卡', async (context) => {
  let listCalls = 0;
  const { container } = await mount(context, {
    novel_library_list: async () => {
      listCalls++;
      if (listCalls === 1) throw new Error('Registry cannot be opened');
      return { works: [] };
    },
  });
  assert.match(container.querySelector('[role="alert"]').textContent, /Registry cannot be opened/);
  await click(byButton(container, 'Retry'));
  assert.equal(container.querySelector('h1').textContent, 'My Works');
  assert.equal(container.querySelector('[role="alert"]'), null);
  assert.deepEqual([...container.querySelectorAll('button')].map((node) => node.textContent.trim()), ['+Create Novel']);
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

test('Web 目录浏览可取消读取、显示失败并重试，选择目录本身不创建作品', async (context) => {
  const loading = deferred();
  let reads = 0;
  const { dom, container, calls } = await mount(context, {
    novel_library_list: async () => ({ works: [] }),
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
  assert.deepEqual(calls.filter(({ action }) => action !== 'novel_library_list').map(({ action, payload }) => [action, payload.chapter]), [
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
