# Proposal

## Why

MulticaPlugin 已有较完整的令牌、主题和响应式矩阵，但当前“视觉矩阵通过”只检查页面不溢出、弹窗在视口内和表格为五列，未覆盖真实使用时的可读性与焦点行为。2026-12-25 在一次隔离 fixture 的真实 DSH Web 审计中确认了以下问题：

- 打开任务详情后，1280px 视口内的列表只剩 490px，900px 视口内只剩 359px，而任务表格固定 `min-width: 720px`。在 900px 下只有“任务”列完整可见；在 1280px 下“负责人”和“最新运行”也需横向滚动才能看到。窄屏未打开详情时，375px 的列表同样被 720px 表格撑出横向滚动。
- 在任务描述中输入草稿后只修改优先级，`issue.update` 成功返回并使 `revision` 增加，`IssueDetail` 的同步 effect 立即用服务端旧描述覆盖输入框；实测草稿丢失。其他属性修改或后台 Agent 更新也会触发同一路径。
- 任务页同时出现“返回 DSH 对话 / 新建任务 / 立即执行 / 评论”四个实心主按钮，全局退出入口长期抢占页面主操作；视觉层级不能表达“此刻最该做什么”。
- 在弹窗中打开模型选择器后按 Tab，弹层关闭而焦点落到弹窗后的宿主工具栏；在 Squad 成员多选弹层中连续按 Tab，第三次会落到 `body` 后再进入宿主按钮，而模态框仍保持打开。鼠标被遮罩拦截时，键盘仍能操作底层。
- 375px 下所有 `size="confirm"` 的简单弹窗（关于、删除确认、放弃修改确认等）被统一拉成全屏 375×800；同时多数输入与筛选项计算字号为 12px，窄屏文本输入易被移动浏览器自动放大。
- Team 二级页签声明了 `role="tab"`，但 ArrowRight 不切换、四个页签的 `tabIndex` 全为 0，且没有 `aria-controls` 或 tabpanel；与已经实现键盘导航的导航栏和 Inbox 页签不一致。
- 顶栏 Runtime 查询尚未返回或失败时仍显示 `0/0 运行时`，把“未知/加载中”呈现成确定的“全部离线”。

这些缺陷都不违反现有断言，却直接影响任务完成、草稿安全、键盘可用性和小屏认知负担。因此需要一个独立 change 补齐行为约束与验收，而不是继续增加只证明“没有横向溢出”的截图矩阵。

## What Changes

- **响应式任务列表**：以列表面板自身宽度而非视口为判断，空间不足时改用不横向滚动的紧凑任务行，保留标题、状态、优先级、负责人和最新运行；宽面板继续使用五列表格。
- **编辑草稿保护**：任务描述草稿与任务修订解耦；无关属性修改或后台刷新不得覆盖未保存内容。切换任务时再重置，保存成功后与服务端同步。
- **主操作层级**：顶栏“返回 DSH 对话”等常驻导航不再使用主按钮样式；同一工作区上下文中最多一个实心主操作，其他操作使用次要、安静或危险样式。
- **弹层焦点闭环**：Modal、MultiSelect、ModelPicker 的键盘焦点保持在当前模态上下文内；Tab 不得落到遮罩后的宿主界面，Escape 只关闭最上层弹层并归还焦点。
- **小屏弹窗分级**：紧凑布局只允许表单、转录等复杂弹窗全屏；`confirm` 尺寸的关于、确认和短提示保持带视口留白的居中弹窗，内容过长时在弹窗内滚动。
- **类型与输入可读性**：正文与可编辑控件默认使用 14px 语义层级，12px 只用于元数据、辅助说明、计数和紧凑表格；紧凑布局的文本输入与搜索框不小于 16px，避免移动 Web 聚焦缩放。
- **页签与状态如实呈现**：Team 二级页签补齐 roving tabindex、方向键/Home/End、`aria-controls` 与 tabpanel；顶栏 Runtime 区分加载、成功、失败，失败时提供可操作恢复入口，不再把未知显示为 `0/0`。
- **验收补齐**：修正视觉夹具中 `issue.update` 的响应形状；新增断言覆盖表格可读性、草稿保护、主按钮数量、确认弹窗几何、页签键盘和弹层焦点，不把现有的“无页面横向溢出”当成上述行为的替代。

## Capabilities

### New Capabilities

- `multica-dsh-workbench`：工作台的视觉层级、类型与输入可读性、Modal/Portal 焦点模型、紧凑布局弹窗分级、Team 页签语义、Runtime 状态呈现，以及相应浏览器验收。
- `multica-issue-tracking`：任务列表在窄列表面板中的无横向滚动呈现，以及任务描述未保存草稿在无关修订和后台刷新下的保护。

### Modified Capabilities

- （无；`openspec/specs/` 当前没有已归档 capability，沿用既有活动 change 的同名能力路径，以 ADDED delta 补充。）

## Impact

- 客户端：`MulticaPlugin/src/client/styles.css`、`app/MulticaShell.tsx`、`ui/{Modal,MultiSelect,ModelPicker,Button}.tsx`、`overlays/packages/views/issues/**`，以及对应中英文 locale 键。
- 测试：`test/*` 中共享控件、任务详情、Shell 与视觉契约套件；`scripts/visual-check.mjs` 的 fixture、测量与断言；新增或扩展真实 Chrome 的键盘/焦点场景。
- 上游与发布：修改 overlay 后同步 `upstream/manifest.json` 哈希；重建 `lib/`；按仓库规则 bump `package.json`、lockfile 和发布说明版本引用。
- 无 Host 业务协议、数据库结构、DSH API 或新运行时依赖变更。详细证据、优先级与复现数值见同目录 `audit-findings.md`。
