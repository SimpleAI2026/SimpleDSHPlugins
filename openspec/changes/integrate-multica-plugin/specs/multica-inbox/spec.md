# Spec Delta

## Purpose

把分派、提及、讨论、状态变化与智能体失败转化为可处理的个人工作队列，使用户只关注需要决策或复核的变化，并能随时回溯完整 Issue 上下文。

## ADDED Requirements

### Requirement: 通知事件与自动订阅
系统 SHALL 为负责人变化、直接提及、订阅 Issue 的评论/关键属性变化、阻塞解除和 Run 失败生成本地成员通知；创建者、负责人、评论者及被提及者 SHALL 按事件自动订阅，用户自己的行为 MUST NOT 通知自己。

#### Scenario: 他人评论订阅 Issue
- **WHEN** Agent 在本地成员订阅的 Issue 上发表最终结果评论
- **THEN** 系统为该成员生成一条关联到评论的未读通知，作者显示为该 Agent

#### Scenario: 自己发表评论
- **WHEN** 本地成员在自己订阅的 Issue 上发表评论
- **THEN** 系统保存评论与活动记录，但不给该成员新增未读通知

#### Scenario: Run 最终失败
- **WHEN** 订阅 Issue 的 Agent Run 在无后续重试等待时进入 `failed`
- **THEN** 系统生成高优先级失败通知并关联到该 Run 和 Issue

### Requirement: 按 Issue 聚合与未读计数
系统 SHALL 在默认 Inbox 中按 Issue 聚合成一行，行内展示最新通知、未读点、Issue 状态和最近更新时间；未读计数 SHALL 按实际未读通知计算，打开或刷新列表本身 MUST NOT 自动全部已读。

#### Scenario: 同一 Issue 连续更新
- **WHEN** 同一 Issue 在已有未读评论后又发生负责人变化
- **THEN** 默认列表仍只有一行，最新摘要变为负责人变化，历史通知仍可在详情中追溯

#### Scenario: 仅刷新列表
- **WHEN** 用户切换过滤器或重新拉取 Inbox 列表
- **THEN** 未读状态和角标保持不变

### Requirement: Inbox、Snoozed 与 Archived 视图
系统 SHALL 提供 Inbox、Snoozed、Archived 三个视图，支持按通知类型、时间、作者、Issue 状态和优先级过滤；归档记录 SHALL 可搜索、恢复并保留原阅读状态。

#### Scenario: 归档后恢复
- **WHEN** 用户归档一条未读通知，随后在 Archived 中执行 Move back to Inbox
- **THEN** 通知恢复到 Inbox 且仍为未读，不修改关联 Issue 的状态

#### Scenario: 筛选整个归档
- **WHEN** 用户在 Archived 中按 Run 失败过滤并分页加载
- **THEN** 所有返回记录满足过滤条件，筛选不局限于已加载页

### Requirement: 阅读状态与逐条处理
系统 SHALL 支持打开通知、标记已读/未读、归档、恢复和取消订阅并归档；打开通知 SHALL 定位到对应 Issue 与评论，标记已读后该行 SHALL 保留在当前列表直到用户离开或过滤条件要求移除。

#### Scenario: 打开并定位评论
- **WHEN** 用户点击一条新评论通知
- **THEN** 系统打开分栏详情并定位到目标评论，将该通知标为已读，Issue 本身不被归档

#### Scenario: 处理后打开下一条
- **WHEN** 用户在详情顶部归档当前通知且当前过滤后仍有后续通知
- **THEN** 系统保留当前列表上下文并打开下一条；没有后续项时展示清空状态

#### Scenario: 取消订阅并归档
- **WHEN** 用户对非本人负责的 Issue 执行 Unsubscribe & archive
- **THEN** 系统同时结束普通订阅并归档现有通知，之后的直接提及仍可送达

### Requirement: Snooze 与到期恢复
系统 SHALL 支持按未来时间暂缓整个 Issue 的通知；Snooze 期间的新活动 SHALL 累积但不计入未读角标，到期后 SHALL 恢复到 Inbox 顶部并显示期间更新数量。

#### Scenario: 到期自动恢复
- **WHEN** 当前时间达到某 Issue 的 Snooze 截止时间且宿主正在运行
- **THEN** 系统将该 Issue 恢复为未读 Inbox 行，并显示 Snooze 期间累计更新数

#### Scenario: 宿主停机后补恢复
- **WHEN** 插件在 Snooze 截止时间之后才重新启动
- **THEN** 系统在下一次加载时恢复所有已过期项，不要求用户重新设置

#### Scenario: 重要事件提前唤醒
- **WHEN** Snooze 中的 Issue 出现对本地成员的直接提及、直接分派或未恢复 Run 失败
- **THEN** 系统提前结束 Snooze 并生成未读通知

### Requirement: 批量操作与撤销
系统 SHALL 提供全部已读、归档全部已读、归档已完成和归档全部；破坏性批量归档 MUST 有确认，可逆归档与 Snooze SHALL 提供限时撤销。

#### Scenario: 归档全部已读
- **WHEN** 用户确认 Archive all read
- **THEN** 系统只归档当前工作区中最新通知已读的活跃 Issue，跳过 Snoozed 项并报告实际处理数量

#### Scenario: 撤销批量归档
- **WHEN** 用户在撤销期限内执行 Undo
- **THEN** 系统恢复该批次的归档前状态，但不回滚用户随后对 Issue 做的独立状态修改

### Requirement: 通知偏好与失败可见性
系统 SHALL 允许本地成员分别开关评论、提及、分派、状态变化、关键属性变化和 Agent 失败通知；状态变化 SHALL 默认关闭，提及与未恢复 Run 失败 SHALL 默认开启，关闭期间不补发历史通知。

#### Scenario: 关闭普通评论
- **WHEN** 用户关闭 Comments 偏好后收到普通订阅评论
- **THEN** 系统仍保存评论与活动时间线，但不生成该普通评论通知

#### Scenario: 直接提及不受普通评论开关影响
- **WHEN** Comments 已关闭而 Mentions 已开启时用户被直接提及
- **THEN** 系统生成提及通知并准确标识通知类型

### Requirement: Inbox 与 Run 的权限边界
Inbox SHALL 属于本地人类成员，Agent MUST NOT 获得独立 Inbox；代表用户处理 Issue 的 Agent SHALL 只能通过明确的 Run 关联读取或修改该用户的通知，且所有此类变更 SHALL 记录 Agent、Run 和所代表用户。

#### Scenario: 无来源 Agent 读取通知
- **WHEN** 一个没有可验证本地用户触发来源的 Agent 请求 Inbox 列表或未读数
- **THEN** 系统拒绝请求且不返回任何工作区通知内容

#### Scenario: Agent 标记已读审计
- **WHEN** 具备明确用户来源的 Agent 在关联 Issue 上标记通知已读
- **THEN** 系统记录实际变更数以及 Agent、Run、用户和通知标识，不提供删除通知能力
