// 图谱读取一致性：graphModelsEqual 引用复用、依赖副作用不空转与跨库迟到响应丢弃。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const key of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'MutationObserver', 'DOMParser', 'XMLSerializer', 'localStorage']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
Object.defineProperty(globalThis, 'getComputedStyle', { value: dom.window.getComputedStyle.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: dom.window.requestAnimationFrame.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: dom.window.cancelAnimationFrame.bind(dom.window), configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;

let lib;
let hostLib;
const originalFetch = globalThis.fetch;

const graphA = () => ({
  nodes: [
    { id: 'a.md', label: 'A', group: '', tags: ['shared'], missing: false },
    { id: 'missing:x.md', label: 'x', group: '', tags: [], missing: true, path: 'x.md' },
  ],
  edges: [{ source: 'a.md', target: 'missing:x.md' }],
});

const graphB = () => ({
  nodes: [{ id: 'b.md', label: 'B', group: '', tags: [], missing: false }],
  edges: [],
});

let serverGraphByVault;
let deferredGraphs;
let fetchCalls;
let versionErrors;

function resetServerState() {
  serverGraphByVault = { A: graphA(), B: graphB() };
  deferredGraphs = new Map();
  deferredTags = new Map();
  serverRevisionByVault = { A: 1, B: 1 };
  noteVersionByPath = {};
  noteContentByPath = {};
  fetchCalls = [];
  versionErrors = [];
}

let deferredTags, serverRevisionByVault, noteVersionByPath, noteContentByPath;
let setIntervalDelays = [];

function jsonResponse(payload, revision = 1) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
}

async function mockFetch(_url, init, extraSignal) {
  const req = JSON.parse(init.body);
  if (req.contractVersion !== 2) versionErrors.push(req.contractVersion);
  const vid = req.vaultId ?? req.payload?.vaultId ?? null;
  fetchCalls.push({ action: req.action, vaultId: vid, payload: req.payload });

  if (req.action === 'vault.list') {
    return jsonResponse({
      ok: true,
      result: {
        vaults: [
          { id: 'A', name: 'VA', rootPath: '/tmp/va', addedAt: '2026-01-01', available: true, revision: 1, indexed: true },
          { id: 'B', name: 'VB', rootPath: '/tmp/vb', addedAt: '2026-01-01', available: true, revision: 1, indexed: true },
        ],
        preferences: { activeVaultId: 'A', lastOpenedNoteByVault: {}, previewMode: 'preview' },
        pollIntervalMs: 2345,
      },
    });
  }
  if (req.action === 'graph.get' && deferredGraphs.has(vid)) {
    const g = await new Promise((resolve) => {
      deferredGraphs.get(vid).push(resolve);
    });
    return jsonResponse({ ok: true, revision: serverRevisionByVault[vid] ?? 1, vaultId: vid, result: g });
  }
  if (req.action === 'tags.list' && deferredTags.has(vid)) {
    const t = await new Promise((resolve) => {
      deferredTags.get(vid).push(resolve);
    });
    return jsonResponse({ ok: true, revision: 1, vaultId: vid, result: t });
  }

  if (req.action === 'index.status') {
    const rev = serverRevisionByVault[vid] ?? 1;
    return jsonResponse({
      ok: true, vaultId: vid, revision: rev,
      result: { revision: rev, stage: 'ready', treeReady: true, metadataReady: true, searchReady: true, noteCount: 2, linkCount: 1, tagCount: 1 },
    });
  }
  if (req.action === 'index.refresh') {
    const rev = serverRevisionByVault[vid] ?? 1;
    return jsonResponse({ ok: true, vaultId: vid, revision: rev, result: { revision: rev, noteCount: 2 } });
  }
  if (req.action === 'note.read') {
    const p = req.payload.path;
    const v = noteVersionByPath[`${vid}:${p}`] ?? 'v1';
    const content = noteContentByPath[`${vid}:${p}`] ?? '# A\n\n初始正文';
    return jsonResponse({ ok: true, vaultId: vid, revision: serverRevisionByVault[vid] ?? 1, result: { vaultId: vid, path: p, title: 'A', content, version: v, sizeBytes: content.length, tags: ['shared'], headings: [], links: [], readOnly: false } });
  }
  if (req.action === 'note.stat') {
    const p = req.payload.path;
    const v = noteVersionByPath[`${vid}:${p}`] ?? 'v1';
    return jsonResponse({ ok: true, vaultId: vid, result: { path: p, version: v, sizeBytes: 10 } });
  }
  if (req.action === 'note.save') {
    const p = req.payload.path;
    const v = 'v2';
    noteVersionByPath[`${vid}:${p}`] = v;
    noteContentByPath[`${vid}:${p}`] = req.payload.content;
    serverRevisionByVault[vid] = 2;
    return jsonResponse({
      ok: true, vaultId: vid, revision: 2,
      result: { path: p, version: v, meta: { title: 'A-saved-meta', tags: ['saved-tag'], headings: [], links: [] } },
    });
  }

  const resultByAction = {
    'tree.list': { tree: [] },
    'overview.get': { vaultId: vid, revision: 1, noteCount: 2, linkCount: 1, tagCount: 1, tags: [], orphanNotes: [], brokenLinks: [], abnormalFiles: [] },
    'graph.get': structuredClone(serverGraphByVault[vid] ?? { nodes: [], edges: [] }),
    'tags.list': [{ id: `tag-of-${vid}`, label: `tag-of-${vid}`, count: 1 }],
    'trash.list': [],
    'note.backlinks': [],
  };
  const result = resultByAction[req.action] ?? {};
  return jsonResponse({ ok: true, revision: serverRevisionByVault[vid] ?? 1, vaultId: vid, result });
}

const origSetInterval = window.setInterval.bind(window);
before(async () => {
  globalThis.fetch = mockFetch;
  window.setInterval = (...args) => { setIntervalDelays.push(args[1]); return origSetInterval(...args); };
  const result = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export { useNotes } from './src/client/use-notes.ts';",
        "export * as graphLib from '../libs/graph/model.ts';",
        "export { buildTagTree, graphNodeAction, listQuickOpenNotes } from './src/client/model.ts';",
      ].join('\n'),
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  lib = module.exports;
  hostLib = lib;
});

after(() => {
  window.setInterval = origSetInterval;
  globalThis.fetch = originalFetch;
  dom.window.close();
});

function createProbe() {
  let current = null;
  const errors = [];
  let graphEffectRuns = 0;
  const listeners = new Set();

  function Probe() {
    const notes = lib.useNotes({
      onError: (cause) => { errors.push(cause); },
      confirmDiscard: async () => true,
    });
    React.useEffect(() => {
      current = notes;
      for (const l of listeners) l();
    });
    React.useEffect(() => {
      graphEffectRuns += 1;
    }, [notes.data.graph]);
    return null;
  }

  return {
    async mount() {
      const container = document.body.appendChild(document.createElement('div'));
      const rootInstance = createRoot(container);
      await act(async () => { rootInstance.render(React.createElement(Probe)); });
      return async () => {
        await act(async () => { rootInstance.unmount(); });
        container.remove();
      };
    },
    get current() { return current; },
    get errors() { return errors; },
    get graphEffectRuns() { return graphEffectRuns; },
  };
}

const flush = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

describe('useNotes on-demand graph, slices and lightweight reconcile', () => {
  beforeEach(() => {
    resetServerState();
    setIntervalDelays = [];
  });

  it('initial light loadData does not fetch graph.get/overview.get/trash.list and reuses refs on unchanged status', async () => {
    const probe = createProbe();
    const unmount = await probe.mount();
    try {
      await flush(80);
      assert.deepEqual(versionErrors, []);
      assert.deepEqual(probe.errors, []);
      assert.equal(probe.current.vaultId, 'A');
      const actions = fetchCalls.map((c) => c.action);
      assert.ok(actions.includes('tree.list') && actions.includes('index.status'), `expected tree/status actions, got ${actions}`);
      assert.ok(!actions.includes('graph.get'), 'initial mount must not request full graph.get');
      assert.ok(!actions.includes('overview.get'), 'initial mount must not request overview.get');
      assert.ok(!actions.includes('trash.list'), 'initial mount must not request trash.list');
      assert.equal(probe.current.data.stats.noteCount, 2);
      assert.ok(setIntervalDelays.includes(2345), `interval should use config pollIntervalMs 2345, got ${JSON.stringify(setIntervalDelays)}`);

      const d0 = probe.current.data;
      await act(async () => { await probe.current.loadData('A'); });
      assert.equal(probe.current.data, d0, 'unchanged light loadData reuses previous data object reference');
    } finally {
      await unmount();
    }
  });

  it('ensureGraph loads lazily and reuses graph reference on identical content, and loadTags is independent', async () => {
    const probe = createProbe();
    const unmount = await probe.mount();
    try {
      await flush(80);
      await act(async () => { await probe.current.ensureGraph('A'); });
      assert.ok(probe.current.data.graph.nodes.some((n) => n.id === 'a.md'));
      const g0 = probe.current.data.graph;
      const effectsAfterFirstGraph = probe.graphEffectRuns;

      await act(async () => { await probe.current.ensureGraph('A'); });
      assert.equal(probe.current.data.graph, g0);
      assert.equal(probe.graphEffectRuns, effectsAfterFirstGraph);

      await act(async () => { await probe.current.loadTags('A'); });
      assert.equal(probe.current.data.tagTree[0].id, 'tag-of-A');
      assert.equal(probe.current.data.graph, g0, 'tags slice update does not replace graph reference');

      serverGraphByVault.A = {
        nodes: [...graphA().nodes, { id: 'new.md', label: 'New', group: '', tags: [], missing: false }],
        edges: graphA().edges,
      };
      await act(async () => { await probe.current.ensureGraph('A'); });
      assert.notEqual(probe.current.data.graph, g0);
      assert.ok(probe.current.data.graph.nodes.some((n) => n.id === 'new.md'));
      assert.ok(probe.graphEffectRuns > effectsAfterFirstGraph);
    } finally {
      await unmount();
    }
  });

  it('discards late graph.get and tags.list responses from vault A after switching to B', async () => {
    const probe = createProbe();
    const unmount = await probe.mount();
    try {
      await flush(80);
      deferredGraphs.set('A', []);
      deferredTags.set('A', []);

      let pendingGraph, pendingTags;
      await act(async () => {
        pendingGraph = probe.current.ensureGraph('A');
        pendingTags = probe.current.loadTags('A');
      });
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(deferredGraphs.get('A').length, 1);
      assert.equal(deferredTags.get('A').length, 1);

      await act(async () => { await probe.current.switchVault('B'); });
      await act(async () => { await probe.current.loadTags('B'); });
      await act(async () => { await probe.current.ensureGraph('B'); });
      await flush(30);

      const lateA = graphA();
      lateA.nodes.push({ id: 'stale-only-a.md', label: 'Stale', group: '', tags: [], missing: false });
      await act(async () => {
        for (const r of deferredGraphs.get('A').splice(0)) r(lateA);
        for (const r of deferredTags.get('A').splice(0)) r([{ id: 'stale-tag-a', label: 'stale-tag-a', count: 9 }]);
        await Promise.all([pendingGraph, pendingTags]);
      });
      await flush(30);

      assert.equal(probe.current.vaultId, 'B');
      assert.ok(probe.current.data.graph.nodes.some((n) => n.id === 'b.md'));
      assert.ok(!probe.current.data.graph.nodes.some((n) => n.id === 'stale-only-a.md' || n.id === 'a.md'));
      assert.equal(probe.current.data.tagTree[0].id, 'tag-of-B');
      assert.deepEqual(versionErrors, []);
    } finally {
      await unmount();
    }
  });

  it('note.save applies returned meta without re-fetching note.read, and same note.stat version avoids note.read', async () => {
    const probe = createProbe();
    const unmount = await probe.mount();
    try {
      await flush(80);
      await act(async () => { await probe.current.open('a.md'); });
      assert.equal(probe.current.note.path, 'a.md');

      fetchCalls.length = 0;
      await act(async () => {
        probe.current.edit('编辑后的正文草稿');
        await probe.current.performSave();
      });
      await flush(40);
      assert.equal(probe.current.note.content, '编辑后的正文草稿');
      assert.equal(probe.current.note.version, 'v2');
      assert.equal(probe.current.note.title, 'A-saved-meta');
      assert.deepEqual(probe.current.note.tags, ['saved-tag']);
      const afterSaveActions = fetchCalls.map((c) => c.action);
      assert.ok(afterSaveActions.includes('note.save'));
      assert.ok(afterSaveActions.includes('note.backlinks'));
      assert.ok(!afterSaveActions.includes('note.read'), `performSave must not call note.read, got ${afterSaveActions}`);

      fetchCalls.length = 0;
      const noteBefore = probe.current.note;
      await act(async () => { await probe.current.sync(true); });
      await flush(30);
      const syncActions = fetchCalls.map((c) => c.action);
      assert.ok(syncActions.includes('index.refresh') && syncActions.includes('note.stat'), `sync should call index.refresh and note.stat, got ${syncActions}`);
      assert.ok(!syncActions.includes('note.read'), 'unchanged note.stat version must avoid note.read');
      assert.equal(probe.current.note, noteBefore, 'note object reference unchanged when disk version equal');
    } finally {
      await unmount();
    }
  });

  it('feeds non-canvas selectors, NotePane shapes and tag tree from one canonical GraphModel', () => {
    const model = lib.graphLib.buildGraph({
      nodes: [
        { id: 'b.md', label: 'B', group: 'sub', tags: ['x/z', 'solo'] },
        { id: 'a.md', label: 'A', group: '', tags: ['x/y', 'x'] },
      ],
      links: [{ source: 'a.md', placeholder: { id: 'missing:new-page.md', label: 'new-page', group: '', path: 'new-page.md' } }],
    });

    const entities = lib.graphLib.listGraphEntities(model);
    const notePaths = entities.map((n) => n.id);
    const editorNotes = entities.map((n) => ({ path: n.id, title: n.label }));
    assert.deepEqual(notePaths, ['a.md', 'b.md']);
    assert.deepEqual(editorNotes, [
      { path: 'a.md', title: 'A' },
      { path: 'b.md', title: 'B' },
    ]);
    assert.ok(!notePaths.some((p) => p.startsWith('missing:')));

    const withMd = (p) => (p.toLowerCase().endsWith('.md') ? p : `${p}.md`);
    assert.deepEqual(lib.graphNodeAction('tag:solo', model.nodes, withMd), { kind: 'tag', tag: 'solo' });
    assert.deepEqual(lib.graphNodeAction('missing:new-page.md', model.nodes, withMd), { kind: 'missing', path: 'new-page.md' });
    assert.deepEqual(lib.graphNodeAction('b.md', model.nodes, withMd), { kind: 'open', path: 'b.md' });
    assert.deepEqual(lib.listQuickOpenNotes(model, 'new-page').map((n) => n.id), []);

    assert.deepEqual(lib.buildTagTree(model.nodes), [
      { id: 'solo', label: 'solo', count: 1 },
      {
        id: 'x',
        label: 'x',
        count: 2,
        children: [
          { id: 'x/y', label: 'y', count: 1 },
          { id: 'x/z', label: 'z', count: 1 },
        ],
      },
    ]);


  });
});
