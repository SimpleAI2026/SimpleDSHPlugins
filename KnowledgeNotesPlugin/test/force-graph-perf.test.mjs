import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const repoRoot = path.resolve(root, '..');
const require = createRequire(path.join(root, 'package.json'));

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Element', 'MutationObserver', 'DOMParser', 'XMLSerializer', 'localStorage']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
Object.defineProperty(globalThis, 'getComputedStyle', { value: dom.window.getComputedStyle.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: dom.window.requestAnimationFrame.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: dom.window.cancelAnimationFrame.bind(dom.window), configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
  unobserve() {}
};

dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  return { x: 0, y: 0, left: 0, top: 0, width: 800, height: 480, right: 800, bottom: 480, toJSON() { return this; } };
};

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;

const instances = [];

class MockForceGraph {
  constructor(el) {
    this.el = el;
    this.calls = [];
    this.handlers = {};
    this._data = { nodes: [], links: [] };
    this._zoom = 1;
    this._center = { x: 0, y: 0 };
    this._width = 800;
    this._height = 480;
    this.graphDataSetCount = 0;
    this.bboxCalls = 0;
    this.destructorCount = 0;
    this.pauseCount = 0;
    instances.push(this);
  }
  _record(name, ...args) { this.calls.push({ name, args }); }
  graphData(arg) {
    if (arg === undefined) return this._data;
    this.graphDataSetCount++;
    this._data = arg;
    return this;
  }
  width(v) { if (v === undefined) return this._width; this._width = v; return this; }
  height(v) { if (v === undefined) return this._height; this._height = v; return this; }
  zoom(k, ms) { if (k === undefined) return this._zoom; this._zoom = k; this._record('zoom', k, ms); return this; }
  centerAt(x, y, ms) { if (x === undefined) return { ...this._center }; this._center = { x, y }; this._record('centerAt', x, y, ms); return this; }
  getGraphBbox() { this.bboxCalls++; return this._data.nodes.length ? { x: [-50, 50], y: [-40, 40] } : null; }
  d3Force() { return { distance() {}, strength() {} }; }
  pauseAnimation() { this.pauseCount++; return this; }
  _destructor() { this.destructorCount++; return this; }
}
for (const name of [
  'backgroundColor', 'd3AlphaMin', 'nodeId', 'nodeRelSize', 'nodeVal', 'nodeLabel',
  'nodeCanvasObjectMode', 'nodeAutoColorBy', 'nodeCanvasObject', 'nodePointerAreaPaint',
  'linkWidth', 'linkPointerAreaPaint', 'linkDirectionalArrowLength', 'linkDirectionalArrowRelPos', 'linkDirectionalArrowColor',
  'onNodeClick', 'onNodeHover', 'onNodeDrag', 'onNodeDragEnd', 'onZoom', 'onEngineTick', 'onEngineStop', 'onBackgroundClick',
  'warmupTicks', 'cooldownTicks', 'd3ReheatSimulation', 'zoomToFit', 'linkColor',
]) {
  MockForceGraph.prototype[name] = function (...args) {
    this._record(name, ...args);
    if (args.length > 0) this.handlers[name] = args[0];
    return this;
  };
}

let lib;
const activeUnmounts = new Set();
const originalMatchMedia = globalThis.matchMedia;

before(async () => {
  const res = await build({
    stdin: {
      resolveDir: repoRoot,
      loader: 'ts',
      contents: [
        "export { ForceGraphView } from './libs/graph/ForceGraphView.tsx';",
        "export { buildForceGraphData } from './libs/graph/force-graph-data.ts';",
        "export { buildGraph, localGraph } from './libs/graph/model.ts';",
      ].join('\n'),
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', res.outputFiles[0].text)(require, mod, mod.exports);
  lib = mod.exports;
});

afterEach(async () => {
  for (const u of [...activeUnmounts]) await u();
  activeUnmounts.clear();
  instances.length = 0;
  document.body.removeAttribute('data-ds-dark-theme');
  globalThis.matchMedia = originalMatchMedia;
  window.localStorage.clear();
});

after(() => { dom.window.close(); });

async function mount(el) {
  const container = document.body.appendChild(document.createElement('div'));
  const r = createRoot(container);
  const unmount = async () => {
    if (!activeUnmounts.has(unmount)) return;
    activeUnmounts.delete(unmount);
    await act(async () => { r.unmount(); });
    container.remove();
  };
  activeUnmounts.add(unmount);
  await act(async () => { r.render(el); });
  return { host: container, rerender: (next) => act(async () => { r.render(next); }), unmount };
}

const factory = (el) => new MockForceGraph(el);

const makeGraphViewData = () => ({
  nodes: [
    { id: 'a', label: 'A', color: '#111' },
    { id: 'b', label: 'B', color: '#222' },
  ],
  edges: [{ source: 'a', target: 'b' }],
});

function createCtxSpy() {
  const spy = { arcs: [], fills: 0, fillTexts: [], fontSets: 0 };
  const ctx = {
    arc(x, y) { spy.arcs.push([x, y]); },
    fill() { spy.fills++; },
    beginPath() {},
    stroke() {},
    setLineDash() {},
    fillText(text, x, y) { spy.fillTexts.push({ text, x, y }); },
    save() {}, restore() {},
  };
  Object.defineProperty(ctx, 'font', {
    get() { return this._font || ''; },
    set(v) { this._font = v; spy.fontSets++; },
  });
  for (const p of ['fillStyle', 'strokeStyle', 'globalAlpha', 'lineWidth', 'textAlign', 'textBaseline']) ctx[p] = null;
  return { ctx, spy };
}

describe('ForceGraphView external positions and static layout (6.1)', () => {
  it('applies positions by version without resetting graphData on same version, without mutating inputs', async () => {
    const { nodes, edges } = makeGraphViewData();
    const frozenNodes = Object.freeze(nodes.map((n) => Object.freeze({ ...n })));
    const frozenEdges = Object.freeze(edges.map((e) => Object.freeze({ ...e })));
    const posV1 = new Map([['a', Object.freeze({ x: 100, y: 200 })], ['b', Object.freeze({ x: -100, y: -200 })]]);

    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes: frozenNodes, edges: frozenEdges,
      positions: posV1, positionsKey: 'v1', ariaLabel: '测试图', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      assert.equal(inst.graphDataSetCount, 1);
      const nodeA = inst._data.nodes.find((n) => n.id === 'a');
      assert.equal(nodeA.x, 100);
      assert.equal(nodeA.y, 200);
      assert.equal(posV1.get('a').x, 100);
      assert.ok(frozenNodes[0].x === undefined, 'input node object untouched');

      const cooldownZero = inst.calls.filter((c) => c.name === 'cooldownTicks').some((c) => c.args[0] === 0);
      const warmupZero = inst.calls.filter((c) => c.name === 'warmupTicks').some((c) => c.args[0] === 0);
      assert.ok(cooldownZero && warmupZero, 'external positions must configure cooldownTicks(0) and warmupTicks(0)');

      // Same version, cloned props -> no graphData reset
      await m.rerender(h(lib.ForceGraphView, {
        createForceGraph: factory, nodes: JSON.parse(JSON.stringify(nodes)), edges: JSON.parse(JSON.stringify(edges)),
        positions: new Map(posV1), positionsKey: 'v1', ariaLabel: '测试图', onSelect: () => {},
      }));
      assert.equal(inst.graphDataSetCount, 1, 'same positionsKey + same signature must not reset graphData');

      // New version -> updates internal clones without destroying engine
      await m.rerender(h(lib.ForceGraphView, {
        createForceGraph: factory, nodes: frozenNodes, edges: frozenEdges,
        positions: new Map([['a', { x: 333, y: 444 }], ['b', { x: -100, y: -200 }]]), positionsKey: 'v2', ariaLabel: '测试图', onSelect: () => {},
      }));
      assert.equal(instances.length, 1);
      assert.equal(inst.destructorCount, 0);
      assert.equal(inst.graphDataSetCount, 2);
      assert.equal(inst._data.nodes.find((n) => n.id === 'a').x, 333);
    } finally {
      await m.unmount();
    }
  });

  it('user pinned coordinates take precedence over external positions', async () => {
    const { nodes, edges } = makeGraphViewData();
    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes, edges, pinOnDrag: true,
      positions: new Map([['a', { x: 100, y: 100 }], ['b', { x: 0, y: 0 }]]), positionsKey: 'p1',
      ariaLabel: '固定测试', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      await act(async () => { inst.handlers.onNodeDragEnd({ id: 'a', x: 11, y: 22 }); });
      await m.rerender(h(lib.ForceGraphView, {
        createForceGraph: factory, nodes, edges, pinOnDrag: true,
        positions: new Map([['a', { x: 900, y: 900 }], ['b', { x: 77, y: 88 }]]), positionsKey: 'p2',
        ariaLabel: '固定测试', onSelect: () => {},
      }));
      const a = inst._data.nodes.find((n) => n.id === 'a');
      const b = inst._data.nodes.find((n) => n.id === 'b');
      assert.equal(a.x, 11, 'pinned node keeps user fixed x');
      assert.equal(a.y, 22, 'pinned node keeps user fixed y');
      assert.equal(b.x, 77, 'non-pinned node takes new external x');
    } finally {
      await m.unmount();
    }
  });

  it('without external positions keeps incremental positions and same-signature behavior', async () => {
    const g1 = makeGraphViewData();
    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes: g1.nodes, edges: g1.edges, ariaLabel: '增量测试', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      inst._data.nodes[0].x = 321;
      inst._data.nodes[0].y = 654;
      const setsBefore = inst.graphDataSetCount;

      const g2 = { nodes: [...g1.nodes.map((n) => ({ ...n })), { id: 'c', label: 'C' }], edges: g1.edges };
      await m.rerender(h(lib.ForceGraphView, { createForceGraph: factory, nodes: g2.nodes, edges: g2.edges, ariaLabel: '增量测试', onSelect: () => {} }));
      assert.equal(inst.graphDataSetCount, setsBefore + 1);
      const aNode = inst._data.nodes.find((n) => n.id === 'a');
      assert.equal(aNode.x, 321, 'existing node keeps previous position on incremental add');

      await m.rerender(h(lib.ForceGraphView, {
        createForceGraph: factory,
        nodes: [{ ...aNode, id: 'a', label: 'Renamed' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
        edges: g1.edges, ariaLabel: '增量测试', onSelect: () => {},
      }));
      assert.equal(inst.graphDataSetCount, setsBefore + 1, 'label-only change does not reset graphData');
    } finally {
      await m.unmount();
    }
  });

  it('reduced motion with external coordinates uses zero warmup, zero tick budget and no transition animation', async () => {
    globalThis.matchMedia = (query) => ({ matches: query === '(prefers-reduced-motion: reduce)', media: query, addListener() {}, removeListener() {} });
    const { nodes, edges } = makeGraphViewData();
    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes, edges, refitKey: 'k1',
      positions: new Map([['a', { x: 10, y: 20 }], ['b', { x: 30, y: 40 }]]), positionsKey: 'rm1',
      ariaLabel: '减少动态测试', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      const warmups = inst.calls.filter((c) => c.name === 'warmupTicks').map((c) => c.args[0]);
      assert.ok(warmups.length > 0 && warmups.every((w) => w === 0), `warmupTicks must be 0: ${JSON.stringify(warmups)}`);
      const transitions = inst.calls.filter((c) => (c.name === 'zoom' || c.name === 'centerAt') && Number(c.args[2] ?? c.args[1]) > 0);
      assert.equal(transitions.length, 0, `no transition ms allowed under reduced motion: ${JSON.stringify(transitions)}`);

      await m.rerender(h(lib.ForceGraphView, {
        createForceGraph: factory, nodes, edges, refitKey: 'k2',
        positions: new Map([['a', { x: 15, y: 25 }], ['b', { x: 30, y: 40 }]]), positionsKey: 'rm1',
        ariaLabel: '减少动态测试', onSelect: () => {},
      }));
      assert.equal(inst.destructorCount, 0);
    } finally {
      await m.unmount();
    }
  });
});

describe('ForceGraphView viewport culling, hot path and refitKey (6.2)', () => {
  it('skips arc/fill for nodes far outside viewport and sets ctx.font at most once per frame', async () => {
    const N = 10000;
    const nodes = Array.from({ length: N }, (_, i) => ({
      id: `n${i}`, label: `Node label ${i}`, color: '#5588ff',
    }));
    const positions = new Map(nodes.map((n, i) => [n.id, { x: ((i % 200) - 100) * 100, y: (Math.floor(i / 200) - 25) * 100 }]));
    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes, edges: [],
      positions, positionsKey: 'grid10k', ariaLabel: '大图画布', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      // Simulate known camera transform: center (0,0), scale k=1 -> viewport roughly [-400,400] x [-240,240]
      inst.handlers.onZoom?.({ k: 1, x: 0, y: 0 });
      const drawNode = inst.handlers.nodeCanvasObject;
      assert.equal(typeof drawNode, 'function');

      const { ctx, spy } = createCtxSpy();
      for (const node of inst._data.nodes) drawNode(node, ctx, 1);

      assert.ok(spy.arcs.length > 0, 'some in-view nodes must be painted');
      assert.ok(spy.arcs.length < 300, `only a small visible subset should be painted, got ${spy.arcs.length}`);
      assert.ok(spy.arcs.every(([x]) => Math.abs(x) < 1000), `no far-away node should be drawn, max |x| = ${Math.max(...spy.arcs.map(([x]) => Math.abs(x)))}`);
      assert.ok(spy.fillTexts.length > 0, 'some labels painted');
      assert.ok(spy.fontSets <= 2, `ctx.font set count should be <=2 per frame, got ${spy.fontSets} for ${spy.fillTexts.length} labels`);

      // Edge label whose circle is outside viewport horizontally can still have text visible
      const edgeNode = { id: 'edge', label: '边缘长标签节点测试文字', x: 410, y: 0, degree: 5, color: '#fff' };
      const eSpy = createCtxSpy();
      drawNode(edgeNode, eSpy.ctx, 1);
      assert.ok(eSpy.spy.fillTexts.length >= 1, 'label near viewport edge should still be painted');
    } finally {
      await m.unmount();
    }
  });

  it('engine ticks never call getGraphBbox or reset user view; refitKey triggers fit without resetting graphData', async () => {
    const { nodes, edges } = makeGraphViewData();
    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes, edges, refitKey: 'center-a', ariaLabel: '视角测试', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      // User manually pans/zooms
      inst._center = { x: 500, y: 500 }; inst._zoom = 2;
      inst.handlers.onZoom({ k: 2, x: 500, y: 500 });
      const bboxBefore = inst.bboxCalls;
      const centerBefore = { ...inst._center };

      for (let i = 0; i < 30; i++) inst.handlers.onEngineTick?.();
      assert.equal(inst.bboxCalls, bboxBefore, 'ticks must not call getGraphBbox');
      assert.deepEqual(inst._center, centerBefore, 'ticks must not reset user center');

      // refitKey changes -> fit runs and view restored to fit bbox, graphData unchanged
      const setsBefore = inst.graphDataSetCount;
      await m.rerender(h(lib.ForceGraphView, {
        createForceGraph: factory, nodes, edges, refitKey: 'center-b', ariaLabel: '视角测试', onSelect: () => {},
      }));
      assert.equal(inst.graphDataSetCount, setsBefore, 'refitKey change reuses graphData');
      assert.notDeepEqual(inst._center, centerBefore, 'refitKey change refits view to new center');
      assert.ok(inst.bboxCalls > bboxBefore, 'refitKey change invoked fit via getGraphBbox');
    } finally {
      await m.unmount();
    }
  });

  it('hover highlight and compact labels still work with viewport culling', async () => {
    const nodes = [
      { id: 'a', label: 'HoverA', color: '#123456' },
      { id: 'b', label: 'NeighborB', color: '#abcdef' },
      { id: 'c', label: 'OtherC', color: '#666666' },
    ];
    const edges = [{ source: 'a', target: 'b' }];
    const m = await mount(h(lib.ForceGraphView, {
      createForceGraph: factory, nodes, edges, compact: true, directed: true,
      ariaLabel: '紧凑悬停测试', onSelect: () => {},
    }));
    try {
      const inst = instances[0];
      inst.handlers.onZoom?.({ k: 1, x: 0, y: 0 });
      inst.handlers.onNodeHover?.({ id: 'a' });
      inst.handlers.onNodeHover?.(null);
      // Paint all 3 at origin-ish positions: all in viewport -> all compact labels painted
      for (const n of inst._data.nodes) { n.x = 0; n.y = 0; }
      const { ctx, spy } = createCtxSpy();
      for (const n of inst._data.nodes) inst.handlers.nodeCanvasObject(n, ctx, 1);
      assert.equal(spy.fillTexts.length, 3, 'compact mode paints labels for all visible nodes');
      assert.equal(inst.graphDataSetCount, 1);
      assert.equal(inst.destructorCount, 0);
    } finally {
      await m.unmount();
    }
  });
});

describe('libs/graph model memoization and purity checks (6.3)', () => {
  it('localGraph memoized adjacency produces identical results on frozen GraphModel without mutating inputs', () => {
    const model = lib.buildGraph({
      nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
      links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
    });
    for (const n of model.nodes) Object.freeze(n);
    Object.freeze(model.nodes);
    for (const e of model.edges) Object.freeze(e);
    Object.freeze(model.edges);
    Object.freeze(model);

    const r1 = lib.localGraph(model, 'a', 2);
    const r2 = lib.localGraph(model, 'a', 2);
    assert.deepEqual(r1, r2);
    assert.deepEqual(r1.nodes.map((n) => n.id).sort(), ['a', 'b', 'c']);
  });

  it('libs/graph/index.ts bundle keeps external imports only react/react-dom family and no third-party graph libs', async () => {
    const res = await build({
      entryPoints: [path.join(repoRoot, 'libs/graph/index.ts')],
      bundle: true,
      write: false,
      outfile: path.join(os.tmpdir(), `libs-graph-meta-${process.pid}.mjs`),
      loader: { '.css': 'text' },
      metafile: true,
      format: 'esm',
      external: ['react', 'react-dom', 'react/jsx-runtime'],
    });
    const outputs = Object.values(res.metafile.outputs);
    const externalImports = outputs.flatMap((o) => o.imports.filter((i) => i.external).map((i) => i.path));
    assert.ok(externalImports.every((p) => p === 'react' || p === 'react-dom' || p === 'react/jsx-runtime'), `unexpected external imports: ${JSON.stringify(externalImports)}`);
  });
});
