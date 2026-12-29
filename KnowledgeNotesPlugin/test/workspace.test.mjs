// 图谱、整理与编辑相关的纯逻辑和 Host 行为。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import hostPlugin from '../lib/index.js';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const requireFromPlugin = createRequire(path.join(root, 'package.json'));
let lib;

before(async () => {
  const result = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export * from './src/client/model.ts';",
        "export * from '../libs/markdown/parse.ts';",
        "export { createSimulation } from '../libs/graph/layout.ts';",
        "export * as graphModel from '../libs/graph/model.ts';",
      ].join('\n'),
    },
    bundle: true,
    format: 'esm',
    write: false,
  });
  lib = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
});

describe('graph layout', () => {
  it('settles to finite positions, keeps linked nodes closer, and separates coincident ones', () => {
    const sim = lib.createSimulation(40, [[0, 1], [1, 2], [3, 3], [5, 99]]);
    let steps = 0;
    while (sim.tick()) assert.ok((steps += 1) < 1000);
    assert.ok(sim.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y)));
    const distance = (a, b) => Math.hypot(sim.nodes[a].x - sim.nodes[b].x, sim.nodes[a].y - sim.nodes[b].y);
    const average = sim.nodes.slice(3).reduce((sum, _, i) => sum + distance(0, i + 3), 0) / 37;
    assert.ok(distance(0, 1) < average);

    const stacked = lib.createSimulation(3, [], () => ({ x: 0, y: 0 }));
    stacked.reheat(1);
    for (let i = 0; i < 50; i++) stacked.tick();
    assert.ok(Math.hypot(stacked.nodes[0].x - stacked.nodes[1].x, stacked.nodes[0].y - stacked.nodes[1].y) > 1);
  });
});

describe('markdown parser', () => {
  const types = (source) => lib.parseMarkdown(source).map((b) => b.type);

  it('parses the blocks a note uses', () => {
    const source = ['---', 'tags: [a, b]', 'aliases:', '  - x', '---', '# T', '', '1. one', '2. two', '   - nested', '', '- [ ] todo', '- [x] done', '',
      '| A | B |', '| :-- | --: |', '| [[x|y]] | 2 |', '', '> [!warning] 注意', '> 内容', '', '---', '', '```js', '# not a heading', '```', '%% hidden %%'].join('\n');
    assert.deepEqual(types(source), ['frontmatter', 'heading', 'list', 'list', 'table', 'callout', 'hr', 'code']);
    const [front, , ordered, tasks, table] = lib.parseMarkdown(source);
    assert.deepEqual(front.entries, [{ key: 'tags', values: ['a', 'b'] }, { key: 'aliases', values: ['x'] }]);
    assert.equal(ordered.items[1].children[0].type, 'list');
    assert.equal(ordered.items[1].children[0].items[0].line, 10);
    assert.deepEqual(tasks.items.map((i) => i.checked), [false, true]);
    assert.equal(table.rows[0][0][0].alias, 'y');
    assert.equal(table.rows[0].length, 2);
  });

  it('keeps raw HTML and script URLs inert, and recognises inline syntax', () => {
    const [paragraph] = lib.parseMarkdown('<script>x()</script> **粗** *斜* ~~删~~ ==亮== `a*b*` #标签/子 #1 [[n#h|别名]] ![[p.png]] snake_case_name');
    const kinds = paragraph.inline.map((n) => n.type).filter((t) => t !== 'text');
    assert.deepEqual(kinds, ['strong', 'em', 'del', 'mark', 'code', 'tag', 'wikilink', 'wikilink']);
    assert.match(paragraph.inline[0].text, /<script>x\(\)<\/script>/);
    assert.equal(lib.inlineText(paragraph.inline).includes('snake_case_name'), true);
  });

  it('terminates on malformed input', () => {
    for (const source of ['```\nunclosed', '---\nunclosed', '%%\nunclosed', '>'.repeat(200), `${'  - '.repeat(1)}x\n`.repeat(3), '[['.repeat(500), '*'.repeat(2000)]) {
      assert.ok(Array.isArray(lib.parseMarkdown(source)));
    }
  });

  it('toggles only the task on the given line and keeps line endings', () => {
    const source = '- [ ] a\r\n> - [x] b\r\nplain [ ]';
    assert.equal(lib.toggleTask(source, 1), '- [x] a\r\n> - [x] b\r\nplain [ ]');
    assert.equal(lib.toggleTask(source, 2), '- [ ] a\r\n> - [ ] b\r\nplain [ ]');
    assert.equal(lib.toggleTask(source, 3), source);
  });
});

describe('libs/graph pure model: buildGraph', () => {
  it('deduplicates and normalizes deterministically across permutations without mutating frozen inputs', () => {
    const baseNodes = [
      { id: 'b.md', label: 'B', group: 'dir', tags: ['z', 'a', 'a', ''] },
      { id: 'a.md', label: 'A', tags: ['x'] },
    ];
    const placeholder = { id: 'missing:c.md', label: 'c', group: '', path: 'c.md' };
    const baseLinks = [
      { source: 'a.md', target: 'b.md' },
      { source: 'a.md', placeholder },
      { source: 'a.md', placeholder: { ...placeholder } },
      { source: 'b.md', target: 'a.md' },
    ];
    const expected = lib.graphModel.buildGraph({ nodes: baseNodes, links: baseLinks });
    for (const shift of [0, 1]) {
      const nodes = [...baseNodes.slice(shift), ...baseNodes.slice(0, shift)].map((n) => Object.freeze({ ...n, tags: n.tags ? Object.freeze([...n.tags].reverse()) : undefined }));
      const links = Object.freeze(baseLinks.map((l) => Object.freeze({ ...l })).reverse());
      const frozenNodes = Object.freeze(nodes);
      const result = lib.graphModel.buildGraph(Object.freeze({ nodes: frozenNodes, links }));
      assert.deepEqual(result, expected);
    }
    assert.deepEqual(expected.nodes.map((n) => n.id), ['a.md', 'b.md', 'missing:c.md']);
    assert.deepEqual(expected.nodes[1], { id: 'b.md', label: 'B', group: 'dir', tags: ['a', 'z'], missing: false });
    assert.deepEqual(expected.nodes[2], { id: 'missing:c.md', label: 'c', group: '', tags: [], missing: true, path: 'c.md' });
    assert.equal('path' in expected.nodes[0], false);
    assert.deepEqual(expected.edges, [{ source: 'a.md', target: 'b.md' }, { source: 'a.md', target: 'missing:c.md' }, { source: 'b.md', target: 'a.md' }]);
  });

  it('gives real nodes precedence over colliding placeholders and keeps both directions', () => {
    const result = lib.graphModel.buildGraph({
      nodes: [{ id: 'x.md', label: 'Real', group: 'g', tags: ['t'] }, { id: 'y.md', label: 'Y' }, { id: '', label: 'empty' }],
      links: [
        { source: 'y.md', placeholder: { id: 'x.md', label: 'Fake', path: 'fake.md' } },
        { source: 'x.md', target: 'y.md' },
        { source: 'y.md', target: 'x.md' },
        { source: 'x.md', target: 'y.md' },
        { source: 'y.md', target: '' },
      ],
    });
    assert.deepEqual(result.nodes.map((n) => [n.id, n.label, n.missing]), [['x.md', 'Real', false], ['y.md', 'Y', false]]);
    assert.equal(result.nodes[0].path, undefined);
    assert.deepEqual(result.edges, [{ source: 'x.md', target: 'y.md' }, { source: 'y.md', target: 'x.md' }]);
  });

  it('skips ambiguous, self-loop, dangling-source and empty-target links without side effects', () => {
    const result = lib.graphModel.buildGraph({
      nodes: [{ id: 'a.md', label: 'A' }],
      links: [
        { source: 'a.md', target: 'b.md', ambiguous: true },
        { source: 'a.md', ambiguous: true, placeholder: { id: 'missing:amb.md', label: 'amb' } },
        { source: 'a.md', target: 'a.md' },
        { source: 'ghost.md', target: 'a.md' },
        { source: 'ghost.md', placeholder: { id: 'missing:ghostonly.md', label: 'g' } },
        { source: 'a.md' },
        { source: 'a.md', placeholder: { id: '', label: 'empty' } },
      ],
    });
    assert.deepEqual(result, { nodes: [{ id: 'a.md', label: 'A', group: '', tags: [], missing: false }], edges: [] });
  });
});

describe('libs/graph pure model: view model, filter and local graph', () => {
  const gm = () => lib.graphModel;
  const sampleModel = () => gm().buildGraph({
    nodes: [
      { id: 'b/dir.md', label: 'B Dir', group: 'b', tags: ['x/y', 'solo'] },
      { id: 'a.md', label: 'Alpha', group: 'a', tags: ['x/y'] },
      { id: 'iso.md', label: 'Isolated', group: '', tags: ['solo'] },
      { id: 'd.md', label: 'D', group: 'd' },
      { id: 'e.md', label: 'E', group: 'e' },
      { id: 'f.md', label: 'F', group: 'f' },
      { id: 'g.md', label: 'G', group: 'g' },
      { id: 'h.md', label: 'H', group: 'h' },
      { id: 'i.md', label: 'I', group: 'i' },
      { id: 'j.md', label: 'J', group: 'j' },
    ],
    links: [
      { source: 'a.md', target: 'b/dir.md' },
      { source: 'a.md', placeholder: { id: 'missing:ghost.md', label: 'ghost', group: '', path: 'ghost.md' } },
    ],
  });

  it('maps group colors with palette wrapping, keeps root group uncolored and tag constants stable', () => {
    assert.equal(gm().GRAPH_TAG_PREFIX, 'tag:');
    assert.equal(gm().GRAPH_TAG_COLOR, '#2f9e6b');
    assert.deepEqual(gm().GRAPH_GROUP_PALETTE, ['#5b7fe0', '#d9734e', '#a9744f', '#a46bd6', '#c9952b', '#d05a86', '#3d9bb3', '#8a9a3b']);
    const colors = gm().graphGroupColors(sampleModel().nodes);
    assert.equal(colors.has(''), false);
    assert.equal(colors.size, 9);
    assert.equal(colors.get('a'), '#5b7fe0');
    assert.equal(colors.get('b'), '#d9734e');
    assert.equal(colors.get('i'), '#8a9a3b');
    assert.equal(colors.get('j'), '#5b7fe0');

    const visible = gm().filterGraph(sampleModel(), { showOrphans: true });
    assert.equal(visible.nodes.find((n) => n.id === 'iso.md').color, undefined);
    assert.equal(visible.nodes.find((n) => n.id === 'a.md').color, '#5b7fe0');
    assert.equal(visible.nodes.some((n) => n.id === 'missing:ghost.md'), false);
    const withMissing = gm().filterGraph(sampleModel(), { showMissing: true });
    const missingNode = withMissing.nodes.find((n) => n.id === 'missing:ghost.md');
    assert.deepEqual(missingNode, { id: 'missing:ghost.md', label: 'ghost', color: undefined, hollow: true });
  });

  it('filters by trimmed case-insensitive label or id and toggles missing nodes without mutating input', () => {
    const model = sampleModel();
    const snapshot = JSON.parse(JSON.stringify(model));
    const base = { showMissing: false, showTags: false, showOrphans: true };
    assert.deepEqual(gm().filterGraph(model, base).nodes.map((n) => n.id), ['a.md', 'b/dir.md', 'd.md', 'e.md', 'f.md', 'g.md', 'h.md', 'i.md', 'iso.md', 'j.md']);
    assert.deepEqual(gm().filterGraph(model, { ...base, query: '  ALPHA  ' }).nodes.map((n) => n.id), ['a.md']);
    assert.deepEqual(gm().filterGraph(model, { ...base, query: 'B/DIR' }).nodes.map((n) => n.id), ['b/dir.md']);
    assert.equal(gm().filterGraph(model, { ...base, query: '.MD' }).nodes.length, 10);
    assert.equal(gm().filterGraph(model, { ...base, showMissing: true, query: '.MD' }).nodes.length, 11);
    assert.deepEqual(gm().filterGraph(model, { ...base, query: 'ghost', showMissing: true }).nodes.map((n) => n.id), ['missing:ghost.md']);
    assert.equal(gm().filterGraph(model, {}).edges.length, 1);
    assert.equal(gm().filterGraph(model, { showMissing: true }).edges.length, model.edges.length);
    assert.deepEqual(model, snapshot);
  });

  it('synthesizes sorted tag nodes and judges orphans after tag edges', () => {
    const model = sampleModel();
    const withTags = gm().filterGraph(model, { query: '', showMissing: false, showTags: true, showOrphans: false });
    const tagNodes = withTags.nodes.filter((n) => n.id.startsWith('tag:'));
    assert.deepEqual(tagNodes, [
      { id: 'tag:solo', label: '#solo', color: '#2f9e6b', hollow: false },
      { id: 'tag:x/y', label: '#x/y', color: '#2f9e6b', hollow: false },
    ]);
    assert.ok(withTags.nodes.some((n) => n.id === 'iso.md'));
    assert.ok(withTags.edges.some((e) => e.source === 'iso.md' && e.target === 'tag:solo'));

    const withoutTags = gm().filterGraph(model, { showMissing: false, showTags: false, showOrphans: false });
    assert.ok(!withoutTags.nodes.some((n) => n.id === 'iso.md'));
    assert.deepEqual(withoutTags.nodes.map((n) => n.id), ['a.md', 'b/dir.md']);
    assert.ok(!withoutTags.nodes.some((n) => n.id.startsWith('tag:')));
  });

  it('passes precomputed groupColors through filterGraph when supplied', () => {
    const model = sampleModel();
    const custom = new Map([['a', '#111111']]);
    const view = gm().filterGraph(model, { groupColors: custom });
    assert.equal(view.nodes.find((n) => n.id === 'a.md').color, '#111111');
    assert.equal(view.nodes.find((n) => n.id === 'b/dir.md').color, undefined);
  });

  it('computes undirected 1/2-hop neighborhoods that keep directed edges and normalize depth', () => {
    const model = gm().buildGraph({
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id.toUpperCase(), group: 'g' })),
      links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }, { source: 'c', target: 'd' }],
    });
    const d1 = gm().localGraph(model, 'a', 1);
    assert.deepEqual(d1.nodes.map((n) => n.id), ['a', 'b']);
    assert.deepEqual(d1.edges, [{ source: 'a', target: 'b' }]);
    const d2 = gm().localGraph(model, 'a', 2);
    assert.deepEqual(d2.nodes.map((n) => n.id), ['a', 'b', 'c']);
    assert.deepEqual(d2.edges, [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }]);
    assert.deepEqual(gm().localGraph(model, 'a', -3).nodes.map((n) => n.id), ['a']);
    assert.deepEqual(gm().localGraph(model, 'a', -3).edges, []);
    assert.deepEqual(gm().localGraph(model, 'a', 1.8).nodes.map((n) => n.id), ['a', 'b']);
    assert.deepEqual(gm().localGraph(model, 'a', NaN).nodes.map((n) => n.id), ['a', 'b']);
    assert.deepEqual(gm().localGraph(model, 'a', Infinity).nodes.map((n) => n.id), ['a', 'b']);
    assert.deepEqual(gm().localGraph(model, 'a', 999999).nodes.map((n) => n.id), ['a', 'b', 'c', 'd']);
    const missingCenter = gm().localGraph({ nodes: model.nodes, edges: [{ source: 'ghost', target: 'b' }] }, 'ghost', 2);
    assert.deepEqual(missingCenter, { nodes: [], edges: [] });
  });

  it('selects non-placeholder entities and compares model contents field by field', () => {
    const model = gm().buildGraph({
      nodes: [{ id: 'a.md', label: 'A', group: 'g', tags: ['t1', 't2'] }],
      links: [{ source: 'a.md', placeholder: { id: 'missing:b.md', label: 'b', path: 'b.md' } }],
    });
    const entities = gm().listGraphEntities(model);
    assert.deepEqual(entities.map((n) => n.id), ['a.md']);
    assert.notEqual(entities, model.nodes);
    const clone = () => JSON.parse(JSON.stringify(model));
    assert.equal(gm().graphModelsEqual(model, model), true);
    assert.equal(gm().graphModelsEqual(model, clone()), true);
    const tagChanged = clone();
    tagChanged.nodes[0].tags[0] = 'other';
    assert.equal(gm().graphModelsEqual(model, tagChanged), false);
    const pathChanged = clone();
    pathChanged.nodes[1].path = 'other.md';
    assert.equal(gm().graphModelsEqual(model, pathChanged), false);
    const labelChanged = clone();
    labelChanged.nodes[0].label = 'A2';
    assert.equal(gm().graphModelsEqual(model, labelChanged), false);
    const edgeChanged = clone();
    edgeChanged.edges[0].target = 'other';
    assert.equal(gm().graphModelsEqual(model, edgeChanged), false);
  });
});

describe('panel model', () => {
  const canonicalGraph = {
    nodes: [
      { id: 'a.md', label: 'Alpha', group: '', tags: ['x/y'], missing: false },
      { id: 'd/b.md', label: 'Beta', group: 'd', tags: ['x'], missing: false },
      { id: 'missing:m.md', label: 'm', group: '', tags: [], missing: true, path: 'm.md' },
      { id: 'missing:np.md', label: 'no-path', group: '', tags: [], missing: true },
    ],
    edges: [{ source: 'a.md', target: 'd/b.md' }],
  };

  it('routes graph node actions across tag, missing path, missing fallback, open and unknown ids', () => {
    const withMd = (p) => (p.toLowerCase().endsWith('.md') ? p : `${p}.md`);
    assert.deepEqual(lib.graphNodeAction('tag:x/y', canonicalGraph.nodes, withMd), { kind: 'tag', tag: 'x/y' });
    assert.deepEqual(lib.graphNodeAction('missing:m.md', canonicalGraph.nodes, withMd), { kind: 'missing', path: 'm.md' });
    assert.deepEqual(lib.graphNodeAction('missing:np.md', canonicalGraph.nodes, withMd), { kind: 'missing', path: 'no-path.md' });
    assert.deepEqual(lib.graphNodeAction('a.md', canonicalGraph.nodes, withMd), { kind: 'open', path: 'a.md' });
    assert.equal(lib.graphNodeAction('nope.md', canonicalGraph.nodes, withMd), null);
  });

  it('builds quick open candidates excluding placeholders with prefix priority and 30-item cap', () => {
    const qGraph = {
      nodes: [
        { id: 'missing:al.md', label: 'al missing', group: '', tags: [], missing: true, path: 'al.md' },
        { id: 'z/al-late.md', label: 'Late', group: '', tags: [], missing: false },
        { id: 'm.md', label: 'AL pha', group: '', tags: [], missing: false },
        { id: 'a.md', label: 'Alone', group: '', tags: [], missing: false },
      ],
      edges: [],
    };
    assert.deepEqual(lib.listQuickOpenNotes(qGraph, ' AL ').map((n) => n.id), ['m.md', 'a.md', 'z/al-late.md']);

    const manyNodes = Object.freeze(Array.from({ length: 40 }, (_, i) => Object.freeze({
      id: `n${String(i).padStart(2, '0')}.md`,
      label: `N${i}`,
      group: '',
      tags: Object.freeze([]),
      missing: false,
    })));
    const bigGraph = Object.freeze({ nodes: manyNodes, edges: Object.freeze([]) });
    const capped = lib.listQuickOpenNotes(bigGraph, '');
    assert.equal(capped.length, 30);
    assert.equal(manyNodes[0].id, 'n00.md');
    assert.equal(capped[0].id, 'n00.md');
    assert.equal(capped[29].id, 'n29.md');
  });

  it('builds nested tags counting each note once per level', () => {
    const [x] = lib.buildTagTree([{ tags: ['x/y', 'x'] }, { tags: ['x/z'] }]);
    assert.equal(x.count, 2);
    assert.deepEqual(x.children.map((c) => [c.id, c.count]), [['x/y', 1], ['x/z', 1]]);
  });

  it('detects completion context and edits the selection', () => {
    assert.deepEqual(lib.completionAt('见 [[读书', 6), { type: 'wikilink', query: '读书', start: 4 });
    assert.deepEqual(lib.completionAt('a #pro', 6), { type: 'tag', query: 'pro', start: 3 });
    assert.equal(lib.completionAt('# 标题', 4), null);
    assert.equal(lib.completionAt('[[done]] ', 9), null);
    assert.deepEqual(lib.wrapEdit('ab', 0, 2, '**'), { from: 0, to: 2, insert: '**ab**', selectionStart: 2, selectionEnd: 4 });
    assert.equal(lib.wrapEdit('**ab**', 2, 4, '**').insert, 'ab');
  });

  it('resolves links, names and asset paths without leaving the vault', () => {
    const paths = ['a/dup.md', 'b/dup.md', 'one.md'];
    assert.deepEqual(lib.resolveLocal('One', paths), { resolvedPath: 'one.md' });
    assert.equal(lib.resolveLocal('dup', paths).ambiguousCandidates.length, 2);
    assert.equal(lib.linkNameFor('a/dup.md', paths), 'a/dup');
    assert.equal(lib.linkNameFor('one.md', paths), 'one');
    assert.deepEqual(lib.assetCandidates('n/note.md', '../img/a%20b.png'), ['img/a b.png']);
    assert.deepEqual(lib.assetCandidates('note.md', 'https://x/y.png'), []);
    assert.equal(lib.todayPath(new Date(2026, 0, 5)), 'daily/2026-01-05.md');
    assert.equal(lib.countWords('你好 hello world'), 4);
  });
});

describe('host graph and organisation', () => {
  let vault;
  let call;
  let vaultId;
  let dispose;

  before(async () => {
    vault = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-workspace-'));
    await fs.mkdir(path.join(vault, 'd'));
    await fs.writeFile(path.join(vault, 'd/b.md'), '# B\n\n![图](./pic.png) [自己](./b.md) [A](../a.md) `[x](./keep.md)` #x/y\n');
    await fs.writeFile(path.join(vault, 'a.md'), '# A\n\n[[b]] [[b]] [[ghost]] #x\n');
    let value;
    let route;
    const effects = [];
    const ctx = {
      storageDomain: { async open(spec) { value ??= spec.global.initial; return { global: { get: () => value, set: async (v) => { value = v; } }, close: async () => {} }; } },
      tools: { register: () => () => {} },
      get: (key) => (key === 'connection' ? { fetch: { register(r) { route = r; return async () => {}; } } } : undefined),
      inject() {},
      on: () => () => {},
      effect(fn) { effects.push(fn()); },
    };
    hostPlugin.apply(ctx, {});
    dispose = async () => { for (const d of effects) await d(); };
    call = async (action, payload = {}) => {
      const res = await route.fetch(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ contractVersion: 2, action, vaultId, payload }) }));
      return res.json();
    };
    vaultId = (await call('vault.add', { rootPath: vault })).result.id;
  });
  after(async () => {
    await dispose();
    await fs.rm(vault, { recursive: true, force: true });
  });

  it('returns canonical note nodes, placeholders and deduplicated directed edges', async () => {
    const res = await call('graph.get');
    assert.equal(res.ok, true);
    assert.equal(typeof res.revision, 'number');
    assert.deepEqual(res.result.nodes.map((n) => [n.id, n.missing]), [['a.md', false], ['d/b.md', false], ['missing:ghost.md', true]]);
    assert.deepEqual(res.result.nodes[0], { id: 'a.md', label: 'A', group: '', tags: ['x'], missing: false });
    assert.deepEqual(res.result.nodes[2], { id: 'missing:ghost.md', label: 'ghost', group: '', tags: [], missing: true, path: 'ghost.md' });
    assert.deepEqual(res.result.edges, [
      { source: 'a.md', target: 'd/b.md' },
      { source: 'a.md', target: 'missing:ghost.md' },
      { source: 'd/b.md', target: 'a.md' },
    ]);
  });

  it('keeps the revision when nothing changed and picks up external edits', async () => {
    const first = (await call('index.refresh')).revision;
    assert.equal((await call('index.refresh')).revision, first);
    await fs.writeFile(path.join(vault, 'c.md'), '# C\n');
    const second = (await call('index.refresh')).revision;
    assert.equal(second, first + 1);
    assert.ok((await call('graph.get')).result.nodes.some((n) => n.id === 'c.md'));
  });

  it('serialises overlapping rebuilds so a save is not cancelled by a refresh', async () => {
    const { result } = await call('note.read', { path: 'c.md' });
    const responses = await Promise.all([
      call('note.save', { path: 'c.md', content: '# C2\n', expectedVersion: result.version }),
      call('index.refresh'),
      call('index.refresh'),
    ]);
    assert.ok(responses.every((r) => r.ok), JSON.stringify(responses));
  });

  it('creates folders inside the vault only', async () => {
    assert.equal((await call('folder.create', { path: 'new/inner' })).ok, true);
    const tree = (await call('tree.list')).result.tree;
    assert.equal(tree.find((n) => n.path === 'new').children[0].path, 'new/inner');
    for (const bad of ['../out', '/abs', '.foam/x', '.git/x', 'new']) {
      assert.equal((await call('folder.create', { path: bad })).ok, false, bad);
    }
  });

  it('matches child tags when searching a parent tag', async () => {
    const { result } = await call('note.search', { query: '', tags: ['x'] });
    assert.deepEqual(result.map((h) => h.path).sort(), ['a.md', 'd/b.md']);
  });

  it('moves a note, rewrites its own relative links and follows bookmarks', async () => {
    await call('preference.set', { bookmarksByVault: { [vaultId]: ['d/b.md'] } });
    const moved = await call('note.rename', { oldPath: 'd/b.md', newPath: 'new/inner/b.md' });
    assert.equal(moved.ok, true, JSON.stringify(moved));
    assert.deepEqual(moved.result.pendingFiles, []);
    const content = await fs.readFile(path.join(vault, 'new/inner/b.md'), 'utf8');
    assert.match(content, /!\[图\]\(\.\.\/\.\.\/d\/pic\.png\)/);
    assert.match(content, /\[自己\]\(\.\/b\.md\)/);
    assert.match(content, /\[A\]\(\.\.\/\.\.\/a\.md\)/);
    assert.match(content, /`\[x\]\(\.\/keep\.md\)`/);
    assert.deepEqual((await call('vault.list')).result.preferences.bookmarksByVault[vaultId], ['new/inner/b.md']);
    const a = (await call('note.read', { path: 'a.md' })).result;
    assert.ok(a.links.filter((l) => l.target.endsWith('b')).every((l) => l.resolvedPath === 'new/inner/b.md'), JSON.stringify(a.links));
  });

  it('does not overwrite an external edit while rewriting links on rename', async () => {
    await call('index.refresh');
    await fs.appendFile(path.join(vault, 'a.md'), '\n外部新增的一行\n');
    await call('note.rename', { oldPath: 'new/inner/b.md', newPath: 'new/inner/renamed.md' });
    const content = await fs.readFile(path.join(vault, 'a.md'), 'utf8');
    assert.match(content, /外部新增的一行/);
    assert.match(content, /\[\[renamed\]\]/);
  });
});

describe('host graph canonical contract and cache', () => {
  let vault;
  let route;
  let dispose;
  let vaultId;
  let VaultIndex;
  let VaultFs;

  const callWithVersion = async (contractVersion, action, payload = {}) => {
    const res = await route.fetch(new Request('http://localhost/x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion, action, vaultId, payload }),
    }));
    return { status: res.status, body: await res.json() };
  };

  before(async () => {
    vault = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-graph-contract-'));
    await fs.mkdir(path.join(vault, 'dir'));
    await fs.mkdir(path.join(vault, 'other'));
    await fs.writeFile(path.join(vault, 'dir/dup.md'), '# Dup A\n');
    await fs.writeFile(path.join(vault, 'other/dup.md'), '# Dup B\n');
    await fs.writeFile(
      path.join(vault, 'note.md'),
      '# Note\n\n[[dup]] [[ghost]] [[ghost]] [out](../outside.md) [web](https://example.com/a.md) [self](./note.md) ![图](./pic.png) [D](dir/dup.md) `[code](./keep.md)` #tag/child\n',
    );
    let value;
    const effects = [];
    const ctx = {
      storageDomain: { async open(spec) { value ??= spec.global.initial; return { global: { get: () => value, set: async (v) => { value = v; } }, close: async () => {} }; } },
      tools: { register: () => () => {} },
      get: (key) => (key === 'connection' ? { fetch: { register(r) { route = r; return async () => {}; } } } : undefined),
      inject() {},
      on: () => () => {},
      effect(fn) { effects.push(fn()); },
    };
    hostPlugin.apply(ctx, {});
    dispose = async () => { for (const d of effects) await d(); };
    vaultId = (await callWithVersion(2, 'vault.add', { rootPath: vault })).body.result.id;

    const kernelBundle = await build({
      stdin: {
        resolveDir: root,
        loader: 'ts',
        contents: "export { VaultIndex } from './src/host/foam-kernel.ts';\nexport { VaultFs } from './src/host/vault-fs.ts';",
      },
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['foam-core', 'minisearch', 'zod', '@deepseek-ai/*'],
      write: false,
    });
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', kernelBundle.outputFiles[0].text)(requireFromPlugin, mod, mod.exports);
    ({ VaultIndex, VaultFs } = mod.exports);
  });

  after(async () => {
    await dispose();
    await fs.rm(vault, { recursive: true, force: true });
  });

  it('returns canonical fields and filters unsafe, ambiguous, image and external links', async () => {
    const { status, body } = await callWithVersion(2, 'graph.get');
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(typeof body.revision, 'number');
    const { nodes, edges } = body.result;
    assert.deepEqual(nodes.map((n) => n.id), ['dir/dup.md', 'missing:ghost.md', 'note.md', 'other/dup.md']);
    for (const n of nodes) {
      assert.equal('title' in n || 'kind' in n || 'folder' in n || 'createPath' in n, false);
      assert.equal(typeof n.label, 'string');
      assert.equal(typeof n.group, 'string');
      assert.ok(Array.isArray(n.tags));
      assert.equal(typeof n.missing, 'boolean');
      if (!n.missing) assert.equal('path' in n, false);
    }
    assert.deepEqual(nodes.find((n) => n.missing), { id: 'missing:ghost.md', label: 'ghost', group: '', tags: [], missing: true, path: 'ghost.md' });
    assert.deepEqual(nodes.find((n) => n.id === 'note.md').tags, ['tag/child']);
    assert.deepEqual(edges, [
      { source: 'note.md', target: 'dir/dup.md' },
      { source: 'note.md', target: 'missing:ghost.md' },
    ]);
  });

  it('rejects contractVersion 1 over HTTP with INVALID_INPUT and no result', async () => {
    const { status, body } = await callWithVersion(1, 'graph.get');
    assert.equal(status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, 'INVALID_INPUT');
    assert.equal(body.result, undefined);
  });

  it('reuses cached model at same revision and invalidates after index.refresh or rebuild', async () => {
    const r1 = await callWithVersion(2, 'graph.get');
    const r2 = await callWithVersion(2, 'graph.get');
    assert.equal(r1.body.revision, r2.body.revision);
    assert.equal(lib.graphModel.graphModelsEqual(r1.body.result, r2.body.result), true);

    const idx = new VaultIndex('direct-v', new VaultFs({
      rootPath: vault,
      ignoreGlobs: ['.foam/**', '.obsidian/**', '.git/**', 'node_modules/**'],
      maxNoteBytes: 2097152,
    }));
    try {
      await idx.ensureIndexed();
      const m1 = idx.getGraph();
      const m2 = idx.getGraph();
      assert.equal(m1, m2);

      await fs.writeFile(path.join(vault, 'external.md'), '# Ext\n\n[[note]]\n');
      await idx.rebuild();
      const m3 = idx.getGraph();
      assert.notEqual(m3, m1);
      assert.equal(idx.getGraph(), m3);
      assert.ok(m3.nodes.some((n) => n.id === 'external.md' && !n.missing));
      assert.ok(m3.edges.some((e) => e.source === 'external.md' && e.target === 'note.md'));

      const refreshed = await callWithVersion(2, 'index.refresh');
      assert.equal(refreshed.body.ok, true);
      assert.ok(refreshed.body.revision > r1.body.revision);
      const afterGet = await callWithVersion(2, 'graph.get');
      assert.equal(afterGet.body.revision, refreshed.body.revision);
      assert.equal(lib.graphModel.graphModelsEqual(afterGet.body.result, r1.body.result), false);
      assert.ok(afterGet.body.result.nodes.some((n) => n.id === 'external.md'));
    } finally {
      idx.dispose();
    }
  });
});
