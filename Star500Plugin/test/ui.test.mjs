import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const requireFromNode = createRequire(import.meta.url);
const data = JSON.parse(await readFile(join(root, 'src/data/curated.json'), 'utf8'));
const installData = JSON.parse(await readFile(join(root, 'src/data/install-commands.json'), 'utf8'));

async function mount({ pluginManager } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="app"></div></body></html>', {
    url: 'http://127.0.0.1/',
    pretendToBeVisual: true, runScripts: 'outside-only',
  });
  const { window } = dom;
  for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Event', 'Node', 'getComputedStyle', 'MutationObserver']) {
    if (globalThis[k] === undefined && window[k] !== undefined) globalThis[k] = window[k];
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let loaded;
  window.__ModuleLoader__ = { load: (def) => { loaded = def; } };
  const clientCode = await readFile(join(root, 'lib/client.js'), 'utf8');
  vm.runInContext(clientCode, dom.getInternalVMContext(), { filename: 'lib/client.js' });
  const React = requireFromNode('react');
  const jsxRuntime = requireFromNode('react/jsx-runtime');
  const plugin = loaded.factory((name) => {
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return jsxRuntime;
    throw new Error('unexpected require ' + name);
  });

  const registrations = [];
  const selected = [];
  const slots = {
    inject: (_name, cb) => cb(),
    register: (options, component) => {
      registrations.push({ options, component });
      return () => {};
    },
  };
  const ctx = {
    slots,
    effect: (fn) => fn(),
    get: (name) => {
      if (name === 'layout') return { selectPanel: (id) => selected.push(id) };
      if (name === 'remote.pluginManager') return pluginManager;
      return undefined;
    },
  };
  plugin.apply(ctx);

  const ReactDOMClient = requireFromNode('react-dom/client');
  const panel = registrations.find((r) => r.options.name === 'main');
  const { act } = React;
  let rootHandle;
  await act(async () => {
    rootHandle = ReactDOMClient.createRoot(window.document.getElementById('app'));
    rootHandle.render(React.createElement(panel.component, {}));
  });
  return { window, document: window.document, registrations, selected, act, React };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

test('client registers 精选插件 sidebar entry and main panel', async () => {
  const { registrations, document } = await mount();
  const main = registrations.find((r) => r.options.name === 'main');
  const side = registrations.find((r) => r.options.name === 'sidebar.panellist');
  assert.ok(main, 'main panel registered');
  assert.equal(main.options.key, 'star500-curated');
  assert.ok(side, 'sidebar entry registered');
  assert.equal(side.options.id, 'star500-curated');
  assert.equal(side.options.label(), '精选插件');
  assert.ok(document.getElementById('dsh-star500-plugin-style'), 'style installed');
});

test('panel shows title, update time and 141 cards with rank, name, category, plain description, install button, footer stars and GitHub link', async () => {
  const { document } = await mount();
  assert.equal(document.querySelector('.s500-title').textContent, '精选插件');
  assert.equal(
    document.querySelector('.s500-subtitle').textContent,
    'GitHub Stars > 500 的 DeepSeek Harness 插件，共 141 个，按 Star 排名排列。数据来源：docs/dsh-star-top500-2026-12-14.csv，更新时间：2026-12-14 10:19',
  );
  const cards = [...document.querySelectorAll('.s500-card')];
  assert.equal(cards.length, 141);
  assert.deepEqual(cards.map((c) => Number(c.dataset.rank)), data.plugins.map((p) => p.rank));
  for (const [i, card] of cards.entries()) {
    const p = data.plugins[i];
    assert.equal(card.querySelector('.s500-rank').textContent, '#' + p.rank);
    assert.equal(card.querySelector('.s500-name').textContent, p.name);
    // 头部不再显示 star 数，star 数移到卡片底部左侧。
    assert.equal(card.querySelector('.s500-card-head .s500-stars'), null);
    const foot = card.querySelector('.s500-card-foot');
    assert.equal(foot.firstElementChild.className, 's500-stars');
    assert.equal(foot.querySelector('.s500-stars').getAttribute('title'), 'GitHub Stars：' + p.stars);
    assert.equal(card.querySelector('.s500-tag').textContent, p.category);
    // 不展示「功能」，描述不带「描述」标签，直接显示简介原文。
    assert.equal(card.querySelector('.s500-feature'), null);
    assert.equal(card.querySelector('.s500-label'), null);
    assert.equal(card.querySelector('.s500-desc').textContent, p.description);
    assert.equal(card.textContent.includes('功能'), p.description.includes('功能') || p.name.includes('功能') || p.category.includes('功能'));
    // 「安装」按钮与名称在同一行（卡片头部右侧）。
    const install = card.querySelector('.s500-card-head > button.s500-install');
    assert.ok(install, 'install button in card header');
    assert.equal(install.textContent, '安装');
    assert.equal(card.querySelector('.s500-card-head').lastElementChild, install);
    // 不再展示「市场页面」链接；底部右侧只有「GitHub 仓库」跳转。
    const links = [...card.querySelectorAll('a')];
    assert.deepEqual(links.map((a) => a.getAttribute('href')), [p.repoUrl]);
    assert.equal(foot.lastElementChild, links[0]);
    assert.equal(card.textContent.includes('市场页面'), p.description.includes('市场页面') || p.name.includes('市场页面'));
    assert.equal(card.querySelector(`a[href="${p.marketUrl}"]`) !== null && p.marketUrl !== p.repoUrl, false);
    assert.ok(links.every((a) => a.getAttribute('rel') === 'noopener noreferrer' && a.getAttribute('target') === '_blank'));
  }
});

test('panel has no images, comments, recent additions or added date; no 功能 label; every card has one 安装 button', async () => {
  const { document } = await mount();
  const rootEl = document.querySelector('.s500-root');
  assert.equal(rootEl.querySelectorAll('img, picture, svg image').length, 0);
  // 简介原文里可能出现「评论」等词，因此只检查界面自身的控件与标签文本（排除卡片正文）。
  const clone = rootEl.cloneNode(true);
  for (const el of clone.querySelectorAll('.s500-desc, .s500-name')) el.remove();
  const chrome = clone.textContent + [...clone.querySelectorAll('[aria-label], [placeholder], [title]')].map((e) => (e.getAttribute('aria-label') || '') + (e.getAttribute('placeholder') || '') + (e.getAttribute('title') || '')).join(' ');
  for (const banned of ['评论', '最近收录', '收录日期', 'AI 搜索', '收藏', '赞助']) {
    assert.equal(chrome.includes(banned), false, 'must not contain ' + banned);
  }
  assert.equal(rootEl.querySelectorAll('textarea, form').length, 0);
  assert.equal(rootEl.querySelectorAll('button.s500-install').length, 141);
});

test('without pluginManager, clicking 安装 shows the market install commands and never claims installation', async () => {
  const { document, act } = await mount();
  const card = document.querySelector('.s500-card[data-rank="1"]');
  const p = data.plugins[0];
  await act(async () => { card.querySelector('.s500-install').click(); await tick(); });
  const panel = card.querySelector('.s500-install-panel');
  assert.ok(panel, 'install panel opened');
  assert.ok(panel.textContent.includes('未执行安装'));
  const cmds = [...panel.querySelectorAll('.s500-install-cmds code')].map((c) => c.textContent);
  assert.deepEqual(cmds, installData.commands[p.id].installCommands);
  assert.equal(panel.querySelector('.s500-install-confirm'), null);
  assert.equal(card.textContent.includes('已安装'), false);
  await act(async () => { panel.querySelector('.s500-install-cancel').click(); await tick(); });
  assert.equal(card.querySelector('.s500-install-panel'), null);
});

test('with pluginManager, 安装 asks for confirmation, then installs via installBundle and reports success', async () => {
  const calls = [];
  const pluginManager = {
    installBundle: async (spec, options) => {
      calls.push({ spec, options });
      return { ok: true, value: { changed: true, application: 'restart-required', bundle: spec, version: '1.2.0' } };
    },
  };
  const { document, act } = await mount({ pluginManager });
  const card = document.querySelector('.s500-card[data-rank="1"]');
  const p = data.plugins[0];
  await act(async () => { card.querySelector('.s500-install').click(); await tick(); });
  assert.equal(calls.length, 0, 'no install before confirmation');
  const panel = card.querySelector('.s500-install-panel');
  assert.ok(panel.textContent.includes(installData.commands[p.id].installSpec));
  await act(async () => { panel.querySelector('.s500-install-confirm').click(); await tick(); await tick(); });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].spec, installData.commands[p.id].installSpec);
  assert.equal(calls[0].options.enabled, true);
  const msg = card.querySelector('.s500-install-msg.is-ok');
  assert.ok(msg, 'success message');
  assert.ok(msg.textContent.startsWith('已安装'));
  assert.ok(msg.textContent.includes('需要重启'));
  assert.equal(card.querySelector('.s500-install').textContent, '已安装');
});

test('with pluginManager, a failed install is shown as failure with diagnostics', async () => {
  const pluginManager = {
    installBundle: async () => ({
      ok: true,
      value: {
        changed: false,
        application: 'failed',
        error: { code: 'operation-error', diagnostic: 'ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED' },
        pendingBuilds: ['some-pkg'],
      },
    }),
  };
  const { document, act } = await mount({ pluginManager });
  const card = document.querySelector('.s500-card[data-rank="3"]');
  await act(async () => { card.querySelector('.s500-install').click(); await tick(); });
  await act(async () => { card.querySelector('.s500-install-confirm').click(); await tick(); await tick(); });
  const err = card.querySelector('.s500-install-msg.is-error');
  assert.ok(err, 'failure message');
  assert.equal(err.getAttribute('role'), 'alert');
  assert.ok(err.textContent.includes('安装过程出错'));
  assert.ok(err.textContent.includes('ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED'));
  assert.ok(err.textContent.includes('some-pkg'));
  assert.equal(card.querySelector('.s500-install-msg.is-ok'), null);
  assert.equal(card.querySelector('.s500-install').textContent, '安装');
  assert.ok(card.querySelector('.s500-install-cmds'), 'manual commands offered after failure');
});

test('with pluginManager, a rejected remote call is shown as failure', async () => {
  const pluginManager = { installBundle: async () => ({ ok: false, error: { code: 'x', message: 'remote unavailable' } }) };
  const { document, act } = await mount({ pluginManager });
  const card = document.querySelector('.s500-card[data-rank="2"]');
  await act(async () => { card.querySelector('.s500-install').click(); await tick(); });
  await act(async () => { card.querySelector('.s500-install-confirm').click(); await tick(); await tick(); });
  const err = card.querySelector('.s500-install-msg.is-error');
  assert.ok(err.textContent.includes('remote unavailable'));
  assert.equal(card.querySelector('.s500-install').textContent, '安装');
});

test('category filter, search, combined filtering and empty state', async () => {
  const { document, act } = await mount();
  const chips = [...document.querySelectorAll('.s500-chip')];
  assert.equal(chips[0].textContent, '全部（141）');
  assert.equal(chips.length, 22);
  const memory = chips.find((c) => c.textContent.startsWith('记忆（'));
  assert.equal(memory.textContent, '记忆（13）');
  await act(async () => { memory.click(); await tick(); });
  let cards = [...document.querySelectorAll('.s500-card')];
  assert.equal(cards.length, 13);
  assert.ok(cards.every((c) => c.querySelector('.s500-tag').textContent === '记忆'));

  const all = document.querySelectorAll('.s500-chip')[0];
  await act(async () => { all.click(); await tick(); });
  const input = document.querySelector('.s500-search');
  const setValue = Object.getOwnPropertyDescriptor(document.defaultView.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setValue.call(input, 'archify');
    input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    await tick();
  });
  cards = [...document.querySelectorAll('.s500-card')];
  assert.ok(cards.length >= 1);
  assert.ok(cards.some((c) => c.dataset.rank === '1'));

  await act(async () => {
    setValue.call(input, 'zzz-no-such-plugin-zzz');
    input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    await tick();
  });
  assert.equal(document.querySelectorAll('.s500-card').length, 0);
  assert.equal(document.querySelector('.s500-empty').textContent, '没有匹配的插件');
});

test('return button switches main panel back to conversation', async () => {
  const { document, selected, act } = await mount();
  const back = document.querySelector('.s500-back');
  assert.equal(back.textContent, '返回对话');
  await act(async () => { back.click(); await tick(); });
  assert.deepEqual(selected, [null]);
});
