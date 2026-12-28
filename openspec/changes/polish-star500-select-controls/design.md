# Design: Star500 下拉框样式美化

## 1. 现状与测量依据

真实 Chrome（Playwright 挂载构建后的 `lib/client.js`）实测「模型排行」筛选行：
- `厂商` 下拉（`.s500-model-select`）：`appearance: auto`、`font-size: 13px`、`height: 36px`、`background: var(--s500-surface-2)`（浅灰 `#f4f5f7`），宽度 159px；`展示数量` 宽 90px、同高。
- 同排 `.s500-ml-seg` 分段组高 36px，`.s500-ml-search` 搜索框高 34px（三者垂直中心均为 365px）。
- 视觉问题：原生粗黑三角箭头与 Star500 1.25–1.5px 描边 SVG 图标体系不一致；下拉灰实底与分段组灰底（`surface-2`）同质混在一起，缺少清晰的输入触发器边界；右侧原生箭头区与文本间距由浏览器默认控制，深色下箭头与边框层次粗糙；`.s500-model-select-wrap`（977–983 行）在 TSX 中零引用，属死规则。

## 2. 结构方案（D-01：原生内核 + 轻量 chevron 包装）

在 `ModelLeaderboards.tsx` 中保持 `<label className="s500-ml-field">` → `<span className="s500-ml-field-label">` + 控件的结构，仅将 `<select>` 包进：

```tsx
<span className="s500-select-control">
  <select className="s500-model-select" aria-label="..." ...>...</select>
  <svg className="s500-select-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
    <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
</span>
```

- `<select>` 保留 `.s500-model-select`、`aria-label`、`value`、`onChange` 及全部 `<option>` 子节点，测试与外部脚本按 `select.s500-model-select` 或 label 定位不受影响。
- `.s500-select-control` 为 `position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%`，**不设 `overflow: hidden`**，避免裁剪 `:focus-visible` 外扩焦点环。
- chevron 用 `currentColor`，由 CSS `color` 控制颜色，深浅主题自动继承，无需双份 data URI；`path` 顶点范围 y=6..10，几何中心恰为 16×16 viewBox 的 y=8。

## 3. 样式与尺寸档位（D-02）

直接改写 `.s500-model-select` 基础块（而非叠加高特异性补丁），删除 `.s500-model-select-wrap` 死规则：

- `.s500-select-control`：`position: relative; display: inline-flex; align-items: center; min-width: 0; max-width: 100%;`。
- `.s500-model-select`：
  - `appearance: none; -webkit-appearance: none;`
  - 固定高度档位 `height: 32px; min-height: 32px;`（与相邻 36px seg / 34px search 经 `align-items: center` 垂直居中，截图复核协调；粗指针提升至 44px）
  - `padding: 0 30px 0 10px;`（右侧 30px 安全区：chevron 宽 14、`right: 9px` → chevron 左缘在 `right - 23`，文本右缘在 `right - 30`，净间距 7px；chevron 右缘距框右 9px）
  - `border: 1px solid var(--s500-border); border-radius: var(--s500-radius-sm); background-color: var(--s500-surface); color: var(--s500-text);`（elevated `surface` 触发器，与 `surface-2` 灰底分段组区分开，配干净边框）
  - `font: inherit; font-size: var(--s500-text-sm); font-weight: 500; line-height: 1.5; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0; max-width: 100%;`
  - `transition: border-color var(--s500-dur-fast) var(--s500-ease-out), background-color var(--s500-dur-fast) var(--s500-ease-out), box-shadow var(--s500-dur-fast) var(--s500-ease-out);`
- `.s500-select-chevron`：`position: absolute; right: 9px; top: 50%; transform: translateY(-50%); width: 14px; height: 14px; color: var(--s500-text-2); pointer-events: none; transition: color var(--s500-dur-fast) var(--s500-ease-out), transform var(--s500-dur-fast) var(--s500-ease-out);`
- 状态：
  - hover（非禁用）：`.s500-select-control:hover` 内 `<select>` `border-color: color-mix(in srgb, var(--s500-aa-primary) 55%, var(--s500-border))`（或直接 `var(--s500-aa-primary)`，用模型榜统一的紫色语义），chevron `color: var(--s500-aa-primary)`。
  - `:focus-visible`：`outline: 2px solid var(--s500-aa-primary); outline-offset: 2px; border-color: var(--s500-aa-primary);`（复用模型榜主色，浅色 `#8842fd` 与深色 `#c394ff` 对比度均远高于 3:1）。
  - disabled：`.s500-select-control:has(> .s500-model-select:disabled)` `opacity: 0.5`，`<select>:disabled` `cursor: not-allowed`（chevron 随父容器同步变淡，不叠双重 opacity）。
  - `:open` 渐进增强：`.s500-select-control > .s500-model-select:open` 边框色用 `--s500-aa-primary`，`.s500-select-control:has(> .s500-model-select:open) .s500-select-chevron` `transform: translateY(-50%) rotate(180deg)`（不支持 `:open` 的旧内核自动忽略）。
  - `<option>`：`.s500-model-select option { background-color: var(--s500-surface); color: var(--s500-text); }` 配合 `.s500-panel-host` 已有的 `color-scheme`。
- 响应式与可达性：
  - 既有 `@media (pointer: coarse)` 中的 `.s500-model-select { min-height: 44px; }` 更新为 `height: 44px; min-height: 44px;`（位于 `.s500-model-select` 基础块之后，同特异性后写覆盖）。
  - 既有 `@media (prefers-reduced-motion: reduce)` 补充 `.s500-panel-host .s500-model-select, .s500-panel-host .s500-select-chevron { transition: none; }`。
  - `.s500-ml-field` 补 `min-width: 0`，窄屏由 `.s500-ml-filter-row` 自然 `flex-wrap: wrap` 换行。
- 窄屏紧凑并排（已实测落地）：包装类名分别为 `s500-select-control-vendor`（`width: auto` 桌面自适应）与 `s500-select-control-limit`。在既有 `@media (max-width: 560px)` 中令首行筛选 `.s500-ml-filter-row` `column-gap: 8px`、`.s500-ml-field` `gap: 4px; white-space: nowrap`，下拉宽度 100% 填满包装，厂商包装 `124px`、数量包装 `84px`（「全部厂商 (24)」文本 77px + 42px 边框内边距 = 119px ≤ 124px，「Top 15」79px ≤ 84px，均完整显示不省略）。375px（含 `pointer: coarse`）下两栏同排且横向溢出为 0；320px 极窄屏自动换行且横向溢出为 0。

## 4. 验证方案

- 单元测试（jsdom）：两个 `<select>` 均为 `.s500-select-control` 直接子元素且带 `s500-model-select`、有兄弟 `svg.s500-select-chevron`（`aria-hidden="true"`），无 `role="listbox"`、无嵌套 `label label`；`aria-label` 不变；切换厂商 select 的值后表格行同步过滤；`CURATED_CSS` 含 `appearance: none` 且不含 `.s500-model-select-wrap`。
- 真实 Chrome（Playwright）：
  - 1440×900、1280×800、375×812 浅/深主题：chevron bbox 在安全区内且垂直居中偏差 ≤1px、`pointer-events: none`、文本与 chevron 不重叠；`:focus-visible` outline ≥2px 且 wrapper 无 `overflow: hidden`；文字/chevron/option 对比度分别 ≥4.5 / ≥3 / ≥4.5；无横向溢出。
  - 375px `hasTouch` + `isMobile`（`pointer: coarse`）上下文：下拉高度 ≥44px 且无横向溢出。
  - 下拉实际选择（`selectOption`）验证筛选与 Top N 数量功能正常。
- 发版检查：`npm run build` + `npm run verify` + `openspec validate polish-star500-select-controls --strict`。
