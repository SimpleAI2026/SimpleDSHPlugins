import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';

async function loadMultiSelect() {
  const result = await build({
    stdin: { resolveDir: new URL('..', import.meta.url).pathname, contents: "export { MultiSelect } from './src/client/ui/MultiSelect.tsx'; export { Modal } from './src/client/ui/Modal.tsx'; export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';" },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as unknown as { MultiSelect: React.ComponentType<any>; Modal: React.ComponentType<any>; LocaleProvider: React.ComponentType<any>; MulticaLocaleRuntime: new () => any };
}

const require = createRequire(import.meta.url);

test('MultiSelect supports keyboard selection, pinned and disabled options, bulk actions and portal collision', async (t) => {
  const { MultiSelect, Modal, LocaleProvider, MulticaLocaleRuntime } = await loadMultiSelect();
  const dom = new JSDOM('<html><body><button id="before">Before</button><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 375 });
  Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 800 });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, PointerEvent: dom.window.Event })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  if (!(dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).attachEvent) {
    (dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).attachEvent = () => undefined;
    (dom.window.HTMLElement.prototype as unknown as Record<string, unknown>).detachEvent = () => undefined;
  }
  const runtime = new MulticaLocaleRuntime();
  runtime.setPreference('en');
  let current: string[] = ['agent-a'];
  let parentCloses = 0;
  function Harness() {
    const [value, setValue] = useState(current);
    current = value;
    const selector = h(MultiSelect, {
      label: 'Squad members', value, onChange: (next: string[]) => setValue(next),
      options: [
        { value: 'agent-a', label: 'Agent A', pinned: true, disabledReason: 'Leader' },
        { value: 'agent-b', label: 'Agent B' },
        { value: 'agent-c', label: 'Agent C' },
        { value: 'agent-d', label: 'Agent D', disabled: true, disabledReason: 'Archived' },
      ],
    });
    return h(LocaleProvider, { runtime, children: h(Modal, { title: 'Squad', onClose: () => { parentCloses += 1; } }, selector) });
  }
  let documentEscapes = 0;
  const onDocumentKeydown = (event: KeyboardEvent) => { if (event.key === 'Escape') documentEscapes += 1; };
  document.addEventListener('keydown', onDocumentKeydown);
  const root = createRoot(document.getElementById('root')!);
  t.after(async () => {
    await act(async () => { root.unmount(); });
    document.removeEventListener('keydown', onDocumentKeydown);
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  });
  await act(async () => { root.render(h(Harness)); });
  const trigger = document.querySelector('.multica-multi-trigger') as HTMLButtonElement;
  trigger.getBoundingClientRect = () => ({ left: 300, top: 500, bottom: 530, right: 420, width: 120, height: 30, x: 300, y: 500, toJSON: () => ({}) });
  trigger.focus();
  await act(async () => { trigger.click(); });
  assert.equal(document.querySelector('[role="listbox"]')?.getAttribute('aria-multiselectable'), 'true');
  assert.equal(document.querySelectorAll('[role="option"]').length, 4);
  const search = document.querySelector('.multica-multi-search') as HTMLInputElement;
  const setQuery = async (value: string) => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(search, value);
    const key = Object.keys(search).find((name) => name.startsWith('__reactProps$'))!;
    await act(async () => { (search as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: search }); });
  };
  const keydown = async (key: string) => {
    const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    const active = document.activeElement;
    assert.ok(active && active.closest('.multica-multi-popover'), 'test key events must target the focused popover control');
    await act(async () => { active.dispatchEvent(event); });
    return event;
  };
  await setQuery('agent b');
  await keydown('Enter');
  assert.deepEqual(current, ['agent-a', 'agent-b']);
  await setQuery('');
  await keydown('ArrowDown');
  await keydown('Enter');
  assert.deepEqual(current, ['agent-a', 'agent-b', 'agent-c']);
  const clear = Array.from(document.querySelectorAll('button')).find((item) => item.textContent === 'Clear')!;
  await act(async () => { clear.click(); });
  assert.deepEqual(current, ['agent-a']);
  const selectAll = Array.from(document.querySelectorAll('button')).find((item) => item.textContent === 'Select all')!;
  await act(async () => { selectAll.click(); });
  assert.deepEqual(current, ['agent-a', 'agent-b', 'agent-c']);

  await act(async () => { document.querySelector('[data-value="agent-a"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.deepEqual(current, ['agent-a', 'agent-b', 'agent-c']);
  await setQuery('agent d');
  await act(async () => { document.querySelector('[data-value="agent-d"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.deepEqual(current, ['agent-a', 'agent-b', 'agent-c']);

  const popover = document.querySelector('.multica-multi-popover') as HTMLDivElement;
  popover.getBoundingClientRect = () => ({ height: 320, width: 360, top: 0, left: 0, right: 360, bottom: 320, x: 0, y: 0, toJSON: () => ({}) });
  await act(async () => { dom.window.dispatchEvent(new dom.window.Event('scroll')); });
  assert.equal(popover.style.top, '174px');
  assert.equal(popover.style.left, '8px');
  await keydown('Escape');
  assert.equal(document.querySelector('.multica-multi-popover'), null);
  assert.equal(document.activeElement, trigger);
  assert.equal(parentCloses, 0, 'closing the popover must not close its parent Modal');
  assert.equal(documentEscapes, 0, 'the popover must stop its handled Escape from reaching document handlers');

  const regressions: string[] = [];
  await act(async () => { trigger.click(); });
  const reopened = document.querySelector('.multica-multi-popover')!;
  if (reopened.classList.contains('multica-plugin')) regressions.push('portal inherits the root layout class');
  const space = await keydown(' ');
  if (space.defaultPrevented) regressions.push('space is swallowed by option navigation');
  const tab = await keydown('Tab');
  if (!document.querySelector('.multica-multi-popover')) regressions.push('Tab closes the popover before bulk actions are reachable');
  if (document.activeElement?.textContent !== 'Select all') regressions.push('Tab does not focus the bulk actions');
  if (!document.querySelector('.multica-multi-popover')) await act(async () => { trigger.click(); });
  const option = document.querySelector('[data-value="agent-d"]')!;
  const mouseDown = new dom.window.MouseEvent('mousedown', { bubbles: true, cancelable: true });
  await act(async () => { option.dispatchEvent(mouseDown); });
  if (!mouseDown.defaultPrevented) regressions.push('option mouse down does not preserve keyboard focus');
  assert.deepEqual(regressions, []);
});
