# Design

## Context

`IssueService.create` 已返回 `{ issue, runOutcome }`，`issue.update` 也返回分派结果；当前 CreateIssueDialog 只读取 `issue`，`IssueSurface.updateIssue` 则把响应丢弃。Host 的 RunService 已支持 queued/coalesced/blocked、模型快照与活跃 Run 去重，Scheduler 每 100ms 尝试 claim，但直接 `run.dispatch` 没有复用 Issue 的状态/blocker 检查。Client 详情在 `runs.length === 0` 时隐藏整个执行区，列表也没有任何 Run 字段。

本变更保留 `MulticaPlugin/` 的 Host + Web Client Bundle、`dsh.bundle.patch → cordis.patch.yml`、ESM 入口和 `lib/` 交付形态。继续通过 DSH 认证 `POST /api/multica` 访问本机 Host，不新增外部/本地第二服务、公网端口或 Provider 执行通道。

## Goals / Non-Goals

**Goals:**

- 以列表投影和统一结果类型呈现 Issue 与 Run 的两种状态，修复创建后的信息断层。
- 为手动执行补齐 Host 侧条件校验，并让 UI 能处理权限确认、coalesced 和失败原因。
- 复用现有 Select/Modal/样式令牌形成高密度任务页，不引入另一套组件或样式入口。

**Non-Goals:**

- 不改变自动启动状态集合、Scheduler 并发/优先级、Provider 适配和 Run 状态机。
- 不新增配置、数据库表、工具名称或输入 schema，不默认授权自主写入或 in-place。
- 不用前端轮询替代 Host 权威状态，也不以 fake CLI 结果声明真实外部模型已验收。

## Decisions

### 1. 为 Issue mutation 与最新 Run 建立加法式 DTO

- 在共享/Client 类型中定义 `RunOutcome` 与 `IssueMutationResult { issue, runOutcome }`，覆盖 queued、coalesced、blocked、unavailable 及可选 runId/reason/run；CreateIssueDialog 将完整结果传给回调，Inbox 的现有回调可忽略第二参数以保持兼容。
- `IssueView` 增加可选 `latestRun: { id, status, createdAt, updatedAt } | null`。IssueRepository 对当前列表页的 issueIds 批量查询 Runs，以 `created_at DESC, id DESC` 选出每个 Issue 的最新项，避免每行一次额外 SQL。
- 该字段是响应加法式扩展，不需要 SQLite migration；旧 Host 没有 latestRun 时 Client 显示“运行状态未知/未加载”，不得谎报“从未运行”。只有确认该 Issue 无 Run 记录时才显示“从未运行”。
- `run.*` outbox 已使 `issues` 查询失效，沿用该链路刷新 latestRun；创建成功后同时失效 issues、issue、activity、runs、team，避免详情和执行计数滞后。

备选方案是在每个列表行调用 `useRuns`；这会产生 N+1 请求和不同步的独立缓存，因此不采用。

### 2. 单行表格与共享表单

- 保留语义化 `<table>`，通过 `colgroup` 给标题弹性宽度，状态/优先级/负责人/运行使用紧凑固定宽度；表格设合理 min-width，`.multica-table-wrap` 承担局部横向滚动。
- 标题单元格将 identifier 与 title 放在同一文本行，长标题 ellipsis + title/aria-label；状态、优先级、负责人和最新运行各自独立 `<td>`，移除 `.multica-table-status` 的竖向 grid。
- 最新运行按钮通过现有 `multica.run.intent.<workspace>` 深链接：先选中 Issue，再由 ExecutionLogSection 读取完整 Run 并打开 transcript，避免列表构造不完整 RunRecord。
- 筛选区在 wide/medium 使用 `grid-template-columns: minmax(...) repeat(3, auto)`，窄屏改为可控换行/横向容器但保持页面无溢出。创建 Modal 的 status/priority/assignee 在宽屏三列，其他字段按现有语义分组。
- 所有原生单选替换为共享 Select；样式只进入 `src/client/styles.css` 的 issues 与 shared 分区。看板复用同一 latestRun 摘要，不另取数据源。

### 3. 创建与连续创建保留分派结果

- `IssueSurface` 保存最近一次创建/分派结果，并按 Issue 关联到详情执行区；普通创建后关闭 Modal、选中 Issue 并显示结果，queued/coalesced 可直接打开 Run。
- 开启 createAnother 时，弹窗内保留上一条 Issue identifier + runOutcome 的紧凑结果提示，同时清空新草稿字段；打开上一任务与继续填写互不触发重复 dispatch。
- 创建关系（blocker）失败继续使用现有“任务已创建、关系失败”的部分成功文案，不与 Run 失败混为一类。
- `IssueDetail.update` 返回并展示 `runOutcome`；Inbox 复用 IssueDetail 时接收同一类型，但与收件箱 change 的联合 triage action 合并时保留其事务语义。

### 4. 手动执行在 Host 强制校验，UI 只负责解释

- 对 `triggerType: 'manual'` 且带 issueId 的 dispatch，RunService 在事务内读取 Issue：要求当前 assigneeType/Id 与请求一致、状态非 done/cancelled、blockedCount 为 0。手动执行允许 in_progress/in_review；自动启动仍只允许 backlog/todo，二者不混用。
- 校验失败返回稳定 reason（如 assignee_mismatch、status_or_dependencies），不得插入 Run。`run.dispatch` 与 `multica_run dispatch` 的输入 schema 不变，但同样受该校验约束，避免 UI 绕过。
- UI 使用当前标题 + `\n\n` + 描述作为 prompt。未分配/人类负责人只展示分派控件；Squad 继续由 Host 固定 leader，去重逻辑复用现有 activeForIssue。
- 对 `permission_confirmation_required`、`in_place_confirmation_required`，UI 用统一确认 Modal 说明权限范围，只有用户明确确认后才以 authorized/inPlaceAuthorized 重试；其他 blocked 原因显示修复链接或配置位置，不自动改配置。
- Runtime 离线时沿用现有 Agent Run queued 策略；UI 显示等待 Runtime，Squad leader 不可用仍按既有规则 blocked。

备选方案是只在按钮上 disabled；直接 Host/工具调用仍可绕过，因此不采用。

### 5. 执行区始终提供权威空状态

- ExecutionLogSection 接收当前 Issue 的负责人、状态和 blocker 信息，不再在零 Run 时整体返回 null。
- 有 Run 时保留当前活动/历史、取消和 transcript；零 Run 时展示与负责人及创建 runOutcome 对应的空状态、立即执行或分派引导。
- 写入 busy 防重复点击；关闭确认 Modal 不等于取消 Run。Run 的停止继续使用 `run.cancel` 和现有进程树清理，本变更不引入新的长任务或 job。

### 6. Bundle、工具面、配置与发布

- 复用现有 action registry、Zod、TanStack Query、Modal 和 Run transcript；六个 `defineTool` 名称/schema 不变，仅手动 dispatch 的领域校验更严格。
- 不新增 `cordis.patch.yml` 配置。最近创建结果属于临时 UI 状态，Run/Issue 仍以 SQLite 为权威，刷新后可由 latestRun 与 run.list 重建。
- 修改 overlays 后更新 manifest 哈希/测试映射，重建 `lib/`。用户可见能力与契约扩展按 0.x MINOR bump，同步 package、lockfile、README 和发布文档。

## Risks / Trade-offs

- [latestRun 加法式 DTO 可能被旧 fixture 省略] → Client 区分“字段未加载”和“确认无 Run”，更新 visual/e2e fixtures，避免把旧数据误报为未执行。
- [手动 dispatch 条件收紧可能影响既有工具调用] → 保持 schema 不变，在 README 明确负责人匹配、非终态和无 blocker 规则，并添加 API/工具回归测试。
- [创建与 Scheduler 状态推进存在短暂 queued] → 将 queued 作为正常可见状态，不以固定 sleep 断言 running；e2e 通过事件和超时等待真实状态。
- [连续创建的结果可能与新草稿混淆] → 结果必须带 identifier/runId 并关联上一任务，测试连续创建两次只产生各自一个 Run。
- [联合 UI 测试曾出现异步 window 清理错误，孤立重跑通过] → 新增测试统一停止 event source、清空 QueryClient、恢复全局描述符并等待 in-flight；最终同时保留联合命令与完整 `npm test` 证据。
- [默认视觉脚本可能隐藏 failures] → 使用 `runVisualCheck({ requireMatrixPass: true })`，并增加任务列几何与单元格 top 坐标断言。

## Migration Plan

1. 先添加 DTO、latestRun 批量投影和 Host 手动校验，保持旧 Client 可读取响应，完成 Host 回归。
2. 接入创建结果与执行区空状态，再切换手动执行按钮和权限确认；用 fake CLI 验证 queued → running。
3. 修改任务表格、筛选、Select/Modal 和看板投影，完成双语响应式检查。
4. 更新 locale、manifest、README、版本与 lockfile，重建 `lib/` 并执行完整验收。
5. 回滚直接恢复代码和构建产物即可；没有数据库迁移。已被阻止的非法手动 Run 不会在回滚后补执行，既有合法 Run 历史保留。

## Phased Verification

- **Host 单元**：issue-service、run-service、scheduler、API/tools 测试，覆盖最新 Run 顺序、负责人不匹配、blocker/终态、coalesced、离线和权限原因。
- **Client 单元**：创建 queued/blocked/coalesced、连续创建、查询失效、零 Run 空状态、负责人映射、列表/看板一致和 Modal 防重复。
- **真实 Host + fake CLI**：新建任务后等待 queued → dispatched/running，确认 prompt、Run 快照、Issue 状态与评论/事件，无需 reload；重启恢复沿用既有测试。
- **真实 DSH 视觉**：严格矩阵检查标题列宽、其余列窄且每个单元格单行、筛选一排、内部横向滚动、375px 无页面溢出，以及深浅主题和中英文。
- **发布**：`npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`，不调用未经授权的真实外部模型。
