# Tasks: Star500 下拉框样式美化

> 用户已直接要求「Star500Plugin 的 select 样式框要美化」，视为对本视觉修订的明确实施授权。

## 1. 下拉结构与样式实现

- [x] 1.1 在 `Star500Plugin/src/client/ModelLeaderboards.tsx` 中给「厂商」「展示数量」两个 `<select>` 加 `.s500-select-control` 包装与 `svg.s500-select-chevron`（`aria-hidden="true"`、`focusable="false"`），保留 `.s500-model-select`、`<label className="s500-ml-field">`、`aria-label` 与全部选项/事件逻辑。
- [x] 1.2 在 `Star500Plugin/src/client/styles.ts` 中改写 `.s500-model-select` 基础规则（`appearance: none`、固定高度、`0 30px 0 10px` 内边距、令牌边框/背景/字号、`text-overflow`），新增 `.s500-select-control` / `.s500-select-chevron` 及 hover/focus-visible/disabled/`:open`/`<option>` 规则；同步 `pointer: coarse` 44px 高度、`prefers-reduced-motion`，删除 `.s500-model-select-wrap` 死规则，给 `.s500-ml-field` 补 `min-width: 0`。

## 2. 测试、真实浏览器验收与发版同步

- [x] 2.1 在 `Star500Plugin/test/model-leaderboards-ui.test.mjs` 补充下拉包装/chevron 结构、无嵌套 label、无 `role="listbox"`、厂商下拉 `onChange` 筛选生效、死规则清理断言，并运行 `npm run build` 与 `npm run verify` 全部通过。
- [x] 2.2 用 Playwright + 本机 Chrome 实测 1440/1280/375 浅深主题与 375 `pointer: coarse` 下的 `appearance`、chevron 安全区间距与居中、焦点环、文字/chevron/option 对比度、下拉高度档位、横向溢出与 `selectOption` 筛选行为，复核截图视觉效果（深浅主题、窄屏、焦点态）。
- [x] 2.3 按 AGENTS.md 4.1 将 `Star500Plugin/package.json` 版本由 `0.5.1` 升至 `0.5.2` 并同步 `package-lock.json`（`version` 与 `packages[""].version`）和 `docs/dsh-market-submission.md` 待发布版本号；重新 `npm run build` 并通过 `check:build` 与 `openspec validate polish-star500-select-controls --strict`。
