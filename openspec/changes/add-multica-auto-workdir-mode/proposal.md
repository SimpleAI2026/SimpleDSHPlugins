# Proposal

## Why

`allowInPlace` 默认为 `false`，而非 Git 目录只能走原目录执行，用户开箱即遇到 `in_place_disabled`；改用 worktree 又要求目录是带提交的 Git 仓库。用户不应为每个智能体手工判断项目类型。

## What Changes

- **BREAKING（默认安全开关）**：`allowInPlace` 默认值由 `false` 改为 `true`。配置中显式写了 `false` 的仍然生效。
- 智能体“工作目录策略”新增“自动”，并作为新建智能体的默认值：项目是可用 Git 仓库时用独立 worktree，否则用原目录执行。
- “独立 Git worktree”与“原目录”仍可手动固定选择。
- 原目录执行**保留每次确认**。没带确认的派发（分派、评论触发、小队委派等）在非 Git 目录上仍会被拦下。
- 升级时把现有固定为“原目录”的智能体改为“自动”（含已归档的）；固定为 worktree 的不变。

明确不做：

- 不新增“复制目录执行”模式，不给非 Git 目录做备份或改动摘要。
- 不替用户执行 `git init` 或提交。
- 不取消、不放宽任何现有确认；`isolatedAutonomy` 默认值不变。
- 不改变 worktree 模式的现有行为（在仓库根执行、看不到未提交改动）。

## Capabilities

### New Capabilities

- `multica-agent-execution`：Run 工作目录模式的选择、记录与原目录授权。`openspec/specs/` 尚无归档基线，故按新能力提交增量。

### Modified Capabilities

无（`openspec/specs/` 为空）。

## Impact

- 代码（均在 `MulticaPlugin/`）：`src/host/config.ts`、`cordis.patch.yml`、新增迁移、`modules/team/agent-service.ts`、`modules/run/service.ts`、`agent/workdir.ts`、`tools/inbox-team.ts`、智能体编辑与详情 overlay、`locale/*.json`、README、测试与 `lib/`。
- 与进行中变更的关系：`integrate-multica-plugin` 的规格写着“原目录运行 MUST 由用户显式选择”“默认 `allowInPlace=false`”，本变更将其改为“可由自动模式选中，但每次执行仍须显式确认”，需同步修订该文字。
- 实施基线是当前工作区中尚未提交的 `MulticaPlugin/` 改动（HEAD 为 0.8.0，工作区为 0.10.0）。
- 不涉及 `engines.dsh`、新依赖或其他插件。
