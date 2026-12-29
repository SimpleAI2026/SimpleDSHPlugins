// 用真实 Cordis Context、宿主存储域与 JSON 后端加载构建产物；只对 tools / connection 使用替身。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { Context } from '@deepseek-ai/cordis';
import Storage from '@deepseek-ai/dsh-storage';
import * as storageDomain from '@deepseek-ai/dsh-storage-domain';
import * as storageJson from '@deepseek-ai/dsh-storage-json';

import plugin from '../lib/index.js';

let tmp;
before(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wx-boot-')); });
after(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

async function host(root, config = {}, directoryPicker = undefined) {
  const ctx = new Context();
  const routes = new Map();
  const tools = new Map();
  ctx.provide('tools', { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name); } });
  ctx.provide('connection', {
    fetch: { register(route) { routes.set(route.path, route); return async () => { routes.delete(route.path); }; } },
  });
  if (directoryPicker) ctx.provide('directoryPicker', directoryPicker);
  await ctx.plugin(Storage);
  await ctx.plugin(storageJson, { root });
  await ctx.plugin(storageDomain, { backend: 'json' });
  const fiber = ctx.plugin(plugin, config);
  await fiber;
  const call = async (action, payload = {}) => {
    const res = await routes.get('/api/wechat-article').fetch(new Request('http://localhost/api/wechat-article', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 2, action, payload }),
    }));
    return { status: res.status, body: await res.json() };
  };
  return { routes, tools, call, stop: () => fiber.dispose() };
}

async function newDraft(h, payload = {}) {
  const res = await h.call('draft.create', payload);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.result.draft;
}

const V1_DRAFT = {
  markdown: '# 旧文章\n\n旧正文。\n',
  sourcePath: '/tmp/legacy-article.md',
  themeId: 'lapis',
  themeParams: { primaryColor: '#123456', fontSize: 17 },
  linkToFootnote: false,
  revision: 7,
  updatedAt: '2026-12-01T08:00:00.000Z',
};

async function writeV1Unit(root, global, tables = {}) {
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(
    path.join(root, 'wechat_article.json'),
    `${JSON.stringify({ unit: { name: 'wechat_article', version: 1 }, global, tables }, null, 2)}\n`,
    'utf8',
  );
}

describe('WechatArticlePlugin boot on a real Cordis context', () => {
  it('starts and registers its route and tools', async () => {
    const h = await host(path.join(tmp, 's1'));
    assert.ok(h.routes.has('/api/wechat-article'));
    assert.ok(h.tools.has('wechat_article_themes'));
    assert.equal((await h.call('themes.list')).status, 200);
    await h.stop();
    assert.equal(h.routes.size, 0);
  });

  it('starts empty and keeps a created draft across a restart', async () => {
    const root = path.join(tmp, 's2');
    const first = await host(root);
    const fresh = await first.call('draft.list');
    assert.equal(fresh.status, 200);
    assert.deepEqual(fresh.body.result.drafts, []);
    assert.equal(fresh.body.result.activeDraftId, null);
    assert.equal((await first.call('draft.get')).body.result.draft, null);

    const draft = await newDraft(first);
    const saved = await first.call('draft.save', {
      id: draft.id,
      expectedRevision: draft.revision,
      patch: { markdown: '# 保存', themeId: 'lapis', themeParams: { primaryColor: '#123456', fontSize: 18 }, linkToFootnote: false },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await first.stop();

    const second = await host(root);
    const list = await second.call('draft.list');
    assert.equal(list.body.result.drafts.length, 1);
    assert.equal(list.body.result.activeDraftId, draft.id);
    assert.equal(list.body.result.drafts[0].title, '保存');
    const got = await second.call('draft.get');
    assert.equal(got.body.result.draft.markdown, '# 保存');
    assert.equal(got.body.result.draft.themeId, 'lapis');
    assert.deepEqual(got.body.result.draft.themeParams, { primaryColor: '#123456', fontSize: 18 });
    assert.equal(got.body.result.draft.linkToFootnote, false);
    await second.stop();
  });

  it('creates a new draft without overwriting the old one and inherits its style', async () => {
    const h = await host(path.join(tmp, 's5'));
    const first = await newDraft(h);
    await h.call('draft.save', { id: first.id, expectedRevision: first.revision, patch: { markdown: '# 文章 A', themeId: 'orangeheart' } });
    const second = await newDraft(h);
    assert.notEqual(second.id, first.id);
    assert.equal(second.themeId, 'orangeheart');
    assert.equal(second.markdown, '');
    assert.equal(second.title, '未命名文章');

    const list = await h.call('draft.list');
    assert.equal(list.body.result.drafts.length, 2);
    assert.equal(list.body.result.activeDraftId, second.id);
    const old = await h.call('draft.get', { id: first.id });
    assert.equal(old.body.result.draft.markdown, '# 文章 A');
    await h.stop();
  });

  it('patch-saves style without touching markdown and keeps increments separate', async () => {
    const h = await host(path.join(tmp, 's6'));
    const draft = await newDraft(h);
    const afterMd = await h.call('draft.save', { expectedRevision: draft.revision, patch: { markdown: '# 标题\n\n正文' } });
    assert.equal(afterMd.body.result.draft.title, '标题', 'auto title derives from markdown');
    const afterStyle = await h.call('draft.save', {
      expectedRevision: afterMd.body.result.draft.revision,
      patch: { themeId: 'lapis', themeParams: { primaryColor: '#0a0a0a', fontSize: 16 }, linkToFootnote: false },
    });
    assert.equal(afterStyle.status, 200);
    assert.equal(afterStyle.body.result.draft.markdown, '# 标题\n\n正文');
    assert.equal(afterStyle.body.result.draft.themeId, 'lapis');
    assert.equal(afterStyle.body.result.draft.revision, afterMd.body.result.draft.revision + 1);
    await h.stop();
  });

  it('lets only one of two concurrent saves with the same revision win', async () => {
    const h = await host(path.join(tmp, 's3'));
    const draft = await newDraft(h);
    const results = await Promise.all([
      h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { markdown: 'a' } }),
      h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { markdown: 'b' } }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    const conflict = results.find((r) => r.status === 409);
    assert.equal(conflict.body.error.code, 'DRAFT_CONFLICT');
    assert.ok(conflict.body.error.details.currentDraft, 'conflict carries the latest draft');
    await h.stop();
  });

  it('rejects saving a deleted draft with NOT_FOUND and records no partial content', async () => {
    const h = await host(path.join(tmp, 's7'));
    const draft = await newDraft(h);
    const removed = await h.call('draft.delete', { id: draft.id, expectedRevision: draft.revision });
    assert.equal(removed.status, 200);
    const save = await h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { markdown: 'x' } });
    assert.equal(save.status, 404);
    assert.equal(save.body.error.code, 'NOT_FOUND');
    assert.deepEqual(removed.body.result, { drafts: [], activeDraftId: null });
    await h.stop();
  });

  it('deletes the active draft and falls back to the most recent remaining draft; last delete empties library', async () => {
    const h = await host(path.join(tmp, 's8'));
    const a = await newDraft(h, { title: 'A' });
    const b = await newDraft(h, { title: 'B' });
    const c = await newDraft(h, { title: 'C' });
    // 让 A 成为最近更新的一份
    await new Promise((r) => setTimeout(r, 5));
    const savedA = await h.call('draft.save', { id: a.id, expectedRevision: a.revision, patch: { markdown: '# A1' } });
    assert.equal(savedA.status, 200);
    const aRevision = savedA.body.result.draft.revision;

    // 当前活动是 C；删除 C 后应回落到最近更新的 A
    const delC = await h.call('draft.delete', { id: c.id, expectedRevision: c.revision });
    assert.equal(delC.status, 200, JSON.stringify(delC.body));
    assert.equal(delC.body.result.activeDraftId, a.id);
    assert.deepEqual(delC.body.result.drafts.map((d) => d.id).sort(), [a.id, b.id].sort());

    // 删除非活动的 B：活动指针不变
    const delB = await h.call('draft.delete', { id: b.id, expectedRevision: b.revision });
    assert.equal(delB.body.result.activeDraftId, a.id);
    assert.deepEqual(delB.body.result.drafts.map((d) => d.id), [a.id]);

    // 删除最后一份：库为空，活动指针为 null
    const delA = await h.call('draft.delete', { id: a.id, expectedRevision: aRevision });
    assert.deepEqual(delA.body.result, { drafts: [], activeDraftId: null });
    const got = await h.call('draft.get');
    assert.equal(got.body.result.draft, null);
    await h.stop();
  });

  it('renames a draft manually and keeps the manual title when markdown changes', async () => {
    const h = await host(path.join(tmp, 's9'));
    const draft = await newDraft(h);
    const saved = await h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { markdown: '# 自动标题' } });
    const renamed = await h.call('draft.rename', { id: draft.id, expectedRevision: saved.body.result.draft.revision, title: '  年终总结  ' });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.result.draft.title, '年终总结');
    assert.equal(renamed.body.result.draft.titleMode, 'manual');
    const styled = await h.call('draft.save', { id: draft.id, expectedRevision: renamed.body.result.draft.revision, patch: { markdown: '# 另一个自动标题' } });
    assert.equal(styled.body.result.draft.title, '年终总结');
    const empty = await h.call('draft.rename', { id: draft.id, expectedRevision: styled.body.result.draft.revision, title: '   ' });
    assert.equal(empty.status, 400);
    await h.stop();
  });

  it('persists preview device preference separately and returns it in list/get', async () => {
    const root = path.join(tmp, 's10');
    const h = await host(root);
    const saved = await h.call('prefs.save', { previewDeviceId: 'pc-narrow' });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.result.ui.previewDeviceId, 'pc-narrow');
    assert.equal((await h.call('draft.list')).body.result.ui.previewDeviceId, 'pc-narrow');
    assert.equal((await h.call('draft.get')).body.result.ui.previewDeviceId, 'pc-narrow');
    await h.stop();
    const again = await host(root);
    assert.equal((await again.call('draft.list')).body.result.ui.previewDeviceId, 'pc-narrow');
    await again.stop();
    const bad = await host(path.join(tmp, 's10b'));
    const rejected = await bad.call('prefs.save', { previewDeviceId: '' });
    assert.equal(rejected.status, 400);
    await bad.stop();
  });

  it('rejects markdown beyond maxSourceBytes without truncating or writing', async () => {
    const h = await host(path.join(tmp, 's11'), { maxSourceBytes: 2048 });
    const draft = await newDraft(h);
    const oversized = 'x'.repeat(4096);
    const res = await h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { markdown: oversized } });
    assert.equal(res.body.ok, false);
    assert.equal(res.body.error.code, 'SOURCE_TOO_LARGE');
    const got = await h.call('draft.get', { id: draft.id });
    assert.equal(got.body.result.draft.markdown, '');
    assert.equal(got.body.result.draft.revision, draft.revision);
    await h.stop();
  });

  it('rejects unknown theme and invalid theme params on save', async () => {
    const h = await host(path.join(tmp, 's12'));
    const draft = await newDraft(h);
    const badTheme = await h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { themeId: 'nope' } });
    assert.equal(badTheme.status, 400);
    assert.equal(badTheme.body.error.code, 'UNKNOWN_THEME');
    const badColor = await h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { themeParams: { primaryColor: 'red' } } });
    assert.equal(badColor.body.error.code, 'INVALID_THEME_PARAM');
    const badSize = await h.call('draft.save', { id: draft.id, expectedRevision: draft.revision, patch: { themeParams: { fontSize: 99 } } });
    assert.equal(badSize.body.error.code, 'INVALID_THEME_PARAM');
    assert.equal((await h.call('draft.get', { id: draft.id })).body.result.draft.revision, draft.revision);
    await h.stop();
  });

  it('migrates a v1 single draft into the library once, preserving content and style', async () => {
    const root = path.join(tmp, 's13');
    await writeV1Unit(root, V1_DRAFT);
    const h = await host(root);
    const list = await h.call('draft.list');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.equal(list.body.result.drafts.length, 1);
    assert.equal(list.body.result.activeDraftId, 'legacy-1');
    const draft = (await h.call('draft.get')).body.result.draft;
    assert.equal(draft.id, 'legacy-1');
    assert.equal(draft.markdown, V1_DRAFT.markdown);
    assert.equal(draft.sourcePath, V1_DRAFT.sourcePath);
    assert.equal(draft.themeId, 'lapis');
    assert.deepEqual(draft.themeParams, V1_DRAFT.themeParams);
    assert.equal(draft.linkToFootnote, false);
    assert.equal(draft.title, '旧文章');
    assert.equal(draft.revision, 7);
    await h.stop();

    const onDisk = JSON.parse(await fs.readFile(path.join(root, 'wechat_article.json'), 'utf8'));
    assert.equal(onDisk.unit.version, 2, 'migrated file is stamped v2');
    assert.equal(onDisk.global.schemaVersion, 2);
    assert.equal(onDisk.global.activeDraftId, 'legacy-1');
    assert.ok(onDisk.tables.drafts['legacy-1']);

    const again = await host(root);
    const list2 = await again.call('draft.list');
    assert.equal(list2.body.result.drafts.length, 1, 'reopening does not duplicate the migrated draft');
    assert.equal((await again.call('draft.get')).body.result.draft.markdown, V1_DRAFT.markdown);
    await again.stop();
  });

  it('re-entering a partially migrated v1 store overwrites the same legacy record without duplicates', async () => {
    const root = path.join(tmp, 's14');
    // 模拟上次迁移已写入草案记录但未替换全局指针：表里已有一份 legacy-1 记录。
    await writeV1Unit(root, V1_DRAFT, {
      drafts: {
        'legacy-1': {
          id: 'legacy-1', title: '旧文章', titleMode: 'auto', markdown: V1_DRAFT.markdown,
          sourcePath: V1_DRAFT.sourcePath, themeId: 'lapis', themeParams: V1_DRAFT.themeParams,
          linkToFootnote: false, createdAt: V1_DRAFT.updatedAt, updatedAt: V1_DRAFT.updatedAt, revision: 7,
        },
      },
    });
    const h = await host(root);
    const list = await h.call('draft.list');
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.equal(list.body.result.drafts.length, 1);
    assert.equal(list.body.result.activeDraftId, 'legacy-1');
    assert.equal((await h.call('draft.get')).body.result.draft.markdown, V1_DRAFT.markdown);
    await h.stop();
  });

  it('fails to open a corrupted store without overwriting it', async () => {
    const root = path.join(tmp, 's4');
    await fs.mkdir(root, { recursive: true });
    const file = path.join(root, 'wechat_article.json');
    await fs.writeFile(file, '{ not json', 'utf8');
    const h = await host(root);
    for (const action of ['draft.list', 'draft.get']) {
      const res = await h.call(action);
      assert.equal(res.body.ok, false, action);
      assert.equal(res.body.error.code, 'STORAGE_UNAVAILABLE', action);
    }
    const save = await h.call('draft.save', { expectedRevision: 1, patch: { markdown: 'x' } });
    assert.equal(save.body.error.code, 'STORAGE_UNAVAILABLE');
    assert.equal(await fs.readFile(file, 'utf8'), '{ not json');
    assert.equal((await h.call('themes.list')).status, 200);
    await h.stop();
  });

  it('opens a new local file as a new bound draft and asks before replacing an already bound draft', async () => {
    const root = path.join(tmp, 's15');
    const mdDir = path.join(tmp, 's15-md');
    await fs.mkdir(mdDir, { recursive: true });
    const mdPath = path.join(mdDir, 'article.md');
    const diskA = '# 磁盘标题\n\n磁盘内容 A';
    await fs.writeFile(mdPath, diskA, 'utf8');
    const realMdPath = await fs.realpath(mdPath);

    const h = await host(root);
    const existing = await newDraft(h);
    await h.call('draft.save', { id: existing.id, expectedRevision: existing.revision, patch: { markdown: '# 已有草稿' } });

    const opened = await h.call('file.open', { path: mdPath });
    assert.equal(opened.status, 200, JSON.stringify(opened.body));
    assert.equal(opened.body.result.status, 'created');
    const boundId = opened.body.result.draftId;
    assert.notEqual(boundId, existing.id);
    assert.equal(opened.body.result.path, realMdPath);
    assert.equal(opened.body.result.draft.markdown, diskA);
    assert.equal(opened.body.result.draft.sourcePath, realMdPath);
    assert.equal(opened.body.result.draft.themeId, existing.themeId, 'new bound draft inherits current style');
    assert.equal((await h.call('draft.list')).body.result.drafts.length, 2);

    // 在草稿中自动保存一些内容，磁盘内容随后被外部修改
    const saved = await h.call('draft.save', { id: boundId, expectedRevision: opened.body.result.draft.revision, patch: { markdown: '# 草稿里的更新内容' } });
    assert.equal(saved.status, 200);
    await fs.writeFile(mdPath, '# 外部新内容\n\n磁盘 B', 'utf8');

    const again = await h.call('file.open', { path: mdPath });
    assert.equal(again.status, 200);
    assert.equal(again.body.result.status, 'existing');
    assert.equal(again.body.result.draftId, boundId);
    assert.equal(again.body.result.draft.markdown, '# 草稿里的更新内容', 'existing saved draft is not silently overwritten');
    assert.equal(again.body.result.file.content, '# 外部新内容\n\n磁盘 B');
    assert.equal(await fs.readFile(mdPath, 'utf8'), '# 外部新内容\n\n磁盘 B', 'disk untouched');
    const listAfterProbe = await h.call('draft.list');
    assert.equal(listAfterProbe.body.result.drafts.length, 2, 'probing creates no new draft');

    // 选择继续编辑草稿：仅激活，不写盘、不改草稿
    await h.call('draft.setActive', { id: existing.id });
    const resume = await h.call('file.open', { path: mdPath, resolution: 'draft' });
    assert.equal(resume.body.result.draftId, boundId);
    assert.equal(resume.body.result.draft.markdown, '# 草稿里的更新内容');
    assert.equal((await h.call('draft.list')).body.result.activeDraftId, boundId);
    assert.equal(await fs.readFile(mdPath, 'utf8'), '# 外部新内容\n\n磁盘 B');

    // 选择读取磁盘最新内容：替换现有草稿正文，不新建
    const reload = await h.call('file.open', { path: mdPath, resolution: 'disk', expectedRevision: resume.body.result.draft.revision });
    assert.equal(reload.status, 200, JSON.stringify(reload.body));
    assert.equal(reload.body.result.draftId, boundId);
    assert.equal(reload.body.result.draft.markdown, '# 外部新内容\n\n磁盘 B');
    assert.equal((await h.call('draft.list')).body.result.drafts.length, 2, 'reload updates the bound draft in place');
    assert.equal(await fs.readFile(mdPath, 'utf8'), '# 外部新内容\n\n磁盘 B');
    await h.stop();
  });

});

describe('source file version and last used style', () => {
  async function setupFile(name, content) {
    const dir = path.join(tmp, `${name}-md`);
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, 'article.md');
    await fs.writeFile(file, content, 'utf8');
    return fs.realpath(file);
  }

  it('saves back to the source file after a restart, without bumping the draft revision', async () => {
    const root = path.join(tmp, 'v1');
    const mdPath = await setupFile('v1', '# 原文');
    const first = await host(root);
    const opened = (await first.call('file.open', { path: mdPath })).body.result;
    assert.ok(opened.draft.sourceVersion, 'opening records the file version');
    const edited = (await first.call('draft.save', { id: opened.draftId, expectedRevision: opened.draft.revision, patch: { markdown: '# 修改后' } })).body.result.draft;
    await first.stop();

    const second = await host(root);
    const draft = (await second.call('draft.get', { id: opened.draftId })).body.result.draft;
    const saved = await second.call('file.save', { path: mdPath, content: draft.markdown, expectedVersion: draft.sourceVersion, draftId: draft.id });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(await fs.readFile(mdPath, 'utf8'), '# 修改后');
    assert.equal(saved.body.result.draft.revision, edited.revision);
    assert.notEqual(saved.body.result.draft.sourceVersion, draft.sourceVersion);
    const again = await second.call('file.save', { path: mdPath, content: '# 再改', expectedVersion: saved.body.result.draft.sourceVersion, draftId: draft.id });
    assert.equal(again.status, 200);
    await second.stop();
  });

  it('refuses to overwrite external changes, also after choosing to keep editing the draft', async () => {
    const mdPath = await setupFile('v2', '# 原文');
    const h = await host(path.join(tmp, 'v2'));
    const opened = (await h.call('file.open', { path: mdPath })).body.result;
    await fs.writeFile(mdPath, '# 外部改动', 'utf8');
    const kept = (await h.call('file.open', { path: mdPath, resolution: 'draft' })).body.result.draft;
    assert.equal(kept.sourceVersion, opened.draft.sourceVersion);
    const res = await h.call('file.save', { path: mdPath, content: '# 覆盖', expectedVersion: kept.sourceVersion, draftId: kept.id });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'STALE_VERSION');
    assert.equal(await fs.readFile(mdPath, 'utf8'), '# 外部改动');

    const reloaded = (await h.call('file.open', { path: mdPath, resolution: 'disk', expectedRevision: kept.revision })).body.result.draft;
    const ok = await h.call('file.save', { path: mdPath, content: '# 之后', expectedVersion: reloaded.sourceVersion, draftId: reloaded.id });
    assert.equal(ok.status, 200);
    await h.stop();
  });

  it('gives a versionless legacy draft a version when the user reopens its file', async () => {
    const mdPath = await setupFile('v3', '# 磁盘');
    const root = path.join(tmp, 'v3');
    await writeV1Unit(root, { ...V1_DRAFT, sourcePath: mdPath });
    const h = await host(root);
    assert.equal((await h.call('draft.get')).body.result.draft.sourceVersion, undefined);
    const resumed = (await h.call('file.open', { path: mdPath, resolution: 'draft' })).body.result.draft;
    assert.ok(resumed.sourceVersion);
    assert.equal(resumed.markdown, V1_DRAFT.markdown);
    await h.stop();
  });

  it('binds save-as to the chosen draft only and rejects a path that does not match the draft', async () => {
    const mdPath = await setupFile('v4', '# 原文');
    const h = await host(path.join(tmp, 'v4'));
    const a = await newDraft(h);
    const b = await newDraft(h);
    const target = path.join(path.dirname(mdPath), 'copy.md');
    const res = await h.call('file.saveAs', { path: target, content: '# A', draftId: a.id });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.result.draft.sourcePath, res.body.result.path);
    assert.ok(res.body.result.draft.sourceVersion);
    assert.equal((await h.call('draft.list')).body.result.activeDraftId, b.id, 'active draft unchanged');
    const wrong = await h.call('file.save', { path: mdPath, content: 'x', expectedVersion: res.body.result.version, draftId: a.id });
    assert.equal(wrong.status, 400);
    assert.equal(await fs.readFile(mdPath, 'utf8'), '# 原文');
    await h.stop();
  });

  it('reuses the last saved style after the library is emptied and the host restarts', async () => {
    const root = path.join(tmp, 'v5');
    const first = await host(root);
    const draft = await newDraft(first);
    const styled = (await first.call('draft.save', {
      id: draft.id,
      expectedRevision: draft.revision,
      patch: { themeId: 'lapis', themeParams: { primaryColor: '#123456', fontSize: 17 }, linkToFootnote: false },
    })).body.result.draft;
    await first.call('draft.delete', { id: draft.id, expectedRevision: styled.revision });
    await first.stop();

    const second = await host(root);
    const fresh = await newDraft(second);
    assert.equal(fresh.themeId, 'lapis');
    assert.deepEqual(fresh.themeParams, { primaryColor: '#123456', fontSize: 17 });
    assert.equal(fresh.linkToFootnote, false);
    await second.stop();
  });
});

describe('stores written by 0.3.0', () => {
  it('opens a v2 unit that has neither sourceVersion nor lastStyle', async () => {
    const root = path.join(tmp, 'v6');
    await fs.mkdir(root, { recursive: true });
    const record = {
      id: 'draft-old', title: '旧稿', titleMode: 'auto', markdown: '# 旧稿', sourcePath: '/tmp/old.md',
      themeId: 'orangeheart', themeParams: {}, linkToFootnote: true,
      createdAt: V1_DRAFT.updatedAt, updatedAt: V1_DRAFT.updatedAt, revision: 3,
    };
    await fs.writeFile(path.join(root, 'wechat_article.json'), JSON.stringify({
      unit: { name: 'wechat_article', version: 2 },
      global: { schemaVersion: 2, activeDraftId: 'draft-old', ui: { previewDeviceId: 'pc-wide' }, updatedAt: V1_DRAFT.updatedAt },
      tables: { drafts: { 'draft-old': record } },
    }), 'utf8');
    const h = await host(root);
    const got = await h.call('draft.get');
    assert.equal(got.status, 200, JSON.stringify(got.body));
    assert.equal(got.body.result.draft.markdown, '# 旧稿');
    assert.equal(got.body.result.ui.previewDeviceId, 'pc-wide');
    await h.stop();
  });
});

describe('choosing folders', () => {
  const picker = (capability) => ({ capability: () => capability });

  it('uses the native system dialog, including cancel', async () => {
    let next = '/tmp/chosen';
    const h = await host(path.join(tmp, 'f1'), {}, picker({ kind: 'native', pick: async () => next }));
    assert.deepEqual((await h.call('folder.pick')).body.result, { kind: 'native', path: '/tmp/chosen' });
    next = null;
    assert.deepEqual((await h.call('folder.pick')).body.result, { kind: 'native', path: null });
    await h.stop();
  });

  it('browses folders when the host only offers a browse picker, hiding dot folders', async () => {
    const asked = [];
    const h = await host(path.join(tmp, 'f2'), {}, picker({
      kind: 'browse',
      async list(target) {
        asked.push(target);
        return {
          path: '/home/u', home: '/home/u', truncated: false,
          crumbs: [{ name: 'u', path: '/home/u', hidden: false }],
          entries: [{ name: 'docs', path: '/home/u/docs', hidden: false }, { name: '.git', path: '/home/u/.git', hidden: true }],
        };
      },
    }));
    assert.deepEqual((await h.call('folder.pick')).body.result, { kind: 'browse' });
    const listing = (await h.call('folder.browse', { path: '/home/u' })).body.result;
    assert.deepEqual(listing.entries, [{ name: 'docs', path: '/home/u/docs' }]);
    assert.deepEqual(asked, ['/home/u']);
    await h.stop();
  });

  it('reports an unavailable picker without failing other actions', async () => {
    const h = await host(path.join(tmp, 'f3'));
    assert.deepEqual((await h.call('folder.pick')).body.result, { kind: 'unavailable' });
    assert.equal((await h.call('folder.browse')).body.error.code, 'HOST_UNSUPPORTED');
    await h.stop();
  });

  it('lists only the markdown files directly inside the folder, newest first', async () => {
    const dir = path.join(tmp, 'f4-md');
    await fs.mkdir(path.join(dir, 'sub'), { recursive: true });
    await fs.writeFile(path.join(dir, 'old.md'), 'old');
    await fs.utimes(path.join(dir, 'old.md'), new Date('2026-01-01'), new Date('2026-01-01'));
    await fs.writeFile(path.join(dir, 'new.MARKDOWN'), 'newer');
    await fs.writeFile(path.join(dir, '.hidden.md'), 'x');
    await fs.writeFile(path.join(dir, 'note.txt'), 'x');
    await fs.writeFile(path.join(dir, 'sub', 'deep.md'), 'x');
    await fs.symlink(path.join(dir, 'old.md'), path.join(dir, 'link.md'));

    const h = await host(path.join(tmp, 'f4'));
    const res = (await h.call('folder.files', { path: dir })).body.result;
    assert.equal(res.path, await fs.realpath(dir));
    assert.deepEqual(res.files.map((f) => f.name), ['new.MARKDOWN', 'old.md']);
    assert.equal(res.files[0].sizeBytes, 5);
    assert.equal(res.truncated, false);
    assert.equal((await h.call('folder.files', { path: 'relative' })).status, 400);
    assert.equal((await h.call('folder.files', { path: path.join(dir, 'missing') })).status, 404);
    await h.stop();
  });
});
