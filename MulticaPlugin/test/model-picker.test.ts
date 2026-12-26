import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';

const require = createRequire(import.meta.url);

async function loadPicker() {
  const result = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: [
        "export { ModelPicker } from './src/client/ui/ModelPicker.tsx';",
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
  return module.exports as unknown as { ModelPicker: React.ComponentType<any>; LocaleProvider: React.ComponentType<any>; MulticaLocaleRuntime: new () => any };
}

test('ModelPicker groups, searches, selects full IDs by keyboard and exposes effort', async (t) => {
  const { ModelPicker, LocaleProvider, MulticaLocaleRuntime } = await loadPicker();
  const dom = new JSDOM('<html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, KeyboardEvent: dom.window.KeyboardEvent, PointerEvent: dom.window.Event, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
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
  let lastValue = '';
  function Harness() {
    const [value, setValue] = useState('');
    const [effort, setEffort] = useState('');
    return h(LocaleProvider, { runtime }, h(ModelPicker, {
      label: 'Model', effortLabel: 'Reasoning effort', value, reasoningEffort: effort,
      models: [
        { id: 'route-a/shared', label: 'Shared', provider: 'route-a', isDefault: true, efforts: [{ id: 'low', label: 'Low' }] },
        { id: 'route-b/shared', label: 'Shared', provider: 'route-b', isDefault: false, efforts: [{ id: 'high', label: 'High' }, { id: 'max', label: 'Max' }] },
        { id: 'route-c/basic', label: 'Basic', provider: 'route-c', isDefault: false, efforts: [] },
      ],
      onChange: (next: string) => { lastValue = next; setValue(next); setEffort(''); },
      onReasoningEffortChange: (next: string) => { setEffort(next); },
    }));
  }
  let documentEscapes = 0;
  const onDocumentKeydown = (event: KeyboardEvent) => { if (event.key === 'Escape') documentEscapes += 1; };
  document.addEventListener('keydown', onDocumentKeydown);
  const root = createRoot(document.getElementById('root')!);
  await act(async () => { root.render(h(Harness)); });
  const trigger = document.querySelector<HTMLButtonElement>('.multica-model-trigger')!;
  await act(async () => { trigger.click(); });
  assert.equal(document.querySelector('[role="listbox"]')?.getAttribute('role'), 'listbox');
  assert.match(document.querySelector('.multica-model-options')?.textContent ?? '', /route-a/);
  assert.match(document.querySelector('.multica-model-options')?.textContent ?? '', /route-b/);

  const search = document.querySelector<HTMLInputElement>('.multica-model-search')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(search, 'route-b');
    const key = Object.keys(search).find((name) => name.startsWith('__reactProps$'))!;
    (search as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: search });
  });
  assert.equal(document.querySelectorAll('[data-model-id]').length, 1);
  assert.ok(document.querySelector('[data-model-id="route-b/shared"]'));
  await act(async () => { search.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  assert.equal(lastValue, 'route-b/shared');
  assert.match(trigger.textContent ?? '', /route-b\/shared/);

  assert.match(document.body.textContent ?? '', /Reasoning effort/);
  const effortSelect = document.querySelector<HTMLSelectElement>('[aria-label="Reasoning effort"]')!;
  assert.equal(effortSelect.disabled, false);
  assert.ok(Array.from(effortSelect.options).some((option) => option.value === 'high'));
  await act(async () => { trigger.click(); });
  const basicSearch = document.querySelector<HTMLInputElement>('.multica-model-search')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(basicSearch, '');
    const key = Object.keys(basicSearch).find((name) => name.startsWith('__reactProps$'))!;
    (basicSearch as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: basicSearch });
  });
  await act(async () => { document.querySelector('[data-model-id="route-c/basic"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
  assert.equal(effortSelect.disabled, true);
  assert.match(document.body.textContent ?? '', /does not advertise reasoning levels/);
  await act(async () => { trigger.click(); });
  const searchAgain = document.querySelector<HTMLInputElement>('.multica-model-search')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(searchAgain, 'route-b');
    const key = Object.keys(searchAgain).find((name) => name.startsWith('__reactProps$'))!;
    (searchAgain as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: searchAgain });
  });
  const escape = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  await act(async () => { searchAgain.dispatchEvent(escape); });
  assert.equal(document.querySelector('.multica-model-popover'), null);
  assert.equal(document.activeElement, trigger);
  assert.equal(documentEscapes, 0, 'the model popover must stop its handled Escape from reaching document handlers');

  const regressions: string[] = [];
  await act(async () => { trigger.click(); });
  const reopened = document.querySelector<HTMLInputElement>('.multica-model-search')!;
  if (reopened.value !== '') regressions.push('Escape preserves a stale query');
  if (document.querySelector('.multica-model-popover')?.parentElement !== document.body) regressions.push('popover is clipped inside its field instead of portalled to body');
  await act(async () => { trigger.click(); });
  await act(async () => { trigger.click(); });
  const outsideSearch = document.querySelector<HTMLInputElement>('.multica-model-search')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(outsideSearch, 'route-a');
    const key = Object.keys(outsideSearch).find((name) => name.startsWith('__reactProps$'))!;
    (outsideSearch as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: outsideSearch });
    document.body.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true }));
  });
  await act(async () => { trigger.click(); });
  if (document.querySelector<HTMLInputElement>('.multica-model-search')!.value !== '') regressions.push('outside click preserves a stale query');
  const tabSearch = document.querySelector<HTMLInputElement>('.multica-model-search')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(tabSearch, 'route-a');
    const key = Object.keys(tabSearch).find((name) => name.startsWith('__reactProps$'))!;
    (tabSearch as unknown as Record<string, { onChange: (event: { target: HTMLInputElement }) => void }>)[key]!.onChange({ target: tabSearch });
    tabSearch.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  });
  await act(async () => { trigger.click(); });
  if (document.querySelector<HTMLInputElement>('.multica-model-search')!.value !== '') regressions.push('Tab preserves a stale query');
  assert.deepEqual(regressions, []);

  await act(async () => { root.unmount(); });
  document.removeEventListener('keydown', onDocumentKeydown);
  for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
  dom.window.close();
  t.after(() => { try { dom.window.close(); } catch { /* closed */ } });
});
