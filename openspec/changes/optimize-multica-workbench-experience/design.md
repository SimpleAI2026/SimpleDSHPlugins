# Design

## Context

动机与现状证据见 [proposal.md](proposal.md)。约束：

- 形态不变：`MulticaPlugin/` 单一 DSH Bundle（`dsh.bundle.patch` → `cordis.patch.yml`，Host 入口 `lib/index.js`，Client `lib/client.js`）。Client 只经 `POST /api/multica`（DSH `connection.fetch.register`，owner 认证）访问 Host；没有推送通道，靠 `events.pull` 轮询。本变更不需要任何新的 DSH API。
- 被管 CLI 是本机子进程；本插件不依赖 Orca、上游 Multica 服务或任何外部 HTTP 服务。
- `record()` 会把 `runs.workdir_path` 改写为实际 worktree 路径，因此后续运行现在会在“上一个 worktree”上再开 worktree，`run_workdirs.original_path` 逐层指向前一层。
- `run_workdirs.original_path` 同时是 chat 复用的依据。
- 界面大部分在 `overlays/`（上游组件的 DSH 适配版），`upstream/` 只读并受 `upstream:check` 保护。
- 调研依据：`docs/orca-architecture/orca-architecture-and-multica.md`（§3.5、§5.4、§7.3、§9.3、§14、§15），`thirdparty/orca` 的 `annotate-ai-diff.mdx`、`worktrees.mdx`，`thirdparty/multica` 的 `tasks.zh.mdx`、`triggering-agents.zh.mdx`、`shortcuts.zh.mdx`。只借鉴交互模式，不复制代码。

## Goals / Non-Goals

**Goals:**
- 先修掉改动丢失与跨 Host 误杀，再在其上做审查闭环。
- 尽量复用现有表、动作与公共组件。
- 每个阶段可单独发布和回滚。

**Non-Goals:**
- Orca 的 Runtime/RPC 准入、终端守护进程、ACP 客户端、编排 DAG；上游 Multica 的工作流、Autopilot、多成员。
- 改变 Provider 适配器协议或 `multica` profile 的权限模型（DSH Provider 不支持 steer、不注入 MCP 的现状不变）。
- 解决多个 Host 同时运行时的全局并发配额与 `in_place` 跨目录别名问题；只保证不互相破坏。

## Decisions

### D1 工作目录延续
- `0007` 迁移给 `run_workdirs` 增加 `source_root`（最初的源仓库根）和 `base_commit` 沿用值；旧行沿 `original_path` 向上追到第一个不在 `<stateDir>/worktrees` 内的路径回填。
- `runs` 增加 `workdir_policy`（`reuse` 默认 / `new`）。认领时按 `(issue_id, agent_id, source_root)` 取最近一条 worktree 记录，沿用其 `actual_path`、`branch`、`base_commit`，并为本轮另写一行。沿用既有 chat 复用分支的 `realpath` 与受管根校验。
- `new` 从 `source_root` 建 worktree，而不是从 `runs.workdir_path`。
- `trigger_type` 为 `review` / `follow_up` 时固定沿 `retry_of` 链找到所回应运行的目录（含其重试），不取“最近一次”。
- 备选“新目录 + 打补丁搬运改动”：要处理未跟踪文件、二进制与冲突，放弃。
- 备选“仅会话续接时复用”：`fresh` 只换会话，上游 Multica 也保留目录文件，两者应独立。

### D2 串行
在 `claimNext` 的事务内判断：候选为 worktree + `reuse` 且有 `issue_id` 时，若同 `(issue_id, agent_id)` 存在 `dispatched`/`running` 运行则跳过；历史 `process_cleanup_confirmed=0` 沿用 chat 的 `settleVerifiedCleanup`，但任务运行只看与本次目标目录相同的记录：没有进程号的历史运行永远无法验证，按任务整体阻塞会让它再也跑不了。从未记录进程号且清理已确认的运行可直接重试。用数据库判断而非进程内 Map，才能跨 Host。

### D3 归属与恢复
- 新表 `host_instances(id, pid, fingerprint, started_at, heartbeat_at)`，`runs.owner_instance_id` 在认领时写入。
- 恢复时用现有 `ProcessInspector` 按 pid + 指纹判断**归属 Host**是否死亡；只有 `dead` 或无归属记录才走现有结算。进程指纹固定按 UTC 读取，避免两个 Host 的 `TZ` 不同导致误判。心跳只用于触发复查，单独超时不作为死亡证据（沿用 Orca “沉默不等于退出”）。
- 心跳定时器内周期复查，避免归属 Host 死后要等下次启动。
- 备选“状态目录独占锁，第二个 Host 只读”：实现更小，但第二个 Host 的界面和模型工具无法写任务，放弃。

### D4 改动读取
- `run.changes {runId}` 返回文件列表与合计；`run.changes.file {runId, path}` 返回单文件 unified diff。按需计算，不存 diff 正文。
- git 调用固定 `shell:false`、`-c core.fsmonitor=false`、`--no-ext-diff --no-textconv`、`GIT_OPTIONAL_LOCKS=0`；`path` 必须精确匹配服务端刚算出的列表；未跟踪文件先 `lstat`，符号链接只显示链接目标文本。
- Git 目录只认源仓库 `worktrees/` 下登记且反向指回该目录的那一个，并以 `--git-dir`/`--work-tree` 传入。智能体可改写 worktree 内的 `.git` 指针，让 Host 侧 `git diff` 加载它自带的 clean filter 并在沙箱外执行（测试中有对照复现）。运行后的改动摘要用同一方式。仓库自身配置的 filter（如 Git LFS）照常运行。
- 上限：500 文件、单文件 256 KiB 或 2000 行；输出经 `redactText`。
- 渲染器自写（解析 unified diff 为行表），不引入 Monaco/shiki，避免 Client bundle 膨胀。

### D5 审查动作
- “通过”复用 `issue.update`（带 `expectedRevision`），不新增动作。
- 新增 `issue.requestChanges {issueId, sourceRunId, feedback, notes[], requestId, authorized?, inPlaceAuthorized?}`：先做权限与目录预检，再在一个事务里写评论、插运行、改状态，整体用 `withIdempotency`。预检失败不占幂等键（与 `chat.send` 一致）。
- 批注草稿存内存 zustand（键 `workspaceId:runId`），与聊天草稿同样不跨页面刷新；不建批注表。
- 指令格式固定：意见正文，其后每条 `path:line`、引用行、批注。

### D6 追加要求
- 排队：`runs.trigger_type='follow_up'`、`retry_of` 指向来源；认领逻辑已等待父运行结束。`finalize` 中：成功放行；失败且将自动重试时把子运行的 `retry_of` 改指重试运行；最终失败或取消时取消子运行并记 `failure_reason='source_run_failed'`。
- 引导：复用 `run.steer`；仅当运行时 `capabilities.steering` 为真时显示。未确认时现有实现会自动建排队运行，界面按排队呈现。
- 编辑排队内容 = 撤回后重发，不新增更新接口。

### D7 列表投影与分组
- `issue.list` 增加可选 `sort: 'attention'`，在 SQL 中计算分组序号并返回各组总数，分页沿用现有 cursor。
- 活动摘要由 `run.list` / latestRun 批量查询中取活跃运行最后一条 `tool_use` 事件，避免逐行请求。
- 顶栏活动列表复用 `run.list`（按状态过滤）和现有事件失效机制，不加轮询器。

### D8 界面
- 详情抽成 `ReviewPanel`、`DescriptionSection`、`PropertiesAside`、`ActivitySection`；双栏用容器查询，跟随现有 `data-layout`。
- 溢出菜单与活动列表复用现有 `Popover`（menu 键盘契约已具备）。
- 单选下拉继续走共享 `Select`，不改现有下拉契约。
- 收件箱把通知偏好移入工具栏溢出菜单，取代 `polish-multica-inbox-page` 中“通知偏好直接放在工具栏”的呈现；归档时按本变更为准。

### D9 代码整理（先行、行为不变）
借鉴 Orca 的“薄门面 + 按领域分部”和“按方法名推导参数与结果类型”，只取做法：
- `RunService`（755 行）拆出结算与工作目录延续两个模块，对外方法不变。
- `src/shared/contracts` 增加动作 → 输入/结果类型映射，Host 注册与 Client `HostCall` 共用，替换手写的 `call<T>`。
- `styles.css`（约 900 行）按区域拆分，构建时按固定顺序拼接；`visual-contract` 测试读取拼接结果。
- 不做 50 个 Part 式重构。

### D10 工具面、长任务与配置
- 6 个 `multica_*` 工具的动作、参数与确认门禁不变；`multica_run retry` 随 D1 默认沿用目录。
- 运行仍由调度器后台执行，取消沿用现有进程树确认链；diff 读取响应请求 `signal` 并设超时。
- 不新增配置项。

## Risks / Trade-offs

- 沿用目录会把失败运行留下的坏改动带进下一轮 → 重试与要求修改处提供“从头开始”和改动查看。
- 智能体自己提交后，累计 diff 仍相对最初基线，可能很大 → 上限加截断提示。
- 升级瞬间旧版 Host 仍在运行时，其运行没有归属记录，会被新 Host 按旧规则结算 → 发布说明要求升级前退出所有加载本插件的 Host。
- 旧链式目录回填失败（中间目录已删）→ `source_root` 置空，该任务下一次执行按“从头开始”处理并提示。
- 评论唤起会消耗模型额度 → 一律默认关闭，开启时写明唤起对象。
- 改动面大 → 按 tasks 分阶段，阶段 1–2 可先发布。

## Migration Plan

1. 前置：`0.12.0` 工作区改动完成并提交；记录 `npm run verify` 基线。
2. `0007` 迁移前沿用现有 `VACUUM INTO` 备份。
3. 按阶段实施：整理 → 可靠性 → 审查闭环 → 导航 → 界面 → 清理与发布。分批发布时版本依次递增。
4. 回滚：先停止所有活跃运行。`0007` 只加表和列，旧版可继续读库；`follow_up` 排队运行须先取消。回滚后后续运行恢复为新建目录。

## 分阶段验收

| 阶段 | 验收 |
| --- | --- |
| 整理 | 既有测试与视觉矩阵无变化 |
| 可靠性 | 真实 git 仓库上的重试/排队测试；双 Host 共享状态目录测试 |
| 审查闭环 | fake CLI 端到端：交付 → 看改动 → 批注 → 再交付 → 通过 |
| 导航与界面 | 1280/640/375 × 深浅 × 中英文；键盘路径 |
| 发布 | `npm run verify`；桌面 App 用真实智能体人工走一遍闭环，未做则记 `not-tested` |
