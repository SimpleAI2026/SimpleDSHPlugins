import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

import hostPlugin from '../lib/index.js';

function createMockContext() {
  const registeredTools = new Map();
  const routes = new Map();
  const listeners = new Map();
  const effects = [];

  const ctx = {
    // 内存版存储域（global + tables）；真实宿主行为由 boot.test.mjs 覆盖。
    storageDomain: {
      async open(spec) {
        let value = spec.global.initial;
        const tables = new Map(Object.keys(spec.tables).map((name) => [name, new Map()]));
        return {
          global: { get: () => value, set: async (next) => { value = next; } },
          table(name) {
            const records = tables.get(name);
            return {
              get: (key) => records.get(key),
              keys: () => records.keys(),
              entries: () => records.entries(),
              put: async (key, record) => { records.set(key, record); },
              delete: async (key) => records.delete(key),
            };
          },
          close: async () => {},
        };
      },
    },
    tools: {
      register(tool) {
        registeredTools.set(tool.name, tool);
        return () => registeredTools.delete(tool.name);
      },
    },
    get(key) {
      if (key === 'connection') {
        return {
          fetch: {
            register(route) {
              routes.set(route.path, route);
              return async () => { routes.delete(route.path); };
            },
          },
        };
      }
      return undefined;
    },
    inject(deps, fn) {
      if (deps.includes('connection')) fn(ctx);
    },
    on(event, listener) {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
      return () => {
        const cur = listeners.get(event) ?? [];
        listeners.set(event, cur.filter((x) => x !== listener));
      };
    },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === 'function') effects.push(dispose);
    },
    async disposeAll() {
      for (const d of effects.splice(0)) await d();
    },
    registeredTools,
    routes,
    listeners,
  };
  return ctx;
}

async function callApi(route, action, payload = {}) {
  const req = new Request('http://localhost/api/wechat-article', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contractVersion: 2, action, payload }),
  });
  const res = await route.fetch(req);
  const body = await res.json();
  return { status: res.status, body };
}

// 1x1 valid PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

describe('WechatArticlePlugin Host integration', () => {
  it('registers routes, 3 tools, pre-execute ask gate ONLY for convert, and disposes cleanly', async () => {
    const ctx = createMockContext();
    hostPlugin.apply(ctx, { defaultTheme: 'default' });

    assert.ok(ctx.routes.has('/api/wechat-article'));
    assert.ok(ctx.registeredTools.has('wechat_article_themes'));
    assert.ok(ctx.registeredTools.has('wechat_article_check'));
    assert.ok(ctx.registeredTools.has('wechat_article_convert'));

    const gate = (ctx.listeners.get('tools/pre-execute') ?? [])[0];
    assert.ok(gate);

    let nextCalled = false;
    const themesDecision = await gate({ name: 'wechat_article_themes', args: {} }, async () => {
      nextCalled = true;
      return { kind: 'allow' };
    });
    assert.equal(nextCalled, true);
    assert.equal(themesDecision.kind, 'allow');

    nextCalled = false;
    const checkDecision = await gate({ name: 'wechat_article_check', args: {} }, async () => {
      nextCalled = true;
      return { kind: 'allow' };
    });
    assert.equal(nextCalled, true);
    assert.equal(checkDecision.kind, 'allow');

    const convertDecision = await gate({ name: 'wechat_article_convert', args: { outputFileName: 'out.html' } }, async () => {
      throw new Error('next() must not be called for wechat_article_convert');
    });
    assert.equal(convertDecision.kind, 'ask');
    assert.ok(convertDecision.displayReason['zh-CN'].includes('wechat_article_convert'));

    await ctx.disposeAll();
    assert.equal(ctx.registeredTools.size, 0);
    assert.equal(ctx.routes.size, 0);
  });

  it('converts Markdown with lapis CSS var resolution, sanitizes XSS/unsafe CSS/links, handles Mermaid & images, and enforces createIfAbsent + scope', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wx-plugin-test-'));
    const outDir = path.join(tmpDir, 'out');
    const outsideFile = path.join(os.tmpdir(), `wx-outside-${Date.now()}.md`);
    await fs.writeFile(outsideFile, '# Outside\n', 'utf8');

    try {
      await fs.writeFile(path.join(tmpDir, 'pic.png'), TINY_PNG);
      const mdPath = path.join(tmpDir, 'sample.md');
      await fs.writeFile(
        mdPath,
        [
          '# 测试公众号文章',
          '',
          '外部链接：[OpenAI](https://example.com/a) 和 内部相对链接：[另一篇](./other.md) 和 恶意链接：[点我](javascript:alert(1))。',
          '',
          '<script>alert("xss")</script>',
          '<div style="position:fixed;color:red;" onclick="evil()">文本</div>',
          '',
          '![本地图](./pic.png)',
          '![越界图](../../etc/passwd)',
          '![远程图](https://example.com/remote.png)',
          '',
          '```mermaid',
          'graph TD',
          '  A --> B',
          '```',
          '',
          '公式：$E = mc^2$',
        ].join('\n'),
        'utf8',
      );

      const ctx = createMockContext();
      hostPlugin.apply(ctx, { defaultTheme: 'lapis', outputDir: outDir });
      const route = ctx.routes.get('/api/wechat-article');

      // 1. Themes list exposes strictly default, orangeheart, lapis
      const themesRes = await callApi(route, 'themes.list');
      assert.deepEqual(
        themesRes.body.result.themes.map((t) => t.id),
        ['default', 'orangeheart', 'lapis'],
      );

      // 2. Draft library create + optimistic conflict check
      const created = await callApi(route, 'draft.create');
      assert.equal(created.status, 200);
      const draft = created.body.result.draft;
      const rev1 = draft.revision;
      const d2 = await callApi(route, 'draft.save', { id: draft.id, patch: { markdown: '# New', themeId: 'orangeheart' }, expectedRevision: rev1 });
      assert.equal(d2.status, 200);
      const dConflict = await callApi(route, 'draft.save', { id: draft.id, patch: { markdown: '# Stale' }, expectedRevision: rev1 });
      assert.equal(dConflict.status, 409);
      assert.equal(dConflict.body.error.code, 'DRAFT_CONFLICT');
      const list = await callApi(route, 'draft.list');
      assert.equal(list.body.result.drafts.length, 1);
      assert.equal(list.body.result.drafts[0].title, 'New');

      // 3. Unknown theme rejected
      const badTheme = await callApi(route, 'article.check', { markdown: '# hi', themeId: 'nonexistent' });
      assert.equal(badTheme.status, 400);
      assert.equal(badTheme.body.error.code, 'UNKNOWN_THEME');

      // 4. wechat_article_convert end-to-end with lapis + custom primaryColor
      const convertTool = ctx.registeredTools.get('wechat_article_convert');
      const convRes = await convertTool.execute(
        {
          sourcePath: mdPath,
          themeId: 'lapis',
          primaryColor: '#123456',
          fontSize: 16,
          outputFileName: 'article-1.html',
        },
        { signal: new AbortController().signal, workingDirectory: tmpDir },
      );

      assert.equal(convRes.ok, true);
      assert.equal(convRes.themeId, 'lapis');
      assert.equal(convRes.diagramStatus, 'requires_client_render');
      assert.equal(convRes.selfContained, false); // remote image present
      assert.equal('html' in convRes, false, 'Tool output must not dump raw full HTML');

      const htmlDisk = await fs.readFile(convRes.outputPath, 'utf8');
      // CSP present
      assert.ok(htmlDisk.includes('Content-Security-Policy'));
      // XSS stripped
      assert.equal(htmlDisk.includes('<script'), false);
      assert.equal(htmlDisk.includes('onclick='), false);
      assert.equal(htmlDisk.includes('javascript:'), false);
      assert.equal(htmlDisk.includes('position: fixed'), false);
      // Lapis CSS variables statically resolved (no raw var(--...))
      assert.equal(htmlDisk.includes('var(--'), false);
      // Custom primaryColor applied
      assert.ok(htmlDisk.includes('#123456') || htmlDisk.includes('rgb(18, 52, 86)'));
      // Local PNG embedded as data URI
      assert.ok(htmlDisk.includes('data:image/png;base64,'));
      // Relative link text preserved without href
      assert.ok(htmlDisk.includes('另一篇'));

      // 5. Never overwrites existing output file
      await assert.rejects(
        () => convertTool.execute(
          { markdown: '# Another', outputFileName: 'article-1.html' },
          { signal: new AbortController().signal, workingDirectory: tmpDir },
        ),
        (err) => err?.code === 'FILE_EXISTS',
      );

      // 6. Rejects sourcePath outside workingDirectory / inputDirs
      await assert.rejects(
        () => convertTool.execute(
          { sourcePath: outsideFile, outputFileName: 'article-2.html' },
          { signal: new AbortController().signal, workingDirectory: tmpDir },
        ),
        (err) => err?.code === 'PATH_OUTSIDE_SCOPE',
      );

      // 7. Rejects remote execution host
      await assert.rejects(
        () => convertTool.execute(
          { sourcePath: mdPath, outputFileName: 'article-3.html' },
          { signal: new AbortController().signal, workingDirectory: tmpDir, host: { id: 'remote-ssh' } },
        ),
        (err) => err?.code === 'HOST_UNSUPPORTED',
      );

      await ctx.disposeAll();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
      await fs.rm(outsideFile, { force: true });
    }
  });
});
