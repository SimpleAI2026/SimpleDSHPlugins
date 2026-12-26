# Tasks

> 待用户批准后实施。所有业务实现、测试调整、构建和版本更新均在本 change 获批后执行。

## 1. Issue/Run 契约与 Host 校验

- [x] 1.1 定义 `RunOutcome`、`IssueMutationResult` 和可选 `latestRun` DTO，保持旧响应可读；更新 Client fixtures，并通过类型检查确认 queued/coalesced/blocked/unavailable 与 runId/reason 被显式处理。
- [x] 1.2 在 IssueRepository 为当前页 issueIds 批量投影最新 Run，按 `created_at DESC, id DESC` 确定唯一项；在 issue-service/repository 测试中覆盖多次 Run、无 Run、同毫秒顺序及每页批量查询。
- [x] 1.3 在 RunService 对手动 dispatch 强制校验当前负责人匹配、非终态和 blocker=0，保持自动启动状态集合不变；在 run-service/API/tools 测试验证非法请求不插入 Run，合法 in_progress/in_review 可执行。
- [x] 1.4 验证 Agent/Squad 活跃 Run 去重、Squad 固定 leader、Runtime 离线与权限原因不被新校验改变；运行 `node --test test/run-service.test.ts test/scheduler.test.ts test/squad-service.test.ts test/tools.test.ts` 通过。
- [x] 1.5 更新 README 的手动 dispatch 负责人、非终态、blocker、离线和权限规则，核对六个工具名称/schema 未变且文档与 API 错误原因一致。

## 2. 创建结果与执行区闭环

- [x] 2.1 让 CreateIssueDialog 将完整 `IssueMutationResult` 传给回调并失效 issues/issue/activity/runs/team；扩展创建 UI 测试，验证真实任务被选中、queued/blocked/coalesced 可见且不会重复提交。
- [x] 2.2 为连续创建保留带 identifier/runId 的上一条结果并隔离新草稿；测试连续创建两个已分派任务，各只有一个 Run，上一结果可打开且不触发再次 dispatch。
- [x] 2.3 让 IssueDetail.update 返回并展示 runOutcome，同时兼容 Inbox 复用及联合 triage 合并；运行 issue/inbox UI 测试验证负责人变更后的 queued、coalesced 和 blocked 反馈。
- [x] 2.4 扩展 ExecutionLogSection 的零 Run 状态，按未分配、人类、Agent/Squad、blocker、终态和权限原因展示分派/执行引导；用 UI 测试验证零 Run 不再隐藏整个执行区。
- [x] 2.5 实现手动执行与权限确认 Modal，以当前标题和描述构造 prompt，只有显式确认才传 authorized/inPlaceAuthorized；测试 coalesced 打开既有 Run、重复点击不增 Run、取消确认不授权。
- [x] 2.6 补齐执行反馈的中英文 locale，运行 `test/i18n-contract.test.ts`、`test/locale.test.ts` 和任务 UI 测试，确认 Run ID、模型 ID、标识与用户内容保持原值。

## 3. 任务页高密度布局

- [x] 3.1 将 IssueListView 改为标题/状态/优先级/负责人/最新运行五列，标题与标识同行、长标题省略且其余单元格单行；添加组件测试验证列标题、负责人映射和 latestRun 深链接。
- [x] 3.2 让看板复用 latestRun 摘要并保持列表/看板状态一致；测试切换视图、状态更新和 Run 事件后无旧值回退。
- [x] 3.3 将任务创建与详情的原生单选迁移到共享 Select，创建 Modal 使用统一 footer 和宽屏三列状态/优先级/负责人；运行 shared-ui、issue-i18n 和创建表单测试。
- [x] 3.4 在 `src/client/styles.css` 的 issues/shared 分区实现弹性标题列、紧凑固定列、宽屏单排筛选和列表内部横向滚动；运行 `test/visual-contract.test.ts` 并确认未新增任务页 CSS。
- [x] 3.5 更新视觉 fixtures 和几何断言，检查五列 top 坐标、标题宽于其他列、筛选一排、375px 页面无横向溢出及旧 fixture 缺少 latestRun 时不误报“从未运行”。

## 4. 留档映射与发布同步

- [x] 4.1 更新本次 overlays 的 `upstream/manifest.json` 哈希和测试映射，运行 `npm run upstream:check`；确认未修改 `upstream/` 镜像、`thirdparty/` 或 `docs/how-to-build-a-dsh-plugin.md`。
- [x] 4.2 更新 README 的任务五列、latestRun、创建结果和手动执行说明，核对自动执行与手动执行的规则差异及验收证据表述。
- [x] 4.3 按 0.x MINOR 递增 MulticaPlugin 版本，在插件目录同步 lockfile 版本，运行 `npm run build` 重建 `lib/` 并检查相关发布文档引用。

## 5. 集成与真实 DSH 验收

- [x] 5.1 联合运行任务、收件箱和团队 UI 测试以及完整 `npm test`，确保 event source、QueryClient、计时器和全局 DOM 均清理；若复现测试结束后的 `window is not defined`，修复本次涉及测试生命周期后再验收，不只保留孤立重跑结果。
- [x] 5.2 使用真实 Host + fake CLI 新建可分派任务，等待 queued → dispatched/running 并核对 prompt、Run 快照、Issue 状态和事件，全程不 reload；另测离线恢复、blocker/终态拒绝与 coalesced。
- [x] 5.3 在真实 DSH Web 以 `runVisualCheck({ requireMatrixPass: true })` 跑完整双语深浅主题响应式矩阵，断言 failures 为空并检查五列单行、筛选一排、Modal 和执行区。
- [x] 5.4 在真实 DSH Web 执行“创建未分配 → 分派 Agent → 手动执行 → 查看 transcript → 重复执行 coalesced”闭环，以及“创建已分配 → 自动 queued/running”闭环；以 Host 查询和 UI 共同验收。
- [x] 5.5 在 `MulticaPlugin/` 运行 `npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`，检查 `git status` 并清理本次不需交付的临时报告，保留既有用户改动。

## Workflow follow-up

- 全部验收通过且用户确认实施后，执行 `openspec archive fix-multica-issue-execution`。
- 归档后核对 delta 正确合入 `openspec/specs/`，并再次运行严格校验。
