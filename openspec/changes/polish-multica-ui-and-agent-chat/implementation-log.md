# Implementation Log

## 审查修正回写（实施前）

- 已将审查 F1–F9 回写到 `specs/`、`design.md`、`tasks.md`：会话首轮绑定 Agent/Runtime（`conversation_target_mismatch`）；清理未确认历史 Run 的进程检查守卫；worktree 复用重校验 `stateDir/worktrees`；Modal inset 比较内容容器而非右对齐按钮文字；统一预检/取消/审计文案；补齐归档-only 三态、Popover `preferredWidth`、`backend.run` 登记与 `ManualCreateAgentPage` 自带 Modal 事实。
- `~/.local/bin/openspec validate polish-multica-ui-and-agent-chat --strict` → exit 0，`Change 'polish-multica-ui-and-agent-chat' is valid`。

## 1.1 基线与源码事实

### 基线（未改业务源码时）

- `npm run typecheck` → exit 0。
- `npm run upstream:check` → exit 0；`Multica upstream PASS`，features=27，mappings=138，planned=0。
- `npm test` → exit 0；tests=310，pass=310，fail=0，skipped=0，duration_ms=17491.475666。stderr 有既有 jsdom `activeElement.detachEvent is not a function` 噪音，但不影响退出码和断言。
- `git status --short -- thirdparty MulticaPlugin/upstream docs/how-to-build-a-dsh-plugin.md` 无输出；未改留档、镜像或开发规范文档。

### 八项源码事实

1. `src/host/modules/run/actions.ts` 在 `upstream/manifest.json` 中无条目。新 host action 文件 `src/host/modules/run/chat-actions.ts` 应加入 `id: "backend.run"` 的 `pluginEntries`（`service.ts` 位于该数组首项），不虚构 `files` 映射。
2. `TEST-33b` 位于 `test/team-ui.test.ts:419-431`，用 `failures.squadArchive = true` 模拟 Squad 归档失败，断言选择器为 `[role="dialog"] [role="alert"]`，核心契约是确认 Modal 留窗且错误位于 Modal 内。`agent_archive_conflict` 浏览器 mock 也采用 Modal 内 `role="alert"`。
3. `manual-create-agent-page.tsx:116-118` 外层 Fragment 内直接返回 `<Modal size="wide">`，Modal 内是 `<form id={formId} className="multica-agent-form">`；footer 使用 `<Button type="submit" form={formId}>`。它不是普通页内 form；`AgentsPage` 也是叠加条件挂载。运行时详情复用时直接挂载该组件，不再外包 Modal。
4. `src/host/modules/team/actions.ts:39-48`：`agent.archive` 与 `agent.restore` 的 input schema 均为 `.strict()` 的 `{ id: idSchema }`。service 成功返回 `{ agent, ... , unchanged }` 结构。
5. `AgentsPage` 把 `onEdit={() => setMode('edit')}` 传给 `AgentDetailPage`（其 prop 名为 `onEdit`），编辑表单在 `agents-page.tsx:49-58` 叠加渲染，`selected` 来自当前 `visible`。`AgentDetailPage` 内已用 `runtimes.find(item => item.id === agent.runtimeId)` 求出 `runtime`，可透传给 Chat。`RuntimeDetailPage` props 为 `{ runtime, locale, call?, workspaceId? }`；`RuntimesPage:38` 已传 `call` 和 `workspaceId`，组件内部使用这两者的可选逻辑时需保持兼容。
6. `WorkdirError(code, message, retryable = false)` 第三参为 `retryable`，默认 false。`HostDatabase.read<T>(read: (db: DatabaseSync) => T): T` 是同步直接调用（非异步锁包装）；`HostDatabase.write` 才串行队列和 `BEGIN IMMEDIATE`。
7. `styles.css:411` 在 `.multica-modal` 上定义 `width: min(680px, 100%)`，没有单独 `.multica-modal-default` 宽度规则，因此 default 实际宽 680px。`.multica-modal-confirm` 为 460px，`.multica-modal-wide` 为 960px。
8. `TEST-33b` 已存在。词典已有 `common.confirm`（确认/Confirm）、`common.cancel`（取消/Cancel）、`common.back`（返回/Back）和 `common.closeDialog`。

## 1.2 Host RED（旧业务代码）

- 新文件 `test/chat-host.test.ts` 已先创建并登记到 `backend.run.tests`，`npm run upstream:check` 通过。
- 初次运行后修正一处测试参数显式类型（`ProviderExecutionInput`）；随后 `npm run typecheck` exit 0，确保失败非类型/语法问题。
- `node --test test/chat-host.test.ts` → exit 1，tests=4，pass=0，fail=4：
  1. 无 Issue completed 结算抛 `issue_not_found`（code 明确）。
  2. 同会话两条 queued 一次 `scheduler.tick()` 认领数为 2（期望 1）。
  3. 同会话第二轮 `prepare` 返回另一条 `.../run/<不同 run id>` 路径，未复用首轮 worktree。
  4. chat Run 调用 `bridge.start` 1 次（期望 0），随后才进入既有 Bridge 环境注入分支。

## 1.3 UI / Chrome RED（旧业务代码）

- Node：`node --test --test-name-pattern="attachment upload trigger|Select does not nest" test/issue-execution-ui.test.ts test/shared-ui.test.ts` → exit 1，2/2 失败：
  - 上传入口 `.multica-upload` 内 `button` 为 null（实际是 `<label class="multica-btn multica-upload">`）。
  - `Select` 包在外层 label 时 `label label` 数量为 1（期望 0）。
- Chrome：`npm run test:e2e:workbench -- polish-modal-inset polish-agent-archive-failure polish-inbox-unselected-layout polish-related-link-borders` → exit 1，4/4 interaction 失败；失败截图与报告由脚本写入 `MulticaPlugin/.cache/e2e/visual/`：
  - `polish-modal-inset`：title left=427、field/Notice left=411，相差 16px。
  - `polish-agent-archive-failure`：归档失败后 Modal 内没有 `[role="alert"]`（旧代码关闭确认窗并把错误放到页面层）。
  - `polish-inbox-unselected-layout`：list 为 `{x:56,y:54,width:1224,height:486}`，empty 为 `{x:56,y:540,...}`，确实上下叠两行。
  - `polish-related-link-borders`：相邻 `.multica-related-link` 均为 `{top:1,bottom:1}`，相邻形成 2px 双线。

## 2.1–2.6 Host 对话运行层

- 2.1：`RunService.finalize` 对 `triggerType==='chat'` 禁自动重试，completed/failed/cancelled 的 Issue 评论、状态、失败通知均按 `issueId` 守卫。新增 2 个 2.1 测试组通过；`run-service/run-retry/recovery/permissions` 16 项既有测试通过；typecheck 0。
- 2.2：新增 `src/host/modules/run/chat-actions.ts` 并接入 `src/host/index.ts` 与 manifest `backend.run`；`RunService.sendChat` 预检在幂等前，仅创建 Run 分支进 `withIdempotency`，实现首轮 `agentId/runtimeId` 绑定（`conversation_target_mismatch`）、权限审计和 `authorizedAt` scope。新增 `run.outcome.reason.conversation_target_mismatch` 双语键。`chat.send` 3 组 HTTP 集成测试、API/权限/i18n 测试、typecheck/upstream:check 全过。
- 2.3：`RunRepository.chatRuns` 用 DESC LIMIT 子查询取最近 N 轮再升序；`chatHistory` 每轮最多 500 事件并给 `omittedEvents`；`chat.threads` 返回固定对象形状。新 UUID/跨工作区/25 轮窗口/501 事件/聚合过滤测试通过。
- 2.4：`RunScheduler` 增加 `processInspector`（默认 `LocalProcessInspector`）与 `process_cleanup_confirmed=0` 事务外检查+事务内复查；同会话 activeSibling、earlierQueued 互斥；chat 认领 UPDATE 写最新 session/`resumed`（仅 `capabilities_json.resume===true`）。新增清理未确认反例（含真实 `cancel` 返回 confirmed=false）与 FIFO/session 测试 3/3 通过，既有 scheduler/manual-dispatch/retry 14 项通过。
- 2.5：`WorkdirService.prepare` 在 canonicalize `run.workdirPath` 前处理 chat worktree 复用，复用 `original_path/actual_path/base_commit/branch` 且每轮独立 `run_workdirs`；对 `actual_path` 做 canonicalize + `stateDir/worktrees` `path.relative` 边界校验，非安全路径抛非重试 `unsafe_workdir`，目录缺失抛非重试 `conversation_workdir_missing`。supervisor 对 `WorkdirError` 使用 `code` 作为 `failureReason`，chat 跳过 Bridge start/stop 与 Bridge env。`chat-host.test.ts` 12/12 通过；workdir/supervisor/bridge/tools/i18n 21 项通过。
- 2.6：新增 `scripts/e2e-chat.mjs` 与 `npm run test:e2e:chat`，登记 `backend.run.tests`，README 命令清单已加。脚本启动真实 DSH profile + fake Claude CLI，通过浏览器同源 fetch 真实 `/api/multica`（裸 Node fetch 会被 DSH 返回 unauthorized，已按既有 e2e 会话方式处理）。fake 日志过滤 `--include-partial-messages` 以排除模型目录 probe。
- 最终命令：`npm run build` exit 0；`npm run test:e2e:chat` exit 0，输出 `Multica direct chat Host + fake CLI HTTP E2E passed (5 stages)`；证据 `MulticaPlugin/.cache/e2e/chat-e2e-result.json`。验证覆盖首轮 completed、第二轮 `--resume` 参数等于首轮 `providerSessionId`、运行中连发两轮与取消一个 queued 轮、释放后后续轮执行且被取消轮不启动、`runCount=5/lastStatus=completed`，以及 `comments/issue_activities/inbox_items/issues` 均为 0。

## 3.1–3.5 样式令牌与公共基础组件

- 3.1：`UiIconName` 保留原 11 项并新增向下 chevron、send/stop/thinking/tool/copy/expand 与五档 priority 图标；`Button` 增加 `size`（sm/md/lg，默认 md）并保留 forwardRef/label 结构；`Select` 外层改 `div.multica-select-field`、内部显式 `<label htmlFor>`，新增 hint 并合并 `aria-describedby`。基础令牌、暗色 soft 令牌与 `.multica-popover` 作用域补齐。指定 14 项测试与 typecheck 全过；1.3 的 Select RED 已转绿。
- 3.2：`Modal` 扩展 ReactNode title/description/headerExtra/full/fixed/initialFocusRef，Provider 上移包住 header/body/footer，保留原导出和 DOM 锚点；Modal CSS 统一到 `--multica-modal-inset-x`，default 保持 680px，full 1120px/820px，compact confirm 紧凑浮层、其它全屏，移除 `:has(.multica-transcript)` 尺寸 hack。指定 12 项测试与 typecheck 全过。
- 3.3：新增 `ConfirmDialog`（pendingRef 防同步双击、busy 禁 Escape/背板、reject/resolve false 留窗、错误 Notice、取消默认聚焦、成功归还焦点）。`confirm-dialog.test.ts` + `shared-ui.test.ts` 9/9 通过，typecheck/upstream:check 通过。测试与源文件均登记 manifest。
- 3.4：新增 `Popover`（`preferredWidth` 含在接口内）与 `computePopoverPosition`；定位 inline style 只写 top/left/width/maxHeight，position/z-index 在 CSS；统一 owner、外点、Escape、menu 方向键/Home/End/Tab。MultiSelect/ModelPicker 已迁移并改 `chevron-down`，ModelPicker 模型 ID 改普通 span。指定 19 项测试和 upstream:check 全过。
- 3.5：新增 FormField、TextField/TextAreaField/SearchInput、SegmentedControl、PageHeader、Section/PropertyGrid、MasterDetail/SelectableList、PriorityIndicator；补齐 Badge info/warning/success/danger soft 规则。`form-layout-ui.test.ts` 与 visual/i18n/locale 共 12 项测试、typecheck/upstream:check 全过。
- jsdom 原生 label activation 不自动聚焦（已实证），jsdom 断言 `label.control`/`htmlFor` 关联；真实 label 点击聚焦放入 Chrome 交互矩阵。

## 4.1–4.5 全站布局、边框与公共组件迁移

- 4.1：清理 `.multica-modes`、`.multica-mode-pill`、`.multica-form-footer`（含 e2e-p8 选择器同步为 `.multica-modal-footer`）、末尾批量 font-size 覆盖、5 处 26px 高度（统一 `--multica-control-h-sm`）和重复 `.multica-team-split` 规则。Notice margin 0、软边框/浅底，详情操作顶距、属性/描述单线、related-link 无边框和列表选中浅底+字重落实。Modal body 内 form/team-section 多余 padding/margin 归零。visual-contract 增加死类/related-link 断言通过。
- 4.2：Workspace 表单换 TextField；附件真实落点 `issue-detail.tsx` 换可聚焦 Button + 隐藏 input（保留 `.multica-upload input[type=file]`）；composer 改 `.multica-composer-actions`；删除/放弃描述确认改 ConfirmDialog 并抛错给内部；列表/看板优先级换 PriorityIndicator，详情优先级标签视觉用 PriorityIndicator 并保留可编辑 select。测试 label helper 同步支持 htmlFor。4.2 指定测试与 workspace-dialog 共 31 项通过，typecheck 0；Chrome Modal inset title/field/Notice 均为 427px，related-link border 0。任务文本中“comment-input 上传”与实际文件位置差异已在实施中按真实落点处理。
- 4.3：转录改 `Modal size="full" bodyLayout="fixed"`，操作移 headerExtra、关闭说明和按钮走 Modal footer，删除 body 内第二 footer 和 `:has()` 尺寸依赖；flex 滚动链改 `flex:1 1 auto;min-height:0`。运行列表 Modal 明确 size/footer，权限确认改 ConfirmDialog。取消/停止/权限重试确认统一 ConfirmDialog。同步 run-ui 测试根和 desktop/p8/runs 脚本 footer 选择器。27 项测试、typecheck、build 全过。
- 4.4：Inbox 未选中宽屏双列空态占详情列、窄屏只显示列表；filter/bulk padding 统一。Archive all 改 ConfirmDialog 且 onConfirm 抛错（busy 防重测试通过）。Snooze 改触发器 ref + 受控 Popover role=menu，支持 Arrow/Escape 焦点归还与外点关闭，custom 时间输入用 FormField。10 项 node 测试和 Chrome `polish-inbox-unselected-layout` 通过（1280px 下 list x=56、empty x=533、y 均 54）。
- 4.5：Agents/Runtimes/Squads/Members 页头改 PageHeader（单 h1、真实副标题、`team.agentsSubtitle` 双语）；详情标题 h2（同步 e2e-team-polish 选择器）；窄屏用 `data-detail-open` + 返回按钮前进/后退并保留列表滚动与选中态。Members 增加 `.multica-member-scroll` 滚动容器。Agent/Squad/ManualCreate 的确认全部换 ConfirmDialog，Squad 归档错误不再双处渲染。30 项指定测试（含 TEST-33b/33h 和新增窄屏/滚动断言）通过，typecheck/build 通过。所有改动 overlay 的 `overlaySha256` 已重算，upstream:check 通过。

## 5.1–5.6 Chat 与团队直接对话接入

- 5.1：新增 `src/client/app/chat-model.ts`（纯类型依赖 Host RunView，无运行时 Host 耦合）与 `chat-model.test.ts`。覆盖 delta 合并与 delta:false 相等/超集替换封口、tool/thinking 打断连续性、callId 配对/orphan、thinking 合并、status/usage/unknown 不入泡、completed output 兜底、error 去重、cancelled 不红错、累计 errorText 与排序、工具摘要优先级/120 截断/40 字标题。17 项（含 upstream-check 测试）通过。
- 5.2：新增 `ChatView.tsx` 导出 `ChatView`/`ChatComposer` 与类型，Markdown 复用 `Markdown.tsx`，思考/工具默认折叠，底部阈值 64px 跟随与「回到底部」，输入法 composition ref + nativeEvent.isComposing + 229 防误发。样式全走 `--multica-*` 令牌，脉冲动画在 reduced-motion 关闭。一次性补齐 `chat.*` 与 `team.agentsSubtitle` 等双语键（占位符一致）。`chat-ui.test.ts` 等 15 项通过。jsdom 对 composition/onKeyDown 合成派发有环境限制，单测直接调用 React props handler；真实键盘行为放 Chrome 验收。
- 5.3：新增 `chat-data.ts`（hooks 以 `['runs',...]` 为前缀，传 signal，不建 EventSource/轮询）、`chat-drafts.ts`（zustand 内存 key `workspaceId:conversationId`）与 `AgentChatPanel.tsx`（单实例管理内嵌与 Modal、同一时刻只挂载一份 surface；新会话本地 UUID；最近会话 Popover；加载更早与完整过程分页补齐；权限预检状态机同 requestId 重发、flag 防循环、取消保留草稿；网络重试同 requestId；resend 不清草稿；离线、未绑定、归档恢复）。额外修复 Composer 在 conversationId 初始化前可输入丢草稿的竞态（初始化完成前禁用）。`agent-chat-panel.test.ts` 8 组（含 isolated-autonomous）全过。
- 5.4：`ManualCreateAgentPage` 支持 `defaultRuntimeId`（仅初始 state）并把文本/多行字段迁移到 TextField/TextAreaField；`AgentDetailPage` 接入内嵌 `AgentChatPanel`、PropertyGrid 和归档 ConfirmDialog 直接抛错重试。`agent-detail-chat.test.ts` 与 team-ui/i18n/visual 全过。这里修到一个真实竞态：初始化未完成时用户输入被忽略，已通过禁用未初始化 Composer 修复。
- 5.5：`RuntimeDetailPage` 接入绑定 Agent `SelectableList`、归档只读、仅归档/完全无绑定/有未归档三态、`defaultRuntimeId` 直接挂载单层 Manual Modal、保存后选中新 Agent。新增 `runtime-chat.test.ts` 4 组（A/B agentId 与消息草稿隔离、归档标识与只读、仅归档、无绑定取消与创建），与 team-ui/i18n/visual 共 28 项通过。overlaySha256 与 upstream:check 已同步。
- 5.6：node 脚本核对 D-16 14 个新 client 文件全在 `clientSupportFiles` 且无重复、9 个新测试全部登记、host `chat-actions.ts` 在 `backend.run.pluginEntries`。README 新增「通用 UI / Chat 公共组件与复用位置」「团队智能体与运行时详情直接对话」与回滚前置要求。为接入绑定查询同步更新 `dsh-profile-ui.test.ts` mock 形状并精确过滤 `runtime.installProfile` 断言。
- 最终 `npm run build` + `npm run verify` exit 0：typecheck、upstream:check（27/138/0）、check:build、check:bundle、npm test **353/353 通过**（duration 26.36s）。`thirdparty/`、`MulticaPlugin/upstream/packages/` 镜像、`docs/how-to-build-a-dsh-plugin.md` 零改动（`upstream/manifest.json` 是预期修改）。

## 6.1 真实 Chrome 视觉与交互矩阵（含基线修复与对比度修复）

- 基线排障：修改前 `npm run test:e2e:workbench -- --prebuilt` 有 10 项既有检查失败，根因是 `scripts/visual-check.mjs` mock 对 `chat.threads`/`chat.history` 走 `default: {}`，`AgentChatPanel` 初始化读 `threadsQuery.data.threads[0]` 抛 TypeError 导致 React 子树反复重挂载。补齐 `chat.threads`/`chat.history`/`chat.send`（入队 + 50/110/170/220ms delta/delta/final/completed 事件并写 `events.pull` outbox）/`run.get`/`run.events`/`run.cancel`/`agent.create`/`agent.update`/`member.list`，保留 `agent.archive` 可控失败；导出 `startHarness` 供其他 e2e 复用。补齐后原 10 项单独复跑 10/10 通过。
- 矩阵实现：`visual-interactions.mjs` 新增默认执行的 `polish-complete-matrix`，在同一 Chrome page 内遍历 light/dark × zh-CN/en × 375/520/640/900/1280（20 组合），每组合完整跑任务 ①–⑧ 共 8 场景（合计 160 次场景运行）。每场景断言 `scrollWidth <= innerWidth + 1`、可见可点击控件可访问名称非空、真实组件与临时探针抽样普通文本对比度 ≥4.5:1（canvas 颜色归一化 + 祖先 alpha 合成），900px 任务并排与 ≥720px 五列表格均按宽度分支验证（语言无关断言，未复用写死英文 `/Status/` 的旧 helper）。矩阵文案从 `locale/en.json`/`zh-CN.json` 读取，缺 key 直接报错。
- 矩阵抓出的真实 CSS 缺陷与修复（`src/client/styles.css`）：
  - 对比度：原 `--multica-accent` 文本链接、`.multica-badge-info`（浅 4.43 / 暗 2.28）、`.multica-badge-warning`（浅 4.26）、`.multica-badge-danger`（浅 3.85）低于 4.5。新增 `--multica-accent-text`（浅 `#096b52` / 暗 `var(--multica-mint-400)`）、`--multica-warning-text`（浅 `#92400e` / 暗 `#fbbf24`）、`--multica-danger-text`（浅 `#b91c1c` / 暗 `#fca5a5`），浅色 `--multica-success-text` 指向 accent-text；仅替换文本 `color` 用途，保留 `--multica-*` 背景/边框/焦点 token 与契约测试要求的 alias 行，组件区无 hex/rgba/`var(--dsw-alias-`。
  - 窄屏 Inbox triage 按钮被挤成一字一列：`.multica-inbox-triage` 改 `flex-wrap: wrap`，compact 下按钮 `flex: 0 0 auto; white-space: nowrap`。
- 既有交互检查适配：`primary-team` 按 PageHeader + 排除 ChatComposer 作用域检查单 primary；`confirm-delete` 选择器从已删除的 `.multica-delete-confirm` 更新为 `.multica-modal-body` 并保留视口/边距断言；`polish-agent-archive-failure` 追加“重试 mock 成功后弹窗关闭”断言。所有检查点保持或加强，未弱化。
- 验证命令与结果（cwd `MulticaPlugin/`）：
  - `npm run build` → exit 0（`lib/client.js` 已含新 CSS token）；`test/visual-contract.test.ts` 4/4 通过（项目 runner 为 `node --test`，6.3 `npm run verify` 全量复跑）。
  - `npm run test:e2e:workbench`（无 `--prebuilt`，`startHarness` 以 `buildArtifacts({ write: false })` 打包进隔离临时 bundle，不覆盖仓库 `lib/`）→ **exit 0**（完整耗时约 4m10s，完整 stdout 留存 `/tmp/multica-workbench-full.log`）。报告 `MulticaPlugin/.cache/e2e/visual/visual-interactions.json`：`ok: true`、`failures: []`、`interactionResults` **36/36** `ok: true`。日志中的 409/503 console error 是故障注入场景预期响应。
  - `polish-complete-matrix` evidence：`combinations: 20`、`scenariosPerCombination: 8`、`scenarioRuns: 160`、`minContrast: 5.17`（浅色最低 5.17、深色最低 5.73；20 组合逐项结果均在 JSON 报告 `combinationResults`）。
  - 报告与截图位置：JSON 报告在 `MulticaPlugin/.cache/e2e/visual/visual-interactions.json`；截图目录为 `MulticaPlugin/.cache/e2e/visual/`。按 `visual-check.mjs:668-707` 规则，仅在交互或视觉场景失败时写入 `visual-interactions-interaction-<name>.png` / `<reportName>-failure-*` 截图；本次 36/36 全过未产生新失败截图（矩阵为状态与几何/对比度断言，成功证据完整记录在 `visual-interactions.json` 的 `evidence` 字段）。

## 6.2 团队、收件箱、任务与运行专项 e2e 回归

五项均在 `MulticaPlugin/` 下串行执行（真实 Chrome + 真实 DSH profile 或隔离 harness），最终退出码**全部为 0**，无环境级阻塞未覆盖项。

1. `npm run test:e2e:team-polish` → **exit 0**。
   - 合理 DOM 迁移导致的脚本选择器更新（`scripts/e2e-team-polish.mjs`）：详情标题 `h2` 模糊 `hasText` 会同时命中新增 Chat 空态标题（如 `Start a conversation with Lead builder`），改为锚定正则 `/^Lead builder$/`、`/^Lead builder updated$/`、`/^Delivery squad$/`（检查点不弱化）；脏表单丢弃确认后原脚本对多匹配 `getByRole('dialog')` 调 `waitFor({ state: 'hidden' })` 会 strict 冲突，改为等待 `.multica-modal` 数量为 0；归档确认重试后改为等待目标 `dialog` 自身关闭；归档后切换 `Availability=archived` 先点击目标行再断言详情标题，消除列表回退选中首个可见项的隐式依赖。
   - 证据：`MulticaPlugin/.cache/e2e/team-polish-result.json`（`ok: true`，12 项检查含 `squad-archive-failure-visible-retry`、`popover-escape-preserves-modal`、dirty-close 等全部保留）。
2. `npm run test:e2e:team` → **exit 0**。
   - 基线问题确认（非本次变更引入）：HEAD 的 `ModelPicker` 已是 `<button>`（`git diff HEAD` 证实 trigger button 未改），HEAD 的 `en.json` 已是 `"issues.detail.assignee": "Assignee"`，而旧 `scripts/e2e-team.mjs` 仍写 `getByLabel('Model').selectOption(...)` 与 `getByLabel('Issue assignee')`；且 HEAD 的 `fake-bridge-claude-cli.ts` 未实现现行 `discoverBuiltInModels` 的 stream-json `control_request` `list_models` 探测（只支持旧 `--models` flag），导致模型目录为空。上述在旧基线上同样失败。
   - 修复：`e2e-team.mjs` 改为在 `createDialog`（`getByRole('dialog').last()`）作用域内填字段、点击 `Model` 触发器再点 `[data-model-id="synthetic-test-model"]` 真实选项、保存后等弹窗关闭；assignee 改用真实标签 `Assignee`；额外新增 Host 持久化断言（`leader.model === 'synthetic-test-model'`、`permissionMode === 'isolated-autonomous'`、`runtimeId` 匹配）与 squad assignee 持久化轮询断言（**加强**检查点）。
   - `test/fixtures/fake-bridge-claude-cli.ts`（仅被 `e2e-team.mjs` 使用的测试 fixture）补充 `list_models` control_response 应答（含 `default` 与 `synthetic-test-model`），不动生产模型探测代码。manifest 无 per-file 脚本/fixture 哈希要求，`npm run upstream:check` 复跑 PASS（`features=27 mappings=138 planned=0`），`npm run typecheck` exit 0。
   - 证据：`MulticaPlugin/.cache/e2e/team-result.json`（`ok: true`，8 项检查：fake-runtime-probe、agent-create、squad-leader-delegation、independent-member-run、team-workload、archive-restore、restart-persistence 等，`errors: []`），截图 `team-workload.png`、`team-final.png`。
3. `npm run test:e2e:inbox-polish` → **exit 0**（脚本零修改一次通过）。证据 `inbox-polish-result.json`（`ok: true`，8 项检查含 55 分页、跨页键盘、done/archive/undo、偏好读写恢复、joint-outbox，`errors: []`）。日志中的 preference failGet/failSet 是故障注入预期路径。
4. `npm run test:e2e:runs` → **exit 0**。
   - 为使任务可直接以 `npm run test:e2e:runs` 运行（原脚本强制要求外部 `DSH_WEB_URL`），`scripts/e2e-runs.mjs` 在未提供 `DSH_WEB_URL` 时自动调用 `startHarness()` 启动隔离 DSH harness（默认 `usePrebuilt: false` 新构建，结束时自动 `browser.close()` 与 `harness.stop()`），显式传入 `DSH_WEB_URL` 仍走外部地址；补充 `inbox.list`/`runtime.list`/`squad.list`/`member.list`/`chat.threads`/`chat.history` mock 默认响应避免无关 404 重试，并在 `localStorage` 固定 `en` 语言与 `issues` 区域保证英文断言稳定。所有转录展开、`Truncated` 字节提示、Close footer 与 1280/375 布局断言原样保留。
   - 证据：`MulticaPlugin/.cache/e2e/runs-result.json`（`ok: true`，截图 `run-transcript-1280.png`、`run-transcript-375.png`，modal/footer 几何数据完整）。
5. `npm run test:e2e:issue-execution` → **exit 0**（脚本零修改一次通过）。证据 `issue-execution-result.json`（`ok: true`，9 项检查含 `latestRun-five-columns`、`mounted-run-transcript`、自动运行、终态阻塞、离线恢复等，`errors: []`）。

## 6.3 跨模块干净状态、构建、verify 与 Host 对话 E2E 门禁

- 干净状态核对（在仓库根执行）：
  - `git status --short` → 共 83 条，非 `MulticaPlugin/` 内条目仅：`M AGENTS.md`（本 change 索引一行，本次同步去掉已过时的「提案待批准」尾注）、`?? .pnpm-store/`（会话前已存在未跟踪目录，未触碰）、`?? openspec/changes/polish-multica-ui-and-agent-chat/`（本 OpenSpec change 目录）。
  - `git diff --stat -- thirdparty upstream docs/how-to-build-a-dsh-plugin.md` → 输出为空，exit 0（任务原文根目录 `upstream` 在仓库根不存在，实际镜像目录为 `MulticaPlugin/upstream`；另行检查 `git status --short -- thirdparty MulticaPlugin/upstream/packages docs/how-to-build-a-dsh-plugin.md` 亦为空，确认第三方留档、上游源码镜像与开发规范文档零改动/零新增未跟踪文件）。
  - `git diff --stat -- MulticaPlugin/upstream/manifest.json` → `1 file changed, 101 insertions(+), 41 deletions(-)`，属本 change 登记新组件/测试/Chat 入口与重算 overlaySha256 的预期改动。
  - 临时验证日志均写入 `/tmp/multica-*.log`，未写入仓库目录。
- `MulticaPlugin/` 下依次执行：
  - `npm run build` → **BUILD_EXIT=0**（`Built Host, Client, contracts, domain, and runtime-protocol.`）。
  - `npm run verify` → **VERIFY_EXIT=0**：`typecheck`（0 error）→ `upstream:check`（PASS，27/138/0）→ `check:build` → `check:bundle`（PASS）→ `npm test`（`node --test test/*.test.ts`）**353/353 通过，fail 0**，`duration_ms 26396`。日志中的 jsdom `activeElement$1.detachEvent is not a function` 堆栈为 React 19 开发版 input value polyfill 在 jsdom 环境的非致命 stderr 输出，对应测试全部 `✔` 通过，非测试失败。
  - `npm run test:e2e:chat` → **CHAT_E2E_EXIT=0**，输出 `Multica direct chat Host + fake CLI HTTP E2E passed (5 stages)`。证据 `MulticaPlugin/.cache/e2e/chat-e2e-result.json`：`ok: true`，5 个 Run ID，`checks` 覆盖 `first-send-persisted-and-completed`、`second-turn-resume-at-claim`、`queued-cancel-and-fifo-hold`、`threads-aggregate-and-follow-up-order`、`no-issue-comment-activity-inbox-pollution`，`fakeCliInvocations: 4`（模型目录探测不计入）。

## 6.4 版本 bump、lockfile、README 与发布物核对（AGENTS.md 4.1）

- 版本与落点：
  - `MulticaPlugin/package.json` `version`：`0.8.0` → `0.9.0`（新增用户可见直接对话能力，按 0.x 规则升 MINOR）。同步新增脚本 `test:e2e:chat`（2.6 加入）。
  - 在 `MulticaPlugin/` 执行 `npm install --package-lock-only --ignore-scripts` → exit 0（`up to date, audited 203 packages`，`found 0 vulnerabilities`）。`git diff` 确认 `package-lock.json` **仅**有顶层 `"version"` 与 `packages[""].version` 两行由 `0.8.0` 改为 `0.9.0`，**无任何依赖版本漂移**。
  - 三处一致性实测：`package.json=0.9.0`、`package-lock.json version=0.9.0`、`packages[""].version=0.9.0`。源码与 `scripts/`、`cordis.patch.yml` 无硬编码 `0.8.0`。
  - `engines.dsh` 保持 `>=0.3.0-rc.5 <0.4.0-0` 未变，`peerDependencies`/`devDependencies` 本次未改动。
  - `MulticaPlugin/README.md`：首段 `当前版本` 更新为 `0.9.0`；新增 `## 0.9.0 版本说明（0.x MINOR）`（说明新增用户可见能力、无对外 breaking change、模型工具与 Issue/Run 协议/数据库/既有 Workdir/Bridge 兼容范围不变、`engines.dsh` 不变、回滚前取消 chat Run 前置条件）。同时修正两处本次已改变的命令说明：`test:e2e:runs` 现默认自启隔离 harness（原 README 写死需外部 `DSH_WEB_URL`），`test:e2e:workbench` 现描述实际的 `--interactions` 与 `polish-complete-matrix` 报告路径。
  - `docs/dsh-market-submission.md` 与根 `README.md`：已用 `grep -rn "0\.8\.0" docs/dsh-market-submission.md README.md` 检查，**无 Multica `0.8.0` 引用**（两个文件零改动），无需同步版本号。
- 仓库根 AGENTS.md 4.1 原版扫描脚本输出（exit 0）：
  ```text
  MulticaPlugin	dsh-multica-plugin	package=0.9.0	lock=0.9.0	lockRoot=0.9.0	engines.dsh=>=0.3.0-rc.5 <0.4.0-0
  MyCreatorPlugin	dsh-mycreator-plugin	package=0.16.0	lock=0.16.0	lockRoot=0.16.0	engines.dsh=>=0.2.0-0 <0.4.0-0
  Star500Plugin	dsh-star500-plugin	package=0.4.0	lock=0.4.0	lockRoot=0.4.0	engines.dsh=>=0.2.0-0 <0.4.0-0
  ```
  `MyCreatorPlugin`（`0.16.0`）与 `Star500Plugin`（`0.4.0`）版本均未变。根目录 `git diff -- '*/package.json' '*/package-lock.json' docs/dsh-market-submission.md README.md`（exit 0）仅包含 `MulticaPlugin/package.json` 与 `MulticaPlugin/package-lock.json` 的预期 diff。
- 发布物核对（`MulticaPlugin/` 下）：
  - `npm pack --dry-run` → **exit 0**（`prepare` 自动执行 `npm run build` 成功，`dsh-multica-plugin@0.9.0`，`total files: 23`，unpacked `6.0 MB`）。清单包含更新后的 `lib/`（`index.js`、`client.js`、`contracts.js`、`domain.js`、`runtime-protocol.js`、`bridge-cli.js`）、`locale/zh-CN.json`、`locale/en.json`、`upstream/manifest.json`（及 `manifest.schema.json`）、`cordis.patch.yml`、`migrations/`、`package.json`、`README.md`、`LICENSE`、`NOTICE`、`icon.svg`；不混入 `.cache/`、`src/`、`test/`、`scripts/` 或任何 `*.log`/临时文件；`--dry-run` 未在磁盘留下 `.tgz`（已用 `ls` 确认不存在）。
  - 版本变更后复跑：`npm run build` → **exit 0**；`npm run verify` → **exit 0**（typecheck、upstream:check、check:build、check:bundle 全过，`node --test` **353/353 通过，fail 0**）。

## 最终 OpenSpec 与边界复核（全部任务勾选后）

- `grep` 核对 `tasks.md`：`- [ ]` 为 0，`- [x]` 为 **29**。
- `~/.local/bin/openspec validate polish-multica-ui-and-agent-chat --strict` → exit 0（`Change 'polish-multica-ui-and-agent-chat' is valid`）。
- `~/.local/bin/openspec validate --all --strict` → exit 0（`Totals: 41 passed, 0 failed (41 items)`；其他 change 的 archive INFO 提示与本次无关）。
- `~/.local/bin/openspec instructions apply --change polish-multica-ui-and-agent-chat --json` → `progress: {"total":29,"complete":29,"remaining":0}`。
- 边界复核：`git diff --stat -- thirdparty MulticaPlugin/upstream/packages docs/how-to-build-a-dsh-plugin.md` 为空且无相关未跟踪文件；`AGENTS.md` 仅新增本 change 索引一行；`.pnpm-store/` 为会话前已存在未跟踪目录未动。未执行 `git commit`，未执行 `openspec archive`（按 Workflow follow-up 留待用户验收后决定）。

## 6.5 修复 `in_place` 全局禁用误报「原目录执行需要明确确认权限」

- 用户反馈现象：团队对话发送后提示报错「原目录执行需要明确确认权限」（点击确认后弹窗关闭仍显示该文案）。
- 根因（代码与设计缺陷，非单纯用户操作问题）：
  1. 该 Agent 的 `workdirMode` 为 `in_place`（原目录模式），而 Multica 插件全局配置 `allowInPlace` 默认 `false`（`src/host/config.ts`）。
  2. `RunService.sendChatNow`（以及既有 `dispatchNow`/`retry`/`steer`）把「全局 `allowInPlace=false` 硬禁用」与「`allowInPlace=true` 但本轮未确认」合并返回同一个 `in_place_confirmation_required`。前端 `permissionScope` 把它映射为 `in_place` 并弹出 `ConfirmDialog`「确认写入原目录」。
  3. 用户确认后前端携带 `inPlaceAuthorized: true` 以同一 `requestId` 重发，后端仍因 `!allowInPlace` 返回 `in_place_confirmation_required`；前端 `attemptHasScope(next, 'in_place')` 已为 true 于是关闭弹窗并走 `setSendError(runOutcomeMessage(...))`，把 `run.outcome.reason.in_place_confirmation_required` 的「原目录执行需要明确确认权限」当成错误展示——确认死路。原 `design.md:444` 与 spec Scenario 甚至把「`allowInPlace=false` 走该路径」写成了设计预期。
  4. 对照 `RunPermissionService`（`permissions.ts`）：`allowInPlace` 是全局硬开关（false 时执行期 `permission_disabled` 拒绝），而 `isolatedAutonomy` 是「免每次确认」开关（false 时单次 `authorized: true` 即可执行），两者语义不同，不能共用同一确认 reason 处理 `in_place` 禁用态。
- 修复内容：
  - `src/host/modules/run/service.ts`：`sendChatNow` 与 `dispatchNow` 先判 `needsInPlace && !this.options.allowInPlace` → 写 blocked 审计并返回 `{ status: 'blocked', reason: 'in_place_disabled' }`（不占用幂等键、不建 Run，与 `inPlaceAuthorized` 无关）；仅当 `allowInPlace=true` 且未传 `inPlaceAuthorized: true` 才返回 `in_place_confirmation_required`。`retry` 对 `allowInPlace=false` 抛 `DomainError('in_place_disabled', ...)`（保持 `inPlaceAuthorized: true` 的已确认路径原逻辑），`steer` 对 `allowInPlace=false` 返回 `{ accepted: false, reason: 'in_place_disabled' }`。
  - `src/host/routes/api.ts`：`domainStatus` 将 `in_place_disabled` 映射为 409（与 `in_place_confirmation_required` 同级冲突状态）。
  - `locale/zh-CN.json` 与 `locale/en.json` 同步新增 `run.outcome.reason.in_place_disabled` 与 `error.code.in_place_disabled`（文案明确说明全局 `allowInPlace=false`，指引在插件配置开启 `allowInPlace` 或将工作目录改为 `worktree`），两词典 key 集合保持严格一致。
  - 前端零组件结构改动即获得正确行为：`AgentChatPanel.permissionScope('in_place_disabled')` 返回 `null`，直接走 `sendError` 展示可操作提示、不弹确认框、不发多余授权重发；Issue `execution-log-section.tsx` 的 `PERMISSION_REASONS` 不含 `in_place_disabled`，同样只展示 Notice 不弹确认框；转录重试 `agent-transcript-dialog.tsx` catch 的 `in_place_confirmation_required` 不再误命中禁用态，落到 `locale.errorMessage` 命中 `error.code.in_place_disabled`。
  - 测试更新（去除固化错误预期的断言并加强）：`chat-host.test.ts` 改为断言 `allowInPlace=false` 时带/不带 `inPlaceAuthorized` 都返回 `in_place_disabled`、0 新 Run、不占幂等键、写 `in_place_disabled` 审计，且 `retry` 抛 `in_place_disabled`；`permissions.test.ts` 新增 `allowInPlace: false` 下 `dispatch` 返回 `in_place_disabled` 断言；`agent-chat-panel.test.ts` mock 对齐真实 Host，测试改为断言全局禁用时点击发送**不弹 dialog**、直接显示「原目录执行已被全局配置禁用」、草稿保留、仅 1 次预检请求，随后开启 `allowInPlace=true` 再发送可正常弹确认框并在确认后入队、清空草稿。
  - OpenSpec 同步：`multica-agent-execution` 与 `multica-team-management` 两个 spec delta 的对应 Requirement（精简至 500 字符内）与 Scenario 已更新，`design.md` 词典/伪码/边界说明/D-13 状态机已同步，`tasks.md` 新增 6.5，`README.md` 权限说明同步。版本沿用本次尚未提交/发布的 `0.9.0`（三处均为 `0.9.0`，符合同一未提交变更内修订）。
  - 安装方式确认：本地 `dsh plugin add` 生成 `link:` 软链指向 `MulticaPlugin/`（实测 profile `package.json` 为 `"dsh-multica-plugin": "link:/Volumes/my/github/SimpleDSHPlugins/MulticaPlugin"`），`npm run build` 后 `lib/index.js` 与 `lib/client.js` 已包含 `in_place_disabled` 与新文案（grep 命中 6 处 / 4 处）。
- 已通过的验证（cwd `MulticaPlugin/`）：
  - `npm run typecheck` → exit 0。
  - 相关测试集 `node --test test/chat-host.test.ts test/permissions.test.ts test/agent-chat-panel.test.ts test/i18n-contract.test.ts test/issue-execution-ui.test.ts test/run-retry.test.ts test/workdir.test.ts test/run-manual-dispatch.test.ts test/api-route.test.ts` → **53/53 通过（fail 0）**。
  - `npm run build` → exit 0；`npm run verify` → exit 0（typecheck、upstream:check、check:build、check:bundle、**353/353 单测通过，fail 0**）；`npm run test:e2e:chat` → exit 0（5 阶段 Host 对话 E2E 通过）。
  - `~/.local/bin/openspec validate polish-multica-ui-and-agent-chat --strict` → exit 0（初次因两 Requirement 超 500 字符警告失败，精简后通过）。

- 6.5 最后一项 Chrome 门禁复跑：`npm run test:e2e:workbench`（无 `--prebuilt`）→ `WORKBENCH_EXIT=0`（完整耗时 4m09s，日志 `/tmp/multica-65-workbench.log`）。报告 `MulticaPlugin/.cache/e2e/visual/visual-interactions.json`（mtime `2026-12-26T14:53:15.809Z`）：`ok: true`、`failures: []`、`interactionResults` **36/36** `ok: true`，其中 `polish-complete-matrix` `scenarioRuns: 160`、`minContrast: 5.17`。6.5 任务已在全部验证 exit 0 后勾选。
