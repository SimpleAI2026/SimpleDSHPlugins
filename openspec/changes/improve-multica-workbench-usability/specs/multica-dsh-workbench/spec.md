# Spec Delta

## Purpose

定义 Multica 工作台在真实桌面与窄屏使用中的视觉层级、可读性和键盘操作契约，确保模态弹层、紧凑弹窗、二级页签和全局状态不会把用户带到错误或不一致的交互上下文中。

## ADDED Requirements

### Requirement: 模态焦点不逃逸到宿主

当 Modal 打开时，Tab 与 Shift+Tab 的焦点 MUST 留在最上层模态框及其所属的非模态弹层（如 MultiSelect、ModelPicker）内；弹层关闭后焦点 MUST 回到对应触发器或模态框内的下一个控件，MUST NOT 落到遮罩后的宿主界面或 `body`。Escape MUST 只关闭最上层弹层。

#### Scenario: 模型选择器内按 Tab

- **WHEN** 智能体表单弹窗中的模型选择器已展开，且焦点在搜索框
- **THEN** 按 Tab 后焦点仍位于该模态框或其所属弹层内，或落在弹窗内的相邻控件上，不得进入宿主工具栏

#### Scenario: 成员多选器内连续按 Tab

- **WHEN** Squad 表单弹窗中的成员多选弹层已展开，用户从搜索框开始连续按 Tab
- **THEN** 焦点在多选控件和弹窗控件间循环，任何一次停留都不得位于 `body` 或模态遮罩下的宿主界面

### Requirement: 紧凑布局下的确认弹窗保持轻量

在紧凑布局中，`confirm` 尺寸的短提示、关于和确认弹窗 MUST 保持带视口留白的居中弹窗，不得铺满整个视口；内容超出时 MUST 在弹窗主体内滚动且保留可达的 footer。表单、转录等 `default` 或 `wide` 复杂弹窗仍可全屏。

#### Scenario: 375px 打开关于弹窗

- **WHEN** 容器宽度为 375px 时打开“关于 Multica”
- **THEN** 弹窗宽高均小于视口并保留至少 16px 留白，关闭按钮和 footer 可达，页面不出现横向溢出

#### Scenario: 375px 打开删除确认

- **WHEN** 容器宽度为 375px 时打开任务删除或放弃修改确认
- **THEN** 弹窗保持确认型窄宽度而非 375×800 全屏，说明与危险确认操作在视口内可读

### Requirement: 每个工作上下文只有一个主操作

顶栏常驻的“返回 DSH 对话”、工作区、语言和关于控件 MUST NOT 使用主按钮样式。任一可见工作上下文 MUST 最多有一个实心主操作；任务详情打开时由当前最相关的下一步占据主操作，新建任务、执行和评论中的其余操作 MUST 降为次要、安静或禁用状态。

#### Scenario: 任务详情打开

- **WHEN** 任务页同时显示列表与任务详情
- **THEN** 返回 DSH 对话不是主按钮，且当前可见区域只有“新建任务”“立即执行”“评论”中的一个使用主按钮样式

#### Scenario: 任务列表为空

- **WHEN** 任务列表为空并同时显示工具栏和空状态的“新建任务”
- **THEN** 两个入口不得同时使用主按钮样式，只有一个入口承担主要动作

### Requirement: 正文与控件使用可读字号层级

桌面布局中，正文和可编辑控件 MUST 默认使用 14px 语义字号；12px MUST 仅用于元数据、辅助说明、计数、徽标或紧凑表格。任何界面文字 MUST NOT 小于 12px。

#### Scenario: 桌面共享控件

- **WHEN** 在 1280px 工作台查看普通按钮、筛选框和表单输入
- **THEN** 这些控件的文字计算字号为 14px，辅助说明与表格元数据可为 12px，且没有小于 12px 的文字

### Requirement: 紧凑布局的文本输入避免聚焦缩放

容器处于 `compact` 布局时，文本输入、搜索框和多行文本框 MUST 使用至少 16px 的计算字号；选择控件与按钮的放大不得造成顶栏或筛选区横向溢出。

#### Scenario: 375px 聚焦筛选输入

- **WHEN** 容器宽度为 375px 时查看任务搜索、收件箱筛选或评论输入
- **THEN** 输入控件计算字号不小于 16px，聚焦前后页面宽度与布局保持稳定

### Requirement: Team 二级页签遵循键盘页签模式

Team 的二级页签 MUST 只让当前页签进入 Tab 顺序，并支持 ArrowLeft、ArrowRight、Home、End；每个页签 MUST 通过 `aria-controls` 关联对应 tabpanel，除当前页签外 `tabIndex` MUST 为 -1。

#### Scenario: 方向键切换 Team 分区

- **WHEN** 焦点位于“智能体”页签并按 ArrowRight
- **THEN** “运行时”成为选中页签并获得焦点，其对应 tabpanel 可见且带有正确的 `aria-labelledby`

#### Scenario: Home 与 End

- **WHEN** 焦点位于 Team 任一页签并按 Home 或 End
- **THEN** 焦点与选中态分别移到第一个或最后一个页签

### Requirement: Runtime 全局状态区分加载、成功与失败

顶栏 Runtime 状态在查询未完成时 MUST 显示加载态，MUST NOT 显示 `0/0 运行时`；查询失败时 MUST 显示不可用状态并提供前往 Team 或重试的可操作入口；只有查询成功后才显示在线数与总数。

#### Scenario: Runtime 查询仍在加载

- **WHEN** 工作区已确定但 `runtime.list` 尚未返回
- **THEN** 顶栏显示加载中的 Runtime 状态，不出现会误导为“全部离线”的 0/0 计数

#### Scenario: Runtime 查询失败

- **WHEN** `runtime.list` 返回失败
- **THEN** 顶栏显示不可用而非 0/0，并告知用户可在 Team 中查看或重试
