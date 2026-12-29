import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

let lib;

before(async () => {
  const bundle = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export * from './src/host/note-metadata.ts';\nexport { normalizeRelativeLink } from './src/host/vault-fs.ts';",
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['node:*'],
    write: false,
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
  lib = mod.exports;
});

// ---- Oracles copied verbatim from pre-optimization foam-kernel.ts ----
const CJK_CHAR = /[㐀-䶿一-鿿豈-﫿]/;

function oldTokenizeForSearch(text) {
  const tokens = [];
  const lower = text.toLowerCase();
  const wordMatches = lower.match(/[a-z0-9_-]{2,}/g);
  if (wordMatches) tokens.push(...wordMatches);
  let cjkRun = '';
  const flushRun = () => {
    if (cjkRun.length === 0) return;
    if (cjkRun.length === 1) tokens.push(cjkRun);
    else for (let i = 0; i < cjkRun.length - 1; i++) tokens.push(cjkRun.slice(i, i + 2));
    cjkRun = '';
  };
  for (const ch of lower) {
    if (CJK_CHAR.test(ch)) cjkRun += ch;
    else flushRun();
  }
  flushRun();
  return tokens;
}

function oldStripCodeBlocksAndInlineCode(content) {
  const lines = content.split(/\r?\n/);
  const result = [];
  let inFence = false;
  let fenceChar = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (!inFence && (trimmed.startsWith('```') || trimmed.startsWith('~~~'))) { inFence = true; fenceChar = trimmed.slice(0, 3); continue; }
    if (inFence) { if (trimmed.startsWith(fenceChar)) inFence = false; continue; }
    const stripped = line.replace(/`[^`]*`/g, '').replace(/<!--.*?-->/g, '');
    result.push({ line: i + 1, text: stripped });
  }
  return result;
}

function oldExtractHeadings(content) {
  const headings = [];
  for (const { line, text } of oldStripCodeBlocksAndInlineCode(content)) {
    const match = text.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (match) headings.push({ level: match[1].length, text: match[2].trim(), line });
  }
  return headings;
}

function oldExtractRelativeMarkdownLinks(fromRelPath, content) {
  const found = [];
  const linkRe = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const { line, text } of oldStripCodeBlocksAndInlineCode(content)) {
    let m;
    while ((m = linkRe.exec(text)) !== null) {
      const label = m[1];
      const rawTarget = m[2];
      if (/^(?:https?:|mailto:|tel:|data:|javascript:|#)/i.test(rawTarget)) continue;
      const [pathPart, heading] = rawTarget.split('#');
      if (!pathPart || !pathPart.toLowerCase().endsWith('.md')) continue;
      let normalizedPath;
      try { normalizedPath = lib.normalizeRelativeLink(fromRelPath, pathPart); } catch { normalizedPath = undefined; }
      found.push({ raw: m[0], target: pathPart, alias: label, heading: heading || undefined, line, normalizedPath });
    }
  }
  return found;
}

function oldResolveWikilinkTarget(allPaths, target) {
  const contentMap = new Set(allPaths);
  const clean = target.replace(/\.md$/i, '');
  if (clean.includes('/')) {
    const exactRel = `${clean}.md`;
    if (contentMap.has(exactRel)) return { resolvedPath: exactRel };
    const lower = exactRel.toLowerCase();
    const ciMatches = [...contentMap].filter((p) => p.toLowerCase() === lower);
    if (ciMatches.length === 1) return { resolvedPath: ciMatches[0] };
    if (ciMatches.length > 1) return { ambiguousCandidates: ciMatches.sort() };
    return {};
  }
  const exactBase = [];
  const ciBase = [];
  const cleanLower = clean.toLowerCase();
  for (const rel of contentMap) {
    const base = path.posix.basename(rel, '.md');
    if (base === clean) exactBase.push(rel);
    else if (base.toLowerCase() === cleanLower) ciBase.push(rel);
  }
  if (exactBase.length === 1) return { resolvedPath: exactBase[0] };
  if (exactBase.length > 1) return { ambiguousCandidates: exactBase.sort() };
  if (ciBase.length === 1) return { resolvedPath: ciBase[0] };
  if (ciBase.length > 1) return { ambiguousCandidates: ciBase.sort() };
  return {};
}

describe('note-metadata equivalence', () => {
  it('tokenizeForSearch matches legacy tokenizer across mixed CJK/Latin corpora', () => {
    const samples = [
      '', ' ', 'Hello World', 'abc_def-123 x_y', '中', '中文', '中文测试文本',
      '中文abc中文def', 'abc中文def', 'A1中文_B-2测试', '深度学习架构 与 知识图谱',
      '😀中文😀', '标点，。！？中文！？测试', 'a_b_c中文_123', 'é中文üabc', '𠀀生僻字',
      '多个   空格\n换行\t制表中文测试ABCdef', 'foo.md [[bar]] #标签', '123 45 6',
    ];
    for (const ch of '中文测试字标题段落代码') samples.push(`前${ch}后${ch}${ch}尾`, `${ch}x${ch}`);
    for (const s of samples) {
      assert.deepEqual(lib.tokenizeForSearch(s), oldTokenizeForSearch(s), `token mismatch for ${JSON.stringify(s)}`);
    }
  });

  it('single-pass scan matches legacy headings/title/markdown links on >=120 varied documents', () => {
    let seed = 12345;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const linePool = [
      '# 一级标题', '## 二级标题 ##', '### 细节 ###   ', '#### H4', '##无空格不算', '# #',
      '正文 [链接](./a.md) 和 [细节](../b/c.md#细节) 与 [外链](https://example.com/a.md)',
      '![图](./img.md) [根](dir/dup.md) [缺失](./missing.md#h1#h2)',
      '`[code](./keep.md)` [real](./keep.md) ``[code2](./k2.md)``',
      '<!-- [comment](./c.md) # 注释标题 -->', '前 <!-- 行内 --> 后 [x](./x.md)',
      '<!-- 多行注释第一行 [a](./a.md)', '多行注释第二行 --> [b](./b.md)',
      '```ts', '~~~md', '  ```js', '   ~~~python', '```', '~~~', '````',
      '```', '[[wiki|别名#标题]] #标签', '[复杂[括号]](a.md)', '[空]()', '[特殊](./a%20b.md)',
      '混合 <!-- c1 --> 与 <!-- c2 --> [m](./m.md) [n](./n.md)',
    ];
    for (let d = 0; d < 140; d++) {
      const relPath = d % 3 === 0 ? 'sub/dir/note.md' : (d % 3 === 1 ? 'note.md' : 'a/b/c/deep.md');
      const lines = [];
      const count = 8 + Math.floor(rand() * 25);
      for (let i = 0; i < count; i++) lines.push(linePool[Math.floor(rand() * linePool.length)]);
      const content = (d % 4 === 0 ? '\ufeff---\ntitle: 测试\n---\n' : '') + lines.join(d % 5 === 0 ? '\r\n' : '\n');
      const actual = lib.scanContentSinglePass(content, relPath);
      const expHeadings = oldExtractHeadings(content);
      const expFirstH1 = expHeadings.find((h) => h.level === 1)?.text;
      const expLinks = oldExtractRelativeMarkdownLinks(relPath, content);
      assert.deepEqual(actual.lines, content.split(/\r?\n/), `lines doc ${d}`);
      assert.deepEqual(actual.headings, expHeadings, `headings doc ${d}`);
      assert.equal(actual.h1Text, expFirstH1, `h1 doc ${d}`);
      assert.deepEqual(actual.markdownLinks, expLinks, `mdLinks doc ${d}`);
    }
  });

  it('WikilinkResolverIndex matches legacy resolution precedence on tricky paths', () => {
    const paths = [
      'a.md', 'dir/a.md', 'dir/A.md', 'Foo.md', 'foo.md', 'dir/foo.md', 'FOO.md',
      'dup.md', 'x/dup.md', 'y/dup.md', 'dir/dup.md', 'dir/sub/dup.md',
      'note.md', 'b/c/note.md', 'b/C/note.md', 'index.md', 'guide/index.md',
      '中文 标题.md', 'dir/中文 标题.md', 'a.md.md', 'multi.name.md', 'dir/.hidden.md',
    ];
    const idx = new lib.WikilinkResolverIndex(paths);
    const targets = [
      'a', 'A', 'a.md', 'a.MD', 'dir/a', 'dir/a.md', 'dir/A', 'DIR/A', 'DIR/A.md',
      'Foo', 'foo', 'FOO', 'Foo.md', 'dup', 'DUP', 'dir/dup', 'dir/DUP.md',
      'note', 'b/c/note', 'B/C/NOTE', 'b/C/note.md', 'missing', 'index',
      '中文 标题', '中文 标题.md', 'dir/中文 标题', 'a.md', 'multi.name', '.hidden', 'dir/.hidden',
      '', '#hash', './a', '/abs',
    ];
    for (const t of targets) {
      assert.deepEqual(idx.resolveTarget(t), oldResolveWikilinkTarget(paths, t), `target=${JSON.stringify(t)}`);
    }

    // Incremental add/remove keeps equivalence
    const extra = ['new/dup.md', 'dup.md', 'added/FOO.md', 'b/c/note.md', 'case/Case.md', 'case/case.md'];
    for (const p of extra) {
      idx.addPath(p);
      if (!paths.includes(p)) paths.push(p);
      for (const t of targets) assert.deepEqual(idx.resolveTarget(t), oldResolveWikilinkTarget(paths, t), `after add ${p} target=${t}`);
    }
    for (const p of ['dup.md', 'Foo.md', 'dir/a.md', 'b/c/note.md', 'case/case.md']) {
      idx.removePath(p);
      const i = paths.indexOf(p);
      if (i >= 0) paths.splice(i, 1);
      for (const t of targets) assert.deepEqual(idx.resolveTarget(t), oldResolveWikilinkTarget(paths, t), `after remove ${p} target=${t}`);
    }
  });

  it('setLinkSpan stays invisible to enumerable keys and serialization', () => {
    const ref = { raw: '[[a]]', kind: 'wikilink', target: 'a', alias: undefined, heading: undefined, line: 1, resolvedPath: undefined, ambiguousCandidates: undefined, broken: true };
    lib.setLinkSpan(ref, { line0: 0, startChar: 0, endChar: 5, hasEmbedPrefix: false, rawInner: '[[a]]' });
    assert.deepEqual(Object.keys(ref), ['raw', 'kind', 'target', 'alias', 'heading', 'line', 'resolvedPath', 'ambiguousCandidates', 'broken']);
    assert.ok(!JSON.stringify(ref).includes('startChar'));
    assert.equal(lib.getLinkSpan(ref).endChar, 5);
  });
});
