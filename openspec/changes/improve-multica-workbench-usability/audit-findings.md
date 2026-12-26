# MulticaPlugin 样式与体验审计

- **审计对象**：`MulticaPlugin/`（`dsh-multica-plugin` 0.7.0，DSH 0.3.0-rc.5 基线）
- **快照时间**：2026-12-25 21:16–21:27（CST）
- **范围**：`src/client/**`、`overlays/packages/views/**`、`scripts/visual-check.mjs` 及现有视觉证据；不改 Host、数据库和 Run 调度。
- **方法**：读当前源码与样式 → 在隔离 `DSH_HOME`、mock API、真实 DSH Web + Chrome（Playwright 1.58.2 headless）中操作 → 记录 DOM 几何、计算样式、焦点位置与键盘结果。为运行修改交互，在 `/tmp` 复制并临时修正了视觉夹具的 `issue.update` 响应；**未修改任何插件源码**。
- **判断标准**：P0 = 阻断核心任务、造成数据丢失或键盘可用性损坏；P1 = 明显层级/一致性问题或系统性无障碍缺口；P2 = 次级状态与打磨问题。视觉矩阵“通过”不等于体验通过。

## 摘要

总体评分 **4.5/10**（有 P0，按规则封顶）。不是配色失控，现有令牌和明暗主题基础不错；真正的问题集中在**信息在空间不足时消失、草稿在无意更新时丢失、键盘穿过模态层、所有动作都被画成主操作**。前三个应先修，再调整层级与小屏弹窗。

## 量化结果

| 指标 | 结果 |
| --- | --- |
| 组件样式中的文字颜色 | 12 个 hex、10 个 rgba，全部位于令牌/主题定义；组件规则无新增字面色 |
| 字号阶 | 使用了 4 个语义档（12/14/16/20/24），没有裸 `10px/11px`；但 57 处规则直接用了 12px 的 `--multica-text-xs` |
| 圆角/阴影/字体 | 1 个组件圆角 + 胶囊，3 级阴影，2 个字族，无内联样式 |
| 主色/白字对比度 | `#0b7a5c` 对白色约 **5.31:1**，达到 AA，不是对比度问题 |
| 任务页同时可见的主按钮 | **4 个**：返回 DSH 对话、新建任务、立即执行、评论 |
| 1280px 详情并存时的任务列表 | 面板约 **490px**，表格 `scrollWidth=720`；“负责人/最新运行”不完整 |
| 900px 详情并存时的任务列表 | 面板约 **359px**，表格 `scrollWidth=720`；只有“任务”列完整可见 |
| 375px 关于弹窗 | `multica-modal-confirm` 实际 **375×800**，等于整个视口 |
| 375px 输入控件 | 任务搜索、工作区/语言选择、智能体搜索等为 **12px** |
| Team 页签 ArrowRight | 焦点在“智能体”时按右箭头，选中项仍为“智能体”；4 个 tab 的 `tabIndex` 均为 0，`aria-controls` 为 0 个 |
| 弹窗焦点 | ModelPicker 按一次 Tab：焦点到宿主工具栏按钮；MultiSelect 连按 3 次 Tab：先到 `body`，再到宿主按钮，而弹窗仍打开 |

## P0：先修

### UX-01 详情一打开，任务列表的列就被挤出可视区

**位置**：`MulticaPlugin/src/client/styles.css:310,323,328-331,592-606`；`MulticaPlugin/overlays/packages/views/issues/components/list-view.tsx:33-56`。

任务页用 `has-detail` 做左右分栏，表格却固定 `min-width: 720px`、`table-layout: fixed`，而 `data-layout` 只在 `<780px` 才把详情变成单列。于是宽屏在 DSH 侧栏打开、或 900px 窗口时都会出现“列表在左、详情在右、表格比列表宽”的三重挤压：状态选择被裁切、负责人和“最新运行”必须横向滚动才能找到。375px 下未选中任务时，表格同样把 375px 列表撑到 720px。

**为什么严重**：任务列表的核心就是同时比较状态、负责人和最近运行；只剩标题可见时，用户无法完成筛选式浏览，横向滚动也不会自然暴露被裁掉的右侧列。

**具体修法**：按列表面板自身宽度切换密度（建议 <720px 改为紧凑任务行，每个任务一屏内读完五字段；≥720px 保留五列表格）。不要用页面级 `overflow-x` 或把视口断点继续下调来“藏起来”。验收必须断言 `tableWrap.clientWidth / scrollWidth`、每一列矩形和实际字段文本，而不是只看 `<td>` 数量。

### UX-02 修改优先级会清空未保存的任务描述

**位置**：`MulticaPlugin/overlays/packages/views/issues/components/issue-detail.tsx:90`，配合 112-120 的更新与刷新。

`useEffect(() => setDescription(issue?.description ?? ''), [issue?.id, issue?.revision])` 把本地草稿直接绑定到服务端 revision。任何属性修改都会使 revision 增加并重新写入输入框。实测：在描述框输入草稿，把优先级从高改为紧急，更新成功后输入框恢复为服务端旧描述；后台 Agent 更新或重新取数也有同样风险。

**为什么严重**：这是静默数据丢失，没有确认、没有草稿提示，用户通常要等保存失败或看到旧文本才发现。

**具体修法**：按 `issueId` 保存“服务端基线 + 本地草稿”，只有草稿等于基线时跟随服务端；编辑后 revision 变化不覆盖。保存成功后再同步基线；切换任务才重置；冲突时保留草稿并展示现有 error，不要 `force` 覆盖。增加“放弃草稿”与未保存离开提示。

### UX-03 弹窗内的 Tab 焦点会逃到遮罩后的宿主界面

**位置**：`MulticaPlugin/src/client/ui/Modal.tsx:41-65`；`MulticaPlugin/src/client/ui/ModelPicker.tsx:115`；`MulticaPlugin/src/client/ui/MultiSelect.tsx:84-90`；两个弹层均 `createPortal(..., document.body)`。

Modal 的焦点陷阱只在 `.multica-modal` 子树内收集可聚焦元素。ModelPicker 与 MultiSelect 的 portal 位于 dialog 之外，于是：
- ModelPicker 的搜索框处理 `Tab` 时直接 `close()`，弹层卸载、焦点落到 `body`，下一次 Tab 进入宿主工具栏。实测目标按钮是弹窗外的一个宿主 iconButton，而 `dialogOpen=true`。
- MultiSelect 把 Tab 限制在“全选/清空”，之后浏览器默认行为把焦点移到 body，再进入宿主按钮。
鼠标用户完全看不到底层，因为遮罩仍在；键盘/读屏用户却会操作到一个视觉上被遮挡的界面。

**具体修法**：让 portal 带当前 Modal 的 owner 标识，Modal 的焦点集合由 dialog 与同 owner 的可见 portal 并集组成；Tab/Shift+Tab 在并集内循环。ModelPicker 的 Tab 关闭后回到 trigger 或相邻弹窗控件，不能先回 `body`。Escape 继续只关闭最上层弹层并归还焦点。必须在真实浏览器验收，jsdom 无法可靠重现 portal 与焦点顺序。

## P1：体验与一致性

### UX-04 主操作过多，页面没有“下一步”

**位置**：`MulticaPlugin/src/client/app/MulticaShell.tsx:193`；`MulticaPlugin/overlays/packages/views/issues/surface/issue-surface.tsx:122,140`；`execution-log-section.tsx:109`；`comment-input.tsx:52`；`styles.css:170`。

“返回 DSH 对话”永久使用绿色实心主按钮，任务页又有“新建任务/立即执行/评论”三个同款式按钮，详情打开时同屏出现 4 个 primary。尤其返回对话不是当前工作流的主操作，却位于顶栏最右、视觉最强；执行和评论同时抢焦点，用户无法从样式判断系统推荐什么。空状态还会在工具栏和空状态卡片里各放一个“新建任务”主按钮。

**具体修法**：主按钮按上下文唯一化：顶栏返回改 secondary；无详情由“新建任务”主操作；有详情且能执行时“立即执行”唯一主操作，否则“评论提交”唯一主操作；工具栏新建任务降为 secondary；弹窗 footer 只保留确认/提交为 primary。用“当前所有可见 `.multica-btn-primary` 的数量 ≤1”作为自动验收，而不是逐张截图目测。保留 danger 用于不可逆确认，不要用绿色主色强调危险操作。

### UX-05 375px 下所有确认弹窗被拉成全屏

**位置**：`MulticaPlugin/src/client/styles.css:637-638,667`；所有 `size="confirm"` 调用点（`MulticaShell.tsx:211`、`issue-detail.tsx:190`、`inbox-page.tsx:292`、Agent/Squad 的归档与未保存确认等）。

compact 规则无条件让所有 `.multica-modal` 变成 `width:100%;height:100%`，进而覆盖 `.multica-modal-confirm { width:min(460px,100%) }`。实测“关于 Multica”在 375×800 视口中就是 375×800。一个两行说明或删除确认占用整个屏幕，失去“临时确认后回到原页面”的语义，也掩盖了危险按钮与当前上下文的联系。

**具体修法**：按 `data-size` 分流：`default`/`wide` 的表单与转录可全屏；`confirm` 保持 `min(460px, calc(100vw - 32px))` 的宽度、内容高度和至少 16px 视口留白，超长时仅让 body 滚动。用 “关于/删除/放弃修改” 三个实际调用点和 375/520px 几何断言验收。

### UX-06 Team 二级页签只有 ARIA 名称，没有页签行为

**位置**：`MulticaPlugin/src/client/app/MulticaShell.tsx:198`；可对照已正确的 `overlays/packages/views/inbox/components/inbox-tabs.tsx:10-22`。

四个 Team 按钮写了 `role="tab"`，但没有方向键/Home/End 处理，全部 `tabIndex=0`，也没有 `aria-controls` 或 `role="tabpanel"`。实测焦点在“智能体”时按 ArrowRight，选中态仍停在“智能体”。读屏用户被告知这是 tablist，却得到四个彼此不关联的 tab；键盘用户要按四次 Tab 才能走完同一组选项。

**具体修法**：复用 InboxTabs 的 roving tabindex 与键盘逻辑，为当前分区渲染唯一 `role="tabpanel"` 并用 `aria-controls`/`aria-labelledby` 连接；保留现有持久化键与分区内容。一级工作区导航继续使用按钮组语义，不要一起改成第二套 ARIA tabs。

### UX-07 12px 被当成默认字号，窄屏输入会被浏览器放大

**位置**：`MulticaPlugin/src/client/styles.css:137-145` 以及全文件 57 处 `--multica-text-xs` 使用；`.multica-select-compact` 等规则继续覆盖为 12px。

12px 元数据本身可以成立，但这里按钮、筛选框、输入框、列表正文、空状态说明、侧栏文字都被统一压到 12px；层级主要只剩字重区分。实测 375px 下工作区/语言选择、智能体搜索和筛选输入为 12px。iOS Safari 对小于 16px 的文本输入通常会聚焦放大，桌面端也会让长时操作显得过密；字号问题不是“颜色对比度不合格”，不要用现有对比度测试掩盖。

**具体修法**：用现有 12/14/16 三档：正文、普通按钮、表单与筛选项默认 14px，12px 只留给辅助说明、时间、计数、徽标和紧凑表格；compact 的文本输入/搜索/多行输入改 16px，并重查 375px 顶栏与筛选区换行。不要新增 13px 或 15px 令牌来躲避统一层级。

### UX-08 顶栏把“未知”显示成“0/0 运行时”

**位置**：`MulticaPlugin/src/client/app/MulticaShell.tsx:74-78,166-168,188`。

`runtimeQuery.data` 未返回或请求失败时被当成空数组，pill 渲染 `0/0 运行时`，灰点还暗示“全部离线”。实测的首屏加载、网络失败和真正没有 Runtime 是三种不同状态，却被合成为同一条信息。用户会误以为本机 Runtime 已经全部丢失，而不是等待或进入 Team 重试。

**具体修法**：显式分 loading/error/success；加载显示“检测运行时…”，失败显示“运行时状态不可用”并提供进入 Team → Runtimes 的入口，成功才显示在线/总数。保留单一共享 query 与现有探测周期，不在顶栏复制请求。

## P2：打磨与后续

- **Inbox 每行常驻边框式“归档”按钮**：`inbox-list-item.tsx:25` 与 `styles.css:449` 让 50 行的列表出现 50 个同权重按钮，视觉噪声大且增加误触面积。建议桌面 hover/focus 时出现，粗指针保持常驻；本次优先级低于 P0/P1，可另开小变更。
- **长列表加载更多会被任何 refetch 重置**：`issue-surface.tsx` 的 `useEffect(..., [issuesQuery.data])` 会清空 `additionalIssues` 并把 cursor 复位；超过首屏 200 条后，事件刷新可能把用户滚动位置拉回第一页。当前未纳入本 change 的规格，建议后续在分页状态中加入 generation 或 keepPreviousData 验证。
- **非关键视觉风险**：在深色主题下主按钮仍使用浅色主题的 `#0b7a5c`（对比度达标，但与 `--multica-success-text` 的薄荷色不成同一明度族）；不影响可读性，优先级低于当前层级与焦点问题。

## 看起来“已通过”却覆盖不到的地方

### V-01 视觉夹具的 `issue.update` 返回形状与真实 Host 不一致

`MulticaPlugin/scripts/visual-check.mjs:92-95` 更新后直接返回 `item`。真实 `IssueService.update` 返回 `{ issue, runOutcome }`。`IssueSurface` 读取 `lastOutcome?.issue.id`，因此在原夹具上只要通过界面改一次任务属性，就会得到 `Cannot read properties of undefined (reading 'id')`，随后 slot 崩溃。审计脚本临时改成 `{ issue: item, runOutcome: null }` 后才复现出草稿覆盖和焦点问题。**先修夹具再补交互断言**，否则新增测试会以错误原因失败。

### V-02 现有矩阵断言的是“布局关系”，不是“用户真的看得到”

`visual-check.mjs:309-312,463-466` 只检查五列、同一行、标题最宽；没有 `scrollWidth`、每列相对裁剪容器的可见性、控件字号或焦点归属。它甚至会在 900px 下“只有标题列完整可见”的截图上报绿。新增验收应直接测：
- `.multica-table-wrap` 的 `clientWidth/scrollWidth` 与每列 fullyVisible；
- 输入优先级前后的草稿值；
- 当前 viewport 中 primary 按钮数量；
- confirm 弹窗矩形与四边最小留白；
- 键盘操作后的 `activeElement` 是否属于当前 dialog 或其 owner portal；
- Team 页签按方向键后的选中与焦点。

## 修复顺序与验收门槛

1. 修夹具与新增失败断言（保证测试是因为当前缺陷失败）。
2. 修任务列表密度、描述草稿、弹层焦点这三个 P0。
3. 修主操作层级、compact 确认框、Team 页签、字号/输入，再接 Runtime 状态。
4. 真实 Chrome 复跑原 280 组布局矩阵与新增交互场景；`npm run verify`、`check:build`、`check:bundle`、`upstream:check` 通过后，才按仓库版本规则 bump 并重建发布物。

本 change 的 proposal、delta specs、design 与 tasks 已把上述条目拆成可实现、可验证的条目；在用户批准前不进入业务实现。
