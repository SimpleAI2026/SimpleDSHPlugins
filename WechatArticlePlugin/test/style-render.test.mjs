// 样式参数回归：主题/主色/字号/脚注必须真正进入最终文章 HTML（预览、复制、导出共用同一结果）。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const outFile = path.join(root, 'test', `.renderer-bundle-${process.pid}.mjs`);
let renderArticleOnHost;

const CONFIG = {
  defaultTheme: 'default',
  outputDir: '',
  inputDirs: [],
  linkToFootnote: true,
  maxSourceBytes: 512 * 1024,
  maxOutputBytes: 16 * 1024 * 1024,
  maxDiagramBlocks: 20,
  maxDiagramSourceBytes: 65536,
  maxSvgBytes: 2 * 1024 * 1024,
  maxImageBytes: 5 * 1024 * 1024,
  maxImagePixels: 25_000_000,
  diagramScale: 2,
};

const MARKDOWN = [
  '# 文章标题',
  '',
  '## 小节标题',
  '',
  '正文段落，包含一个[外部链接](https://example.com/x)。',
  '',
  '> 引用文字',
  '',
  '- 列表项',
  '',
].join('\n');

before(async () => {
  await build({
    entryPoints: [path.join(root, 'src/host/renderer.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
    outfile: outFile,
    logLevel: 'silent',
  });
  ({ renderArticleOnHost } = await import(pathToFileURL(outFile).href));
});

after(async () => {
  await fs.rm(outFile, { force: true });
});

describe('style changes reach the rendered article HTML', () => {
  for (const themeId of ['default', 'orangeheart', 'lapis']) {
    it(`${themeId}: primary color and font size change the final inline styles`, async () => {
      const base = await renderArticleOnHost({ markdown: MARKDOWN, themeId, themeParams: {}, linkToFootnote: true }, CONFIG);
      const styled = await renderArticleOnHost(
        { markdown: MARKDOWN, themeId, themeParams: { primaryColor: '#123456', fontSize: 18 }, linkToFootnote: true },
        CONFIG,
      );
      assert.equal(base.html.includes('rgb(18, 52, 86)'), false, 'base theme does not already use the custom color');
      assert.equal(base.html.includes('font-size: 18px'), false, 'base theme does not already use the custom size');
      assert.ok(styled.html.includes('rgb(18, 52, 86)'), `${themeId}: custom primary color is written into inline styles`);
      assert.ok(styled.html.includes('font-size: 18px'), `${themeId}: custom font size is written into inline styles`);
      assert.notEqual(styled.html, base.html, `${themeId}: changing style params changes the rendered HTML`);
      assert.ok(styled.html.includes('<h1'), 'headings remain in the output');
      assert.ok(styled.html.includes('<blockquote'), 'quotes remain in the output');
    });
  }

  it('switching theme changes the rendered HTML for the same markdown and params', async () => {
    const outputs = [];
    for (const themeId of ['default', 'orangeheart', 'lapis']) {
      const out = await renderArticleOnHost({ markdown: MARKDOWN, themeId, themeParams: {}, linkToFootnote: true }, CONFIG);
      outputs.push(out.html);
    }
    assert.equal(new Set(outputs).size, 3, 'each theme produces a distinct result');
  });

  it('link-to-footnote toggle changes whether external links become footnotes', async () => {
    const withFootnotes = await renderArticleOnHost({ markdown: MARKDOWN, themeId: 'default', linkToFootnote: true }, CONFIG);
    const withoutFootnotes = await renderArticleOnHost({ markdown: MARKDOWN, themeId: 'default', linkToFootnote: false }, CONFIG);
    assert.ok(withFootnotes.html.includes('footnote'), 'footnote output present');
    assert.equal(withoutFootnotes.html.includes('footnote'), false, 'no footnote output when disabled');
    assert.ok(withoutFootnotes.html.includes('https://example.com/x'), 'the link itself is still kept');
    assert.notEqual(withFootnotes.html, withoutFootnotes.html);
  });
});
