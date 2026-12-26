import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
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
        "export { Button } from './src/client/ui/Button.tsx';",
        "export { Select } from './src/client/ui/Select.tsx';",
        "export { Badge } from './src/client/ui/Badge.tsx';",
        "export { Notice } from './src/client/ui/Notice.tsx';",
        "export { EmptyState } from './src/client/ui/EmptyState.tsx';",
        "export { Modal } from './src/client/ui/Modal.tsx';",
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
  return module.exports as unknown as {
    Button: React.ComponentType<Record<string, unknown>>;
    Select: React.ComponentType<Record<string, unknown>>;
    Badge: React.ComponentType<Record<string, unknown>>;
    Notice: React.ComponentType<Record<string, unknown>>;
    EmptyState: React.ComponentType<Record<string, unknown>>;
    Modal: React.ComponentType<Record<string, unknown>>;
    LocaleProvider: React.ComponentType<Record<string, unknown>>;
    MulticaLocaleRuntime: new () => any;
  };
}

test('shared UI primitives cover busy, error, dismiss, selection and modal focus contracts', async (t) => {
  const components = await loadComponents();
  const { Button, Select, Badge, Notice, EmptyState, Modal } = components;
  const dom = new JSDOM('<!doctype html><html><body><button id="trigger">Trigger</button><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root')!);
  let dismissed = 0;
  let selected = '';
  let closed = 0;
  function Harness() {
    const [open, setOpen] = useState(true);
    return h(React.Fragment, null,
      h(Button, { variant: 'primary', busy: true, onClick: () => { selected = 'busy-clicked'; } }, 'Saving'),
      h(Select, { label: 'Model', value: 'm1', onChange: (event: any) => { selected = event.target.value; }, options: [{ value: 'm1', label: 'Model 1' }, { value: 'm2', label: 'Model 2' }] }),
      h(Badge, { tone: 'success' }, 'Online'),
      h(Notice, { tone: 'error', title: 'Could not save', onDismiss: () => { dismissed += 1; }, dismissLabel: 'Dismiss error' }, 'Retry available'),
      h(EmptyState, { title: 'No tasks', description: 'Create a task to start.', action: h(Button, null, 'New task') }),
      open ? h(Modal, { title: 'Confirm', onClose: () => { closed += 1; setOpen(false); }, closeLabel: 'Close dialog' }, h(Button, { onClick: () => setOpen(false) }, 'Inside')) : null,
    );
  }
  await act(async () => { root.render(h(Harness)); });
  const busyButton = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Saving')) as HTMLButtonElement;
  assert.equal(busyButton.disabled, true);
  assert.equal(busyButton.getAttribute('aria-busy'), 'true');
  busyButton.click();
  assert.equal(selected, '');
  const select = document.querySelector('select')!;
  assert.ok(select.getAttribute('aria-label') === 'Model' || document.querySelector('label')?.textContent?.includes('Model'));
  assert.match(document.body.textContent ?? '', /Online/);
  assert.match(document.body.textContent ?? '', /Could not save/);
  assert.match(document.body.textContent ?? '', /No tasks/);
  const dismiss = document.querySelector('[aria-label="Dismiss error"]') as HTMLButtonElement;
  await act(async () => { dismiss.click(); });
  assert.equal(dismissed, 1);
  const dialog = document.querySelector('[role="dialog"]')!;
  assert.ok(dialog.contains(document.activeElement), 'dialog receives focus');
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); });
  assert.ok(dialog.contains(document.activeElement), 'Tab stays in dialog');
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(closed, 1);
  await act(async () => { root.unmount(); });
  t.after(() => {
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  });
});

test('Select links errors and Modal blocks busy close while only the top dialog handles Escape', async (t) => {
  const { Button, Modal, Select } = await loadComponents();
  const dom = new JSDOM('<!doctype html><html><body><button id="trigger">Open</button><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root')!);
  let outerClose = 0;
  let innerClose = 0;
  let thirdClose = 0;
  let setBusy!: (value: boolean) => void;
  let setInner!: (value: boolean) => void;
  let setThird!: (value: boolean) => void;
  function Harness() {
    const [outer, setOuter] = useState(true);
    const [busy, updateBusy] = useState(true);
    const [inner, updateInner] = useState(false);
    const [third, updateThird] = useState(false);
    setBusy = updateBusy;
    setInner = updateInner;
    setThird = updateThird;
    return h(React.Fragment, null,
      h(Select, { label: 'Model', density: 'compact', error: 'Choose a model', value: '', options: [], readOnly: true }),
      outer ? h(Modal, {
        title: 'Outer', busy, onClose: () => { outerClose += 1; setOuter(false); }, closeLabel: 'Close outer',
        footer: h(Button, { id: 'outer-footer' }, 'Save'),
      }, h(React.Fragment, null,
        h(Button, { id: 'hidden-first', hidden: true }, 'Hidden'),
        h(Button, { id: 'aria-hidden-first', 'aria-hidden': true }, 'Aria hidden'),
        h(Button, { id: 'disabled-first', disabled: true }, 'Disabled'),
        h(Button, { id: 'open-inner', onClick: () => updateInner(true) }, 'Open inner'),
        h(Button, { id: 'popover-search', onKeyDown: (event: any) => { if (event.key === 'Escape') event.preventDefault(); } }, 'Popover search'),
      )) : null,
      inner ? h(Modal, { title: 'Inner', onClose: () => { innerClose += 1; updateInner(false); }, closeLabel: 'Close inner' }, h(Button, { id: 'open-third', onClick: () => updateThird(true) }, 'Open third')) : null,
      third ? h(Modal, { title: 'Third', onClose: () => { thirdClose += 1; updateThird(false); }, closeLabel: 'Close third' }, h(Button, null, 'Third action')) : null,
    );
  }
  document.getElementById('trigger')!.focus();
  await act(async () => { root.render(h(Harness)); });
  assert.equal(document.activeElement?.id, 'open-inner', 'initial focus starts in the body and skips hidden or disabled controls');
  const select = document.querySelector('select')!;
  assert.match(select.className, /multica-select-compact/);
  const error = document.querySelector('.multica-field-error')!;
  assert.equal(select.getAttribute('aria-describedby'), error.id);
  assert.equal(select.getAttribute('aria-invalid'), 'true');
  assert.ok(document.querySelector('.multica-modal-footer #outer-footer'));
  const outerDialog = document.querySelector('[role="dialog"]')!;
  assert.equal(outerDialog.getAttribute('aria-busy'), 'true');
  assert.equal((document.querySelector('[aria-label="Close outer"]') as HTMLButtonElement).disabled, true);
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(outerClose, 0);
  await act(async () => { document.querySelector('.multica-modal-backdrop')!.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })); });
  assert.equal(outerClose, 0);

  await act(async () => { document.getElementById('open-inner')!.click(); });
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 2);
  document.getElementById('open-third')!.focus();
  await act(async () => { document.getElementById('open-third')!.click(); });
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 3);
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(thirdClose, 1);
  assert.equal(innerClose, 0);
  assert.equal(outerClose, 0);
  assert.equal(document.activeElement?.id, 'open-third');
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(innerClose, 1);
  assert.equal(outerClose, 0);
  assert.equal(document.activeElement?.id, 'open-inner');

  await act(async () => { setBusy(false); });
  await act(async () => { document.getElementById('popover-search')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  assert.equal(outerClose, 0, 'Escape already handled by a child popover must not close its Modal');
  assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
  await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(outerClose, 1);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.equal(document.activeElement?.id, 'trigger');
  await act(async () => { root.unmount(); });
  t.after(() => {
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
  });
});


test('TEST-24 default Modal and Notice labels follow the active locale', async (t) => {
  const { Modal, Notice, LocaleProvider, MulticaLocaleRuntime } = await loadComponents();
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('zh-CN');
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => {
    root.render(h(LocaleProvider, { runtime },
      h(Modal, { title: '标题', onClose: () => undefined }, h(Notice, { tone: 'error', onDismiss: () => undefined }, '错误'))));
  });
  assert.ok(document.querySelector('[aria-label="关闭对话框"]'));
  assert.ok(document.querySelector('[aria-label="关闭"]'));
});
