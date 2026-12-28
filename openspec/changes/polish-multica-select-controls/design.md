# Design

## Context

本设计的代码事实来自当前工作区 `MulticaPlugin/`（基于 `polish-multica-ui-and-agent-chat` 实施后的未提交状态，`Select` 已是 `<div class="multica-select-field">` + `<label htmlFor>` 结构）与真实 Chrome（`channel: 'chrome'`，headless）加载当前 `src/client/styles.css` 渲染真实组件同构 DOM 的实测结果（实测原始数据与基线截图在提案阶段存于 `/tmp/select-baseline-computed.json`、`/tmp/select-baseline-*.png`；实施时应把这些断言固化进仓库测试，而不是依赖 `/tmp` 文件）。动机见 `proposal.md` - Why，行为契约见 `specs/multica-dsh-workbench/spec.md`。

### 1. 全量 Select 与关联触发器清单（无一遗漏）

源码统计事实（覆盖 `src/` 与 `overlays/` 全部 `.tsx`）：
- 共享 `<Select>` JSX 标签共 **23 处、分布在 11 个文件**：其中 21 处直接业务/容器挂载，1 处在公共组件 `StatusSelect` 内（`StatusSelect` 自身被 **2 处**复用：`list-view.tsx:62` 表格每行渲染、`issue-detail.tsx:227` 属性栏），1 处在关联候选组件 `IssueRelationSelect` 内（`IssueRelationSelect` 被 **3 处**实例化：`issue-detail.tsx:248` 添加关联、`create-issue-dialog.tsx:104,105` 父任务与阻塞）。合计 **26 个业务/容器挂载点**，其中表格行 `StatusSelect` 随列表行数动态重复。
- 原生 `<select>` 标签在源码中仅 **2 处**：`src/client/ui/Select.tsx:26`（共享组件自身）与 `overlays/packages/views/issues/components/issue-detail.tsx:229`（**唯一一处绕过共享组件的业务裸 `<select>`**，优先级属性）。
- 相邻非 `Select` 触发器/输入：`ModelPicker` 自定义触发按钮 1 处定义（`manual-create-agent-page.tsx:133` 使用），其内部另含 1 个推理档位 `<Select>`（`ModelPicker.tsx:124`）；`MultiSelect` 触发按钮 1 处（`squad-detail-page.tsx:88`）；各过滤/工具条中的原生 `<input type="search">` / `<input>` 与 `.multica-btn` 按钮。

| # | 位置 | 当前 props / 渲染形态 | 父容器（关键布局） | 已核实的样式/布局问题 |
| --- | --- | --- | --- | --- |
| 1 | `src/client/app/MulticaShell.tsx:183` | `<Select className="multica-workspace" aria-label>` 无 label，`density` 默认 | `.multica-workspace-controls`（flex） | `border-color` 用 `--multica-border`（与语言框不同）；声明 `font-weight:500` 被 147 行 `font: inherit` 覆盖为 400；compact `max-width:92px` 实测截断成「默认工作…」；`className` 被大量测试/scripts 直接当 `<select>` 查询，必须保留在 `<select>` 上 |
| 2 | `src/client/app/MulticaShell.tsx:201` | `<Select className="multica-language-select" aria-label>` 无 label | `.multica-header-actions`（flex） | 边框用 `--multica-button-border` 与 Workspace 不一致；`min-width:76px`（compact 70px）偏窄，含右侧原生箭头时「跟随 DSH / Follow DSH」偏挤；窄屏换行后 `w=96,h=40` |
| 3 | `src/client/ui/ModelPicker.tsx:124` | `<Select label={effortLabel} aria-label density=default>` | `.multica-model-field` 内嵌 `.multica-select-field` | `.multica-model-field > select`（`styles.css:624`）已是死规则；左 padding 8px 与上方 ModelPicker 触发器 12px 不齐；禁用时实测 `opacity=0.7`，与可用态区分弱，且兄弟箭头若单独画不会随 select 变淡 |
| 4 | `overlays/.../agents/components/agents-page.tsx:50` | `<Select density="compact" aria-label>` 可用性筛选 | `.multica-team-list-tools`（grid `1fr auto`） | compact 声明 28px/12px 被覆盖为实测 32px/14px（窄屏 40px/14px）；宽度仅 76px，文字紧贴原生箭头；与左侧搜索 input 的窄屏字号不一致（compact 下 input 实测 16px、select 14px） |
| 5 | `overlays/.../agents/create/manual-create-agent-page.tsx:129` | `<Select label={t.runtime}>` 运行时 | `.multica-agent-form .multica-form-grid`（2 列） | 与 `ModelPicker` 触发按钮同排相邻：Select 原生系统箭头、左 padding 8px，ModelPicker 自定义 chevron、左 padding 12px；`.multica-agent-form .multica-form-grid > label > select`（462 行）因外层改为 `div` 而失效 |
| 6 | `manual-create-agent-page.tsx:156` | `<Select label={t.workdirMode}>` 工作目录模式 | 同上（执行分组 2 列 grid） | 与 `TextField`（并发数、路径）同 grid：`.multica-agent-form` 不被 458 行 `.multica-form ...` 覆盖，462 行又失效，左 padding/字级规则依赖基础全局规则，改 Select 时须同步保证该容器 input 对齐 |
| 7 | `manual-create-agent-page.tsx:158` | `<Select label={t.permission}>` 权限模式 | 同 6 | 同 6 |
| 8 | `overlays/.../inbox/components/inbox-page.tsx:261` | `<Select density="compact" aria-label>` 类型过滤 | `.multica-inbox-filters`（`nowrap; overflow-x:auto`） | compact 失效（实测 32px/14px、窄屏 40px/14px，并被 `flex:1 1 120px` 拉宽至 180px）；与 Issues 过滤条默认档（32px/14px）表面碰巧同高但窄屏换行逻辑不同；清除筛选按钮声明 12px 混排 |
| 9 | `inbox-page.tsx:264` | `<Select density="compact" aria-label>` 状态过滤 | 同 8 | 同 8 |
| 10 | `inbox-page.tsx:265` | `<Select density="compact" aria-label>` 优先级过滤 | 同 8 | 同 8；375px 实测截图中第 3 个下拉「全部优先级」在右侧被横向滚动裁切 |
| 11 | `overlays/.../issues/components/comment-input.tsx:48` | `<Select aria-label>` @ 提及（动作型下拉，选中即插入并复位 `''`） | `.multica-composer-tools`（flex `space-between`，未设 `align-items` → 默认 `stretch`） | 左侧是带框输入态 select，右侧「预览 Markdown」按钮被 426 行 `.multica-composer-tools button` 抹成无边框绿色文字按钮，视觉权重悬殊且未显式垂直居中；下拉过窄时提及占位文字易贴箭头 |
| 12 | `overlays/.../issues/components/issue-detail.tsx:53` | `IssueRelationSelect` 内 `<Select label={label} aria-label>`（实例化 3 处） | `.multica-relation-candidate`（grid：上方 search `<input>` + 下方 `Select` + `more` 提示） | 组合字段（input+select+提示）比同 grid 的单字段 `Select` 高出 40–60px，在 `create-issue-dialog` 中与 `Project` 单字段放同一 `.multica-form-grid` 导致基线交错；外层多了 wrapper 后须同步容器宽度规则 |
| 13 | `issue-detail.tsx:231` | `<Select label={t.assignee}>` 负责人 | `.multica-property-bar`（`auto-fit minmax(140px,1fr)`，`align-items:start`） | 文字 label 在上方、下拉在下方（实测 select 顶边 y=300），与同栏无文字 label 的 `StatusSelect`（实测 y=278）顶边差 **22px** |
| 14 | `issue-detail.tsx:232` | `<Select label={t.project}>` 项目 | 同 13 | 同 13 |
| 15 | `issue-detail.tsx:229` | **业务裸 `<select class="multica-select">`**，外包 `FormField` | `.multica-property-bar` | label 为 `sr-only 文字 + PriorityIndicator（图标+「高」）`，下方框内又显示「高」，同一值上下重复；裸 select 无 wrapper chevron；高度 default 32px，顶边与 `StatusSelect` 差 22px |
| 16 | `overlays/.../issues/components/list-view.tsx:24` | `StatusSelect` 内 `<Select density="compact" aria-label>`（用于表格行 `list-view.tsx:62` 与属性栏 `issue-detail.tsx:227`） | 外层 `<span class="multica-status-select">`（inline-flex）+ 外侧 `StatusGlyph` | `.multica-status-select select`（369 行）虽把 `min-height` 压到 28px（特异性 0,1,1），但原生行高+上下 padding 使实测高度仍为 **32px**（900px 探针甚至为 29px），`font-size` 仍 14px；被属性栏复用时无文字 label 导致整行错位；若 `Select` 无 label 改渲染 `<div>` 外层会形成 `<div>` 嵌 `<span>` 非法 HTML |
| 17 | `overlays/.../issues/surface/issue-surface.tsx:137` | `<Select aria-label>` 状态过滤（default） | `.multica-issue-filters`（grid，4 列；`has-detail` 时 `minmax(96px,1fr) repeat(3,minmax(88px,auto))` + gap 4px） | `has-detail` 实测宽度被压到 **90px**，padding 左右各 8px 加原生箭头后文字可用区不足 50px，「全部状态」56px 字宽贴箭头/截断；无可见标签（保留 `aria-label`） |
| 18 | `issue-surface.tsx:140` | `<Select aria-label>` 优先级过滤（default） | 同 17 | 同 17，「全部优先级」5 个汉字宽 70px，在 90px 列宽下更挤 |
| 19 | `issue-surface.tsx:143` | `<Select aria-label>` 视图过滤（default） | 同 17 | 同 17（选项「全部/我的工作…」宽度相对够，但与其他两个同列宽受挤压；网格断点在窄屏堆成 4 行通栏大框） |
| 20 | `overlays/.../modals/create-issue-dialog.tsx:98` | `<Select label={create.status}>` 状态 | `.multica-form` 内 `.multica-form-grid.multica-create-core-fields`（3 列） | `.multica-form label`（457 行，特异性 0,1,1）给裸 label 设 `gap: 8px`、`display:grid`，并覆盖 `.multica-field-label`（0,1,0）的 `display:inline-flex`；而 `Select` 的 `.multica-select-field` `gap` 为 4px（实测 labelGap=4），导致同表单文本字段 label 距控件 8px、Select 4px，底边错位 4px |
| 21 | `create-issue-dialog.tsx:99` | `<Select label={create.priority}>` 优先级 | 同 20 | 同 20 |
| 22 | `create-issue-dialog.tsx:100` | `<Select label={create.assignTo}>` 指派给 | 同 20 | 同 20 |
| 23 | `create-issue-dialog.tsx:103` | `<Select label={create.project}>` 项目 | `.multica-form-grid`（2 列）与两个 `IssueRelationSelect` 同排 | 单字段 Project 与两个三层组合字段（search input + Select + more 提示）挤在同一 2 列 grid 的同一行，高度与内容节奏严重不齐 |
| 24（定义在 #16） | `overlays/.../squads/components/squad-detail-page.tsx:86` | `<Select label={t.leader} required>` 负责人（Squad） | `.multica-form-grid`（在 `.multica-agent-form` 内） | 与 Name `TextField` 同排：左 padding、死规则 462 失效问题同 Agent 表单；`required` 当前 label 不渲染星号（`TextField` 也未向 `FormField` 传 `required`），本 change **不给 Select 单独加星号**以免制造同排有无 `*` 新不一致；下方 `MultiSelect` 触发器需与 Select 触发器视觉同族 |

注：表中 `overlays/...` 前缀均指 `MulticaPlugin/overlays/packages/views/`。

### 2. 根因证据（CSS 层叠推导 + 真实 Chrome 计算样式实证）

以下关键数字均在真实 Chrome 用当前 `src/client/styles.css` 实测获得，非目测猜测：

1. **`compact` 规则被基础规则压制（最核心 bug）**
   - `.multica-plugin select`（`styles.css:151-160`）特异性为 **(0,1,1)**，声明 `min-height: var(--multica-control-h)`（32px）、`padding: 4px 8px`、`font-size: 14px`。
   - `.multica-select-compact`（`styles.css:195`）特异性仅 **(0,1,0)**，声明 `min-height: 28px; padding-block: 4px; font-size: 12px`。
   - 结果：`min-height`、`padding-block`、`font-size` 三项全部输给基础规则。实测 `inb-type`（Inbox 类型 compact 下拉）计算 `min-height: 32px`、实际高度 **32px**、`font-size: 14px`；在 375px `data-layout="compact"`（`--multica-control-h: 40px`，751 行）下实测高度 **40px**。
2. **`min-height` 无法把原生 `<select>` 压到 28px**
   - 即使特异性赢过基础规则（`.multica-status-select select`，369 行，(0,1,1) 且位置靠后），计算 `min-height` 虽为 `28px`，但 `<select>` 行高（`line-height: normal` 或继承）+ 上下 `padding`（各 4px）+ 上下边框（2px）的原生固有内容高度约为 31–32px。实测 `ps-status` 计算 `minH=28px` 但边界框高度 **32px**（部分宽度下 29px）。
   - 对照实验（同一 Chrome）：给 `<select>` 设置 `height: 28px; min-height: 28px; padding-block: 0`（`appearance: auto` 或 `none` 均可）后，实测边界框高度精确为 **28px**。
   - 结论：高度控制必须用显式 `height` + `padding-block: 0` + 受控 `line-height` + 右侧预留箭头 `padding-right`，不能只写 `min-height`。
3. **箭头与文字安全间距已实测可行**
   - 给 `<select>` 设 `appearance: none`、外层 `position: relative` 容器 + 绝对定位右侧 `UiIcon`（14px，right 8px，`pointer-events: none`），`<select>` 设 `height: 28px; padding: 0 28px 0 8px; font-size: 14px`：
     - 实测 92px 宽度下选择「全部优先级选项很长很长」时，Chrome 原生渲染为「全部…」，**省略号完整落在右侧箭头左侧**，无重叠、精确 28px 高（截图 `/tmp/select-chevron-clearance-test.png` 已目视确认）。
4. **属性栏基线混乱（实测 bbox）**
   - 1280px 下 4 个 `<select>` 顶边 y：`ps-status=278`、`ps-prio=300`、`ps-assignee=300`、`ps-project=300`（最大差 **22px**）；宽度分别为 `76px` 与 `294.8px`（`auto-fit` 拉伸），`ps-prio` 上方 label 还是可见的「▲ 高」图标文字导致内容重复。
   - 375px（compact 布局）下 4 个 `<select>` 顶边 y 为 `676 / 698 / 768 / 768`，第一行状态框高 **32px**、优先级框高 **40px**（同排高差 **8px**、顶边差 **22px**），第二行两个框位于 y=768。
5. **过滤条挤压与横向裁切（实测 bbox）**
   - Issues 过滤条在详情并排容器（`.multica-issue-surface.has-detail`）下，`idf-status` 实测宽度 **90px**（1280 视口下）。
   - Inbox `.multica-inbox-filters` 在 375px 下保持 `flex-wrap: nowrap` 横向滚动，截图可见第 3 个过滤框右侧被视口边缘切掉。
6. **相邻按钮字级/高度基线（既有 `font: inherit` 特异性副作用，需知边界）**
   - `styles.css:147` 的 `:is(.multica-plugin,...) :is(button,input,textarea,select) { font: inherit }` 特异性为 **(0,1,1)**，覆盖了 `.multica-btn`（0,1,0）的 `font-weight: 500` 与 `.multica-btn-sm` 的 `font-size: 12px`。实测 `.multica-btn` 计算 `font-weight: 400`，`.multica-btn-sm` 计算 `font-size: 14px`、实际高度 **31px**（line-height 21px + padding 8px + border 2px = 31px）；同理 `.multica-workspace` 的 `font-weight: 500` 也变成实测 400。
   - 决策：**本 change 不全局改写 `styles.css:147` 或重构 `.multica-btn` 字重**（避免改动全站所有按钮并冲击其他在途/已完成的按钮断言），只在 Select 所在的具体容器内用足够特异性的规则把相邻按钮/输入框与 Select 对齐到同一高度与字号，并在几何测试中断言「实际计算结果一致」。
7. **已正常、需要保留的既有行为**
   - `color-scheme: light`（109 行）与 dark 块 `color-scheme: dark`（141 行）已覆盖 `.multica-plugin`；Modal 背板自身带 `multica-plugin multica-modal-backdrop` 类（`Modal.tsx:97`），深色下弹窗内 `<select>` 背景实测为 `rgb(20,26,38)` 且原生箭头随 `color-scheme: dark` 变亮。
   - `label htmlFor`、非嵌套 `<label>`、`aria-describedby`/`aria-invalid` 在 `<select>` 上的关联（`shared-ui.test.ts` 覆盖）工作正常；`select` 的 `aria-label` 查找在十余个测试与脚本中大量使用（如 `getByLabel('Assignee').selectOption(...)`），必须保留。

### 3. 与在途/既有 OpenSpec 契约的对齐与取舍（显式消解张力）

`openspec/specs/` 当前为空（`openspec list --specs` 返回 `[]`），但多个 change 的 delta 都以 `multica-dsh-workbench` 为路径声明了 `## ADDED Requirements`。本 change 复用该路径并只使用 **不与任何现有标题重复的新 `ADDED` 标题**（已比对全部 7 个含 `multica-dsh-workbench` delta 的 change 标题列表）。与相关 Requirement 的对齐结论：

| 既有/在途 Requirement（所在 change） | 原文要点 | 本设计对齐方式 |
| --- | --- | --- |
| `共享下拉控件契约`（`polish-multica-inbox-page`） | 单选下拉用同一共享控件，统一高度/边框/焦点/禁用/错误关联，保留可访问名称与原生键盘 | 完全一致：唯一业务裸 `<select>` 收口进 `Select`；禁用/错误/hover/焦点统一；原生 `<select>` 不动 |
| `正文与控件使用可读字号层级`（`improve-multica-workbench-usability`） | 1280px 桌面普通按钮、**筛选框**和表单输入文字计算字号为 **14px**；12px 限元数据/紧凑表格 | **关键取舍**：桌面下拉文字统一 **14px**；紧凑档（28px）只用高度与左右 padding 区分、**不**把 compact 下拉缩到 12px，并删除 `.multica-select-compact` 的 12px 死声明。因此 Inbox 三个过滤下拉改为 `default`（32px/14px），不再标称 12px 实际 14px |
| `控件尺寸档位与字号层级一致`（`polish-multica-ui-and-agent-chat`） | 紧凑 28px、默认 32px、大号 36px、粗指针 44px；不出现 14px 挤压在 26px 内；同排默认档一致 | 14px 字（行高 17.5px）放进精确 28px 高、上下 `padding-block:0` 的框内完全不挤压；同排工具条统一默认档 32px；compact 档用于真正紧凑的内联控件（如表格行内状态） |
| `紧凑布局的文本输入避免聚焦缩放`（`improve-multica-workbench-usability`） | compact 布局文本输入 ≥16px，选择控件与按钮放大不得造成横向溢出 | 扩展同一原则到 `<select>`：compact 布局下 `<select>` 文字同为 16px（与 compact 下 input 的 16px 一致，消除当前 input 16px/select 14px 并排差），高度同 `--multica-control-h`（40px），用 `flex-wrap` 与 `min-width:0` 保证不横向溢出 |
| `控件尺寸档位与字号层级一致` / `共享控件的键盘与焦点契约`（粗指针场景） | 粗指针可点击命中 ≥44px | 保留并强化 `@media (pointer: coarse)` 下拉 44px 高度规则，提高其特异性确保压过 compact 档；相邻 input/button 同样 44px（已用 `hasTouch:true` context 实测确认当前 coarse 下 input/select/button 都已是 44px） |
| `表单字段关联与文件上传键盘可达` / `跨页面公共组件复用与裸控件收口`（`polish-multica-ui-and-agent-chat`） | 显式 label `htmlFor`、无嵌套 label、错误关联、公共组件收口 | 完整保留 `div.multica-select-field`、`label[htmlFor]`、非嵌套 label、`<select>` 上的 `multica-select-${density}` 与 `aria-*`；`create-issue-dialog` 裸 `<label><input>` 迁到既有 `TextField`/`TextAreaField`（`getByLabel('Title')` 仍命中） |
| `顶栏 Workspace 控件与导航布局`（`refine-multica-header-workspace`） | 顶栏保留 Workspace 下拉，宽屏紧凑、375/520 可达无横向溢出 | 保留 `.multica-workspace` 与 `data-*`/DOM 层级，仅调宽度/边框/箭头并统一顶栏 select 样式；矩阵断言 375/520 无横向溢出 |

## Goals / Non-Goals

**Goals:**
- 让共享 `Select` 成为所有单选 `<select>` 的唯一出口，触发器外观（1px 边框、圆角、底色、文字、hover/focus/disabled/error、右侧向下 chevron）与 `ModelPicker`/`MultiSelect` 触发器同一视觉语言，且全部走 `--multica-*` 令牌。
- 让 `default`（桌面 32px）、`compact`（桌面非粗指针 28px）、窄/紧凑布局（40px）、粗指针触控（≥44px）四档高度在真实 Chrome 计算后**精确达成**（同行差 ≤1px），字号与相邻输入框一致。
- 逐容器消除挤压截断、横向裁切、顶边错位与 label 间距不一；清理所有已失效的下拉相关 CSS 死规则并防止回潮。
- 不改原生 `<select>` 交互、值提交、选项语义与 `selectOption()` 自动化契约，既有单测/e2e 无回归。

**Non-Goals:**
- 不把 `<select>` 替换为自制 `role="listbox"`/`combobox` 弹层；不改动原生 `<option>` 弹出列表的 OS 级行高/圆角/阴影。
- 不改 `ModelPicker` 模型弹层和 `MultiSelect` 多选弹层逻辑，不改 `SegmentedControl`；不全局重构 `styles.css:147` 的 `font: inherit` 或 `.multica-btn` 全站字重。
- 不改下拉选项的文案含义、枚举值、排序或占位项 value（例如不把 Issues「全部」视图选项改成别的文案），避免破坏依赖选项文本的 e2e；不改后端 action、模型工具、数据库、Host 配置。
- 不给 `Select` 单独引入 `required` 红星号或平行的 `size` prop 双轨。

## Decisions

### D-01 原生 `<select>` 内核 + `.multica-select-control` 相对定位容器 + 兄弟 `UiIcon` chevron

**结构决策**：在 `<select>` 外套一层 `<span class="multica-select-control">`（`position: relative; display: block; min-width: 0; width: 100%`），内部依次放原生 `<select>` 与 `<UiIcon name="chevron-down" size={14} />`。

- `<select>` CSS：`-webkit-appearance: none; appearance: none; box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; padding-block: 0;` + 显式 `height` + `line-height: 1.25` + `white-space: nowrap; text-overflow: ellipsis`（裁剪区域严格限制在 `padding-left` 到 `width - padding-right` 之间）。
- chevron SVG（选择器 `.multica-select-control > svg`，因为可选 `prefix` 图标会包在 `.multica-select-prefix` 子 `span` 内，直接子 `svg` 只有 chevron 一个，无需改动 `Icons.tsx` 公开 props）：`position: absolute; right: var(--multica-space-2); top: 50%; transform: translateY(-50%); width: 14px; height: 14px; color: var(--multica-text-muted); pointer-events: none;`。`pointer-events: none` 保证点击箭头时命中底层 `<select>` 原生展开。
- **不给 wrapper 设 `overflow: hidden`**，避免裁掉全局 `:focus-visible` 的 `2px outline + 2px offset` 焦点环。

**备选方案与理由**：
- *CSS `background-image` data-URI 箭头（不加 span）*：可保留 flex 直接子项身份，但 data-URI 中 SVG `stroke` 无法读取页面 CSS 变量 `currentColor`/`--multica-text-muted`，宿主 DSH 自定义主题色时箭头色脱节，深浅色还要硬编码两套 hex（违反样式契约对 hex 的收敛），否决。
- *自制 Popover listbox（复用 `Popover`）*：可定制弹层行高与搜索，但全部 `getByLabel(...).selectOption(...)` 与 `page.locator('select').selectOption(...)`（11 个脚本、大量断言）失效，且需重写键盘 typeahead、读屏语义与移动端原生选择，否决。

### D-02 `Select` 字段包装 DOM、props 增量与测试锚点兼容

**不直接复用 `FormField` 包 `<span>` 的原因**：`FormField.tsx` 会用 `Children.map + cloneElement` 把 `aria-describedby` 和 `aria-invalid` 注入到它的直接 child 上；若直接 child 变成 `.multica-select-control` `<span>`，这些属性会落到 `<span>` 上而 `<select>` 丢失它们，`shared-ui.test.ts` 的 `select.getAttribute('aria-describedby')` 断言也会失败。因此 `Select` **保留自行渲染与 `FormField` 同构类名的字段结构**，把 `aria-*` 直接留在 `<select>` 上。

目标 JSX 结构（逻辑伪代码）：

```tsx
const wrapperClass = `multica-field multica-select-field multica-select-field-${density}${hideLabel && label ? ' multica-select-field-hidden' : ''}${fieldClassName ? ` ${fieldClassName}` : ''}`;
const selectClass = `multica-select multica-select-${density}${prefix ? ' multica-select-has-prefix' : ''}${className ? ` ${className}` : ''}`;
// select 元素保留 {...props}（其中 required 原样透传到 <select>），并显式设置 id={controlId}、className={selectClass}、
// aria-label、aria-invalid={Boolean(error) || undefined}、aria-describedby={describedBy}（保持现有拼装逻辑）

<div className={wrapperClass}>
  {label !== undefined && label !== null
    ? <label className={hideLabel ? 'multica-sr-only' : 'multica-field-label'} htmlFor={controlId}>{label}</label>
    : null}
  <span className={`multica-select-control${prefix ? ' multica-select-control-has-prefix' : ''}`}>
    <select ...>{options?.map(...)}{children}</select>
    <UiIcon name="chevron-down" size={14} />
  </span>
  {hintNode}   // <div id={hintId} className="multica-field-hint">（由 span 改为与 FormField 一致的 div）
  {errorNode}  // <div id={errorId} className="multica-field-error" role="alert">
</div>
```

**Props 变化（全部向后兼容，无 BREAKING）**：
- 保留：`label`（类型由 `string` 放宽为 `ReactNode`，原传 `string` 完全兼容）、`hideLabel`、`options`、`hint`、`error`、`density?: 'default' | 'compact'`（默认 `'default'`）、`className`（**继续合并到 `<select>` 上**，保证 `.multica-workspace`、`.multica-language-select` 在 `<select>` 上可被 `querySelector(...) as HTMLSelectElement` 与 `.value`/`selectOption()` 直接使用）、以及全部 `SelectHTMLAttributes<HTMLSelectElement>`。
- 新增可选：`fieldClassName?: string`（加到外层 wrapper `<div>`，与 `TextField`/`TextAreaField` 对齐，供容器布局宽度/网格占位使用）、`prefix?: ReactNode`（框内左侧装饰图标节点，渲染为 `<span className="multica-select-prefix" aria-hidden="true">{prefix}</span>`，`pointer-events: none`，并给 `<select>` 加 `multica-select-has-prefix` 预留左侧内边距）。
- 明确不加：不给 `Select` 单独加 `required` 星号（与 `TextField` 当前 label 表现一致），不新增 `size` prop（沿用 `density` 单轨）。

**兼容锚点核对**：
- `shared-ui.test.ts` 断言全部保持：外层 `.multica-select-field` 为 `DIV`、无 `label label` 嵌套、`label[for=id]` 的 `htmlFor` 与 `control` 正确、`<select>` className 匹配 `/multica-select-compact/`、`aria-describedby` 指向错误节点 id、`aria-invalid="true"`。
- `hideLabel` 行为明确：提供 `label` + `hideLabel` 时渲染 `multica-sr-only` 的 `<label htmlFor>` 保留显式关联（`aria-label` 若传入仍原样写到 `<select>`）；`multica-select-field-hidden` 仅作为语义标记类存在，不隐藏整个控件。

**前缀几何**：
- 默认档：`.multica-select-prefix` `left: 10px`、图标尺寸 14–16px；`.multica-select-has-prefix` `padding-left: 32px`（图标右边到文字左边至少 4–6px 间距）。
- 紧凑档：`.multica-select-prefix` `left: 8px`；`.multica-select-control-has-prefix .multica-select-has-prefix` 或 `.multica-select-control-has-prefix > .multica-select` `padding-left: 28px`。

### D-03 高度、字号与内边距档位表（无军备竞赛的顺序覆盖模型）

为彻底消除「声明与计算结果不一致」，先把 `select` 从 `styles.css:151-160` 的通用 `input, textarea, select` 块中拆出（把 `border`、`border-radius`、`color`、`background` 原样复制进专属基础块），并把 `select` 从 `818` 行旧 coarse `min-height` 选择器中移除（触控高度统一收敛到专属 coarse 块）。专属规则全部以 `.multica-select-control > .multica-select`（或变体类）为直接子选择器，**水平内边距只由前 4 条规则决定，布局/触控覆盖只改 `height`、`min-height`、`font-size` 且不改 `padding`**，从结构上杜绝 shorthand 覆盖左内边距的冲突。

| 顺序 | 规则与精确选择器 | 特异性 | 声明内容 |
| --- | --- | --- | --- |
| 1 | `.multica-select-control > .multica-select` | (0,2,0)（压过旧 `.multica-plugin select` (0,1,1)，且旧块已拆出 select） | `height: var(--multica-control-h)`（wide/medium 为 32px）；`min-height: 0`；`padding: 0 32px 0 12px`；`font-size: var(--multica-text-sm)`（14px）；`line-height: 1.25`；`-webkit-appearance: none; appearance: none`；`width: 100%; min-width: 0; max-width: 100%; box-sizing: border-box`；`white-space: nowrap; text-overflow: ellipsis`；`font-weight: 400` |
| 2 | `.multica-select-control > .multica-select-compact`（置于规则 1 之后） | (0,2,0)（与规则 1 同级靠后） | `height: var(--multica-control-h-sm)`（28px）；`padding: 0 28px 0 8px`（`font-size` 继承规则 1 的 14px，删除旧 12px 死声明） |
| 3 | `.multica-select-control-has-prefix > .multica-select`（置于规则 2 之后） | (0,2,0)（覆盖规则 1/2 的 `padding-left`） | `padding-left: 32px`（对应 `prefix` 图标容器 `left: 10px`、图标 14–16px 宽，图标右侧到文字至少留 6px） |
| 4 | `.multica-select-control-has-prefix > .multica-select-compact`（置于规则 3 之后） | (0,2,0)（覆盖规则 3 的 `padding-left`） | `padding-left: 28px`（对应紧凑 prefix 图标容器 `left: 8px`） |
| 5 | `.multica-plugin:is([data-layout="narrow"], [data-layout="compact"]) .multica-select-control > .multica-select`（置于规则 1–4 之后） | (0,4,0)（`.multica-plugin` 1 + `:is` 内属性选择器 1 + `.multica-select-control` 1 + `.multica-select` 1） | `height: var(--multica-control-h)`（narrow/compact 令牌为 40px）；`font-size: var(--multica-text-base)`（16px，与 829 行 compact input 一致并防触控聚焦缩放） |
| 6 | `@media (pointer: coarse)`（置于所有上述规则之后，内部并列写基础与布局两条选择器） | 第一条 `.multica-plugin .multica-select-control > .multica-select` 为 (0,3,0)，第二条 `.multica-plugin:is([data-layout="narrow"], [data-layout="compact"]) .multica-select-control > .multica-select` 为 (0,4,0)（与规则 5 同特异性且位置最后） | `height: var(--multica-control-h-touch)`（44px）；`min-height: var(--multica-control-h-touch)`（显式设 min-height 以在 coarse 下满足 ≥44px 契约；`font-size` 保持规则 5 在窄布局的 16px、宽屏桌面 14px，均与同排 input 一致） |

规则补充：
- 所有专属 `<select>` 规则保持 `padding-block: 0`（规则 1 的 `padding` shorthand 已含 `0`；规则 2 的 `padding` shorthand 也含 `0`；规则 3/4 只改 `padding-left` 单方向不影响上下 padding）。Chrome 原生 `<select>` 文本在固定 `height` 内自动垂直居中（已在提案阶段探针 `s1`/`s2` 截图目视确认 28px 内居中）。
- `.multica-select-prefix`（位于 `.multica-select-control` 内、`<select>` 之前的 `<span>`）：`position: absolute; left: var(--multica-space-2); top: 50%; transform: translateY(-50%); display: inline-flex; align-items: center; pointer-events: none; color: var(--multica-text-muted)`；默认档通过 `.multica-select-control-has-prefix` 额外规则或覆盖设 `left: 10px`（注意该规则也在规则 5/6 之前，只设 `left` 不与后续冲突）。
- chevron 是 `.multica-select-control` 的直接子 `<svg>`（`<select>` 的兄弟）：`.multica-select-control > svg { position: absolute; right: var(--multica-space-2); top: 50%; transform: translateY(-50%); width: 14px; height: 14px; color: var(--multica-text-muted); pointer-events: none; }`。
- `.multica-select-control` 本身：`position: relative; display: block; min-width: 0; width: 100%`（**不设 `overflow: hidden`**，防止裁掉 `:focus-visible` 外扩 2px 焦点环）；外层 `.multica-field.multica-select-field`：`display: flex; flex-direction: column; gap: var(--multica-space-1); min-width: 0`（`multica-field` 已有同名 flex/gap 规则，`.multica-select-field` 保留 `min-width: 0` 与 density 类供测试定位）。
- `min-height: 0` 在规则 1 设置后，宽屏非 coarse 下旧 `styles.css:153` 的 `min-height: var(--multica-control-h)` 因 select 已从旧块拆出而不再作用于 select，高度完全由 `height` 决定；coarse 下由规则 6 显式给出 44px `min-height`。宽屏 `.multica-header .multica-language-select` 与 `.multica-workspace` 旧 `min-height: var(--multica-control-h)` 规则在 D-06 同步清理，统一交给专属块。

### D-04 状态视觉与 `--multica-*` 令牌映射

全部规则放在 `styles.css` 组件区，颜色只引用 `--multica-*`（不写 hex/rgba/直接 `--dsw-alias`），复用现有 `color-scheme` 设置：

- **表单/工具栏默认态**（普通语境）：`border: 1px solid var(--multica-input-border)`、`background-color: var(--multica-input-bg)`、`color: var(--multica-text)`、`border-radius: var(--multica-radius-1)`（8px）、`font-weight: 400`（与实测 TextField input、ModelPicker trigger 均为 400 一致）。
- **顶栏导航语境态**：在 `.multica-header` 作用域内，Workspace 与语言两个 `.multica-select` 统一使用 `border-color: var(--multica-button-border)`、`background-color: var(--multica-button-bg)`（与顶栏「返回对话」`.multica-btn` 同源），hover 用 `var(--multica-button-bg-hover)`；取消 `.multica-workspace` 单独的 `--multica-border` 覆盖与单独 `font-weight: 500`（既消除两者不一致，也去掉已被覆盖成 400 的死字重声明）。
- **hover（非禁用）**：`.multica-select:hover:not(:disabled)` → `background-color: var(--multica-surface-hover)`（顶栏语境覆盖为 `--multica-button-bg-hover`），`transition: background-color var(--multica-duration-fast) var(--multica-ease-out), border-color var(--multica-duration-fast) var(--multica-ease-out)`（现有全局 `prefers-reduced-motion` 规则自动把 transition 时长归零）。下拉触发器不用 `:active { transform: scale(0.98) }`（原生 select 点击会弹系统菜单，不需要缩放动画）。
- **focus-visible**：沿用全局 `:is(...,select):focus-visible` 2px `var(--multica-focus)` outline + `outline-offset: 2px`（实测特异性 (0,2,1) 高于组件边框规则即可；确认 wrapper 无 `overflow: hidden` 不裁环，焦点环与背景对比 ≥3:1 纳入矩阵断言）。注意不要用 `outline: none` 破坏它。
- **disabled（统一变淡且包含箭头）**：
  - 透明度设在控制容器上：`.multica-select-control:has(> select:disabled) { opacity: 0.48 }`（与 `.multica-plugin button:disabled` 的 0.48 完全同值；`:has()` 在本项目 CSS 中已大量使用，Chrome/DSH Electron 原生支持），这样 `<select>` 与兄弟 `<svg>` 箭头一起乘 0.48 透明度，绝不出现「框变淡箭头仍黑」。
  - `<select>` 自身补 `select:disabled { cursor: not-allowed; }`，并不再单独给 `<select>` 设与 wrapper 叠加的 opacity（避免双重透明度相乘成 0.48×0.48）。
- **error**：`.multica-select[aria-invalid="true"]`（或 `.multica-select-control > select[aria-invalid="true"]`）`border-color: var(--multica-danger)`；错误文字沿用 `.multica-field-error`（已用 `--multica-danger-text`，对比度已在 6.1 验证 ≥5.17）。error 与 focus-visible 同时存在时焦点环仍正常显示。
- **option 与原生弹层**：保留 `color-scheme` 继承，新增 `.multica-select option { color: var(--multica-text); background-color: var(--multica-input-bg); }`（dark 下 `--multica-input-bg` 为 `--multica-surface` = `rgb(20,26,38)`、文字 `--multica-text` = 高亮浅色，对比度 >10:1；若个别宿主 alias 下对比不足，由矩阵采样 `<option>` computed color/bg 兜底断言 ≥4.5）。

### D-05 各容器逐处收口与布局改造清单

实施时必须同步更新外层 wrapper（label-less `Select` 也新增外层 `<div class="multica-field multica-select-field ...">`）与内层 `.multica-select-control` `<span>` 带来的层级变化。下面给出每处的具体改法与目标参数：

1. **`MulticaShell.tsx`（#1、#2）**：
   - 组件 JSX 无需改 props（`className="multica-workspace"` 与 `className="multica-language-select"` 保持在 `<select>` 上）。
   - `.multica-workspace-controls` 保持 flex + `align-items: center`；`.multica-workspace`（作用于 `<select>`）去掉 `border-color`/`font-weight` 私有覆盖，宽屏 `width: auto; min-width: 140px; max-width: 210px`，外层包装宽度自适应：注意 `<select>` 现在被包在外层 div 内，`.multica-workspace` 上的 `max-width` 限制的是 `<select>` 自身，外层 `.multica-select-field` 默认 `width: 100%` 在 flex 容器里会按内容伸缩（外层 div 设 `flex: 0 1 auto; width: auto; max-width: 210px` 或由 `.multica-workspace` 在 select 上 `width: auto` 加外层 `display: block; width: fit-content; max-width: 100%`）。
     - **统一容器内 `<select>` 宽度模型**：非过滤/非表单的紧凑容器（顶栏、状态行、提及工具）给外层 `.multica-select-field` 设定宽度（如 `width: auto` 或固定 px），内部 `.multica-select-control` 与 `<select>` 均为 `width: 100%`；表单与过滤 grid/flex 项则外层 `.multica-select-field` `width: 100%`、内部 `width: 100%`。顶栏 Workspace 外层宽度规则：宽屏 `width: min(210px, 24vw)`（或固定 `width: 200px` 配合 `min-width: 0`），narrow `width: 150px`，compact `width: 116px`（由实测 92px 放宽，确保 4–5 汉字 + 省略 + 右侧 chevron 完整可读）；语言下拉外层宽度宽屏 `auto`（select `width: 100%` 且外层 `min-width: 108px` 保证「Follow DSH / 跟随 DSH」完整）、compact 下外层 `min-width: 104px; width: 104px`。矩阵实测 1280/900/520/375 四个宽度下顶栏无横向溢出且语言占位文本不被切（文本宽 ≤ `clientWidth - paddingLeft - paddingRight` 可用宽度估算，或允许 `Follow DSH` 完整显示）。
     - 保留 `visual-check.mjs:493-495` 读取 `.multica-workspace`（仍是 `<select>`）与 `.multica-workspace-controls button`（新建按钮，无新增 button）的几何测量兼容。
2. **`issue-surface.tsx`（#17–#19）Issues 过滤条**：
   - 3 个 `<Select>` 维持 `default` 密度、原有 `aria-label` 与 `<option>` children 完全不变。
   - `.multica-issue-filters` 由固定 grid 改为 `display: flex; flex-wrap: wrap; align-items: center; gap: var(--multica-space-2); padding: var(--multica-space-2) var(--multica-space-4); border-bottom: 1px solid var(--multica-border); background: var(--multica-bg);`（去掉 `overflow-x: auto`）。
   - 子项尺寸：直接子搜索 `<input>` 设 `flex: 1 1 180px; min-width: 140px; width: auto`（注意基础 input `max-width:100%` 保持），下拉外层 `.multica-issue-filters > .multica-select-field` 设 `flex: 1 1 136px; min-width: 120px; max-width: 200px`（「全部优先级」70px 字 + 44px 左右 padding = 114px，120px 最小宽保证完整显示不贴箭头）。
   - `has-detail` 压缩态：`.multica-issue-surface.has-detail .multica-issue-filters` 只调 `padding-inline: var(--multica-space-2); gap: var(--multica-space-1)` 与 `> .multica-select-field { flex: 1 1 124px; max-width: none }`，允许换行而不再压到 88px 宽。
   - 同步删除 `styles.css:748、770、809` 三处 `.multica-issue-filters` 旧 grid 模板断点覆盖与 345–346 行旧 grid 规则（死规则清理），由 flex `wrap` 自然响应 1280/900/640/520/375。
3. **`inbox-page.tsx`（#8–#10）Inbox 过滤条**：
   - 三个 `<Select>` 的 `density="compact"` 改为 `density="default"`（与 Issues 过滤条同为桌面 32px/14px，消除跨页切换跳变）；保留 `aria-label` 与 option children 不变。
   - `.multica-inbox-filters` 改 `flex-wrap: wrap; align-items: center; overflow-x: visible`（去掉横向滚动），删除旧 `.multica-inbox-filters select { min-width:112px; max-width:180px; flex:1 1 120px }`，改为 `.multica-inbox-filters > .multica-select-field { flex: 1 1 140px; min-width: 124px; max-width: 200px }`。
   - 清除筛选按钮（266 行 `<Button variant="quiet">`）：给 `.multica-inbox-filters button` 明确同档几何 `height: var(--multica-control-h); min-height: var(--multica-control-h); font-size: var(--multica-text-sm)`（compact/narrow 布局 `--multica-control-h` 为 40px 同步变大）和 `padding-inline: var(--multica-space-3)`，消除原 12px/约 27px 按钮与 32px 下拉并排的参差；窄屏下按钮与下拉一起 wrap 到视口内。
4. **`agents-page.tsx:50`（#4）Agents 可用性过滤**：
   - `<Select>` 改为 `density="default"`（与左侧搜索 input 同档），保留 `aria-label` 与 `<option>` 不变；用 `fieldClassName` 或容器 CSS `.multica-team-list-tools > .multica-select-field { width: 112px; flex: none }` 固定外层宽 **112px**（中文「已归档」42px / 英文「Archived」约 62px + 12+32 内边距 = 86–106px，112px 足够完整显示）。
   - `.multica-team-list-tools` 保持 `grid-template-columns: minmax(0, 1fr) auto; align-items: center;`：左 input `width: 100%; min-width: 0`（维持 compact 16px 规则），右 select 32px（窄 40px）高与同排 input 计算高度差 ≤1px、字号一致（桌面均 14px、compact 均 16px）。
5. **Issue 详情属性栏（`issue-detail.tsx` #13–#15 + `list-view.tsx` #16 `StatusSelect`）**：
   - `StatusSelect`（`list-view.tsx:20-28`）增加可选 props（纯增量、默认行为兼容现有表格行调用）：
     ```ts
     export function StatusSelect({ issue, onChange, density = 'compact', label }: {
       issue: IssueView; onChange: (status: string) => void;
       density?: 'default' | 'compact'; label?: string;
     })
     ```
     - 当 `label` 未传（表格行 `list-view.tsx:62` 现有调用）：外层标签由 `<span className="multica-status-select">` 改为 `<div className="multica-status-select">`（避免内含 `Select` 的 `<div>` 形成 div-in-span 非法嵌套；保留类名 `.multica-status-select` 与内部 `<StatusGlyph status={issue.status} />` 图标 DOM），`<Select density={density} aria-label=...>` 照常渲染。CSS `.multica-status-select` 设 `display: inline-flex; align-items: center; gap: var(--multica-space-1); max-width: 100%`，内部 `.multica-select-field` 设 `flex: 0 1 auto; width: auto`、`<select>` `width: auto`（或 `min-width: 0; max-width: 150px`），表格内状态控件精确 **28px 高、14px 字**，外侧 glyph 垂直居中。
     - 当 `label` 传入（属性栏调用）：直接返回 `<Select label={label} density={density} aria-label={...} value={issue.status} onChange={...} prefix={<StatusGlyph status={issue.status} />}>` + 同样 children `<option>`，**不**再在外侧渲染游离 `<StatusGlyph>`（图标只通过 `prefix` 在框内左侧出现一次，文字 label 在框上方）。
   - `issue-detail.tsx:226-233` 属性栏改为四个同构 `label` 字段：
     - 状态：`<StatusSelect issue={issue} onChange={...} density="default" label={locale.t("issues.table.status")} />`（复用既有词典键 `issues.table.status` = 「状态」/「Status」）。
     - 优先级：删除 `priorityControlId` 的 `FormField` + 裸 `<select>`（连带清理未再使用的 `priorityControlId` 变量如仅此处使用），换成 `<Select label={locale.t("issues.detail.priority")} value={issue.priority} onChange={(event) => void update({ priority: event.target.value })} prefix={<PriorityIndicator priority={issue.priority} showLabel={false} />}>` + `<option>` 列表（`PriorityIndicator` 的 `showLabel={false}` 已核实存在于 `PriorityIndicator.tsx`）。不再有上下重复文字。
     - 负责人、项目：保持现有 `<Select label=...>` 不变（自然应用新样式与 `default` 密度）。
     - 容器 `.multica-property-bar` 保持 `display: grid; align-items: start; gap: var(--multica-space-2) var(--multica-space-3)`，`grid-template-columns: repeat(auto-fit, minmax(140px, 1fr))` 保留；四项都有等宽结构的文字 label，四列 label 顶边差 ≤1px、下拉框顶边差 ≤1px、同高下拉框高度一致。清理死规则 `.multica-property-bar > label`（404 行与 810 行）。
   - `IssueRelationSelect`（`issue-detail.tsx:53`）：`Select` 与上方 search input 统一左 padding（表单内输入框与 `default` select 统一左 12px，见下方表单对齐规则），外层 `.multica-relation-candidate` 保持 grid `gap: var(--multica-space-1)`，内部 `<Select>` 外层 `.multica-select-field` `width: 100%`（或仅 inner select 占满，label 间距已统一为 4px）。
6. **`comment-input.tsx:48`（#11）评论 @ 提及**：
   - `<Select>` 加 `density="compact"` 与 `fieldClassName`（如 `fieldClassName="multica-mention-select-field"`，或直接容器 CSS 定位外层 `.multica-composer-tools > .multica-select-field { width: 160px; flex: none }`），保证「@ 提及成员…」与英文占位完整显示；保留原 `value`/`onChange`/`aria-label` 不变。
   - `.multica-composer-tools` 补 `align-items: center`（消除默认 `stretch`）；容器内右侧预览 `<button>`（`.multica-composer-tools > button`）设 `height: var(--multica-control-h-sm); min-height: var(--multica-control-h-sm); font-size: var(--multica-text-sm)`（28px 高、14px 字）——注意 compact 布局下下拉是 40px 高，因此该按钮高度也改用与 `Select` 同一变量（在 narrow/compact 下 `.multica-composer-tools > button` 的 height 同步取 `var(--multica-control-h)`，直接写 `height: var(--multica-control-h-sm)` 在桌面 28px、再用 narrow/compact 媒体/容器规则覆盖为 `var(--multica-control-h)` 40px），确保与 mention select 同高、垂直居中。
7. **Agent / Squad 表单与 `ModelPicker` 推理档位（#3、#5–#7、#24）**：
   - `manual-create-agent-page.tsx` 的 3 个 `<Select>` 与 `squad-detail-page.tsx:86` 的 `<Select>` 保持 `label` 用法不变（无需改 props，自动继承新包装/箭头/padding）。
   - 表单左边缘统一：在 `.multica-form` 与 `.multica-agent-form` 内的 `.multica-form-grid` 中，把文本/数字输入 `input`（`.multica-form-grid > .multica-field > input` 及未迁移裸 input）与 `.multica-select` 的 `padding-inline-start` 统一为 `12px`（与 `ModelPicker`/`MultiSelect` 触发按钮的 12px 左 padding 一致），使同一 grid 中 `TextField`、`Select`、`ModelPicker`、`MultiSelect` 的文字左边缘严格落在同一 x 坐标（差 ≤1px）；右侧仍保持 select 32px chevron 安全区（不受通用 input 规则覆盖）。
   - 死规则替换：`styles.css:461-462` 的 `.multica-agent-form .multica-form-grid > label` 与 `> label > select` 更新为针对新容器 `.multica-agent-form .multica-form-grid > .multica-field`（或 `.multica-select-field`）与其中控件的规则，删除 `> label > select`；同时确认 `.multica-agent-form` 内 `.multica-field` 的 label 间距与 `.multica-select-field` 一致（统一 `gap: var(--multica-space-1)` = 4px，`display: flex; flex-direction: column`）。
   - `ModelPicker.tsx:124` 推理档位 `Select`：组件 props 不变；CSS 将死规则 `.multica-model-field > select`（624 行）替换为 `.multica-model-field > .multica-select-field`（`width: 100%; min-width: 0`），其内部 `.multica-select` 与上方 `.multica-model-trigger` 同为 `default` 高度（32px/窄 40px）、左 padding 12px、chevron-down 14px 右置；禁用态由 D-04 的 `.multica-select-control:has(> select:disabled)` 统一 0.48 变淡（含箭头）。上方「模型」label 与下方「推理等级」label 间距沿用 `.multica-model-field` 的 `gap: var(--multica-space-2)`（8px）分组间距，层级清晰。
   - `MultiSelect` 触发器（`.multica-multi-trigger`，在 Squad 表单中与 Name、Leader 同表单）：它已是 `.multica-btn` 12px 左 padding + chevron-down 14px（`.multica-btn` 高度 `min-height: 32px` 实测 32px 或受 compact/narrow `--multica-control-h` 影响？`.multica-btn` `min-height: var(--multica-control-h)` 在窄布局 40px —— 与 Select 的 `height: var(--multica-control-h)` 一致；仅注意 `.multica-btn` 用 `min-height` 而 Select 用 `height`，在 `.multica-form-grid` 内断言两者计算高度差 ≤1px）。
8. **`create-issue-dialog.tsx`（#20–#23）表单标签间距与组合字段分行**：
   - 第 95–96 行裸 `<label>{...}<input /></label>` 与 `<label>{...}<textarea /></label>` 分别迁移为既有 `TextField`（`label={locale.t('create.name')}`、`value`、`placeholder`、`onChange` 原样传递）与 `TextAreaField`（`label={locale.t('create.description')}`、`rows={5}`、`value`、`placeholder`、`onChange` 原样传递），并加 `fieldClassName` 或外层 grid 保持通栏布局。标签文案来自同一 `locale.t('create.name')`/`create.description` → `getByLabel('Title')`/`getByLabel('Description')` 通过 `<label htmlFor>` 继续精确命中（已核实 `TextField` 通过 `FormField` 生成 `htmlFor`）。
   - 收敛 `.multica-form label` 通用规则（457 行）：改为只作用于内联复选/单选 label（如 `.multica-form .multica-checkbox, .multica-form .multica-label-field > label`），**移除对 `.multica-field-label` 的 `display:grid` / `gap: 8px` 覆盖**，使表单内所有字段（input、textarea、select）label 到控件间距统一为 `FormField` 的 `4px`（`--multica-space-1`）、`display` 统一 `inline-flex`。
   - 第 102–106 行布局重排：把 Project `<Select>` 移入上方核心属性行或独立核心属性网格（推荐：核心属性容器 `.multica-create-core-fields` 改为 `grid-template-columns: repeat(auto-fit, minmax(150px, 1fr))` 或保留 3 列并把 Project 放入第二行独立网格，两个 `IssueRelationSelect` 放到**单独一行双列容器** `<div className="multica-form-grid multica-relation-fields">` 中），使「单 Select 字段」不与「search input + Select + more 组合字段」混排在同一 grid 同一行内互相拉基线；重排只移动 JSX 节点位置，不改组件 props、label、state 变量与提交顺序。窄屏 `narrow/compact` 下两个新容器都塌缩为单列（沿用 782 行 `.multica-form-grid` 规则，把新类并入同一条规则）。

### D-06 样式表死规则与冲突清理总清单

实施时一次性清理/替换下列已证实的旧规则，并在 `visual-contract.test.ts` 增加静态禁项防回潮：

1. `styles.css:151-160` 通用 `input, textarea, select` 块中拆出 `select`（或保留基础盒模型但由 D-03 高特异性专属块完整覆盖高度/padding/字号；推荐拆出 `select` 让职责单一，注意 `.multica-plugin input` 的 `border/radius/color/bg` 需同步补进 `.multica-select` 专属基础块，避免拆出后 select 丢边框背景！**任务中写明：拆出 `select` 时必须把 `border`、`border-radius`、`color`、`background` 原样复制进 `.multica-select` 专属基础块**）。
2. `styles.css:194-196`：`.multica-select { min-width: 0 }`、旧 `.multica-select-compact { min-height: 28px; ... font-size: 12px }` 被 D-03 专属块取代，删除旧 `.multica-select-compact` 低特异性块（`.multica-select-field-compact` 若无额外用途可合并保留 gap 或移除冗余）。
3. `styles.css:290`、`:313`：`.multica-workspace`、`.multica-header .multica-language-select` 中与 D-04/D-05 顶栏统一规则冲突的 border/background/padding/min-width 旧声明收敛合并；768/801/803 行窄屏 `.multica-workspace` / `.multica-language-select` 旧宽度同步更新到 D-05 新宽度值。
4. `styles.css:369`：`.multica-status-select select { min-height: 28px; ... }` 改为适配新 wrapper 的宽度/高度协同规则（不再用 `min-height` 压高度，并支持 `select` 的 `width: auto`）。
5. `styles.css:404`、`:810`：`.multica-property-bar > label`（含 compact `flex-wrap: wrap`）已无直接 `label` 子节点，删除。
6. `styles.css:415`：`.multica-add-relation select { flex: 1; min-width: 0 }` 检查保留对内部 `<select>` 无冲突或更新为外层字段宽度规则（`.multica-add-relation` 的子项是 `.multica-relation-candidate`，该规则作用域复核后清理冗余）。
7. `styles.css:457-462`：`.multica-form label` 收窄到非字段标签，`.multica-agent-form .multica-form-grid > label*` 替换为 `.multica-field` / `.multica-select-field` 新结构选择器。
8. `styles.css:484`：`.multica-inbox-filters select` flex 尺寸规则改为 `.multica-inbox-filters > .multica-select-field`；`:344-346`、`:748`、`:770`、`:809` 的 `.multica-issue-filters` 旧 grid 列规则删除或并入 flex 规则。
9. `styles.css:624`：`.multica-model-field > select` 改为 `.multica-model-field > .multica-select-field`。
10. `styles.css:818` coarse 规则：保留 `button`/`input` 的 `min-height`（它们不在本次重构范围），把 `select` 的 coarse 高度收敛进 D-03 专属 `select` 规则块末尾（保证只写一处、特异性与顺序可预期），避免 `818` 行 `min-height` 与专属块 `height` 分散两处互相覆盖。

### D-07 插件目录与 bundle、外部服务、工具面、长任务与配置边界

按仓库规则逐项声明（本 change 为纯前端样式与表单 DOM 收口）：

- **插件目录与 bundle 形态**：所有改动位于 `MulticaPlugin/` 内；包名 `dsh-multica-plugin`，`package.json` `dsh.bundle.patch` 仍指向 `./cordis.patch.yml`，`main`、`exports`（`.`、`./client` 等）、`files`、`scripts.build`（`node scripts/build.mjs`）不变。`Select` 与各业务 overlay 经 `npm run build` 打包进单一 `lib/client.js`（overlay 通过 `@multica/dsh/ui/Select` 别名解析，不新增外部 npm 依赖、不引入 React 重复实例）；样式继续由客户端单源注入 `src/client/styles.css`。修改 `overlays/` 文件后必须重算 `upstream/manifest.json` 对应条目的 `overlaySha256` 并通过 `npm run upstream:check`；若新增 client 支撑文件或测试文件按 `manifest` 现有 `clientSupportFiles` / `features[].tests` 约定登记（本设计复用既有 `Select.tsx` 与既有测试文件、不强制新建源码文件，优先零新增源码文件）。
- **外部 / 本地服务客户端边界**：不涉及任何外部 HTTP/WebSocket 服务或本机子进程/本地 HTTP 服务调用，不改变 ComfyUI（外部 HTTP/WS）、motion-anything（本地 HTTP）等客户端边界原则，也不把任何第三方运行时/Studio 打进 Electron；纯 DOM/CSS 变更。
- **工具面**：`multica_*` 模型工具名称、参数 schema、action 枚举完全不变；Host HTTP action（`chat.*`、`run.*`、`issue.*` 等）签名与返回结构完全不变；前端各 `<Select>` 的 `value`/`onChange` 回调参数与调用时机完全不变。
- **长任务 / 取消**：不引入新异步任务、不新增轮询/定时器；Select 切换触发的既有数据加载/更新继续使用组件现有 `disabled` / `busy` / `isPending` 状态，本 change 只让这些 `disabled` 状态视觉更清晰统一，不改变任何请求取消、`AbortSignal` 或幂等逻辑。
- **配置项**：`src/host/config.ts` Schemastery schema、`cordis.patch.yml`、localStorage 偏好键（`multica.locale.v1` 等）全部不变；`density`、`fieldClassName`、`prefix` 均为 React 组件 props，不暴露为插件配置。
- **DSH API 事实 vs 推断**：不使用任何文档未证实的 DSH slot/API；组件能力仅依赖 React、DOM 与 CSS 标准特性（`appearance: none`、`:has()`、自定义属性、`@media (pointer: coarse)`，均在当前 Chrome/DSH Electron 基线已实测支持；宿主 Windows 非 Chromium 环境不适用，DSH 为 Electron Chromium）。原生 `<option>` 弹层在部分 OS 上由系统绘制，本设计只约束其 `color`/`background-color`/`color-scheme` 与对比度，不承诺像素级 CSS 布局控制。

### D-08 分阶段验收方案（RED → 实现 → 矩阵与回归）

每个实施组自带测试与文档，不把测试全部堆到最后：

1. **阶段 1（基线与契约 RED）**：
   - 静态断言测试加入 `test/visual-contract.test.ts` 与 `test/shared-ui.test.ts`：无 label 时 wrapper 仍存在且 hint/error 在 wrapper 内、wrapper 内只有 1 个直接 `.multica-select-control`、`aria-*` 仍在 `<select>` 上、`className` 仍在 `<select>` 上、`fieldClassName` 生效、`prefix` 渲染且不重复 label 文字、`appearance` 规则与 `--multica-*` 颜色约束存在、死选择器禁项。先在旧实现上运行确认按预期失败（RED），记录失败数。
   - 静态业务裸 `<select>` 检查：断言除 `src/client/ui/Select.tsx` 外，`src/` 与 `overlays/` 中 `.tsx` 文件不含 `<select` JSX 标签（当前会在 `issue-detail.tsx:229` 失败，RED 明确）。
2. **阶段 2（组件与样式实现）**：完成 D-01–D-04 后跑上述单测、`typecheck`、受影响 UI 单测（`shared-ui`、`form-layout-ui`、`model-picker`、`multi-select`、`i18n-contract`、`visual-contract`），并 `npm run build`。
3. **阶段 3（全容器收口与脚本回归）**：完成 D-05–D-06 全部 11 个文件 + `issue-detail` 裸 select 收口后，跑全量 `npm run verify` 与既有 Select 相关 e2e（`team-polish`、`team`、`inbox-polish`、`issue-execution`，这四个在上一 change 6.2 已验证可独立自管理运行 exit 0）。
4. **阶段 4（真实 Chrome 视觉与交互矩阵，加入 `npm run test:e2e:workbench`）**：在 `scripts/visual-interactions.mjs` 增加默认执行的 `polish-select-controls-matrix`（沿用该文件现有 `startHarness` route mock 与 `expectMatrix` 模式，不新建重型测试框架）：
   - **组合矩阵**：同一 page 遍历 `light/dark × zh-CN/en × 375/520/640/900/1280px`（20 组合），逐组合访问并测量：
     - 顶栏（Workspace、语言下拉 vs 相邻按钮）；
     - Issues 过滤条（列表态与打开详情后的 `.has-detail` 态）；
     - Inbox 过滤条（含激活过滤条件使「清除筛选」按钮出现的态）；
     - Team → Agents 侧栏工具（搜索 input + 可用性下拉）；
     - Issue 详情属性栏（状态/优先级/负责人/项目四项同排）与下方评论 @ 提及工具、关联候选 `IssueRelationSelect`；
     - 新建任务 Modal（含裸 label 迁移后的 TextField/TextAreaField 与 Select 混排）；
     - Team → New agent / Edit agent Modal（`Runtime` Select 与 `ModelPicker` 触发器、推理档位禁用 `Select`、执行分组 `TextField`+`Select`）；
     - Team → Squads 表单（Name `TextField` 与 Leader `Select`、`MultiSelect` 触发器）。
   - **每个组合/关键场景断言**（真实浏览器计算样式与 bbox）：
     - 宽度/高度档位：wide/medium 下 `default` 下拉高 `32px±1`、表格行内 `compact` 下拉高 `28px±1`（表格行 `StatusSelect` 在 ≥900 宽测量，同时断言字号 14px）；narrow/compact 布局下拉高 40px（±1）且文字 16px；桌面下拉文字 14px。
     - 同行对齐：过滤条搜索 input、下拉、清除按钮可见同排者 `|heightA - heightB| <= 1` 且垂直中心差 `<= 1`；属性栏 4 项可见 label 顶边两两差 `<= 1px`、同排下拉框顶边差 `<= 1px`、高度差 `<= 1px`；label 到控件间距在表单内 `|gap - 4| <= 1px`（或与非 Select 字段一致差 `<= 1px`）。
     - chevron 安全区：每个可见 `Select` 的 chevron SVG 为向下 path（`m5 7.5 5 5 5-5`），bbox 落在 `<select>` 右侧 padding 预留区内（`chevron.left >= select.right - paddingRight` 且 `chevron.right <= select.right - 4`），`<select>` 计算 `appearance === 'none'`、`textOverflow === 'ellipsis'`；窄宽长文本截图人工可复核不重叠。
     - 状态样式：触发推理档位禁用态断言控制容器透明度 < 1（与按钮禁用一致的 0.48±0.02）且 chevron 没有独立的不透明覆盖；顶栏两下拉 borderColor/backgroundColor/fontWeight 相等；表单内下拉与相邻 TextField 左 padding 计算值相等、文字左边界对齐差 ≤1px。
     - 可访问性与主题对比：每个可见 `<select>` 可访问名称非空、`label[for]` 关联有效（如有 label）、无嵌套 label；下拉文字与背景对比度 ≥4.5:1、chevron 与背景非文本对比 ≥3:1、focus-visible 轮廓与背景 ≥3:1（用 Tab 聚焦实测 `:focus-visible` 匹配与 outline 宽度 ≥2px）；`<option>` computed color/bg 对比 ≥4.5:1。
     - 布局边界：`document.documentElement.scrollWidth <= window.innerWidth + 1`；`.multica-inbox-filters` 与 `.multica-issue-filters` 不超出容器右边界产生横向裁切（检查每个可见下拉 bbox `right <= 容器右边界 + 1` 或已 wrap 到视口内）。
     - 原生交互实测：键盘 Tab 聚焦语言下拉后用 `selectOption` 改值触发语言切换再切回、用 ArrowDown/ArrowUp 修改过滤 select 触发值变化且页面不弹自制 listbox DOM、Modal 内下拉 Tab 焦点不逃逸（复用现有 owner/焦点断言）。
   - **截图留证**：该矩阵在代表性组合（如 `light/zh-CN/1280`、`dark/zh-CN/1280`、`light/en/900`、`light/zh-CN/375`）显式调用 `page.screenshot` 写入 `.cache/e2e/visual/select-controls-<case>.png`（即使全过也保留可视证据），失败时沿用现有失败截图规则。
   - **coarse 专项**：用独立的 `browser.newContext({ viewport: { width: 375, height: 900 }, hasTouch: true, isMobile: true })`（已在提案阶段实测 `matchMedia('(pointer: coarse)').matches === true`）打开同一 harness 页面，断言各下拉高度 ≥44px 且与同排触控按钮/输入高度一致。注意 coarse context 是独立 page，不影响主矩阵 `polish-complete-matrix` 的 `.multica-modal` 计数与共享状态。
   - 复跑完整 `npm run test:e2e:workbench`（含既有 36 项交互检查 + 本专项）要求 exit 0；核对没有因为外层多一个 `<div>` 而破坏 `polish-complete-matrix` 既有场景（该矩阵中若有点击 `.multica-modal-body label` 聚焦 input 的逻辑不受影响；若有直接子选择器假设需先跑一遍确认并在不弱化断言前提下同步更新脚本定位器）。

## Risks / Trade-offs

- **[加外层 `<div>` wrapper 改变 flex/grid 直接子项身份]** → 风险集中在 `.multica-inbox-filters`、`.multica-issue-filters`、`.multica-team-list-tools`、`.multica-status-select`、`.multica-composer-tools`、`.multica-workspace-controls` 等容器。缓解：D-05 已逐容器给出外层 `.multica-select-field` 尺寸/flex 规则；`className` 仍留在 `<select>` 上保护 `.multica-workspace`、`.multica-language-select` 等按元素直查的测试；实施后先跑全量 jsdom 测试再跑 Chrome 矩阵与 4 项 e2e 验证无遗漏。
- **[`default` 与 `compact` 在窄布局下高度/字号统一为 40px/16px，紧凑档区分在窄屏变弱]** → 这是为对齐既有「compact 文本输入 16px 防缩放 + 同排控件一致」契约的有意取舍；桌面非窄布局仍保留 32px 与 28px 两档真实区分。若用户更偏好窄屏过滤下拉也保持 28px 而不与 16px input 同高，可在评审提案时调整（修改对应 Scenario 即可，不影响整体架构）。
- **[把 Issues 与 Inbox 过滤下拉统一为桌面 32px/14px，Inbox 过滤条会变高 0–8px（当前实测本就 32px，故视觉变化主要是清除按钮对齐与换行）]** → 实测当前 Inbox 下拉本来就是 32px 高（compact 已失效），因此桌面高度视觉几乎不变，主要收益是窄屏换行不裁切、清除按钮同高、死声明消除，风险极低。
- **[`create-issue-dialog` 裸 `<label><input>` 迁移为 `TextField`/`TextAreaField` 改变 DOM 嵌套结构]** → 原先 `<label>` 包裹 input，迁移后为 `<div class="multica-field"><label for=...>`；`getByLabel('Title')` 与文本查询不变，但若有测试用 `label > input` 选择器会失效。缓解：实施时先 `grep -rn "create-issue\|Title\|Description" test scripts` 核对直接子选择器并同步为基于 label 关联的查询，保持检查点强度不降级。
- **[`:has()` 选择器开销]** → `.multica-select-control:has(> select:disabled)` 只作用于直接子 `select`（非深层通配），页面同时存在的下拉数量很少（最多几十个），在 Chrome/Electron 中开销可忽略。
- **[原生 `<option>` 弹层像素外观受 OS 限制]** → 明确 Non-goal 不做自定义弹层替代；只约束 `color-scheme` 与 `option` 前景/背景 token 及对比度。在 Windows/macOS Electron 上原生弹层均跟随 `color-scheme` 绘制深色/浅色背景，符合用户系统习惯。
- **[多 change 同名 capability `multica-dsh-workbench` 归档顺序]** → `openspec/specs/` 当前为空且多个在途 change 都有 `ADDED` delta。归档时若已有其他 change 先归档创建了 `openspec/specs/multica-dsh-workbench/spec.md`，需先用 `openspec sync specs` 或调整归档顺序确认 `ADDED` 标题不冲突再归档；本 change 的 5 个标题已全部比对无重复，但归档仍由用户决定顺序并逐个执行，不与其他 change 批量盲目归档。

## Migration Plan

- **部署/生效**：纯前端构建产物变更，无数据库迁移、无配置迁移、无 Host 数据格式变化。在 `MulticaPlugin/` 执行 `npm run build` 生成更新后的 `lib/client.js`（样式与 React 组件均在其中）。若本地通过 `dsh plugin add ./MulticaPlugin`（`link:` 软链）安装，重载/重启 DSH 并刷新 Web 页面即生效；若安装自打包 `.tgz` 则需重装对应版本包。发布版本按 AGENTS.md 4.1 根据是否与未提交 `0.9.0` 同批提交决定（同批沿用 `0.9.0`，独立发布升 PATCH 至 `0.9.1`），同步 `package.json` 与 `package-lock.json` 三处 version、README 说明并执行仓库根 4.1 扫描脚本。
- **回滚**：直接回退本次涉及的源码与 overlay 改动、恢复对应 `overlaySha256` 并重新执行 `npm run build` 即可（或通过 Git 还原本 change 文件），无需清理任何业务数据；进行中的下拉选择值仍存于原 React state / URL / 后端 Issue 字段，回滚不会造成值丢失或格式不兼容。回滚不需要取消任何 Run（本 change 不改动 Run 生命周期）。
