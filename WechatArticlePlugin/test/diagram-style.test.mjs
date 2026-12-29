// 回归：清洗会删除 <style>，图表样式必须先写到元素上，否则节点按默认值填黑。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));
const dom = new JSDOM('<!doctype html><body></body>');
for (const key of ['window', 'document', 'DOMParser', 'XMLSerializer']) {
  Object.defineProperty(globalThis, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true });
}
let lib;

before(async () => {
  const result = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: [
        "export { inlineDiagramSvg } from '../libs/diagram/svg.ts';",
        "export { sanitizeHtmlWithWindow } from './src/shared/sanitizer.ts';",
      ].join('\n'),
    },
    bundle: true, format: 'cjs', platform: 'node', write: false, external: ['dompurify'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  lib = module.exports;
});
after(() => dom.window.close());

describe('article mermaid sanitizing', () => {
  it('keeps fills, arrow geometry and text offsets, and still removes style and script', () => {
    const raw = '<svg id="d" viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><style>#d .node rect{fill:#ececff;stroke:#9370db}</style>'
      + '<script>x()</script><defs><marker id="m" refX="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L1 1"/></marker></defs>'
      + '<g class="node"><rect width="4" height="2"/></g><text><tspan dy="1.1em">字</tspan></text></svg>';
    const host = document.createElement('div');
    host.innerHTML = lib.sanitizeHtmlWithWindow(window, lib.inlineDiagramSvg(raw));
    const rect = host.querySelector('.node rect');
    assert.ok(rect.getAttribute('fill'), 'fill must be written on the element');
    assert.doesNotMatch(rect.getAttribute('fill'), /^(#000|black)/i);
    const marker = host.querySelector('marker');
    for (const name of ['refX', 'markerWidth', 'markerHeight', 'orient']) assert.ok(marker.getAttribute(name), name);
    assert.equal(host.querySelector('tspan').getAttribute('dy'), '1.1em');
    assert.doesNotMatch(host.innerHTML, /<style|<script/i);
  });
});
