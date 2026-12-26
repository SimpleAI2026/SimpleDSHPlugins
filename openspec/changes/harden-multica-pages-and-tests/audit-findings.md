# 审计发现（audit-findings）

## 0. 快照、范围与可信度

- **审计对象**：`MulticaPlugin/`（`dsh-multica-plugin`），三层全覆盖：`overlays/packages/**`（随包页面）、`src/client/**`（外壳/共享控件/样式/数据层）、`src/host/**`（Host 实现与迁移）。
- **快照时间**：2026-12-25 09:17–09:30（CST）。审计期间工作区被并发修改（`refine-multica-header-workspace` 实施中：版本升到 `0.6.0`、新增 `scripts/e2e-workspace.mjs`、改写 `README.md` / `styles.css` / `MulticaShell.tsx` / `locale/*.json` 等 24 个文件）。**所有 `path:line` 在实施前必须重新定位。**
- **门禁基线**（审计时实测）：`npm run typecheck` 通过；`npm test` 243 项全过、0 失败；`npm run upstream:check` / `check:build` / `check:bundle` 全部通过。**结论：缺陷都在未被断言覆盖的路径上，必须先补断言再改行为。**
- **方法**：四个只读审计面（收件箱/任务页面、团队/运行时页面、客户端外壳与样式、Host 实现）+ 四个独立复核面。复核逐条判定 `CONFIRMED` / `PARTIALLY CORRECT` / `REFUTED`，并要求按当前文件内容重新取证。
- **复核汇总**：共 72 条主张，**0 条 REFUTED**；10 条 PARTIALLY CORRECT（措辞或影响被夸大，已按复核结论下调）；其余 CONFIRMED。严重度以复核后的判断为准。
- **未验证的运行时前提**（静态不可证）：Claude CLI 对后置 `--dangerously-skip-permissions` 与前置 `--permission-mode` 的优先级；DSH 宿主是否注册 `unhandledRejection` / `uncaughtException` 处理器；宿主连接层是否在缓冲前限制请求体；DSH Web 容器是否拦截顶层导航。相关条目已标注。
- **未作为缺陷的项**（复核确认）：迁移编号重复（两个 `0002_*`、两个 `0003_*`）——`database.ts` 以完整文件名作版本键并按字典序应用，运行期无冲突；`RunRecoveryService` 对 `pid=null` 的 dispatched run 判为 blocked——`test/recovery.test.ts` 显式断言该保守行为；`permissions.confirm` 默认 fail-closed——已有审计授权路径与测试。

## 1. Host 实现（16 条）

| ID | 位置（快照） | 问题 | 严重度 | 复核 | 修复方向 |
| --- | --- | --- | --- | --- | --- |
| HOST-01 | `src/host/modules/issue/service.ts:369-388`；`migrations/0003_run_workdirs.sql:2`；`src/host/db/database.ts:92`；`src/host/agent/workdir.ts:213` | `issue.delete` 从不删除 `run_workdirs`，该表 `run_id` 外键无 `ON DELETE CASCADE` 且连接开启 `foreign_keys=ON`；曾准备过 workdir 的任务删除必然 `FOREIGN KEY constraint failed` 回滚，任务永久删不掉。附件文件与 worktree 目录也不清理。`test/issue-delete.test.ts` 只插 `runs` 不插 `run_workdirs`，掩盖该路径 | 高 | CONFIRMED | 同一事务内显式删除 `run_workdirs`，提交后清理磁盘产物 |
| HOST-02 | `src/host/agent/providers/claude-protocol.ts:34-38,61-70`；`modules/team/agent-service.ts:116-122,185,211`；`agent/supervisor.ts:132`；对照 `providers/antigravity.ts:17` | `filterClaudeArgs` 只屏蔽 `-p/--include-partial-messages/--strict-mcp-config` 与 8 个带值标志，`--dangerously-skip-permissions`、`--allowedTools`、`--add-dir` 原样透传并落库；默认权限模式下即可绕过权限闸门。antigravity 已屏蔽同类标志 | 高（含运行时前提） | CONFIRMED | 屏蔽提权标志 + 各 Provider 屏蔽集合一致性测试 |
| HOST-03 | `src/host/agent/process.ts:101-135`；写入点 `providers/claude.ts:18-21`、`acp-client.ts:140-142`、`codex-rpc.ts:60-61`、`dsh.ts:66-69,288,348`、`command.ts:35,45-46` | 全仓无 `child.stdin.on('error')`。无保护路径为裸 `.end()`、裸 `.write()` 以及 `write()` 返回 true 或 drain 之后的迟到错误 | 中 | PARTIALLY CORRECT（`once(stdin,'drain')` 会临时挂 error 监听并 reject，不是"写入即未处理"；是否终止宿主取决于宿主处理器） | spawn 后立即为 stdin 挂 `error` 监听，写入与等待 drain 同时竞速 error/close |
| HOST-04 | `src/host/index.ts:98`；`providers/registry.ts:64-84,94-101,234-238,261,291`；`providers/types.ts:5-23`；`providers/dsh.ts:217-226` | `executable('dsh')` 在 PATH 缺失时回退磁盘路径并写入 `runtimes.executable_path`，`models()`/`installProfile()` 都接受 `executablePath`，但 `ProviderExecutionInput` 无该字段、`execute` 固定用构造参数 `'dsh'`；桌面环境下探测在线却所有 run 以 ENOENT 失败 | 高 | CONFIRMED | `ProviderExecutionInput` 增加 `executablePath`，supervisor 从 runtime 行传入 |
| HOST-05 | `src/host/agent/bridge/service.ts:49-59`；`db/transaction.ts:73-87` | `issue.status` 分支未 `await` 异步 `issues.update`，同步 `withIdempotency` 把 `JSON.stringify(Promise)` 即 `"{}` 存入幂等表；同 requestId 重放返回空对象。`issue.comment` 用同步 `addInTransaction` 不受影响 | 中 | CONFIRMED | 在单个 `host.write` 事务内完成更新并记录幂等 |
| HOST-06 | `src/host/db/outbox.ts:70-81`；`modules/run/service.ts:290-319`；`src/host/index.ts:145-153` | `pruneOutbox` 只有测试引用、无生产调用；每条归一化 provider event 都写 `run_events` + `event_outbox`，只随任务删除清理 | 低-中 | CONFIRMED（真实影响是无界存储增长；`(workspace_id, seq)` 索引存在，"拉取退化"缺乏依据） | 在清理 effect 中按保留阈值调用 |
| HOST-07 | `src/host/index.ts:202-209`；`modules/run/scheduler.ts:116-139`；`agent/supervisor.ts:66-67,287-303` | dispose 顺序为先 `stopAll()` 后 `scheduler.stop()` 且无 `try/finally`：期间调度器仍在认领、`execute` 无 stopping 守卫、`idle()` 可能永久等待（`runTimeoutMs` 默认 0）；`stopAll` 12s 超时抛错后桥接/调度/路由/数据库清理全部跳过 | 中 | CONFIRMED（永久 hang 仅在特定竞态窗口成立；抛错跳过清理的机制确定） | 先原子停止认领，dispose 用 `try/finally` |
| HOST-08 | `src/host/secrets.ts:57,64-75,79-89`；`src/host/index.ts:142` | `saveAgentEnv` 以 `persisted ?? volatile` 计算新值，但读取与展示都是 `stored ?? volatile`；一旦有持久化记录，后续 `persist:false` 更新与 `deleteKeys` 只写被遮蔽的 volatile，读取、执行注入与界面仍返回旧持久值（含已删除的密钥） | 中 | CONFIRMED | 明确单一真源并让删除键生效 |
| HOST-09 | `src/host/tools/run.ts:23,67`；`modules/run/service.ts:452-467`；`modules/run/recovery.ts:66-75`；`modules/run/actions.ts:43-49` | 工具把模型参数 `recoveryConfirmed` 直接透传给 `runs.retry`，后者只做布尔判断；带进程检查的 `RunRecoveryService.retry` 全仓无调用。HTTP action 不暴露该参数，`processCleanupConfirmed=false` 的 run 经 API 永远被拒 | 高 | CONFIRMED | 删除直通，统一走 `RunRecoveryService` |
| HOST-10 | `src/host/agent/providers/registry.ts:283-317` | `models()` 在 await 前读取整行 `capabilities_json`，返回后整列写回，覆盖 await 期间 `applyProbe` 或其他 `models()` 提交的字段（lost update）；25s `Promise.race` 不主动取消发现进程 | 中 | PARTIALLY CORRECT（丢失更新成立；子进程泄漏被各 adapter 自身 5–20s 超时与清理限制，最坏约 32s） | 事务内重读并字段级合并；超时传递取消信号 |
| HOST-11 | `src/host/routes/api.ts:63-64,101-107` | catch 只特判 `AbortError` 与 `RevisionConflictError`，所有 `DomainError`/`WorkdirError` 都变成 500 `internal_error` 并原样回显 `cause.message`（可含绝对路径），丢弃 `code`/`retryable`；请求体大小检查在 `request.text()` 之后 | 中 | CONFIRMED（宿主是否在缓冲前限流无法静态验证） | 按 code 映射 4xx、保留 `retryable`、内部细节只写日志、body 前置拒绝 |
| HOST-12 | `src/host/modules/run/service.ts:335,357-368,452-467`；`modules/run/scheduler.ts:29-67` | `finalize` 在事务外读 `initial` 并以 `revision = initial.revision + 1` 写入且 WHERE 不含 revision，并发 cancel/steer/transition 可使 revision 回退；`retry` 与 `claimNext` 都不校验 Issue 终态与 `blockedCount` | 中 | CONFIRMED（`claimNext` 确实已校验 agent 归档，只有 `retry` 不查；Issue 终态两边都不查） | 事务内条件更新；retry/claim 增加 Issue 门 |
| HOST-13 | `src/host/index.ts:196-200`；`modules/inbox/service.ts:213-223` | `void inbox.recoverDue()` 与 30s 定时调用均无 `.catch`（同文件 `probeRuntimes` 有），拒绝会成为未处理 rejection | 低-中 | CONFIRMED（是否致死取决于宿主处理器） | 与 `probeRuntimes` 一致地捕获记录 |
| HOST-14 | `src/host/jobs.ts:17,32,78` | `projections` Map 只增不删，run 终态后条目保留 | 低 | CONFIRMED（仅被工具投影过的 run 会累积） | 终态时删除条目 |
| HOST-15 | `src/host/modules/run/repository.ts:166-170`；调用点 `service.ts:123,229,544-546` | `activeForIssue` 先 `list(limit: 200)` 再内存过滤活跃状态；单任务超过 200 条运行且较早一条仍活跃时，派发去重与 `cancelIssue` 剩余判断会漏判 | 低-中 | CONFIRMED | 增加按状态的服务端查询 |
| HOST-16 | `providers/kimi.ts:106-148`；`db/database.ts:63-79`；`db/transaction.ts:24-27,56-58` | (a) `mkdtempSync` 在 `try` 之外，同步抛错时 `finally` 不执行、临时目录泄漏；(b) 带 `-- multica:foreign-keys-off` 的迁移先 COMMIT 并写 `schema_migrations` 再做 `foreign_key_check`，违规迁移被记为已应用且 ROLLBACK 无效；(c) `withTransaction`/`HostDatabase.write` 的 catch 裸 `ROLLBACK` 抛错会掩盖原始异常 | 低 | CONFIRMED | (a) 立即进入 try；(b) 校验移入同一事务或写版本前；(c) ROLLBACK 包 try/catch 并保留原始 cause |

## 2. 客户端外壳、共享控件与数据层（20 条）

| ID | 位置（快照） | 问题 | 严重度 | 复核 | 修复方向 |
| --- | --- | --- | --- | --- | --- |
| CLI-01 | `src/client/index.tsx:53,58,63,70`；`app/ui-intents.ts:64-71` | `navigate` 初值为 no-op，只在工作台 `useEffect` 内赋值；心跳以 `mainSlotReady` 上报就绪，意图在挂载前到达时被 `consume()` 标记并 ack，`issueId/runId/teamSection` 全部丢弃。`test/tool-ui.test.ts` 未渲染工作台，与该路径一致 | 中 | CONFIRMED | `apply` 闭包缓存 pending 意图，就绪后按序 flush |
| CLI-02 | `src/client/app/MulticaShell.tsx:107-118` | 意图 effect 依赖仅 `[intent]`，却读取 `workspaceId`/`workspaceQuery.data`/`switchWorkspace`；工作区列表未返回时跳过切换且永不重试。表达式 `intent.workspaceId ?? workspaceId` 可写出 `...selected.undefined`（当前唯一意图生产者总会填 workspaceId，属理论风险） | 中 | CONFIRMED（undefined 键当前不可达） | 依赖补全 + 列表就绪后解析；仅用已解析 id 写存储 |
| CLI-03 | `src/client/ui/MultiSelect.tsx:105`；`styles.css:2,97-101,200` | portal 根同时挂 `.multica-plugin`（含 `height: 100%`），弹层被内联 `maxHeight: 360px` 截成恒定高度，选项很少时也撑满并使翻转更早触发。测试固定 stub `height: 320` 测不出 | 中 | PARTIALLY CORRECT（"总是向上翻转"夸大，翻转取决于触发器位置） | 不挂根布局类或显式 `height: auto` |
| CLI-04 | `src/client/app/ui-intents.ts:45-58,83-87`；`src/host/tools/ui-intents.ts:35` | `consume()` 先 `consumed.add` 再发 ack，失败只 `return`；后续心跳仍返回同一意图，但 `consume` 与 `handleMetadata` 都因 `consumed` 直接返回，Host `pending` 永不清空 | 中 | CONFIRMED | 应用去重与确认重试分离 |
| CLI-05 | `src/client/api/event-source.ts:97-111`；host 事件 `comment-service.ts:113,127`、`attachment-service.ts:62`、`catalog-service.ts:63,86`、`issue/service.ts:227,386` | `EVENT_QUERY_ROOTS` 以事件根为键：`issue.commented` 只失效 `issues/issue` 不含 `activity`，`comment` 是死键，`attachment`/`project`/`label` 无映射，`issue.updated/deleted` 不失效 `inbox`（收件箱行投影任务状态） | 中 | CONFIRMED | 按完整事件类型映射并删除死键 |
| CLI-06 | `src/client/api/event-source.ts:63-66,86-89`；`src/client/api/run-data.ts:62-65,85,89-92` | `stop()` 中止在途拉取后无条件 `onError`，把中止写成可见错误；`run-data` cleanup 把 `controller.current` 置 null，旧请求的 `!controller.current?.signal.aborted` 恒真仍 `setError`，旧 `finally` 还会清掉新 run 的 `pending` | 中-高 | CONFIRMED（卸载时 `setError` 不可见，可见错误发生在切换 run/工作区或保持挂载时） | stopped/aborted 不上报；局部 controller + generation |
| CLI-07 | `src/client/app/MulticaShell.tsx:120-123,145` | `switchWorkspace` 的 `await call('workspace.switch')` 无 catch（`try/finally` 只保证 invalidate），顶部 Select 与意图路径产生未处理拒绝且无错误提示；`localStorage.setItem` 也无保护 | 中 | PARTIALLY CORRECT（`WorkspaceCreateDialog` 的创建路径已有 try/catch，静默问题仅限顶部 Select 与意图路径） | 捕获并显示错误、保持当前工作区一致 |
| CLI-08 | `src/client/api/event-source.ts:128,134` | `optimisticUpdate` 用 `setQueryData(snapshot)` 回滚，而 TanStack Query 对 `undefined` 写入直接跳过；更新前无缓存时回滚是 no-op，乐观值残留 | 中 | CONFIRMED（`finally` 的 invalidate 会重取，残留是"重取完成前"） | `snapshot === undefined` 时用 `removeQueries` |
| CLI-09 | `src/client/ui/MultiSelect.tsx:105,110`；`ui/Modal.tsx:52` | 键盘处理挂在弹层根、选项是无 `tabIndex` 的 `div` 且无 `onMouseDown` 阻止默认；点击选项后焦点移到 `body`，键盘失效，在弹窗内按 Escape 会命中 Modal 的 document 监听关闭整个弹窗。jsdom 的 click 不移动焦点，测试测不出 | 中-高 | CONFIRMED | 选项 `onMouseDown` preventDefault 保持输入框焦点 |
| CLI-10 | `src/client/ui/ModelPicker.tsx:90-111`；`styles.css:591,413` | 下拉使用容器内 `position: absolute; z-index: 100`，在 `.multica-modal-body`（`overflow: auto`）内被裁剪或撑出滚动区，无翻转，且绕过 `--multica-z-popover` | 中 | PARTIALLY CORRECT（`.multica-team-content` 不是祖先，表单经 Modal portal 到 body） | 与 MultiSelect 一致用 body portal + fixed + 翻转 + z 令牌 |
| CLI-11 | `src/client/api/host-client.ts:32,38`；`app/locale.ts:119-127` | `transport` 与 `response.json()` 都在 try 之外，网络失败（`TypeError`）与非 JSON 响应（`SyntaxError`）没有 `code`/`retryable`，只能落到 `error.generic` | 中-低 | CONFIRMED | 包裹并映射为可重试的宿主不可用错误 |
| CLI-12 | `src/client/app/ui-intents.ts:21-40,72-81` | `heartbeat` 在 await 后不重新检查 `stopped`，停止后仍投递意图、`selectPanel` 并 ack；`stop()` 不使在途 `inFlight` 失效，`start()` 可能复用旧 promise | 中-低 | CONFIRMED | await 后检查 stopped；用 generation 使旧 inFlight 失效 |
| CLI-13 | `src/client/ui/Modal.tsx:30-31,65-66` | 初始焦点取 DOM 顺序第一个可聚焦元素即标题栏关闭按钮；`focusable()` 只过滤 `disabled`，不过滤 `hidden`/`display:none`/`aria-hidden`/`visibility:hidden`。测试只断言焦点在 dialog 内 | 中-低 | CONFIRMED | 正文内首个可用控件优先 + 可见性过滤 |
| CLI-14 | `src/client/ui/ModelPicker.tsx:53-55,58-62,77-78` | 只有 `choose()` 清空 `query`，Escape/外部点击/Tab 关闭路径不清；重开保留旧过滤并隐藏 "Runtime default" | 低-中 | CONFIRMED | 统一 `close()` 清空 query |
| CLI-15 | `src/client/app/locale.ts:119-127`；`locale/*.json`（`error.code.*` 实为 9 个） | `errorMessage` 只查固定 map 与 `error.code.*`，未命中即 `error.generic`，从不使用 Host `message`；`workspace_not_found`、`agent_name_exists`、`reasoning_effort_unavailable`、`invalid_workdir`、`runtime_unavailable`、`squad_name_exists`、`squad_member_unavailable`、`run_cancellation_pending`、`run_active` 等均未覆盖 | 中 | CONFIRMED | 补齐高频 code，未命中回退脱敏 message |
| CLI-16 | `src/client/app/WorkspaceCreateDialog.tsx:46`；`src/host/modules/workspace/service.ts:116` | slug 冲突提示靠 `code === 'internal_error'` + 英文消息正则；Host 文案或错误码变化即静默退化为 generic，测试复刻同一英文串所以恒过 | 低-中 | CONFIRMED | Host 返回结构化冲突码与字段 |
| CLI-17 | `src/client/ui/Markdown.tsx:5`；使用处 `comment-card.tsx:11`、`issue-detail.tsx:138`、`comment-input.tsx:50` | 无 `components`/`urlTransform`，agent 可控内容的外链以默认导航打开、远程图片自动加载（隐私/追踪面） | 中 | CONFIRMED（宿主是否拦截顶层导航未实测） | 自定义 `a`/`img` 限制导航与远程加载 |
| CLI-18 | `src/client/api/event-source.ts:30-34,64,89`；`api/multica-data.ts:69-84`；`api/run-data.ts:81-86` | 两个 hook 都没传 `isVisible`，`hiddenPollMs` 永不生效；`stop()` 置 `controller = null` 后 `stop()→start()` 竞态可能读取 `null.signal` 抛错进 `onError` | 低-中 | CONFIRMED | 传入基于 `visibilityState` 的 `isVisible`；pull 使用局部 controller |
| CLI-19 | `src/client/index.tsx:33-43` | `installStyle` 命中已存在标签时返回空 disposer 且不更新 `textContent`，旧实例的 `() => tag.remove()` 仍可删掉新实例依赖的样式；热重放保留旧 CSS | 低-中 | CONFIRMED（是否触发取决于宿主插件生命周期顺序） | 每次 apply 更新内容并按所有权/引用计数移除 |
| CLI-20 | `src/client/app/locale.ts:70-74,109` | 英文复数回退的三元两侧同为 `'other'`（死分支）；`has` 用 `in` 会命中原型键；zh 缺键静默回退英文无告警 | 低 | PARTIALLY CORRECT（原型键崩溃在现有 `enum.`/`error.code.` 前缀调用下不可达） | 修三元、`Object.hasOwn`、缺键告警 |

## 3. 收件箱页面（5 条）

| ID | 位置（快照） | 问题 | 严重度 | 复核 | 修复方向 |
| --- | --- | --- | --- | --- | --- |
| INB-01 | `overlays/.../inbox/components/use-leave-inbox-row.ts:61-70`；`inbox-page.tsx:163-166,176` | `undo()` 先 `onSelect(itemId)` 再刷新，此时 `rows` 仍是归档后的列表；`inbox-page` 的清除 effect 因该 id 不在 `rows` 且 `listQuery.isPending` 为假而把选中置空。测试只断言行恢复 | 中 | CONFIRMED | 先刷新再选中，或把待恢复 id 视为刷新期间的有效选中 |
| INB-02 | `inbox-page.tsx:107`；`src/host/modules/inbox/service.ts:329-338`；`locale/*.json:243-249,465-471` | Host 偏好键为 `comments/mentions/assignments/status_changes/properties/agent_failures/blockers_done`，locale 键为 `new_comment/mentioned/issue_assigned/status_changed/field_changed/task_failed/blockers_done`；只有 `blockers_done` 命中，6 项在中英文界面都显示原始标识符。测试只断言复选框数量与勾选态 | 中 | CONFIRMED | 键集合对齐 + 断言标签文案 |
| INB-03 | `inbox-page.tsx:241`；`inbox-list-item.tsx:16-17` | 快捷键挂在不可聚焦的 `<section>`；归档等操作使聚焦行卸载、焦点落回 `body`，`j/k/e/h/u/z` 失效直到重新点击列表。未读圆点 `aria-hidden` 且无替代文本。测试直接向 `.multica-inbox-detail` 派发 keydown，绕过真实焦点 | 中 | CONFIRMED | roving tabindex / 焦点移到后继行；暴露未读语义 |
| INB-04 | `src/host/modules/inbox/service.ts:93,105,109,113`；`inbox-list-item.tsx:11,19`；`inbox-page.tsx:251` | `priority_changed` 无 locale 键（界面回退原始键）；通知 `body` 硬编码英文（`Assigned to you`、`Status: …`、`… changed`、`Waiting tasks ended`）在中文界面不翻译；类型筛选缺 `status_changed`/`priority_changed`（也缺 `issue_snoozed`） | 低 | CONFIRMED | 统一类型名与筛选集合；正文改为按类型存参数、前端本地化 |
| INB-05 | `inbox-tabs.tsx:8,10` | 声明 `role="tablist"`/`role="tab"` 但三个 tab 都是普通可 Tab 聚焦按钮，无游走焦点、无方向键、无 `aria-controls`/`tabpanel` | 低-中 | CONFIRMED | 补齐 ARIA tabs 模式或改用按钮组语义 |

## 4. 任务页面（9 条）

| ID | 位置（快照） | 问题 | 严重度 | 复核 | 修复方向 |
| --- | --- | --- | --- | --- | --- |
| ISS-01 | `overlays/.../issues/surface/issue-surface.tsx:58-62`；`issues/components/execution-log-section.tsx:42,55-62` | `openRun` 只写 `localStorage` 的 `multica.run.intent.<ws>` 并 `setSelectedId`；消费 effect 依赖 `[runs, workspaceId]`。目标任务已选中时 `setSelectedId` 空操作、`runs` 引用不变，意图不被消费，转录不打开。Shell 的 `intent.runId` 走同一 key | 高 | PARTIALLY CORRECT（`runs.some` 守卫使意图不会落到无关任务；是否复现依赖 refetch 时序；假绿测试属实） | 改为显式 `selectedRunId` 状态并作为 prop 传入 |
| ISS-02 | `overlays/.../modals/create-issue-dialog.tsx:47-69`；`src/client/api/host-client.ts:26`；`src/host/modules/issue/service.ts:139,172` | 创建成功但 blocker 关联失败时对话框不关闭、不清空、提交恢复可用；每次 `call` 生成新 requestId，再点 Create 会创建第二个任务并再次派发运行 | 高 | CONFIRMED | 创建成功后进入只读"已创建"状态，只允许重试关联 |
| ISS-03 | `create-issue-dialog.tsx:34,84` | 父任务 `value={parentId}` 初值来自 `parentIssueId`，但选项 `filter(item => item.id !== parentIssueId)` 把当前父项排除；受控值无对应 option（显示空白），用户看不到也无法回选当前父任务 | 中 | CONFIRMED（显示为空白而非首项；父候选还受 ISS-06 的 200 条限制） | 移除过滤或固定保留当前父项 |
| ISS-04 | `issue-surface.tsx:101`；`issue-detail.tsx:53-54,61-63,141,145`；`src/host/modules/issue/comment-service.ts:82-83` | `IssueDetail` 无 `key`，切换任务时只重置 description/lastOutcome/error，`replyTo` 与 `blockerId` 保留上一任务的值：会把旧 blocker 加到新任务，回复旧评论会被 Host 以 `comment_parent_not_found` 拒绝。`inbox-page.tsx:273-275` 同样无 key | 中 | CONFIRMED | 按 `issueId` 重置或加 `key` |
| ISS-05 | `issues/components/board-view.tsx:33`；对照 `list-view.tsx:46-47`；`issue-surface.tsx:99` | 看板卡片显示 `enumLabel('assigneeType')`（"智能体/成员"）而非负责人姓名，`IssueBoardView` 未接收 `assignees`；列表视图正确解析名称 | 中 | CONFIRMED | 传入同一份负责人数据并复用解析逻辑 |
| ISS-06 | `issue-surface.tsx:35,74`；`issue-detail.tsx:50`；`create-issue-dialog.tsx:27,84-85`；`src/client/api/multica-data.ts:17-22`；`src/host/modules/issue/repository.ts:178,186` | 固定 `limit: 200` 且不消费 `nextCursor`，工具栏仍显示真实 `total`；子任务列表与父/阻塞候选仅由前 200 条前端过滤 | 中 | CONFIRMED | 游标分页或截断提示；关联候选改服务端查询 |
| ISS-07 | `issue-detail.tsx:106-113,141,142-143` | 阻塞增删、订阅、下载均无 try/catch（对比 update/upload/delete 有），失败产生未处理拒绝且无错误提示；上传后不重置 file input，同一文件无法再次上传；`download` 未挂载 anchor 且 `click()` 后同步 `revokeObjectURL` | 中 | CONFIRMED（同步 revoke 是否导致失败依浏览器） | 统一错误处理；重置 input；延后 revoke |
| ISS-08 | `issue-surface.tsx:53`；`create-issue-dialog.tsx:62`；实际键 `api/team-data.ts:21,29,37,45,53`、`api/multica-data.ts:41` | `invalidateQueries({ queryKey: ['team', workspaceId] })` 匹配不到任何团队查询键（第二段是子资源名），失效是空操作 | 低 | PARTIALLY CORRECT（正确前缀在 `team-data.ts` 的 `invalidateTeam`，不在 `refreshExecutionQueries`） | 改用 `['team']` 或精确键 |
| ISS-09 | `issues/components/comment-card.tsx:10` | 评论作者显示 `enumLabel('assigneeType')` + `actorId.slice(0,8)`（如"智能体 1a2b3c4d"），而 `IssueDetail` 已加载 `assignees` 并传给 `CommentInput` 与列表 | 低-中 | PARTIALLY CORRECT（看板同样未使用 `assignees`；`system` actor 是否在 `useAssignees` 中未验证） | 传入负责人数据解析名称，缺失时回退短 id |

## 5. 团队与运行时页面（16 条，已合并同源项）

| ID | 位置（快照） | 问题 | 严重度 | 复核 | 修复方向 |
| --- | --- | --- | --- | --- | --- |
| TEAM-01 | `overlays/.../common/task-transcript/agent-transcript-dialog.tsx:91-94,163,170`；`styles.css:506,511,676` | 虚拟窗口按固定 `rowHeight = 44` 计算，真实行约 39px（桌面指针）且展开 `StepDetails` 后任意增长；误差累计超过 `overscan` 缓冲后出现整段占位空白与跳动 | 高 | CONFIRMED（粗指针下按钮为 44px；超缓冲后常表现为整个新视口空白） | 按实际高度测量或不虚拟化展开行 |
| TEAM-02 | `squads/components/squad-detail-page.tsx:28-34,82,100`；`squads-page.tsx:29` | detail↔edit 之间 key 不变、组件不卸载；"discard changes" 的 `onClick={onClose}` 不重置 `confirmClose` 与表单，重开编辑会复活已丢弃的值并立即再弹未保存确认 | 高 | CONFIRMED | 关闭/丢弃/保存时统一重置，或按编辑会话 key |
| TEAM-03 | `runtimes/components/runtime-detail-page.tsx:21-24,37-40,63`；`runtimes-page.tsx:38` | `bundle`/`confirmed`/`installing`/`installNotice` 为无 key 的本地 state，切换 Runtime 后残留上一个对象的安装来源、确认勾选与结果提示，可把 A 的 bundle 装到 B 而不重新确认（安装区仅在目标也是离线 dsh 时可见） | 高 | CONFIRMED | `key={selected.id}` 或按 `runtime.id` 重置 |
| TEAM-04 | `agent-transcript-dialog.tsx:139`；`src/host/modules/run/actions.ts:43-50`；`modules/run/service.ts:452-466` | "Fresh retry" 按钮无 `busy`/`disabled`，`setBusy(true)` 不阻止二次点击；host `run.retry` 无幂等、无活跃运行去重，双击创建两个运行 | 中-高 | CONFIRMED | 两个重试入口都绑定 busy；重试加幂等标识 |
| TEAM-05 | `agents/create/manual-create-agent-page.tsx:48,96-98,156-159`；`src/host/secrets.ts:56-78` | `persist` 初值恒 `true` 忽略 `agent?.environment.persistent`；`submit` 只在 values/deleteKeys 非空时才调 `agent.environment.set`。编辑 process-only Agent 时新增变量会被持久化（改变安全语义），只切换开关则"保存成功"但持久化未变 | 中-高 | CONFIRMED | 初值取已有配置；persist 变化纳入提交条件 |
| TEAM-06 | `src/client/app/locale.ts:119-126`；`locale/en.json:496-504` | 与 CLI-15 同源（`error.code.*` 实为 9 个，固定 map 另含 6 个 code），团队场景的重名、非法工作目录、等级不可用、Runtime 不可用、小队成员失效等只显示通用文案 | 中 | CONFIRMED | 见 CLI-15 |
| TEAM-07 | `runtime-detail-page.tsx:42-45,63,74`；`src/host/agent/providers/registry.ts:235`；`dsh-profile.ts:322` | 安装成功后只设置提示并 invalidate，不清空 `bundle`/`confirmed`；探测未上线时安装区仍挂载且按钮可点，下一次安装无需重新确认 | 中 | CONFIRMED | 每次尝试结束后重置确认（并视情况清空来源） |
| TEAM-08 | `squad-detail-page.tsx:68-80,107,110`；`ui/Modal.tsx:59`；`styles.css:409` | `archive()` 失败只 `setError` 且不关闭确认弹窗；错误 Notice 渲染在页面正文而弹窗 portal 覆盖其上，弹窗内无任何失败反馈，按钮恢复可点易被误认为无效而重试 | 低-中 | PARTIALLY CORRECT（Notice 带 `role="alert"`、遮罩 36% 半透明，"完全不可见"夸大） | 错误渲染进确认弹窗，或失败时关闭弹窗并聚焦页面错误 |
| TEAM-09 | `src/client/ui/MultiSelect.tsx:82-107` | 弹层根的 `onKeyDown` 对 `` 与 Enter 都 `preventDefault` 并切换高亮项，搜索框输入空格被吞；`Tab` 直接 `close()`（未 preventDefault，弹层卸载）使全选/清空按钮键盘不可达；`close()` 默认不恢复焦点 | 中 | CONFIRMED（搜索框按 Enter 同样会切换选项） | 只对方向键/Home/End/Enter 导航，不拦截可输入字符；Tab 不关闭弹层 |
| TEAM-10 | `squad-detail-page.tsx:27,29,83,88`；`src/host/modules/team/squad-service.ts:88-94,129` | `leaderAgentId` 初值可能指向已归档 Agent，选项只来自 `activeAgents`，Save 只判断非空；提交后被 Host 以 `squad_member_unavailable` 拒绝且只显示通用错误 | 中 | CONFIRMED | 初值回退可用负责人；leader 不可用时禁用保存 |
| TEAM-11 | `agents/components/agents-page.tsx:44`；`squads/components/squads-page.tsx:28`；`runtimes/components/runtime-list.tsx:15-16` | 可点击行是 `<button role="listitem" aria-pressed>`，`listitem` 覆盖原生按钮角色且不支持 `aria-pressed` | 低-中 | CONFIRMED（键盘激活仍可用） | 保留按钮角色，用 `ul/li` 表达列表结构 |
| TEAM-12 | `squads/components/squads-page.tsx:27-29` | 只判断 `squads.isError` 与 pending，从不处理 `agents.isError`；Agent 列表失败时静默渲染空的负责人/成员选择且无错误或重试（同时失败时重试按钮只重试 squads） | 中 | CONFIRMED | 为 `agents.isError` 提供错误与重试，并禁用提交 |
| TEAM-13 | `src/client/app/MulticaShell.tsx:48-49,86-97,148`；`styles.css:523,611-622,636,642,648-649,654` | `data-layout` 由插件根元素宽度决定，但 `team-split`、`form-grid`、弹窗全屏与转录行仍绑视口 `@media`；窄面板嵌在宽窗口时得到窄页头却配两列表单与非全屏弹窗 | 中 | CONFIRMED（`data-layout` 在 <780px 即 narrow，视口单列在 ≤779px 才触发，档位不完全一致） | 窄布局规则改为 `[data-layout]` 或容器查询 |
| TEAM-14 | `agents/create/manual-create-agent-page.tsx:40,88,108-113`；`src/host/modules/team/agent-service.ts:103-110` | `reasoningEffort` 初值不按当前模型 `efforts` 校验且总是提交；目录变化后只改名字也会提交无效等级被 Host 拒绝（仅当 descriptor 存在且 efforts 不含旧值时才抛错） | 中 | CONFIRMED | 渲染与提交前按当前模型校验，无效则回退空 |
| TEAM-15 | `squad-detail-page.tsx:106`；`src/host/modules/team/squad-service.ts:35,72`；`locale/*.json:393-395` | `leaderUnavailableReason` 原始枚举直接展示（中文界面出现 `agent_unavailable`），已有 `run.outcome.reason.*` 键未复用 | 低 | CONFIRMED | 复用或新增本地化键 |

> 同源合并：团队面的"意图 effect 依赖"与"切换无 catch"分别并入 **CLI-02** 与 **CLI-07**；"暗色硬编码 + 样式契约盲区"并入 **STY-01** 与 **STY-14**。

## 6. 样式一致性清单

见 `style-checklist.md`（STY-01 … STY-16）与 `de-ai-checklist.md`（DAI-01 … DAI-14，去 AI 味减法）。其中 STY-13 与 CLI-03 同源（MultiSelect portal 高度），STY-01/02/03/14 与 CLI 层的令牌断言相关；DAI-01/02/05/06/13/14 与 STY-01…STY-08 触及同一批令牌与选择器，需同批实施。

## 7. 测试缺口与假绿

见 `test-checklist.md`（TEST-01 … TEST-32），含必须先修正的假绿用例 `test/issue-execution-ui.test.ts:189-207`。

## 8. 实施前必须复核的事项

1. 逐条重新定位 `path:line`（工作区在审计期间被并发修改）。
2. 与 `refine-multica-header-workspace` 的合并顺序与其 3.3 / 4.1–4.4 状态。
3. HOST-02 的运行时前提（Claude CLI 参数优先级）与 HOST-03 / HOST-13 的宿主异常处理器策略，需在真实环境确认后再定最终严重度与验收方式。
4. HOST-11 的请求体上限是否已由宿主连接层限制。
5. CLI-17 的宿主顶层导航拦截行为。
