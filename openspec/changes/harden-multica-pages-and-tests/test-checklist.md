# 测试用例清单（test-checklist）

原则：**先补会失败的断言，再改实现**。每条已核实缺陷至少一个能捕获它的回归用例；修正已知假绿；不降低现有 243 项覆盖。行号来自快照（2026-12-25 09:17–09:30），实施前必须重新定位。

## 0. 必须先修正的假绿

| ID | 位置 | 问题 | 修正方式 |
| --- | --- | --- | --- |
| TEST-01 | `test/issue-execution-ui.test.ts:189-207` | `create another preserves prior outcomes and opens a run without dispatching again` 点击的是 DOM 中先出现的详情面板 `Open run`（创建对话框经 portal 挂在 body 末尾），且 `[role="dialog"] !== null` 在点击前已被仍打开的创建对话框满足——无法证明转录已打开 | 断言转录弹窗的可访问名称或 `Close run transcript` 关闭按钮出现，并确认创建对话框已关闭；覆盖 ISS-01 的"详情已挂载"路径 |

## 1. Host

| ID | 目标文件 | 用例 | 覆盖缺陷 |
| --- | --- | --- | --- |
| TEST-02 | `test/issue-delete.test.ts` | 插入带 `run_workdirs` 行的运行与磁盘附件/worktree 后删除任务：断言删除成功、关联行清空、磁盘产物被移除；断言缺少确认时返回 `confirmation_required` 而非 500 | HOST-01、HOST-11 |
| TEST-03 | `test/claude-adapter.test.ts` / 新增 | `filterClaudeArgs(['--dangerously-skip-permissions','--allowedTools','--add-dir'])` 全部进入 blocked；`agent.create/update` 后 `custom_args_json` 不含这些标志；各 Provider 屏蔽集合对同类提权标志一致 | HOST-02 |
| TEST-04 | `test/process.test.ts` / 各 adapter | 子进程立即退出后 `stdin.write` / `stdin.end()` 不产生未捕获异常，运行以可见失败结束、Host 继续处理其他运行；大帧写入触发异步管道错误同理 | HOST-03 |
| TEST-05 | `test/provider-registry.test.ts` / `test/dsh-adapter.test.ts` | `dsh` 不在 PATH 但磁盘回退命中时：probe 为 online 且 execute 使用解析出的 `executablePath`（用记录 spawn 参数的 fake 断言） | HOST-04 |
| TEST-06 | `test/agent-bridge.test.ts` | `issue.status` 同 requestId 二次调用返回完整任务结果而非 `{}`；断言幂等表存的是真实结果 | HOST-05 |
| TEST-07 | `test/outbox.test.ts` | 构造超过保留阈值的发件箱与运行事件后执行清理 effect，断言被裁剪且未拉取窗口受保护 | HOST-06 |
| TEST-08 | `test/scheduler.test.ts` / `test/host-lifecycle.test.ts` | `stop()` 后不再认领新排队运行；`stopAll` 抛错时 `scheduler.stop` / `routes.dispose` / `database.close` 仍执行且定时器与连接被释放 | HOST-07 |
| TEST-09 | `test/secrets.test.ts` | 先 `persist:true` 再 `persist:false`（含 `deleteKeys`）：`loadAgentEnv`、`describeAgentEnv` 与运行注入都反映新值，被删除的键不再出现 | HOST-08 |
| TEST-10 | `test/run-retry.test.ts` / `test/tools.test.ts` | 仅由模型传入 `recoveryConfirmed: true` 不得跳过进程检查；原进程仍存活时拒绝重试；API 对 `processCleanupConfirmed=false` 返回 `process_cleanup_unconfirmed` | HOST-09 |
| TEST-11 | `test/provider-registry.test.ts` | `models()` 与 `applyProbe` 并发后 probe 字段（状态/版本/目录状态）不被陈旧快照覆盖；超时后发现进程被取消或回收 | HOST-10 |
| TEST-12 | `test/api-route.test.ts` | `issue_not_found`→404、`confirmation_required`→409、`revision_conflict`→409 并保留 `retryable`；未知错误响应不含 SQL 片段或绝对路径；超过上限的请求体在读取完整请求体前被拒绝 | HOST-11 |
| TEST-13 | `test/run-service.test.ts` / `test/run-retry.test.ts` | 并发 cancel + finalize 后 revision 单调递增；任务已取消或完成时，排队与自动重试的运行不被认领执行 | HOST-12 |
| TEST-14 | `test/host-lifecycle.test.ts` | `recoverDue` 拒绝时被捕获记录，不产生未处理 rejection | HOST-13 |
| TEST-15 | `test/jobs.test.ts` | 运行进入终态后 `projections` 不再持有该 runId | HOST-14 |
| TEST-16 | `test/run-service.test.ts` | 单任务超过 200 条运行且最早的运行仍活跃时，`activeForIssue` 与 `cancelIssue` 仍能看到它 | HOST-15 |
| TEST-17 | `test/database.test.ts` / `test/transactions.test.ts` | 产生外键违规的迁移不得写入 `schema_migrations`；`ROLLBACK` 抛错时原始异常仍被保留；kimi 临时目录在同步抛错时被清理 | HOST-16 |

## 2. 客户端外壳、共享控件与数据层

| ID | 目标文件 | 用例 | 覆盖缺陷 |
| --- | --- | --- | --- |
| TEST-18 | `test/event-source.test.ts` | `issue.commented`/`issue.mentioned` 使 `activity` 失效；`attachment.created`、`project.created`、`label.created` 使对应查询失效；`issue.updated`/`issue.deleted` 使 `inbox` 失效；映射键必须都能对应 Host 实际事件（无死键）；`stop()` 中止在途请求不触发 `onError`；`stop()→start()` 竞态不抛错；无缓存快照时乐观回滚生效；`isVisible` 切换轮询间隔 | CLI-05、CLI-06、CLI-08、CLI-18 |
| TEST-19 | 新增 `test/run-events.test.ts`（当前 `useRunEvents` 零覆盖） | 切换 run/工作区时旧请求不改写新 run 的 `error`/`pending`；主动中止不产生可见错误；分页 `hasMore`、`reset`、事件上限裁剪 | CLI-06 |
| TEST-20 | `test/tool-ui.test.ts` / `test/client-shell.test.ts` | 意图早于工作台挂载时仍被应用；确认失败后后续心跳重发确认且不重复应用；`stop()` 后在途心跳不投递、不 `selectPanel`、不确认 | CLI-01、CLI-04、CLI-12 |
| TEST-21 | `test/shell-navigation.test.ts` | 工作区列表未就绪时到达的意图在就绪后完成切换与导航；`workspace.switch` 被拒绝时显示错误、无未处理拒绝、选择控件与后续查询一致；`localStorage` 抛错不影响流程 | CLI-02、CLI-07 |
| TEST-22 | `test/multi-select.test.ts` | 不 stub 高度时的真实弹层高度（选项少时贴合内容）；在搜索框输入空格不被吞；Tab 可聚焦并激活全选/清空；点击选项后方向键/Enter/Escape 仍作用于弹层且 Escape 不关闭父弹窗；`aria-activedescendant` 正确 | CLI-03、CLI-09、TEAM-09、STY-13 |
| TEST-23 | `test/model-picker.test.ts` | Escape/外部点击/Tab 关闭后重开 `query` 已清空且默认项可见；弹窗内不被滚动容器裁剪并使用 popover 层级；模型列表收缩时 `activeIndex` 不越界；不在当前模型 `efforts` 中的 `reasoningEffort` 不会被提交 | CLI-10、CLI-14、TEAM-14 |
| TEST-24 | `test/shared-ui.test.ts` | 弹窗初始焦点落在正文第一个可用控件；隐藏/禁用/`aria-hidden` 节点不进入焦点陷阱；默认无障碍标签为本地化文案 | CLI-13、STY-12 |
| TEST-25 | `test/visual-contract.test.ts` | 硬编码色断言覆盖令牌区与暗色覆盖块（人为加入硬编码色时失败）；暗色语义色走 alias 链；组件区无裸 `z-index` 与离刻度字号/间距；窄面板 + 宽视口下容器断点生效 | STY-01…STY-11、STY-14、STY-15、TEAM-13 |
| TEST-26 | `test/i18n-contract.test.ts` | 扫描范围扩展到 `.ts` 与组件默认参数文案；校验模板动态键（`team.*`、`run.outcome.reason.*`、`error.code.*`、`toolview.action.*`）在两份词典中都存在；占位符同时识别 `{{x}}` 与 `{x}` | INB-02、INB-04、TEAM-15、CLI-15 |
| TEST-27 | `test/locale.test.ts` | 未知 code 与无 code 的回退路径；英文 `count=1` 缺 `_one` 时不回退复数模板；`has()` 对原型键返回假；zh 缺键产生告警 | CLI-15、CLI-20 |
| TEST-28 | `test/connection-client.test.ts` | 网络失败与非 JSON 响应映射为可重试的宿主不可用错误并显示对应文案 | CLI-11 |
| TEST-29 | 新增 Markdown 用例 | 外链不以宿主窗口顶层导航打开；远程图片不自动加载 | CLI-17 |
| TEST-30 | `test/build.test.ts` / `test/client-shell.test.ts` | 重复 apply 更新样式内容；旧实例晚于新实例释放时不删除新实例依赖的样式标签 | CLI-19 |

## 3. 页面

| ID | 目标文件 | 用例 | 覆盖缺陷 |
| --- | --- | --- | --- |
| TEST-31 | `test/inbox-ui.test.ts` / `test/inbox-pagination.test.ts` / 新增 | 撤销后恢复选中与详情（不只是行恢复）；偏好行显示本地化标签（断言文本）；通知类型标签与正文在中文界面不出现原始键或英文句子；类型筛选覆盖全部类型；真实焦点下归档后快捷键继续可用；未读状态对辅助技术可感知；标签页键盘与 ARIA 语义 | INB-01…INB-05 |
| TEST-32 | `test/issue-execution-ui.test.ts` / `test/issue-i18n.test.ts` / 新增 | 详情已挂载时点击最新运行打开转录；blocker 关联失败后不可再次创建任务且可只重试关联；从详情新建子任务时父任务受控值可见可回选；切换任务后 `replyTo`/`blockerId` 被重置；超过上限时提供加载更多或截断提示；阻塞/订阅/下载失败可见且无未处理拒绝；同一文件可重复上传；看板显示负责人姓名；评论作者显示姓名 | ISS-01…ISS-09 |
| TEST-33 | `test/team-ui.test.ts` / `test/dsh-profile-ui.test.ts` / `test/run-transcript.test.ts` / `test/squad-service.test.ts` | Squad 取消→丢弃→重开不复活旧值且不重复弹确认；归档失败在确认弹窗内可见；负责人已归档时不可提交；编辑 `persistent:false` 的 Agent 时开关初值与提交正确；`agent_name_exists` 等错误显示具体文案；切换 Runtime 后 bundle/确认/提示不残留；安装后未上线需重新确认；`agents.isError` 显示错误与重试；`leaderUnavailableReason` 本地化；转录长列表滚动与展开行不错位；Fresh retry 双击只产生一个运行 | TEAM-01…TEAM-15 |

## 4. 验收与门禁

- 单测：`npm test` 全绿且用例数增加；`npm run typecheck` 通过。
- 门禁：`npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`、`npm pack --dry-run`。
- 视觉：`runVisualCheck({ requireMatrixPass: true })` 覆盖合并后的全部场景 × 深浅主题 × 中英文 × 375/520/640/900/1280px，断言 failures 为空；样式一致性修复后必须重跑并更新 README 的矩阵描述。
- 不以单测替代真实 DSH 验收；真实外部模型 smoke 仍属 `integrate-multica-plugin` 的未完成项，本变更不替代。
