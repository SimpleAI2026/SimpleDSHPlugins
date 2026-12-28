# Spec Delta

## Purpose

规定智能体执行任务时如何选择工作目录方式、如何记录实际采用的方式，以及直接写入原目录前需要的授权。

## ADDED Requirements

### Requirement: 自动工作目录策略
系统 SHALL 为智能体提供“自动”“独立 Git worktree”“原目录”三种工作目录策略。新建智能体未指定策略时 MUST 使用“自动”；用户固定选择后两者时系统 MUST 按所选方式执行，MUST NOT 自动切换。

#### Scenario: 新建智能体默认自动
- **WHEN** 用户通过界面或工具新建智能体且未指定工作目录策略
- **THEN** 该智能体的策略为“自动”

#### Scenario: 固定策略不被覆盖
- **WHEN** 策略固定为“原目录”的智能体在 Git 仓库中执行
- **THEN** 系统使用原目录方式，不创建 worktree

### Requirement: 自动策略按实际目录选择
“自动”策略下，系统 SHALL 在创建 Run 时按本次实际生效的工作目录判断：目录受某个已有提交的 Git 仓库跟踪时 MUST 使用 worktree，否则 MUST 使用原目录方式。

#### Scenario: Git 仓库
- **WHEN** 生效目录是有提交的 Git 仓库根或其中受跟踪的子目录
- **THEN** Run 使用独立 worktree

#### Scenario: 不可用作 worktree 的目录
- **WHEN** 生效目录不在任何 Git 仓库内、仓库尚无提交，或是上层仓库中未被提交过的子目录
- **THEN** Run 使用原目录方式，并适用原目录授权规则

#### Scenario: 判断失败
- **WHEN** 目录处于某个 `.git` 之下，但 Git 命令缺失、超时或报出其他错误
- **THEN** 系统返回 `workdir_detection_failed` 且不创建 Run，MUST NOT 静默改用原目录

#### Scenario: 目录不存在
- **WHEN** 生效目录不存在或不是目录
- **THEN** 系统返回 `local_directory_required` 且不创建 Run

### Requirement: Run 固定实际采用的方式
每个 Run SHALL 记录实际采用的 `worktree` 或 `in_place`。重试与追加指导 MUST 沿用原 Run 的方式；同一对话中已经准备过工作目录时，后续轮次 MUST 沿用首次的方式。

#### Scenario: 重试沿用
- **WHEN** 原 Run 以原目录方式执行后，该目录被初始化为 Git 仓库，用户点击重试
- **THEN** 重试仍使用原目录方式并要求确认

#### Scenario: 对话中途初始化 Git
- **WHEN** 对话首轮在非 Git 目录执行，随后目录被初始化为 Git 仓库，用户继续发送
- **THEN** 该对话仍使用原目录方式，新对话使用 worktree

### Requirement: 原目录执行默认开启并逐次确认
`allowInPlace` 未配置时 SHALL 为 `true`。无论策略是固定还是自动选出，每个原目录 Run MUST 取得本次的明确确认后才能创建；确认 MUST 进入审计记录。

#### Scenario: 默认配置下在非 Git 目录发送
- **WHEN** 用户未配置 `allowInPlace`，向“自动”策略智能体在非 Git 目录发送消息
- **THEN** 界面弹出原目录写入确认，确认后才创建 Run，取消则保留草稿且不创建 Run

#### Scenario: 无确认的派发
- **WHEN** 分派或评论触发等未携带原目录确认的派发选中了原目录方式
- **THEN** 系统返回 `in_place_confirmation_required` 且子进程不启动

#### Scenario: 显式关闭
- **WHEN** 配置显式设置 `allowInPlace: false` 且本次选中原目录方式
- **THEN** 系统返回 `in_place_disabled`，不弹确认框

### Requirement: 现有原目录智能体升级为自动
升级时系统 SHALL 把策略为“原目录”的现有智能体改为“自动”，保持“独立 Git worktree”智能体与历史 Run 记录不变。

#### Scenario: 升级迁移
- **WHEN** 含原目录智能体、worktree 智能体和历史 Run 的旧数据库首次由新版本打开
- **THEN** 前者变为“自动”，后两者保持原值

#### Scenario: 升级后手动固定
- **WHEN** 用户把已迁移的智能体改回“原目录”后重启
- **THEN** 策略保持“原目录”，不再次迁移
