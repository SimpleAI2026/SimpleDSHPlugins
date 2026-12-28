# Proposal

## Why

MulticaPlugin 当前所有单选下拉（共享 `Select` 与少量裸 `<select>`）在控件迁移后暴露出系统性的样式失效与视觉割裂：`density="compact"` 的 CSS 规则因选择器特异性低于 `.multica-plugin select` 而实际不生效，原生系统箭头与自定义 `chevron-down` 体系混用，禁用态缺少样式，label 与控件间距、字段容器和同一工具条/表单行内的字号、高度、边框、背景互不一致。现在界面整体间距与公共组件已完成一轮统一，下拉选择框成为页面上最显眼的不一致控件，需要在不改原生交互语义的前提下做一次全量收口。

## What Changes

- **统一原生 `Select` 触发器外观**：在保留原生 `<select>` 元素、原生键盘/方向键/首字母检索/移动端选择与 `selectOption()` 可测试性的前提下，设置 `appearance: none` 并使用与 `MultiSelect`/`ModelPicker` 同源的 `chevron-down` 自定义向下箭头，预留右侧图标安全区与文本省略规则；统一边框、圆角、背景、字重、hover/focus-visible/active/disabled 状态样式（补上当前只覆盖 `button:disabled` 的遗漏）及 `<option>` 前景/背景色与既有 `color-scheme` 协同。
- **修复 `Select` 结构与样式层叠**：消除无 `label` 时返回裸 fragment 导致 `hint`/`error` 直接散落成父级 flex/grid 子项的问题；统一通过 `FormField`/同构字段容器关联 `label htmlFor`（保留 `.multica-select-field` 与 `<select>` 上的 `multica-select`、`multica-select-${density}` 等契约类名），明确 `density="default" | "compact"` 高度与内边距档位的真实生效规则，清理 `.multica-select-compact` 被覆盖失效的死声明与迁移后遗留的 `> label > select`、`.multica-model-field > select`、`.multica-property-bar > label` 等死选择器。
- **按场景收口全部下拉实例**：全量盘点并治理 11 个业务/公共文件中的 23 处 `<Select>` 实例、1 处业务裸 `<select>`（`issue-detail.tsx` 优先级）以及同一表单/工具栏相邻的触发器（`ModelPicker`、`MultiSelect`、搜索框、按钮），覆盖顶栏 Workspace/语言、Issues 过滤条、Inbox 过滤条、Agents 列表搜索+可用性工具、Issue 详情属性栏（状态/优先级/负责人/项目）、关联候选下拉、评论 @ 提及、创建 Issue/Agent/Squad 表单与 `ModelPicker` 推理档位下拉。
- **视觉与交互验证**：在真实 Chrome 中验证浅/深主题、中/英文、375/520/640/900/1280px 及 `pointer: coarse` 场景下的计算高度/字号/左对齐/相邻底边对齐、文本不被自定义箭头遮挡、弹出列表配色可读、无页面横向溢出、键盘可操作与焦点环对比度达标。
- **明确不做（Non-goals）**：
  - 不把原生 `<select>` 重写为自制 `role="listbox"` 弹层组件，不破坏既有 `getByLabel(...).selectOption(...)` 测试用法、原生键盘语义、屏幕阅读器语义与移动端原生选择器。
  - 不改造 `ModelPicker` 模型列表浮层或 `MultiSelect` 多选逻辑的业务交互（仅统一它们的触发器视觉语言与图标对齐，保证与 `Select` 并排协调），不改 `SegmentedControl` 语义。
  - 不修改任何 `chat.*`/权限/选项业务提交逻辑与后端 API、数据表或 `cordis.patch.yml` 配置项；不为下拉选项添加搜索、多选或虚拟滚动等新功能；不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`。
  - 无 **BREAKING** 对外 API 变更；`Select` 既有 props（`label`、`hideLabel`、`options`、`hint`、`error`、`density`、`className` 及原生 `SelectHTMLAttributes`）全部保持兼容。

## Capabilities

### New Capabilities
- `multica-dsh-workbench`: 追加下拉选择框视觉与布局行为契约（`## ADDED Requirements`）。复用既有 `multica-dsh-workbench` 能力路径而非新建近义能力；因 `openspec/specs/` 当前为空（`openspec list --specs` 返回 `[]`），主 spec 基线文件尚不存在，故使用 `ADDED` 而非 `MODIFIED`（与在途 `polish-multica-inbox-page` 的「共享下拉控件契约」等同路径 `ADDED` 做法一致）。

### Modified Capabilities

无（不在本 change 使用 `## MODIFIED Requirements`：当前 `openspec/specs/` 下没有 `multica-dsh-workbench/spec.md` 基线，`MODIFIED` 在归档时会因目标 spec 不存在被拒绝；与既有 `Select` 相关的在途 Requirement 通过新 `ADDED` 需求细化约束并在 `design.md` 中逐项对齐冲突取舍，不篡改其他 change 的 delta 文件）。

## Impact

- **前端源码与 overlay**：
  - `MulticaPlugin/src/client/ui/Select.tsx`（字段包装结构、chevron 容器、`fieldClassName`、`label` 类型放宽为 `ReactNode`、保留全部既有 props 与类名契约）、`src/client/ui/ModelPicker.tsx`（推理档位 `Select` 与 `multica-model-field` 容器对齐）、`src/client/app/MulticaShell.tsx`（顶栏两个 `Select` 类名/包装兼容）。
  - `MulticaPlugin/src/client/styles.css`：下拉基础规则、`.multica-select-field`/`.multica-select-control`、hover/disabled/error 状态、各容器（`.multica-issue-filters`、`.multica-inbox-filters`、`.multica-team-list-tools`、`.multica-property-bar`、`.multica-status-select`、`.multica-add-relation`/`.multica-relation-candidate`、`.multica-composer-tools`、`.multica-form`/`.multica-agent-form`、`.multica-model-field`、`.multica-header`）选择器与特异性收敛、死规则清理、coarse/compact 断点同步。
  - 业务 overlay（全部位于 `MulticaPlugin/overlays/packages/views/`，改后须重算 `upstream/manifest.json` 的 `overlaySha256` 并通过 `npm run upstream:check`）：`agents/components/agents-page.tsx`、`agents/create/manual-create-agent-page.tsx`、`inbox/components/inbox-page.tsx`、`issues/components/comment-input.tsx`、`issues/components/issue-detail.tsx`（含 1 处裸 `<select>` 收口）、`issues/components/list-view.tsx`、`issues/surface/issue-surface.tsx`、`modals/create-issue-dialog.tsx`（含相邻裸 `<label><input>` 字段间距对齐或统一 `TextField` 的关联处理）、`squads/components/squad-detail-page.tsx`。
- **测试与脚本**：
  - `test/shared-ui.test.ts`（保持 `.multica-select-field` 为 `DIV`、非嵌套 label、`htmlFor` 关联、`multica-select-compact` 类与 `aria-describedby` 断言，并新增 wrapper/hover/disabled/chevron 结构断言）、`test/visual-contract.test.ts`（新增死选择器清理、`appearance: none`、chevron 间距与 `--multica-*` 令牌禁项契约）、`test/issue-execution-ui.test.ts`、`test/form-layout-ui.test.ts` 等若引用相关 DOM 结构同步核对。
  - `scripts/visual-interactions.mjs` 新增默认执行的 Select 专项场景（加入 `npm run test:e2e:workbench`）；核查 11 个含 `selectOption` 的脚本（`e2e-desktop.mjs`、`e2e-host-run.mjs`、`e2e-inbox-polish.mjs`、`e2e-issue-execution.mjs`、`e2e-issues.mjs`、`e2e-p8-workflow.mjs`、`e2e-team-polish.mjs`、`e2e-team.mjs`、`e2e-workspace.mjs`、`visual-check.mjs`、`visual-interactions.mjs`）不回归；若新增测试/支撑文件按规范登记 `upstream/manifest.json`。
  - 若新增可见 label 或提示文案，只复用 `locale/zh-CN.json` 与 `locale/en.json` 既有键（已核实 `issues.table.status`、`issues.detail.priority`、`issues.detail.assignee`（值 `Assignee`/`负责人` 对应键 `issues.detail.assignee`）、`issues.detail.project`、`shell.language.label` 等已存在），如需新键则两语言同步并通过 `i18n-contract` 测试。
- **基线与跨 change 依赖（重要）**：本分析基于当前工作区 `polish-multica-ui-and-agent-chat` 实施后的代码（`package.json` 版本已为未提交的 `0.9.0`），该 change 尚有未提交的 6.5 权限提示修复改动。实施本 change 前需确认工作区基线状态；发版 bump 按 AGENTS.md 4.1 处理——若与未提交的 `0.9.0` 同批交付则沿用该版本并在 README 补充 Select 美化说明，若独立提交发布则因属视觉/样式修订升 PATCH（`0.9.0` → `0.9.1`）并同步三处 lock/package 版本；`engines.dsh`（`>=0.3.0-rc.5 <0.4.0-0`）与依赖不变。归档 `multica-dsh-workbench` delta 时需与同路径其他未归档 change 协调顺序，避免并行归档冲突。
