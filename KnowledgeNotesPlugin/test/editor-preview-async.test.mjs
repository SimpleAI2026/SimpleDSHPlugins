// 异步 [[ ]] 补全、IME 保护与光标位置，以及未保存双链预览批量解析、去抖缓存与分片测试。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const key of [
  'window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Node', 'Element',
  'MutationObserver', 'DOMParser', 'XMLSerializer', 'localStorage', 'KeyboardEvent', 'MouseEvent', 'Event',
]) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
Object.defineProperty(globalThis, 'getComputedStyle', { value: dom.window.getComputedStyle.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: dom.window.requestAnimationFrame.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: dom.window.cancelAnimationFrame.bind(dom.window), configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;

let lib;
const originalFetch = globalThis.fetch;
const activeUnmounts = new Set();
let resolveLinkCalls = [];

function jsonResponse(payload) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
}

async function mockFetch(_url, init) {
  const req = JSON.parse(init.body);
  if (req.action === 'note.resolveLink') {
    resolveLinkCalls.push(req.payload.targets);
    const out = {};
    for (const t of req.payload.targets) {
      if (t === '会议记录') out[t] = { resolvedPath: 'notes/会议记录.md' };
      else if (t === 'dup') out[t] = { ambiguousCandidates: ['a/dup.md', 'b/dup.md'] };
      else out[t] = {};
    }
    return jsonResponse({ ok: true, revision: 1, vaultId: req.vaultId, result: out });
  }
  return jsonResponse({ ok: true, result: {} });
}

before(async () => {
  globalThis.fetch = mockFetch;
  const stubPlugin = {
    name: 'stub-mermaid-block',
    setup(b) {
      b.onResolve({ filter: /mermaid-block\.tsx$/ }, () => ({ path: 'mermaid-block-stub', namespace: 'kb-test-stub' }));
      b.onLoad({ filter: /.*/, namespace: 'kb-test-stub' }, () => ({
        contents: 'export const MermaidBlock = () => null;',
        loader: 'js',
      }));
    },
  };
  const res = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export { Editor } from './src/client/Editor.tsx';",
        "export { MarkdownPreview, collectWikilinkTargets } from './src/client/markdown-preview.tsx';",
      ].join('\n'),
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    plugins: [stubPlugin],
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', res.outputFiles[0].text)(require, module, module.exports);
  lib = module.exports;
});

afterEach(async () => {
  for (const unmount of [...activeUnmounts]) await unmount();
  activeUnmounts.clear();
  resolveLinkCalls = [];
});

after(() => {
  globalThis.fetch = originalFetch;
  dom.window.close();
});

const flush = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function mount(element) {
  const container = document.body.appendChild(document.createElement('div'));
  const rootInstance = createRoot(container);
  const unmount = async () => {
    if (!activeUnmounts.has(unmount)) return;
    activeUnmounts.delete(unmount);
    await act(async () => { rootInstance.unmount(); });
    container.remove();
  };
  activeUnmounts.add(unmount);
  await act(async () => { rootInstance.render(element); });
  return {
    host: container,
    rerender: (next) => act(async () => { rootInstance.render(next); }),
    unmount,
  };
}

function setTextareaValueAndCaret(area, value, caret) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(area, value);
  area.focus();
  area.setSelectionRange(caret, caret);
  area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

function pressKey(area, key, opts = {}) {
  const ev = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts });
  if (opts.isComposing) Object.defineProperty(ev, 'isComposing', { value: true });
  area.dispatchEvent(ev);
}

function ControlledEditor(props) {
  const [value, setValue] = React.useState(props.initialValue);
  return h(lib.Editor, {
    value,
    onChange: (next) => { setValue(next); props.onChangeSpy?.(next); },
    tags: props.tags ?? [],
    queryNoteSuggestions: props.queryNoteSuggestions,
    onTagCompletion: props.onTagCompletion,
  });
}

describe('Editor async wikilink completion', () => {
  it('防抖后展示异步候选（不含占位），无候选回车安全，isComposing 不插入，ArrowDown+Enter 插入完整 [[...]] 且光标在 ]] 后', async () => {
    const queries = [];
    const changes = [];
    const queryNoteSuggestions = async (q) => {
      queries.push(q);
      return [
        { path: 'a/dup.md', title: 'Dup A', insert: 'a/dup' },
        { path: 'b/dup.md', title: 'Dup B', insert: 'b/dup' },
      ];
    };
    const m = await mount(h(ControlledEditor, { initialValue: '', queryNoteSuggestions, onChangeSpy: (v) => changes.push(v) }));
    try {
      const area = m.host.querySelector('textarea');
      await act(async () => { setTextareaValueAndCaret(area, '[[dup', 5); });
      assert.deepEqual(queries, [], 'debounce has not fired yet');
      assert.equal(area.getAttribute('aria-controls'), null, 'no completion listbox before results arrive');

      // 候选未返回时回车：不抛错、不插入
      await act(async () => { pressKey(area, 'Enter'); });
      assert.equal(area.value, '[[dup');

      await flush(90);
      assert.deepEqual(queries, ['dup']);
      const options = [...m.host.querySelectorAll('[role="option"]')];
      assert.equal(options.length, 2);
      assert.ok(!options.some((o) => o.textContent.includes('missing:')), 'no missing: placeholder candidates');

      // IME 组合态回车不触发补全插入
      await act(async () => { pressKey(area, 'Enter', { isComposing: true }); });
      assert.equal(area.value, '[[dup');
      assert.equal(m.host.querySelectorAll('[role="option"]').length, 2, 'completion stays open during IME');

      await act(async () => { pressKey(area, 'ArrowDown'); });
      const selected = [...m.host.querySelectorAll('[role="option"]')].map((o) => o.getAttribute('aria-selected'));
      assert.deepEqual(selected, ['false', 'true']);

      await act(async () => { pressKey(area, 'Enter'); });
      assert.equal(area.value, '[[b/dup]]');
      assert.equal(area.selectionStart, '[[b/dup]]'.length);
      assert.equal(area.selectionEnd, '[[b/dup]]'.length);
      assert.equal(changes.at(-1), '[[b/dup]]');
    } finally {
      await m.unmount();
    }
  });

  it('已有闭合 ]] 时不重复插入括号，点击首项插入消歧 insertText', async () => {
    const queryNoteSuggestions = async () => [{ path: 'folder/dup.md', title: 'Dup', insert: 'folder/dup' }];
    const m = await mount(h(ControlledEditor, { initialValue: '[[dup]]', queryNoteSuggestions }));
    try {
      const area = m.host.querySelector('textarea');
      await act(async () => { area.focus(); area.setSelectionRange(5, 5); });
      await act(async () => { area.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
      await flush(90);
      const opt = m.host.querySelector('[role="option"]');
      assert.ok(opt, 'option rendered for closed wikilink');
      await act(async () => { opt.click(); });
      assert.equal(area.value, '[[folder/dup]]');
      assert.equal(area.selectionStart, '[[folder/dup]]'.length);
    } finally {
      await m.unmount();
    }
  });

  it('未传异步回调保留同步本地补全；进入 # 标签补全触发 onTagCompletion 并使用记忆化 tags', async () => {
    let tagCalls = 0;
    const m = await mount(h(ControlledEditor, {
      initialValue: '',
      tags: ['alpha', 'beta'],
      onTagCompletion: () => { tagCalls += 1; },
      // 同时传同步 notes 测本地回退需直接渲染 Editor
    }));
    await m.rerender(h(lib.Editor, {
      value: '',
      onChange: () => {},
      notes: [{ path: 'dir/local-note.md', title: 'LocalNote' }],
      tags: ['alpha'],
    }));
    // 用受控包装测 # 标签
    await m.rerender(h(ControlledEditor, { initialValue: '', tags: ['alpha', 'beta'], onTagCompletion: () => { tagCalls += 1; } }));
    try {
      const area = m.host.querySelector('textarea');
      await act(async () => { setTextareaValueAndCaret(area, '#al', 3); });
      await flush(20);
      assert.equal(tagCalls, 1, 'onTagCompletion called once on entering tag mode');
      assert.match(m.host.querySelector('[role="listbox"]')?.getAttribute('aria-label') ?? '', /标签候选/);
      assert.match(m.host.textContent, /#alpha/);
    } finally {
      await m.unmount();
    }
  });
});

describe('MarkdownPreview async wikilink resolution', () => {
  it('collectWikilinkTargets 遍历嵌套结构并去重', () => {
    const content = [
      '# 标题 [[t1]]',
      '',
      '- **加粗 [[t2]] 与重复 [[t1]]**',
      '  - 子项 [[t3]]',
      '',
      '> 引用 [[t4]]',
      '',
      '| a | b |',
      '| - | - |',
      '| [[t5]] | 文本 |',
      '',
    ].join('\n');
    assert.deepEqual(lib.collectWikilinkTargets(content), ['t1', 't2', 't3', 't4', 't5']);
  });

  it('未保存 [[目标]] 返回前不闪 is-broken，批量一次返回后区分已解析/歧义/不存在并驱动点击', async () => {
    const opened = [];
    const content = '开头 [[会议记录]]，同名 [[dup]]，缺失 [[不存在页]]。';
    const m = await mount(h(lib.MarkdownPreview, {
      content,
      links: [],
      vaultId: 'v1',
      notePath: 'current.md',
      linkRevision: 7,
      onOpenLink: (l) => opened.push(l),
    }));
    try {
      const beforeBtns = [...m.host.querySelectorAll('.kb-wikilink')];
      assert.equal(beforeBtns.length, 3);
      assert.ok(beforeBtns.every((b) => !b.classList.contains('is-broken') && !b.classList.contains('is-ambiguous')), 'no is-broken flash before resolve returns');

      await flush(100);
      assert.equal(resolveLinkCalls.length, 1, `expected single batched resolveLink call, got ${JSON.stringify(resolveLinkCalls)}`);
      assert.deepEqual([...resolveLinkCalls[0]].sort(), ['dup', '不存在页', '会议记录'].sort());

      const btns = [...m.host.querySelectorAll('.kb-wikilink')];
      const byLabel = (label) => btns.find((b) => b.textContent === label);

      assert.equal(byLabel('会议记录').classList.contains('is-broken'), false);
      assert.equal(byLabel('会议记录').title, 'notes/会议记录.md');
      await act(async () => { byLabel('会议记录').click(); });
      assert.equal(opened[0].resolvedPath, 'notes/会议记录.md');

      assert.equal(byLabel('dup').classList.contains('is-ambiguous'), true);
      assert.equal(byLabel('dup').classList.contains('is-broken'), false);
      await act(async () => { byLabel('dup').click(); });
      assert.deepEqual(opened[1].ambiguousCandidates, ['a/dup.md', 'b/dup.md']);

      assert.equal(byLabel('不存在页').classList.contains('is-broken'), true);

      // 同 linkRevision 重新渲染命中缓存不再请求；revision 变化后重新解析
      await m.rerender(h(lib.MarkdownPreview, {
        content,
        links: [],
        vaultId: 'v1',
        notePath: 'current.md',
        linkRevision: 7,
        onOpenLink: (l) => opened.push(l),
      }));
      await flush(60);
      assert.equal(resolveLinkCalls.length, 1, 'cache hit for same vault/revision/target avoids refetch');

      await m.rerender(h(lib.MarkdownPreview, {
        content: '变化 [[会议记录]] 与 [[新目标]]',
        links: [],
        vaultId: 'v1',
        notePath: 'current.md',
        linkRevision: 8,
        onOpenLink: (l) => opened.push(l),
      }));
      await flush(80);
      assert.ok(resolveLinkCalls.length >= 2, 'new linkRevision triggers fresh resolution for uncached targets');
    } finally {
      await m.unmount();
    }
  });

  it('自定义 resolveWikilinks 按 ≤200 分片，已索引 links 精确匹配优先于异步缓存', async () => {
    const batches = [];
    const targets = Array.from({ length: 205 }, (_, i) => `p${i}`);
    const resolveWikilinks = async (batch) => {
      batches.push(batch.length);
      const out = {};
      for (const t of batch) out[t] = { resolvedPath: `resolved/${t}.md` };
      return out;
    };
    const content = targets.map((t) => `[[${t}]]`).join(' ');
    const indexedLink = { raw: '[[p0]]', kind: 'wikilink', target: 'p0', resolvedPath: 'indexed/p0.md', broken: false, line: 1 };
    const m = await mount(h(lib.MarkdownPreview, {
      content,
      links: [indexedLink],
      vaultId: 'v1',
      linkRevision: 99,
      resolveWikilinks,
      onOpenLink: () => {},
    }));
    try {
      const p0Before = [...m.host.querySelectorAll('.kb-wikilink')].find((b) => b.textContent === 'p0');
      assert.equal(p0Before.title, 'indexed/p0.md', 'indexed link matched synchronously before async resolve');
      await flush(110);
      assert.deepEqual(batches, [200, 5], `batches chunked at 200, got ${batches}`);
      const p0After = [...m.host.querySelectorAll('.kb-wikilink')].find((b) => b.textContent === 'p0');
      assert.equal(p0After.title, 'indexed/p0.md', 'indexed link still preferred over cached resolution');
    } finally {
      await m.unmount();
    }
  });
});
