# Design

## Context

见 proposal.md。与方案有关的现状：

- `agents.workdir_mode` 带 `CHECK (workdir_mode IN ('worktree','in_place'))`；`runs.workdir_mode` 无约束。
- 权限预检（`chat.send`、`dispatchNow`）、调度器同目录互斥、`WorkdirService.prepare`、自动重试策略都读取 Run 上的具体模式。
- `dispatchNow` 是同步函数，可能运行在调用方事务内。
- 迁移器按文件名顺序执行 `migrations/*.sql`，有待执行迁移时先备份数据库。

## Goals / Non-Goals

**Goals：** 只在“创建 Run”这一处解析自动策略，下游逻辑继续只面对 `worktree` / `in_place`。

**Non-Goals：** 不改权限模型、调度器、重试策略；不调整 worktree 内的 cwd。

## Decisions

**D1 存储：加列，不重建表。** 新增 `agents.workdir_auto INTEGER NOT NULL DEFAULT 0`；读模型在其为 1 时返回 `workdirMode: 'auto'`。写入 `auto` 时 `workdir_mode` 存 `worktree` 占位。备选是重建 `agents` 表放宽 `CHECK`，但要关闭外键重建被多表引用的表，风险不值。

**D2 迁移：** `0006_agent_workdir_auto.sql` 加列后执行 `UPDATE agents SET workdir_auto=1, workdir_mode='worktree' WHERE workdir_mode='in_place'`。`schema_migrations` 保证只执行一次。回滚到旧版本时旧代码忽略新列，已迁移智能体表现为 `worktree`（不会意外写原目录）。

**D3 解析时机：创建 Run 时。** 确认框在创建 Run 前弹出，因此必须此时就知道模式。`chat.send` 与 `dispatchNow` 共用一个解析函数，入参是实际生效目录（项目 `local_root` → 智能体路径 → DSH 当前工作目录）。备选是在 `prepare` 时解析，但那样要在启动阶段补确认，无人值守时只能超时取消。

**D4 判断算法（同步）：**
1. 目录不存在 → `local_directory_required`。
2. 向上查找 `.git`；没有 → `in_place`（未装 Git 的机器上非 Git 项目照常可用）。
3. `git rev-parse --show-toplevel` 与 `HEAD`，子目录再用 `git rev-parse --verify -q HEAD:<相对路径>/`（退出码区分“未跟踪”与其他错误）；带超时。
4. 全部成功 → `worktree`；无提交或子目录未跟踪 → `in_place`；其余错误 → `workdir_detection_failed`。

不静默回退是为了避免“以为有隔离、实际改了原文件”。

**D5 对话沿用。** `auto` 智能体的对话若已有 `run_workdirs` 记录，直接采用首条记录的模式。同时 worktree 复用查询只取 `mode='worktree'` 的记录，避免手动从原目录切到 worktree 后旧记录触发 `unsafe_workdir`。

**D6 配置与工具面。** `config.ts` schema 默认值与 `cordis.patch.yml` 同步改为 `true`。`multica_team` 的 `workdirMode` 枚举增加 `auto`；保存为 `auto` 不要求 `confirm`（每次执行仍确认），固定 `in_place` 仍要求。

**D7 界面。** 智能体编辑页下拉加“自动（Git 用 worktree，否则原目录需确认）”并设为默认；详情页显示对应标签。确认弹窗沿用现有 blocked 驱动流程。对话输入框下的原目录提示仅在固定“原目录”时显示。

**插件形态与边界：** 仍是 `MulticaPlugin/` 单一 DSH bundle，不新增服务、依赖或工具名。长任务与取消沿用现有 Run 监督机制；Git 判断是带超时的短命令。

**分阶段验收：** 单元与迁移测试 → `npm run verify` → 在临时 Git 与非 Git 目录各实际发送一次。

## Risks / Trade-offs

- [默认开启后，非 Git 目录可被直接改写且无法撤销] → 每次确认保留；README 写明自行备份。
- [非 Git 项目的自动化派发仍会被拦] → 用户已选择保留确认；沿用现有 blocked 提示。
- [worktree 看不到未提交改动，自动选中时用户可能意外] → 编辑页说明与 README 写明。
- [同步 Git 调用短暂阻塞 Host] → 设超时，仅 `auto` 且存在 `.git` 时调用。
- [显式配置过 `allowInPlace: false` 的用户不受新默认影响] → 保持尊重，README 说明。
