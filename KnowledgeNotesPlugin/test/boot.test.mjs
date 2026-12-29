// 用真实 Cordis Context、宿主存储域与 JSON 后端加载构建产物；
// 只对 tools / connection / directoryPicker 使用替身。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { Context } from '@deepseek-ai/cordis';
import LocalFs from '@deepseek-ai/dsh-fs-local';
import Storage from '@deepseek-ai/dsh-storage';
import * as storageDomain from '@deepseek-ai/dsh-storage-domain';
import * as storageJson from '@deepseek-ai/dsh-storage-json';

import plugin from '../lib/index.js';

let tmp;
before(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kb-boot-')); });
after(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

async function host({ root, picker, withFs = true } = {}) {
  const ctx = new Context();
  const routes = new Map();
  const tools = new Map();
  ctx.provide('tools', { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } });
  ctx.provide('connection', {
    fetch: { register(route) { routes.set(route.path, route); return async () => { routes.delete(route.path); }; } },
  });
  if (picker) ctx.provide('directoryPicker', picker);
  await ctx.plugin(Storage);
  await ctx.plugin(storageJson, { root });
  await ctx.plugin(storageDomain, { backend: 'json' });
  if (withFs) await ctx.plugin(LocalFs, {});
  const fiber = ctx.plugin(plugin, {});
  await fiber;
  const call = async (action, payload = {}, vaultId) => {
    const res = await routes.get('/api/knowledge-notes').fetch(new Request('http://localhost/api/knowledge-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 2, action, vaultId, payload }),
    }));
    return { status: res.status, body: await res.json() };
  };
  return { ctx, fiber, routes, tools, call, stop: () => fiber.dispose() };
}

describe('KnowledgeNotesPlugin boot on a real Cordis context', () => {
  it('starts and registers its route and tools', async () => {
    const h = await host({ root: path.join(tmp, 's1') });
    assert.ok(h.routes.has('/api/knowledge-notes'));
    assert.ok(h.tools.has('kb_read'));
    const list = await h.call('vault.list');
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.result.vaults, []);
    await h.stop();
    assert.equal(h.routes.size, 0);
  });

  it('rejects contractVersion 1 with INVALID_INPUT', async () => {
    const h = await host({ root: path.join(tmp, 's-contract') });
    const res = await h.routes.get('/api/knowledge-notes').fetch(new Request('http://localhost/api/knowledge-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action: 'graph.get' }),
    }));
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, 'INVALID_INPUT');
    assert.equal(body.result, undefined);
    await h.stop();
  });

  it('starts without the optional fs and directoryPicker services', async () => {
    const h = await host({ root: path.join(tmp, 's2'), withFs: false });
    const picked = await h.call('directory.pick');
    assert.deepEqual(picked.body.result, { supported: false, path: null });
    await h.stop();
  });

  it('keeps registered vaults across a restart, including the request sent before open finished', async () => {
    const root = path.join(tmp, 's3');
    const vault = path.join(tmp, 'vault');
    await fs.mkdir(vault, { recursive: true });
    const first = await host({ root });
    const added = await first.call('vault.add', { rootPath: vault, name: 'V' });
    assert.equal(added.status, 200, JSON.stringify(added.body));
    const created = await first.call('note.create', { path: 'a.md', content: '# A\n' }, added.body.result.id);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    await first.stop();

    const second = await host({ root });
    const list = await second.call('vault.list');
    assert.equal(list.body.result.vaults.length, 1);
    assert.equal(list.body.result.preferences.activeVaultId, added.body.result.id);
    await second.stop();
  });

  it('does not lose concurrent preference updates', async () => {
    const root = path.join(tmp, 's4');
    const h = await host({ root });
    await Promise.all([
      h.call('preference.set', { previewMode: 'edit' }),
      h.call('preference.set', { activeVaultId: 'x' }),
    ]);
    await h.stop();
    const again = await host({ root });
    const { preferences } = (await again.call('vault.list')).body.result;
    assert.equal(preferences.previewMode, 'edit');
    assert.equal(preferences.activeVaultId, 'x');
    await again.stop();
  });

  it('reports STORAGE_UNAVAILABLE instead of pretending to save when stored data is unreadable', async () => {
    const root = path.join(tmp, 's5');
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, 'knowledge_notes.json'), '{ not json', 'utf8');
    const h = await host({ root });
    const res = await h.call('vault.list');
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, 'STORAGE_UNAVAILABLE');
    const add = await h.call('vault.add', { rootPath: tmp });
    assert.equal(add.body.error.code, 'STORAGE_UNAVAILABLE');
    await h.stop();
  });

  it('uses the native directory picker: chosen, cancelled and non-native', async () => {
    const native = (value) => ({ capability: () => ({ kind: 'native', pick: async () => value }) });
    const cases = [
      [native('/tmp/chosen'), { supported: true, path: '/tmp/chosen' }],
      [native(null), { supported: true, path: null }],
      [{ capability: () => ({ kind: 'browse' }) }, { supported: false, path: null }],
    ];
    for (const [index, [picker, expected]] of cases.entries()) {
      const h = await host({ root: path.join(tmp, `s6-${index}`), picker });
      assert.deepEqual((await h.call('directory.pick')).body.result, expected);
      await h.stop();
    }
  });
});
