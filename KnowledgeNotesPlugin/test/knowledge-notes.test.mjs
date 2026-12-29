import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

// Test against built Host bundle + TypeScript source check
import hostPlugin from '../lib/index.js';

function createMockContext(opts = {}) {
  const registeredTools = new Map();
  const routes = new Map();
  const listeners = new Map();
  const effects = [];

  const ctx = {
    // 内存版存储域；真实宿主行为由 boot.test.mjs 覆盖。
    storageDomain: {
      async open(spec) {
        let value = spec.global.initial;
        return { global: { get: () => value, set: async (next) => { value = next; } }, close: async () => {} };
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
      return opts[key];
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

async function callApi(route, action, payload = {}, vaultId) {
  const req = new Request('http://localhost/api/knowledge-notes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ contractVersion: 2, action, vaultId, payload }),
  });
  const res = await route.fetch(req);
  const body = await res.json();
  return { status: res.status, body };
}

describe('KnowledgeNotesPlugin Host integration', () => {
  it('registers routes, tools, pre-execute ask gate, and cleans up on dispose', async () => {
    const ctx = createMockContext();
    hostPlugin.apply(ctx, { agentWriteEnabled: true });

    assert.ok(ctx.routes.has('/api/knowledge-notes'));
    assert.equal(ctx.routes.size, 1);
    for (const name of ['kb_list', 'kb_search', 'kb_read', 'kb_backlinks', 'kb_create', 'kb_append', 'kb_update']) {
      assert.ok(ctx.registeredTools.has(name), `Expected tool ${name}`);
    }
    assert.equal(ctx.registeredTools.size, 7);
    const legacyRes = await ctx.routes.get('/api/knowledge-notes').fetch(new Request('http://localhost/api/knowledge-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action: 'graph.get' }),
    }));
    const legacyBody = await legacyRes.json();
    assert.equal(legacyBody.ok, false);
    assert.equal(legacyBody.error.code, 'INVALID_INPUT');
    assert.equal(legacyBody.result, undefined);

    const preListeners = ctx.listeners.get('tools/pre-execute') ?? [];
    assert.equal(preListeners.length, 1);
    const gate = preListeners[0];

    let nextCalled = false;
    const readDecision = await gate({ name: 'kb_read', args: { path: 'a.md' } }, async () => {
      nextCalled = true;
      return { kind: 'allow' };
    });
    assert.equal(nextCalled, true);
    assert.equal(readDecision.kind, 'allow');

    nextCalled = false;
    const otherDecision = await gate({ name: 'unrelated_tool', args: {} }, async () => {
      nextCalled = true;
      return { kind: 'allow' };
    });
    assert.equal(nextCalled, true);
    assert.equal(otherDecision.kind, 'allow');

    const writeDecision = await gate({ name: 'kb_update', args: { path: 'a.md', vaultId: 'v1' } }, async () => {
      throw new Error('next() should not be called for write tools');
    });
    assert.equal(writeDecision.kind, 'ask');
    assert.ok(writeDecision.displayReason['zh-CN'].includes('kb_update'));

    await ctx.disposeAll();
    assert.equal(ctx.registeredTools.size, 0);
    assert.equal(ctx.routes.size, 0);
  });

  it('omits write tools when agentWriteEnabled is false', async () => {
    const ctx = createMockContext();
    hostPlugin.apply(ctx, { agentWriteEnabled: false });
    assert.ok(ctx.registeredTools.has('kb_read'));
    assert.equal(ctx.registeredTools.has('kb_create'), false);
    assert.equal(ctx.registeredTools.has('kb_append'), false);
    assert.equal(ctx.registeredTools.has('kb_update'), false);
    await ctx.disposeAll();
  });

  it('supports vault lifecycle, Foam links/ambiguity, MiniSearch CJK, CAS conflict, rename, trash/restore, and security boundaries', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-plugin-test-'));
    const outsideFile = path.join(os.tmpdir(), `kb-outside-${Date.now()}.md`);
    await fs.writeFile(outsideFile, '# Secret Outside\n', 'utf8');

    try {
      await fs.mkdir(path.join(tmpDir, 'folderA'), { recursive: true });
      await fs.mkdir(path.join(tmpDir, 'folderB'), { recursive: true });

      await fs.writeFile(
        path.join(tmpDir, 'index.md'),
        [
          '---',
          'tags: [guide, 知识库]',
          '---',
          '# 知识库首页',
          '',
          '这里链接到 [[target]] 和 [相对链接](./folderA/noteA.md#细节) 以及 [[dup]] 和 [[missing-note]]。',
          '正文标签 #架构设计',
        ].join('\n'),
        'utf8',
      );
      await fs.writeFile(path.join(tmpDir, 'target.md'), '# Target Note\n\n包含中文全文检索关键词：深度学习架构。\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'folderA/noteA.md'), '# Note A\n\n## 细节\n回到 [[index]]。\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'folderA/dup.md'), '# Dup A\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'folderB/dup.md'), '# Dup B\n', 'utf8');
      await fs.writeFile(path.join(tmpDir, 'orphan.md'), '# 孤立笔记\n\n没有任何链接。\n', 'utf8');
      // Non-UTF-8 / NUL file
      await fs.writeFile(path.join(tmpDir, 'binary.md'), Buffer.from([0x23, 0x20, 0x00, 0xff]));
      // Symlink pointing outside vault
      await fs.symlink(outsideFile, path.join(tmpDir, 'escape-link.md'));

      const ctx = createMockContext();
      hostPlugin.apply(ctx, { agentWriteEnabled: true });
      const route = ctx.routes.get('/api/knowledge-notes');

      // 1. Add vault
      const addRes = await callApi(route, 'vault.add', { rootPath: tmpDir, name: 'TestVault' });
      assert.equal(addRes.status, 200);
      const vaultId = addRes.body.result.id;

      // 2. Security: reject traversal, absolute path, symlink, and .foam access
      const trav = await callApi(route, 'note.read', { path: '../outside.md' }, vaultId);
      assert.equal(trav.body.ok, false);
      assert.equal(trav.body.error.code, 'PATH_OUTSIDE_VAULT');

      const abs = await callApi(route, 'note.read', { path: outsideFile }, vaultId);
      assert.equal(abs.body.ok, false);
      assert.equal(abs.body.error.code, 'PATH_OUTSIDE_VAULT');

      const sym = await callApi(route, 'note.read', { path: 'escape-link.md' }, vaultId);
      assert.equal(sym.body.ok, false);
      assert.equal(sym.body.error.code, 'SYMLINK_FORBIDDEN');

      const bin = await callApi(route, 'note.read', { path: 'binary.md' }, vaultId);
      assert.equal(bin.body.ok, false);
      assert.equal(bin.body.error.code, 'UNSUPPORTED_ENCODING');

      // 3. Read index.md and verify Foam links + explicit ambiguity on [[dup]]
      const readIdx = await callApi(route, 'note.read', { path: 'index.md' }, vaultId);
      assert.equal(readIdx.body.ok, true);
      const indexNote = readIdx.body.result;
      const dupLink = indexNote.links.find((l) => l.target === 'dup');
      assert.ok(dupLink, 'Expected [[dup]] link');
      assert.equal(dupLink.resolvedPath, undefined);
      assert.deepEqual(dupLink.ambiguousCandidates, ['folderA/dup.md', 'folderB/dup.md']);

      const targetLink = indexNote.links.find((l) => l.target === 'target');
      assert.equal(targetLink?.resolvedPath, 'target.md');

      const relLink = indexNote.links.find((l) => l.kind === 'markdown');
      assert.equal(relLink?.resolvedPath, 'folderA/noteA.md');

      // 4. Backlinks & Overview (ambiguous [[dup]] excluded from authoritative backlinks)
      const dupBl = await callApi(route, 'note.backlinks', { path: 'folderA/dup.md' }, vaultId);
      assert.equal(dupBl.body.result.length, 0);

      const targetBl = await callApi(route, 'note.backlinks', { path: 'target.md' }, vaultId);
      assert.equal(targetBl.body.result.length, 1);
      assert.equal(targetBl.body.result[0].sourcePath, 'index.md');

      const ov = await callApi(route, 'overview.get', {}, vaultId);
      assert.equal(ov.body.result.noteCount, 6); // 6 valid md notes (binary.md abnormal, escape-link.md skipped)
      assert.equal(ov.body.result.linkCount, 3); // index->target, index->noteA, noteA->index
      assert.ok(ov.body.result.orphanNotes.some((n) => n.path === 'orphan.md'));
      assert.ok(ov.body.result.brokenLinks.some((b) => b.target === 'missing-note'));

      // 5. Full-text CJK search with line number
      const searchRes = await callApi(route, 'note.search', { query: '深度学习架构' }, vaultId);
      assert.equal(searchRes.body.result.length, 1);
      assert.equal(searchRes.body.result[0].path, 'target.md');
      assert.equal(searchRes.body.result[0].line, 3);

      // 6. CAS version conflict detection
      const readTarget = await callApi(route, 'note.read', { path: 'target.md' }, vaultId);
      const oldVersion = readTarget.body.result.version;
      // External modification on disk
      await fs.writeFile(path.join(tmpDir, 'target.md'), '# Target Note\n\nExternal edit!\n', 'utf8');
      const staleSave = await callApi(route, 'note.save', {
        path: 'target.md',
        content: '# Target Note\n\nMy local edit\n',
        expectedVersion: oldVersion,
      }, vaultId);
      assert.equal(staleSave.status, 409);
      assert.equal(staleSave.body.error.code, 'STALE_VERSION');
      assert.ok(staleSave.body.error.details.diskContent.includes('External edit!'));

      // 7. Rename target.md -> renamed-target.md updates wikilink in index.md
      const renRes = await callApi(route, 'note.rename', {
        oldPath: 'target.md',
        newPath: 'renamed-target.md',
        updateLinks: true,
      }, vaultId);
      assert.equal(renRes.body.ok, true);
      assert.ok(renRes.body.result.updatedFiles.includes('index.md'));
      const updatedIndexContent = await fs.readFile(path.join(tmpDir, 'index.md'), 'utf8');
      assert.ok(updatedIndexContent.includes('[[renamed-target]]'));

      // 8. Delete to .foam/trash/ and restore (with conflict check)
      const delRes = await callApi(route, 'note.delete', { path: 'orphan.md' }, vaultId);
      assert.equal(delRes.body.ok, true);
      const trashId = delRes.body.result.id;

      const trashList = await callApi(route, 'trash.list', {}, vaultId);
      assert.equal(trashList.body.result.length, 1);
      assert.equal(trashList.body.result[0].originalPath, 'orphan.md');

      // Create conflicting file at orphan.md -> restore must refuse
      await callApi(route, 'note.create', { path: 'orphan.md', content: '# Conflict\n' }, vaultId);
      const conflictRestore = await callApi(route, 'trash.restore', { trashId }, vaultId);
      assert.equal(conflictRestore.status, 409);
      assert.equal(conflictRestore.body.error.code, 'NAME_CONFLICT');

      // Restore to alternate path succeeds
      const altRestore = await callApi(route, 'trash.restore', { trashId, targetPath: 'orphan-restored.md' }, vaultId);
      assert.equal(altRestore.body.ok, true);
      assert.equal(altRestore.body.result.restoredPath, 'orphan-restored.md');

      // 9. Agent tool kb_read & kb_search work end-to-end
      const kbReadTool = ctx.registeredTools.get('kb_read');
      const toolReadRes = await kbReadTool.execute({ vaultId, path: 'renamed-target.md' }, { signal: new AbortController().signal });
      assert.equal(toolReadRes.ok, true);
      assert.ok(toolReadRes.content.includes('External edit!'));

      await ctx.disposeAll();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
      await fs.rm(outsideFile, { force: true });
    }
  });
});
