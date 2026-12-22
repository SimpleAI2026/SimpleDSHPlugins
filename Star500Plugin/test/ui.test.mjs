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

async function mount({ pluginManager, observeNetwork = false, setupWindow } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="app"></div></body></html>', {
    url: 'http://127.0.0.1/',
    pretendToBeVisual: true, runScripts: 'outside-only',
  });
  const { window } = dom;
  setupWindow?.(window);
  const network = [];
  if (observeNetwork) {
    for (const transport of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']) {
      window[transport] = function () {
        network.push(transport);
        throw new Error(`Unexpected ${transport} in curated panel`);
      };
    }
  }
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
  const rerender = () => act(async () => rootHandle.render(React.createElement(panel.component, {})));
  const unmount = () => act(async () => rootHandle.unmount());
  return { window, document: window.document, registrations, selected, act, React, network, rerender, unmount };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const setSearch = (document, value) => {
  const input = document.querySelector('.s500-search');
  Object.getOwnPropertyDescriptor(document.defaultView.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
};
const setPurpose = (document, value) => {
  document.querySelector(`.s500-chip[data-purpose="${value}"]`).click();
};
const filterTab = (document, label) => [...document.querySelectorAll('.s500-filter-tabs [role="tab"]')].find((tab) => tab.textContent === label);
const viewButton = (document, mode) => document.querySelector(`.s500-view-switch button:${mode === 'card' ? 'first' : 'last'}-child`);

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

test('panel shows title, update time and 204 cards with rank, name, category, plain description, install button, footer stars and GitHub link', async () => {
  const { document } = await mount();
  assert.equal(document.querySelector('.s500-title').textContent, '精选插件');
  assert.equal(
    document.querySelector('.s500-subtitle').textContent,
    'GitHub Stars > 500 的 DeepSeek Harness 插件，共 204 个，按 Star 排名排列。数据来源：docs/dsh-star-top500-2026-12-21.csv，更新时间：2026-12-21 17:03',
  );
  const cards = [...document.querySelectorAll('.s500-card')];
  assert.equal(cards.length, 204);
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
  assert.equal(rootEl.querySelectorAll('button.s500-install').length, 204);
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
  await act(async () => { filterTab(document, '市场分类').click(); });
  const chips = [...document.querySelectorAll('.s500-chip')];
  assert.equal(chips[0].textContent, '全部（204）');
  assert.equal(chips.length, 23);
  const memory = chips.find((c) => c.textContent.startsWith('记忆（'));
  assert.equal(memory.textContent, '记忆（19）');
  await act(async () => { memory.click(); await tick(); });
  let cards = [...document.querySelectorAll('.s500-card')];
  assert.equal(cards.length, 19);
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
  assert.ok(cards.some((c) => c.dataset.pluginId === 'tt-a1i/archify--integrations-deepseek-harness'));

  await act(async () => {
    setValue.call(input, 'zzz-no-such-plugin-zzz');
    input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    await tick();
  });
  assert.equal(document.querySelectorAll('.s500-card').length, 0);
  assert.equal(document.querySelector('.s500-empty p').textContent, '没有匹配的插件');
});

test('return button switches main panel back to conversation', async () => {
  const { document, selected, act } = await mount();
  const back = document.querySelector('.s500-back');
  assert.equal(back.textContent, '返回对话');
  await act(async () => { back.click(); await tick(); });
  assert.deepEqual(selected, [null]);
});

test('clicking a card opens a detail modal with more info; close button, Escape and backdrop close it', async () => {
  const calls = [];
  const pluginManager = { installBundle: async (spec) => { calls.push(spec); return { ok: true, value: { changed: true, application: 'applied' } }; } };
  const { document, window, act } = await mount({ pluginManager });
  assert.equal(document.querySelector('.s500-modal'), null);
  const card = document.querySelector('.s500-card[data-rank="1"]');
  const p = data.plugins[0];
  const info = installData.commands[p.id];
  assert.equal(card.getAttribute('tabindex'), '0');
  assert.equal(card.getAttribute('aria-haspopup'), 'dialog');
  card.focus();
  await act(async () => { card.querySelector('.s500-desc').click(); await tick(); });
  const modal = document.querySelector('.s500-modal');
  assert.ok(modal, 'modal opened by clicking card');
  assert.equal(modal.getAttribute('role'), 'dialog');
  assert.equal(modal.getAttribute('aria-modal'), 'true');
  assert.equal(modal.dataset.pluginId, p.id);
  assert.equal(document.getElementById(modal.getAttribute('aria-labelledby')).textContent, p.name);
  assert.equal(modal.querySelector('.s500-rank').textContent, '#' + p.rank);
  assert.equal(modal.querySelector('.s500-tag').textContent, p.category);
  assert.equal(modal.querySelector('.s500-modal-desc').textContent, p.description);
  const fields = Object.fromEntries([...modal.querySelectorAll('.s500-modal-fields > div')].map((d) => [d.querySelector('dt').textContent, d.querySelector('dd').textContent]));
  assert.equal(fields['Star 排名'], '#' + p.rank);
  assert.equal(fields['分类'], p.category);
  assert.equal(fields['GitHub Stars'], p.stars.toLocaleString('en-US'));
  assert.equal(fields['插件 ID'], p.id);
  assert.ok(fields['仓库地址'].startsWith(p.repoUrl));
  assert.equal(fields['安装标识'], info.installSpec);
  assert.ok(fields['安装来源']);
  const repo = modal.querySelector('.s500-modal-repo');
  assert.equal(repo.getAttribute('href'), p.repoUrl);
  assert.equal(repo.getAttribute('rel'), 'noopener noreferrer');
  assert.deepEqual([...modal.querySelectorAll('.s500-install-cmds code')].map((c) => c.textContent), info.installCommands);
  // 不恢复「市场页面」链接。
  assert.equal(modal.textContent.includes('市场页面'), false);
  assert.equal([...modal.querySelectorAll('a')].some((a) => a.getAttribute('href') === p.marketUrl && p.marketUrl !== p.repoUrl), false);
  // 打开弹窗不会触发安装。
  assert.equal(calls.length, 0);
  assert.equal(card.querySelector('.s500-install-panel'), null);
  // 打开后焦点在关闭按钮上。
  const close = modal.querySelector('.s500-modal-close');
  assert.equal(document.activeElement, close);

  // 关闭按钮
  await act(async () => { close.click(); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null);
  assert.equal(document.activeElement, card, 'focus returns to the card');

  // Escape
  await act(async () => { card.click(); await tick(); });
  assert.ok(document.querySelector('.s500-modal'));
  await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null);

  // 点击遮罩关闭；点击弹窗内容不关闭
  await act(async () => { card.click(); await tick(); });
  await act(async () => { document.querySelector('.s500-modal-desc').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })); await tick(); });
  assert.ok(document.querySelector('.s500-modal'), 'click inside modal keeps it open');
  await act(async () => { document.querySelector('.s500-modal-backdrop').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true })); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null);

  // 键盘 Enter 打开另一张卡片的详情
  const card5 = document.querySelector('.s500-card[data-rank="5"]');
  card5.focus();
  await act(async () => { card5.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await tick(); });
  assert.equal(document.querySelector('.s500-modal')?.dataset.pluginId, data.plugins[4].id);
  assert.equal(calls.length, 0);
});

test('clicking 安装, its confirmation UI, or the GitHub link does not open the detail modal', async () => {
  const calls = [];
  const pluginManager = { installBundle: async (spec) => { calls.push(spec); return { ok: true, value: { changed: true, application: 'applied' } }; } };
  const { document, window, act } = await mount({ pluginManager });
  const card = document.querySelector('.s500-card[data-rank="2"]');
  await act(async () => { card.querySelector('.s500-install').click(); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null, 'install button does not open modal');
  const panel = card.querySelector('.s500-install-panel');
  assert.ok(panel, 'install confirmation shown');
  await act(async () => { panel.querySelector('.s500-install-msg').click(); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null, 'click inside install panel does not open modal');
  await act(async () => { panel.querySelector('.s500-install-cancel').click(); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null);
  assert.equal(card.querySelector('.s500-install-panel'), null);

  await act(async () => { card.querySelector('.s500-install').click(); await tick(); });
  await act(async () => { card.querySelector('.s500-install-confirm').click(); await tick(); await tick(); });
  assert.equal(calls.length, 1);
  assert.equal(document.querySelector('.s500-modal'), null, 'confirm install does not open modal');
  await act(async () => { card.querySelector('.s500-install-panel').click(); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null);

  const link = card.querySelector('.s500-card-foot a');
  link.addEventListener('click', (e) => e.preventDefault());
  await act(async () => { link.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); await tick(); });
  assert.equal(document.querySelector('.s500-modal'), null, 'GitHub link does not open modal');

  // 卡片其它区域仍可打开详情，且不会再次触发安装
  await act(async () => { card.querySelector('.s500-name').click(); await tick(); });
  assert.equal(document.querySelector('.s500-modal')?.dataset.pluginId, data.plugins[1].id);
  assert.equal(calls.length, 1);
});

test('browsing, parent rerender and combined filtering never initiate network or Remote calls', async () => {
  const remote = [];
  const pluginManager = new Proxy({}, { get: (_, method) => (...args) => { remote.push([method, args]); } });
  const { window, document, act, rerender, unmount, network } = await mount({ pluginManager, observeNetwork: true });
  const witness = data.plugins.find((p) => p.id === 'yikart/AiToEarn--skills-dsh-plugin-aitoearn');
  const purposeTab = filterTab(document, '用途');
  const categoryTab = filterTab(document, '市场分类');
  const categoryChip = () => [...document.querySelectorAll('.s500-chip')].find((chip) => chip.textContent.startsWith(`${witness.category}（`));
  const selectByKey = (tab, key) => act(async () => {
    tab.focus();
    tab.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  const grid = document.querySelector('.s500-grid');
  const shown = () => Array.from(grid.children, (card) => card.dataset.pluginId);
  const initial = shown();
  assert.equal(purposeTab.getAttribute('aria-selected'), 'true');
  assert.ok(document.getElementById(categoryTab.getAttribute('aria-controls')).hidden);
  assert.equal(categoryChip(), undefined);
  assert.equal(document.querySelector('.s500-toolbar select'), null);
  assert.equal(viewButton(document, 'card').getAttribute('aria-pressed'), 'true');
  await act(async () => { viewButton(document, 'list').click(); });
  assert.equal(grid.dataset.view, 'list');
  assert.deepEqual(shown(), initial);
  await selectByKey(purposeTab, 'ArrowRight');
  assert.equal(document.activeElement, categoryTab);
  assert.equal(categoryTab.getAttribute('aria-selected'), 'true');
  assert.equal(purposeTab.tabIndex, -1);
  assert.ok(document.getElementById(purposeTab.getAttribute('aria-controls')).hidden);
  assert.equal(document.querySelector('.s500-chip[data-purpose]'), null);
  assert.deepEqual(shown(), initial);
  await act(async () => { categoryChip().click(); });
  await act(async () => { setSearch(document, witness.name); });
  const combined = shown();
  await selectByKey(categoryTab, 'ArrowLeft');
  assert.equal(document.activeElement, purposeTab);
  assert.deepEqual(shown(), combined);
  for (const purpose of ['writing-knowledge', 'automation-integration']) {
    await act(async () => { setPurpose(document, purpose); });
    assert.ok(shown().includes(witness.id));
  }
  const criteria = () => [...document.querySelectorAll('.s500-results-summary button')].map((item) => item.getAttribute('aria-label'));
  assert.deepEqual(criteria(), ['移除用途：自动化与集成', `移除市场分类：${witness.category}`]);
  const beforePureSwitch = shown();
  await selectByKey(purposeTab, 'ArrowRight');
  assert.deepEqual(shown(), beforePureSwitch);
  assert.deepEqual(criteria(), ['移除用途：自动化与集成', `移除市场分类：${witness.category}`]);
  await act(async () => { document.querySelector('.s500-results-summary button').click(); });
  assert.deepEqual(criteria(), [`移除市场分类：${witness.category}`]);
  assert.deepEqual(shown(), combined);
  await selectByKey(categoryTab, 'ArrowLeft');
  await act(async () => { setPurpose(document, 'safety-audit'); });
  assert.deepEqual(shown(), []);
  assert.ok(document.querySelector('.s500-empty'));
  await act(async () => { setPurpose(document, ''); });
  assert.deepEqual(shown(), combined);
  await act(async () => { setPurpose(document, 'automation-integration'); });
  await act(async () => { document.querySelector('.s500-results-summary button[aria-label^="移除市场分类"]').click(); });
  assert.deepEqual(criteria(), ['移除用途：自动化与集成']);
  assert.equal(document.querySelector('.s500-search').value, witness.name);
  await act(async () => { setSearch(document, 'zzz-no-match-zzz'); });
  await act(async () => {
    const reset = document.querySelector('.s500-empty button');
    reset.focus();
    reset.click();
  });
  assert.equal(document.activeElement, document.querySelector('.s500-search'));
  assert.equal(document.querySelector('.s500-search').value, '');
  assert.deepEqual(criteria(), []);
  assert.deepEqual(shown(), initial);
  assert.equal(purposeTab.getAttribute('aria-selected'), 'true');
  assert.equal(grid.dataset.view, 'list');
  const row = grid.firstElementChild;
  assert.ok(row.querySelector('.s500-card-foot a[href]'));
  await act(async () => { row.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  assert.equal(document.querySelector('.s500-modal').dataset.pluginId, row.dataset.pluginId);
  await act(async () => { document.querySelector('.s500-modal-close').click(); });
  await act(async () => { viewButton(document, 'card').click(); });
  assert.equal(grid.dataset.view, 'card');
  assert.equal(grid.firstElementChild, row);
  await rerender();
  document.querySelector('.s500-root').dispatchEvent(new window.Event('scroll'));
  assert.deepEqual(shown(), initial);
  assert.deepEqual(network, []);
  assert.deepEqual(remote, []);
  await unmount();
});

test('one in-flight install survives both layouts and filtering; a cancelled install can be retried', async () => {
  const calls = [];
  let finish;
  const pluginManager = { installBundle: (spec) => new Promise((resolve) => { calls.push(spec); finish = resolve; }) };
  const { document, act, unmount } = await mount({ pluginManager });
  const card = () => document.querySelector('.s500-card[data-rank="1"]');
  await act(async () => { card().querySelector('.s500-install').click(); });
  await act(async () => {
    const confirm = card().querySelector('.s500-install-confirm');
    confirm.click();
    confirm.click();
  });
  await act(async () => { viewButton(document, 'list').click(); });
  assert.equal(card().querySelector('.s500-install').textContent, '安装中…');
  await act(async () => { setSearch(document, 'no-such-plugin-zz'); });
  assert.equal(card(), null);
  await act(async () => { setSearch(document, ''); });
  assert.equal(card().querySelector('.s500-install').disabled, true);
  assert.equal(calls.length, 1);
  await act(async () => { finish({ ok: true, value: { application: 'cancelled' } }); });
  assert.match(card().querySelector('[role="alert"]').textContent, /已取消/);
  await act(async () => { card().querySelector('.s500-install-confirm').click(); });
  assert.equal(calls.length, 2);
  await act(async () => { finish({ ok: true, value: { application: 'applied' } }); });
  await act(async () => { card().querySelector('.s500-install-cancel').click(); });
  await act(async () => { viewButton(document, 'card').click(); });
  assert.equal(card().querySelector('.s500-install').textContent, '已安装');
  assert.equal(calls.length, 2);
  await unmount();
});

test('switch restores a reading anchor once; rerender and empty results keep the scroll container', async () => {
  const { document, window, act, rerender, unmount } = await mount();
  const host = document.querySelector('.s500-root');
  const grid = document.querySelector('.s500-grid');
  const toolbar = document.querySelector('.s500-toolbar');
  const rect = (y, height) => new window.DOMRect(0, y, 280, height);
  host.getBoundingClientRect = () => rect(0, 240);
  toolbar.getBoundingClientRect = () => rect(0, 40);
  grid.getBoundingClientRect = () => rect(80 - host.scrollTop, 5000);
  Object.defineProperties(host, { scrollHeight: { value: 5000 }, clientHeight: { value: 240 } });
  for (const [i, card] of [...grid.children].entries()) {
    card.getBoundingClientRect = () => {
      const height = grid.dataset.view === 'card' ? 100 : 50;
      return rect(80 + i * height - host.scrollTop, height);
    };
  }
  host.scrollTop = 260;
  await rerender();
  assert.equal(host.scrollTop, 260);
  await act(async () => { viewButton(document, 'list').click(); });
  assert.equal(host.scrollTop, 160);
  assert.equal(document.querySelector('.s500-root'), host);
  await act(async () => { host.scrollTop = 225; viewButton(document, 'list').click(); });
  assert.equal(host.scrollTop, 225);
  await act(async () => { setSearch(document, 'no-such-plugin-zz'); });
  assert.equal(document.querySelector('.s500-grid'), grid);
  assert.ok(document.querySelector('.s500-empty'));
  assert.equal(host.scrollTop, 40);
  await unmount();
});

test('icon buttons have accessible names and only the selected view is pressed', async () => {
  const { document, window, act, unmount } = await mount();
  const card = viewButton(document, 'card');
  const list = viewButton(document, 'list');
  for (const [button, label] of [[card, '卡片视图'], [list, '列表视图']]) {
    assert.equal(button.type, 'button');
    assert.equal(button.tabIndex, 0);
    assert.equal(button.getAttribute('aria-label'), label);
    assert.equal(button.dataset.tooltip, label);
    assert.equal(button.textContent.trim(), '');
    assert.equal(button.querySelector('svg').getAttribute('aria-hidden'), 'true');
  }
  assert.equal(card.getAttribute('aria-pressed'), 'true');
  await act(async () => { list.focus(); });
  assert.equal(document.activeElement, list);
  await act(async () => { list.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  assert.equal(list.parentElement.dataset.tipDismissed, 'true');
  await act(async () => { card.focus(); });
  assert.equal(list.parentElement.dataset.tipDismissed, undefined);
  await act(async () => { list.focus(); list.click(); }); // Native button activation; JSDOM does not synthesize it from Enter.
  assert.equal(card.getAttribute('aria-pressed'), 'false');
  assert.equal(list.getAttribute('aria-pressed'), 'true');
  assert.equal(document.activeElement, list);
  assert.equal(document.querySelector('.s500-grid').dataset.view, 'list');
  await unmount();
});

test('pure tab switch preserves the reading anchor across filter panels of different heights', async () => {
  const { document, window, act, rerender, unmount } = await mount();
  const host = document.querySelector('.s500-root');
  const grid = document.querySelector('.s500-grid');
  const toolbar = document.querySelector('.s500-toolbar');
  const purposeTab = filterTab(document, '用途');
  const categoryTab = filterTab(document, '市场分类');
  const firstGridTop = () => categoryTab.getAttribute('aria-selected') === 'true' ? 160 : 80;
  const rect = (y, height) => new window.DOMRect(0, y, 280, height);
  host.getBoundingClientRect = () => rect(0, 240);
  toolbar.getBoundingClientRect = () => rect(0, 40);
  grid.getBoundingClientRect = () => rect(firstGridTop() - host.scrollTop, 5000);
  Object.defineProperties(host, { scrollHeight: { value: 5000 }, clientHeight: { value: 240 } });
  const originalCards = [...grid.children];
  for (const [i, card] of originalCards.entries()) {
    card.getBoundingClientRect = () => rect(firstGridTop() + i * 100 - host.scrollTop, 100);
  }
  host.scrollTop = 260;
  const anchorCard = originalCards[2];
  const originalTop = anchorCard.getBoundingClientRect().top;
  await act(async () => {
    purposeTab.focus({ preventScroll: true });
    purposeTab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  });
  assert.equal(host.scrollTop, 340);
  assert.equal(anchorCard.getBoundingClientRect().top, originalTop);
  assert.deepEqual([...grid.children], originalCards);
  host.scrollTop = 350;
  await rerender();
  assert.equal(host.scrollTop, 350, 'ordinary rerender does not replay the tab anchor');
  await act(async () => { purposeTab.click(); });
  assert.equal(host.scrollTop, 270);
  await unmount();
});

test('card layout responds to content and width, with scrolling padding driven by the sticky toolbar', async () => {
  let width = 572;
  let toolbar = 36;
  const observers = new Set();
  const { document, window, act, unmount } = await mount({ setupWindow: (win) => {
    Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get() { return width; } });
    win.HTMLElement.prototype.getBoundingClientRect = function () {
      const height = this.matches('.s500-toolbar') ? toolbar :
        this.matches('.s500-card') ? (Number(this.dataset.rank) === 1 ? 80 : 200) + (this.querySelector('.s500-install-panel') ? 140 : 0) : 600;
      return new win.DOMRect(0, 0, width, height);
    };
    win.ResizeObserver = class {
      constructor(callback) { this.callback = callback; observers.add(this); }
      observe() {}
      disconnect() { observers.delete(this); }
    };
  } });
  const host = document.querySelector('.s500-root');
  const grid = document.querySelector('.s500-grid');
  const [first, second, third] = grid.children;
  assert.equal(grid.dataset.masonry, 'ready');
  assert.equal(first.style.getPropertyValue('--s500-card-top'), '0px');
  assert.equal(second.style.getPropertyValue('--s500-card-left'), '292px');
  assert.equal(third.style.getPropertyValue('--s500-card-top'), '92px');
  const notify = () => act(async () => {
    for (const observer of observers) observer.callback();
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
  });
  await act(async () => { first.querySelector('.s500-install').click(); });
  await notify();
  assert.equal(third.style.getPropertyValue('--s500-card-left'), '292px');
  assert.equal(third.style.getPropertyValue('--s500-card-top'), '212px');
  assert.equal(host.style.getPropertyValue('--s500-scroll-padding'), '42px');
  width = 460;
  toolbar = 95;
  await notify();
  assert.equal(grid.dataset.masonry, undefined);
  assert.equal(grid.style.getPropertyValue('--s500-card-width'), '');
  assert.equal(host.style.getPropertyValue('--s500-scroll-padding'), '101px');
  await act(async () => { viewButton(document, 'list').click(); });
  toolbar = 78;
  await notify();
  assert.equal(host.style.getPropertyValue('--s500-scroll-padding'), '84px');
  await unmount();
  assert.equal(observers.size, 0);
});

test('the longest bundled description is shown inline without a card clamp; only list elides', async () => {
  const { document, window, act, unmount } = await mount();
  const longest = data.plugins.reduce((a, b) => a.description.length > b.description.length ? a : b);
  const description = document.querySelector(`.s500-card[data-rank="${longest.rank}"] .s500-desc`);
  assert.equal(description.textContent, longest.description);
  let computed = window.getComputedStyle(description);
  assert.equal(computed.whiteSpace, 'pre-wrap');
  assert.equal(computed.overflowWrap, 'anywhere');
  assert.notEqual(computed.overflow, 'hidden');
  assert.equal(computed.getPropertyValue('-webkit-line-clamp'), '');
  await act(async () => { viewButton(document, 'list').click(); });
  computed = window.getComputedStyle(description);
  assert.equal(description.textContent, longest.description);
  assert.equal(computed.whiteSpace, 'nowrap');
  assert.equal(computed.textOverflow, 'ellipsis');
  await unmount();
});
