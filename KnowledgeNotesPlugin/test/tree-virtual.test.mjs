import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const repoRoot = path.resolve(root, '..');
const require = createRequire(path.join(root, 'package.json'));

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Node', 'Element', 'MutationObserver', 'DOMParser', 'XMLSerializer', 'localStorage', 'Storage']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
Object.defineProperty(globalThis, 'getComputedStyle', { value: (el) => dom.window.getComputedStyle(el), configurable: true });
Object.defineProperty(globalThis, 'requestAnimationFrame', { value: dom.window.requestAnimationFrame.bind(dom.window), configurable: true });
Object.defineProperty(globalThis, 'cancelAnimationFrame', { value: dom.window.cancelAnimationFrame.bind(dom.window), configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;

let lib;
const activeUnmounts = new Set();

before(async () => {
  const res = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export { Tree } from '../libs/ui/tree.tsx';",
        "export { SidebarContent } from './src/client/Sidebar.tsx';",
      ].join('\n'),
    },
    bundle: true, format: 'cjs', platform: 'node', jsx: 'automatic', write: false,
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', res.outputFiles[0].text)(require, mod, mod.exports);
  lib = mod.exports;
});

afterEach(async () => {
  for (const u of [...activeUnmounts]) await u();
  activeUnmounts.clear();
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

const flush = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

function makeFlatItems(n) {
  return Array.from({ length: n }, (_, i) => ({ id: `row-${i}`, label: `item-${i}` }));
}

describe('Tree virtualization (7.1)', () => {
  it('10k rows render only bounded window, scroll updates slice with contiguous positions', async () => {
    const items = makeFlatItems(10000);
    const m = await mount(h(lib.Tree, {
      items, label: '大目录', expanded: new Set(), onToggle: () => {}, onSelect: () => {}, viewportHeight: 300,
    }));
    try {
      const rows0 = m.host.querySelectorAll('[role="treeitem"]');
      assert.ok(rows0.length > 5 && rows0.length <= 100, `expected bounded row count, got ${rows0.length}`);
      assert.equal(rows0[0].getAttribute('aria-setsize'), '10000');
      assert.equal(rows0[0].getAttribute('aria-posinset'), '1');

      const root = m.host.querySelector('[role="tree"]');
      await act(async () => {
        root.scrollTop = 29 * 5000;
        root.dispatchEvent(new window.Event('scroll'));
      });
      await flush(50);
      const after = [...m.host.querySelectorAll('[role="treeitem"]')];
      const posIns = after.map((r) => Number(r.getAttribute('aria-posinset')));
      assert.ok(posIns.some((p) => Math.abs(p - 5001) < 40), `expected window around row 5000, got range ${Math.min(...posIns)}..${Math.max(...posIns)}`);
      for (let i = 1; i < posIns.length; i++) assert.equal(posIns[i], posIns[i - 1] + 1, 'rendered posinset contiguous');
      assert.ok(!after.some((r) => r.textContent?.includes('item-0')));
    } finally {
      await m.unmount();
    }
  });

  it('ArrowDown crossing window boundary scrolls target into view and focuses it', async () => {
    const items = makeFlatItems(1000);
    const m = await mount(h(lib.Tree, {
      items, label: '键盘树', expanded: new Set(), onToggle: () => {}, onSelect: () => {}, viewportHeight: 200,
    }));
    try {
      const root = m.host.querySelector('[role="tree"]');
      const first = m.host.querySelector('[role="treeitem"]');
      await act(async () => { first.focus(); });
      for (let i = 0; i < 40; i++) {
        const active = document.activeElement;
        assert.ok(active && active.getAttribute('role') === 'treeitem');
        await act(async () => {
          active.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        });
      }
      await flush(30);
      const activeAfter = document.activeElement;
      assert.equal(activeAfter.getAttribute('role'), 'treeitem');
      assert.equal(activeAfter.textContent.trim(), 'item-40');
      assert.ok(root.scrollTop > 0, `scrollTop should advance, got ${root.scrollTop}`);
    } finally {
      await m.unmount();
    }
  });

  it('preserves ArrowLeft/Right, Enter/Space branch/leaf and disabled semantics, and falls back to full DOM when viewportHeight=0', async () => {
    const items = [
      { id: 'f', label: 'Folder', children: [{ id: 'c1', label: 'Child1' }, { id: 'c2', label: 'Child2', disabled: true }] },
      { id: 'leaf', label: 'Leaf' },
    ];
    const toggled = [];
    const selected = [];
    const m = await mount(h(lib.Tree, {
      items, label: '小树', expanded: new Set(), onToggle: (id) => toggled.push(id), onSelect: (it) => selected.push(it.id),
    }));
    try {
      let rows = m.host.querySelectorAll('[role="treeitem"]');
      assert.equal(rows.length, 2);
      // ArrowRight on collapsed branch toggles
      await act(async () => { rows[0].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })); });
      assert.deepEqual(toggled, ['f']);
      // Expand via rerender
      await m.rerender(h(lib.Tree, {
        items, label: '小树', expanded: new Set(['f']), onToggle: (id) => toggled.push(id), onSelect: (it) => selected.push(it.id),
      }));
      rows = m.host.querySelectorAll('[role="treeitem"]');
      assert.equal(rows.length, 4);
      // Enter on leaf selects; disabled child Enter ignored
      await act(async () => { rows[1].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
      assert.deepEqual(selected, ['c1']);
      await act(async () => { rows[2].dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
      assert.deepEqual(selected, ['c1'], 'disabled item must not select');
      // ArrowLeft from open child c1 moves to parent f
      await act(async () => { rows[1].focus(); });
      await act(async () => { document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })); });
      assert.equal(document.activeElement.getAttribute('data-id') ?? document.activeElement.textContent.includes('Folder'), true);

      // Fallback full DOM with 300 items and no viewportHeight in jsdom (clientHeight=0)
      const bigFlat = makeFlatItems(300);
      const m2 = await mount(h(lib.Tree, { items: bigFlat, label: '回退树', expanded: new Set(), onToggle: () => {}, onSelect: () => {} }));
      assert.equal(m2.host.querySelectorAll('[role="treeitem"]').length, 300);
      await m2.unmount();
    } finally {
      await m.unmount();
    }
  });
});

describe('Sidebar Files memoization and debounced expanded persistence (7.2)', () => {
  const makeTree = () => [
    { name: 'FolderA', path: 'FolderA', kind: 'folder', children: [{ name: 'a.md', path: 'FolderA/a.md', kind: 'note' }] },
    { name: 'FolderB', path: 'FolderB', kind: 'folder', children: [{ name: 'b.md', path: 'FolderB/b.md', kind: 'note' }] },
  ];

  const fakeNotes = (tree) => ({
    vaultId: 'vault-1',
    note: null,
    data: { tree, graph: { nodes: [], edges: [] }, overview: null, trash: [], tagTree: null },
    bookmarks: [],
    setBookmarks: async () => {},
  });

  it('expands immediately without synchronous localStorage writes and persists debounced value under kb.expanded', async () => {
    const proto = window.Storage.prototype;
    const origSet = proto.setItem;
    let writes = [];
    proto.setItem = function (k, v) { if (k === 'kb.expanded') writes.push(v); return origSet.call(this, k, v); };
    try {
      const tree = makeTree();
      const m = await mount(h(lib.SidebarContent, {
        notes: fakeNotes(tree), tab: 'files', searchQuery: '', onSearchQuery: () => {}, searchTag: '', onSearchTag: () => {},
        onOpen: () => {}, onNewNote: () => {}, onNewFolder: () => {}, onMove: () => {}, onRestore: () => {}, onError: () => {}, isBusy: () => false,
      }));
      try {
        assert.equal(writes.length, 0, 'no localStorage writes on mount');
        const twisty = m.host.querySelector('.dshx-tree-twisty');
        await act(async () => { twisty.click(); });
        const branchRow = m.host.querySelectorAll('[role="treeitem"]')[0];
        assert.equal(branchRow.getAttribute('aria-expanded'), 'true', 'expand updates aria-expanded immediately');
        assert.equal(writes.length, 0, 'no synchronous localStorage write during click render');
        await flush(220);
        assert.equal(writes.length, 1, `expected 1 debounced write, got ${writes.length}`);
        const parsed = JSON.parse(writes[0]);
        assert.ok(parsed['vault-1'].includes('FolderA'));

        // Unmount & remount restores expanded state from localStorage
        await m.unmount();
        const m2 = await mount(h(lib.SidebarContent, {
          notes: fakeNotes(tree), tab: 'files', searchQuery: '', onSearchQuery: () => {}, searchTag: '', onSearchTag: () => {},
          onOpen: () => {}, onNewNote: () => {}, onNewFolder: () => {}, onMove: () => {}, onRestore: () => {}, onError: () => {}, isBusy: () => false,
        }));
        assert.equal(m2.host.querySelectorAll('[role="treeitem"]')[0].getAttribute('aria-expanded'), 'true', 'restored expanded state after remount');
        await m2.unmount();
      } finally {
        await m.unmount();
      }
    } finally {
      proto.setItem = origSet;
    }
  });

  it('localStorage throwing on write does not break tree interaction, and expand-all works', async () => {
    const proto = window.Storage.prototype;
    const origSet = proto.setItem;
    proto.setItem = function (k) { if (k === 'kb.expanded') throw new Error('quota exceeded'); return origSet.apply(this, arguments); };
    try {
      const tree = makeTree();
      const m = await mount(h(lib.SidebarContent, {
        notes: fakeNotes(tree), tab: 'files', searchQuery: '', onSearchQuery: () => {}, searchTag: '', onSearchTag: () => {},
        onOpen: () => {}, onNewNote: () => {}, onNewFolder: () => {}, onMove: () => {}, onRestore: () => {}, onError: () => {}, isBusy: () => false,
      }));
      try {
        const expandAllBtn = m.host.querySelector('button[aria-label="全部展开或折叠"]');
        await act(async () => { expandAllBtn.click(); });
        await flush(200);
        const rows = m.host.querySelectorAll('[role="treeitem"]');
        assert.equal(rows.length, 4, 'expand-all shows children despite localStorage failure');
      } finally {
        await m.unmount();
      }
    } finally {
      proto.setItem = origSet;
    }
  });
});
