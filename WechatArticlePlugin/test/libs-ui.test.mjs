// libs/ 没有自己的 node_modules：借本插件的 esbuild / jsdom / react 做单测。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import * as csstree from 'css-tree';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const pluginRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const libs = path.join(pluginRoot, '../libs');
const require = createRequire(path.join(pluginRoot, 'package.json'));

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
for (const key of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'KeyboardEvent', 'MouseEvent', 'Event']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const h = React.createElement;
let lib;

before(async () => {
  const result = await build({
    stdin: {
      resolveDir: libs,
      contents: [
        "export * from './ui/focus.ts';",
        "export * from './ui/dialog.tsx';",
        "export * from './ui/popover.tsx';",
        "export * from './ui/controls.tsx';",
        "export * from './ui/style.ts';",
        "export * from './client/api.ts';",
      ].join('\n'),
      loader: 'ts',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    external: ['react', 'react-dom', 'react/jsx-runtime'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  lib = module.exports;
});
after(() => dom.window.close());

async function mount(element) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => root.render(element));
  return { host, rerender: (next) => act(async () => root.render(next)), unmount: async () => { await act(async () => root.unmount()); host.remove(); } };
}
const press = (key, init = {}) => act(async () => {
  document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
});

function Dialog({ id, onClose, manualTab = true, busy = false, keepOpenOnEscape, children }) {
  const { ref } = lib.useDialogFocus({ onClose, manualTab, busy, keepOpenOnEscape });
  return h('div', { ref, id, role: 'dialog', tabIndex: -1 }, h('button', { id: `${id}-a` }, 'a'), h('button', { id: `${id}-b` }, 'b'), children);
}

describe('libs/ui dialog focus', () => {
  it('moves focus in, cycles Tab and returns focus to the trigger', async () => {
    const trigger = document.body.appendChild(document.createElement('button'));
    trigger.focus();
    const view = await mount(h(Dialog, { id: 'd', onClose: () => {} }));
    assert.equal(document.activeElement.id, 'd-a');
    await press('Tab');
    assert.equal(document.activeElement.id, 'd-b');
    await press('Tab');
    assert.equal(document.activeElement.id, 'd-a');
    await press('Tab', { shiftKey: true });
    assert.equal(document.activeElement.id, 'd-b');
    await view.unmount();
    assert.equal(document.activeElement, trigger);
    trigger.remove();
  });

  it('wraps only at the edges when manualTab is off', async () => {
    const view = await mount(h(Dialog, { id: 'w', onClose: () => {}, manualTab: false }));
    await press('Tab');
    assert.equal(document.activeElement.id, 'w-a', '中间位置交给浏览器');
    document.getElementById('w-b').focus();
    await press('Tab');
    assert.equal(document.activeElement.id, 'w-a');
    await view.unmount();
  });

  it('closes only the topmost dialog on Escape', async () => {
    const closed = [];
    const outer = await mount(h(Dialog, { id: 'outer', onClose: () => closed.push('outer') }));
    const inner = await mount(h(Dialog, { id: 'inner', onClose: () => closed.push('inner') }));
    await press('Escape');
    assert.deepEqual(closed, ['inner']);
    await inner.unmount();
    await press('Escape');
    assert.deepEqual(closed, ['inner', 'outer']);
    await outer.unmount();
  });

  it('stays open during IME composition, while busy, and when an inner popup owns Escape', async () => {
    let count = 0;
    const onClose = () => { count += 1; };
    const view = await mount(h(Dialog, { id: 'k', onClose }));
    await press('Escape', { isComposing: true });
    await view.rerender(h(Dialog, { id: 'k', onClose, busy: true }));
    await press('Escape');
    await view.rerender(h(Dialog, { id: 'k', onClose, keepOpenOnEscape: () => true }));
    await press('Escape');
    assert.equal(count, 0);
    await view.rerender(h(Dialog, { id: 'k', onClose }));
    await press('Escape');
    assert.equal(count, 1);
    await view.unmount();
  });
});

describe('libs/ui dialogs and controls', () => {
  it('resolves prompt with the trimmed value and null on Escape, confirm focuses cancel', async () => {
    let dialogs;
    function Host() {
      dialogs = lib.useDialogs();
      return dialogs.element;
    }
    const view = await mount(h(Host));
    let answer;
    await act(async () => { answer = dialogs.prompt({ title: '重命名', label: '路径', defaultValue: ' a.md ' }); });
    assert.equal(document.activeElement.tagName, 'INPUT');
    await act(async () => { document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
    assert.equal(await answer, 'a.md');

    await act(async () => { answer = dialogs.prompt({ title: '新建', label: '路径' }); });
    await press('Escape');
    assert.equal(await answer, null);

    await act(async () => { answer = dialogs.confirm({ title: '删除', tone: 'danger' }); });
    assert.equal(document.activeElement.textContent, '取消');
    await press('Escape');
    assert.equal(await answer, false);
    assert.equal(document.querySelector('[role="dialog"]'), null);
    await view.unmount();
  });

  it('renders the caller class prefix so existing styles keep applying', async () => {
    const view = await mount(h('div', null,
      h(lib.Button, { classPrefix: 'multica', variant: 'primary', busy: true }, 'x'),
      h(lib.Notice, { classPrefix: 'multica', tone: 'error' }, 'y')));
    assert.equal(view.host.querySelector('button').className, 'multica-btn multica-btn-primary multica-btn-md');
    assert.ok(view.host.querySelector('.multica-btn-spinner'));
    assert.ok(view.host.querySelector('.multica-notice.multica-banner-error[role="alert"]'));
    await view.unmount();
  });
});

describe('libs/client api', () => {
  it('maps envelopes, host errors and a missing route', async () => {
    const call = lib.createApiClient({ path: '/api/x', contractVersion: 1 });
    const reply = (status, body) => { globalThis.fetch = async () => new Response(body, { status }); };
    const realFetch = globalThis.fetch;
    try {
      reply(200, JSON.stringify({ ok: true, result: 7, revision: 2 }));
      assert.deepEqual(await call('a'), { result: 7, revision: 2, vaultId: undefined });
      reply(409, JSON.stringify({ ok: false, error: { code: 'STALE_VERSION', message: 'm', details: { v: 1 } } }));
      await assert.rejects(() => call('a'), (e) => e.code === 'STALE_VERSION' && e.details.v === 1);
      reply(404, 'not found');
      await assert.rejects(() => call('a'), /插件服务未启动（HTTP 404）/);
      reply(500, 'oops');
      await assert.rejects(() => call('a'), /HTTP 500/);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('libs/ui shared stylesheet isolation', () => {
  it('keeps every rule inside the plugin scope and namespaces keyframes', () => {
    for (const file of ['tokens.css', 'components.css']) {
      const css = readFileSync(path.join(libs, 'ui', file), 'utf8');
      const ast = csstree.parse(css);
      ast.children.forEach((node) => {
        if (node.type === 'Comment') return;
        if (node.type === 'Atrule') {
          assert.equal(node.name, 'keyframes', `${file}: 顶层只允许作用域块与 keyframes`);
          assert.match(csstree.generate(node.prelude), /__SCOPE__/);
          return;
        }
        assert.equal(node.type, 'Rule', file);
        assert.equal(csstree.generate(node.prelude), ':where([data-dshx="__SCOPE__"])', file);
      });
    }
    const scoped = lib.scopeCss(readFileSync(path.join(libs, 'ui/components.css'), 'utf8'), 'a-plugin');
    assert.equal(scoped.includes('__SCOPE__'), false);
  });

  it('removes an injected style only after its last owner releases it', () => {
    const first = lib.installStyle({ id: 's', plugin: 'p', css: 'a{}' });
    const second = lib.installStyle({ id: 's', plugin: 'p', css: 'b{}' });
    first();
    assert.equal(document.getElementById('s').textContent, 'b{}');
    second();
    assert.equal(document.getElementById('s'), null);
  });
});

describe('libs/ui popover', () => {
  const anchor = { top: 100, bottom: 130, left: 40, right: 70 };
  const base = { anchor, width: 200, height: 240, viewportWidth: 800, viewportHeight: 600, align: 'start' };

  it('opens below when it fits, flips above near the bottom and clamps to the window edges', () => {
    const below = lib.computePopoverPosition(base);
    assert.equal(below.placement, 'below');
    assert.equal(below.top, 136);
    assert.equal(below.left, 40);

    const above = lib.computePopoverPosition({ ...base, anchor: { top: 540, bottom: 570, left: 40, right: 70 } });
    assert.equal(above.placement, 'above');
    assert.equal(above.top, 540 - 6 - 240);

    const right = lib.computePopoverPosition({ ...base, anchor: { top: 100, bottom: 130, left: 760, right: 790 } });
    assert.equal(right.left, 800 - 200 - 8);
    const left = lib.computePopoverPosition({ ...base, align: 'end' });
    assert.equal(left.left, 8, 'end alignment never leaves the window');

    const tall = lib.computePopoverPosition({ ...base, height: 2000 });
    assert.equal(tall.maxHeight, 600 - 130 - 6 - 8, 'height is limited to the available space');
  });

  it('portals to body with the scope, stays open on inner clicks, moves with arrows and returns focus on Escape', async () => {
    const view = await mount(h('div', { style: { overflow: 'hidden' } }, h(lib.Popover, { label: '操作', role: 'menu', trigger: '⋯' },
      () => [h('button', { key: 'a', role: 'menuitem' }, '甲'), h('button', { key: 'b', role: 'menuitem' }, '乙'), h('button', { key: 'c', role: 'menuitem', disabled: true }, '丙')])));
    const trigger = view.host.querySelector('button[aria-label="操作"]');
    const click = (el) => act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
    await click(trigger);
    const menu = document.querySelector('[role="menu"]');
    assert.ok(menu, 'menu opened');
    assert.equal(view.host.contains(menu), false, 'menu is portaled out of the clipping container');
    assert.equal(menu.style.position, 'fixed');
    assert.equal(document.activeElement.textContent, '甲');

    await press('ArrowDown');
    assert.equal(document.activeElement.textContent, '乙');
    await press('ArrowDown');
    assert.equal(document.activeElement.textContent, '甲', 'disabled items are skipped and focus wraps');
    await press('End');
    assert.equal(document.activeElement.textContent, '乙');

    await act(async () => { menu.dispatchEvent(new window.Event('pointerdown', { bubbles: true })); });
    assert.ok(document.querySelector('[role="menu"]'), 'pointerdown inside the portal does not close it');

    await press('Escape');
    assert.equal(document.querySelector('[role="menu"]'), null);
    assert.equal(document.activeElement, trigger);

    await click(trigger);
    await act(async () => { document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true })); });
    assert.equal(document.querySelector('[role="menu"]'), null, 'outside pointerdown closes');
    await view.unmount();
  });
});
