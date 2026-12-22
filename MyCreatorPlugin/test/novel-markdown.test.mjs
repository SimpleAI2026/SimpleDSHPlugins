import assert from 'node:assert/strict';
import test from 'node:test';
import { paginateNovelChapter } from '../src/client/features/narrative/novel-library-model.ts';
import { markdownInlineTokens, stripMarkdownComments } from '../src/client/ui/markdown.ts';

test('阅读过滤行内和跨行 HTML 注释，但保留行内及围栏代码的注释字面量', () => {
  const source = [
    '<!-- 仅注释行 -->',
    '序<!-- 单行 -->章<!-- 跨',
    '```',
    '行 -->末尾 <!-- 注释中的 ` -->``<!-- 行内代码，带 ` 字面量 -->``',
    '````markdown',
    '```',
    '<!-- 四反引号围栏的字面量 -->',
    '````',
    '~~~text',
    '<!-- 波浪号围栏的字面量 -->',
    '~~~',
    '尾声<!-- 未结束',
  ].join('\r\n');
  const expected = [
    '序章',
    '末尾 ``<!-- 行内代码，带 ` 字面量 -->``',
    '````markdown',
    '```',
    '<!-- 四反引号围栏的字面量 -->',
    '````',
    '~~~text',
    '<!-- 波浪号围栏的字面量 -->',
    '~~~',
    '尾声',
  ].join('\r\n');
  assert.equal(stripMarkdownComments(source), expected);
  assert.equal([...markdownInlineTokens('读 ``<!-- ` -->`` 者')][0].text, '<!-- ` -->');
});

test('隐藏的注释在分页前移除；长代码块与长行内代码都不会被拆页', () => {
  const hidden = `<!--\n${'不进入阅读且不消耗页数\n'.repeat(160)}-->\n`;
  assert.deepEqual(paginateNovelChapter(`${hidden}正文。`, 24, 2), ['正文。']);
  assert.deepEqual(paginateNovelChapter(hidden), ['']);

  const fenced = `~~~html\n${'<!-- 字面量 -->\n'.repeat(12)}~~~\n`;
  const inline = `\`\`<!-- ${'带 ` 的长字面量'.repeat(12)} -->\`\``;
  const visible = `开头。\n${fenced}长行前缀 ${inline} 后半句。\n结尾。`;
  const pages = paginateNovelChapter(`${hidden}${visible}`, 26, 3);
  assert.equal(pages.join(''), visible);
  assert.ok(pages.some((page) => page.includes(fenced)));
  assert.ok(pages.some((page) => page.includes(inline)));
});
