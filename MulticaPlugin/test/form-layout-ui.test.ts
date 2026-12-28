import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';

const require = createRequire(import.meta.url);
const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');

async function loadComponents() {
  const result = await build({
    stdin: {
      resolveDir: new URL('..', import.meta.url).pathname,
      contents: [
        "export { FormField } from './src/client/ui/FormField.tsx';",
        "export { TextField, TextAreaField, SearchInput } from './src/client/ui/TextField.tsx';",
        "export { SegmentedControl } from './src/client/ui/SegmentedControl.tsx';",
        "export { PageHeader } from './src/client/ui/PageHeader.tsx';",
        "export { Section, PropertyGrid } from './src/client/ui/Section.tsx';",
        "export { MasterDetail, SelectableList } from './src/client/ui/MasterDetail.tsx';",
        "export { PriorityIndicator } from './src/client/ui/PriorityIndicator.tsx';",
        "export { LocaleProvider, MulticaLocaleRuntime } from './src/client/app/locale.ts';",
      ].join('\n'),
    },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react', 'react-dom'],
  });
  const module = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', result.outputFiles[0]!.text)(require, module, module.exports);
  return module.exports as any;
}

test('form and layout primitives wire labels, ARIA, list selection, master-detail and priority display', async (t) => {
  const c = await loadComponents();
  const dom = new JSDOM(`<!doctype html><html><head><style>${css}</style></head><body><div id="root"></div></body></html>`, { url: 'http://localhost/', pretendToBeVisual: true });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, MouseEvent: dom.window.MouseEvent, KeyboardEvent: dom.window.KeyboardEvent, getComputedStyle: dom.window.getComputedStyle.bind(dom.window) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  const runtime = new c.MulticaLocaleRuntime();
  runtime.setPreference('en');
  let selected = '';
  let segment = 'one';

  function Harness() {
    const [text, setText] = useState('');
    const [seg, setSeg] = useState('one');
    segment = seg;
    return h(c.LocaleProvider, { runtime },
      h(c.FormField, { label: 'Explicit label', htmlFor: 'explicit-input', hint: 'Hint text' }, h('input', { id: 'explicit-input' })),
      h(c.TextField, { id: 'field-error-id', label: 'Field label', value: text, hint: 'Field hint', error: 'Field error', onChange: (event: any) => setText(event.target.value) }),
      h(c.TextAreaField, { id: 'area-id', label: 'Area label', value: text, onChange: (event: any) => setText(event.target.value) }),
      h(c.SearchInput, { value: text, onChange: setText, ariaLabel: 'Search items', placeholder: 'Search items' }),
      h(c.SegmentedControl, { ariaLabel: 'View mode', value: seg, onChange: setSeg, options: [{ value: 'one', label: 'One' }, { value: 'two', label: 'Two' }] }),
      h(c.PageHeader, { title: 'Page title', subtitle: 'Real description', level: 1 }),
      h(c.Section, { title: 'Details' }, h(c.PropertyGrid, { items: [{ label: 'Status', value: 'Online' }] })),
      h(c.SelectableList, { items: [{ id: 'a' }, { id: 'b' }], selectedId: 'b', onSelect: (id: string) => { selected = id; }, renderItem: (item: any, isSelected: boolean) => h('button', { type: 'button', className: 'multica-team-list-row' }, `${item.id}:${isSelected}`) }),
      h(c.PriorityIndicator, { priority: 'urgent' }),
      h('div', { className: 'multica-plugin', id: 'narrow-scope', 'data-layout': 'narrow' },
        h(c.MasterDetail, { detailOpen: true, onBack: () => undefined, backLabel: 'Back to list', list: h('p', null, 'List slot'), detail: h('p', null, 'Detail slot') })),
      h('div', { className: 'multica-plugin', id: 'wide-scope', 'data-layout': 'wide' },
        h(c.MasterDetail, { detailOpen: false, list: h('p', null, 'Wide list'), detail: h('p', null, 'Should not render'), detailEmpty: h('p', { className: 'empty-slot' }, 'Empty slot') })));
  }

  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(h(Harness)); });
    const label = document.querySelector('label[for="explicit-input"]') as HTMLLabelElement;
    assert.ok(label);
    assert.equal(label.control?.id, 'explicit-input');
    const field = document.getElementById('field-error-id')!;
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    const describedBy = field.getAttribute('aria-describedby')!.split(' ');
    assert.ok(describedBy.includes('field-error-id-hint') && describedBy.includes('field-error-id-error'));
    assert.equal(document.querySelectorAll('label label').length, 0);
    assert.ok(document.querySelector('.multica-property-grid dt'));

    const selectedItem = document.querySelector('.multica-selectable-item[data-selected="true"] .multica-team-list-row') as HTMLButtonElement;
    assert.ok(selectedItem);
    await act(async () => { selectedItem.click(); });
    assert.equal(selected, 'b');

    const two = [...document.querySelectorAll('.multica-segmented button')].find((item) => item.textContent === 'Two') as HTMLButtonElement;
    await act(async () => { two.click(); });
    assert.equal(segment, 'two');
    assert.equal(two.getAttribute('aria-pressed'), 'true');

    assert.equal(document.querySelectorAll('h1').length, 1);
    assert.ok(document.querySelector('.multica-priority-indicator svg'));
    assert.match(document.querySelector('.multica-priority-indicator')?.textContent ?? '', /Urgent/);
    assert.equal(document.querySelector('.multica-priority-indicator.multica-badge'), null);

    const narrowList = document.querySelector('#narrow-scope .multica-master-detail-list') as HTMLElement;
    const narrowDetail = document.querySelector('#narrow-scope .multica-master-detail-detail') as HTMLElement;
    const narrowBack = document.querySelector('#narrow-scope .multica-master-detail-back') as HTMLElement;
    assert.equal(dom.window.getComputedStyle(narrowList).display, 'none');
    assert.notEqual(dom.window.getComputedStyle(narrowDetail).display, 'none');
    assert.notEqual(dom.window.getComputedStyle(narrowBack).display, 'none');
    assert.match(document.querySelector('#wide-scope .empty-slot')?.textContent ?? '', /Empty slot/);
  } finally {
    await act(async () => { root.unmount(); });
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as Record<string, unknown>)[key]; }
    dom.window.close();
  }
});
