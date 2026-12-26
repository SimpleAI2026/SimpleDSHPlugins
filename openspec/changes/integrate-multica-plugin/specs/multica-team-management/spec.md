# Spec Delta

## Purpose

为用户集中管理本机人类身份、可复用 Agent、CLI Runtime 与 Squad，使工作分派明确落到具体执行配置，并能区分可用性、负载和历史记录。

## ADDED Requirements

### Requirement: 本机成员视图与身份边界
系统 SHALL 在 Team 中展示当前本地 owner 及其工作区身份，首版 MUST 将 Members 标识为本机模式，MUST NOT 虚构远端成员、邀请成功或多人实时在线状态。

#### Scenario: 查看本机成员
- **WHEN** 用户打开 Team 的 Members 区域
- **THEN** 系统显示本地 owner、角色和本机模式说明，不显示未配置的邀请或远端成员操作

#### Scenario: 分配给人
- **WHEN** 用户把 Issue 分配给本地 owner
- **THEN** 系统以该成员记录负责人和通知，不创建 CLI Run

### Requirement: Agent 创建与可复用配置
系统 SHALL 支持创建、编辑、复制和查看 Agent；配置 SHALL 包含名称、说明、指令、绑定 Runtime、可选模型与推理等级、并发上限和工作目录策略，名称在工作区活跃 Agent 中 MUST 唯一。

#### Scenario: 创建可用 Agent
- **WHEN** 用户选择在线 Claude Code Runtime，填写名称和指令并保存
- **THEN** 系统创建绑定该 Runtime 的 Agent，立即可用于 Issue 分派，历史 Run 不影响新配置的唯一性

#### Scenario: Runtime 不可用时保存
- **WHEN** 用户保存绑定离线 Runtime 的 Agent
- **THEN** 系统允许保存身份和配置，明确显示离线，后续 Run 保持排队而不转投其他 CLI

#### Scenario: 切换 Runtime 清理模型
- **WHEN** 用户把 Agent 从 Claude Code 切换到 Codex
- **THEN** 系统清空不再兼容的模型与推理等级，不把旧模型名直接用于新 CLI

#### Scenario: 切换模型清理推理等级
- **WHEN** 用户在同一 Runtime 中改选不支持原推理等级的模型
- **THEN** 系统清空该等级或要求重新选择，保留其他 Agent 配置且不把旧等级强加给新模型

### Requirement: Agent 敏感配置与最小披露
系统 SHALL 支持自定义参数和环境变量，但 MUST 过滤会破坏托管协议的参数；凭据值 MUST 默认遮蔽且不得出现在列表、Run 日志、错误消息或模型工具结果中。

#### Scenario: 保存敏感环境变量
- **WHEN** 用户保存包含 token 的 Agent 环境变量后重新打开编辑页
- **THEN** 界面只显示已配置状态和遮蔽占位，提交空值不会意外清除原值，显式删除才移除

#### Scenario: 自定义参数冲突
- **WHEN** 用户参数试图覆盖结构化输出、会话恢复或传输协议等托管参数
- **THEN** 系统拒绝或剥离冲突项并显示具体参数，不以用户值破坏 Run 协议

#### Scenario: 子进程错误脱敏
- **WHEN** CLI 错误输出包含传入的敏感环境值
- **THEN** 持久化事件和界面展示使用脱敏文本，原始秘密不进入工具结果

### Requirement: Runtime 检测与身份
系统 SHALL 分别检测 Antigravity、Claude Code、Codex、Kimi、DeepSeek Harness 的可执行文件、版本和结构化协议可用性，并以“本机 + Provider”形成稳定 Runtime；重复扫描 MUST 更新既有记录而不是重复创建。

#### Scenario: 同机五个 Runtime
- **WHEN** 本机的 `agy`、`claude`、`codex`、`kimi`、`dsh` 均可用且 DeepSeek Runtime profile 通过探测
- **THEN** Team 显示五个独立 Runtime，各自可绑定多个 Agent 并分别报告在线状态

#### Scenario: 缺少一个 CLI
- **WHEN** 只有 `claude` 可用而其他命令不存在
- **THEN** Claude Runtime 可用，其他 Runtime 显示未安装或不可用原因，不阻塞 Team 页面和 Claude 执行

#### Scenario: Kimi ACP 能力检测
- **WHEN** 系统检测到 `kimi` 可执行文件
- **THEN** 系统验证 ACP initialize、会话和模型能力，协议不可用时不得仅凭 `--version` 将 Runtime 标为可执行

#### Scenario: DeepSeek profile 缺失或不兼容
- **WHEN** `dsh` 存在但独立 `multica` profile 缺失、probe 失败或协议版本不兼容
- **THEN** Runtime 显示具体修复状态和安装指引，不允许分派启动，也不修改当前 DSH 默认 profile

#### Scenario: 自定义可执行路径
- **WHEN** 用户为未进入 PATH 的受支持 CLI 配置绝对路径并重新检测
- **THEN** 系统只检测该明确路径并更新对应 Runtime，不执行配置值中的 shell 拼接内容

### Requirement: 动态模型目录与显示
每个 Runtime SHALL 按自身协议发现可用模型，目录项 SHALL 包含稳定完整 ID、显示名、默认标记及可选推理等级；系统 MUST NOT 用硬编码模型清单冒充账号或 CLI 实际可用范围。

#### Scenario: Kimi 返回会话模型目录
- **WHEN** Kimi ACP 会话返回可用模型和当前模型
- **THEN** Runtime 保存并展示这些完整模型 ID，Agent 编辑器可选择目录项或跟随 Runtime 默认模型

#### Scenario: DeepSeek 返回多路由模型
- **WHEN** DeepSeek `--list-models` 返回不同 provider 的模型及推理等级
- **THEN** 选择器保留每个 `provider/model` 完整 ID 和默认项，同名模型不会被合并，等级只出现在支持它的模型上

#### Scenario: 目录不可用
- **WHEN** CLI 不提供模型目录、登录失效或目录探测失败
- **THEN** 界面显示目录不可用原因并允许跟随 Runtime 默认配置，不展示过期目录为刚刚验证可用

#### Scenario: 分组搜索与键盘选择
- **WHEN** 用户打开包含多个 Runtime 或模型的选择器并输入搜索词
- **THEN** 结果按 Runtime/路由清晰分组，可通过键盘选中，当前完整 ID 与显示值始终一致

### Requirement: 模型选择持久化与兼容
Agent 的模型与推理等级 SHALL 随配置保存并进入每次 Run 的不可变配置快照；Runtime 或模型切换 MUST 清理不兼容值，历史 Run MUST 保留当时选择而非跟随新配置变化。

#### Scenario: 重启后恢复选择
- **WHEN** 用户为 Agent 选择 Kimi 模型或 DeepSeek 完整模型 ID 后重启 Host
- **THEN** Agent 配置与新 Run 仍使用原选择，目录刷新不会静默改成另一模型

#### Scenario: 历史配置缺少新字段
- **WHEN** 系统读取升级前没有推理等级字段的 Agent
- **THEN** 该字段按未设置处理并使用模型或 Runtime 默认值，既有模型与历史 Run 不受影响

### Requirement: DeepSeek Runtime profile 安装边界
系统 SHALL 使用独立的 DeepSeek Runtime profile；安装 profile bundle MUST 由用户提供已审查来源并显式确认，且 MUST NOT 自动安装 CLI、覆盖现有 profile 或改动当前 DSH 默认配置。

#### Scenario: 用户确认安装 bundle
- **WHEN** profile 缺失且用户选择已审查的本地目录、tarball 或明确包来源并确认安装
- **THEN** 系统仅向隔离 `multica` profile 安装该 bundle，随后重新 probe 并报告真实结果

#### Scenario: 未确认或来源未提供
- **WHEN** 用户未提供 bundle 来源或取消确认
- **THEN** 系统不写入任何 DSH profile，DeepSeek Runtime 保持不可用且其他 Runtime 继续工作

### Requirement: 可用性与工作负载分离
系统 SHALL 分别展示 Runtime 可用性（online/offline/unavailable）和 Agent 工作负载（idle/queued/working）；CLI 进程退出或 Host 重启 MUST 能更新状态，离线 MUST NOT 删除 Agent 或历史 Run。

#### Scenario: Runtime 暂时离线
- **WHEN** 某 CLI 检测或进程健康检查失败
- **THEN** 对应 Runtime 显示离线或不可用，已排队 Run 保留，其他 Provider 的 Run 不受影响

#### Scenario: 多任务负载
- **WHEN** 一个在线 Agent 同时有两个运行中 Run 和一个排队 Run
- **THEN** Team 显示 Working 及准确数量，不将其误标为 Offline 或 Idle

### Requirement: Agent 归档与恢复
系统 SHALL 支持归档和恢复 Agent；归档 MUST 取消或请求取消其未完成 Run、阻止新分派并保留历史，恢复时 MUST 再次校验名称和 Runtime 可用性。

#### Scenario: 归档正在工作的 Agent
- **WHEN** 用户确认归档具有排队和运行中 Run 的 Agent
- **THEN** 系统记录每个 Run 的取消状态，停止接受新工作并保留评论、配置和执行历史

#### Scenario: 名称被占用时恢复
- **WHEN** 归档 Agent 的原名称已被另一个活跃 Agent 使用
- **THEN** 系统要求重命名后恢复，不覆盖现有 Agent 或绑定关系

### Requirement: Squad 基础编组与 Leader 分派
系统 SHALL 支持创建、编辑和归档由 Agent 组成的 Squad，每个活跃 Squad MUST 指定一个 leader；分配给 Squad 的 Issue SHALL 创建 leader Run，成员间的后续委派 SHALL 作为独立 Run 记录。

#### Scenario: Squad 接收 Issue
- **WHEN** 用户把可自动启动的 Issue 分配给 Squad
- **THEN** 系统为 leader Agent 创建 Run，并在 Issue 上保留 Squad 负责人及实际执行 Agent 的关联

#### Scenario: Leader 委派成员
- **WHEN** leader 通过受控工具把子任务分派给同 Squad 的另一个可用 Agent
- **THEN** 系统创建独立 Run 和父子/评论关联，双方事件都回到原 Issue，不发生无记录的后台调用

#### Scenario: Leader 不可用
- **WHEN** Squad leader 已归档或没有可用 Runtime
- **THEN** 系统阻止新的自动启动并显示原因，不静默改用其他成员顶替 leader
