# Tasks

> **用户已于 2026-12-26 明确批准 `polish-star500-market-visuals` change 并授权实施**（不执行 `git commit` / `git push`）。

## 1. 视觉 token 与基础可访问性样式

- [x] 1.1 在 `src/client/styles.ts` 按 design D1 建立空间/圆角/字号/语义颜色/阴影/动效 token，补齐 `body[data-ds-dark-theme]` 覆盖、文本选中与滚动条样式；组件规则不再散写 11px 字号、旧状态色和弱对比文字色。验证：`npm run typecheck` 通过，脚本检查颜色/字号/圆角 token 计数，关键组合对比度达到 spec 阈值。
- [x] 1.2 重做工具栏、市场/筛选 tabs、chip、按钮、分页、标签选择器和空状态的完整 hover/active/disabled/focus 状态；搜索框维持 `1px` 边线和无 outline/box-shadow 的单圈焦点；补充通用 `:focus-visible` 与 forced-colors 规则。验证：更新后的 UI 焦点测试通过，JSDOM 检查搜索 `outline: none`、`box-shadow: none`、`border-width: 1px` 且边框使用 `accent-strong`。
- [x] 1.3 在样式中实现卡片名称自然换行、列表名称单行省略、排名徽标、用途分隔、卡片底部账本行和弹窗详情层级，保留卡片简介完整显示、细描边无填充标签与现有瀑布流选择器。验证：UI 测试断言 card/list 名称计算 `white-space`、`text-overflow` 和 `overflow-wrap`，既有长简介与标签测试通过。

## 2. SVG 图标与安装/复制反馈行为

- [x] 2.1 在 `MarketViews.tsx` 与 `index.tsx` 用一致的线性 SVG 替换外链 `↗`、弹窗关闭 `×` 并为返回对话增加箭头图标，保持文字、`href`、`target`、`rel`、`aria-label` 与键盘行为不变，SVG 均 `aria-hidden`。验证：typecheck 与图标/详情/返回对话测试通过。
- [x] 2.2 在 `CuratedMarket.tsx` 按 `installMessagePresentation` 映射成功/失败/取消或不可用三类反馈：失败保持 `.is-error` + `role="alert"`，成功 `.is-ok` + `role="status"`，取消与 unavailable 使用 `.is-status` + `role="status"` 且不是 `.is-error`；保持重试、手动命令和主按钮「安装」逻辑。验证：更新取消测试并新增 unavailable 与 failed 对照测试，`npm test -- --test-name-pattern="安装|cancelled|unavailable"`（或 Node 等价参数）通过。
- [x] 2.3 新增文件内 `CopyCommandButton` 并同时用于卡片 `InstallPanel` 与详情 `PluginDetailModal`；处理无剪贴板接口、Promise reject、成功后清错和 `aria-describedby` 关联，保留命令文本可选中。验证：新增“先失败后成功”和“无接口”两类 UI 测试，以及详情复制复用断言，全部通过。
- [x] 2.4 更新 `Star500Plugin/README.md` 的卡片名称显示、焦点/触屏目标、安装取消/未执行状态与复制失败反馈说明。验证：文档描述与 spec/实现一致，无功能、网络或数据范围误述。

## 3. 触屏与浏览器原生状态

- [x] 3.1 在样式中加入 `@media (pointer: coarse)`，使所有可见按钮和输入框的实际尺寸至少 44×44px，并覆盖固定宽高图标按钮，保证 flex gap 下热区不重叠；保留桌面紧凑尺寸。验证：真实 Chrome 在粗指针模拟下遍历三个市场和弹窗所有可见按钮，宽高均 ≥44px 且无控件重叠。
- [x] 3.2 补齐 `prefers-reduced-motion`（所有过渡为 none）和 forced-colors 焦点/选中规则。验证：真实 Chrome 模拟 reducedMotion 与 forcedColors 时计算样式符合 spec，搜索和按钮焦点可辨。

## 4. 版本与发布产物

- [x] 4.1 将 `Star500Plugin/package.json` 版本 `0.3.0` 升 MINOR 为 `0.4.0`，同步 `package-lock.json` 顶层与 `packages[""].version`，检查并最小同步 `docs/dsh-market-submission.md` 中 Star500 版本引用（只改确实存在且属于本插件的引用）。验证：JSON 解析一致，AGENTS.md 4.1 全插件扫描确认其它插件未被无故 bump。
- [x] 4.2 在 `Star500Plugin/` 运行 `npm run build` 更新 `lib/`，不手工编辑生成物。验证：`npm run check:build` 通过。

## 5. 全量与真实浏览器验收

- [x] 5.1 在 `Star500Plugin/` 运行 `npm run verify`（data:check、typecheck、check:build、check:bundle、全部测试）。验证：退出码 0，记录测试通过/失败/跳过数。
- [x] 5.2 用 Chrome/Playwright 在真实渲染 harness 中做改前/改后对照：浅/深色 × 375/768/1280、card/list、标签展开、安装面板状态、详情弹窗；检查无横向溢出、无卡片重叠、名称显示符合契约、关键文字/背景计算色对比度、搜索单圈和图标可访问性，并保存本轮截图人工查看。验证：全部断言通过，关键截图经 ReadMediaFile 复核无视觉退化。
- [x] 5.3 在仓库根运行 `openspec validate polish-star500-market-visuals --strict` 与 `openspec validate --all --strict`，并确认未改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 和无关插件源码；检查 `git status` 与定向 diff，清理本次临时 harness/截图。验证：本 change strict 通过；全量校验若因无关 change 失败则记录原始差异且不修改他人文件。

## Workflow follow-up

- 用户验收后如需归档，再确认 `openspec archive polish-star500-market-visuals` 与既有未归档 Star500 change 的合并顺序，并复核 `openspec/specs/`；本次不自动归档或提交 Git。
