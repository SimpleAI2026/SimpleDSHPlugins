import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

const require = createRequire(import.meta.url);

async function loadComponents() {
  const result = await build({
    stdin: {
      resolveDir: new URL('..', import.meta.url).pathname,
      contents: [
        "export { Popover, computePopoverPosition } from './src/client/ui/Popover.tsx';",
        "export { Modal } from './src/client/ui/Modal.tsx';",
        "export { UiIcon } from './src/client/ui/Icons.tsx';",
        "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
      ].join('\n'),
    },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as any;
}

test('computePopoverPosition clamps to viewport and flips upward near the bottom', async () => {
  const { computePopoverPosition } = await loadComponents();
  const position = computePopoverPosition({
    anchorRect: { top: 500, bottom: 530, left: 300, right: 420, width: 120 },
    viewportWidth: 375,
    viewportHeight: 800,
    preferredWidth: 360,
    maxHeight: 360,
    offset: 6,
    measuredWidth: 360,
    measuredHeight: 320,
  });
  assert.equal(position.placement, 'top-start');
  assert.equal(position.top, 174);
  assert.equal(position.left, 8);
  assert.equal(position.width, 359);

  const narrow = computePopoverPosition({
    anchorRect: { top: 40, bottom: 70, left: 340, right: 370, width: 30 },
    viewportWidth: 375,
    viewportHeight: 800,
    preferredWidth: 80,
    maxHeight: 200,
  });
  assert.ok(narrow.left >= 8 && narrow.left + narrow.width <= 375 - 8);
});

test('Popover owns menu keyboard/Escape/outside-close without closing Modal and keeps inline style minimal', async (t) => {
  const { Popover, Modal, UiIcon, LocaleProvider, MulticaLocaleRuntime } = await loadComponents();
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, PointerEvent: dom.window.Event, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('en');
  let documentEscapes = 0;
  const onDocKey = (event: KeyboardEvent) => { if (event.key === 'Escape') documentEscapes += 1; };
  document.addEventListener('keydown', onDocKey);
  let modalCloses = 0;
  let closeReasons: string[] = [];

  function MenuHarness() {
    const triggerRef = useRef<HTMLButtonElement>(null);
    const firstRef = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return h(Modal, { title: 'Menu modal', onClose: () => { modalCloses += 1; }, closeLabel: 'Close' },
      h('button', { ref: triggerRef, id: 'menu-trigger', type: 'button', onClick: () => setOpen((value) => !value) }, 'Menu'),
      open ? h(Popover, { anchorRef: triggerRef, role: 'menu', ariaLabel: 'Actions', initialFocusRef: firstRef, onClose: (reason: string) => { closeReasons.push(reason); setOpen(false); } },
        h('button', { ref: firstRef, type: 'button', role: 'menuitem', id: 'item-1' }, 'One'),
        h('button', { type: 'button', role: 'menuitem', id: 'item-2' }, 'Two'),
        h('button', { type: 'button', role: 'menuitem', id: 'item-3' }, 'Three')) : null);
  }

  const root = createRoot(document.getElementById('root')!);
  await act(async () => { root.render(h(LocaleProvider, { runtime }, h(MenuHarness))); });
  const key = async (id: string, value: string) => {
    await act(async () => { document.getElementById(id)!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })); });
  };
  try {
    await act(async () => { document.getElementById('menu-trigger')!.click(); });
    assert.equal(document.activeElement?.id, 'item-1', 'initial menu focus');
    await key('item-1', 'ArrowDown');
    assert.equal(document.activeElement?.id, 'item-2');
    await key('item-2', 'ArrowDown');
    assert.equal(document.activeElement?.id, 'item-3');
    await key('item-3', 'ArrowDown');
    assert.equal(document.activeElement?.id, 'item-1', 'menu wraps');
    await key('item-1', 'End');
    assert.equal(document.activeElement?.id, 'item-3');
    await key('item-3', 'Home');
    assert.equal(document.activeElement?.id, 'item-1');

    const popover = document.querySelector('.multica-popover') as HTMLDivElement;
    assert.equal(popover.style.position, '');
    assert.equal(popover.style.zIndex, '');

    await key('item-1', 'Escape');
    assert.equal(document.querySelector('.multica-popover'), null);
    assert.equal(document.activeElement?.id, 'menu-trigger');
    assert.deepEqual(closeReasons, ['escape']);
    assert.equal(modalCloses, 0);
    assert.equal(documentEscapes, 0);

    await act(async () => { document.getElementById('menu-trigger')!.click(); });
    await act(async () => { document.body.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })); });
    assert.equal(document.querySelector('.multica-popover'), null);
    assert.equal(closeReasons.at(-1), 'outside');
    assert.equal(modalCloses, 0);

    const { readFileSync } = await import('node:fs');
    const iconsSource = readFileSync(new URL('../src/client/ui/Icons.tsx', import.meta.url), 'utf8');
    assert.ok(iconsSource.includes('m5 7.5 5 5 5-5'));
    assert.ok(UiIcon);
  } finally {
    document.removeEventListener('keydown', onDocKey);
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  }
});
