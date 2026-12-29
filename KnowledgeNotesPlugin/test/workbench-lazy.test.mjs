// 工作台按需切片、全图种子静态先行与迟到布局保护、手动重排、快速打开 Host 查询测试。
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
globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const origGetBCR = dom.window.HTMLElement.prototype.getBoundingClientRect;
dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.classList?.contains('dshx-force-graph-canvas') || this.classList?.contains('dshx-force-graph-mount')) {
    return { x: 0, y: 0, left: 0, top: 0, width: 800, height: 480, right: 800, bottom: 480, toJSON() { return this; } };
  }
  return origGetBCR.call(this);
};

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;

const mockState = { instances: [] };

class MockForceGraph {
  constructor(el) {
    this.el = el;
    this.calls = [];
    this.handlers = {};
    this.graphDataSetCount = 0;
    this._data = { nodes: [], links: [] };
    this._zoom = 1;
    this._center = { x: 0, y: 0 };
    this._width = 0;
    this._height = 0;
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
    return this;
  }

  width(v) { if (v === undefined) return this._width; this._width = v; return this; }
  height(v) { if (v === undefined) return this._height; this._height = v; return this; }
  zoom(k) { if (k === undefined) return this._zoom; this._zoom = k; this._record('zoom', k); return this; }
  centerAt(x, y) { if (x === undefined) return { ...this._center }; this._center = { x, y }; this._record('centerAt', x, y); return this; }
  getGraphBbox() { return this._data?.nodes?.length ? { x: [-50, 50], y: [-40, 40] } : null; }
  d3Force() { return { distance() {}, strength() {} }; }
  pauseAnimation() { return this; }
  _destructor() { this.destructorCount += 1; return this; }
}

for (const name of [
  'backgroundColor', 'd3AlphaMin', 'nodeId', 'nodeRelSize', 'nodeVal', 'nodeLabel',
  'nodeCanvasObjectMode', 'nodeAutoColorBy', 'nodeCanvasObject', 'nodePointerAreaPaint',
  'linkWidth', 'linkPointerAreaPaint', 'linkColor', 'linkDirectionalArrowLength', 'linkDirectionalArrowRelPos', 'linkDirectionalArrowColor',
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
const originalFetch = globalThis.fetch;
const activeUnmounts = new Set();

const state = {
  revision: 1,
  calls: [],
  pendingLayouts: [],
  holdLayout: false,
  layoutSeq: 0,
  extraNode: false,
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}

function fullGraph() {
  return {
    nodes: [
      { id: 'a.md', label: 'Alpha Note', group: '', tags: [], missing: false },
      { id: 'b.md', label: 'Beta Note', group: '', tags: [], missing: false },
      { id: 'only-in-graph.md', label: 'GraphOnly', group: '', tags: [], missing: false },
      ...(state.extraNode ? [{ id: 'c-new.md', label: 'NewNode', group: '', tags: [], missing: false }] : []),
      { id: 'missing:ghost.md', label: 'ghost', group: '', tags: [], missing: true, path: 'ghost.md' },
    ],
    edges: [{ source: 'a.md', target: 'b.md' }],
  };
}

async function mockFetch(_url, init) {
  const req = JSON.parse(init.body);
  const vid = req.vaultId ?? 'v1';
  const payload = req.payload ?? {};
  state.calls.push({ action: req.action, vaultId: req.vaultId, payload });

  if (req.action === 'vault.list') {
    return jsonResponse({
      ok: true,
      result: {
        vaults: [{ id: 'v1', name: 'VA', rootPath: '/tmp/va', addedAt: '2026-01-01', available: true, revision: state.revision, indexed: true }],
        preferences: { activeVaultId: 'v1', lastOpenedNoteByVault: {}, previewMode: 'preview', bookmarksByVault: {} },
        pollIntervalMs: 60000,
      },
    });
  }
  if (req.action === 'tree.list') {
    return jsonResponse({
      ok: true, revision: state.revision, vaultId: vid,
      result: {
        tree: [
          { name: 'a.md', path: 'a.md', kind: 'file' },
          { name: 'b.md', path: 'b.md', kind: 'file' },
        ],
      },
    });
  }
  if (req.action === 'index.status') {
    return jsonResponse({
      ok: true, revision: state.revision, vaultId: vid,
      result: { revision: state.revision, stage: 'ready', treeReady: true, metadataReady: true, searchReady: true, noteCount: 1234, linkCount: 5678, tagCount: 42 },
    });
  }
  if (req.action === 'index.refresh') {
    return jsonResponse({ ok: true, revision: state.revision, vaultId: vid, result: { revision: state.revision, noteCount: 1234 } });
  }
  if (req.action === 'graph.get') {
    return jsonResponse({ ok: true, revision: state.revision, vaultId: vid, result: fullGraph() });
  }
  if (req.action === 'graph.layout') {
    if (state.holdLayout) {
      return new Promise((resolve) => {
        state.pendingLayouts.push({
          payload,
          resolve: (positions, layoutKey) => resolve(jsonResponse({
            ok: true, revision: state.revision, vaultId: vid,
            result: { layoutKey, state: 'ready', positions, graphRevision: state.revision },
          })),
        });
      });
    }
    state.layoutSeq += 1;
    return jsonResponse({
      ok: true, revision: state.revision, vaultId: vid,
      result: {
        layoutKey: `lk-auto-${state.layoutSeq}`,
        state: 'ready',
        positions: { 'a.md': [500 + state.layoutSeq, 600], 'b.md': [-500, -600] },
        graphRevision: state.revision,
      },
    });
  }
  if (req.action === 'graph.local') {
    return jsonResponse({
      ok: true, revision: state.revision, vaultId: vid,
      result: { nodes: [{ id: payload.path, label: 'A', group: '', tags: [], missing: false }], edges: [] },
    });
  }
  if (req.action === 'tags.list') {
    return jsonResponse({ ok: true, revision: state.revision, vaultId: vid, result: [{ id: 'alpha-tag', label: 'alpha-tag', count: 3 }] });
  }
  if (req.action === 'overview.get') {
    return jsonResponse({
      ok: true, revision: state.revision, vaultId: vid,
      result: { vaultId: vid, revision: state.revision, noteCount: 1234, linkCount: 5678, tagCount: 42, tags: [], orphanNotes: [], brokenLinks: [], abnormalFiles: [] },
    });
  }
  if (req.action === 'trash.list') return jsonResponse({ ok: true, result: [] });
  if (req.action === 'note.quickOpen') {
    const q = String(payload.query ?? '').toLowerCase();
    const all = [
      { path: 'a.md', title: 'Alpha Note', excerpt: '', insertText: 'a' },
      { path: 'b.md', title: 'Beta Note', excerpt: '', insertText: 'b' },
    ].filter((x) => !q || x.title.toLowerCase().includes(q) || x.path.toLowerCase().includes(q));
    return jsonResponse({ ok: true, revision: state.revision, vaultId: vid, result: all.slice(0, payload.limit ?? 30) });
  }
  if (req.action === 'note.read') {
    const p = payload.path;
    return jsonResponse({
      ok: true, revision: state.revision, vaultId: vid,
      result: { vaultId: vid, path: p, title: p.replace(/\.md$/, ''), content: `# ${p}\n\n正文`, version: 'v1', sizeBytes: 10, tags: [], headings: [], links: [], readOnly: false },
    });
  }
  if (req.action === 'note.backlinks') return jsonResponse({ ok: true, result: [] });
  if (req.action === 'note.stat') return jsonResponse({ ok: true, result: { path: payload.path, version: 'v1', sizeBytes: 10 } });
  if (req.action === 'note.resolveLink') return jsonResponse({ ok: true, result: {} });
  return jsonResponse({ ok: true, result: {} });
}

before(async () => {
  globalThis.fetch = mockFetch;
  const res = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export { KnowledgeWorkbench } from './src/client/KnowledgeWorkbench.tsx';\nexport { computeSeedPositionsMap } from './src/client/FullGraphContainer.tsx';\n",
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    loader: { '.css': 'text' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client', 'force-graph'],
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
  for (const item of document.body.querySelectorAll('.dshx-backdrop')) item.remove();
  mockState.instances = [];
  state.revision = 1;
  state.calls = [];
  state.pendingLayouts = [];
  state.holdLayout = false;
  state.layoutSeq = 0;
  window.localStorage.clear();
});

after(() => {
  globalThis.fetch = originalFetch;
  dom.window.close();
});

const flush = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function mountWorkbench() {
  const container = document.body.appendChild(document.createElement('div'));
  const rootInstance = createRoot(container);
  const unmount = async () => {
    if (!activeUnmounts.has(unmount)) return;
    activeUnmounts.delete(unmount);
    await act(async () => { rootInstance.unmount(); });
    container.remove();
  };
  activeUnmounts.add(unmount);
  await act(async () => { rootInstance.render(h(lib.KnowledgeWorkbench, {})); });
  await flush(80);
  return { host: container, unmount };
}

const actionsOf = () => state.calls.map((c) => c.action);
const countAction = (name) => state.calls.filter((c) => c.action === name).length;

function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

describe('KnowledgeWorkbench lazy slices and on-demand graph', () => {
  it('首屏只拉目录与状态，切 tab 按需拉标签/概览/回收站，同 revision 轮询不重拉图', async () => {
    const m = await mountWorkbench();
    try {
      const initialActions = actionsOf();
      assert.ok(initialActions.includes('tree.list') && initialActions.includes('index.status'), `expected light calls, got ${initialActions}`);
      for (const forbidden of ['graph.get', 'graph.layout', 'overview.get', 'trash.list', 'tags.list']) {
        assert.equal(countAction(forbidden), 0, `initial view must not request ${forbidden}`);
      }
      assert.match(m.host.querySelector('.kb-status')?.textContent ?? '', /1234 篇笔记 · 5678 条链接/);
      assert.equal(mockState.instances.length, 0, 'graph engine not mounted on initial note view');

      await act(async () => { m.host.querySelector('button[aria-label="标签"]').click(); });
      await flush(40);
      assert.equal(countAction('tags.list'), 1);
      assert.match(m.host.querySelector('.kb-sidebar')?.textContent ?? '', /alpha-tag/);

      await act(async () => { m.host.querySelector('button[aria-label="概览"]').click(); });
      await flush(40);
      assert.equal(countAction('overview.get'), 1);
      assert.equal(countAction('trash.list'), 0);

      await act(async () => { m.host.querySelector('button[aria-label="回收站"]').click(); });
      await flush(40);
      assert.equal(countAction('trash.list'), 1);

      // 打开全图后，同 revision 的 focus sync 不重新拉 graph.get
      await act(async () => { m.host.querySelector('button[aria-label="知识图谱"]').click(); });
      await flush(50);
      assert.equal(countAction('graph.get'), 1);
      assert.ok(countAction('graph.layout') >= 1);

      await act(async () => { window.dispatchEvent(new dom.window.Event('focus')); });
      await flush(40);
      assert.ok(countAction('index.refresh') >= 1, 'focus triggers lightweight index.refresh');
      assert.equal(countAction('graph.get'), 1, 'unchanged revision must not refetch graph.get');

      // revision 变化后才重新 ensureGraph
      state.revision = 2;
      await act(async () => { window.dispatchEvent(new dom.window.Event('focus')); });
      await flush(50);
      assert.equal(countAction('graph.get'), 2, 'changed revision refetches graph');
    } finally {
      await m.unmount();
    }
  });

  it('图谱先用种子坐标静态呈现，迟到布局不覆盖手动视角，重新布局传 force:true 并适应窗口', async () => {
    state.holdLayout = true;
    const m = await mountWorkbench();
    try {
      await act(async () => { m.host.querySelector('button[aria-label="知识图谱"]').click(); });
      await flush(60);

      assert.equal(mockState.instances.length, 1, 'graph mounted');
      assert.equal(m.host.querySelectorAll('.dshx-force-graph-zoom button').length, 3, 'zoom buttons stay 3');
      assert.equal(state.pendingLayouts.length, 1, 'graph.layout requested and held');
      assert.equal(state.pendingLayouts[0].payload.force, undefined, 'initial layout request is not forced');

      const inst = mockState.instances[0];
      const nodeA = inst._data.nodes.find((n) => n.id === 'a.md');
      assert.ok(nodeA && Number.isFinite(nodeA.x) && Number.isFinite(nodeA.y), 'seed coordinates rendered before layout resolves');
      const expectedSeed = lib.computeSeedPositionsMap({ nodes: [{ id: 'a.md' }, { id: 'b.md' }] }).get('a.md');
      assert.ok(Math.abs(nodeA.x - expectedSeed.x) < 1e-6 && Math.abs(nodeA.y - expectedSeed.y) < 1e-6, 'uses deterministic golden-angle seed');
      const cooldownCalls = inst.calls.filter((c) => c.name === 'cooldownTicks').map((c) => c.args[0]);
      assert.ok(cooldownCalls.includes(0), `static layout disables physics ticks, got ${cooldownCalls}`);

      // 用户在布局返回前手动缩放/滚轮调整视角
      const canvas = m.host.querySelector('.dshx-force-graph-canvas');
      await act(async () => {
        canvas.dispatchEvent(new dom.window.Event('wheel', { bubbles: true }));
      });
      await flush(20);
      const viewportSetCallsBefore = inst.calls.filter((c) => (c.name === 'zoom' || c.name === 'centerAt') && c.args.length > 1).length;

      // 迟到布局返回：坐标应用，但不因 refit 覆盖用户视角
      await act(async () => {
        state.pendingLayouts[0].resolve({ 'a.md': [111, 222], 'b.md': [-222, -333] }, 'lk-late-1');
        state.pendingLayouts.shift();
        await new Promise((r) => setTimeout(r, 40));
      });
      await flush(20);
      const aAfter = inst._data.nodes.find((n) => n.id === 'a.md');
      assert.equal(aAfter.x, 111);
      assert.equal(aAfter.y, 222);
      const viewportSetCallsAfter = inst.calls.filter((c) => (c.name === 'zoom' || c.name === 'centerAt') && c.args.length > 1).length;
      assert.equal(viewportSetCallsAfter, viewportSetCallsBefore, 'late layout must not refit over manual viewport');

      // 手动点击「重新布局」发送 force:true，返回后应用新坐标并 refit
      const relayoutBtn = [...m.host.querySelectorAll('button')].find((b) => b.textContent === '重新布局');
      assert.ok(relayoutBtn, '重新布局 button rendered in filter panel');
      await act(async () => { relayoutBtn.click(); });
      await flush(30);
      assert.equal(state.pendingLayouts.length, 1, 'manual relayout issued new request');
      assert.equal(state.pendingLayouts[0].payload.force, true, 'manual relayout sends force:true');

      await act(async () => {
        state.pendingLayouts[0].resolve({ 'a.md': [777, 888], 'b.md': [-777, -888] }, 'lk-forced-2');
        state.pendingLayouts.shift();
        await new Promise((r) => setTimeout(r, 40));
      });
      await flush(20);
      assert.equal(inst._data.nodes.find((n) => n.id === 'a.md').x, 777);
      const viewportSetCallsFinal = inst.calls.filter((c) => (c.name === 'zoom' || c.name === 'centerAt') && c.args.length > 1).length;
      assert.ok(viewportSetCallsFinal > viewportSetCallsAfter, 'manual relayout refits view');

      // 后续拓扑变化触发的自动 graph.layout 不残留 force:true
      state.extraNode = true;
      state.revision = 3;
      await act(async () => { window.dispatchEvent(new dom.window.Event('focus')); });
      await flush(60);
      const layoutCalls = state.calls.filter((c) => c.action === 'graph.layout').map((c) => c.payload.force);
      assert.deepEqual(layoutCalls, [undefined, true, undefined], `force flag only on manual relayout, got ${JSON.stringify(layoutCalls)}`);
    } finally {
      state.holdLayout = false;
      await m.unmount();
    }
  });

  it('快速打开调用 Host note.quickOpen（limit 30）且不依赖全图节点，点击后打开笔记', async () => {
    const m = await mountWorkbench();
    try {
      await act(async () => { m.host.querySelector('button[aria-label="快速打开"]').click(); });
      await flush(100);
      const dialog = document.querySelector('.dshx-dialog[role="dialog"]');
      assert.ok(dialog, 'quick open dialog opens');
      assert.ok(countAction('note.quickOpen') >= 1, 'note.quickOpen requested on open');
      const firstQuickCall = state.calls.filter((c) => c.action === 'note.quickOpen')[0];
      assert.equal(firstQuickCall.payload.limit, 30);

      const input = dialog.querySelector('input[role="combobox"]');
      await act(async () => { setInputValue(input, 'beta'); });
      await flush(120);

      const lastQuick = [...state.calls].reverse().find((c) => c.action === 'note.quickOpen');
      assert.equal(lastQuick.payload.query, 'beta');
      assert.equal(lastQuick.payload.limit, 30);

      const options = [...dialog.querySelectorAll('[role="option"]')];
      assert.equal(options.length, 1, `expected 1 host candidate, got ${options.map((o) => o.textContent)}`);
      assert.match(options[0].textContent, /Beta Note/);
      assert.ok(!options.some((o) => o.textContent.includes('missing:') || o.textContent.includes('only-in-graph')));

      await act(async () => { options[0].click(); });
      await flush(60);
      assert.ok(state.calls.some((c) => c.action === 'note.read' && c.payload.path === 'b.md'), 'clicking candidate opens note via note.read');
      assert.equal(document.querySelector('.dshx-dialog[role="dialog"]'), null, 'dialog closes after pick');
    } finally {
      await m.unmount();
    }
  });
});
