# Proposal

## Why

Star500Plugin 的全部 `<select>` 下拉框（「模型排行」筛选条中的「厂商」「展示数量」两处，共用 `.s500-model-select`）目前仍是浏览器原生 `appearance: auto` 外观：粗黑原生箭头、偏灰的实底填充（`--s500-surface-2`）、与 Star500 细线条 SVG 图标体系不一致；右侧仅 12px 内边距，文本与原生箭头间距局促；窄屏下原生控件内边距偏大导致换行松散。需要在保留原生 `<select>` 交互与可访问语义的前提下做一次视觉美化与对齐收口。

## What Changes

- 为 `.s500-model-select` 引入轻量包装 `<span className="s500-select-control">` 与内联 SVG 向下 chevron（`.s500-select-chevron`，`aria-hidden="true"`、`pointer-events: none`），`<select>` 设置 `appearance: none`，统一边框、圆角、背景、字号字重、右侧 chevron 安全区间距与 `text-overflow: ellipsis`。
- 统一 hover、focus-visible（不被容器裁剪的高对比焦点环）、disabled（文字/边框/箭头同步变淡且禁用光标）、`:open`（渐进增强）与 `<option>` 前景/背景令牌配色，兼容 `--s500-*` 令牌与 DSH 浅色/深色 `color-scheme`。
- 固定桌面高度档位，清理未使用的 `.s500-model-select-wrap` 死样式，同步 `@media (pointer: coarse)` 触控高度 ≥44px 与 `prefers-reduced-motion`。
- **明确不做（Non-goals）**：不把原生 `<select>` 改成自制 `role="listbox"` 弹层；不改变两个下拉的 `aria-label`、选项值、选项顺序、`value`/`onChange` 业务逻辑或外层 `<label className="s500-ml-field">` 关联；不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`。

## Capabilities

### New Capabilities

- `star500-model-leaderboards`: 追加「模型排行」筛选下拉框的视觉与交互契约（`## ADDED Requirements`）。复用既有 `star500-model-leaderboards` 能力路径而非新建近义能力；因 `openspec/specs/` 当前为空（主 spec 基线尚未归档生成），沿用仓库内其他在途 change（如 `polish-multica-select-controls`）的做法使用 `ADDED` 而非 `MODIFIED`。

### Modified Capabilities

无（不使用 `## MODIFIED Requirements`：当前 `openspec/specs/` 下没有 `star500-model-leaderboards/spec.md` 基线，且不改其他在途 change 的 delta 文件）。

## Impact

- 前端源码：`Star500Plugin/src/client/ModelLeaderboards.tsx`（两个 `<select>` 外层加 `.s500-select-control` 与 chevron SVG，类名与 `aria-label` 保持不变）、`Star500Plugin/src/client/styles.ts`（`.s500-model-select` 专属规则、`.s500-select-control` / `.s500-select-chevron`、状态样式与 media query）。
- 测试：`Star500Plugin/test/model-leaderboards-ui.test.mjs` 增加包装结构、原生语义与筛选联动断言，并用 Playwright + 本机 Chrome 做浅/深主题、1440/1280/375 宽度与粗指针触控下的真实几何与对比度验收。
- 发布物与版本：重新执行 `npm run build` 更新 `lib/client.js`；按 AGENTS.md 4.1 将 `Star500Plugin` 版本按 PATCH 递增（`0.5.1` → `0.5.2`），同步 `package-lock.json` 与 `docs/dsh-market-submission.md` 的待发布版本引用。`engines.dsh` 与依赖不变。
