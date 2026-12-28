import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const requireFromNode = createRequire(import.meta.url);
const React = requireFromNode('react');
const jsxRuntime = requireFromNode('react/jsx-runtime');
const { createRoot } = requireFromNode('react-dom/client');
const { act } = React;

function setupDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://dsh.local/',
    pretendToBeVisual: true,
  });
  const globals = [
    'window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'SVGElement',
    'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'MutationObserver',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame',
  ];
  const saved = {};
  for (const k of globals) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return {
    dom,
    cleanup() {
      for (const k of globals) {
        if (saved[k]) Object.defineProperty(globalThis, k, saved[k]);
        else delete globalThis[k];
      }
      dom.window.close();
    },
  };
}

async function mountModelsTab(dom) {
  const clientCode = await readFile(join(root, 'lib/client.js'), 'utf8');
  let loaded;
  vm.runInNewContext(clientCode, {
    window: Object.assign(dom.window, { __ModuleLoader__: { load: (def) => { loaded = def; } } }),
    document: dom.window.document,
    navigator: dom.window.navigator,
    console,
    setTimeout,
    clearTimeout,
  });
  const plugin = loaded.factory((name) => {
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return jsxRuntime;
    throw new Error('Unexpected require: ' + name);
  });
  let PanelComponent;
  const ctx = {
    effect(fn) { fn(); },
    slots: {
      inject(_name, fn) { fn(); },
      register(meta, Comp) {
        if (meta.name === 'main') PanelComponent = Comp;
      },
    },
    get() { return null; },
  };
  plugin.apply(ctx);
  const container = dom.window.document.getElementById('root');
  const reactRoot = createRoot(container);
  await act(async () => {
    reactRoot.render(React.createElement(PanelComponent));
  });
  const modelsTab = [...container.querySelectorAll('[role="tab"]')].find((el) => el.textContent.includes('模型排行'));
  assert.ok(modelsTab, '模型排行 tab must exist');
  await act(async () => {
    modelsTab.click();
  });
  return { container, reactRoot };
}

test('ModelLeaderboards renders 6 AA-style composite tabs and NO per-source blocks or Hugging Face', async () => {
  const { dom, cleanup } = setupDom();
  try {
    const { container, reactRoot } = await mountModelsTab(dom);
    const text = container.textContent;

    for (const label of ['综合智能', '编码与工程', '智能体', '成本与性价比', '速度与延迟', '上下文与特性']) {
      assert.ok(text.includes(label), `Expected composite tab "${label}"`);
    }

    assert.ok(!text.includes('Hugging Face 基准榜'), 'Must not display Hugging Face 基准榜');
    assert.ok(!text.includes('Hugging Face 模型库'), 'Must not display Hugging Face 模型库');

    const styleTag = dom.window.document.getElementById('dsh-star500-plugin-style');
    assert.ok(styleTag?.textContent.includes('--s500-aa-primary: #8842fd'), 'AA primary purple token must be present');

    const costTab = [...container.querySelectorAll('.s500-ml-board-tab')].find((el) => el.textContent.includes('成本与性价比'));
    assert.ok(costTab);
    await act(async () => { costTab.click(); });
    assert.ok(container.textContent.includes('越低越好'), 'Cost tab must show 越低越好');
    assert.ok(container.textContent.includes('OpenRouter 单价'), 'Cost tab must render separate OpenRouter 单价 column');
    assert.ok(container.textContent.includes('综合成本分'), 'Cost tab must label composite score column clearly');
    const speedTab = [...container.querySelectorAll('.s500-ml-board-tab')].find((el) => el.textContent.includes('速度与延迟'));
    assert.ok(speedTab);
    await act(async () => { speedTab.click(); });
    assert.ok(container.textContent.includes('默认按任务耗时升序排列'), 'Speed tab must clearly state sorting by 任务耗时');
    assert.ok(container.textContent.includes('综合速度分'), 'Speed tab must show 综合速度分 column');

    const intelTab = [...container.querySelectorAll('.s500-ml-board-tab')].find((el) => el.textContent.includes('综合智能'));
    await act(async () => { intelTab.click(); });

    const firstModelBtn = container.querySelector('.s500-model-name-btn');
    assert.ok(firstModelBtn, 'Table must render clickable model rows');
    await act(async () => { firstModelBtn.click(); });
    const dialog = container.querySelector('[role="dialog"]');
    assert.ok(dialog, 'Clicking a model must open detail modal');
    assert.ok(dialog.textContent.includes('四家来源原始指标与重归一权重'), 'Detail modal must show 4-source breakdown');
    const modalBody = dialog.querySelector('.s500-modal > .s500-modal-body');
    assert.ok(modalBody, 'Detail modal content must live inside .s500-modal-body so it scrolls within max-height');
    assert.ok(modalBody.querySelector('.s500-ml-kpi-grid'), 'Modal body must contain KPI grid');
    assert.ok(modalBody.querySelector('.s500-model-table'), 'Modal body must contain 4-source table');

    const closeBtn = dialog.querySelector('.s500-modal-close');
    await act(async () => { closeBtn.click(); });
    assert.equal(container.querySelector('[role="dialog"]'), null);

    // Search -> empty state -> reset
    const searchInput = container.querySelector('.s500-ml-search');
    assert.ok(searchInput);
    const nativeSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      nativeSetter.call(searchInput, 'ZZZ-NON-EXISTENT-MODEL-999');
      const propsKey = Object.keys(searchInput).find((k) => k.startsWith('__reactProps$'));
      assert.ok(propsKey, 'React props key must exist on search input');
      searchInput[propsKey].onChange({ target: searchInput, currentTarget: searchInput });
    });
    assert.ok(container.textContent.includes('没有符合条件的模型或榜单'), 'Empty state must display');
    const resetBtn = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('清除筛选'));
    assert.ok(resetBtn);
    await act(async () => { resetBtn.click(); });
    assert.ok(container.querySelectorAll('.s500-model-name-btn').length > 0, 'Resetting filters restores rows');

    await act(async () => { reactRoot.unmount(); });
  } finally {
    cleanup();
  }
});

test('ModelLeaderboards root reuses .s500-root scroll viewport so content fills, centers and scrolls', async () => {
  const { dom, cleanup } = setupDom();
  try {
    const { container, reactRoot } = await mountModelsTab(dom);
    const modelsPage = container.querySelector('section[role="tabpanel"]:not([hidden])');
    assert.ok(modelsPage, 'Active market tabpanel must exist');
    const mlRoot = modelsPage.querySelector(':scope > .s500-root.s500-ml-root');
    assert.ok(mlRoot, 'ModelLeaderboards root must be a direct child of tabpanel carrying .s500-root');

    const cs = dom.window.getComputedStyle(mlRoot);
    assert.ok(cs.overflow === 'auto' || cs.overflowY === 'auto', '.s500-root must give overflow: auto');
    assert.ok(cs.flex === '1 1 auto' || cs.flexGrow === '1', '.s500-root must give flex: 1 1 auto to fill width');
    assert.ok(cs.minHeight === '0px' || cs.minHeight === '0', '.s500-root must give min-height: 0');
    assert.ok(cs.padding.includes('--s500-gutter') || (cs.paddingLeft !== '' && cs.paddingLeft !== '0px'), '.s500-root must apply --s500-gutter horizontal padding');

    await act(async () => { reactRoot.unmount(); });
  } finally {
    cleanup();
  }
});

test('ModelLeaderboards selects use custom chevron wrapper while preserving native select semantics', async () => {
  const { dom, cleanup } = setupDom();
  try {
    const { container, reactRoot } = await mountModelsTab(dom);
    const styleText = dom.window.document.getElementById('dsh-star500-plugin-style').textContent;
    assert.ok(styleText.includes('appearance: none'), 'select CSS must disable native appearance');
    assert.ok(!styleText.includes('.s500-model-select-wrap'), 'dead .s500-model-select-wrap rule must be removed');

    for (const label of ['按厂商筛选', '主图展示数量']) {
      const select = container.querySelector(`select.s500-model-select[aria-label="${label}"]`);
      assert.ok(select, `${label} must stay a native <select> with .s500-model-select`);
      const wrapper = select.parentElement;
      assert.equal(wrapper.tagName, 'SPAN');
      assert.ok(wrapper.classList.contains('s500-select-control'), 'select parent must be .s500-select-control');
      const chevron = wrapper.querySelector(':scope > svg.s500-select-chevron');
      assert.ok(chevron, 'wrapper must contain direct child svg.s500-select-chevron');
      assert.equal(chevron.getAttribute('aria-hidden'), 'true');
      assert.equal(chevron.getAttribute('focusable'), 'false');
      assert.ok(wrapper.closest('label.s500-ml-field'), 'control stays inside label.s500-ml-field');
    }
    assert.equal(container.querySelectorAll('label label').length, 0, 'must not nest labels');
    assert.equal(container.querySelectorAll('[role="listbox"]').length, 0, 'must not render custom listbox');

    const vendorSelect = container.querySelector('select[aria-label="按厂商筛选"]');
    const targetOption = [...vendorSelect.options].find((o) => o.value !== 'all');
    assert.ok(targetOption, 'vendor select must have concrete vendor options');
    const nativeSelectSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set;
    await act(async () => {
      nativeSelectSetter.call(vendorSelect, targetOption.value);
      const propsKey = Object.keys(vendorSelect).find((k) => k.startsWith('__reactProps$'));
      vendorSelect[propsKey].onChange({ target: vendorSelect, currentTarget: vendorSelect });
    });
    assert.equal(vendorSelect.value, targetOption.value, 'select keeps native controlled value');
    const rows = [...container.querySelectorAll('.s500-ml-table-card tbody tr')];
    assert.ok(rows.length > 0, 'filtered table still renders rows');
    for (const row of rows) {
      assert.equal(row.children[2].textContent, targetOption.value, 'each row vendor matches selected vendor');
    }

    await act(async () => { reactRoot.unmount(); });
  } finally {
    cleanup();
  }
});
