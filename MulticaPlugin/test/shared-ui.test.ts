import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';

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
        "export { Modal, useModalOwner } from './src/client/ui/Modal.tsx';",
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
    useModalOwner: () => string | undefined;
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

test('Modal supports description, headerExtra, fixed body, initialFocusRef and owned popover Escape ownership', async (t) => {
  const { Modal, useModalOwner, Button } = await loadComponents();
  const dom = new JSDOM('<html><body><button id="opener">Open</button><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, MutationObserver: dom.window.MutationObserver, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  document.getElementById('opener')!.focus();
  const root = createRoot(document.getElementById('root')!);
  let modalCloses = 0;
  let popoverOpen = true;
  const cancelRef = React.createRef<HTMLButtonElement>();
  function OwnerPopover() {
    const owner = useModalOwner();
    return createPortal(h('div', {
      'data-multica-owner': owner,
      onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); popoverOpen = false; document.getElementById('owner-trigger')?.focus(); } },
    }, h('button', { id: 'owner-action' }, 'Popover action')), document.body);
  }
  function Harness() {
    const [open, setOpen] = React.useState(true);
    return open ? h(Modal, {
      title: h('span', null, 'Custom title'), description: 'Helpful description', headerExtra: h('span', { id: 'header-extra' }, 'Extra'),
      size: 'full', bodyLayout: 'fixed', onClose: () => { modalCloses += 1; setOpen(false); }, initialFocusRef: cancelRef, closeLabel: 'Close',
      footer: h(Button, { ref: cancelRef, id: 'modal-cancel' }, 'Cancel'),
    }, h('button', { id: 'owner-trigger', type: 'button' }, 'Open popover'), h(OwnerPopover)) : null;
  }
  try {
    await act(async () => {
      root.render(h(Harness));
    });
    const dialog = document.querySelector('[role="dialog"]')!;
    assert.equal(dialog.getAttribute('data-size'), 'full');
    assert.ok(dialog.getAttribute('aria-describedby'));
    assert.equal(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent, 'Helpful description');
    assert.ok(document.getElementById('header-extra'));
    assert.ok(dialog.querySelector('.multica-modal-body.multica-modal-body-fixed'));
    assert.equal(document.activeElement?.id, 'modal-cancel');

    document.getElementById('owner-action')!.focus();
    await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); });
    const active = document.activeElement as HTMLElement;
    assert.ok(dialog.contains(active) || active.closest('[data-multica-owner]'), 'Tab remains in dialog or owned portal');

    popoverOpen = true;
    await act(async () => {
      document.getElementById('owner-action')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    assert.equal(modalCloses, 0, 'owner popover handles its own Escape');
    assert.equal(document.activeElement?.id, 'owner-trigger');

    await act(async () => { document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    assert.equal(modalCloses, 1);
    assert.equal(document.activeElement?.id, 'opener');
  } finally {
    await act(async () => { root.unmount(); });
    dom.window.close();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  }
});

test('Button size variants append size classes and Select hint/error ids join aria-describedby', async (t) => {
  const { Button, Select } = await loadComponents();
  assert.ok(Button && Select);
  const elements = [
    h(Button, { key: 'sm', size: 'sm' }, 'S'),
    h(Button, { key: 'md', size: 'md' }, 'M'),
    h(Button, { key: 'lg', size: 'lg' }, 'L'),
  ];
  assert.deepEqual(elements.map((element) => (element.props as { size?: string }).size), ['sm', 'md', 'lg']);
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => {
      root.render(h('div', null,
        h(Button, { size: 'sm' }, 'S'), h(Button, { size: 'md' }, 'M'), h(Button, { size: 'lg' }, 'L'),
        h(Select, { id: 'select-with-hint', label: 'Model', hint: 'Choose one', error: 'Required', options: [] })));
    });
    const buttons = [...document.querySelectorAll('button')];
    for (const size of ['sm', 'md', 'lg']) assert.ok(buttons.some((button) => button.classList.contains(`multica-btn-${size}`)));
    const select = document.getElementById('select-with-hint')!;
    assert.equal(select.getAttribute('aria-describedby'), 'select-with-hint-hint select-with-hint-error');
    assert.ok(document.getElementById('select-with-hint-hint'));
    assert.equal(document.querySelectorAll('label label').length, 0);
  } finally {
    await act(async () => { root.unmount(); });
    dom.window.close();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  }
});

test('Select does not nest labels and its explicit label focuses the matching select', async (t) => {
  const { Select } = await loadComponents();
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => {
      root.render(h(Select, { id: 'select-label-target', label: 'Model', value: 'm1', onChange: () => undefined, options: [{ value: 'm1', label: 'Model 1' }] }));
    });
    assert.equal(document.querySelector('.multica-select-field')?.tagName, 'DIV', 'Select wrapper is a neutral container');
    assert.equal(document.querySelectorAll('label label').length, 0, 'Select must not render nested labels');
    const innerLabel = document.querySelector('label[for="select-label-target"]') as HTMLLabelElement;
    assert.ok(innerLabel, 'explicit htmlFor label exists');
    assert.equal(innerLabel.htmlFor, 'select-label-target');
    assert.equal((innerLabel.control as HTMLSelectElement | null)?.id, 'select-label-target');
  } finally {
    await act(async () => { root.unmount(); });
    dom.window.close();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  }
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

async function renderSelectProbe(props: Record<string, unknown>, t: { after: (fn: () => void | Promise<void>) => void }) {
  const { Select } = await loadComponents();
  const dom = new JSDOM('<!doctype html><html><body><div id="host"><div id="root"></div></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    dom.window.close();
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  });
  await act(async () => { root.render(h(Select, props)); });
  return { document: dom.window.document, mount: dom.window.document.getElementById('root')! };
}

test('label-less Select renders one field wrapper containing control chevron hint and error', async (t) => {
  const { document, mount } = await renderSelectProbe({
    id: 'probe-bare', 'aria-label': 'Filter status', density: 'compact', hint: 'Pick a status', error: 'Required status',
    options: [{ value: 'todo', label: 'Todo' }],
  }, t);
  const wrappers = mount.querySelectorAll(':scope > div.multica-select-field');
  assert.equal(mount.querySelectorAll('.multica-select-field').length, 1, 'exactly one select field wrapper exists');
  assert.equal(wrappers.length, 1, 'label-less Select wrapper is a direct child of the external container');
  assert.equal(wrappers[0]!.tagName, 'DIV');
  assert.ok(wrappers[0]!.classList.contains('multica-field'));
  assert.ok(wrappers[0]!.classList.contains('multica-select-field-compact'));
  const wrapper = wrappers[0]!;
  assert.equal(mount.children.length, 1, 'hint/error must not spill into external parent as extra flex/grid items');
  const select = wrapper.querySelector('select')!;
  assert.ok(select, 'select is inside wrapper');
  assert.ok(select.classList.contains('multica-select') && select.classList.contains('multica-select-compact'));
  const control = select.parentElement!;
  assert.ok(control.classList.contains('multica-select-control'), 'select direct parent is .multica-select-control');
  assert.ok(control.closest('.multica-select-field') === wrapper);
  const chevron = control.querySelector(':scope > svg');
  assert.ok(chevron, 'chevron svg is a sibling of select inside .multica-select-control');
  assert.equal(chevron.querySelector('path')?.getAttribute('d'), 'm5 7.5 5 5 5-5');
  assert.equal(chevron.getAttribute('aria-hidden'), 'true');
  const hint = wrapper.querySelector('.multica-field-hint')!;
  const error = wrapper.querySelector('.multica-field-error')!;
  assert.ok(hint && hint.tagName === 'DIV' && hint.parentElement === wrapper, 'hint is a div child inside the field wrapper');
  assert.ok(error && error.tagName === 'DIV' && error.parentElement === wrapper, 'error is a div child inside the field wrapper');
  assert.ok(hint.id && error.id);
  const describedBy = (select.getAttribute('aria-describedby') ?? '').split(/\s+/);
  assert.ok(describedBy.includes(hint.id) && describedBy.includes(error.id), 'aria-describedby links hint and error on select');
  assert.equal(select.getAttribute('aria-invalid'), 'true');
  assert.equal(document.querySelectorAll('[role="listbox"]').length, 0, 'no custom listbox popup is rendered');
  assert.equal(wrapper.querySelectorAll('select').length, 1);
});

test('Select separates fieldClassName on wrapper, className on select and renders prefix', async (t) => {
  const { mount } = await renderSelectProbe({
    id: 'probe-prefix', label: 'Status', className: 'custom-select-hook', fieldClassName: 'custom-field-hook',
    prefix: h('span', { 'data-prefix-mark': 'yes' }, 'icon'), options: [{ value: 'a', label: 'A' }],
  }, t);
  const wrapper = mount.querySelector(':scope > .multica-select-field')!;
  assert.ok(wrapper, 'wrapper exists with label');
  assert.ok(wrapper.classList.contains('custom-field-hook'), 'fieldClassName is merged onto the outer div');
  assert.ok(!wrapper.classList.contains('custom-select-hook'), 'className is not moved onto the wrapper');
  const select = wrapper.querySelector('select')!;
  assert.ok(select.classList.contains('custom-select-hook') && select.classList.contains('multica-select'), 'className stays on <select>');
  assert.ok(select.classList.contains('multica-select-has-prefix'), 'select reserves prefix padding class');
  const control = select.closest('.multica-select-control')!;
  assert.ok(control.classList.contains('multica-select-control-has-prefix'));
  const prefix = control.querySelector(':scope > .multica-select-prefix')!;
  assert.ok(prefix && prefix.tagName === 'SPAN', 'prefix is rendered in a span inside .multica-select-control');
  assert.equal(prefix.getAttribute('aria-hidden'), 'true');
  assert.ok(prefix.querySelector('[data-prefix-mark="yes"]'));
  assert.ok(select.parentElement === control && control.querySelector(':scope > svg'), 'select and chevron share the relative control box');
});

test('Select supports ReactNode labels with htmlFor association and aria on select only', async (t) => {
  const { document } = await renderSelectProbe({
    id: 'probe-reactnode-label',
    label: h('span', { 'data-label-node': 'x' }, 'Priority ', h('strong', null, 'label')),
    hint: 'Hint text', error: 'Bad choice',
    options: [{ value: 'high', label: 'High' }], 'aria-label': 'Priority override',
  }, t);
  const wrapper = document.querySelector('.multica-select-field')!;
  const label = wrapper.querySelector(':scope > label') as HTMLLabelElement;
  assert.ok(label, 'label element is a direct child of wrapper');
  assert.ok(label.classList.contains('multica-field-label'));
  assert.equal(label.htmlFor, 'probe-reactnode-label');
  assert.equal((label.control as HTMLSelectElement | null)?.id, 'probe-reactnode-label');
  assert.ok(label.querySelector('[data-label-node="x"]'));
  assert.equal(document.querySelectorAll('label label').length, 0, 'no nested labels');
  const select = wrapper.querySelector('select')!;
  assert.ok(label.nextElementSibling?.classList.contains('multica-select-control'), 'label is followed by .multica-select-control inside wrapper');
  assert.ok(wrapper.classList.contains('multica-field'));
  assert.equal(wrapper.querySelector('.multica-field-hint')?.tagName, 'DIV');
  assert.equal(select.getAttribute('aria-invalid'), 'true');
  assert.ok((select.getAttribute('aria-describedby') ?? '').includes(`${'probe-reactnode-label'}-error`));
  assert.equal(wrapper.getAttribute('aria-invalid'), null, 'wrapper must not carry aria-invalid');
  assert.equal(select.parentElement!.getAttribute('aria-invalid'), null, '.multica-select-control span must not carry aria-invalid');
  assert.equal(select.parentElement!.getAttribute('aria-describedby'), null, '.multica-select-control span must not carry aria-describedby');
  assert.equal(select.getAttribute('aria-label'), 'Priority override');
});
