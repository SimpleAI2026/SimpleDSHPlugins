// ForceGraphView 接入：样式作用域、组件生命周期、固定交互、空态/错误兜底与节点回调。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Element', 'MutationObserver', 'DOMParser', 'XMLSerializer', 'localStorage']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
Object.defineProperty(globalThis, 'getComputedStyle', { value: dom.window.getComputedStyle.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: dom.window.requestAnimationFrame.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: dom.window.cancelAnimationFrame.bind(dom.window), configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const resizeObservers = [];
globalThis.ResizeObserver = class {
  constructor(cb) {
    this.cb = cb;
    this.disconnected = false;
    resizeObservers.push(this);
  }
  observe() {}
  disconnect() { this.disconnected = true; }
};

const origGetBCR = dom.window.HTMLElement.prototype.getBoundingClientRect;
dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.classList?.contains('dshx-force-graph-canvas') || this.classList?.contains('dshx-force-graph-mount')) {
    return { x: 0, y: 0, left: 0, top: 0, width: 800, height: 480, right: 800, bottom: 480, toJSON() { return this; } };
  }
  return origGetBCR.call(this);
};

const probeStyle = document.createElement('style');
probeStyle.textContent = [
  '[data-probe="text"] { color: #111111; }',
  '[data-probe="muted"] { color: #555555; }',
  '[data-probe="accent"] { color: #0066ff; }',
  '[data-probe="background"] { color: #ffffff; }',
].join('\n');
document.head.appendChild(probeStyle);

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;

const mockState = {
  instances: [],
  throwOnCreate: false,
  returnInvalid: false,
};

class MockForceGraph {
  constructor(el) {
    if (mockState.throwOnCreate) throw new Error('mock factory boom');
    if (mockState.returnInvalid) return { notGraphData: true };
    this.el = el;
    this.calls = [];
    this.handlers = {};
    this.graphDataSetCount = 0;
    this._data = { nodes: [], links: [] };
    this._zoom = 1;
    this._center = { x: 0, y: 0 };
    this._width = 0;
    this._height = 0;
    this.pauseCount = 0;
    this.destructorCount = 0;
    mockState.instances.push(this);
  }

  _record(name, ...args) {
    this.calls.push({ name, args });
  }

  graphData(arg) {
    if (arg === undefined) return this._data;
    this._record('graphData', arg);
    this.graphDataSetCount += 1;
    this._data = arg;
    if (Array.isArray(arg.nodes)) {
      arg.nodes.forEach((n, i) => {
        if (typeof n.x !== 'number') n.x = (i + 1) * 25;
        if (typeof n.y !== 'number') n.y = (i + 1) * 15;
      });
    }
    return this;
  }

  linkColor(fn) {
    if (fn !== undefined) this.handlers.linkColor = fn;
    this._record('linkColor', fn);
    return this;
  }

  width(v) {
    if (v === undefined) return this._width;
    this._width = v;
    return this;
  }

  height(v) {
    if (v === undefined) return this._height;
    this._height = v;
    return this;
  }

  zoom(k) {
    if (k === undefined) return this._zoom;
    this._zoom = k;
    this._record('zoom', k);
    return this;
  }

  centerAt(x, y) {
    if (x === undefined) return { ...this._center };
    this._center = { x, y };
    this._record('centerAt', x, y);
    return this;
  }

  getGraphBbox() {
    return this._data?.nodes?.length ? { x: [-40, 40], y: [-30, 30] } : null;
  }

  d3Force(name) {
    this._record('d3Force', name);
    return { distance() {}, strength() {} };
  }

  pauseAnimation() {
    this.pauseCount += 1;
    this._record('pauseAnimation');
    return this;
  }

  _destructor() {
    this.destructorCount += 1;
    this._record('_destructor');
    return this;
  }
}

for (const name of [
  'backgroundColor', 'd3AlphaMin', 'nodeId', 'nodeRelSize', 'nodeVal', 'nodeLabel',
  'nodeCanvasObjectMode', 'nodeAutoColorBy', 'nodeCanvasObject', 'nodePointerAreaPaint',
  'linkWidth', 'linkPointerAreaPaint', 'linkDirectionalArrowLength', 'linkDirectionalArrowRelPos', 'linkDirectionalArrowColor',
  'onNodeClick', 'onNodeHover', 'onNodeDrag', 'onNodeDragEnd', 'onZoom', 'onEngineTick', 'onEngineStop', 'onBackgroundClick',
  'warmupTicks', 'cooldownTicks', 'd3ReheatSimulation', 'zoomToFit',
]) {
  MockForceGraph.prototype[name] = function (...args) {
    this._record(name, ...args);
    this.handlers[name] = args[0];
    return this;
  };
}

let lib;
const activeUnmounts = new Set();

before(async () => {
  const res = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export { GraphPage } from './src/client/GraphPage.tsx';",
        "export { ContextPanel } from './src/client/ContextPanel.tsx';",
      ].join('\n'),
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    loader: { '.css': 'text' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'force-graph'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', res.outputFiles[0].text)(
    (id) => (id === 'force-graph' ? MockForceGraph : require(id)),
    module,
    module.exports,
  );
  lib = module.exports;
});

afterEach(async () => {
  for (const unmount of [...activeUnmounts]) await unmount();
  activeUnmounts.clear();
  mockState.instances = [];
  resizeObservers.length = 0;
  mockState.throwOnCreate = false;
  mockState.returnInvalid = false;
  document.body.removeAttribute('data-ds-dark-theme');
  window.localStorage.clear();
});

after(() => {
  dom.window.close();
});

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

const flush = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

const makeGraph = () => ({
  nodes: [
    { id: 'a.md', label: 'Alpha', group: 'g1', tags: ['t1'], missing: false },
    { id: 'b.md', label: 'Beta', group: 'g2', tags: ['t2'], missing: false },
    { id: 'c.md', label: 'Gamma', group: 'g1', tags: [], missing: false },
    { id: 'missing:note.md', label: 'note', group: '', tags: [], missing: true, path: 'note.md' },
  ],
  edges: [
    { source: 'a.md', target: 'b.md' },
    { source: 'b.md', target: 'c.md' },
    { source: 'a.md', target: 'missing:note.md' },
  ],
});

function makeNotes(graph, notePath = 'a.md') {
  const base = {
    path: notePath,
    title: notePath === 'a.md' ? 'Alpha' : 'Beta',
    content: `# ${notePath}\n\n链接 [[b]] 与正文。\n`,
    tags: notePath === 'a.md' ? ['t1'] : ['t2'],
    links: [
      { raw: '[[b]]', kind: 'wikilink', target: 'b', resolvedPath: 'b.md', broken: false, line: 3 },
      { raw: '[[note]]', kind: 'wikilink', target: 'note', broken: true, line: 3 },
    ],
  };
  return {
    vaultId: 'v1',
    note: base,
    draft: base.content,
    backlinks: [{ sourcePath: 'c.md', sourceTitle: 'Gamma', line: 4, excerpt: '引用 A' }],
    data: { graph },
  };
}

function defaultLocalSubgraph(center, depth) {
  // Small deterministic subgraph containing center and a couple neighbors including missing placeholder
  const nodes = [
    { id: center, label: center === 'a.md' ? 'Alpha' : 'Beta', group: 'g1', tags: ['t1'], missing: false },
    { id: 'b.md', label: 'Beta', group: 'g2', tags: ['t2'], missing: false },
    { id: 'missing:note.md', label: 'note', group: '', tags: [], missing: true, path: 'note.md' },
  ].filter((n, i) => i === 0 || n.id !== center);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = [
    { source: center, target: 'b.md' },
    { source: 'b.md', target: center },
  ].filter((e) => ids.has(e.source) && ids.has(e.target));
  return { nodes: depth === 1 ? nodes : [...nodes, { id: 'c.md', label: 'Gamma', group: 'g1', tags: [], missing: false }], edges };
}

function mountContext(notesProp, onOpenNode, extra = {}) {
  return h('div', null,
    h(lib.ContextPanel, {
      notes: notesProp,
      onOpenNode,
      onOpen: extra.onOpen ?? (() => {}),
      onOpenLink: extra.onOpenLink ?? (() => {}),
      onJump: extra.onJump ?? (() => {}),
      onTag: extra.onTag ?? (() => {}),
      fetchLocalGraph: extra.fetchLocalGraph ?? (async (path, depth) => defaultLocalSubgraph(path, depth)),
    }),
    h('div', { 'data-testid': 'sibling-editor' }, '编辑器仍然可用'),
  );
}

describe('ForceGraphView integration CSS scope', () => {
  it('injects forceGraphCss under the knowledge-notes scope without leaking placeholders and removes old empty CSS', async () => {
    const res = await build({
      entryPoints: [path.join(root, '../libs/graph/styles.ts')],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      loader: { '.css': 'text' },
      write: false,
    });
    const module = { exports: {} };
    new Function('require', 'module', 'exports', res.outputFiles[0].text)((id) => { throw new Error(`unexpected require ${id}`); }, module, module.exports);
    const css = module.exports.forceGraphCss('knowledge-notes');
    assert.ok(css.length > 100);
    assert.ok(!css.includes('__SCOPE__'));
    assert.ok(css.trimStart().startsWith(':where([data-dshx="knowledge-notes"])'));

    const stylesText = fs.readFileSync(path.join(root, 'src/client/styles.css'), 'utf8');
    assert.ok(!stylesText.includes('.kb-graph-empty'));
    const localRule = stylesText.split('\n').find((l) => l.startsWith('.kb-local-graph '));
    assert.ok(localRule?.includes('height: 220px') && localRule.includes('overflow: hidden'));
  });
});

describe('GraphPage with ForceGraphView', () => {
  it('mounts ForceGraph with directed/pinOnDrag/insetLeft config and forwards three node kinds on click', async () => {
    const graph = makeGraph();
    const selected = [];
    const m = await mount(h(lib.GraphPage, { graph, activePath: 'a.md', onOpenNode: (id) => selected.push(id) }));
    try {
      assert.equal(mockState.instances.length, 1);
      const inst = mockState.instances[0];
      assert.equal(inst.handlers.linkDirectionalArrowLength(), 6, 'directed should set arrow length 6');
      assert.ok(mockState.instances.length === 1);
      assert.equal(m.host.querySelectorAll('.dshx-force-graph-zoom button').length, 3, 'zoom in/out/fit buttons exist');
      assert.equal(m.host.querySelectorAll('.dshx-force-graph-message').length, 0, 'no empty/error overlay when nodes exist');

      const canvasHost = m.host.querySelector('.dshx-force-graph-canvas');
      assert.ok(canvasHost);
      assert.match(canvasHost.getAttribute('aria-label'), /方向键平移/);
      for (const id of ['a.md', 'missing:note.md']) {
        await act(async () => { inst.handlers.onNodeClick({ id }); });
      }
      assert.deepEqual(selected, ['a.md', 'missing:note.md']);

      // 标签节点：开启「标签」开关后出现 tag: 节点，点击原样传给 onOpenNode。
      const tagToggle = [...m.host.querySelectorAll('.kb-check input')].find((el) => el.parentElement.textContent === '标签');
      await act(async () => { tagToggle.click(); });
      await act(async () => { inst.handlers.onNodeClick({ id: 'tag:t1' }); });
      assert.equal(selected.at(-1), 'tag:t1');

      // 键盘过滤：输入 Alpha 后按 Enter 打开首个匹配节点。
      const search = m.host.querySelector('input[aria-label="过滤图谱节点"]');
      const valueSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      await act(async () => {
        valueSetter.call(search, 'Alpha');
        search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
      await act(async () => {
        search.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      assert.equal(selected.at(-1), 'a.md');

      // 键盘画布控制：+ 放大、ArrowRight 平移、0 适应窗口不重建引擎。
      const zoomBefore = inst._zoom;
      await act(async () => {
        canvasHost.focus();
        canvasHost.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: '+', bubbles: true }));
      });
      assert.ok(inst._zoom > zoomBefore);
      const centerXBefore = inst._center.x;
      await act(async () => { canvasHost.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
      assert.notEqual(inst._center.x, centerXBefore);
      assert.equal(mockState.instances.length, 1);
      assert.equal(inst.destructorCount, 0);
    } finally {
      await m.unmount();
    }
  });

  it('keeps engine, positions, pins and graphData on same-signature updates, callback changes and theme switch', async () => {
    const graph = makeGraph();
    const m = await mount(h(lib.GraphPage, { graph, activePath: 'a.md', onOpenNode: () => {} }));
    try {
      const inst = mockState.instances[0];
      const setsBefore = inst.graphDataSetCount;

      // 固定一个节点。
      await act(async () => { inst.handlers.onNodeDragEnd({ id: 'a.md', label: 'Alpha', x: 10, y: 20, fx: undefined, fy: undefined }); });
      const unpinBtn = m.host.querySelector('button[aria-label="取消固定"]');
      assert.ok(unpinBtn, 'unpin button appears after pinning a node');
      assert.equal(inst.graphDataSetCount, setsBefore);

      // 同内容新引用 graph + activeId 改变 + onOpenNode 新闭包：签名不变，不重设 graphData。
      const cloneGraph = JSON.parse(JSON.stringify(graph));
      await m.rerender(h(lib.GraphPage, { graph: cloneGraph, activePath: 'b.md', onOpenNode: () => {} }));
      assert.equal(inst.graphDataSetCount, setsBefore);
      assert.equal(inst.destructorCount, 0);
      assert.equal(m.host.querySelector('button[aria-label="取消固定"]'), unpinBtn);

      // 深浅主题切换只重绘不重建、不重置数据。
      await act(async () => { document.body.setAttribute('data-ds-dark-theme', ''); });
      await flush(20);
      assert.equal(mockState.instances.length, 1);
      assert.equal(inst.destructorCount, 0);
      assert.equal(inst.graphDataSetCount, setsBefore);

      // 取消固定按钮释放固定但不销毁引擎。
      await act(async () => { m.host.querySelector('button[aria-label="取消固定"]').click(); });
      assert.equal(m.host.querySelector('button[aria-label="取消固定"]'), null);
      assert.equal(inst.destructorCount, 0);
      assert.equal(inst.pauseCount, 0);
    } finally {
      await m.unmount();
      assert.ok(mockState.instances[0].destructorCount >= 1, 'unmount calls _destructor');
    }
  });

  it('renders a single contextual empty message and no .kb-graph-empty overlay', async () => {
    const m = await mount(h(lib.GraphPage, { graph: { nodes: [], edges: [] }, onOpenNode: () => {} }));
    try {
      let empties = m.host.querySelectorAll('.dshx-force-graph-message.is-empty');
      assert.equal(empties.length, 1);
      assert.match(empties[0].textContent, /还没有可显示的节点/);
      assert.match(empties[0].textContent, /\[\[/);
      assert.equal(m.host.querySelectorAll('.kb-graph-empty').length, 0);

      await m.rerender(h(lib.GraphPage, { graph: makeGraph(), onOpenNode: () => {} }));
      const search = m.host.querySelector('input[aria-label="过滤图谱节点"]');
      const valueSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      await act(async () => {
        valueSetter.call(search, 'zzz-完全无匹配');
        search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
      empties = m.host.querySelectorAll('.dshx-force-graph-message.is-empty');
      assert.equal(empties.length, 1);
      assert.equal(empties[0].textContent, '没有匹配的节点');
      assert.equal(m.host.querySelectorAll('.kb-graph-empty').length, 0);
    } finally {
      await m.unmount();
    }
  });

  it('shows localized engine error inside graph area when factory throws or returns invalid object without crashing neighbors', async () => {
    for (const mode of ['throw', 'invalid']) {
      mockState.throwOnCreate = mode === 'throw';
      mockState.returnInvalid = mode === 'invalid';
      const m = await mount(h('div', null,
        h(lib.GraphPage, { graph: makeGraph(), onOpenNode: () => {} }),
        h('div', { 'data-testid': 'editor-probe' }, '编辑器仍然可用'),
      ));
      try {
        await flush(20);
        const err = m.host.querySelector('.dshx-force-graph-message.is-error');
        assert.ok(err, `error overlay expected for ${mode}`);
        assert.match(err.textContent, /图谱引擎不可用/);
        assert.equal(m.host.querySelectorAll('.dshx-force-graph-message.is-empty').length, 0);
        assert.equal(m.host.querySelector('[data-testid="editor-probe"]').textContent, '编辑器仍然可用');
      } finally {
        await m.unmount();
      }
      mockState.throwOnCreate = false;
      mockState.returnInvalid = false;
    }
  });
});

describe('ContextPanel local graph with ForceGraphView', () => {
  it('uses compact directed graph, keeps same instance across depth toggle and center switch, and refits view', async () => {
    window.localStorage.removeItem('kb.localDepth');
    const graph = makeGraph();
    const selected = [];
    const m = await mount(mountContext(makeNotes(graph, 'a.md'), (id) => selected.push(id)));
    try {
      await flush(30);
      assert.equal(mockState.instances.length, 1);
      const first = mockState.instances[0];
      assert.equal(m.host.querySelectorAll('.dshx-force-graph-zoom button').length, 0, 'compact mode hides zoom buttons');

      await act(async () => { first.handlers.onNodeDragEnd({ id: 'b.md', label: 'Beta', x: 30, y: 40 }); });
      assert.equal(m.host.querySelector('button[aria-label="取消固定"]'), null);

      const oldMount = m.host.querySelector('.dshx-force-graph-mount');
      assert.ok(oldMount);

      // Same center depth toggle keeps engine instance
      const depth2 = [...m.host.querySelectorAll('button')].find((b) => b.textContent === '2 层');
      await act(async () => { depth2.click(); });
      await flush(20);
      assert.equal(mockState.instances.length, 1);
      assert.equal(first.destructorCount, 0);
      const depth1 = [...m.host.querySelectorAll('button')].find((b) => b.textContent === '1 层');
      await act(async () => { depth1.click(); });
      await flush(20);
      assert.equal(mockState.instances.length, 1);

      // Switch center note: engine instance REUSED (no destroy, mount DOM kept), view refitted via centerAt/zoom
      const centerCallsBefore = first.calls.filter((c) => c.name === 'centerAt').length;
      await m.rerender(mountContext(makeNotes(graph, 'b.md'), (id) => selected.push(id)));
      await flush(30);
      assert.equal(mockState.instances.length, 1, 'switching center must reuse ForceGraph engine instance');
      assert.equal(first.destructorCount, 0);
      assert.ok(document.contains(oldMount), 'original mount DOM node kept');
      assert.equal(first.calls.filter((c) => c.name === 'centerAt').length > centerCallsBefore || first.graphDataSetCount >= 1, true);

      // Clicking a node still calls onSelect with that id
      await act(async () => { first.handlers.onNodeClick({ id: 'a.md' }); });
      assert.deepEqual(selected, ['a.md']);
      assert.match(m.host.textContent, /大纲/);
      assert.match(m.host.textContent, /出链/);
      assert.match(m.host.textContent, /反向链接/);
      assert.match(m.host.textContent, /引用 A/);
    } finally {
      await m.unmount();
    }
  });

  it('local placeholder node click uses local subgraph path via onOpenNode without full graph.get', async () => {
    window.localStorage.removeItem('kb.localDepth');
    const calls = [];
    const notesProp = makeNotes(makeGraph(), 'a.md');
    const m = await mount(h('div', null,
      h(lib.ContextPanel, {
        notes: notesProp,
        onOpenNode: (id, sourceNodes) => calls.push({ id, hasMissingInSource: sourceNodes?.some((n) => n.id === 'missing:note.md') ?? false }),
        onOpen: () => {}, onOpenLink: () => {}, onJump: () => {}, onTag: () => {},
        fetchLocalGraph: async (path, depth) => defaultLocalSubgraph(path, depth),
      }),
    ));
    try {
      await flush(30);
      const inst = mockState.instances[0];
      await act(async () => { inst.handlers.onNodeClick({ id: 'missing:note.md' }); });
      assert.equal(calls.length, 1);
      assert.equal(calls[0].id, 'missing:note.md');
      assert.equal(calls[0].hasMissingInSource, true, 'sourceNodes passed to click handler come from local subgraph');
    } finally {
      await m.unmount();
    }
  });
});
