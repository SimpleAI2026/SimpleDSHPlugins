# Proposal

## Why

任务列表目前只有标题和状态两列，优先级被竖向塞入状态单元格，筛选区也固定为两列，无法形成可扫描的高密度任务行。代码审查同时确认：满足条件时 `IssueService.create` 已调用 dispatch，`RunScheduler` 也会轮询 queued Run；但创建弹窗丢弃返回的 `runOutcome`，列表没有运行状态，零 Run 时详情又隐藏执行区，因此用户无法区分未分配、等待、阻塞、已排队和真正未执行。

## What Changes

- 将任务列表改为“标题（含标识）/ 状态 / 优先级 / 负责人 / 最新运行”高密度单行表格：标题占用弹性宽度，状态、优先级、负责人和运行列保持紧凑，单元格内容不竖向拆成两行；空间不足时在列表内部横向滚动而非撑破页面。
- 将搜索、状态、优先级和视图筛选在宽屏合并为一行，搜索弹性占宽、下拉窄化；任务创建与详情中的原生单选控件统一为共享 `Select`，创建弹窗复用统一 Modal 结构和底部操作区。
- 为 `issue.create` / `issue.update` 的 Client 结果建立显式类型并消费 `runOutcome`：创建后选中真实任务、刷新关联查询，并展示未自动执行原因、queued/coalesced Run 及可打开的执行入口；连续创建时也不得丢失上一次执行反馈。
- 在任务列表投影最新 Run 摘要，使 queued、dispatched、running、completed、failed、cancelled 与“从未运行”可见；工作流状态与 Run 状态分列，避免任务仍为 `todo` 被误解为调度没有受理。
- 在详情执行区增加明确的“分派并执行 / 立即执行”入口，使用当前任务标题与描述作为 prompt；对未分配、人类负责人、终态、blocker、权限确认、工作目录和 Runtime 不可用分别展示真实原因与可执行的下一步。
- 保留既有自动启动规则：仅 Agent/Squad 负责人且状态允许、无未完成 blocker 时自动排队；不默认选择 Agent，不把未分配或分配给人类的任务伪报为已执行，不通过重复点击制造并行重复 Run。
- 延续 `polish-multica-inbox-page` 的共享控件和唯一 `src/client/styles.css`，本 change 只修改任务页对应样式分区，不新增任务页 CSS 或另一套 Modal。

## Non-Goals（明确不做）

- 不改变调度优先级、并发额度、Provider 协议、权限确认、worktree、取消/重试和 Host 重启恢复规则。
- 不让所有新建任务无条件执行，不静默分派到第一个 Agent，不在 Runtime 离线时转投其他 Provider。
- 不新增真实模型调用授权；实施验收继续使用 fake CLI，真实外部模型 smoke 仍需单独明确授权。
- 不处理团队页智能体/小队编辑和收件箱分页，不新增 DSH API、前端依赖或独立网络服务。

## Capabilities

### New Capabilities

- `multica-issue-tracking`：补充任务单行表格、创建/详情控件、创建后查询刷新和未执行原因可见性；沿用活动 change 的同名能力路径。
- `multica-agent-execution`：补充任务列表最新 Run 投影、创建分派结果反馈、手动执行与去重入口；当前 `openspec/specs/` 尚无已归档基线。

### Modified Capabilities

- （无；`openspec list --specs` 当前没有已归档 capability，相关行为以 ADDED delta 补充。）

## Impact

- Client：任务 surface、列表/看板、创建任务 Modal、详情与执行区、共享类型和查询失效、locale、任务页样式分区及 UI/视觉测试。
- Host：Issue 列表的最新 Run 摘要投影和既有 `issue.create/update`、`run.dispatch/list` 结果消费；继续使用现有认证 `POST /api/multica`、SQLite 与 outbox，不改变六个 DSH 工具 schema。
- 测试基线：三个 UI 测试联合运行曾出现 6 通过、1 个测试结束后的 `window is not defined`，`issue-i18n` 单独重跑通过；实施时需稳定新增测试的定时器/全局 DOM 清理，不能以孤立重跑掩盖联合运行失败。
- 发布与留档：相关 overlay manifest、README、包版本、lockfile 和 `lib/` 构建产物同步；不修改 `upstream/` 镜像或 `thirdparty/`。
