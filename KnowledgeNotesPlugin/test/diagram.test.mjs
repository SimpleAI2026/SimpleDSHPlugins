import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
for (const key of ['window', 'document', 'HTMLElement', 'Node', 'Element', 'MutationObserver', 'DOMParser', 'XMLSerializer']) {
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
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export { MarkdownPreview } from './src/client/markdown-preview.tsx';",
        "export { sanitizeDiagramSvg } from './src/client/diagram.ts';",
        "export { MermaidDiagram } from '../libs/diagram/MermaidDiagram.tsx';",
      ].join('\n'),
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    // 真实渲染需要浏览器排版，单测里用桩。
    external: ['react', 'react-dom', 'react/jsx-runtime', 'mermaid'],
  });
  const module = { exports: {} };
  const stub = { initialize() {}, async render() { return { svg: '<svg viewBox="0 0 1 1"></svg>' }; } };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(
    (id) => (id === 'mermaid' ? { __esModule: true, default: stub } : require(id)), module, module.exports);
  lib = module.exports;
});
after(() => dom.window.close());

async function mount(element) {
  const host = document.body.appendChild(document.createElement('div'));
  const reactRoot = createRoot(host);
  await act(async () => reactRoot.render(element));
  return { host, rerender: (next) => act(async () => reactRoot.render(next)), unmount: async () => { await act(async () => reactRoot.unmount()); host.remove(); } };
}
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

describe('notes mermaid preview', () => {
  it('renders mermaid fences as diagrams and keeps other fences as code', async () => {
    const content = ['```mermaid', 'graph LR', '  A --> B', '```', '', '```js', 'const a = 1;', '```'].join('\n');
    const view = await mount(h(lib.MarkdownPreview, { content, links: [], onOpenLink() {} }));
    await settle();
    assert.equal(view.host.querySelectorAll('.dshx-diagram').length, 1);
    assert.equal(view.host.querySelectorAll('.kb-code-block').length, 1);
    assert.match(view.host.querySelector('.kb-code-block').textContent, /const a = 1/);
    await view.unmount();
  });

  it('strips scripts and external content but keeps shapes and arrow geometry', () => {
    const safe = lib.sanitizeDiagramSvg('<svg viewBox="0 0 10 10" onload="x()"><style>a{}</style><script>x()</script>'
      + '<a href="javascript:x()"><rect width="1" height="1"/></a><foreignObject><img src=x onerror=x()></foreignObject>'
      + '<defs><marker id="m" refX="5" markerWidth="8" orient="auto"><path d="M0 0L1 1"/></marker></defs>'
      + '<path d="M0 0L9 9" fill="#fff" marker-end="url(#m)"/><text><tspan dy="1.1em">字</tspan></text></svg>');
    assert.doesNotMatch(safe, /<script|<style|foreignObject|<img|<a |onload|onerror|javascript:/i);
    for (const kept of ['refX="5"', 'markerWidth="8"', 'marker-end="url(#m)"', 'fill="#fff"', 'dy="1.1em"', '字']) assert.ok(safe.includes(kept), kept);
  });

  it('keeps the previous diagram on screen while the next one renders', async () => {
    let release;
    const render = async (source) => {
      if (source !== 'one') await new Promise((resolve) => { release = resolve; });
      return `<svg viewBox="0 0 10 10"><text>${source}</text></svg>`;
    };
    const props = { render, sanitize: (svg) => svg };
    const view = await mount(h(lib.MermaidDiagram, { ...props, source: 'one' }));
    await settle();
    assert.match(view.host.querySelector('svg').textContent, /one/);
    await view.rerender(h(lib.MermaidDiagram, { ...props, source: 'two' }));
    assert.match(view.host.querySelector('svg').textContent, /one/);
    assert.equal(view.host.querySelector('.dshx-diagram').getAttribute('aria-busy'), 'true');
    await settle();
    await act(async () => release());
    await settle();
    assert.match(view.host.querySelector('svg').textContent, /two/);
    await view.unmount();
  });
});
