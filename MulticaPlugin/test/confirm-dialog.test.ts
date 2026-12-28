import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';

const require = createRequire(import.meta.url);

async function loadComponents() {
  const result = await build({
    stdin: {
      resolveDir: new URL('..', import.meta.url).pathname,
      contents: [
        "export { ConfirmDialog } from './src/client/ui/ConfirmDialog.tsx';",
        "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
      ].join('\n'),
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as any;
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

async function harness(t: TestContext, onConfirm: () => Promise<boolean | void>, extraProps: Record<string, unknown> = {}) {
  const { ConfirmDialog, LocaleProvider, MulticaLocaleRuntime } = await loadComponents();
  const dom = new JSDOM('<html><body><button id="trigger">Archive trigger</button><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('zh-CN');
  document.getElementById('trigger')!.focus();
  const root = createRoot(document.getElementById('root')!);
  let closeCount = 0;
  function Harness() {
    const [open, setOpen] = useState(true);
    return open ? h(LocaleProvider, { runtime }, h(ConfirmDialog, {
      title: '确认归档', onConfirm, onClose: () => { closeCount += 1; setOpen(false); }, ...extraProps,
    }, '即将归档此项目')) : null;
  }
  await act(async () => { root.render(h(Harness)); });
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  return {
    dom,
    get closeCount() { return closeCount; },
    dialog: () => document.querySelector('[role="dialog"]') as HTMLElement | null,
    confirm: () => document.querySelector('.multica-modal-footer button:last-child') as HTMLButtonElement,
    cancel: () => document.querySelector('.multica-modal-footer button:first-child') as HTMLButtonElement,
  };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

test('ConfirmDialog rejects or false stays open, releases busy, shows localized error and cancels initially focused', async (t) => {
  const gate = deferred<void>();
  let calls = 0;
  const view = await harness(t, async () => { calls += 1; return gate.promise; });
  assert.equal(document.activeElement, view.cancel(), 'initial focus is cancel button');
  await act(async () => { view.confirm().click(); view.confirm().click(); });
  assert.equal(calls, 1, 'synchronous pending guard blocks double submit');
  assert.equal(view.dialog()?.getAttribute('data-busy'), 'true');
  await act(async () => { document.dispatchEvent(new view.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  await act(async () => { document.querySelector('.multica-modal-backdrop')!.dispatchEvent(new view.dom.window.MouseEvent('mousedown', { bubbles: true })); });
  assert.equal(view.closeCount, 0, 'Escape and backdrop cannot close while pending');

  await act(async () => { gate.reject(new Error('fixture archive failed')); await tick(); });
  assert.ok(view.dialog(), 'dialog remains open after rejection');
  assert.equal(view.dialog()?.getAttribute('data-busy'), null);
  assert.ok(view.dialog()?.querySelector('[role="alert"]')?.textContent?.includes('fixture archive failed'));
  assert.equal(view.closeCount, 0);

});

test('ConfirmDialog resolve(false) stays open and explicit cancel closes', async (t) => {
  let falseCalls = 0;
  const view = await harness(t, async () => { falseCalls += 1; return false; });
  await act(async () => { view.confirm().click(); await tick(); });
  assert.equal(falseCalls, 1);
  assert.ok(view.dialog(), 'resolve(false) stays open');
  await act(async () => { view.cancel().click(); });
  assert.equal(view.dialog(), null);
  assert.equal(view.closeCount, 1);
});

test('ConfirmDialog closes only after success and restores focus to the trigger', async (t) => {
  const view = await harness(t, async () => undefined);
  await act(async () => { view.confirm().click(); await tick(); });
  assert.equal(view.dialog(), null);
  assert.equal(view.closeCount, 1);
  assert.equal(document.activeElement?.id, 'trigger');
});
