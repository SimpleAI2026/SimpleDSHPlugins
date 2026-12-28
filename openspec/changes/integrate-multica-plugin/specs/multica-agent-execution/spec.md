# Spec Delta

## Purpose

在 DSH 本机以统一、可恢复的 Run 模型驱动多种已安装编码 CLI，使用户能够并行分派任务、观察真实执行过程、审查结果并安全地停止或继续工作。

## ADDED Requirements

### Requirement: 受管 CLI 执行与既有登录复用
系统 SHALL 通过各 CLI 的非交互结构化协议启动受管子进程，并复用 CLI 自己已有的登录；MUST NOT 自动安装 CLI、读取认证文件内容、代理模型调用或宣称接管无法识别的既有进程。

#### Scenario: 已登录 Claude Code 启动
- **WHEN** 用户分派给绑定有效 `claude` Runtime 的 Agent
- **THEN** 系统用 stream-json 输入/输出启动非交互 Claude Run，不显示或上传 Claude 凭据

#### Scenario: Codex 建立线程
- **WHEN** 用户分派给绑定有效 `codex` Runtime 的 Agent
- **THEN** 系统通过 stdio app-server 建立或恢复线程并启动 turn，Run 记录返回的真实 thread 标识

#### Scenario: Antigravity 启动
- **WHEN** 用户分派给绑定有效 `agy` Runtime 的 Agent
- **THEN** 系统使用非交互 print/stream-json 模式执行并记录可识别的 conversation 标识，不尝试附加 TTY

#### Scenario: Kimi 建立 ACP 会话
- **WHEN** 用户分派给绑定有效 `kimi` Runtime 的 Agent
- **THEN** 系统通过 `kimi acp` 完成 initialize 和 session/new 或 session/resume，在当前 turn 流式归一消息、工具与用量，不将历史回放重复计入本次输出

#### Scenario: DeepSeek 建立 stdio 执行
- **WHEN** 用户分派给绑定有效 DeepSeek Runtime 的 Agent
- **THEN** 系统通过隔离 profile 的 stdio JSONL 发送带协议版本和请求 ID 的 execute，保存真实会话、模型、流式事件与终态，不连接当前 DSH 默认 profile

### Requirement: 持久 Run 状态机
系统 SHALL 为每次执行创建独立 Run，支持 `queued`、`dispatched`、`running`、`completed`、`failed`、`cancelled` 状态；终态 MUST 不可逆，状态变化 MUST 带时间和来源且重启后仍可查询。

#### Scenario: 正常完成
- **WHEN** CLI 返回有效最终结果并正常退出
- **THEN** Run 进入 `completed`，保存结果、耗时及可用用量，旧 Run 不被新执行覆盖

#### Scenario: 重复终态通知
- **WHEN** 进程退出与协议 result 同时尝试结算同一 Run
- **THEN** 系统只提交一次终态和一次结果评论，后续重复事件只记录诊断或忽略

#### Scenario: 非法状态迁移
- **WHEN** 已完成 Run 收到新的 running 事件
- **THEN** 系统拒绝状态回退并保留原终态、完成时间和既有转录

### Requirement: 多 Provider 并行与公平调度
系统 SHALL 允许 Antigravity、Claude Code、Codex、Kimi、DeepSeek Harness Run 同时执行，并提供全局、Runtime、Agent 并发上限和先进先出排队；单个 Provider 的阻塞或失败 MUST NOT 阻塞其他 Provider 的可用容量。

#### Scenario: 五类 CLI 同时执行
- **WHEN** 用户分别向五种在线 Runtime 各分派一个 Run 且并发额度充足
- **THEN** 五个 Run 都独立进入 running，各自流式事件写入对应 Run，不串行等待其他 Provider

#### Scenario: Agent 达到并发上限
- **WHEN** 某 Agent 的运行数达到其上限而其他 Agent 仍有额度
- **THEN** 该 Agent 新 Run 保持 queued，调度器继续执行其他合格 Run

#### Scenario: 同优先级排队
- **WHEN** 多个 Run 竞争同一空闲 Runtime 容量
- **THEN** 系统按持久创建顺序和显式优先级规则选择，重启不会改变既有队列顺序

### Requirement: 工作目录与并行写入隔离
系统 SHALL 为 Run 明确记录工作目录模式；Git 项目 SHALL 默认使用独立 worktree，原目录运行 MUST 由用户显式选择，或由“自动”策略在目录无法使用 worktree 时选中（见 `add-multica-auto-workdir-mode`），且每次执行 MUST 经确认；同一原目录的写任务 MUST 串行或经用户确认并行。

#### Scenario: 默认 Git worktree
- **WHEN** 用户在 Git 项目中分派两个不同 Issue 给不同 Agent
- **THEN** 系统为它们分配独立工作目录和分支标识，记录基线 commit，不自动合并或推送

#### Scenario: 原目录显式运行
- **WHEN** 用户明确选择 in-place 模式并确认权限范围
- **THEN** 系统使用所选真实目录、记录路径与风险确认，并在另一个同目录写 Run 未结束时排队

#### Scenario: 非 Git 目录
- **WHEN** 目标目录不是可用 Git 工作树且本次执行未取得原目录写入确认
- **THEN** 系统在工作开始前拒绝执行并给出可选择的安全处理方式，不静默复制到未知目录

### Requirement: 权限模式与高风险启动确认
系统 SHALL 显示每个 Runtime 的权限模式；启用绕过 CLI 审批的自主写入 MUST 需要用户显式授权，in-place 自主写入 MUST 每次另行确认，且授权状态 SHALL 进入 Run 审计记录。

#### Scenario: 隔离目录自主运行
- **WHEN** 用户在独立 worktree 中启用自主写入并启动 Run
- **THEN** Run 记录权限模式、目录和用户授权时间，界面持续显示该模式

#### Scenario: 未授权原目录自主运行
- **WHEN** Agent 请求以绕过审批模式直接写入用户原目录
- **THEN** 系统在启动前等待明确确认，拒绝或超时不会启动子进程

### Requirement: 模型与推理选择在执行前生效
系统 SHALL 在发送首个 prompt 前应用 Run 快照中的模型和可用推理等级；选择不被接受时 MUST 使启动失败并显示真实原因，MUST NOT 静默回退到另一模型仍报告按选择执行。

#### Scenario: Kimi 应用所选模型
- **WHEN** Run 指定 Kimi 模型且 ACP 会话已建立
- **THEN** 系统在 prompt 前调用对应会话模型选择，拒绝或无法确认时不发送 prompt，并保留可诊断事件

#### Scenario: DeepSeek 应用完整模型与推理等级
- **WHEN** Run 指定 `provider/model` 和受支持的推理等级
- **THEN** execute 携带同一路由、模型 ID 与等级，运行事实和用量按 Runtime 返回的实际模型归属

#### Scenario: 跟随 Runtime 默认
- **WHEN** Agent 未设置模型或推理等级
- **THEN** 系统省略对应覆盖并使用 Runtime 默认配置，界面不伪造一个具体模型名称或等级

#### Scenario: 模型在执行前失效
- **WHEN** 保存的模型在启动时已被目录移除或 Runtime 明确拒绝
- **THEN** Run 启动失败并提示重新选择，不消耗一次假装按原模型完成的执行

### Requirement: 统一流式事件与执行转录
系统 SHALL 把不同 CLI 的消息、思考摘要、工具调用、工具结果、错误和用量归一为有序 RunEvent；原始事件 SHALL 有界保留，单行/单事件 MUST 有大小限制，未知事件 SHALL 可诊断且不得中断后续合法事件。

#### Scenario: 工具调用归一
- **WHEN** 五种 CLI 分别产生一次命令工具调用和结果
- **THEN** UI 以相同的事件结构展示工具名、输入、输出、耗时和状态，同时保留 Provider 原始类型供排查

#### Scenario: 半行与未知事件
- **WHEN** CLI 输出被拆成多个 chunk 或出现一个无法识别的 JSON 事件
- **THEN** 系统只解析完整行、保留未知事件的脱敏有界副本，并继续处理后续合法事件

#### Scenario: 大量输出
- **WHEN** 工具输出超过单事件或保留预算
- **THEN** 系统截断展示并明确标记缺失长度，完整 Run 状态和其他事件仍可读取

### Requirement: Issue 结果回写与人工复核
系统 SHALL 将 Agent 最终结果写回触发它的 Issue 评论，并在适用时把仍处于 `in_progress` 的 Issue 移到 `in_review`；Run `completed` MUST NOT 单独意味着 Issue `done`，系统 MUST NOT 自动合并或推送代码。

#### Scenario: 成功交付
- **WHEN** Run 正常完成且 Issue 没有其他活跃 Run
- **THEN** 系统写入带来源 Run 的 Agent 评论，将符合条件的 Issue 置为 `in_review` 并通知订阅者

#### Scenario: 最终结果为空
- **WHEN** CLI 正常退出但没有可确认的最终答复
- **THEN** 系统标记结果为空或不可解析并提供转录，不伪造成功摘要或把 Issue 标为完成

#### Scenario: 最终失败回退
- **WHEN** Issue 唯一活跃 Run 最终失败且没有等待中的自动重试
- **THEN** 系统保留失败评论/事件，将符合默认流程的 `in_progress` Issue 回退到 `todo` 并发送失败通知

### Requirement: 会话续跑与可见的连续性降级
系统 SHALL 按 Issue、Agent、Runtime 和会话标识尝试续跑；续跑被拒绝时可以新建会话重试，但 MUST 在 Run 和 Issue 活动中明确标记新会话及原因，MUST NOT 静默声称保留完整上下文。

#### Scenario: 同 Issue 后续执行
- **WHEN** 原 Agent 和 Runtime 仍有可用会话且用户追加要求
- **THEN** 新 Run 复用已保存会话标识并关联旧 Run，历史 Run 记录不变

#### Scenario: 会话已失效
- **WHEN** CLI 明确拒绝恢复目标会话
- **THEN** 系统按策略启动新会话、重新提供 Issue 基线上下文，并显示 continuity fallback 标记

### Requirement: 取消与进程树清理
系统 SHALL 允许取消 queued、dispatched 和 running Run；queued 取消 MUST 防止之后启动，running 取消 SHALL 先发送 Provider 支持的停止请求，再在有限宽限期后清理整个受管进程树。

#### Scenario: 取消排队 Run
- **WHEN** 用户取消尚未被调度的 Run
- **THEN** 它立即进入 `cancelled`，后续容量释放不会再次启动它

#### Scenario: 取消运行中 Codex
- **WHEN** 用户停止一个 Codex running Run
- **THEN** 系统请求中断当前 turn，等待有界确认后清理仍存活的受管子进程，并记录实际停止结果

#### Scenario: 取消运行中 Kimi 或 DeepSeek
- **WHEN** 用户停止一个 Kimi ACP 或 DeepSeek stdio running Run
- **THEN** 系统发送对应当前会话/请求的取消帧，等待有界终态后清理仍存活的受管进程树，不把仅关闭 stdin 当作已取消

#### Scenario: HTTP 客户端断开
- **WHEN** 打开转录的浏览器页面关闭或请求被取消
- **THEN** 仅停止该观察流，后台 Run 和子进程继续执行

### Requirement: 重试策略与人工重试
系统 SHALL 支持从失败或取消的 Run 创建新的关联 Run；自动重试 MUST 仅用于明确的瞬时基础设施错误并受次数上限约束，认证、配额、配置和模型错误 MUST 等待人工处理。

#### Scenario: 可重试网络中断
- **WHEN** Run 在可确认的 Provider 网络错误中失败且仍有重试额度
- **THEN** 系统创建带 attempt 序号的关联 Run 并保留原失败记录

#### Scenario: 认证失败
- **WHEN** CLI 返回认证或权限拒绝
- **THEN** 系统将 Run 标为失败并显示修复方向，不自动反复启动消耗配额的进程

#### Scenario: 手动 fresh 重试
- **WHEN** 用户对失败 Run 选择 fresh retry
- **THEN** 系统创建新会话的新 Run，同时尽可能保留原工作目录和原始触发上下文，并明确标识 fresh

### Requirement: Host 重启恢复与防重复执行
系统 SHALL 在 Host 启动时恢复持久队列并识别上次未正常结算的 Run；无法确认仍在执行的 Run MUST 进入可诊断的恢复状态或失败终态，MUST NOT 同时启动两份相同执行。

#### Scenario: 正常重启恢复队列
- **WHEN** Host 重启且数据库中存在 queued Run
- **THEN** 系统重新评估 Runtime 和并发额度后继续调度，不创建重复 Issue 或 Run

#### Scenario: 重启前已有 running Run
- **WHEN** Host 重启后发现上次 running Run 没有活跃受管进程或可验证恢复句柄
- **THEN** 系统将其标为恢复失败/可重试并通知用户，只有在确认旧进程不再写入后才启动重试

### Requirement: 运行中追加指导的确认边界
系统 SHALL 允许用户在活跃 Run 上追加指导；只有 Provider 返回明确接收确认时 SHALL 标记为已注入当前 Run，否则 MUST 排队为后续 Run 或提示先停止当前 Run。

#### Scenario: 当前 Run 不支持 Steering
- **WHEN** 用户在协议不支持中途指导的活跃 Run 上提交追加要求
- **THEN** 系统保存草稿/后续请求并明确说明将在后续 Run 执行，不显示“已注入当前运行”

#### Scenario: 当前 Run 确认接收
- **WHEN** Provider 支持 steering 且返回与当前 turn 匹配的接收确认
- **THEN** 系统记录指导事件、目标 Run/turn 和确认时间，并在转录中展示
