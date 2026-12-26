# Spec Delta

## Purpose

让任务创建与手动分派形成可观察、可恢复的执行闭环，使用户能够区分工作流状态、Run 受理状态和实际进程状态，并在未执行时获得真实原因。

## ADDED Requirements

### Requirement: 创建分派结果透明化
系统 SHALL 将创建或分派返回的 queued、coalesced、blocked、unavailable 等结果转化为明确界面状态；存在 runId 时 SHALL 提供打开对应 Run 的入口，未创建 Run 时 SHALL 展示具体原因。

#### Scenario: 自动分派已排队
- **WHEN** 新建任务返回 `queued` 和 runId
- **THEN** 页面显示已排队而非已完成，并可打开该 Run 的执行记录

#### Scenario: 自动分派被阻止
- **WHEN** 因终态、blocker、权限、工作目录或 dispatcher 不可用而未创建 Run
- **THEN** 页面保留新建任务并显示对应原因与可执行的修复路径，不显示笼统成功或虚假运行状态

### Requirement: 最新 Run 摘要投影
每个任务列表项 SHALL 投影按创建顺序确定的最新 Run 标识、状态及更新时间；没有 Run 时 SHALL 显示“从未运行”，Run 状态 MUST NOT 与任务工作流状态混为同一字段。

#### Scenario: 多次运行
- **WHEN** 一个任务已有完成 Run 和随后创建的 queued Run
- **THEN** 列表显示后创建的 queued Run，并可打开其详情，历史 Run 仍可在执行记录中查看

#### Scenario: Run 状态实时变化
- **WHEN** 最新 Run 从 queued 经 dispatched 进入 running 或终态
- **THEN** 列表通过事件刷新显示对应状态，无需重新创建任务或手动重启页面

### Requirement: 手动分派与执行入口
任务详情 SHALL 为 Agent/Squad 负责人提供手动执行入口，并以当前任务标题和描述构造 prompt；未分配或人类负责人 SHALL 提供分派引导，不满足启动条件时 MUST NOT 创建 Run。

#### Scenario: 手动执行合法任务
- **WHEN** 用户对分配给在线 Agent、无 blocker 且非终态的任务点击立即执行
- **THEN** 系统创建带当前任务完整标题与描述的 queued Run，并显示其执行入口

#### Scenario: 未分配或人类负责人
- **WHEN** 用户对未分配或分配给本地成员的任务查看执行区
- **THEN** 系统提供选择 Agent/Squad 的分派引导，不启动 CLI 也不伪造 queued Run

#### Scenario: 阻塞或终态
- **WHEN** 任务有未完成 blocker 或处于 done、cancelled
- **THEN** 手动执行入口显示具体不可启动原因，点击不会创建 Run

### Requirement: 活跃 Run 去重与结果打开
重复分派 SHALL 遵循同一任务、同一实际执行 Agent 的活跃 Run 去重；返回 coalesced 时系统 SHALL 打开或提供既有 Run，而不是新增并行执行。

#### Scenario: 重复点击执行
- **WHEN** 用户在一个 Agent 已有 queued、dispatched 或 running Run 的任务上重复执行
- **THEN** 系统返回 coalesced 和既有 runId，界面展示该 Run，活跃 Run 数量不增加

#### Scenario: Squad 重复分派
- **WHEN** Squad 的固定 leader 已有活跃 Run 时再次分派该 Squad
- **THEN** 系统按 leader 去重并保留 Squad 负责人关联，不改派其他成员制造额外 Run

### Requirement: 创建到进程运行的端到端连续性
对满足条件的 Agent/Squad 新建任务，系统 SHALL 在事务提交后由现有调度器受理 queued Run，并在 Runtime 可用时进入 dispatched/running；页面刷新或 Host 重启 MUST NOT 被当作执行前提。

#### Scenario: 新建后自动运行
- **WHEN** 用户新建一个符合自动启动条件且 Runtime 在线的任务
- **THEN** 系统无需 reload 即完成 queued 到 dispatched/running 的状态推进，任务进入 `in_progress` 的时机继续遵循既有规则

#### Scenario: Runtime 暂时离线
- **WHEN** 新建任务已排队但绑定 Runtime 离线
- **THEN** 页面显示 queued 及等待 Runtime 的真实状态，Run 保留且不转投其他 Provider，恢复在线后由调度器继续受理
