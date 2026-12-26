# Design

## Context

MulticaPlugin 是仓库根目录下的 DSH Bundle（`dsh.bundle.patch → cordis.patch.yml`），客户端由 `src/client` 外壳和 `overlays/packages/views` 页面组成，Host/SQLite/Run 调度不在本 change 修改。当前所有客户端样式集中在 `src/client/styles.css`，根元素根据自身宽度写入 `data-layout="wide|medium|narrow|compact"`，Modal 通过 portal 渲染到 `body` 并把该布局写到 backdrop。

2026-12-25 的只读审计使用真实 DSH Web、隔离 `DSH_HOME` 与 mock API；为观察交互而在 `/tmp` 复制了视觉夹具并临时修正 `issue.update` 响应形状后得到实测数据。插件源码未被修改。相关证据与行号见 `audit-findings.md`。现有 `runVisualCheck` 矩阵只断言页面无横向溢出、五个 `<td>` 同行与标题最宽，没有断言列是否全部可见，也没有操作弹窗中的 portal 控件，因此上述缺陷通过矩阵并不矛盾。

## Goals / Non-Goals

**Goals:**

- 用列表面板自身宽度驱动任务列表密度，在详情并存和 375px 下保持五个字段可读。
- 将任务描述草稿与服务端版本解耦，消除无关更新造成的静默覆盖。
- 用一套明确的“当前主操作”规则消除主按钮竞争，并把 12px 限定在真正的辅助信息上。
- 让 Modal、MultiSelect、ModelPicker 在键盘下形成一个焦点闭环，并让紧凑布局的确认弹窗保持轻量。
- 让 Team 页签与顶栏 Runtime 状态在键盘和加载/失败时如实工作。
- 把以上行为变成会在真实 Chrome 中失败的断言，而不是新的截图数量。

**Non-Goals:**

- 不改 Host API、数据库、工具 schema、Run 调度、取消语义、审批/权限流程或配置项；Multica 仍通过现有 Host 路由与本地 SQLite 工作，不新增远程服务或 MCP 连接。
- 不改变 DSH Bundle 形态、slot 注册、产品/版权信息，不修改 DSH 本体或 `thirdparty/`。
- 不引入 UI 框架、焦点管理库、CSS-in-JS 或新的设计令牌层；沿用 `--dsw-alias-* → --multica-* → 组件` 和现有 12/14/16/20/24 字号刻度。
- 不重做任务详情的信息架构；描述仍是文本框加 Markdown 预览，不新增富文本编辑器或自动保存。
- 不改 Team 四个分区的业务功能和成员权限，不新增 Runtime 状态类型。

## Decisions

### 1. 任务列表按面板宽度切换“表格 / 紧凑行”

在 `IssueListView` 外层测量 `.multica-issue-list-panel` 的可用宽度（`ResizeObserver`，已有的根级实现作为先例），小于 720px 时渲染 `<ul>` 紧凑任务行，否则保留现有的语义 `<table>`。两种形态同一时刻只渲染一种，不用 `display:none` 双份 DOM 欺骗读屏。

紧凑行第一行显示编号、标题和最新运行，第二行显示状态选择、优先级和负责人；状态控件必须独立于标题按钮，避免交互元素嵌套。所有字段有文本或可访问名称，屏幕阅读器不依赖 `title`。状态修改回调继续复用现有 `onStatusChange`，不修改 Host。

选择按面板测量而不是新增全局断点，是因为根级 `data-layout` 只看整个插件宽度：1280px 根宽下详情打开后列表只剩约 490px，仍处于 `wide`。固定把表格改为卡片或一律改成列表也不可取，因为宽列表下五列对比仍是最高效形态。按容器测宽的直接成本是一个观察器，但能同时覆盖侧栏开合、详情开合和窗口缩放。

### 2. 任务描述用“基线 + dirty 草稿”而不是随 revision 覆盖

`IssueDetail` 保存 `issueId`、草稿值和已确认的服务端基线。初次加载或从一条任务切到另一条时，用服务端描述初始化两者；同一任务 `revision` 变化时，只有草稿等于基线（没有未保存修改）才跟随服务端。用户编辑后草稿不等于基线，任何属性更新或后台刷新都不再调用 `setDescription(server)`。

保存成功后用返回的 issue 更新基线并把 dirty 清零；失败则保留草稿和错误。显式“放弃草稿”按钮恢复基线（新增文案使用 `common.discard` 语义），切换任务先丢弃旧草稿并在新对象上重建状态。若服务器描述在 dirty 期间改变，界面提示“描述已在别处更新”，保存仍走现有 `expectedRevision` 冲突处理并保留本地文本。采用显式 dirty 比较而不是“有焦点就不覆盖”，因为焦点可能短暂落到优先级控件，而草稿仍然存在。

### 3. Modal 与 portal 共享一个焦点范围

保留 `modalStack` 的嵌套顺序与现有 `busy` 关闭门禁，给每个 Modal 分配一个 owner token，并通过 context 提供给它渲染的 MultiSelect、ModelPicker。两个弹层各自 portal 到 `body` 时带上 `data-multica-owner`；Modal 的 `focusable()` 改为当前 dialog 与“owner 相同且可见”的 portal 的并集，Tab/Shift+Tab 按并集首尾循环。这样 portal 仍可绕过 `.multica-modal-body { overflow: auto }` 的裁剪，同时不会成为焦点孤岛。

弹层内部：
- MultiSelect：Tab 从搜索框到“全选/清空”，再按 Tab 回到 owner dialog 的第一个/下一个可聚焦控件；Shift+Tab 反向；Escape 仍阻止冒泡并只关闭多选。
- ModelPicker：Tab 关闭弹层后，按方向把焦点放到 owner dialog 内相邻控件（至少是 trigger），不得先把焦点交给 `body`。Escape 只关闭模型弹层并回到 trigger。
- 嵌套确认框生成新的顶层 token，popover owner 仍是打开它的表单弹层；第二个 Escape 先关确认，再关表单，沿用现有语义。

备选方案是把弹层直接嵌入 dialog DOM，但会被 Modal 主体的滚动容器裁剪；给整个 body 加 `inert` 又会使 portal 同属 body 的弹层一起失效。使用所有者范围内的焦点并集改动最小且可单元测试。

### 4. 紧凑布局只让复杂弹窗全屏

当前规则通过 `body:has(.multica-plugin[data-layout="compact"])` 命中所有 `.multica-modal`。改为区分 `data-size`：仅 `default` 与 `wide` 在 compact 下使用全屏；`confirm` 保持 `width: min(460px, calc(100vw - 32px))`、`height: auto`、`max-height: calc(100dvh - 32px)` 并由 backdrop 提供至少 16px 内边距（`dvh` 不可用时回退 `vh`）。Modal 已将 `data-size` 写到根上，无须新增组件参数。

关于、删除、归档、放弃修改和权限确认均属于 confirm，交互应停留在当前页面的视口内；智能体/小队表单和运行转录仍可全屏以便输入与阅读。任务列表、详情和 Team 页面本身不改变滚动所有权。

### 5. 主操作按“当前上下文只有一个”分配

用明确的样式语义替代逐页随意使用 `variant="primary"`：

| 上下文 | 唯一主操作 | 其余降级 |
| --- | --- | --- |
| 全局顶栏 | 无；顶栏只负责导航和状态 | 返回 DSH 用 secondary，关于/新建工作区保持 icon，语言与工作区保持 select |
| 任务列表未选中详情 | 新建任务 | 空状态与工具栏复用同一个入口，不再各放一个 primary |
| 任务详情已打开 | 可执行时“立即执行”，不可执行时“评论提交” | 工具栏“新建任务”降为 secondary；描述保存、关系和附件为 secondary/quiet |
| 各表单/确认弹窗 | 提交或确认操作 | 取消、返回、关闭为 secondary/quiet，危险操作使用 danger |
| Team 页 | 该页头部的新建或检测动作 | 刷新、导航到其他分区保持 secondary |

当评论输入为空时其提交按钮处于 disabled 且不作为视觉主操作；执行不可用同理，由可见的可用主操作接管。空状态仍可保留说明性按钮，但通过同一入口渲染或降级为 secondary，避免出现两个实心按钮。这样不改变 DOM 的业务行为，只调整语义层级，且可用 `.multica-btn-primary` 数量直接验收。

### 6. 字号层级与 compact 输入

令牌保持 12/14/16/20/24，不增加 13px 或 15px。普通按钮、输入、选择、正文、列表主信息默认 `--multica-text-sm`（14px）；`--multica-text-xs` 只给说明、时间、计数、徽标、缺省提示和紧凑表格。样式表从“大多数规则直接引用 `--multica-text-xs`”改为按语义选取，同时保留表格密度。

紧凑布局中，`input[type=text|search|email|url|password]`、`textarea` 及无 type 的文本输入为 16px，避免移动浏览器在聚焦时主动放大页面。筛选区的 `select` 与顶栏的 workspace/language 仍可用 14px 或既有的紧凑字号，但必须在 375px 下通过 Wrap/宽度约束避免横向溢出。该改动会影响视觉基线，验收以计算样式和实际聚焦后宽度为准，不以截图目测代替。

### 7. Team 页签复用已验证的 roving tab 模式

把 `InboxTabs` 的键盘模式提取为页面内小型 hook 或直接复用其结构：只有当前 tab 为 `tabIndex=0`，ArrowLeft/Right 循环，Home/End 跳到两端；选中后把焦点移到目标 tab。每个 tab 的 `id` 与 `aria-controls` 指向唯一的 tabpanel；tablist 下渲染当前 Team 分区的 `div[role="tabpanel"][aria-labelledby]`，其中继续承载现有页面组件。

这里不改变 Team 分区切换的持久化键 `multica.team-section.v1`，也不把一级导航改造成 ARIA tabs；顶层仍是三个 `aria-pressed` 按钮及左右键切换，避免引入两套互相冲突的语言。

### 8. Runtime 状态以查询状态为准

顶栏 pill 读取 `runtimeQuery.isPending/isError/data`：加载中显示 `role="status"` 的“检测运行时…”，失败显示“运行时状态不可用”，只有成功才渲染 `online/total`。失败态为可点击按钮，点击后进入 Team → Runtimes；该页继续显示既有错误、重试和探测入口，不在顶栏重复实现另一套请求逻辑。轻量查询仍仅用一个共享 query，不改变 Host 探测间隔或权限。

### 9. 验证方式

- 首先把 `scripts/visual-check.mjs` 的 `issue.update` mock 改成真实 Host 的 `{ issue, runOutcome }`，否则任何在视觉夹具中修改任务的交互都会崩溃，无法作为体验验收工具。
- 在真实 Chrome 的隔离 harness 中新增可测量字段：列表面板 `clientWidth/scrollWidth`、每列是否完整可见、`draft` 修改优先级前后的值、当前 viewport 内 `.multica-btn-primary` 数量、confirm 弹窗矩形与最小留白、Team 页签方向键后的选中与焦点、弹层 Tab 后 activeElement 是否仍属于 dialog 或其 owner portal。
- 把上述字段纳入 `runVisualCheck({ requireMatrixPass: true })` 的失败条件；保留现有 14 场景 × 主题 × 语言 × 宽度的布局回归，但新增交互场景只跑需要它们的语言/主题组合以控制成本。
- jsdom 不能可靠模拟 portal、焦点移动、布局与滚轮，新增验收必须用真实浏览器；仓库单测仍负责 state reducer 与样式契约，不以 jsdom 的“activeElement 在 dialog 内”替代。

## Risks / Trade-offs

- [`ResizeObserver` 在 720px 边界反复切换] → 用面板 `contentRect.width` 与整数阈值判断，观察的元素宽度不依赖其子节点密度；在 719/720/721px 加边界测试，避免用整个文档宽度或会随切换变化的祖先测量。
- [16px 输入导致顶栏/筛选区溢出] → 只把 16px 应用于文本输入与搜索框，不放松页面 `overflow-x` 检查；在 375/520/640/900/1280 的真实矩阵中验证控件矩形的 right 不超过容器。
- [焦点并集包含错误的嵌套弹层] → portal 标 owner token，只收集当前顶层 Modal 拥有的节点；嵌套确认/连续打开两个弹窗必须有专门的 Escape 和 Tab 回归。
- [主操作规则在空状态与详情切换间闪烁] → 由明确的状态派生 primary，不在 hover/焦点时改变；把“最多一个”作为可测不变量，并同步更新 README 与视觉基线。
- [保持草稿后用户以为已自动保存] → dirty 状态保留“保存说明”按钮与离开任务确认；文案明确“未保存”，提供显式放弃，不引入隐式自动保存。
- [改动 overlay 后上游哈希/构建产物不同步] → 实施末尾运行 `npm run upstream:check`、`npm run build`、`npm run check:build` 与完整 `npm run verify`；版本只由最后进入发布的 Multica change 递增一次，当前预计为 0.x MINOR。
- [全量验证变慢] → 新增交互断言按场景子集执行一次，不复制到 280 个矩阵格子；根布局矩阵保持原覆盖规模。

## Migration Plan

无数据迁移、配置迁移或 Host 停机窗口。获批后按“基线断言 → 任务列表与草稿 → Modal 焦点与 compact 确认框 → 主操作/字号/Team 页签/Runtime → 全量矩阵与发布同步”的顺序实施；每一步先让新增断言失败，再改客户端实现。回滚按文件粒度还原客户端与视觉脚本，不触碰 SQLite 状态、Run、权限和既有 Workspace 数据；bump 版本、重建 `lib/`、同步 `upstream/manifest.json` 与 README 在最终集成步骤一起完成。
