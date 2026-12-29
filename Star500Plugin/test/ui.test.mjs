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

async function mount({ pluginManager, observeNetwork = false, setupWindow, skillCatalog } = {}) {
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
  const contextGets = [];
  const ctx = {
    slots,
    effect: (fn) => fn(),
    remote: { ...(pluginManager ? { pluginManager } : {}), ...(skillCatalog ? { skills: skillCatalog } : {}) },
    get: (name) => {
      contextGets.push(name);
      if (name === 'layout') return { selectPanel: (id) => selected.push(id) };
      if (name === 'remote.pluginManager') return pluginManager;
      if (name === 'remote.skills') return skillCatalog;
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
  return { window, document: window.document, registrations, selected, act, React, network, rerender, unmount, contextGets };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const setInput = (input, value) => {
  const window = input.ownerDocument.defaultView;
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const setSearch = (scope, value) => setInput(scope.querySelector('.s500-search'), value);
const setPurpose = (document, value) => {
  document.querySelector(`.s500-chip[data-purpose="${value}"]`).click();
};
const filterTab = (document, label) => [...document.querySelectorAll('.s500-filter-tabs [role="tab"]')].find((tab) => tab.textContent === label);
const viewButton = (document, mode) => document.querySelector(`.s500-view-switch button:${mode === 'card' ? 'first' : 'last'}-child`);
const marketTab = (document, label) => [...document.querySelectorAll('[aria-label="市场榜单"] [role="tab"]')].find((tab) => tab.textContent === label);
const marketPage = (document, label) => document.getElementById(marketTab(document, label).getAttribute('aria-controls'));
const buttonText = (scope, text) => [...scope.querySelectorAll('button')].find((button) => button.textContent.trim() === text);
// jsdom does not resolve all inherited theme variables; CSSOM exposes their authored values on matching rules.
const matchedStyleValues = (element, property) => [...element.ownerDocument.styleSheets]
  .flatMap((sheet) => [...sheet.cssRules])
  .filter((rule) => rule.selectorText && element.matches(rule.selectorText))
  .map((rule) => rule.style.getPropertyValue(property)).filter(Boolean);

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

test('market tabs are keyboard accessible inside the original panel', async () => {
  const { registrations, document, window, act, selected, unmount } = await mount();
  try {
    assert.deepEqual(registrations.map(({ options }) => options.name), ['main', 'sidebar.panellist']);
    const tabs = [...document.querySelectorAll('[aria-label="市场榜单"] [role="tab"]')];
    assert.deepEqual(tabs.map((tab) => tab.textContent), ['精选插件', 'Skill 市场', 'MCP 市场', '模型排行']);
    const [curated, skill, mcp, models] = tabs;
    const panelFor = (tab) => document.getElementById(tab.getAttribute('aria-controls'));
    const assertActive = (current) => {
      for (const tab of tabs) {
        assert.equal(tab.getAttribute('aria-selected'), String(tab === current));
        assert.equal(tab.tabIndex, tab === current ? 0 : -1);
        assert.equal(panelFor(tab).hidden, tab !== current);
        assert.equal(panelFor(tab).hasAttribute('inert'), tab !== current);
      }
    };
    assertActive(curated);
    assert.equal(panelFor(curated).querySelectorAll('.s500-card').length, 204);
    assert.equal(panelFor(skill).childElementCount, 0, 'inactive Skill view is not initially mounted');
    assert.equal(panelFor(mcp).childElementCount, 0, 'inactive MCP view is not initially mounted');
    assert.equal(panelFor(models).childElementCount, 0, 'inactive Models view is not initially mounted');
    assert.ok(tabs.every((tab) => panelFor(tab).getAttribute('aria-labelledby') === tab.id));
    const key = (tab, value) => act(async () => {
      tab.focus();
      tab.dispatchEvent(new window.KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
    });
    await key(curated, 'ArrowLeft');
    assertActive(models);
    assert.equal(document.activeElement, models);
    assert.ok(panelFor(models).querySelector('.s500-models-root'), 'Models view mounts on first visit');
    await key(models, 'ArrowLeft');
    assertActive(mcp);
    assert.equal(document.activeElement, mcp);
    assert.equal(panelFor(mcp).querySelectorAll('.s500-card').length, 60);
    await key(mcp, 'ArrowRight');
    assertActive(models);
    await key(models, 'ArrowRight');
    assertActive(curated);
    assert.equal(document.activeElement, curated);
    await key(curated, 'ArrowRight');
    assertActive(skill);
    assert.equal(document.activeElement, skill);
    await key(skill, 'Home');
    assert.equal(document.activeElement, curated);
    await key(curated, 'End');
    assertActive(models);
    assert.equal(document.activeElement, models);
    assert.equal(document.querySelectorAll('.s500-back').length, 1);
    await act(async () => { document.querySelector('.s500-back').click(); });
    assert.deepEqual(selected, [null]);
  } finally {
    await unmount();
  }
});

test('all Star500 search fields replace extra focus decorations with an accent border', async () => {
  const { document, window, act, unmount } = await mount({ setupWindow: ({ document }) => {
    const style = document.createElement('style');
    style.textContent = 'input[type="search"]:focus { outline: 2px solid red; box-shadow: 0 0 0 2px red; }';
    document.head.append(style);
  } });
  try {
    const assertFocused = (input) => {
      assert.equal(input.type, 'search');
      assert.equal(document.activeElement, input);
      const style = window.getComputedStyle(input);
      assert.equal(style.outline, 'none');
      assert.equal(style.boxShadow, 'none');
      assert.equal(style.borderWidth, '1px');
      assert.equal(style.borderStyle, 'solid');
      assert.equal(matchedStyleValues(input, 'border-color').at(-1), 'var(--s500-accent-strong)');
    };
    const curatedSearch = marketPage(document, '精选插件').querySelector('input[type="search"]');
    curatedSearch.focus();
    assertFocused(curatedSearch);
    for (const market of ['Skill 市场', 'MCP 市场']) {
      await act(async () => { marketTab(document, market).click(); });
      const scope = marketPage(document, market);
      const search = scope.querySelector('input[type="search"]');
      search.focus();
      assertFocused(search);
      await act(async () => { buttonText(scope, '更多').click(); });
      assertFocused(scope.querySelector('input[aria-label="搜索主题标签"]'));
    }

    const outside = document.createElement('input');
    outside.type = 'search';
    document.body.append(outside);
    outside.focus();
    assert.equal(window.getComputedStyle(outside).boxShadow, '0 0 0 2px red');
  } finally {
    await unmount();
  }
});

test('all Star500 controls share visible focus rules and coarse-pointer touch targets', async () => {
  const { document, window, act, unmount } = await mount();
  try {
    const rules = [...document.getElementById('dsh-star500-plugin-style').sheet.cssRules];
    const ruleText = rules.map((rule) => rule.cssText).join('\n');
    assert.match(ruleText, /@media \(pointer: coarse\)/);
    assert.match(ruleText, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(ruleText, /@media \(forced-colors: active\)/);
    assert.doesNotMatch(ruleText, /font-size:\s*11px/);

    const curated = marketPage(document, '精选插件');
    const controls = [
      document.querySelector('.s500-back'),
      curated.querySelector('.s500-view-switch button'),
      curated.querySelector('.s500-chip'),
      curated.querySelector('.s500-install'),
      curated.querySelector('.s500-prompt-copy'),
      curated.querySelector('.s500-card-foot a'),
    ];
    for (const control of controls) {
      await act(async () => control.focus());
      assert.equal(document.activeElement, control);
      const style = window.getComputedStyle(control);
      assert.equal(style.outlineWidth, '2px');
      assert.equal(style.outlineStyle, 'solid');
    }

    assert.ok(rules.some((rule) => rule.selectorText?.includes('.s500-card:focus-visible')));
  } finally {
    await unmount();
  }
});

test('card names wrap in full while list names stay compact and ellipsized', async () => {
  const { document, window, act, unmount } = await mount();
  try {
    for (const market of ['精选插件', 'Skill 市场', 'MCP 市场']) {
      await act(async () => { marketTab(document, market).click(); });
      const scope = marketPage(document, market);
      const firstCard = scope.querySelector('.s500-card');
      const name = firstCard.querySelector('.s500-name');
      const expected = name.textContent;
      let style = window.getComputedStyle(name);
      assert.equal(style.whiteSpace, 'normal');
      assert.equal(style.overflowWrap, 'break-word');
      assert.notEqual(style.overflow, 'hidden');

      await act(async () => { viewButton(scope, 'list').click(); });
      style = window.getComputedStyle(name);
      assert.equal(name.textContent, expected);
      assert.equal(style.whiteSpace, 'nowrap');
      assert.equal(style.textOverflow, 'ellipsis');
      assert.equal(style.overflow, 'hidden');

      await act(async () => { viewButton(scope, 'card').click(); });
      style = window.getComputedStyle(name);
      assert.equal(style.whiteSpace, 'normal');
      assert.equal(style.overflowWrap, 'break-word');
    }
  } finally {
    await unmount();
  }
});

test('all three markets outline card tags without changing list tags, detail tags or selected filters', async () => {
  const { document, window, act, unmount } = await mount();
  try {
    for (const [market, rank, expected] of [
      ['精选插件', 1, [data.plugins[0].category]],
      ['Skill 市场', 2, ['ai', 'assistant', 'own-your-data', '+4']],
      ['MCP 市场', 1, ['cli', 'mcp', 'agent-skills', '+17']],
    ]) {
      await act(async () => { marketTab(document, market).click(); });
      const scope = marketPage(document, market);
      const card = () => scope.querySelector(`.s500-grid .s500-card[data-rank="${rank}"]`);
      const tags = () => [...card().querySelectorAll('.s500-tag')];
      const outline = 'var(--dsw-alias-border-l1, var(--s500-border))';
      assert.deepEqual(tags().map(({ textContent }) => textContent), expected);
      for (const tag of tags()) {
        const style = window.getComputedStyle(tag);
        assert.equal(style.borderWidth, '1px');
        assert.equal(style.borderStyle, 'solid');
        assert.equal(matchedStyleValues(tag, 'background').at(-1), 'transparent');
        assert.equal(matchedStyleValues(tag, 'border-color').at(-1), outline);
        assert.equal(style.overflowWrap, 'anywhere');
      }
      const pressed = scope.querySelector('.s500-chip[aria-pressed="true"]');
      assert.ok(pressed);
      assert.equal(matchedStyleValues(pressed, 'border-color').includes(outline), false);

      await act(async () => { viewButton(scope, 'list').click(); });
      assert.deepEqual(tags().map(({ textContent }) => textContent), expected);
      assert.equal(matchedStyleValues(tags()[0], 'border-color').includes(outline), false);

      await act(async () => { card().click(); });
      const detailTag = scope.querySelector('.s500-modal .s500-tag');
      assert.ok(detailTag);
      assert.equal(matchedStyleValues(detailTag, 'border-color').includes(outline), false);
      await act(async () => { scope.querySelector('.s500-modal-close').click(); });
    }
  } finally {
    await unmount();
  }
});

test('Skill repository card, list and details show snapshot fields with bottom prompt buttons and no native install controls', async () => {
  const { window, document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const market = marketPage(document, 'Skill 市场');
    assert.equal(market.querySelector('.s500-subtitle')?.textContent.trim(),
      'GitHub Stars > 1000 的 Skill 仓库，共 1,581 个，按 Star 排名排列。数据来源：docs/skill-market/skill-market-2026-12-22.csv，更新时间：2026-12-22 20:59（北京时间）');
    const card = market.querySelector('.s500-card[data-rank="2"]');
    const description = 'The AI that really does things. Any OS. Any Platform. The lobster way. 🦞 ';
    assert.equal(card.querySelector('.s500-name').textContent, 'openclaw/openclaw');
    assert.equal(card.querySelector('.s500-desc').textContent, description);
    assert.equal(window.getComputedStyle(card.querySelector('.s500-desc')).whiteSpace, 'pre-wrap');
    assert.equal(card.querySelector('.s500-stars').getAttribute('aria-label'), 'GitHub Stars 396612');
    assert.match(card.textContent, /117 个 Skill/);
    assert.equal(card.querySelector('.s500-card-head button'), null, 'no buttons in Skill card header');
    assert.equal(card.querySelector('.s500-card-foot').nextElementSibling, card.querySelector('.s500-card-actions'));
    assert.deepEqual([...card.querySelectorAll('.s500-card-actions > button')].map((b) => b.textContent), ['使用提示词', '安装']);
    assert.ok(card.querySelector('.s500-card-actions > button:first-child').classList.contains('s500-prompt-copy'));
    assert.ok(card.querySelector('.s500-card-actions > button:last-child').classList.contains('s500-skill-prompt-install'));
    const link = card.querySelector('a');
    assert.equal(link.getAttribute('href'), 'https://github.com/openclaw/openclaw');
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    link.addEventListener('click', (event) => event.preventDefault());
    await act(async () => { link.click(); });
    assert.equal(market.querySelector('[role="dialog"]'), null);
    await act(async () => { viewButton(market, 'list').click(); });
    assert.equal(window.getComputedStyle(card.querySelector('.s500-desc')).textOverflow, 'ellipsis');
    assert.deepEqual([...card.querySelectorAll('.s500-card-actions > button')].map((b) => b.textContent), ['使用提示词', '安装']);
    await act(async () => { card.focus(); card.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    const detail = market.querySelector('[role="dialog"]');
    assert.equal(detail.querySelector('.s500-modal-desc').textContent, description);
    assert.match(detail.textContent, /396,612/);
    assert.deepEqual([...detail.querySelectorAll('.s500-tag')].map((item) => item.textContent),
      ['ai', 'assistant', 'own-your-data', 'personal', 'crustacean', 'molty', 'openclaw']);
    assert.equal(detail.querySelector('a').getAttribute('href'), link.getAttribute('href'));
    assert.equal(detail.querySelector('.s500-card-actions, .s500-prompt-copy, .s500-skill-prompt-install'), null);
    assert.ok([...detail.querySelectorAll('button')].every((b) => !/安装|使用提示词/.test(`${b.textContent} ${b.getAttribute('aria-label')}`)));
    assert.equal(document.activeElement, detail.querySelector('.s500-modal-close'));
    await act(async () => { detail.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    assert.equal(market.querySelector('[role="dialog"]'), null);
    assert.equal(document.activeElement, card);
    await act(async () => { setSearch(market, 'anthropics/financial-services'); });
    const absent = market.querySelector('.s500-card[data-rank="110"]');
    assert.equal(absent.querySelector('.s500-desc').textContent, '暂无简介');
    assert.match(absent.textContent, /无标签/);
    assert.doesNotMatch(market.textContent, /已安装/);
    assert.equal(market.querySelector('.s500-install, .s500-install-panel, .s500-install-cmds'), null);
    assert.equal(absent.querySelectorAll('.s500-card-actions > button').length, 2);
  } finally {
    await unmount();
  }
});

test('market switch retains all reading anchors and keeps observers on the active view only', async () => {
  const observed = new Set();
  const { window, document, act, unmount } = await mount({ setupWindow: (window) => {
    window.ResizeObserver = class {
      targets = new Set();
      constructor() { observed.add(this); }
      observe(target) { this.targets.add(target); }
      disconnect() { observed.delete(this); }
    };
  } });
  const watches = (panel) => [...observed].some((observer) => [...observer.targets].some((target) => panel.contains(target)));
  const position = (panel, scrollTop) => {
    const viewport = panel.querySelector('.s500-root');
    const grid = panel.querySelector('.s500-grid');
    const rect = (top, height) => new window.DOMRect(0, top, 280, height);
    viewport.getBoundingClientRect = () => rect(0, 240);
    panel.querySelector('.s500-toolbar').getBoundingClientRect = () => rect(0, 40);
    grid.getBoundingClientRect = () => rect(80 - viewport.scrollTop, 5000);
    Object.defineProperties(viewport, { scrollHeight: { value: 5000 }, clientHeight: { value: 240 } });
    [...grid.children].forEach((card, i) => { card.getBoundingClientRect = () => rect(80 + i * 100 - viewport.scrollTop, 100); });
    viewport.scrollTop = scrollTop;
    return viewport;
  };
  const ids = (market) => [...market.querySelector('.s500-grid').children].map((entry) => entry.dataset.pluginId);
  try {
    const curated = marketPage(document, '精选插件');
    const skill = marketPage(document, 'Skill 市场');
    const mcp = marketPage(document, 'MCP 市场');
    await act(async () => { setPurpose(curated, 'development-debugging'); viewButton(curated, 'list').click(); });
    const pluginRows = ids(curated);
    assert.ok(pluginRows.length > 3 && pluginRows.length < 204);
    const pluginViewport = position(curated, 260);
    assert.equal(watches(curated), true);
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    assert.equal(watches(curated), false, 'hidden plug-in view must stop observing geometry');
    assert.equal(watches(skill), true);
    await act(async () => { setSearch(skill, 'Claude'); viewButton(skill, 'list').click(); });
    await act(async () => { buttonText(skill, '下一页').click(); });
    const skillRows = ids(skill);
    const skillViewport = position(skill, 220);
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    assert.equal(watches(skill), false);
    assert.equal(watches(mcp), true);
    await act(async () => { buttonText(mcp, '无标签（91）').click(); });
    await act(async () => { buttonText(mcp, '下一页').click(); });
    const mcpRows = ids(mcp);
    assert.equal(mcpRows.length, 31);
    const mcpViewport = position(mcp, 410);
    pluginViewport.scrollTop = 0; // A hidden scroll box can lose its raw scroll offset.
    await act(async () => { marketTab(document, '精选插件').click(); });
    assert.equal(watches(skill), false);
    assert.equal(watches(mcp), false);
    assert.equal(pluginViewport.scrollTop, 260);
    assert.deepEqual(ids(curated), pluginRows);
    assert.equal(curated.querySelector('.s500-grid').dataset.view, 'list');
    skillViewport.scrollTop = 0;
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    assert.equal(skillViewport.scrollTop, 220);
    assert.equal(skill.querySelector('.s500-search').value, 'Claude');
    assert.equal(skill.querySelector('.s500-grid').dataset.view, 'list');
    assert.deepEqual(ids(skill), skillRows);
    mcpViewport.scrollTop = 0;
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    assert.equal(mcpViewport.scrollTop, 410);
    assert.equal(mcp.querySelector('.s500-search').value, '');
    assert.equal(mcp.querySelector('.s500-grid').dataset.view, 'card');
    assert.equal(buttonText(mcp, '无标签（91）').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(ids(mcp), mcpRows);
  } finally {
    await unmount();
  }
  assert.equal(observed.size, 0);
});

for (const label of ['Skill 市场', 'MCP 市场']) test(`a confirmed DSH plugin install finishes once while ${label} is active`, async () => {
  const calls = [];
  let finish;
  const pluginManager = { installBundle: (spec) => new Promise((resolve) => { calls.push(spec); finish = resolve; }) };
  const { document, act, unmount } = await mount({ pluginManager });
  try {
    const curated = marketPage(document, '精选插件');
    const install = curated.querySelector('.s500-install');
    await act(async () => { install.click(); });
    await act(async () => { curated.querySelector('.s500-install-confirm').click(); marketTab(document, label).click(); });
    assert.equal(install.textContent, '安装中…');
    assert.equal(calls.length, 1);
    await act(async () => { finish({ ok: true, value: { application: 'applied' } }); });
    assert.equal(marketPage(document, label).querySelector('.s500-install'), null);
    await act(async () => { marketTab(document, '精选插件').click(); });
    assert.equal(install.textContent, '已安装');
    assert.equal(calls.length, 1);
  } finally {
    await unmount();
  }
});

test('the Skill market shows twenty shortcuts and exactly 100 distinct topics across five groups', async () => {
  const { document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    const quick = () => skill.querySelector('.s500-tag-filter [role="group"]');
    const count = () => skill.querySelector('.s500-results-summary .s500-count').textContent.trim();
    assert.ok(quick(), 'the quick tag chips are visible before expanding anything');
    assert.ok(buttonText(quick(), '全部（1,581）'));
    assert.ok(buttonText(quick(), '无标签（432）'));
    assert.deepEqual([...quick().querySelectorAll('[data-topic]')].map((tag) => tag.dataset.topic), [
      'agent-skills', 'ai-agent', 'claude-code', 'codex', 'mcp', 'llm', 'claude', 'cursor', 'cli', 'devtools',
      'coding-agent', 'python', 'typescript', 'openclaw', 'prompt-engineering', 'automation', 'multi-agent', 'video-editing', 'deployment', 'opencode',
    ]);
    assert.equal(quick().getAttribute('aria-label'), '主题标签快捷筛选');
    const more = buttonText(skill, '更多');
    assert.equal(more.getAttribute('aria-expanded'), 'false');
    assert.match(more.getAttribute('aria-label'), /更多.*搜索/);
    assert.ok(more.querySelector('svg[aria-hidden="true"]'));
    assert.equal(skill.querySelector('select, .s500-tag-search'), null);
    const quickOpenClaw = () => quick().querySelector('[data-topic="openclaw"]');
    await act(async () => { quickOpenClaw().click(); });
    assert.equal(count(), '匹配 80 个 Skill 仓库');
    assert.equal(quickOpenClaw().getAttribute('aria-pressed'), 'true');
    assert.ok(document.activeElement === quickOpenClaw());
    assert.equal(more.getAttribute('aria-expanded'), 'false');

    await act(async () => { more.click(); });
    assert.equal(more.textContent.trim(), '收起');
    assert.equal(more.getAttribute('aria-expanded'), 'true');
    assert.equal(more.getAttribute('aria-label'), '收起主题标签');
    assert.equal(skill.querySelectorAll('[data-topic]').length, 24);
    assert.equal(skill.querySelector('[data-topic="openclaw"]').getAttribute('aria-pressed'), 'true');
    const seen = new Set();
    for (let group = 1; group <= 5; group++) {
      const choices = [...skill.querySelectorAll('[data-topic]')];
      assert.equal(choices.length, group === 5 ? 4 : 24);
        for (const { dataset: { topic } } of choices) {
          assert.ok(!seen.has(topic), `Repeated topic: ${topic}`);
          seen.add(topic);
      }
      assert.equal(count(), '匹配 80 个 Skill 仓库');
      if (group < 5) await act(async () => { buttonText(skill, '下一组标签').click(); });
    }
    assert.equal(seen.size, 100);
    assert.equal(seen.has('mcp-server'), false);
    assert.equal(buttonText(skill, '下一组标签').disabled, true);
    await act(async () => { more.click(); });
    assert.equal(more.textContent.trim(), '更多');
    assert.equal(quickOpenClaw().getAttribute('aria-pressed'), 'true');
    assert.ok(document.activeElement === more);
    assert.equal(count(), '匹配 80 个 Skill 仓库');
  } finally {
    await unmount();
  }
});

test('topic picker searches partial and long-tail aliases without altering repository results until selection', async () => {
  const { window, document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    const trigger = buttonText(skill, '更多');
    assert.ok(trigger, 'the Skill market provides its own topic filter');
    const choices = document.getElementById(trigger.getAttribute('aria-controls'));
    const query = () => choices.querySelector('input[aria-label="搜索主题标签"]');
    const results = () => skill.querySelector('.s500-results-summary .s500-count');
    const count = () => results().textContent.trim();
    const tags = () => [...choices.querySelectorAll('[data-topic]')];
    await act(async () => { trigger.click(); });
    assert.equal(document.activeElement, query());
    assert.equal(tags().length, 24);
    assert.ok(buttonText(choices, '全部（1,581）'));
    assert.ok(buttonText(choices, '无标签（432）'));
    assert.equal(count(), '匹配 1,581 个 Skill 仓库');
    const firstTag = tags()[0].dataset.topic;
    await act(async () => { buttonText(choices, '下一组标签').click(); });
    assert.notEqual(tags()[0].dataset.topic, firstTag);
    assert.equal(document.activeElement?.dataset.topic, tags()[0].dataset.topic, 'keyboard users land on the new group rather than after it');
    await act(async () => { setInput(query(), '  MCP-SERV  '); });
    assert.deepEqual(tags().map((button) => button.dataset.topic), ['mcp']);
    assert.equal(tags()[0].textContent, 'MCP（248）');
    await act(async () => { setInput(query(), '  COMPETITOR-ANALYSIS  '); });
    assert.deepEqual(tags().map((button) => button.dataset.topic), ['market-research']);
    assert.equal(count(), '匹配 1,581 个 Skill 仓库');
    await act(async () => { tags()[0].click(); });
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(document.activeElement, trigger);
    assert.equal(skill.querySelector('[data-rank="1571"] .s500-name').textContent, 'arnabbagxd/Brand-building-skills');
    assert.ok(skill.querySelector('[aria-label="移除主题标签：市场研究"]'));
    await act(async () => { trigger.click(); });
    await act(async () => { setInput(query(), 'tag-not-present-zzzz'); });
    assert.match(choices.textContent, /没有匹配的主题标签/);
    assert.ok(skill.querySelector('[data-rank="1571"]'));
    await act(async () => { query().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    assert.equal(document.activeElement, trigger);
    await act(async () => { trigger.click(); });
    await act(async () => { buttonText(choices, '无标签（432）').click(); });
    assert.equal(count(), '匹配 432 个 Skill 仓库');
    assert.ok(skill.querySelector('[data-rank="3"]'));
    await act(async () => { setSearch(skill, 'mattpocock/skills'); trigger.click(); });
    assert.equal(count(), '匹配 1 个 Skill 仓库');
    assert.ok(buttonText(choices, '无标签（432）'), 'tag counts do not follow repository keywords');
    await act(async () => { buttonText(choices, '全部（1,581）').click(); });
    assert.equal(count(), '匹配 1 个 Skill 仓库');
    assert.equal(skill.querySelector('.s500-search').value, 'mattpocock/skills');
  } finally {
    await unmount();
  }
});

test('Skill market pagination preserves source ranks, layouts and market state and can reset the result', async () => {
  const { document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    const grid = skill.querySelector('.s500-grid');
    const ranks = () => [...grid.children].map((item) => Number(item.dataset.rank));
    assert.equal(grid.childElementCount, 60);
    assert.deepEqual(ranks(), Array.from({ length: 60 }, (_, i) => i + 1));
    const summary = skill.querySelector('.s500-results-summary .s500-count');
    const last = buttonText(skill, '末页');
    assert.ok(last, 'the local snapshot is browsable beyond the first 60 cards');
    await act(async () => { last.click(); });
    assert.deepEqual(ranks(), Array.from({ length: 21 }, (_, i) => i + 1561));
    assert.equal(document.activeElement, summary);
    assert.equal(summary.textContent.trim(), '匹配 1,581 个 Skill 仓库');
    assert.match(skill.textContent, /第 27 \/ 27 页/);
    await act(async () => { viewButton(skill, 'list').click(); });
    assert.equal(grid.dataset.view, 'list');
    const card = grid.lastElementChild;
    assert.equal(card.querySelector('.s500-name').textContent, 'officecli/officedex');
    await act(async () => { card.click(); });
    assert.equal(skill.querySelector('[role="dialog"] .s500-rank').textContent, '#1581');
    await act(async () => { skill.querySelector('.s500-modal-close').click(); });
    await act(async () => { marketTab(document, '精选插件').click(); });
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    assert.equal(grid.dataset.view, 'list');
    assert.equal(ranks().at(-1), 1581);
    const trigger = buttonText(skill, '更多');
    await act(async () => { trigger.click(); });
    await act(async () => { buttonText(skill, '下一组标签').click(); });
    const tagQuery = skill.querySelector('[aria-label="搜索主题标签"]');
    await act(async () => { setInput(tagQuery, 'openclaw'); });
    assert.equal(ranks().at(-1), 1581);
    await act(async () => { setInput(tagQuery, ''); });
    assert.equal(ranks().at(-1), 1581);
    await act(async () => { setInput(tagQuery, 'openclaw'); });
    await act(async () => { skill.querySelector('[data-topic="openclaw"]').click(); });
    assert.equal(ranks()[0], 2);
    assert.match(skill.textContent, /第 1 \/ 2 页/);
    await act(async () => { buttonText(skill, '下一页').click(); });
    const tagSecondPageRanks = ranks();
    assert.equal(tagSecondPageRanks.length, 20);
    await act(async () => { marketTab(document, '精选插件').click(); });
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    assert.deepEqual(ranks(), tagSecondPageRanks);
    assert.ok(skill.querySelector('[aria-label="移除主题标签：OpenClaw"]'));
    await act(async () => { setSearch(skill, 'does-not-exist-zzzx'); });
    assert.equal(summary.textContent.trim(), '匹配 0 个 Skill 仓库');
    assert.equal(grid.childElementCount, 0);
    assert.match(skill.querySelector('.s500-empty').textContent, /没有匹配的 Skill 仓库/);
    await act(async () => { buttonText(skill, '清除搜索与筛选').click(); });
    assert.equal(document.activeElement, skill.querySelector('.s500-toolbar .s500-search'));
    assert.equal(grid.dataset.view, 'list');
    assert.equal(grid.childElementCount, 60);
    assert.equal(ranks()[0], 1);
    assert.equal(skill.querySelector('[aria-label^="移除主题标签"]'), null);
  } finally {
    await unmount();
  }
});

test('browsing the bundled Skill market needs neither a GitHub request nor any Remote method', async () => {
  const remoteCalls = [];
  const pluginManager = new Proxy({}, { get: (_, method) => (...args) => { remoteCalls.push([method, args]); } });
  const { document, window, act, network, rerender, unmount } = await mount({ pluginManager, observeNetwork: true });
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    assert.equal(skill.querySelectorAll('.s500-card').length, 60);
    for (const [control, action] of [
      ['分页', () => buttonText(skill, '下一页').click()],
      ['标签展开', () => buttonText(skill, '更多').click()],
      ['标签查询', () => setInput(skill.querySelector('[aria-label="搜索主题标签"]'), 'openclaw')],
      ['标签选择', () => skill.querySelector('[data-topic="openclaw"]').click()],
      ['仓库搜索', () => setSearch(skill, 'OPENCLAW/OPENCLAW')],
      ['列表', () => viewButton(skill, 'list').click()],
      ['详情', () => skill.querySelector('.s500-card').click()],
    ]) {
      await act(async () => { action(); });
      assert.deepEqual(network, [], control);
      assert.deepEqual(remoteCalls, [], control);
    }
    assert.equal(skill.querySelector('.s500-modal-title').textContent, 'openclaw/openclaw');
    const link = skill.querySelector('.s500-modal a');
    link.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await act(async () => { link.click(); });
    await act(async () => { skill.querySelector('.s500-modal-close').click(); });
    await rerender();
    skill.querySelector('.s500-root').dispatchEvent(new window.Event('scroll'));
    await act(async () => { marketTab(document, '精选插件').click(); });
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    assert.equal(skill.querySelector('.s500-card .s500-name').textContent, 'openclaw/openclaw');
    assert.deepEqual(network, []);
    assert.deepEqual(remoteCalls, []);
  } finally {
    await unmount();
  }
});

test('paging from the bottom reveals the focused summary below the sticky toolbar', async () => {
  const { document, window, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    await act(async () => { buttonText(skill, '更多').click(); });
    const viewport = skill.querySelector('.s500-root');
    const toolbar = skill.querySelector('.s500-toolbar');
    const summary = skill.querySelector('.s500-results-summary .s500-count');
    const rect = (y, height) => new window.DOMRect(0, y, 280, height);
    viewport.getBoundingClientRect = () => rect(0, 160);
    toolbar.getBoundingClientRect = () => rect(0, 40);
    summary.getBoundingClientRect = () => rect(360 - viewport.scrollTop, 20);
    Object.defineProperties(viewport, { scrollHeight: { value: 6000 }, clientHeight: { value: 160 } });
    viewport.scrollTop = 800;
    const bottom = skill.querySelector('nav[aria-label="仓库结果底部翻页"]');
    await act(async () => { buttonText(bottom, '下一页').click(); });
    assert.equal(document.activeElement, summary);
    assert.ok(summary.getBoundingClientRect().top >= toolbar.getBoundingClientRect().bottom);
    assert.ok(summary.getBoundingClientRect().bottom <= viewport.getBoundingClientRect().bottom, 'the summary is visible with the picker still expanded');
    assert.match(document.getElementById(summary.getAttribute('aria-describedby')).textContent, /第 2 \/ 27 页/);
  } finally {
    await unmount();
  }
});

test('MCP cards, list and details preserve ranked source metadata and explicit GitHub links', async () => {
  const { document, window, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    const mcp = marketPage(document, 'MCP 市场');
    assert.equal(mcp.querySelector('.s500-subtitle').textContent.trim(),
      'GitHub Stars > 1000 的 MCP 仓库，共 634 个，按 Star 排名排列。数据来源：docs/mcp-market/mcp-market-2026-12-23.md，更新时间：2026-12-23 11:44（北京时间）');
    const card = () => mcp.querySelector('.s500-card');
    const ranks = () => [...mcp.querySelectorAll('.s500-card')].map((item) => Number(item.dataset.rank));
    assert.deepEqual(ranks(), Array.from({ length: 60 }, (_, i) => i + 1));
    assert.equal(card().querySelector('.s500-stars').title, 'GitHub Stars：508041');
    await act(async () => { buttonText(mcp, '末页').click(); });
    assert.deepEqual(ranks(), Array.from({ length: 34 }, (_, i) => 601 + i));
    assert.match(mcp.querySelector('.s500-page-range').textContent, /第 11 \/ 11 页/);
    await act(async () => { viewButton(mcp, 'list').click(); });
    assert.deepEqual(ranks(), Array.from({ length: 34 }, (_, i) => 601 + i));
    const last = mcp.querySelector('[data-rank="634"]');
    assert.equal(last.querySelector('.s500-name').textContent, 'sbroenne/mcp-server-excel');
    assert.equal(last.querySelector('.s500-stars').getAttribute('aria-label'), 'GitHub Stars 1001');

    await act(async () => { setSearch(mcp, '  T8Y2/DBX  '); });
    assert.deepEqual(ranks(), [31]);
    assert.match(card().querySelector('.s500-desc').textContent, /Server, CLI, desktop and Docker\. \| 轻量级/);
    assert.deepEqual([...card().querySelectorAll('.s500-tag')].map((tag) => tag.textContent), ['clickhouse', 'database', 'database-client', '+15']);
    const link = card().querySelector('a');
    assert.equal(link.href, 'https://github.com/t8y2/dbx');
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    link.addEventListener('click', (event) => event.preventDefault());
    await act(async () => { link.click(); });
    assert.equal(mcp.querySelector('[role="dialog"]'), null);
    await act(async () => { card().click(); });
    const modal = mcp.querySelector('[role="dialog"]');
    assert.equal(modal.querySelector('.s500-modal-desc').textContent, card().querySelector('.s500-desc').textContent);
    assert.equal(modal.querySelector('.s500-stars').textContent.trim(), '★ 34,331');
    assert.equal(modal.querySelectorAll('.s500-tag').length, 18);
    assert.equal(modal.querySelector('.s500-tag:last-child').textContent, 'mcp');
    assert.equal(modal.querySelector('a').href, link.href);
    assert.equal(mcp.querySelector('.s500-skill-count'), null);
    await act(async () => { modal.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    assert.equal(document.activeElement, card());

    for (const [query, text] of [['PostHog/posthog', /:hedgehog:/], ['Ataraxy-Labs/sem', /Semantic version control =&gt;/]]) {
      await act(async () => { setSearch(mcp, query); });
      assert.match(card().querySelector('.s500-desc').textContent, text);
    }
    await act(async () => { setSearch(mcp, 'brave/brave-search-mcp-server'); });
    assert.deepEqual(ranks(), [443]);
    assert.equal(card().querySelector('.s500-desc').textContent, '暂无简介');
    assert.equal(card().querySelector('.s500-tag').textContent, '无标签');
  } finally {
    await unmount();
  }
});

test('MCP has its own 100 topics and filters by full aliases intersected with repository search', async () => {
  const { document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    const mcp = marketPage(document, 'MCP 市场');
    const result = () => mcp.querySelector('.s500-results-summary .s500-count').textContent.trim();
    await act(async () => { buttonText(mcp, '无标签（91）').click(); });
    assert.equal(result(), '匹配 91 个 MCP 仓库');
    assert.ok(mcp.querySelector('[data-rank="9"]'));
    await act(async () => { setSearch(mcp, 'forloopcodes/contextplus'); });
    assert.equal(result(), '匹配 0 个 MCP 仓库');
    await act(async () => { buttonText(mcp, '全部（634）').click(); });
    assert.equal(result(), '匹配 1 个 MCP 仓库');
    assert.equal(mcp.querySelector('.s500-card .s500-tag').textContent, 'mcp-server');
    await act(async () => { setSearch(mcp, ''); });
    await act(async () => { buttonText(mcp, '末页').click(); });
    assert.match(mcp.querySelector('.s500-page-range').textContent, /第 11 \/ 11 页/);
    await act(async () => { buttonText(mcp, '更多').click(); });
    const more = mcp.querySelector('.s500-tag-picker');
    const topicSearch = more.querySelector('input');
    const keys = [];
    for (let group = 0; group < 5; group++) {
      for (const option of more.querySelectorAll('[data-topic]')) {
        keys.push(option.dataset.topic);
        assert.ok(Number(option.textContent.match(/（(\d+)）$/)[1]) >= 3);
      }
      if (group < 4) await act(async () => { buttonText(more, '下一组标签').click(); });
    }
    assert.equal(keys.length, 100);
    assert.equal(new Set(keys).size, 100);
    assert.ok(!keys.includes('mcp'));
    await act(async () => { setInput(topicSearch, '  WEBSEARCH  '); });
    assert.match(mcp.querySelector('.s500-page-range').textContent, /第 11 \/ 11 页/);
    const [webSearch] = more.querySelectorAll('[data-topic]');
    assert.equal(webSearch.textContent, '网页搜索（14）');
    await act(async () => { webSearch.click(); });
    assert.match(mcp.querySelector('.s500-page-range').textContent, /第 1 \/ 1 页/);
    assert.equal(result(), '匹配 14 个 MCP 仓库');
    await act(async () => { setSearch(mcp, 'EXA-LABS/EXA-MCP-SERVER'); });
    assert.equal(result(), '匹配 1 个 MCP 仓库');
    assert.equal(mcp.querySelector('.s500-card').dataset.rank, '182');
    await act(async () => { setSearch(mcp, 'brave/brave-search-mcp-server'); });
    assert.equal(result(), '匹配 0 个 MCP 仓库');
    await act(async () => { mcp.querySelector('[aria-label="移除主题标签：网页搜索"]').click(); });
    assert.equal(result(), '匹配 1 个 MCP 仓库');
    assert.equal(mcp.querySelector('.s500-toolbar input').value, 'brave/brave-search-mcp-server');
    await act(async () => { viewButton(mcp, 'list').click(); setSearch(mcp, '暂无简介'); });
    assert.equal(result(), '匹配 0 个 MCP 仓库');
    assert.match(mcp.querySelector('.s500-empty').textContent, /没有匹配的 MCP 仓库/);
    await act(async () => { buttonText(mcp, '清除搜索与筛选').click(); });
    assert.equal(result(), '匹配 634 个 MCP 仓库');
    assert.match(mcp.querySelector('.s500-page-range').textContent, /第 1 \/ 11 页/);
    assert.equal(mcp.querySelector('.s500-grid').dataset.view, 'list');
    assert.equal(document.activeElement, mcp.querySelector('.s500-toolbar input'));
  } finally {
    await unmount();
  }
});

test('MCP browsing and explicit link activation do not call the network or plugin manager', async () => {
  const remoteReads = [];
  const pluginManager = new Proxy({}, { get: (_, key) => { remoteReads.push(key); } });
  const { document, act, network, rerender, unmount } = await mount({ pluginManager, observeNetwork: true });
  try {
    const initialReads = [...remoteReads]; // 默认精选页可在本地检查安装接口是否可用。
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    const mcp = marketPage(document, 'MCP 市场');
    for (const action of [
      () => buttonText(mcp, '下一页').click(),
      () => buttonText(mcp, '更多').click(),
      () => setInput(mcp.querySelector('.s500-tag-search'), 'playwright'),
      () => mcp.querySelector('[data-topic="browser-automation"]').click(),
      () => setSearch(mcp, 'microsoft/playwright-mcp'),
      () => viewButton(mcp, 'list').click(),
    ]) await act(async () => { action(); });
    assert.equal(mcp.querySelector('.s500-card .s500-name').textContent, 'microsoft/playwright-mcp');
    const link = mcp.querySelector('.s500-card a');
    assert.equal(link.getAttribute('href'), 'https://github.com/microsoft/playwright-mcp');
    link.addEventListener('click', (event) => event.preventDefault());
    await act(async () => { link.click(); });
    assert.equal(mcp.querySelector('[role="dialog"]'), null);
    await act(async () => { mcp.querySelector('.s500-card').click(); });
    assert.equal(mcp.querySelector('.s500-modal-title').textContent, 'microsoft/playwright-mcp');
    assert.equal(mcp.querySelector('.s500-install, .s500-install-panel, code, pre, textarea, form'), null);
    assert.ok([...mcp.querySelectorAll('button')].every((b) => !/安装|接入|配置|复制/.test(`${b.textContent} ${b.getAttribute('aria-label')}`)));
    await rerender();
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    assert.equal(mcp.querySelector('[role="dialog"]'), null);
    assert.equal(mcp.querySelector('.s500-card .s500-name').textContent, 'microsoft/playwright-mcp');
    assert.deepEqual(network, []);
    assert.deepEqual(remoteReads, initialReads);
  } finally {
    await unmount();
  }
});

test('panel shows title, update time and 204 cards with rank, name, category, plain description, install button, footer stars and GitHub link', async () => {
  const { document } = await mount();
  assert.equal(document.querySelector('.s500-title').textContent, '精选插件');
  assert.equal(
    document.querySelector('.s500-subtitle').textContent,
    'GitHub Stars > 500 的 DeepSeek Harness 插件，共 204 个，按 Star 排名排列。数据来源：docs/dsh-star-plugins/dsh-star-top500-2026-12-21.csv，更新时间：2026-12-21 17:03',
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
    // 「安装」按钮移到底部独立操作行右侧，左侧为「使用提示词」，头部不再放按钮。
    assert.equal(card.querySelector('.s500-card-head button'), null);
    assert.equal(foot.nextElementSibling, card.querySelector('.s500-card-actions'));
    const actionRow = card.querySelector('.s500-card-actions');
    assert.equal(actionRow.getAttribute('role'), 'group');
    assert.equal(actionRow.getAttribute('aria-label'), `${p.name} 的操作`);
    const actionButtons = [...actionRow.children];
    assert.deepEqual(actionButtons.map((el) => el.tagName), ['BUTTON', 'BUTTON']);
    assert.ok(actionButtons[0].classList.contains('s500-prompt-copy'));
    assert.equal(actionButtons[0].textContent, '使用提示词');
    assert.equal(actionButtons[0].getAttribute('aria-label'), null);
    assert.ok(actionButtons[1].classList.contains('s500-install'));
    assert.equal(actionButtons[1].textContent, '安装');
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
  assert.equal(rootEl.querySelectorAll('button.s500-prompt-copy').length, 204);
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
  assert.ok(err.classList.contains('is-error'));
  assert.ok(err.textContent.includes('安装过程出错'));
  assert.ok(err.textContent.includes('ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED'));
  assert.ok(err.textContent.includes('some-pkg'));
  assert.equal(card.querySelector('.s500-install-msg.is-ok'), null);
  assert.equal(card.querySelector('.s500-install').textContent, '安装');
  assert.ok(card.querySelector('.s500-install-cmds'), 'manual commands offered after failure');
});

test('install unavailable at execution time uses status semantics with manual commands', async () => {
  let available = true;
  const pluginManager = new Proxy({}, {
    get: (_target, key) => {
      if (key !== 'installBundle') return undefined;
      return available ? async () => ({ ok: true, value: { application: 'applied' } }) : undefined;
    },
  });
  const { document, act, unmount } = await mount({ pluginManager });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    await act(async () => { card.querySelector('.s500-install').click(); });
    available = false;
    await act(async () => { card.querySelector('.s500-install-confirm').click(); await tick(); });
    const message = card.querySelector('.s500-install-msg.is-status');
    assert.ok(message);
    assert.equal(message.getAttribute('role'), 'status');
    assert.match(message.textContent, /未执行安装/);
    assert.equal(card.querySelector('.s500-install-msg.is-error'), null);
    assert.equal(card.querySelector('[role="alert"]'), null);
    assert.equal(card.querySelector('.s500-install').textContent, '安装');
    assert.ok(card.querySelectorAll('.s500-install-cmds code').length > 0);
  } finally {
    await unmount();
  }
});

test('command copy reports failure with recovery and succeeds on retry', async () => {
  const commands = [];
  let calls = 0;
  const { document, act, unmount } = await mount({ setupWindow: (window) => {
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (command) => {
          calls += 1;
          commands.push(command);
          if (calls === 1) throw new Error('NotAllowedError');
        },
      },
    });
  } });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    await act(async () => { card.querySelector('.s500-install').click(); });
    const expectedCommand = card.querySelector('.s500-install-cmds code').textContent;
    const button = card.querySelector('.s500-install-copy');

    await act(async () => { button.click(); await tick(); });
    assert.equal(button.textContent, '复制');
    const feedback = card.querySelector('.s500-copy-error');
    assert.ok(feedback);
    assert.equal(feedback.getAttribute('role'), 'status');
    assert.equal(feedback.textContent, '复制失败，请手动选择命令');
    assert.equal(button.getAttribute('aria-describedby'), feedback.id);
    assert.equal(card.querySelector('.s500-install-cmds code').textContent, expectedCommand);
    assert.equal(window.getComputedStyle(card.querySelector('.s500-install-cmds code')).userSelect, 'all');

    await act(async () => { button.click(); await tick(); });
    assert.equal(calls, 2);
    assert.deepEqual(commands, [expectedCommand, expectedCommand]);
    assert.equal(button.textContent, '已复制');
    assert.equal(card.querySelector('.s500-copy-error'), null);
    assert.equal(button.getAttribute('aria-describedby'), null);
  } finally {
    await unmount();
  }
});

test('missing clipboard API is handled and detail modal uses the same copy component', async () => {
  let calls = 0;
  const { document, act, unmount } = await mount({ setupWindow: (window) => {
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { calls += 1; } },
    });
  } });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    await act(async () => { card.querySelector('.s500-install').click(); });
    const panelButton = card.querySelector('.s500-install-copy');
    await act(async () => { panelButton.click(); await tick(); });
    assert.equal(panelButton.textContent, '已复制');
    assert.equal(calls, 1);

    await act(async () => { card.querySelector('.s500-install-cancel').click(); });
    await act(async () => { card.querySelector('.s500-name').click(); });
    const modalButton = document.querySelector('.s500-modal .s500-install-copy');
    await act(async () => { modalButton.click(); await tick(); });
    assert.equal(modalButton.textContent, '已复制');
    assert.equal(calls, 2);
    await act(async () => { document.querySelector('.s500-modal-close').click(); });

    const currentWindow = card.ownerDocument.defaultView;
    Object.defineProperty(currentWindow.navigator, 'clipboard', { configurable: true, value: undefined });
    assert.equal(currentWindow.navigator.clipboard, undefined);
    await act(async () => { card.querySelector('.s500-install').click(); });
    const missingButton = card.querySelector('.s500-install-copy');
    await act(async () => { missingButton.click(); await tick(); });
    assert.match(card.querySelector('.s500-copy-error').textContent, /复制失败，请手动选择命令/);
    assert.equal(card.querySelector('.s500-install-cmds code').textContent.length > 0, true);
  } finally {
    await unmount();
  }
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

test('return button switches main panel back to conversation and uses accessible linear icons', async () => {
  const { document, selected, act, unmount } = await mount();
  try {
    const back = document.querySelector('.s500-back');
    assert.equal(back.textContent, '返回对话');
    const backSvg = back.querySelector('svg');
    assert.equal(backSvg.getAttribute('aria-hidden'), 'true');
    assert.equal(backSvg.getAttribute('focusable'), 'false');
    const link = document.querySelector('.s500-card-foot a');
    const originalHref = link.getAttribute('href');
    assert.equal(link.getAttribute('target'), '_blank');
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(link.querySelector('svg')?.getAttribute('aria-hidden'), 'true');
    assert.equal(link.textContent.includes('↗'), false);

    const card = document.querySelector('.s500-card');
    await act(async () => { card.click(); });
    const close = document.querySelector('.s500-modal-close');
    assert.equal(close.getAttribute('aria-label'), '关闭详情');
    assert.equal(close.textContent, '');
    assert.equal(close.querySelector('svg')?.getAttribute('aria-hidden'), 'true');
    await act(async () => { close.click(); });

    await act(async () => { back.click(); await tick(); });
    assert.deepEqual(selected, [null]);
    assert.equal(link.getAttribute('href'), originalHref);
  } finally {
    await unmount();
  }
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
  const cancelled = card().querySelector('.s500-install-msg.is-status');
  assert.ok(cancelled);
  assert.match(cancelled.textContent, /已取消/);
  assert.equal(cancelled.getAttribute('role'), 'status');
  assert.equal(cancelled.classList.contains('is-error'), false);
  assert.equal(card().querySelector('[role="alert"]'), null);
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


const RANK1_EXPECTED_PROMPT = '当前插件：https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime，安装方式：dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime，介绍其功能以及如何使用';

function setPromptClipboard(win, value) {
  Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value });
}

function installPromptTimers(win) {
  const realSet = win.setTimeout.bind(win);
  const realClear = win.clearTimeout.bind(win);
  let nextId = 1;
  const timers = new Map();
  const setDelays = [];
  const clearCalls = [];
  win.setTimeout = (fn, delay, ...args) => {
    setDelays.push(delay);
    if (delay !== 2000) return realSet(fn, delay, ...args);
    const id = 900000 + nextId++;
    timers.set(id, { remaining: 2000, fn: () => fn(...args) });
    return id;
  };
  win.clearTimeout = (id) => {
    clearCalls.push(id);
    if (typeof id === 'number' && id >= 900000) {
      timers.delete(id);
      return;
    }
    realClear(id);
  };
  return {
    setDelays,
    clearCalls,
    activeCount: () => timers.size,
    advance(ms) {
      for (const [id, timer] of [...timers.entries()]) {
        timer.remaining -= ms;
        if (timer.remaining <= 0) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
  };
}

test('curated bottom action row stays below footer and above expanded install panel in card and list views', async () => {
  const calls = [];
  const pluginManager = { installBundle: async (spec) => { calls.push(spec); return { ok: true, value: { application: 'applied' } }; } };
  const { document, act, unmount } = await mount({ pluginManager });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    const actions = card.querySelector('.s500-card-actions');
    assert.ok(actions, 'bottom action row exists');
    assert.equal(card.querySelector('.s500-card-foot').nextElementSibling, actions);
    assert.deepEqual([...actions.children].map((b) => b.textContent), ['使用提示词', '安装']);

    await act(async () => { card.querySelector('.s500-install').click(); });
    const panel = card.querySelector('.s500-install-panel');
    assert.ok(panel, 'install panel expanded');
    assert.equal(panel.previousElementSibling, actions, 'install panel expands directly below bottom action row');
    assert.equal(actions.previousElementSibling, card.querySelector('.s500-card-foot'));
    assert.equal(calls.length, 0, 'opening confirm panel does not install');
    await act(async () => { card.querySelector('.s500-install-cancel').click(); });

    await act(async () => { viewButton(document, 'list').click(); });
    const row = document.querySelector('.s500-grid[data-view="list"] .s500-card');
    assert.equal(row.querySelector('.s500-card-head button'), null);
    assert.deepEqual([...row.querySelectorAll('.s500-card-actions > button')].map((b) => b.textContent), ['使用提示词', '安装']);
  } finally {
    await unmount();
  }
});

test('rank 1 使用提示词 copies exact sample prompt without install, detail dialog or chat switch', async () => {
  const written = [];
  const installCalls = [];
  const pluginManager = { installBundle: async (...args) => { installCalls.push(args); } };
  const { document, selected, network, act, unmount } = await mount({
    pluginManager,
    observeNetwork: true,
    setupWindow: (win) => setPromptClipboard(win, { writeText: async (text) => { written.push(text); } }),
  });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    const promptButton = card.querySelector('.s500-card-actions .s500-prompt-copy');
    await act(async () => { promptButton.click(); await tick(); });
    assert.deepEqual(written, [RANK1_EXPECTED_PROMPT]);
    assert.equal(promptButton.textContent, '已复制');
    assert.equal(card.querySelector('.s500-install').textContent, '安装', 'real install button is unaffected by prompt copy');
    assert.equal(document.querySelector('.s500-modal'), null);
    assert.equal(selected.length, 0, 'does not switch back to chat panel');
    assert.equal(installCalls.length, 0);
    assert.equal(network.length, 0);
  } finally {
    await unmount();
  }
});

test('npm-preferred subdirectory plugin 使用提示词 keeps githubCommand #path instead of npm spec', async () => {
  const target = data.plugins.find((p) => p.id === 'tt-a1i/archify--integrations-deepseek-harness');
  const info = installData.commands[target.id];
  assert.equal(info.installSource, 'npm');
  const written = [];
  const { document, act, unmount } = await mount({
    setupWindow: (win) => setPromptClipboard(win, { writeText: async (text) => { written.push(text); } }),
  });
  try {
    const card = document.querySelector(`.s500-card[data-rank="${target.rank}"]`);
    await act(async () => { card.querySelector('.s500-prompt-copy').click(); await tick(); });
    assert.equal(written.length, 1);
    assert.equal(written[0], `当前插件：${target.repoUrl}，安装方式：${info.githubCommand}，介绍其功能以及如何使用`);
    assert.ok(written[0].includes('#path:/integrations/deepseek-harness'));
    assert.ok(!written[0].includes(`安装方式：${info.installSpec}，`));
  } finally {
    await unmount();
  }
});

test('prompt copy 已复制 reverts after 2000ms and repeat click resets timer via VM window timers', async () => {
  let timers;
  const { document, act, unmount } = await mount({
    setupWindow: (win) => { timers = installPromptTimers(win); setPromptClipboard(win, { writeText: async () => {} }); },
  });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    const promptButton = card.querySelector('.s500-prompt-copy');
    const installButton = card.querySelector('.s500-install');
    await act(async () => { promptButton.click(); await tick(); });
    assert.equal(promptButton.textContent, '已复制');
    assert.ok(timers.setDelays.includes(2000), 'hook timer is scheduled on VM window.setTimeout with 2000ms');

    await act(async () => { timers.advance(1000); });
    assert.equal(promptButton.textContent, '已复制');
    await act(async () => { promptButton.click(); await tick(); });
    assert.equal(timers.clearCalls.length, 1, 'previous timer cleared before scheduling new one');
    assert.equal(timers.activeCount(), 1, 'only one active revert timer');

    await act(async () => { timers.advance(1000); });
    assert.equal(promptButton.textContent, '已复制', 'first timer deadline does not revert early');
    await act(async () => { timers.advance(999); });
    assert.equal(promptButton.textContent, '已复制');
    assert.equal(installButton.textContent, '安装');
    await act(async () => { timers.advance(1); });
    assert.equal(promptButton.textContent, '使用提示词');
    assert.equal(timers.activeCount(), 0);
  } finally {
    await unmount();
  }
});

test('unmount clears pending revert timer and ignores late clipboard completion', async () => {
  let timers;
  let releaseLate;
  const { document, act, unmount } = await mount({
    setupWindow: (win) => {
      timers = installPromptTimers(win);
      setPromptClipboard(win, {
        writeText: () => new Promise((resolve) => { releaseLate = resolve; }),
      });
    },
  });
  const card = document.querySelector('.s500-card[data-rank="1"]');
  const promptButton = card.querySelector('.s500-prompt-copy');

  await act(async () => { promptButton.click(); releaseLate(); await tick(); });
  assert.equal(promptButton.textContent, '已复制');
  assert.equal(timers.activeCount(), 1);

  await unmount();
  assert.equal(timers.activeCount(), 0, 'unmount clears scheduled timer');
  assert.equal(timers.clearCalls.length, 1);
  await act(async () => { timers.advance(10000); });

  const late = await mount({
    setupWindow: (win) => {
      setPromptClipboard(win, { writeText: () => new Promise((resolve) => { releaseLate = resolve; }) });
    },
  });
  try {
    const lateButton = late.document.querySelector('.s500-card[data-rank="1"] .s500-prompt-copy');
    await late.act(async () => { lateButton.click(); });
    await late.unmount();
    await late.act(async () => { releaseLate(); await tick(); });
  } catch (err) {
    await late.unmount().catch(() => {});
    throw err;
  }
});

test('out-of-order clipboard rejection cannot overwrite newer 已复制 feedback', async () => {
  let rejectFirst;
  let call = 0;
  const { document, act, unmount } = await mount({
    setupWindow: (win) => setPromptClipboard(win, {
      writeText: () => {
        call += 1;
        if (call === 1) return new Promise((_, reject) => { rejectFirst = reject; });
        return Promise.resolve();
      },
    }),
  });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    const promptButton = card.querySelector('.s500-prompt-copy');
    await act(async () => { promptButton.click(); });
    await act(async () => { promptButton.click(); await tick(); });
    assert.equal(promptButton.textContent, '已复制');

    await act(async () => { rejectFirst(new Error('late denial')); await tick(); });
    assert.equal(promptButton.textContent, '已复制', 'stale rejection ignored');
    assert.equal(card.querySelector('.s500-prompt-feedback'), null);
  } finally {
    await unmount();
  }
});

test('prompt copy failure shows selectable prompt with status semantics and recovers on retry', async () => {
  let attempts = 0;
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on('unhandledRejection', onUnhandled);
  const { document, window, act, unmount } = await mount({
    setupWindow: (win) => setPromptClipboard(win, {
      writeText: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('clipboard denied');
      },
    }),
  });
  try {
    const card = document.querySelector('.s500-card[data-rank="1"]');
    const promptButton = card.querySelector('.s500-prompt-copy');
    await act(async () => { promptButton.click(); await tick(); });

    assert.equal(promptButton.textContent, '使用提示词');
    const feedback = card.querySelector('.s500-prompt-feedback');
    assert.ok(feedback, 'prompt feedback shown on failure');
    const status = feedback.querySelector('[role="status"]');
    assert.equal(status.textContent, '复制失败，请手动选择提示词');
    assert.equal(promptButton.getAttribute('aria-describedby'), status.id);
    const code = feedback.querySelector('code.s500-prompt-text');
    assert.equal(code.textContent, RANK1_EXPECTED_PROMPT);
    assert.equal(window.getComputedStyle(code).userSelect, 'all');

    await act(async () => { code.click(); });
    assert.equal(document.querySelector('.s500-modal'), null, 'clicking prompt feedback text does not open detail');
    const range = window.document.createRange();
    range.selectNodeContents(code);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    await act(async () => { code.dispatchEvent(new window.MouseEvent('mouseup', { bubbles: true })); });
    assert.equal(document.querySelector('.s500-modal'), null);
    selection.removeAllRanges();

    await act(async () => { promptButton.click(); await tick(); });
    assert.equal(attempts, 2);
    assert.equal(card.querySelector('.s500-prompt-feedback'), null, 'success clears failure prompt and text');
    assert.equal(promptButton.getAttribute('aria-describedby'), null);
    assert.equal(promptButton.textContent, '已复制');
    assert.deepEqual(unhandled, [], 'no unhandled rejections escape');
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
    await unmount();
  }
});

test('missing or non-function clipboard writeText degrades to selectable prompt without throwing', async () => {
  for (const clipboardValue of [undefined, { writeText: 'not-a-function' }]) {
    const { document, act, unmount } = await mount({
      setupWindow: (win) => setPromptClipboard(win, clipboardValue),
    });
    try {
      const card = document.querySelector('.s500-card[data-rank="1"]');
      await act(async () => { card.querySelector('.s500-prompt-copy').click(); await tick(); });
      assert.equal(card.querySelector('.s500-prompt-feedback [role="status"]')?.textContent, '复制失败，请手动选择提示词');
      assert.equal(card.querySelector('.s500-prompt-text')?.textContent, RANK1_EXPECTED_PROMPT);
      assert.equal(card.querySelector('.s500-install').textContent, '安装');
    } finally {
      await unmount();
    }
  }
});

test('bottom action buttons share tag sizing rules and retain 44px coarse-pointer targets', async () => {
  const { document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const sheet = document.getElementById('dsh-star500-plugin-style').sheet;
    const topRules = [...sheet.cssRules];
    const ruleFor = (selector) => topRules.find((r) => r.selectorText === selector);
    const btnRule = ruleFor('.s500-panel-host .s500-card-action-btn');
    const tagRule = ruleFor('.s500-tag');
    const installRule = ruleFor('.s500-install');
    assert.ok(btnRule && tagRule && installRule);

    for (const prop of ['font-size', 'line-height', 'padding', 'border-radius']) {
      assert.equal(btnRule.style.getPropertyValue(prop), tagRule.style.getPropertyValue(prop), `${prop} matches .s500-tag`);
    }
    for (const prop of ['padding-top', 'padding-bottom', 'padding-left', 'padding-right']) {
      assert.equal(btnRule.style.getPropertyValue(prop), tagRule.style.getPropertyValue(prop), `${prop} matches .s500-tag`);
    }
    assert.equal(btnRule.style.getPropertyValue('border-width'), '1px');
    assert.equal(btnRule.style.getPropertyValue('border-style'), 'solid');
    assert.equal(btnRule.style.getPropertyValue('height'), '');
    assert.notEqual(btnRule.style.getPropertyValue('min-height'), '32px');
    assert.equal(installRule.style.getPropertyValue('min-height'), '', '.s500-install has no min-height declaration');
    assert.doesNotMatch(installRule.cssText, /min-height:\s*32px/);

    const sampleButtons = [...document.querySelectorAll('.s500-prompt-copy, .s500-card-action-btn')].slice(0, 2);
    for (const b of sampleButtons) assert.equal(b.querySelector('svg'), null, 'buttons are text-only without icons');

    const coarseRule = topRules.find((r) => r.media?.mediaText?.includes('pointer: coarse'));
    assert.ok(coarseRule, 'coarse media block exists');
    const coarseInner = [...coarseRule.cssRules];
    const hostBtn = coarseInner.find((r) => r.selectorText === '.s500-panel-host button');
    assert.equal(hostBtn?.style.getPropertyValue('min-width'), '44px');
    assert.equal(hostBtn?.style.getPropertyValue('min-height'), '44px');

    const probeButtons = [
      document.querySelector('.s500-prompt-copy'),
      document.querySelector('.s500-install'),
      document.querySelector('.s500-skill-prompt-install'),
    ];
    for (const btn of probeButtons) {
      for (const prop of ['min-height', 'min-width']) {
        const values = coarseInner
          .filter((r) => r.selectorText && r.selectorText.split(',').some((sel) => btn.matches(sel.trim())))
          .map((r) => r.style.getPropertyValue(prop))
          .filter(Boolean)
          .map((v) => parseFloat(v));
        assert.ok(values.length > 0 && Math.max(...values) >= 44, `${btn.className} gets ${prop} >= 44px in coarse mode`);
      }
    }
  } finally {
    await unmount();
  }
});


const SKILL_INSTALL_TEMPLATE = (href) => `当前 Skill 仓库：${href}，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用`;

test('Skill 使用提示词 and 安装 copy exact prompts without installBundle, remote.skills or network calls', async () => {
  const written = [];
  const installCalls = [];
  const skillAccess = [];
  const skillCatalog = new Proxy({}, {
    get: (_t, key) => { skillAccess.push(['get', key]); return async () => { skillAccess.push(['call', key]); }; },
  });
  const pluginManager = {
    installBundle: async (...args) => { installCalls.push(args); return { ok: true, value: { application: 'applied' } }; },
  };
  const { document, network, contextGets, act, unmount } = await mount({
    pluginManager,
    skillCatalog,
    observeNetwork: true,
    setupWindow: (win) => setPromptClipboard(win, { writeText: async (text) => { written.push(text); } }),
  });
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const market = marketPage(document, 'Skill 市场');
    const pmReadsBefore = contextGets.filter((n) => n === 'remote.pluginManager').length;

    await act(async () => { setSearch(market, 'mattpocock/skills'); });
    const mattCard = market.querySelector('.s500-card');
    assert.equal(mattCard.querySelector('.s500-name').textContent, 'mattpocock/skills');
    const usageBtn = mattCard.querySelector('.s500-prompt-copy');
    await act(async () => { usageBtn.click(); await tick(); });
    assert.deepEqual(written, ['当前 Skill 仓库：https://github.com/mattpocock/skills，介绍其中的 Skill 功能以及如何在 DSH 中使用']);
    assert.equal(usageBtn.textContent, '已复制');
    assert.equal(mattCard.querySelector('.s500-skill-prompt-install').textContent, '安装');
    assert.equal(document.querySelector('.s500-modal'), null);

    await act(async () => { setSearch(market, ''); });
    const openclawCard = market.querySelector('.s500-card[data-rank="2"]');
    const installBtn = openclawCard.querySelector('.s500-skill-prompt-install');
    await act(async () => { installBtn.click(); await tick(); });
    assert.equal(written.length, 2);
    assert.equal(written[1], SKILL_INSTALL_TEMPLATE('https://github.com/openclaw/openclaw'));
    assert.ok(written[1].includes('README') && written[1].includes('SKILL.md'));
    assert.ok(written[1].includes('~/.dsh/skills/<skill-name>/') && written[1].includes('.dsh/skills/<skill-name>/'));
    assert.ok(written[1].includes('<skill-name>'), 'placeholder not replaced by repository name');
    assert.equal(installBtn.textContent, '已复制');
    assert.ok(!installBtn.classList.contains('s500-install') && !installBtn.classList.contains('is-installed'));
    assert.ok(!openclawCard.textContent.includes('已安装'), 'never claims Skill installed');

    assert.equal(installCalls.length, 0, 'installBundle never invoked');
    assert.equal(contextGets.filter((n) => n === 'remote.pluginManager').length, pmReadsBefore, 'pluginManager never looked up again for Skill actions');
    assert.deepEqual(skillAccess, [], 'remote.skills never read or called');
    assert.equal(contextGets.includes('remote.skills'), false);
    assert.deepEqual(network, [], 'zero network traffic');
  } finally {
    await unmount();
  }
});

test('Skill install prompt copy denial shows full text then recovers to 已复制 and reverts after 2s without 已安装', async () => {
  let attempts = 0;
  let timers;
  const expected = SKILL_INSTALL_TEMPLATE('https://github.com/openclaw/openclaw');
  const { document, act, unmount } = await mount({
    setupWindow: (win) => {
      timers = installPromptTimers(win);
      setPromptClipboard(win, {
        writeText: async () => { attempts += 1; if (attempts === 1) throw new Error('denied'); },
      });
    },
  });
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const card = marketPage(document, 'Skill 市场').querySelector('.s500-card[data-rank="2"]');
    const installBtn = card.querySelector('.s500-skill-prompt-install');
    await act(async () => { installBtn.click(); await tick(); });

    assert.equal(installBtn.textContent, '安装');
    const feedback = card.querySelector('.s500-prompt-feedback');
    assert.ok(feedback);
    assert.equal(feedback.querySelector('[role="status"]')?.textContent, '复制失败，请手动选择提示词');
    assert.equal(installBtn.getAttribute('aria-describedby'), feedback.querySelector('[role="status"]').id);
    assert.equal(feedback.querySelector('.s500-prompt-text')?.textContent, expected);
    assert.ok(!card.textContent.includes('已安装'));

    await act(async () => { feedback.querySelector('code').click(); });
    assert.equal(document.querySelector('.s500-modal'), null, 'clicking Skill failure prompt text does not open detail');

    await act(async () => { installBtn.click(); await tick(); });
    assert.equal(attempts, 2);
    assert.equal(card.querySelector('.s500-prompt-feedback'), null);
    assert.equal(installBtn.getAttribute('aria-describedby'), null);
    assert.equal(installBtn.textContent, '已复制');
    assert.ok(!card.textContent.includes('已安装'));

    await act(async () => { timers.advance(2000); });
    assert.equal(installBtn.textContent, '安装');
  } finally {
    await unmount();
  }
});

test('Skill browsing without network or pluginManager stays offline and GitHub link never copies or opens detail', async () => {
  const written = [];
  const { window, document, network, act, unmount } = await mount({
    observeNetwork: true,
    setupWindow: (win) => setPromptClipboard(win, { writeText: async (text) => { written.push(text); } }),
  });
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    await act(async () => { setSearch(skill, 'Claude'); });
    await act(async () => { buttonText(skill, '下一页').click(); });
    assert.match(skill.querySelector('.s500-page-range').textContent, /第 2 \//);

    const card = skill.querySelector('.s500-card');
    await act(async () => { card.click(); });
    const dialog = skill.querySelector('[role="dialog"]');
    assert.ok(dialog, 'detail opened');
    await act(async () => { dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    assert.equal(skill.querySelector('[role="dialog"]'), null);
    assert.equal(document.activeElement, card, 'focus returns to card after Escape');

    await act(async () => { setSearch(skill, 'mattpocock/skills'); });
    const mattCard = skill.querySelector('.s500-card');
    const link = mattCard.querySelector('a');
    assert.equal(link.getAttribute('href'), 'https://github.com/mattpocock/skills');
    assert.equal(link.getAttribute('target'), '_blank');
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
    link.addEventListener('click', (e) => e.preventDefault());
    await act(async () => { link.click(); });
    assert.equal(skill.querySelector('[role="dialog"]'), null, 'GitHub link does not open detail');
    assert.deepEqual(written, [], 'GitHub link does not copy prompt');
    assert.deepEqual(network, [], 'zero network requests');
  } finally {
    await unmount();
  }
});

test('MCP and model markets have no bottom prompt action bars or install buttons in card, list or detail', async () => {
  const { document, act, unmount } = await mount();
  try {
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    const mcp = marketPage(document, 'MCP 市场');
    for (const mode of ['card', 'list']) {
      await act(async () => { viewButton(mcp, mode).click(); });
      assert.equal(mcp.querySelector('.s500-card-actions, .s500-prompt-copy, .s500-skill-prompt-install, .s500-install'), null);
      assert.ok([...mcp.querySelectorAll('button')].every((b) => !/使用提示词|安装/.test(`${b.textContent} ${b.getAttribute('aria-label')}`)));
    }
    await act(async () => { mcp.querySelector('.s500-card').click(); });
    const dialog = mcp.querySelector('[role="dialog"]');
    assert.ok(dialog);
    assert.equal(dialog.querySelector('.s500-card-actions, .s500-prompt-copy, .s500-skill-prompt-install, .s500-install'), null);
    assert.ok([...dialog.querySelectorAll('button')].every((b) => !/使用提示词|安装/.test(`${b.textContent} ${b.getAttribute('aria-label')}`)));
    await act(async () => { dialog.querySelector('.s500-modal-close').click(); });

    await act(async () => { marketTab(document, '模型排行').click(); });
    const models = marketPage(document, '模型排行');
    assert.equal(models.querySelector('.s500-prompt-copy, .s500-skill-prompt-install'), null);
  } finally {
    await unmount();
  }
});

test('Skill prompt feedback stays isolated across market switches while plugin install finishes once', async () => {
  let timers;
  let finishInstall;
  const installCalls = [];
  const pluginManager = {
    installBundle: (spec) => new Promise((resolve) => { installCalls.push(spec); finishInstall = resolve; }),
  };
  const { document, act, unmount } = await mount({
    pluginManager,
    setupWindow: (win) => {
      timers = installPromptTimers(win);
      setPromptClipboard(win, { writeText: async () => {} });
    },
  });
  try {
    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    const skill = marketPage(document, 'Skill 市场');
    await act(async () => { setSearch(skill, 'Claude'); });
    await act(async () => { buttonText(skill, '下一页').click(); });
    const skillRange = skill.querySelector('.s500-page-range').textContent;
    const skillViewport = skill.querySelector('.s500-root');
    const skillGrid = skill.querySelector('.s500-grid');
    const rect = (top, height) => new document.defaultView.DOMRect(0, top, 280, height);
    skillViewport.getBoundingClientRect = () => rect(0, 240);
    skill.querySelector('.s500-toolbar').getBoundingClientRect = () => rect(0, 40);
    skillGrid.getBoundingClientRect = () => rect(80 - skillViewport.scrollTop, 5000);
    Object.defineProperties(skillViewport, { scrollHeight: { value: 5000 }, clientHeight: { value: 240 } });
    [...skillGrid.children].forEach((card, i) => { card.getBoundingClientRect = () => rect(80 + i * 100 - skillViewport.scrollTop, 100); });
    skillViewport.scrollTop = 260;
    await act(async () => { skill.querySelector('.s500-card .s500-prompt-copy').click(); await tick(); });
    assert.equal(skill.querySelector('.s500-card .s500-prompt-copy').textContent, '已复制');

    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    const mcp = marketPage(document, 'MCP 市场');
    assert.equal(mcp.querySelector('.s500-prompt-feedback, .s500-prompt-copy'), null);

    await act(async () => { marketTab(document, '精选插件').click(); });
    const curated = marketPage(document, '精选插件');
    const firstCuratedPrompt = curated.querySelector('.s500-card .s500-prompt-copy');
    assert.equal(firstCuratedPrompt.textContent, '使用提示词', 'Skill copied state does not leak into curated cards');
    assert.equal(curated.querySelector('.s500-prompt-feedback'), null);

    const curatedCard = curated.querySelector('.s500-card[data-rank="1"]');
    await act(async () => { curatedCard.querySelector('.s500-install').click(); });
    await act(async () => { curatedCard.querySelector('.s500-install-confirm').click(); });
    assert.equal(installCalls.length, 1);
    assert.equal(curatedCard.querySelector('.s500-install').textContent, '安装中…');

    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    await act(async () => { marketTab(document, 'MCP 市场').click(); });
    await act(async () => { marketTab(document, '精选插件').click(); });
    assert.equal(installCalls.length, 1, 'install count unchanged by market switches');
    assert.equal(curatedCard.querySelector('.s500-install').textContent, '安装中…');

    await act(async () => { timers.advance(2000); });
    await act(async () => { finishInstall({ ok: true, value: { application: 'applied', changed: true } }); await tick(); });
    assert.equal(curatedCard.querySelector('.s500-install').textContent, '已安装');

    await act(async () => { marketTab(document, 'Skill 市场').click(); });
    assert.equal(skill.querySelector('.s500-search').value, 'Claude');
    assert.equal(skill.querySelector('.s500-page-range').textContent, skillRange);
    assert.equal(skill.querySelector('.s500-root').scrollTop, 260, 'Skill reading position preserved');
    assert.equal(skill.querySelector('.s500-card .s500-prompt-copy').textContent, '使用提示词', 'timer elapsed cleanly while hidden');
    assert.ok(!skill.textContent.includes('已安装'), 'Skill tab never shows plugin installed state');
  } finally {
    await unmount();
  }
});
