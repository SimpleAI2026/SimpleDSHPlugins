import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(new URL('..', import.meta.url).pathname);

test('Modal Tab cycle includes shadow DOM and slotted controls and never escapes', async (t) => {
  const built = await build({
    stdin: { resolveDir: rootDir, contents: "export { Modal } from './src/client/ui/Modal.tsx'; export { focusableIn, deepActiveElement } from '../libs/ui/focus.ts';" },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom'],
  });
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', built.outputFiles[0]!.text)(require, module, module.exports);
  const { Modal, focusableIn, deepActiveElement } = module.exports;

  const dom = new JSDOM('<html><body><button id="outside">outside</button><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const window = dom.window;
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window, document: window.document, navigator: window.navigator, MutationObserver: window.MutationObserver, HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  window.customElements.define('shadow-widget', class extends window.HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = '<div><slot name="actions"></slot><button id="inner">inner</button></div><details><summary id="summary">more</summary></details><textarea id="field"></textarea><div hidden><button id="hidden">no</button></div>';
    }
  });
  const root = createRoot(window.document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    window.close();
  });
  await act(async () => {
    root.render(h(Modal, { title: 'Chat', closeLabel: 'close', onClose() {}, children: h('shadow-widget', null, h('button', { slot: 'actions', id: 'slotted' }, 'slotted'), h('button', { id: 'unslotted' }, 'never rendered')) }));
  });

  const dialog = window.document.querySelector('[role="dialog"]')!;
  const names = (focusableIn(dialog) as HTMLElement[]).map((item) => item.id || item.getAttribute('aria-label'));
  assert.deepEqual(names, ['close', 'slotted', 'inner', 'summary', 'field']);

  const shadow = window.document.querySelector('shadow-widget')!.shadowRoot!;
  const tab = async (shiftKey = false) => {
    const event = new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, composed: true, cancelable: true });
    await act(async () => { deepActiveElement(window.document)!.dispatchEvent(event); });
    return event.defaultPrevented;
  };
  // 末尾控件在影子树内：Tab 回到弹窗第一个控件。
  shadow.querySelector<HTMLElement>('#field')!.focus();
  assert.equal(await tab(), true);
  assert.equal((deepActiveElement(window.document) as HTMLElement).getAttribute('aria-label'), 'close');
  assert.equal(await tab(true), true);
  assert.equal(shadow.activeElement?.id, 'field');
  // 影子树中间控件按渲染顺序移到下一个，而不是被当作"不在弹窗内"拉回首尾。
  shadow.querySelector<HTMLElement>('#inner')!.focus();
  await tab();
  assert.equal((deepActiveElement(window.document) as HTMLElement).id, 'summary');
});
