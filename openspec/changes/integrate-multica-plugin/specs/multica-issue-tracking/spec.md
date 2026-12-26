# Spec Delta

## Purpose

为 DSH 提供本地持久化的工作区与 Issue 协作主线，使用户能够组织需求、讨论上下文、追踪状态并将同一 Issue 交给不同智能体执行。

## ADDED Requirements

### Requirement: 本地工作区与数据隔离
系统 SHALL 提供本机工作区创建、重命名和切换，并为每个工作区维护独立的 Issue 编号、项目、标签、成员、Agent 和 Run 数据；首次打开时 SHALL 创建可用的默认工作区与本地 owner。

#### Scenario: 首次初始化
- **WHEN** 用户在没有任何工作区的状态中打开 Multica
- **THEN** 系统创建一个默认工作区、一个本地 owner 和 `MUL` Issue 前缀，并进入空 Issue 页面

#### Scenario: 跨工作区读取
- **WHEN** 用户从工作区 A 切换到工作区 B
- **THEN** 列表、详情、通知计数和 Team 数据只来自 B，A 的草稿按 A 独立保留

### Requirement: Issue 创建与稳定标识
系统 SHALL 支持创建、读取、编辑和删除 Issue，并在工作区内分配单调递增编号及 `<prefix>-<number>` 标识；标题为空时 MUST 由纯文本描述确定性生成非空标题，无法生成时拒绝创建。

#### Scenario: 创建完整 Issue
- **WHEN** 用户提交标题、描述、优先级、项目、标签和负责人
- **THEN** 系统持久化 Issue，返回稳定 UUID 与工作区唯一标识，并将作者设为订阅者

#### Scenario: 从简述生成标题
- **WHEN** 用户留空标题并输入可提取标题的单行纯文本描述
- **THEN** 系统保留原描述并生成非空标题，不调用外部模型也不丢失剩余内容

#### Scenario: 幂等重复提交
- **WHEN** 同一变更请求因网络重试以相同幂等键提交两次
- **THEN** 系统返回第一次的 Issue，编号只递增一次且不产生重复评论或 Run

### Requirement: 标准状态、优先级与负责人
系统 SHALL 内置 `backlog`、`todo`、`in_progress`、`in_review`、`blocked`、`done`、`cancelled` 七种状态和 `urgent`、`high`、`medium`、`low`、`none` 五档优先级，负责人 SHALL 支持未分配、本地成员、Agent 或 Squad。

#### Scenario: 修改工作流状态
- **WHEN** 用户把 Issue 从 `todo` 移到 `in_review`
- **THEN** 系统保存状态、更新时间和活动时间线，列表与看板在同一工作区立即反映该值

#### Scenario: 分配给人类与 Agent 的差异
- **WHEN** 用户分别把两个 `todo` Issue 分配给本地成员和可用 Agent
- **THEN** 前者只改变负责人并产生通知，后者在满足阻塞与自动启动条件时创建 Run

#### Scenario: 终态不自动启动
- **WHEN** 用户给 `done` 或 `cancelled` Issue 分配 Agent
- **THEN** 系统保存负责人但不创建 Run，并清楚显示未启动原因

### Requirement: 列表、看板与内置视图
系统 SHALL 提供共享同一数据源的列表和看板，支持按状态、负责人、项目、优先级、标签及标题/标识搜索过滤，并提供 All issues、My work、Working、Subscribed 内置视图。

#### Scenario: 看板与列表一致
- **WHEN** 用户在看板拖动卡片改变状态后切换到列表
- **THEN** 列表展示相同状态和顺序依据，不重新出现已变更的旧值

#### Scenario: 组合过滤
- **WHEN** 用户选择项目、状态和 Agent 负责人并输入关键字
- **THEN** 结果同时满足全部条件，清空过滤后恢复完整视图且不修改 Issue 数据

### Requirement: Issue 详情、评论与活动历史
系统 SHALL 在详情页展示描述、属性、父子关系、评论、状态/负责人变更和关联 Run；用户 SHALL 能发表 Markdown 评论、回复评论、提及本地成员或 Agent，并订阅或取消订阅 Issue。

#### Scenario: 评论形成永久上下文
- **WHEN** 用户或 Agent 在 Issue 上发表评论
- **THEN** 评论以作者、正文和时间进入活动时间线，重新打开插件后仍可读取

#### Scenario: 提及 Agent
- **WHEN** 用户在评论中明确提及一个可用 Agent 并提交
- **THEN** 系统保存评论并为该 Agent 创建带评论来源的 Run，不将其当作普通 Inbox 通知

#### Scenario: 取消订阅保留直接提及
- **WHEN** 已取消订阅的本地成员再次被直接提及
- **THEN** 系统仍发送该提及通知，但不恢复普通活动通知

### Requirement: 父子 Issue 与阻塞关系
系统 SHALL 支持父子层级、子 Issue 进度和 `blocked by` 关系，MUST 拒绝自阻塞、循环父子关系与循环阻塞；父子状态 SHALL 独立保存。

#### Scenario: 阻止带依赖的自动执行
- **WHEN** 一个有未完成 blocker 的 Issue 被分配给 Agent 且处于自动启动状态
- **THEN** 系统保留分派但不启动 Run，并显示正在等待的 blocker 数量

#### Scenario: 阻塞解除
- **WHEN** 某 Issue 的最后一个 blocker 进入 `done` 或 `cancelled`
- **THEN** 系统在其余启动条件满足时排队执行已分配 Agent，并向应处理的人工负责人发送阻塞解除通知

#### Scenario: 拒绝循环
- **WHEN** 用户把 A 设为 B 的 blocker，而 B 已直接或间接阻塞 A
- **THEN** 系统拒绝整个关系变更并保留既有关系与 Issue 状态

### Requirement: 并发修改与可恢复失败
系统 SHALL 为 Issue 变更提供修订号或等效冲突检测；基于过期修订的写入 MUST 被拒绝，单批变更 MUST 明确区分成功项与失败项，不得把部分成功报告为全部成功。

#### Scenario: 过期页面写入
- **WHEN** 两个页面先后读取同一 Issue，随后第二个页面用过期修订覆盖第一个页面的修改
- **THEN** 系统拒绝第二次写入并提示重新读取或对比，不静默丢失第一次修改

#### Scenario: 批量修改部分失败
- **WHEN** 批量状态修改中只有部分 Issue 满足目标状态约束
- **THEN** 系统返回每一项结果、保留合法项的修改并列出失败项及原因

### Requirement: 删除与取消的区别
系统 SHALL 将 `cancelled` 作为保留历史的工作终止状态；永久删除 MUST 需要明确确认，并在同一操作中取消关联的未完成 Run、移除关联通知与关系，失败后不得留下部分删除。

#### Scenario: 取消 Issue
- **WHEN** 用户把不再需要的 Issue 改为 `cancelled`
- **THEN** 系统保留描述、评论与 Run 历史，并停止后续自动启动

#### Scenario: 确认永久删除
- **WHEN** 本地 owner 确认删除一个仍有运行中 Run 的 Issue
- **THEN** 系统先请求停止关联 Run，再原子删除记录；停止或删除未完成时展示真实状态，不报告已完成
