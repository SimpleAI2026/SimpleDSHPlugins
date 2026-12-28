# Spec Delta

## Purpose

规范 Multica 不依附任务的直接对话在 Host 运行层的创建、幂等、权限审计、历史查询、串行调度、会话续跑、工作目录连续性与结算隔离行为，使多轮 Agent 对话可持久化、可恢复且不污染任务评论、任务状态与收件箱。

## ADDED Requirements

### Requirement: 无 Issue 对话运行创建与归属校验
系统 SHALL 提供 UI 可调用的 `chat.send` action（要求 `workspaceId`），输入 MUST 严格校验 `{ agentId, conversationId, text, authorized?, inPlaceAuthorized? }`：`agentId` 与 `conversationId` 为合法 UUID，`text` 去除首尾空白后长度 1–65536，`authorized`/`inPlaceAuthorized` 为可选布尔值，未知字段拒绝。每次受理成功的对话 MUST 在既有 `runs` 表创建一条绑定真实智能体与其运行时的运行：`issue_id` 为 `NULL`、`trigger_type` 为 `'chat'`、`trigger_id` 为 `conversationId`、`prompt` 为用户原文、`squad_id` 为 `NULL`、`retry_of` 为 `NULL`（普通对话轮）。MUST NOT 创建隐式智能体，也 MUST NOT 新建数据库表或迁移。

#### Scenario: 合法发送落库为无 Issue 对话运行
- **WHEN** 以当前工作区内未归档且绑定运行时的智能体 id、一个新 `conversationId` 与非空文本调用 `chat.send`
- **THEN** 返回 `status: 'queued'`、`runId`、`conversationId` 与 `run` 视图，且数据库对应行 `issue_id` 为 NULL、`trigger_type` 为 `'chat'`、`trigger_id` 等于该 `conversationId`、`prompt` 等于原文

#### Scenario: 非法入参被严格拒绝且不产生运行
- **WHEN** 调用 `chat.send` 时 `text` 为纯空白、超过 65536 字符、`agentId` 非 UUID 或 payload 含未声明字段
- **THEN** 返回 HTTP 400 `invalid_payload` 错误，且 `runs` 表不新增任何行

#### Scenario: 跨工作区或不存在或已归档智能体不入队
- **WHEN** 对不属于当前工作区的智能体 id、不存在的智能体 id 或已归档智能体调用 `chat.send`
- **THEN** 返回 `status: 'blocked'`、`reason: 'agent_unavailable'`，且不创建任何运行、不写成功授权审计或 blocked 审计

#### Scenario: 未绑定运行时或无工作目录分别阻塞
- **WHEN** 智能体 `runtime_id` 为空，或无法解析出有效工作目录（无项目目录、智能体目录与默认目录均为空）
- **THEN** 分别返回 `status: 'blocked'` 且 `reason` 为 `'runtime_unavailable'` 或 `'local_directory_required'`，不创建运行

### Requirement: 会话 ID 绑定首轮对话目标
同一工作区的 `conversationId` 首轮受理后 MUST 绑定该轮的 `agentId` 与 `runtimeId`；后续同 `conversationId` 请求的目标不一致时 MUST 返回 `blocked/conversation_target_mismatch`，且不得创建运行或占用幂等键，也不得复用原会话的 session 与 worktree。

#### Scenario: 会话 ID 不得跨目标复用
- **WHEN** 会话 C 首轮已按 Agent A/Runtime R1 受理，随后以相同 `conversationId=C` 和另一 `agentId` 或另一 `runtimeId` 调用 `chat.send`
- **THEN** 返回 `status: 'blocked'`、`reason: 'conversation_target_mismatch'`，不创建 Run、不占幂等键，也不复用 C 的 session 或 worktree

### Requirement: 对话发送幂等与权限预检顺序
`chat.send` MUST 在幂等写入前完成智能体、会话目标、工作目录与权限预检，阻塞返回 `{ status: 'blocked', reason }` 且不占 `(workspaceId, requestId, 'chat.send')` 幂等键。`agent_unavailable` 不写审计，其余预检 reason MUST 写 `run.authorization_blocked`（`outcome: 'blocked'`）审计；仅建 Run 分支进幂等事务并写授权审计与 `run.queued`。`in_place` 且 `allowInPlace=false` 时 `chat.send`/`run.dispatch` MUST 返回 `in_place_disabled`（与是否带 `inPlaceAuthorized` 无关），`in_place_confirmation_required` 仅用于 `allowInPlace=true` 未确认场景；`run.retry` 此时 MUST 以 `in_place_disabled` 拒绝。

#### Scenario: 首次权限阻塞后同 requestId 确认重发成功
- **WHEN** 宿主 `allowInPlace` 为 `true`，对 `in_place` 智能体首次不带 `inPlaceAuthorized` 以 `requestId=R` 调用 `chat.send` 得到 blocked，随后以同一 `requestId=R` 加 `inPlaceAuthorized: true` 再次调用
- **THEN** 第一次返回 `in_place_confirmation_required` 且留有 blocked 审计与 0 条新 Run；第二次成功返回 `status: 'queued'` 且只创建 1 条 Run

#### Scenario: 全局禁用原目录时直接返回 in_place_disabled
- **WHEN** 宿主 `allowInPlace` 为 `false`，对 `in_place` 智能体分别不带 `inPlaceAuthorized` 与携带 `inPlaceAuthorized: true` 调用 `chat.send`
- **THEN** 两次均返回 `{ status: 'blocked', reason: 'in_place_disabled' }`、留有 `reason='in_place_disabled'` 的 blocked 审计、0 条新 Run 且不占用幂等键；对同一状态下 `in_place` 已完成运行以 `inPlaceAuthorized: true` 调用 `run.retry` 也返回 `in_place_disabled` 错误码

#### Scenario: 重复提交同一已受理请求不重复建运行
- **WHEN** 同一 `workspaceId` 下以相同 `requestId` 与相同合法参数连续或并发调用 `chat.send` 两次
- **THEN** 两次返回相同的 `runId`，数据库中该会话只新增 1 条 Run

#### Scenario: 授权审计记录本轮范围
- **WHEN** `in_place` 或需授权的自主智能体携带确认标志成功入队
- **THEN** `agent_audit` 中存在该新 `run_id` 的 `run.authorized` 记录，`details_json` 中 `inPlace`/`autonomy` 与实际确认范围一致，使启动阶段不再重复弹确认

### Requirement: 对话历史与最近会话查询契约
系统 SHALL 提供 `chat.history` 与 `chat.threads`（均要求 `workspaceId`）：`chat.history` 接收 `{ conversationId, runLimit? }`（`runLimit` 整数 1–100，默认 50），返回该工作区内该 `conversationId` 下按 `(createdAt, id)` 升序的最近 `runLimit` 轮运行列表及每轮有界事件列表（含未返回事件的截断计数标记）；`chat.threads` 接收 `{ agentId?, runtimeId?, limit? }`（`limit` 1–50，默认 20），按最近活跃时间倒序返回该工作区内 `trigger_type='chat'` 会话的聚合摘要（含 `conversationId`、`agentId`、`runtimeId`、可读标题摘要、`createdAt`、`updatedAt`、`runCount`、`lastStatus`）。查询不到或属于其他工作区时 MUST 返回空列表而非抛错或泄露数据。

#### Scenario: 新 conversationId 查询历史返回空
- **WHEN** 对一个尚未产生任何运行的合法 UUID `conversationId` 调用 `chat.history`
- **THEN** 返回 200 且 `runs` 为空数组，不返回 404 错误

#### Scenario: 跨工作区历史不可见
- **WHEN** 在工作区 W2 的上下文中查询已在工作区 W1 产生过运行的 `conversationId` 或过滤 W1 的 `agentId`
- **THEN** `chat.history` 返回空 `runs` 且不含 W1 的事件，`chat.threads` 结果不包含 W1 的会话

#### Scenario: 最近会话聚合与过滤正确
- **WHEN** 智能体 A 在会话 C1 有 2 轮（最新一轮 failed）、在 C2 有 1 轮且 C2 最近更新，调用 `chat.threads({ agentId: A.id })`
- **THEN** 返回结果仅含 C1、C2（不含同智能体的非 chat 运行），C2 排在 C1 前，C1 的 `runCount` 为 2、`lastStatus` 为 `'failed'`、标题摘要来自首条用户消息

### Requirement: 无 Issue 运行结算隔离任务副作用
`RunService` 运行结算对 `issue_id` 为 NULL 的运行 MUST NOT 写入任务评论、写入任务活动记录或迁移任务状态，MUST NOT 发送任务失败收件箱通知；`fresh-fallback` 连续性事件也不得写入任务活动。上述守卫以 `issueId` 是否为空为准：当 `issueId` 非空时，既有完成写评论并转 `in_review`、失败通知与转 `todo`、取消转 `todo`、启动转 `in_progress` 的行为 MUST 保持完全不变。`completed` 但最终输出为空白的既有失败转换规则对所有运行继续生效。

#### Scenario: 对话成功完成不报错且不写评论
- **WHEN** 一条 `triggerType` 为 `'chat'`、`issueId` 为 null 的运行以非空 `output` 进入完成结算
- **THEN** 结算事务成功提交且运行状态变为 `completed`、`output` 落库，`comments`/`issue_activities` 无新增记录，无未捕获的 `issue_not_found` 异常

#### Scenario: 对话失败与取消不触碰收件箱和任务
- **WHEN** 无 Issue 对话运行分别以 `failed`（不可重试）和 `cancelled` 结算
- **THEN** 运行状态正确落为 `failed`/`cancelled`，Inbox 不新增失败通知项，数据库不存在关联 `issue_id` 的变更

#### Scenario: 有 Issue 运行结算行为不回归
- **WHEN** 既有绑定 Issue 的运行分别完成、失败、取消与启动
- **THEN** 仍按原契约写入 Agent 评论、发送应有通知并迁移任务状态，相关既有 Host 测试全部通过

### Requirement: 会话内先进先出串行调度与禁自动重试
对 `triggerType === 'chat'` 且 `triggerId` 非空的运行，调度认领 MUST 满足：同一 `(workspaceId, triggerId)` 会话同时最多只有 1 个 `dispatched` 或 `running` 运行；存在同会话更早 `(createdAt, id)` 的 `queued` 运行时候选 MUST 跳过；存在同会话 `process_cleanup_confirmed=0` 的历史运行且经 `ProcessInspector` 检查未确认 `dead` 时候选 MUST 保持 `queued`（仅 `dead` 可把该历史行标记为已确认清理后继续），防止清理未确认进程与新轮并发写同一 worktree。不同会话之间仍可并发且继续受全局、运行时与智能体并发上限约束。`chat` 运行 MUST NOT 触发 `finalize` 内的自动重试（即使失败被标记为 retryable/automaticRetry），也不因自动重试插入子运行。

#### Scenario: 同会话多轮排队严格串行
- **WHEN** 同一会话在上一轮仍 running 时连续入队第 2、3 轮，并推进多轮调度 tick
- **THEN** 任一时刻该会话最多 1 个运行处于 `dispatched/running`，第 2 轮在第 1 轮终态后才被认领，第 3 轮在第 2 轮终态后才被认领

#### Scenario: 不同会话可并发
- **WHEN** 两个不同 `conversationId` 各有一条已入队 chat 运行且全局/运行时/智能体并发额度充足
- **THEN** 两条运行均可被认领执行，不因共享同一 `agentId` 或 `runtimeId` 被会话锁互相阻塞（仅受既有 `max_concurrent_tasks` 限制）

#### Scenario: 可重试失败不触发自动子运行
- **WHEN** `chat` 运行以 `retryable: true`、`automaticRetry: true` 的失败原因结算
- **THEN** 该运行终态为 `failed`，不自动插入 `retry_of` 指向它的新运行；用户点击重新发送时通过新的 `chat.send` 按队尾顺序入队

#### Scenario: 清理未确认期间不执行下一轮
- **WHEN** 第 1 轮取消后落为 `failed` 且 `process_cleanup_confirmed=0`，进程检查为 alive/unknown，第 2 轮已 queued
- **THEN** 第 2 轮保持 `queued` 且不与第 1 轮共享目录并发执行；仅当进程检查为 `dead` 并更新历史清理标记后才可认领第 2 轮

### Requirement: 会话续跑标识在调度认领时解析
`chat` 运行入队时 `provider_session_id` 必须为 NULL、`continuity` 为 `'new'`。调度器在事务内将某 `chat` 运行置为 `dispatched` 时，MUST 查询同 `(workspaceId, triggerId)` 会话中最近一条 `provider_session_id` 非空的已完成或已结束运行：仅当其绑定的运行时 `capabilities_json` 中 `resume` 能力为 `true` 时，才在认领 UPDATE 中一并写入该 `provider_session_id` 与 `continuity='resumed'`；否则写入 `provider_session_id=NULL`、`continuity='new'`。该规则同样保证前一轮在运行中才产生 session id 时，后入队的下一轮也能正确续跑。

#### Scenario: 前轮运行中入队的后轮仍能续跑
- **WHEN** 第 1 轮仍在 running 且尚未回填 session id 时第 2 轮已入队，随后第 1 轮完成并写入 `provider_session_id='S1'`，之后调度器认领第 2 轮
- **THEN** 第 2 轮被认领后的 `providerSessionId` 为 `'S1'` 且 `continuity` 为 `'resumed'`，provider 执行收到 `sessionId='S1'`

#### Scenario: 运行时不支持续跑时降级为新会话标识
- **WHEN** 会话上一轮已有 `provider_session_id` 但当前运行时 `capabilities_json.resume` 为 false
- **THEN** 下一轮认领后 `providerSessionId` 为 null、`continuity` 为 `'new'`

### Requirement: 同会话工作树跨轮复用与未提交修改保留
`worktree` 模式的无 Issue `chat` 运行准备工作目录时：若同 `(workspaceId, triggerId)` 会话尚无任何 `run_workdirs` 记录，SHALL 按既有流程基于原根目录创建 Git worktree 并登记 `run_workdirs`；若已存在首个 `run_workdirs` 记录，后续轮 MUST 复用该记录的 `actual_path` 作为工作目录、`original_path` 作为原目录，不再执行 `git worktree add`，并为当前轮单独写入一条 `run_workdirs` 记录。复用前 MUST 对 `actual_path` 做 `realpath` 并重新校验其位于插件 `stateDir/worktrees` 内且仍是有效目录，不得因提前 return 绕过边界检查。复用目标目录在文件系统中已不存在时，该轮 MUST 失败并标记 `conversation_workdir_missing`，MUST NOT 静默新建空工作树导致上下文目录漂移。

#### Scenario: 第二轮保留第一轮未提交修改与相同 cwd
- **WHEN** 第 1 轮在 worktree 中新建了未提交文件并完成后，第 2 轮在同一 `conversationId` 被认领执行
- **THEN** 第 2 轮 provider 执行的工作目录 `cwd` 与第 1 轮的 `actualPath` 完全相同，且能读取到第 1 轮留下的未提交文件，未执行新的 `git worktree add`

#### Scenario: 每轮均有独立工作目录登记与 diff 记录
- **WHEN** 同一会话连续完成两轮 worktree 对话
- **THEN** 两轮各自的 `run_id` 在 `run_workdirs` 中都有对应行，`original_path` 一致且 `actual_path` 指向同一目录

#### Scenario: 会话工作树被外部删除后明确失败
- **WHEN** 首轮 worktree 的 `actual_path` 已被外部删除，后续轮进入工作目录准备
- **THEN** 不执行 `git worktree add`，该轮以失败终态结束且错误信息可关联到 `conversation_workdir_missing`（界面显示对应本地化说明）

#### Scenario: 复用路径不得经符号链接逃逸 managed 根目录
- **WHEN** 首轮 `run_workdirs.actual_path` 已被替换为指向 `stateDir/worktrees` 之外目录的符号链接
- **THEN** 后续轮以 `unsafe_workdir` 失败且不启动 provider，不复用外部目录

#### Scenario: 原目录模式仍受锁与确认约束
- **WHEN** `workdirMode` 为 `in_place` 的 `chat` 运行进入工作目录准备
- **THEN** 沿用原目录路径与 `inPlaceOwners` 占用锁机制，不创建 worktree

### Requirement: 直接对话不启用任务桥接且不改模型工具面
`AgentSupervisor` 对 `triggerType === 'chat'` 的运行 MUST NOT 启动任务 Bridge 服务，也 MUST NOT 向子进程环境注入 `DSH_MULTICA_BRIDGE_SOCKET` 或 `DSH_MULTICA_BRIDGE_TOKEN`；非 chat 运行（尤其有 Issue 的运行）Bridge 注入行为 MUST 保持不变。Bridge 服务自身对无 Issue 运行的拒绝守卫保持不变。`registerMulticaTools` 暴露给 DSH 模型的工具名称、参数 schema 与 action 枚举 MUST 保持不变；`chat.send`/`chat.history`/`chat.threads` 仅作为 Host HTTP action 提供给插件 UI。

#### Scenario: 对话子进程无 Bridge 环境变量
- **WHEN** 在启用 Bridge 选项的 Host 中执行一条 `triggerType='chat'` 运行
- **THEN** `bridge.start` 未被调用，子进程 `env` 不含 `DSH_MULTICA_BRIDGE_SOCKET` 与 `DSH_MULTICA_BRIDGE_TOKEN`，而 `loadSecrets` 注入的密钥仍在日志脱敏列表中

#### Scenario: 有 Issue 运行 Bridge 行为不变
- **WHEN** 执行一条 `issueId` 非空且非 chat 触发的运行
- **THEN** Bridge 正常启动并注入 `DSH_MULTICA_BRIDGE_SOCKET`、`DSH_MULTICA_BRIDGE_TOKEN` 与 `DSH_MULTICA_ISSUE_ID`

#### Scenario: 模型工具枚举不含 chat action
- **WHEN** 检查 `registerMulticaTools` 注册的工具定义与请求 action 分发表
- **THEN** 模型工具 schema 的 action 枚举与变更前完全一致，模型工具无法直接调用 `chat.send`

### Requirement: 对话取消与前端事件刷新复用
取消 `chat` 运行 MUST 复用既有 `run.cancel` action：取消 `queued` 运行应立即转为 `cancelled` 终态；取消 `dispatched/running` 运行应走既有进程中断与清理确认流程。当前活跃轮被取消后，若同会话仍有后续 `queued` 轮且未被用户取消，调度器 SHALL 按 FIFO 规则继续认领后续轮（并在认领时按最新可用 session 解析续跑）。插件 UI MUST 复用 Shell 已有的全局事件订阅来刷新对话历史与会话列表缓存，MUST NOT 为每个对话面板或每条消息运行再创建独立的 `events.pull` 轮询循环。

#### Scenario: 取消排队轮立即生效
- **WHEN** 对一条 `queued` 状态的 chat 运行调用 `run.cancel`
- **THEN** 该运行状态变为 `cancelled`，后续调度 tick 不再认领它，也不产生任何模型输出事件

#### Scenario: 取消当前轮后同会话后续轮按序继续
- **WHEN** 同一会话第 1 轮 running、第 2 轮 queued，用户取消第 1 轮
- **THEN** 第 1 轮进入 `cancelled` 后不写任何任务评论/通知，第 2 轮随后可被正常认领且不会与第 1 轮进程并发写同一工作目录

#### Scenario: 打开多个对话视图不新增独立轮询器
- **WHEN** 同时打开智能体内嵌对话与对话 Modal，并统计 Host 客户端的 `events.pull` 调用循环
- **THEN** 只有 Shell 级全局事件订阅在轮询，对话面板自身不启动新的 `events.pull` 定时循环，新 Run 事件通过 `run.*` 事件使以 `runs` 为根的查询键失效而自动刷新
