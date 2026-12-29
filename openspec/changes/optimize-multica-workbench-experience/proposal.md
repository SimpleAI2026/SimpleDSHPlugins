# Proposal

## Why

MulticaPlugin 能把任务派给本机智能体，但“运行结束之后”这一段基本是空的：改了什么看不到，不满意时没法带着上次的改动继续改，哪些任务在等人处理要逐个点开找。借鉴上游 Multica 的任务协作方式和 Orca 的审查闭环，把工作台从“能派发”改到“能收尾”，同时收敛堆叠的控件。

以下现状均来自当前源码（`0.12.0` 工作区）：

| 现状 | 依据 |
| --- | --- |
| 任务运行重试 / 追加指导会以上一轮 worktree 的 HEAD 新建 worktree，**未提交的改动丢失**，而模型会话按续接处理 | `agent/workdir.ts` 的复用分支只匹配 `triggerType='chat'`；2026-12-29 用真实 `WorkdirService` 复现：重试得到干净目录，上一轮修改与新文件都不在 |
| 运行结束时已计算改动摘要，但界面和接口都没有使用 | `summarize` 仅被 `supervisor.ts` 调用 |
| `run.steer` 在界面没有任何入口 | `src/client`、`overlays` 中无调用 |
| 待审任务没有审查动作；对它发起新运行，状态不会回到进行中 | `updateIssueStatus` 只在 `todo`/`backlog` 时转 `in_progress` |
| 第二个加载本插件的 Host 启动时，会把第一个 Host 正在跑的运行判为失败 | `run/recovery.ts` 的 `recoverAll()` 不判断归属（读码确认，未做双 Host 实测） |
| 任务详情同时显示描述编辑框和渲染结果，并露出内部修订号 | `issue-detail.tsx` |
| 收件箱列表上方三层控件，详情上方还有五个并排按钮 | `inbox-page.tsx` |

## What Changes

**可靠性（先做）**
- 同一任务、同一智能体的后续运行默认接着上一次的 worktree 做；可显式选择“从头开始”。共用目录的运行串行。
- 运行记录归属的 Host 实例；启动恢复只处理归属进程已确认退出的运行。

**审查闭环（借鉴 Orca 的 Annotate AI Diff）**
- 查看运行改动：文件列表与逐文件 diff。
- 待审任务提供“通过 / 要求修改”，支持行级批注攒成一批回送同一会话、同一目录。
- 运行中可“立即引导”（Provider 支持时）或“排到下一轮”（借鉴 Orca 的 Queue / Steer）。

**找事与导航（借鉴 Multica + Orca）**
- 任务列表默认按“需要你 / 进行中 / 其他 / 已完结”分组；运行行显示当前动作与耗时。
- 顶栏运行状态展开为活动列表；插件内 `⌘K`/`Ctrl+K` 快速打开、`C` 新建任务。
- 评论框提交前显示会唤起谁，可勾选是否唤起（借鉴上游 Multica 的触发预览）。

**界面**
- 任务详情重排：单一描述视图、审查区前置、宽屏双栏、空分区折叠、删除收进菜单。
- 收件箱批量与低频操作收进溢出菜单；团队页头压缩。

**维护**
- 受管 worktree 的查看与清理（现在只有删除任务时才回收）。
- 行为不变的代码整理：拆分 `RunService`、统一 Host/Client 动作类型、按区域拆分样式表。

### 明确不做

- 不自动合并、推送、开 PR；“通过”只改任务状态。
- 不做内嵌终端、编辑器、PTY 守护进程、远程主机、移动端、Bots、自动化触发器。
- 不引入 Monaco / shiki 等重型 diff 依赖；批注不做持久化讨论串。
- 不新增顶层导航、模型工具或 Bridge 动作。
- 不与 Orca 或上游 Multica 做运行时对接，不复制其源码。

## Capabilities

`openspec/specs/` 目前没有归档基线，以下均按新增能力写 `ADDED`；名称沿用进行中变更已用的能力名。

### New Capabilities
- `multica-run-review`: 运行改动查看、审查结论与行级批注回送。
- `multica-agent-execution`: 本次新增工作目录延续与串行、Host 归属恢复、追加要求、活动摘要、目录清理。
- `multica-issue-tracking`: 本次新增按处理需要分组、详情布局、评论唤起预览。
- `multica-dsh-workbench`: 本次新增运行活动指示、快速打开与按键、界面层级收敛。
- `multica-inbox`: 本次新增操作收敛。

### Modified Capabilities

无。

## Impact

- 代码：`MulticaPlugin/` 的 `src/host/{agent,modules/run,modules/issue}`、`src/client`、`overlays`、`migrations/`（新增 `0007`）、`locale/`、测试与 `lib/`。
- 接口：新增 `run.changes`、`run.changes.file`、`issue.requestChanges`、`workdir.list`、`workdir.remove`；`run.list` 增加可选字段，`issue.list` 增加可选排序与分组计数。6 个 `multica_*` 工具的动作与参数不变。
- **行为变化**：任务运行的重试与后续执行从“新目录”变为“沿用上次目录”。
- 版本：`0.12.0` → `0.13.0`（0.x MINOR）。无新增运行时依赖与配置项。
- 前置：工作区里未提交的 `0.12.0`（`adopt-simplechat-for-multica-chat`）需先完成提交。
