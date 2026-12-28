# Design

## Context

动机与用户六点诉求见 `proposal.md`，逐项源码证据、行号与对照表见同目录 `audit-findings.md`；可观察行为契约见 `specs/multica-dsh-workbench/spec.md`、`specs/multica-team-management/spec.md`、`specs/multica-agent-execution/spec.md`。本设计只描述“如何实现且不破既有门禁”，不重复复述动机。

实施时必须遵守的已核实硬约束：

- **构建与合并模型**：`scripts/build.mjs` 先把 `upstream/packages` 拷入合并缓存，再用 `overlays/packages` 覆盖；`@multica/dsh/*` 解析到 `src/client/*`，`@multica/shared/*` 解析到 `src/shared/*`，`@multica/(core|ui|views)/*` 解析到合并缓存。React / react-dom 为 external。Client 代码禁止出现 `node:*`、未声明的 `@deepseek-ai/*` 导入和任何 `thirdparty/` 路径字符串。`src/client/index.tsx` 以字符串形式把 `styles.css` 注入 `<style id="dsh-multica-plugin-style">`。
- **Manifest 与上游留档门禁**（`scripts/upstream-core.mjs`、`scripts/upstream-imports.mjs`、`scripts/build.mjs`）：
  - `overlays/` 下每个文件都必须映射到 `upstream/manifest.json` 中 `status: 'active'`、`mode: 'overlay'` 的 `files` 条目；修改 overlay 后必须把新哈希写回该条目的 `overlaySha256`（`scripts/upstream-register.mjs` 不会写这个字段，需用 node `crypto` 或 `sha256File` 计算更新）。
  - `source`（`../thirdparty/multica` 对应源文件）的 `sourceSha256` 与 `upstream/` 镜像的 `mirrorSha256` 都不得变化；不得修改 `thirdparty/` 或 `upstream/`。
  - overlay 中对 `@multica/views|core|ui/*` 或相对路径的导入，目标必须存在于 `thirdparty/multica` 且已登记在 `manifest.files` → **跨组件共享组件一律放 `src/client/` 并用 `@multica/dsh/...` 导入**，不靠 overlay 私有相对路径互引。
  - 所有新建 `src/client/**/*.{ts,tsx}` 必须加入 `manifest.clientSupportFiles`（`Button/Modal/Select/ModelPicker` 均在此处；`clientSupportFiles` 不做 `checkExisting` 文件存在性检查，但新增文件本身真实存在即可）。新建测试文件路径加入对应 `features[].tests` 时，必须在文件已创建后再登记（`tests` 与 `pluginEntries` 有 `checkExisting`）。
- **样式契约测试字面量锚点**（`test/visual-contract.test.ts`）：
  - 按字面 `'/* Components */'` 切分令牌区与组件区；组件区禁止 `#hex`/`rgba(`/`hsl(`/`var(--dsw-alias-`，颜色只允许 `var(--multica-*)`；全文件须保留 ≥20 个带 fallback 的 `var(--dsw-alias-...,...)`。
  - 必须保留字面：`--multica-control-h: 32px`、`--multica-control-h-lg: 36px`、`--multica-control-h-touch: 44px`、`@media (pointer: coarse)`、`@media (prefers-reduced-motion: reduce)`、`.multica-plugin[data-layout="narrow"]`、`box-sizing: border-box`、`font-variant-numeric: tabular-nums`。
  - 组件区禁止 `font-size: 10|11|13|15px`、非 `var(--multica-z-` 的 z-index、`gap|padding: 5|7|9|14px`、`border-radius: 12px`、`.multica-(primary|danger|quiet|icon|upload)-button`、`.multica-model-trigger code`；全 css 禁止 `.multica-brand`。
  - 必须保留正则命中：`\.multica-plugin\[data-layout="narrow"\] \.multica-team-split`、`\.multica-plugin\[data-layout="narrow"\] \.multica-form-grid`、`\.multica-modal-backdrop\[data-layout="compact"\] > \.multica-modal\[data-size="confirm"\]`、`\.multica-activity-kind\s*\{`（注意该选择器必须紧跟 `{`，放在逗号列表非末项会失败）；coarse 媒体查询块内必须含 `width: var(--multica-control-h-touch)`。
  - `darkBlocks` 正则抽取 `body[data-ds-dark-theme] .multica-plugin...{...}`，其中 `--multica-text-muted`、`--multica-danger`、`--multica-warning` 必须保持 `var(--dsw-alias-...)` 形式且不以 `#hex` 作值；新增暗色覆盖规则若写在这类选择器下也须遵守（纯 `--multica-red-soft: rgba(...)` 软色令牌定义在暗色令牌块中，不放组件区）。
- **i18n 契约测试**（`test/i18n-contract.test.ts`）：`locale/zh-CN.json` 与 `locale/en.json` 键集合、`placeholdersOf` 占位符完全一致，非空，`_one` 配对 `_other`；`src/client` 与 `overlays` 中禁止 `locale === 'zh'|'zh-CN' ?` 三元分支、JSX 文本/`aria-label`/`placeholder`/`title`/`alt` 英文字面量、`{'英文'}`、默认参数 `closeLabel|dismissLabel|defaultLabel|ariaLabel` 英文字面量（白名单仅 `Multica/English/中文/· Multica/MUL-123/Markdown`）。新组件需要默认文案时用 `useOptionalMulticaLocale()` + `locale?.t(key)`（不写英文字面 fallback）或 `useMulticaLocale()`（组件测试用既有 `LocaleProvider` 包裹）。
- **既有测试与脚本 DOM/导出锚点**（重构时必须保留或同提交更新对应测试与脚本）：
  - `Modal.tsx` 必须继续导出 `Modal`、`useModalOwner`、`focusNextModalControl`；保留 `.multica-modal-backdrop`（`onMouseDown` 点击背板自身关闭）、`.multica-modal`、`.multica-modal-header`、`.multica-modal-body`、`.multica-modal-footer`、`data-size`、`data-busy`、`role="dialog"`。
  - 列表行 `.multica-team-list-row`（`team-ui.test`、`visual-check.mjs`、e2e 脚本依赖）；属性网格 `<dl className="multica-property-grid">` 内含 `dt`/`dd`（`visual-check.mjs` 对比度抽样依赖）；`.multica-modal-footer .multica-btn-danger` 与 `.multica-modal-footer button[type="submit"]`。
  - 上传：`.multica-upload input[type="file"]`（`issue-execution-ui.test.ts:342`）必须仍能命中。
  - Team 已验收契约：二级导航 roving `role="tablist"`/`tabIndex`/`aria-controls` 与 `multica.team-section.v1` 持久化、Runtime 顶栏 pill 三态、900px 任务详情并排与 ≥720px 五列任务表、compact 输入字号 ≥16px 防 iOS 缩放、compact 下 `confirm` 弹窗保持紧凑浮层而 `default`/`wide` 全屏。
- **Host 运行层已核实事实**（决定了 D-11 起的对话方案）：
  - `migrations/0001_initial.sql` 中 `runs.issue_id` 可空，`agent_id`/`runtime_id` 为 `NOT NULL` 外键，`trigger_type TEXT NOT NULL` **无 CHECK 约束**；`trigger_member_id` 由 `0002_run_member_attribution.sql` 添加；`agent_audit.agent_id` 可空；`runtime_sessions` 表无任何写入方。因此 `trigger_type='chat'` 零迁移可落库。
  - `RunService.insertRun` 是 private，已保证同 workspace `created_at` 单调递增（冲突时 `+1ms`），仅当 `input.issueId` 真值时写 `issue_activities`，并在 `input.authorizedAt` 非空时通过 `auditAuthorization` 写入 `action='run.authorized'`、`details_json` 含 `inPlace`/`autonomy` 的审计，同时写 `run.queued` outbox。
  - `RunPermissionService.hasApproval`（`src/host/agent/permissions.ts`）同时检查 `run.authorizedAt` 非空与 `agent_audit` 中该 `run_id` 的 `action='run.authorized'` 行 `details.inPlace === true`（或 `scopes` 含 `'in-place'`）/ `details.autonomy === true`（或含 `'isolated-autonomous'`）。命中后 `confirmAndStart` 不再触发二次确认或 30s 超时取消；`in_place` 锁与启动拦截由 `confirmAndStart` 与 `workdir.ts` `inPlaceOwners` 双重保障。supervisor 调 `workdirs.prepare(approved, { inPlace: approved.workdirMode === 'in_place' })`。
  - `finalize`（`service.ts:323-420`）当前在 `status === 'completed'` 时无条件 `comments.addInTransaction({ issueId: initial.issueId!, ... })`（无 Issue 时 `comment-service.ts` 抛 `issue_not_found` 使事务回滚）；`failed` 且 `!shouldRetry` 时无条件 `inbox.notifyRunFailure({ issueId: initial.issueId!, ... })`（`inbox/service.ts:55-56` 查不到 issue 暂返回 0）。`shouldRetry` 来自 `automaticRetryEligible`（`retry-policy.ts`）。
  - `RunScheduler.claimNext`（`scheduler.ts:29-86`）在 `host.write` 事务内检查 issue 终态/阻塞、runtime `status === 'online'`、`globalMaxConcurrentRuns`、runtime/agent `max_concurrent_tasks`、`retryOf` 父活跃阻塞、`in_place` 同路径互斥，再 `UPDATE ... SET status='dispatched', lease=?` 并写 `run.status` outbox。`onClaim` 调 `supervisor.execute(run)`，`workdirs.release` 在 `finally` 仅清内存锁，不删除 worktree 目录。
  - `run.steer` 运行中 steering 只 append `{ type: 'status', status: 'steering_accepted' }` 不落 guidance 文本；降级 Run 硬编码 `triggerType: 'comment'` 且无 `requestId` 幂等，不能用作聊天发送通道。
  - `withIdempotency`（`db/transaction.ts:73`）按 `(workspace_id, request_id, action)` 查 `idempotency_keys`，命中直接返回缓存 `response_json`，未命中同步执行 `work()` 并写入；抛异常会随事务回滚不写键。`context.requestId` 由 `multicaRequestSchema` 保证为合法字符串，`ActionContext` 总是携带。
  - 事件流 `RunEvent`（`shared/runtime-protocol/index.ts:78`）形状为 `{ id, runId, sequence, provider, providerType, event: ProviderEvent, truncated, omittedBytes, createdAt }`；`ProviderEvent.type` 枚举为 `'status' | 'message' | 'thinking' | 'tool_use' | 'tool_result' | 'usage' | 'error' | 'unknown'`（字段分别为 `message: {content, delta}`、`thinking: {content, delta}`、`tool_use: {callId, tool, input}`、`tool_result: {callId, tool, output, failed?}`、`error: {message, code?, retryable}`）。`appendEvent` 已做 `normalizeProviderEvent` 截断与 secrets 脱敏。Claude 会先发 `delta: true` 再发 `delta: false` 全量消息。
  - Shell（`MulticaShell.tsx:85`）已有唯一 `useMulticaEvents` 轮询器；`applyEventToQueryCache`（`api/event-source.ts:103-113`）对 `type.startsWith('run.')` 自动失效 `['runs', 'issues', 'issue', 'activity', 'team']` 根键。`run.queued`/`run.status`/`run.completed`/`run.diff` 均以 `run.` 开头，因此只要 Chat 查询的 queryKey 以 `['runs', workspaceId, ...]` 开头，就无需改 `event-source.ts` 也无需新增轮询器。
  - Runtime 能力存于 `runtimes.capabilities_json` 顶层 `resume` 布尔字段（`registry.ts:195,207`）；`ProviderCapabilities` 为 `{ structuredEvents, resume, steering, modelCatalog, interrupt }`。
  - `run.outcome.reason.*` 词典键覆盖 `agent_unavailable`、`runtime_unavailable`、`local_directory_required`、`in_place_confirmation_required`、`in_place_disabled`、`permission_confirmation_required` 等全部预检 reason；前端展示直接复用现有 `runOutcomeMessage(locale, outcome)`（`src/client/app/run-outcome.ts`）。其中 `in_place_disabled` 区分「全局 `allowInPlace=false` 硬禁用」（弹单次确认也无法执行，附 `error.code.in_place_disabled` 供 `run.retry` 异常路径使用），与需单次确认的 `in_place_confirmation_required` 分离。

## Goals / Non-Goals

**Goals:**

- 用一套令牌与一组共享原语取代“基础样式 + 文件末尾高特异性补丁 + 各页裸按钮/私有确认模板”的三套并行机制，使间距、边框、圆角、字号与状态色在每个页面来自同一来源。
- 在不破坏既有 DOM 锚点、焦点栈、owner 浮层和已验收响应式基线的前提下扩展 `Modal`，并以真实页面迁移证明公共组件可复用（公共组件不是孤立展品）。
- 通用 Chat 展示组件与 Host 运行数据解耦：消息投影为纯函数，展示组件接收结构化轮次数据；容器 `AgentChatPanel` 负责查询、权限确认、发送、取消与重发，供智能体详情内嵌、对话 Modal 与运行时详情三处复用同一实例状态。
- 直接对话零数据库迁移复用 `runs`/`run_events`/`run_workdirs`/`agent_audit`，保证多轮串行、上下文续跑、工作目录连续、权限逐次确认与幂等，同时彻底隔离任务评论、任务状态与 Inbox 副作用。
- 所有门禁（typecheck、upstream:check、check:build、check:bundle、node:test、视觉契约、i18n 契约、真实 Chrome 视觉与交互矩阵、Host+fake CLI 对话 E2E）在 `npm run verify` 与专项脚本下可重复通过。

**Non-Goals:**

- 不改写 Issue 评论/活动流为对话流，不改 `@mention`、负责人分派、`issue.comment` 或 `run.dispatch` 语义。
- 不推翻 900px 并排、≥720px 五列表格、compact `confirm` 浮层与 Team roving tabs 等已验收基线。
- 不新增 SQLite 表/迁移，不新增 npm 依赖，不改 `engines.dsh`（`>=0.3.0-rc.5 <0.4.0-0`）或 peerDependencies。
- 不把 `chat.*` 暴露给 DSH 模型工具（`registerMulticaTools` 不变），不支持 Squad 直接作为对话目标（Squad 委派仍走任务），不自动创建隐式 Agent，不做远程 Runtime / 多人协作同步。
- 不在默认验收中调用真实外部模型；真实模型 smoke 未执行时如实记为 `not-tested`。

## Decisions

### D-01 间距与级联治理：单源刻度 + 容器零垂直外边距 + 删除补丁层

**选择**：

1. 保留现有 `--multica-space-1..8`（4/8/12/16/20/24/32px），在令牌区补 `--multica-space-10: 40px`、`--multica-space-12: 48px` 与 `--multica-control-h-sm: 28px`、`--multica-modal-inset-x: var(--multica-space-4)`（16px）；不删任何既有尺寸字面令牌。
2. `Button` 增加可选 `size?: 'sm' | 'md' | 'lg'`（默认 `'md'`），映射 `.multica-btn-sm`（`min-height: var(--multica-control-h-sm)`，即 28px，字号 12px 或图标紧凑场景）、`.multica-btn-md`（`min-height: var(--multica-control-h)`，14px）、`.multica-btn-lg`（`min-height: var(--multica-control-h-lg)`，36px）。`input/select/textarea` 默认 `min-height: var(--multica-control-h)`；删除 26px 野生最小高度与 `:687` 附近的批量 `font-size: 14px` 覆盖补丁，改为在组件自身规则中按语义直接写 `font-size: var(--multica-text-sm)`（普通控件）或 `var(--multica-text-xs)`（元数据/徽标）。
3. **容器自身零垂直 margin 原则**：`Section`、卡片、列表、表单行、`.multica-notice`、`.multica-field` 在组件规则中统一 `margin: 0`（仅允许必要的 inline/负偏移对齐修正且需注释说明）；垂直节奏一律由父布局的 `gap`（统一取 `--multica-space-2` 紧凑行内 / `--multica-space-3` 表单字段 / `--multica-space-4` 区块 / `--multica-space-5` 页面段落）或父容器 `padding` 提供。
4. 弹窗水平 inset 单源：`.multica-modal-header`、`.multica-modal-body`、`.multica-modal-footer` 统一 `padding-inline: var(--multica-modal-inset-x)`（compact/narrow 下可统一改令牌值 `--multica-modal-inset-x: var(--multica-space-3)`，三处自动同步）；清除 Modal 内 `.multica-team-section` 的 20px 水平 margin 覆盖（改为 `margin: 0` 并靠父 `gap` 分隔），使弹窗 header/body/footer/Notice/表单标签文字左边缘全部对齐在 inset 线上。
5. 详情页通用节奏：`.multica-detail-actions` 补 `padding-top: var(--multica-space-3)`（或放入带 `gap: var(--multica-space-3)` 的 `.multica-detail-stack` flex 列容器），消除紧贴 header 底线的 0px 间距；`.multica-property-bar` 与 `.multica-description` 相邻时去掉其中一侧 `border-top` 或收紧二者间距，消除“底线 + 16px 空白 + 顶线”的双线夹层；看板列（`board-view.tsx`）使用 `--multica-surface-2` 浅底、卡片使用 `--multica-surface` + 1px `--multica-border`，列内卡片间距 `var(--multica-space-2)`。
6. 死 CSS 与重复规则清理：先全仓 grep 确认 0 引用后删除 `.multica-form-footer`、`.multica-modes`、`.multica-mode-pill` 及确认无引用的遗留类；若实施时 grep 发现有引用则先迁移引用再删。合并 `.multica-team-split` 两处重复定义（保留窄屏规则 `.multica-plugin[data-layout="narrow"] .multica-team-split { ... }` 字面正则命中），删除组件区 `.multica-primary-button` 等禁用变体类与 `.multica-model-trigger code` 选择器（改用 `.multica-model-trigger-code` 之类新类或保留普通 span）。

**理由**：级联冲突的根源是“基础规则 + 末尾覆盖 + 局部 margin 补丁”多层叠加；只有从源头统一容器零 margin 与父 `gap` 节奏、删掉末尾补丁，才能通过 `visual-contract.test.ts` 的字号/间距禁令并保持后续不再回潮。

**替代方案**：保留末尾覆盖层继续打补丁（被否：特异性继续膨胀，12px/26px 高度冲突无法根除）；全站改用 CSS Modules（被否：改动面大且破坏现有 `styles.css` 单文件字符串注入和 `visual-contract.test.ts` 的切分契约）。

### D-02 边框与表面使用矩阵、Badge/Notice/优先级与暗色令牌

**选择**：按下表统一边框策略（全部颜色走 `var(--multica-*)`）：

| 元素 | 边框 | 背景与圆角 | 说明 |
| --- | --- | --- | --- |
| 文本输入、Select、MultiSelect/ModelPicker 触发器 | 1px `var(--multica-input-border)`（hover/focus 用 `--multica-focus`） | `var(--multica-input-bg)`，圆角 `var(--multica-radius-1)`（8px） | 可编辑控件必须有边界 |
| 次要/主要/危险按钮 | 1px `var(--multica-button-border)`（primary 用 accent 系、quiet 无边框透明底） | 现有 `--multica-button-*` 令牌 | `quiet` 用于工具栏低干扰动作与返回按钮 |
| 下拉浮层、菜单 Popover、非全屏 Modal | 1px `var(--multica-border)` + `var(--multica-shadow-pop/modal)` | `var(--multica-popover)` / `var(--multica-surface)` | 浮层靠阴影+边框从背景分离 |
| chrome（侧栏右缘、列表右缘分隔、Modal header/footer 分隔线） | 仅 1px `border-bottom` 或 `border-right`，`var(--multica-border)` | 透明或 `var(--multica-bg)` | 不在同一盒子四边加框；Modal header 与 body 间不再叠加 Section 边框 |
| 分组 `Section` / 详情分区 | 默认无边框、无背景盒 | 标题 `h2`（`var(--multica-text-base)` 或 `var(--multica-text-lg)` 语义层级）+ `var(--multica-space-2)` 间距 | 用留白和字重分组，不用卡片套卡片 |
| 列表行 / 可选列表项 | 行间可留 1px 弱分隔线或纯间距；选中项 `border: 0`（或 outline 不占布局） | 选中 `background: var(--multica-active)` + 字重 600；hover `var(--multica-surface-hover)` | 杜绝选中时加 1px 边框导致行高跳变 |
| 子任务 / `.multica-related-link` 链接行 | 无外框；如需分隔仅行间分隔线 | hover 浅底；圆角 `var(--multica-radius-1)` 仅作 hover 底色裁剪 | 修复 `.multica-detail-section > button` 强加边框问题 |
| Badge（状态/计数） | 1px 同色透明或软边框（如 `border-color: var(--multica-border)` 或 `transparent`） | `border-radius: var(--multica-radius-pill)`，12px 字号 | 仅状态与计数使用胶囊 |
| 优先级 | 无边框、无背景胶囊 | 图标（`currentColor`）+ 12/14px 本地化文字 | 新组件 `PriorityIndicator` 统一渲染 |
| `Notice` 提示条 | 1px 弱边或仅左侧 3px 强调条（统一选一种：1px `var(--multica-border)` + 浅状态底） | `var(--multica-*-soft)` 背景，圆角 8px，文字 `var(--multica-text)`（标题可状态色） | 保证正文对比度 ≥4.5:1，不整段文字染亮色 |

- **Badge CSS 补齐**：`Badge` TS 已有 `info` tone，CSS 补 `.multica-badge-info`（背景 `var(--multica-surface-2)` 或新增 `--multica-blue-soft` 令牌——为少造色值统一用 `--multica-surface-2` 背景 + `var(--multica-text)` 文字 + 1px `var(--multica-border)` 边框，或 accent 浅底 `var(--multica-active)` + `var(--multica-accent)` 文字；选定：`info` 用 `background: var(--multica-active); color: var(--multica-accent);`），`.multica-badge-warning` 改为 `background: var(--multica-amber-soft); color: var(--multica-warning);`（暗色下 `--multica-warning` 已是亮琥珀，文字清晰；若实测对比 <4.5 则将文字设为 `var(--multica-text)` 并保留 amber 软底与左侧状态点），`.multica-badge-success` / `.multica-badge-danger` 同理统一 soft 底 + 状态字色（文字对比不足时用 `var(--multica-text)`）。统一收敛 `.multica-status-badge` 等平行胶囊选择器到 `Badge` 组件（各页改传 `<Badge tone={...}>`，不再手写裸 `<span className="multica-status-badge">`；若保留 `.multica-status-badge` 兼容则令其样式直接委托/合并到同一组规则，不另起炉灶）。
- **暗色令牌补齐**：在 dark 令牌块（`body[data-ds-dark-theme] .multica-plugin...` 及对应 popover 选择器）增加 `--multica-red-soft: rgba(248, 113, 113, 0.14)`、`--multica-amber-soft: rgba(251, 191, 36, 0.14)`，并将 `--multica-green-soft` 从灰色 `--multica-dark-100` 改为 `rgba(94, 242, 192, 0.12)`；不动 `--multica-text-muted`、`--multica-danger`、`--multica-warning` 的 `var(--dsw-alias-...)` 结构。Notice 的 `margin: 0` 在组件规则中落实（布局间距交给父 `gap`）。
- **`.multica-related-link` 边框修复**：把 `.multica-detail-section > button` 这类裸元素高特异性选择器改为只匹配操作按钮容器内的按钮（给详情操作行统一加 `.multica-detail-actions` 并把选择器改为 `.multica-detail-actions` 的 flex `gap` 布局，子按钮边框完全交给 `.multica-btn-*` 类），删除对 `button` 标签的泛化边框/全宽规则；`.multica-related-link` 显式声明 `border: 0; background: transparent; width: 100%; text-align: left; padding: var(--multica-space-2) 0;`（hover 用 `var(--multica-surface-hover)`，如需内缩由内部文字 padding 提供，不造成相邻 2px 双边框）。

**理由**：视觉减法的关键是“用间距、字重和表面色分组，只在可点击控件与浮层上保留边界”。把规则写成表格并落到少量基础选择器上，可避免每页各自发明边框。

**替代方案**：所有卡片/列表项统一加 1px 边框（被否：正是当前界面显乱、子任务双边框和选中跳变的来源）；彻底去掉所有按钮边框（被否：输入框与次要按钮失去可点击边界，不符合表单习惯）。

### D-03 通用 `Modal` 向后兼容扩展

**选择**：只改现有 `src/client/ui/Modal.tsx`，不新建第二个 Modal 组件或第二套 `modalStack`。

Props 扩展为（原有用法全部类型兼容）：

```ts
export interface ModalProps {
  title: ReactNode;                              // 原为 string，放宽为 ReactNode
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'confirm' | 'default' | 'wide' | 'full'; // 新增 full
  closeLabel?: string;
  busy?: boolean;
  description?: ReactNode;                       // 新增：副标题/说明，关联 aria-describedby
  headerExtra?: ReactNode;                       // 新增：标题右侧、关闭按钮之前的内容
  bodyLayout?: 'scroll' | 'fixed';               // 新增：默认 'scroll'
  initialFocusRef?: RefObject<HTMLElement | null>; // 新增：优先初始焦点目标
}
```

- **DOM 与 ARIA**：`<h2 id={titleId} className="multica-modal-title">{title}</h2>` 保留 `aria-labelledby={titleId}`；`description` 存在时渲染 `<div id={descId} className="multica-modal-desc">{description}</div>` 并设 `aria-describedby={descId}`（无 description 时不设置该属性）。`headerExtra` 与关闭按钮包在 `<div className="multica-modal-header-actions">` 中（`display: flex; align-items: center; gap: var(--multica-space-2);`）。
- **Provider 上移**：`<ModalOwner.Provider value={titleId}>` 改为包住整个 `.multica-modal` 的子树（header、body、footer），使 `headerExtra` 或 `footer` 中若有浮层也能带 `data-multica-owner={titleId}` 进入焦点圈与 Escape 归属。`.multica-modal-body` 的 `bodyLayout === 'fixed'` 时额外挂 `multica-modal-body-fixed` 类。
- **焦点策略**：mount effect 初始聚焦顺序改为 `initialFocusRef?.current`（需未 disabled 且在文档内）→ `.multica-modal-body` 内第一个 `focusable` → dialog 内第一个 `focusable` → dialog 自身。Tab 循环、`ownedPortals()`、`modalStack` 顶层 Escape 门禁、`busy` 禁关、卸载归还 `previous.focus()` 逻辑保持不变。
- **shell 查找修正**：`document.querySelector('.multica-plugin[data-layout]:not(.multica-modal-backdrop)')`，避免嵌套打开时误读 backdrop 自身的 `data-layout`。
- **尺寸与滚动 CSS**（全部在组件区，颜色只用 `var(--multica-*)`）：
  - 通用 `.multica-modal`：`display: flex; flex-direction: column; max-height: calc(100dvh - 32px); overflow: hidden; background: var(--multica-surface); color: var(--multica-text); border: 1px solid var(--multica-border); border-radius: var(--multica-radius-1); box-shadow: var(--multica-shadow-modal);`
  - `.multica-modal-confirm`：`width: min(460px, calc(100vw - 32px));`
  - `.multica-modal-default`：`width: min(680px, calc(100vw - 32px));`
  - `.multica-modal-wide`：`width: min(960px, calc(100vw - 32px));`
  - `.multica-modal-full`：`width: min(1120px, calc(100vw - 32px)); height: min(820px, calc(100dvh - 32px));`
  - 必须保留 `.multica-modal-backdrop[data-layout="compact"] > .multica-modal[data-size="confirm"]` 选择器规则（紧凑浮层、视口留白 ≥16px）；compact 下 `default`/`wide`/`full` 全屏或接近全屏（与既有 4.3 基线一致：`default`/`wide` 全屏，`full` 跟随同一全屏规则）。确认既有测试对 `default` 宽度的预期（如 `shared-ui.test.ts` 或 visual 脚本断言），若原 `default` 宽度非 680px 则以原宽度值为准只补 `full` 档位，避免无故改变既有表单弹窗宽度（实施时先 grep 原 `.multica-modal-default` 宽度并对齐）。
  - `.multica-modal-header`：`display: flex; align-items: flex-start; justify-content: space-between; gap: var(--multica-space-3); padding: var(--multica-space-4) var(--multica-modal-inset-x); border-bottom: 1px solid var(--multica-border); flex-shrink: 0;`；`.multica-modal-header h2` 统一 `font-size: var(--multica-text-lg); margin: 0;`。
  - `.multica-modal-body`（默认 scroll）：`padding: var(--multica-space-4) var(--multica-modal-inset-x); overflow-y: auto; min-height: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: var(--multica-space-4);`（注意：改为 flex column 前须检查直接子元素是否依赖 block 布局宽度——flex item 默认 stretch 宽度一致；若含 `margin: auto` 等居中特殊用法，对 body 内包装一层 `.multica-modal-body-inner` 或用 block + `> * + * { margin-top: var(--multica-space-4) }` 方案。**选定用 `display: block` + `.multica-modal-body > * + * { margin-top: var(--multica-space-4); }` 作为默认 scroll 模式**，兼容性最好且间距单源；对固定结构传入子元素自带 margin 的场景清掉子 margin）。
  - `.multica-modal-body.multica-modal-body-fixed`：`display: flex; flex-direction: column; overflow: hidden; padding: 0; min-height: 0; flex: 1 1 auto; gap: 0;`（固定模式内部由子面板用 `flex: 1; min-height: 0;` 接管滚动，且子元素间如需分隔由子面板自己画分隔线）。
  - `.multica-modal-footer`：`display: flex; align-items: center; justify-content: flex-end; gap: var(--multica-space-2); padding: var(--multica-space-3) var(--multica-modal-inset-x); border-top: 1px solid var(--multica-border); flex-shrink: 0;`（按钮 flex-wrap: wrap 防窄屏挤压溢出）。
  - 若 `description` 放在 header 内 h2 下方，`.multica-modal-desc` 用 `margin-top: var(--multica-space-1); color: var(--multica-text-muted); font-size: var(--multica-text-sm);`（放在 header 左侧 `<div>` 内与 h2 一起，保证左边界对齐）。

**转录与运行记录弹窗迁移**（`overlays/packages/views/common/task-transcript/agent-transcript-dialog.tsx`、`overlays/packages/views/issues/components/issue-runs-dialog.tsx`）：
- 统一使用 `<Modal size="full" bodyLayout="fixed" title={...} description={...} onClose={...} footer={...}>`（或运行列表用 `wide` + `scroll`，转录详情用 `full` + `fixed`）；把原本自绘的第二个 footer 移入 `footer` prop，删除 body 内的重复标题栏与多余分隔线。
- 内部滚动容器（虚拟列表/事件列表容器）使用 `flex: 1 1 auto; min-height: 0; overflow: auto;`，**不依赖 `height: 100%` 链**（flex item 的 `min-height: 0` 才保证在 flex 容器中正确收缩）。
- 删除 `styles.css` 中针对转录的 `:has()` 尺寸 hack 与为此写的特异性覆盖；若 `test/visual-contract.test.ts` 或其它测试断言了旧类名，同步更新测试并保持断言语义不弱化。

**理由**：在现有 Modal 上扩展可复用唯一嵌套栈、焦点圈、owner portal 与 `data-layout` 同步逻辑，避免双 Modal 栈互相抢 Escape；用 `bodyLayout="fixed"` 显式解决内部滚动容器高度链断裂。

**替代方案**：新建 `ModalV2` 并存（被否：双 `modalStack` 导致嵌套 Escape 关错层、Tab 焦点互相打架）；转录弹窗继续用 CSS `:has()` 特判（被否：脆弱且尺寸语义不可复用）。

### D-04 通用 `ConfirmDialog` 与失败语义

**选择**：新建 `src/client/ui/ConfirmDialog.tsx` 并加入 `manifest.clientSupportFiles`。采用条件挂载模式（调用方 `{confirm && <ConfirmDialog ... />}`），卸载即清空内部 pending/error 状态。

```ts
export interface ConfirmDialogProps {
  title: ReactNode;
  description?: ReactNode;            // 直接传给 Modal description
  children?: ReactNode;               // 可选补充说明（如目标名称摘要）
  confirmLabel?: ReactNode;           // 缺省取 locale.t('common.confirm') 等既有键
  cancelLabel?: ReactNode;            // 缺省取 locale.t('common.cancel') 等既有键
  tone?: 'danger' | 'primary';        // 默认 'danger'（危险操作）
  busy?: boolean;                     // 外部 busy 与内部 pending 合并
  error?: ReactNode;                  // 外部传入的错误（可选）
  onConfirm: () => Promise<boolean | void> | boolean | void;
  onClose: () => void;                // 仅用户取消或确认成功时由 ConfirmDialog 调用
}
```

行为契约（内部实现要点）：
1. 内部 `pending` state + `localError` state（`string | null`），`effectiveBusy = Boolean(busy || pending)` 传给 `<Modal size="confirm" busy={effectiveBusy} ...>`。
2. 页脚固定两个 `Button`：取消按钮 `ref={cancelRef}`、`variant="secondary"`、`disabled={effectiveBusy}`、`onClick={onClose}`；确认按钮 `type="button"`、`variant={tone === 'danger' ? 'danger' : 'primary'}`、`busy={effectiveBusy}`、`onClick={handleConfirm}`。传给 Modal `initialFocusRef={cancelRef}` 默认聚焦取消。
3. `handleConfirm` 流程：若 `effectiveBusy` 直接 return → `setLocalError(null); setPending(true)` → `try { const res = await onConfirm(); if (res !== false) onClose(); } catch (cause) { setLocalError(locale.errorMessage(cause)); } finally { setPending(false); }`。
   - 错误展示：在 `Modal` body 内渲染 `{shownError ? <Notice tone="error">{shownError}</Notice> : null}`，`shownError = localError ?? error`。Notice 无边距，与其他子元素靠 body 间距分隔。
4. **禁止吞异常包装**：所有调用点必须把真实拒绝会抛出的 Promise 传给 `onConfirm`（例如 `async () => { await call('agent.archive', { id: agent.id }); await invalidateTeam(queryClient); }`），或使用 `mutation.mutateAsync(...)`。现有 `agent-detail-page.tsx` 中的 `action()` 帮助函数会内部 `catch` 并 resolve，迁移时对该处 `onConfirm` **不再包 `action()`**，直接 `await call(...)` + 成功后关闭与刷新；失败抛给 `ConfirmDialog` 内部捕获展示 `locale.errorMessage(err)`（`HostClientError.code` 自动命中 `error.code.*` 词典键）。若调用方 `action()` 返回 `{ ok: boolean }` 或 boolean，则显式 `return (await action(...)) === false ? false : true` 前先确保失败返回 `false`；统一约定：**优先直接传抛异常的 mutation Promise**，并在 code review/测试中覆盖失败路径。
5. 行内二次确认条（`.multica-inline-confirm` 及各类 `confirmDeleteXId && <div>...` 局部确认条）统一替换为 `ConfirmDialog`；若个别场景属于非破坏性的“确认应用筛选”等轻量行内选择则不强行弹窗（仅限危险/不可逆操作统一进 ConfirmDialog）。`.multica-delete-confirm` 等重复模板类清理掉（CSS 与 JSX 同步删）。

**理由**：把“抛错/reject/false 留窗、成功才关窗、busy 门禁、聚焦取消、本地化错误展示”收敛到一处后，可从机制上消灭 `agent-detail-page` 归档失败误关、`issue-detail` 删除失败主动 `setConfirmDelete(false)`、`squad-detail-page` 同错误双处渲染这三类 bug，同时保持 `TEST-33b` 所守护的“失败留窗”语义。

**替代方案**：让每个页面继续写 `.then(() => setConfirmX(false))` 模板（被否：正是当前事故根因）；ConfirmDialog 内部直接调业务 API（被否：通用组件不应耦合具体 action 名）。

### D-05 通用浮层原语 `Popover` 与菜单、下拉重构

**选择**：新建 `src/client/ui/Popover.tsx`（含纯函数定位 `computePopoverPosition` 一并导出以便 node/jsdom 单测）并登记 `clientSupportFiles`。

```ts
export interface PopoverPositionInput {
  anchorRect: { top: number; bottom: number; left: number; right: number; width: number };
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth?: number;       // 默认 anchorRect.width
  matchAnchorWidth?: boolean;    // 默认 false（MultiSelect 可传 true）
  maxHeight?: number;            // 期望上限，默认 320
  placement?: 'bottom-start' | 'bottom-end' | 'top-start';
  offset?: number;               // 默认 4
}
export function computePopoverPosition(input: PopoverPositionInput):
  { top: number; left: number; width?: number; maxHeight: number; placement: 'bottom-start' | 'bottom-end' | 'top-start' };

export interface PopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  onClose: (reason: 'escape' | 'outside' | 'blur' | 'programmatic') => void;
  children: ReactNode;
  className?: string;            // 追加在 'multica-popover' 之后
  role?: 'menu' | 'listbox' | 'dialog' | 'group';
  ariaLabel?: string;            // 不传则不设 aria-label（由内部内容或 aria-labelledby 决定）
  labelledBy?: string;
  matchAnchorWidth?: boolean;
  maxHeight?: number;
  placement?: 'bottom-start' | 'bottom-end' | 'top-start';
  initialFocusRef?: RefObject<HTMLElement | null>;
  preferredWidth?: number;
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}
```

- **样式与令牌作用域**：在 `styles.css` 顶部令牌选择器与暗色令牌选择器中追加 `.multica-popover`（保留 `.multica-plugin, .multica-multi-popover, .multica-model-popover` 不动），使 portal 到 `document.body` 的通用浮层拿到全部 `--multica-*` 令牌与暗色覆盖。组件区新增 `.multica-popover { position: fixed; z-index: var(--multica-z-popover); background: var(--multica-popover); color: var(--multica-text); border: 1px solid var(--multica-border); border-radius: var(--multica-radius-1); box-shadow: var(--multica-shadow-pop); overflow: auto; }`。**inline `style` 只写 `top`、`left`、（可选）`width`、`maxHeight` 的 px 字符串**，`position`/`z-index` 绝不写 inline（既有测试或新测试可断言）。
- **定位算法**（纯函数）：`width = matchAnchorWidth ? anchorRect.width : preferredWidth`；若 `preferredWidth` 未传则取 `anchorRect.width`（`menu` 类菜单可传 `preferredWidth` 如 220 且 `Math.max(anchorRect.width, preferredWidth)`）。优先放下方（`bottom-start`/`bottom-end`），若下方可用高度 `< 160` 且上方高度 `> 下方高度` 则翻转到上方（`top-start`），`top = max(8, anchorRect.top - offset - estimatedHeight)`（实际用 `maxHeight` 上限估算：`top = Math.max(8, anchorRect.top - offset - Math.min(maxHeight, upperSpace - 16))`，避免渲染后抖动可简单用 CSS `transform` 或不测高度只 clamp 顶部——**选定无布局闪烁方案**：计算 `top` 与 `maxHeight` 直接用可用空间约束：上方展开时 `top = Math.max(8, anchorRect.top - offset - upperAvailable)` 不对，应让浮层紧贴锚点，即 `bottom = anchorRect.top - offset` 时可用 CSS 类 `.multica-popover-above`？为保持 inline 只有 top/left，用 `maxHeight` 与实际高度差处理：`top` 初始为 `anchorRect.top - offset - maxHeight` 会留空，所以**在 Popover 内用 `useLayoutEffect` 读取 `popoverEl.offsetHeight` 后做一次同步二次定位 state 修正**，首次渲染在 `visibility` 正常但先算 `top` 用 `Math.min` 上限，layout effect 在 paint 前修正，无闪烁）。左右 `left` clamp 到 `[8, Math.max(8, viewportWidth - actualWidth - 8)]`（`actualWidth` 未测量时用 `width ?? 240` 估算，layout effect 再校正）。同时监听 `window` `resize` 与 `scroll`（capture=true，与现有 MultiSelect 一致）重算位置。
- **Portal 与 owner**：`createPortal(<div className={...} data-multica-owner={modalOwner} ... />, document.body)`，`modalOwner = useModalOwner()`；当 `modalOwner` 存在时，`Modal` 的 `ownedPortals()` 自动包含该浮层节点（选择器 `[data-multica-owner]` 查的是带该属性的根元素自身——确认现有 `Modal.tsx:53`：`Array.from(document.querySelectorAll<HTMLElement>('[data-multica-owner]')).filter(el => el.dataset.multicaOwner === titleId)` 然后 `ownedPortals().flatMap(focusable)`，`focusable` 内部用 `root.querySelectorAll(...)` **不含 root 自身**！因此 `data-multica-owner` 必须挂在**浮层外包裹容器**上、内部才是可聚焦控件，或挂在 popover 容器并让 popover 内部有可聚焦子元素——只要可聚焦控件在 popover 的子节点里，`querySelectorAll` 就能找到它们。这点已满足：按钮/输入框都在 popover 根节点内部）。
- **键盘与关闭顺序**（沿用 MultiSelect 已验证机制）：
  - 在 Popover 根节点 `onKeyDown` 中：先处理 `event.key === 'Escape'` → `event.preventDefault(); event.stopPropagation(); onClose('escape'); anchorRef.current?.focus(); return;`（React 合成事件 stopPropagation 会阻止原生冒泡到 document，Modal 的 document keydown 收不到 → 只关浮层不关 Modal）。
  - `Tab`：默认不拦截（交由 Modal 的 Tab 焦点圈处理或自然移动），但在 Modal 内可通过内部逻辑（与 MultiSelect/ModelPicker 现有一致）调 `focusNextModalControl`；对于 `role="menu"` 菜单，按 Tab 先 `onClose('programmatic')` 不 preventDefault 让焦点按正常顺序前进。
  - `ArrowDown`/`ArrowUp`/`Home`/`End`：当 `role === 'menu'` 时，由 `Popover` 统一实现菜单项焦点移动：查询根节点内 `[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"]:not(:disabled), [role="menuitemradio"]:not(:disabled)` 可见项并循环聚焦，`event.preventDefault()`。其它 role 的上下键留给调用方 `onKeyDown` 处理。
  - 外点关闭：`document.addEventListener('pointerdown', handler)`（bubble 即可）：若 `event.target` 不在 popover 根节点内且不在 `anchorRef.current` 内（含 anchor 子元素），调用 `onClose('outside')`（不 `preventDefault`，让外部点击正常生效）。触发器自身 button 的 `onClick` 负责 toggle（因 trigger 被排除在外点关闭之外，不会出现 pointerdown 先关再 click 又开的双跳）。
  - 挂载后若传 `initialFocusRef` 则聚焦它（菜单场景可聚焦第一个 `menuitem`）。
- **`MultiSelect` 与 `ModelPicker` 迁移**：保留各自文件、导出签名、`.multica-multi-popover`、`.multica-model-popover`、`.multica-multi-search`、`.multica-model-search` 等类名与 `data-*` 属性；把重复的 portal 定位 state、`update` 监听、`pointerdown` 外点、Escape/Tab 骨架替换为 `Popover`（`MultiSelect` 用 `matchAnchorWidth` 保留原宽度行为，`Popover` 根通过 `className="multica-multi-popover ..."` 合并类名）。触发器下拉图标改为 `<UiIcon name="chevron-down" size={14} />`（展开态 CSS `.multica-multi-trigger[aria-expanded="true"] ...` 若原本有旋转规则则确认不画反）。两者在 Modal 内的 Tab 行为（`focusNextModalControl` 与 `modalOwner` 判断）保持现有测试断言不变。
- **`InboxSnoozeMenu` 改造**（`overlays/packages/views/inbox/components/inbox-snooze-menu.tsx`）：改为 `<Button variant="secondary" size="sm" aria-haspopup="menu" aria-expanded={open} onClick={...}>` + `<Popover role="menu" ariaLabel={t.snoozeMenuLabel} placement="bottom-start" preferredWidth={...}>`，内部各选项 `<button type="button" role="menuitem" className="multica-menu-item" onClick={() => { choose(...); }}>`。新增菜单项样式 `.multica-menu-item`（`display: flex; width: 100%; align-items: center; gap: var(--multica-space-2); min-height: var(--multica-control-h); padding: 0 var(--multica-space-3); border: 0; background: transparent; color: var(--multica-text); text-align: left; border-radius: 0;` hover `background: var(--multica-surface-hover)`）。补打开后 Escape 归还焦点、ArrowDown 移动、外点关闭的测试。

**理由**：把 portal、owner 标识、定位 clamp、翻转与事件关闭语义收进一个原语，既消除 MultiSelect/ModelPicker 的复制代码，又顺手把原本非浮层的 Snooze 菜单升级为符合习惯的键盘可达浮层；同时严格遵守组件区颜色/z-index 静态约束。

**替代方案**：引第三方 floating-ui 库（被否：新增依赖，且现有手写定位已足够覆盖底部/顶部锚定场景）；Snooze 保持页面内嵌展开条（被否：占列表高度、无菜单语义且与下拉体系不一致）。

### D-06 其余公共组件清单、文件与复用范围

所有新文件均登记在 `manifest.clientSupportFiles`（下表“文件”均相对 `MulticaPlugin/`）。样式统一放 `styles.css` 的 `/* Components */` 区域，遵守所有 CSS 静态禁令。

| 组件 / 导出 | 文件 | 关键 props（契约） | 复用位置 |
| --- | --- | --- | --- |
| `FormField` | `src/client/ui/FormField.tsx` | `label?: ReactNode; htmlFor?: string; hint?: ReactNode; error?: ReactNode; required?: boolean; className?: string; children: ReactNode` | 所有表单行外层包装，替换散写 `<label>`/`.multica-form-row` 模板 |
| `TextField` | `src/client/ui/TextField.tsx` | 继承 `InputHTMLAttributes` 去掉冲突项 + `label?: string; hint?: ReactNode; error?: ReactNode; size?: 'sm' | 'md'` | 智能体/小队/运行时/工作区表单与弹窗文本输入 |
| `TextAreaField` | `src/client/ui/TextField.tsx`（同文件一并导出） | 继承 `TextareaHTMLAttributes` + `label?: string; hint?: ReactNode; error?: ReactNode` | 指令、描述、评论说明等（评论主输入框若保留专用 composer 样式可只复用 `FormField`） |
| `SearchInput` | `src/client/ui/TextField.tsx`（同文件导出） | `value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel: string; onClear?: () => void; className?: string` | Inbox 搜索/筛选、任务列表搜索、成员/智能体列表搜索 |
| `FormField` 内部行为 | — | 根 `<div className="multica-field">`（`margin: 0; display: flex; flex-direction: column; gap: var(--multica-space-2)` 或紧凑 gap `space-1` 由 CSS 细分：label 与控件间距 `var(--multica-space-1)`、字段之间由父 `gap` 决定；**label 间距用 CSS `.multica-field-label { margin-bottom: 0 }` + 外层 gap 控制，固定用 `gap: var(--multica-space-1)` 作用于 label→control，hint/error 紧跟控件后由 `.multica-field-control` + 提示包装成小组**：结构定为 `<div class="multica-field"><label/><div class="multica-field-body">{children}{hint}{error}</div></div>`，外层 `gap: var(--multica-space-1)` 太小会压缩多控件时——**最终结构**：`.multica-field { display:flex; flex-direction:column; gap: var(--multica-space-1); margin:0; }`，label、control、hint、error 四行垂直排，control 后紧邻 hint/error，整体作为父级 `gap: var(--multica-space-3)` 的一个 item）。label 有 `htmlFor` 才渲染 `<label htmlFor={htmlFor} className="multica-field-label">`，否则渲染 `<span className="multica-field-label">`（避免无关联 label）。 | `hint` 用 `.multica-field-hint`（12px `var(--multica-text-muted)`，`margin: 0`），`error` 用 `.multica-field-error`（12px `var(--multica-danger)`，`role="alert"`，`margin: 0`）。 |
| `SegmentedControl` | `src/client/ui/SegmentedControl.tsx` | `options: Array<{ value: string; label: ReactNode; disabled?: boolean }>; value: string; onChange: (value: string) => void; ariaLabel: string; size?: 'sm' | 'md'` | 视图密度/列表-看板切换、Inbox 筛选分段（不替代 Team 已验收的 `role="tablist"` 二级导航）。实现为 `<div role="group" aria-label={ariaLabel} className="multica-segmented">` + `<button type="button" aria-pressed={...}>` |
| `PageHeader` | `src/client/ui/PageHeader.tsx` | `title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; level?: 1 | 2; bordered?: boolean; onBack?: () => void; backLabel?: string` | Team 各分区页头、Agents/Runtimes/Squads/Members/Issues/Inbox 页头与详情头。`level=1` 渲染 `h1.multica-page-title`（`var(--multica-text-xl)`），`level=2` 渲染 `h2.multica-page-title`（`var(--multica-text-lg)`）；`bordered` 默认 `true` 时仅底部 1px 分隔线，`margin: 0`，`padding: var(--multica-space-3) var(--multica-space-4)` |
| `Section` | `src/client/ui/Section.tsx` | `title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string` | 详情页各分区（运行时/模型、工作目录、操作记录、对话区）。`<section className="multica-section ...">`（`margin: 0`，无外框无底色，`display: flex; flex-direction: column; gap: var(--multica-space-2)`），header 行 `<div className="multica-section-header">`（`h2` 用 `var(--multica-text-sm)` 字重 600 或 `text-base`），操作按钮放右侧 |
| `PropertyGrid` | `src/client/ui/Section.tsx`（同文件导出） | `items: Array<{ label: ReactNode; value: ReactNode }>; className?: string` | 智能体/运行时/小队详情属性列表。输出 `<dl className={`multica-property-grid ${className}`}>` 内 `<div key><dt>{label}</dt><dd>{value}</dd></div>`（与现有 `agent-detail-page.tsx:56-64` DOM 完全一致，保住 `dt` 对比度抽样锚点） |
| `SelectableList` | `src/client/ui/MasterDetail.tsx`（同文件导出） | `items: T[]; selectedId: string \| null; onSelect?: (id: string) => void; renderItem: (item: T, selected: boolean) => ReactNode; itemKey?: (item: T) => string; ariaLabel?: string; className?: string`（`T extends { id: string }`） | 通用可选中列表容器：渲染 `<ul className="multica-selectable-list">` 与 `<li className="multica-selectable-item" data-selected={selected \|\| undefined}>`，由 `renderItem` 渲染行内容（团队行保留 `.multica-team-list-row` 类与内部原生按钮，不强行套 listbox/option role 以免嵌套交互违规）。CSS 只负责行间距与列表 `margin: 0; padding: 0; list-style: none;`，选中视觉由行自身类与 `is-selected`/选中态类（浅底 `var(--multica-active)` + 字重，无边框）表达。用于团队主从列表、运行时绑定智能体列表与收件箱列表容器。 |
| `MasterDetail` | `src/client/ui/MasterDetail.tsx` | `list: ReactNode; detail: ReactNode; detailOpen: boolean; detailEmpty?: ReactNode; onBack?: () => void; backLabel?: string; listWidth?: number; className?: string` | Inbox、Team 各主从页。容器 `<div className="multica-master-detail ...">` 在宽屏为 `display: grid; grid-template-columns: var(--multica-md-list-w, 280px) minmax(0, 1fr); min-height: 0; flex: 1 1 auto; overflow: hidden;`（`listWidth` 通过 inline CSS 自定义属性 `--multica-md-list-w: ${listWidth}px` 传入或 CSS 类档位，inline 自定义属性非颜色/位置值安全）；两列各自 `min-height: 0; overflow-y: auto;`；未选中 `detailOpen=false` 时 detail 槽只渲染 `detailEmpty`（不额外塞第二个空态块），窄屏 `.multica-plugin[data-layout="narrow"] .multica-master-detail` 为单列 grid：`detailOpen` true 隐藏 list、false 隐藏 detail，`onBack` 存在时在 detail 顶部渲染统一返回栏（`Button variant="quiet" size="sm"` + `UiIcon name="back"` + `backLabel`）。团队使用处容器同时挂 `multica-team-split` 类或保留对应选择器满足窄屏正则 |
| `PriorityIndicator` | `src/client/ui/PriorityIndicator.tsx` | `priority: string; showLabel?: boolean`（`showLabel` 默认 `true`） | `list-view.tsx`、`issue-detail.tsx`、紧凑任务行、看板卡等所有优先级展示处。用 `locale.t('enum.priority.' + known)`（`urgent/high/medium/low/none` 键已存在，未知值 fallback `enum.priority.none`），前置 `UiIcon` 新图标，外层 `<span className="multica-priority-indicator" data-priority={priority}>`（`display: inline-flex; align-items: center; gap: var(--multica-space-1); font-size: var(--multica-text-xs); color: var(--multica-text-muted); background: none; border: 0;`；urgent 文字可用 `var(--multica-danger)`） |
| `Icons` 扩充 | 修改现有 `src/client/ui/Icons.tsx` | `UiIconName` 在保留原 11 个值（含 `'chevron'`）基础上新增：`'chevron-down' | 'send' | 'stop' | 'thinking' | 'tool' | 'copy' | 'expand' | 'priority-urgent' | 'priority-high' | 'priority-medium' | 'priority-low' | 'priority-none'` | 下拉箭头（`chevron-down` path 用 `m5 7.5 5 5 5-5` 向下）、发送、停止方块、思考、工具扳手、复制、放大、五档优先级符号。全部沿用 `stroke="currentColor"`、1.5 strokeWidth、`aria-hidden: true` |

**`Select.tsx` 标签修正**：把有 `label` 时的外层 `<label className="multica-select-field ...">` 改为 `<div className="multica-select-field ...">`，内部文字改 `<label className={hideLabel ? 'multica-sr-only' : 'multica-field-label'} htmlFor={controlId}>`，保留 `select` 的 `id`、`aria-invalid`、`aria-describedby`；新增可选 `hint?: ReactNode` 拼入 `describedBy`（`${controlId}-hint`）；错误 `<span>` 保持 `id={errorId}` `role="alert"`。检查 `styles.css` 若有 `label.multica-select-field` 改为 `.multica-select-field`，确保嵌在 `FormField` 或旧 `<label>` 里也不会产生 label 套 label 非法 DOM（迁移页面时外层统一换成 `FormField` 且给 `FormField` 传 `htmlFor` 指向 Select `id` 或 Select 内部自渲染 label——**约定：页面用 `Select` 自带 `label` 时外层不再套 `FormField` 的 label；若用 `FormField label={...} htmlFor={id}` 包装，则 `<Select id={id} hideLabel label={label}>` 或直接无 label + `FormField`**，实施时统一为后一种显式传 `id` 方式，最清晰无歧义）。

**`EmptyState` 复用核对**：现有 `src/client/ui/EmptyState.tsx` 保留导出与 API，各空态（包括 Inbox 未选中空态、Chat 空对话引导、运行时无可用智能体空态）优先复用 `EmptyState`，不再自绘三套带大边框的空盒子。

### D-07 全站页面与 overlay 迁移清单（确保复用落地）

下表为实施时必须完成的消费方替换；每改一个 overlay 文件都要在阶段收尾时统一重算其 `overlaySha256`（不要手算，用 node 脚本遍历改动过的 overlay 条目更新）。

1. `src/client/app/WorkspaceCreateDialog.tsx`：使用增强 `Modal`（明确传 `size` 与统一 footer）；内部字段改用 `FormField` + `TextField`；补 `.multica-workspace-create-form` 的实际 CSS 规则（或直接改用 `.multica-form-grid` / flex column `gap: var(--multica-space-3)` 类，避免无样式裸类）；放弃未保存更改确认若存在改用 `ConfirmDialog`。
2. `src/client/ui/MultiSelect.tsx`、`src/client/ui/ModelPicker.tsx`：按 D-05 基于 `Popover` 重构，`chevron-down` 图标。
3. `overlays/packages/views/issues/components/comment-input.tsx`：
   - 上传改为 `<div className="multica-upload"><Button variant="secondary" size="sm" disabled={disabled || uploading} onClick={() => inputRef.current?.click()}><UiIcon name="plus" size={14} />{t.uploadLabel}</Button><input ref={inputRef} type="file" hidden ... /></div>`（具体 label 键沿用文件里现有 locale key；外层若是 composer 表单注意 `Button` 默认 `type="button"` 不会误提交表单）。保证 `.multica-upload input[type="file"]` 选择器命中。
   - 移除评论 composer 内嵌套 `.multica-form-actions` 造成的双横线与 popover 底色补丁；操作行改为 `.multica-composer-actions`（`display: flex; justify-content: flex-end; align-items: center; gap: var(--multica-space-2); margin: 0; border-top: 0; padding-top: var(--multica-space-2)` 或按设计融入单一底栏），按钮统一 `Button` 组件。
4. `overlays/packages/views/issues/components/issue-detail.tsx`：
   - 删除任务确认（`:248` 附近）改 `ConfirmDialog`：`onConfirm` 直接 `await` 删除调用（不 `try/catch` 吞错，成功后由 `ConfirmDialog` 调 `onClose` 再执行跳转/`setConfirmDelete(false)`——注意 `ConfirmDialog` 的 `onClose` 语义是关闭弹窗，成功后任务跳转逻辑放在 `onConfirm` 内删除成功之后执行，并在 `onClose` 中仅 `setConfirmDelete(false)`；若删除成功后组件已卸载，`setState` 在 React 18 为无害 no-op，跳转照常完成）。
   - 优先级展示换 `PriorityIndicator`；属性区换 `PropertyGrid`（若 DOM 结构适配）或保留 `.multica-property-grid`；分区换 `Section`（消除 `.multica-detail-section > button` 泛化规则，CSS 同步清理）。
   - `.multica-related-link` 链接行改为 `<div className="multica-related-list">` 包裹的链接按钮行，不受操作按钮边框规则影响。
5. `overlays/packages/views/issues/components/list-view.tsx`、`board-view.tsx`：优先级换 `PriorityIndicator`；状态胶囊统一 `<Badge>`；卡片/行选中态去外框（按 D-02）；紧凑行 `<ul>` 结构、≥720px 五列表格与 720px 测量切换逻辑保持不变。
6. `overlays/packages/views/issues/components/issue-runs-dialog.tsx` 与 `execution-log-section.tsx`：弹窗改增强 `Modal`（`size` 与 `bodyLayout` 显式传），`footer` 走 prop，去掉自绘重复 header/footer 和多余横线。
7. `overlays/packages/views/common/task-transcript/agent-transcript-dialog.tsx`：按 D-03 迁移到 `Modal size="full" bodyLayout="fixed"` + `footer`，去掉 `:has()` 依赖；内部事件流容器 `flex: 1; min-height: 0; overflow: auto;`；关闭按钮在 header 由 Modal 自带，页脚仅保留必要操作（如复制/重试，按钮用 `Button`）。
8. `overlays/packages/views/inbox/components/inbox-page.tsx`：
   - 布局改 `MasterDetail`（或修正原 grid 条件渲染）：未选中 `detailOpen=false` 时宽屏渲染 `list` + `detailEmpty`（空态占满右侧 detail 列），窄屏只渲染 `list`；**不再在未选中时把 `.multica-inbox-detail-empty` 作为列表下方的第二行渲染**（原 `inbox-page.tsx:290` 问题根除）。保留 `.multica-inbox-detail-empty` 类供既有测试断言存在，只是位置与互斥关系正确。
   - 筛选工具栏与批量操作栏统一 `padding: var(--multica-space-2) var(--multica-space-3)`、`align-items: center`、`gap: var(--multica-space-2)`，按钮用 `Button`、搜索用 `SearchInput`、分段筛选用 `SegmentedControl`（保留既有测试查询的文本/role/name）。
9. `overlays/packages/views/inbox/components/inbox-snooze-menu.tsx`：按 D-05 改 `Popover` 菜单；同步检查 `inbox-ui.test.ts` 中 Snooze 打开/选择断言是否需要补 `role="menuitem"` 兼容（若原测试按文本查 button 则 `menuitem` 角色按钮仍能被文本查询命中，实施时跑测试核实）。
10. `overlays/packages/views/members/member-detail-page.tsx`（含 `.multica-member-list` 渲染处）与 `overlays/packages/views/layout/` 相关容器（若有成员页布局壳）：
    - 找到 `.multica-member-list` 外层容器，使成员页主体内容区为 `flex: 1 1 auto; min-height: 0; overflow-y: auto;`（若 `.multica-team-page` 自身 `overflow: hidden` 是裁切元凶，则在成员页把滚动放到内容包装元素上并设 `min-height: 0`），保证成员多时可滚动到底部且最后一行操作按钮可见。
    - 成员移除/角色确认改 `ConfirmDialog`，裸按钮改 `Button`；`PropertyGrid`/`Section` 复用（`member-profile-card.tsx` 同步检查）。
11. `overlays/packages/views/agents/components/agents-page.tsx`、`agent-detail-page.tsx`、`create/manual-create-agent-page.tsx`：
    - `agents-page.tsx`：二级 tab 保持 roving `role="tablist"` 不动；页头改 `PageHeader`（副标题用真实描述文案新 locale key，不再用 `noAgentsBody` 空态文案）；选中态列表行保留 `.multica-team-list-row` 类；窄屏选中 Agent 时列表隐藏、详情显示并提供 `onBack` 返回列表（接入 `MasterDetail` 或同等窄屏互斥逻辑）。新建/编辑态把 `defaultRuntimeId`（若来自运行时详情入口）传给 `ManualCreateAgentPage`。
    - `agent-detail-page.tsx`：`ManualCreateAgentPage` 在 `agents-page.tsx:49` 渲染处透传 `defaultRuntimeId`；详情操作区统一 `.multica-detail-actions`（保留编辑、复制、归档/恢复、运行记录等按钮）；归档确认改 `ConfirmDialog`（`onConfirm` 直接 `await call('agent.archive', ...)` 不包吞错的 `action()`，失败留窗显示 `locale.errorMessage`）；`<dl className="multica-property-grid">` 改用 `PropertyGrid`；下方挂载 `<AgentChatPanel ... />`（见 D-12）。
    - `manual-create-agent-page.tsx`：props 增加可选 `defaultRuntimeId?: string`；初始 `runtimeId` state 改为 `agent?.runtimeId ?? defaultRuntimeId ?? runtimes[0]?.id ?? ''`（仅初始值，`agent` 为编辑态时优先 `agent.runtimeId`）；文本输入改 `TextField`/`TextAreaField`，`Select` 用统一 `FormField`/`Select` 关联方式（遵循 D-06 单一 label 约定）；底部按钮统一 `.multica-form-actions` 由 `Button` 渲染（保留 `button[type="submit"]` 供测试与表单提交命中；弹窗模式下 `form` 的 submit 与 Modal footer 按钮关联用 `form={formId}` 属性——`manual-create-agent-page.tsx` 已有 `formId = useId()`，沿用该机制，确保 `.multica-modal-footer button[type="submit"]` 继续命中）。保留现有 `blockedArgs`、模型目录刷新、`agent.create`/`agent.update` 逻辑与 `onSaved` 回调签名不变。
12. `overlays/packages/views/runtimes/components/runtimes-page.tsx`、`runtime-detail-page.tsx`、`runtime-list.tsx`（路径以实际文件为准）：
    - 列表选中态去外框、状态用 `Badge`（离线/在线 tone 统一），页头用 `PageHeader`；运行时详情保留原有探测、模型目录、环境变量/配置分区，新增「绑定智能体与对话」分区（见 D-12），若运行时删除/停用有确认框改 `ConfirmDialog`。
13. `overlays/packages/views/squads/components/squads-page.tsx`、`squad-detail-page.tsx`：
    - 归档确认改 `ConfirmDialog`（`onConfirm` 抛异常由 ConfirmDialog 显示；**同时保留 `data-testid` 或错误文本匹配使 `TEST-33b` 继续通过**——先读 `TEST-33b` 断言的选择器再迁移，若它查 `.multica-inline-error` 或特定 class，可在 ConfirmDialog 的 `Notice` 上传 `className` 或保留相应错误 class，或者在测试中同步更新选择器；优先让 ConfirmDialog 错误容器带既有兼容 class 并更新测试为更语义化断言）。
    - `squad-detail-page.tsx:110,113` 同一 error 内外重复渲染只保留一处；成员多选（`MultiSelect`）字段用 `FormField` 包装并保证 label 关联；窄屏主从返回与 `MasterDetail` 一致。

### D-08 通用 Chat 组件：展示层、投影纯函数与样式契约

**分层原则**：`ChatView`/`ChatComposer` 是纯 UI（不发 HTTP、不直接调 `chat.send`），任何页面都可拿数据直接复用；`AgentChatPanel` 是连接 Host 数据与权限流程的业务容器（供智能体详情、对话 Modal、运行时详情共用）。全部放 `src/client/`，通过 `@multica/dsh/ui/...` 或相对 `../ui/...` 在 `src/client` 内部引用（`src/client` 内互相引用不受 overlay 相对路径限制——核实 `upstream-imports.mjs` 只扫 overlays 的导入目标；保险起见 `src/client` 内部沿用现有 `Button.tsx` 的 `./Button.tsx` 风格，`overlays` 引用它们一律用 `@multica/dsh/ui/...`）。

**文件划分**（全部加入 `clientSupportFiles`）：
- `src/client/app/chat-model.ts`：纯函数消息投影与输入辅助，零 React 依赖，便于 node:test 直接测。
  - `buildChatTurns(runs: RunView[], eventsByRun: Record<string, RunEvent[]>): ChatTurnView[]`
  - `buildChatTurn(run: RunView, events: RunEvent[]): ChatTurnView`
  - `summarizeToolInput(input: Record<string, unknown>): string`（本地纯函数：优先 `query` → `file_path`/`path`（短路径）→ `pattern` → `command`/`cmd`（去 shell 包装并截断 120 字符）→ `description` → `prompt`（截断 120）→ `skill` → 首个长度 <120 的非空字符串值；不返回 undefined，空则 `''`）
  - `deriveThreadTitle(firstPrompt: string): string`（截断 40 字符，去多余空白）
- `src/client/ui/ChatView.tsx`：导出 `ChatView`、`ChatComposer` 以及类型 `ChatBlock`、`ChatTurnView`（类型也可从 `chat-model.ts` 导出并 re-export，避免循环依赖——**类型统一定义在 `src/client/app/chat-model.ts` 或 `src/client/types.ts`**：放 `chat-model.ts` 导出类型，`ChatView.tsx` `import type { ChatTurnView, ChatBlock } from '../app/chat-model.ts'`，单向依赖无环）。文件内私有子组件 `ToolCallCard`、`ThinkingCard`、`TurnStatusBar` 不额外建文件。
- `src/client/api/chat-data.ts`：`useChatHistory`、`useChatThreads` hooks 与类型 `ChatHistoryResult`、`ChatThreadSummary`（见 D-10）。
- `src/client/app/AgentChatPanel.tsx`：业务对话容器（内嵌/弹窗共用，见 D-12）；另有可选草稿 store `src/client/app/chat-drafts.ts`（zustand）。

**`ChatBlock` 与 `ChatTurnView` 类型**：

```ts
export type ChatBlock =
  | { kind: 'text'; text: string }
  | { kind: 'thinking'; text: string }
  | { kind: 'tool'; callId: string; tool: string; summary: string; inputText: string; resultText?: string; failed?: boolean; complete: boolean };

export interface ChatTurnView {
  runId: string;
  userText: string;
  status: 'queued' | 'dispatched' | 'running' | 'completed' | 'failed' | 'cancelled';
  failureReason?: string | null;
  blocks: ChatBlock[];
  errorText: string | null;
  continuity: 'new' | 'resumed' | 'fresh-fallback' | null;
  createdAt: string;
  completedAt: string | null;
  attempt: number;
}
```

**`buildChatTurn` 投影规则**（精确算法，单测直接对照）：
1. `events` 先拷贝并按 `sequence` 升序排序。`blocks` 初始空数组；维护 `lastTextBlockIndex: number | null` 与 `accumulatedDeltaText`（当前连续文本块的 delta 累积内容），`openCalls = new Map<string, number>()`（`callId` → 在 `blocks` 中的下标）。
2. 遍历每个 `item`（`item.event` 记作 `ev`）：
   - `ev.type === 'message'`：
     - 若 `ev.delta === true`：若 `lastTextBlockIndex !== null` 且该块仍是 `blocks` 最后一个元素（即未被 tool/thinking 打断），把 `ev.content` 追加到该块 `text` 与 `accumulatedDeltaText`；否则 push 新 `{ kind: 'text', text: ev.content }` 并重置 `accumulatedDeltaText = ev.content`、更新 `lastTextBlockIndex`。
     - 若 `ev.delta === false`：若 `lastTextBlockIndex !== null` 且对应块在末尾且（`accumulatedDeltaText === ev.content` 或 `ev.content.startsWith(accumulatedDeltaText)`），把该块 `text` **替换**为 `ev.content`（去重/补全），重置 `accumulatedDeltaText = ''` 并设 `lastTextBlockIndex = null`（标记该块已封口，后续若再有新文本则开新块，避免多段回复粘在一起；但若后面只有 tool 事件也无妨）；否则若 `ev.content` 非空白且不等于末尾文本块内容，push 新文本块。空 `content` 忽略。
     - 这样同时满足：Claude 先发 delta 再发相同全量 → 只显示一次且不截断；无 delta 的 provider 直接发 `delta:false` → 每段独立成块；多段回复中间夹工具调用 → 各自独立气泡文本块。
   - `ev.type === 'thinking'`：把连续 thinking 合并进当前最后一个 `thinking` 块（若 `blocks` 末尾是 `thinking` 块则追加 `ev.content`，否则 push 新块）；任何 thinking 事件打断当前文本块的 `lastTextBlockIndex` 连续性（设为 null），避免把工具前的文本与工具后的文本拼成一段。thinking 同样适用 `delta` 追加逻辑（`delta:false` 时若已等于当前 thinking 块内容则跳过，否则替换/追加去重：采用与 message 相同的简化合并：若当前末尾 thinking 块文本为空或 `ev.content.startsWith(已有text)` 且 `delta:false` 则替换，否则 delta 追加——单测覆盖常见序列）。
   - `ev.type === 'tool_use'`：打断文本连续性（`lastTextBlockIndex = null; accumulatedDeltaText = ''`）。在 `blocks` 中 push `{ kind: 'tool', callId: ev.callId, tool: ev.tool, summary: summarizeToolInput(ev.input), inputText: safeJson(ev.input), complete: false }`，记录 `openCalls.set(ev.callId, blocks.length - 1)`（若同 `callId` 已存在则更新原位置，不重复 push）。
   - `ev.type === 'tool_result'`：若 `openCalls.has(ev.callId)` 且对应位置是 tool 块 → 原地更新该块的 `resultText = ev.output`、`failed = ev.failed === true`、`complete = true`；否则 push 一个 orphan 工具块（`complete: true`，标题用 `ev.tool` 或 `ev.callId`），保证重连/截断后结果不丢。不打断已有文本块内容（结果渲染在卡片内，不生成独立文本气泡）。
   - `ev.type === 'error'`：收集到本轮 `errors: string[]`（按字符串去重）。
   - `ev.type === 'status' | 'usage' | 'unknown'`：不生成气泡块（`status` 如 `steering_accepted`、`resumed` 属于内部协议噪音；`usage` 可在后续需要时放元信息，本期不显示；`unknown` 原始帧不进聊天气泡以免 base64/协议噪音刷屏）。
3. 遍历结束后：
   - 若 `blocks` 中没有任何非空 `text` 块且 `run.status === 'completed'` 且 `run.output?.trim()` → push 一个 `{ kind: 'text', text: run.output }` 兜底块（或者放在 blocks 末尾；若只有 thinking/tool 则追加在末尾，符合“先看过程后看结论”）。
   - 合并错误：`run.status === 'failed'` 且 `run.error` 非空时，若 `errors` 中没有与 `run.error` 相同（或 `run.error` 包含其中某条且非泛化包装）的文本则加入 `errors`；`errorText = errors.length ? errors.join('\n') : (run.status === 'failed' ? run.error : null)`。`cancelled` 时不把 `'Cancelled by user'` 当红色报错展示（由状态条以本地化「已取消」中性展示）。
   - `userText = run.prompt`（用户原文气泡）。
4. 多轮排序：外层 `buildChatTurns` 按 `(run.createdAt, run.id)` 升序排（与后端 `chat.history` 返回顺序一致；前端再排一次防御乱序）。同一 `conversationId` 的轮次即为一串「用户气泡 + 助手回复卡」序列。

**脱敏与 Markdown**：展示 `run.error` / `tool result` 前可再过一次轻量脱敏（后端 `appendEvent` 已用 secrets 脱敏，前端不掌握明文 secrets 列表，因此直接渲染后端脱敏后字符串，并禁止把 `raw` 未规范化内容直接 `dangerouslySetInnerHTML`）；Markdown 复用现有 `src/client/ui/Markdown.tsx`（内部已是 `react-markdown` + `remark-gfm`，默认不启用 raw HTML 渲染，安全）。用户消息气泡按纯文本 `white-space: pre-wrap` 渲染（保留换行，不把用户输入当 Markdown 链接解析以避免注入钓鱼链接样式）。

**`ChatView` 交互与 props**：

```ts
export interface ChatViewProps {
  turns: ChatTurnView[];
  active?: boolean;                       // 面板是否可见（弹窗关闭时内嵌仍可见则各自独立）
  emptyState?: ReactNode;
  onCancelRun?: (runId: string) => void;
  onResendTurn?: (turn: ChatTurnView) => void; // 失败/取消轮点击重新发送
  resendDisabled?: boolean;
}
```

- 每轮 DOM 结构：`<article className="multica-chat-turn" data-run-id={turn.runId} data-status={turn.status}>` 内：
  - 用户气泡 `<div className="multica-chat-user-row"><div className="multica-chat-bubble-user">{turn.userText}</div></div>`（右对齐，`max-width: min(85%, 68ch)`，浅 accent/surface-2 底，圆角 8px）。
  - 助手区 `<div className="multica-chat-assistant-col">`（左对齐，`min-width: 0`）：`continuity === 'fresh-fallback'` 时顶部渲染 `<Notice tone="info">{t('chat.continuityFallback')}</Notice>`；按 `turn.blocks` 顺序渲染：text 块 `<div className="multica-chat-bubble-assistant"><Markdown ... /></div>`；thinking 块 `<details className="multica-chat-thinking"><summary>{t('chat.thinking')}</summary><div className="multica-chat-thinking-body">{block.text}</div></details>`（默认折叠，内容纯文本 `white-space: pre-wrap`）；tool 块 `<details className="multica-chat-tool" data-tool-status={...}><summary><UiIcon name="tool" size={14} /><span>{block.tool}</span><span className="multica-chat-tool-summary">{block.summary}</span></summary><div className="multica-chat-tool-body">{block.inputText 折叠/截断展示}{block.resultText}</div></details>`（工具详情中 raw JSON/输出属于数据内容，标签与「输入/输出」小标题全部走 locale）。
  - 底部元信息/状态行 `.multica-chat-turn-meta`（12px `var(--multica-text-muted)`）：根据 `turn.status` 显示：
    - `queued` / `dispatched`：本地化「排队中」+ 可选「取消」`Button variant="quiet" size="sm"`（调 `onCancelRun(turn.runId)`）。
    - `running`：旋转/脉冲点（CSS 动画，在 `@media (prefers-reduced-motion: reduce)` 下关闭动画）+ 「运行中」+「停止」`Button variant="secondary" size="sm"`（调 `onCancelRun`）。
    - `completed`：不显示冗余大标签（或仅极淡的完成时间元信息，避免每轮重复胶囊 Badge 噪音）。
    - `failed`：错误摘要条（`role="alert"`，标题本地化「运行失败」，`errorText` 放可展开 `<details>` 防止长堆栈刷屏；若 `failureReason` 为 `conversation_workdir_missing` 或错误含该码则优先展示 `locale.errorMessage({ code: 'conversation_workdir_missing' })`）+「重新发送」`Button variant="secondary" size="sm"`（调 `onResendTurn(turn)`）。
    - `cancelled`：本地化「已停止/已取消」弱提示（不报错样式）。
- 滚动跟随（`ChatView` 内）：容器 `<div className="multica-chat-scroll" onScroll={...}>`（`flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden;`）。用 `ref` 记录 `stickToBottom`（初始 true；`onScroll` 中判断 `scrollHeight - scrollTop - clientHeight <= followThresholdPx`（默认 64px）更新 `stickToBottomRef.current`）。`useLayoutEffect` 在 `turns` 引用变化时若 `stickToBottomRef.current` 为 true 则设置 `el.scrollTop = el.scrollHeight`。当用户上翻导致 `stickToBottom` 为 false 且内容增长时，在容器右下/底部居中悬浮 `<Button className="multica-chat-jump-bottom" ...>{t('chat.backToBottom')}</Button>`（点击设 `scrollTop = scrollHeight` 并恢复 `stickToBottom = true`）。切换 `conversationId` 时由容器传 `key={conversationId}` 或监听 `turns[0]?.runId` 重置 `stickToBottom = true` 并滚到底部（采用给内部 `<ChatView key={conversationId}>` 由 `AgentChatPanel` 传 key，最干净）。

**`ChatComposer` 组件与 props**：

```ts
export interface ChatComposerProps {
  value: string;                                  // 受控草稿
  onChange: (next: string) => void;
  onSend: () => void;
  disabled?: boolean;                             // 归档/未绑定 runtime 等硬禁用
  sending?: boolean;                              // 本次 chat.send HTTP 请求 pending（防双击重复提交）
  placeholder?: string;
  footerNote?: ReactNode;                         // 权限/排队提示短文本
}
```

- 结构：`<div className="multica-chat-composer"><textarea ... rows={3} value={value} onChange={...} onKeyDown={...} disabled={disabled || sending} placeholder={...} aria-label={...} /><div className="multica-chat-composer-bar">{footerNote}<Button variant="primary" size="sm" disabled={disabled || sending || !value.trim()} busy={sending} onClick={onSend}><UiIcon name="send" size={14} />{sendLabel}</Button></div></div>`。
- 高度自适应：CSS `min-height: 72px; max-height: 180px; resize: vertical;`（简单稳定，不搞 JS 测高抖动）；textarea 继承 `.multica-plugin textarea` 边框规则但外层卡片统一包裹（`.multica-chat-composer` 本身 1px `var(--multica-input-border)` 圆角 8px 背景 `var(--multica-input-bg)`，内部 textarea 可 `border: 0; box-shadow: none; background: transparent; min-height: 64px;` 聚焦时外层 `:focus-within` 高亮 `var(--multica-focus)`——注意 visual-contract 测试组件区允许 `border-color` 用 `var(--multica-focus)`，不允许裸 hex）。
- 键盘：`onKeyDown` 中 `if (event.key !== 'Enter' || event.shiftKey) return;`；`if (event.nativeEvent.isComposing || event.keyCode === 229 || composingRef.current) return;`（同时维护 `onCompositionStart`/`onCompositionEnd` 设置 `composingRef.current`，双保险覆盖 Safari 中文输入法 compositionend 与 keydown 时序问题）；通过后 `event.preventDefault(); if (!disabled && !sending && value.trim()) onSend();`。

**Chat 专用样式要求**：所有颜色 `var(--multica-*)`、字号只用 `--multica-text-xs/sm`（不引入 13px）、间距只用 `--multica-space-*`（避免 5/7/9/14px）、z-index 用 `var(--multica-z-sticky)` 或普通流内定位（「回到底部」按钮放 composer 上方绝对定位于 `.multica-chat-panel`（`position: relative`）内，z-index `var(--multica-z-sticky)`）、圆角 `var(--multica-radius-1)` 或 `var(--multica-radius-pill)`。

### D-09 Host `chat.send` / `chat.history` / `chat.threads` action 契约与实现位置

**注册位置**：新建 `src/host/modules/run/chat-actions.ts` 导出 `createChatActions(runs: RunService): Record<string, ActionDefinition>`，在 `src/host/index.ts` 的 `createApiHandler({ actions: { ... } })` 中追加 `...createChatActions(runs)`（放在 `createRunActions` 之后即可，键名 `'chat.send'`/`'chat.history'`/`'chat.threads'` 不与既有键冲突）。`RunService` 上新增 public 方法 `sendChat`（供 `chat.send` 调用）与只读查询方法（`chatHistory`/`chatThreads` 或直接在 action 内用 `runs.repository()` 与 `db.read` 查询——查询逻辑放 `RunRepository` 新方法 `chatThreads(workspaceId, filter)` / 在 `chat-actions.ts` 内通过 `runs` 暴露的查询封装，**统一放 `RunService` 公开方法 + `RunRepository` 数据查询**，保持 action 文件只做 zod 校验与参数转发，与现有 `actions.ts` 风格一致）。新增 host 源码文件**不需要**加 `clientSupportFiles`（该列表只管 client 文件；若 manifest 有 host feature `pluginEntries` 登记要求，实施时跑 `npm run upstream:check` 按报错提示把 `src/host/modules/run/chat-actions.ts` 加入 `features` 中对应 run/host feature 的 `pluginEntries`——先 grep `src/host/modules/run/service.ts` 在 manifest 中的位置，放在同一个 feature 的 `pluginEntries` 里最稳妥）。

**1. `chat.send`**：
- 定义：`{ input: chatSendSchema, workspaceRequired: true, handle: (payload, context) => runs.sendChat(context.workspaceId!, payload, { requestId: context.requestId }) }`。
- `chatSendSchema`（`z.object({...}).strict()`）：
  - `agentId: idSchema`（`src/shared/contracts` 的 `idSchema` 已用于 `agent.list` 等，核实 `idSchema` 即 UUID 校验——`actions.ts` 中 `issueId: idSchema` 同款，直接使用）
  - `conversationId: idSchema`（UUID）
  - `text: z.string().trim().min(1).max(65536)`
  - `authorized: z.boolean().optional()`
  - `inPlaceAuthorized: z.boolean().optional()`
- `RunService.sendChat(workspaceId, input, { requestId })`：
  - 事务模式照抄 `dispatch`：`if (this.host.inTransaction) return this.sendChatNow(workspaceId, input, requestId); return withTransaction(this.host.db, () => this.sendChatNow(workspaceId, input, requestId));`（`sendChatNow` 内部全部同步调用 `this.host.db` / `insertRun` / `auditAuthorization`，与 `dispatchNow` 一致；注意 `auditAuthorization` 是 private 同步方法，`sendChatNow` 作为 `RunService` 成员方法可直接调用）。
  - `sendChatNow` 预检顺序（在 `withIdempotency` 之前，与 `dispatchNow` 对齐）：
    1. 查 Agent：`SELECT id,runtime_id,workdir_mode,workdir_path,permission_mode,model,reasoning_effort FROM agents WHERE id=? AND workspace_id=? AND archived_at IS NULL`。查不到 → `return { status: 'blocked', reason: 'agent_unavailable' }`（与 `dispatchNow` 一致；**不写 audit**，因为 `agent_audit.agent_id` 虽有 FK 可空，不存在/跨工作区时不写最干净）。
    2. 查 `runtimeId = agent.runtime_id`：若为空 → 调 `this.auditAuthorization(workspaceId, null, agent.id, null, { outcome: 'blocked', reason: 'runtime_unavailable', permissionMode: agent.permission_mode, workdirMode: agent.workdir_mode, workdirPath: agent.workdir_path })`（需 `auditAuthorization` 内部在写库时所在事务内——`dispatchNow` 已直接在非显式 `host.write` 的 `withTransaction` 里调 `auditAuthorization` 并直接 `db.prepare.run`，照此实现即可）并返回 `{ status: 'blocked', reason: 'runtime_unavailable' }`。若 `runtime_id` 非空再查 `SELECT id FROM runtimes WHERE id=? AND workspace_id=?` 确认记录存在（防御外键），不存在同样 blocked `runtime_unavailable`。**注意：不检查 runtime `status === 'online'`**——离线允许入队排队（由 scheduler 等上线后认领），离线提示由 UI 根据 `runtime.status` 展示。
    2.5. 会话目标归属：查同 `workspace_id` 且 `trigger_type='chat' AND trigger_id=input.conversationId` 的最早一轮（`ORDER BY created_at ASC,id ASC LIMIT 1`）。存在且其 `agent_id !== agent.id` 或 `runtime_id !== agent.runtime_id` → 写 blocked 审计并返回 `{ status: 'blocked', reason: 'conversation_target_mismatch' }`（补双语 `run.outcome.reason.conversation_target_mismatch` 键）。此检查在 `withIdempotency` 前，不占幂等键。
    3. 解析 `workdirPath`：`agent.workdir_path ?? this.options.defaultWorkdir(workspaceId, null, null)`（无 Issue，故无 project local_root；若 `defaultWorkdir` 依赖 issue 参数，传 `(workspaceId, null, null)` 与签名 `defaultWorkdir: (workspaceId, issueId: string | null, projectId: string | null) => string | null` 完全匹配）。若空 → 写 blocked 审计并返回 `{ status: 'blocked', reason: 'local_directory_required' }`。**入队时 `workdirPath` 传解析出的原始根目录字符串**（不要传任何 worktree actualPath）。
    4. 权限预检（与 `dispatchNow` 同一表达式）：
       - `needsAutonomy = agent.permission_mode === 'isolated-autonomous'`，`needsInPlace = agent.workdir_mode === 'in_place'`。
       - 先判全局禁用：`needsInPlace && !this.options.allowInPlace` → 写 `reason: 'in_place_disabled'` blocked 审计并返回 `{ status: 'blocked', reason: 'in_place_disabled' }`（无论 `inPlaceAuthorized` 是否为 true；`dispatchNow` 与 `run.retry` 同样以此区分，避免全局禁用伪装成单次确认）。
       - 再判单次确认：若 `(needsInPlace && !input.inPlaceAuthorized) || (needsAutonomy && !this.options.isolatedAutonomy && !input.authorized)`：
         `reason = needsInPlace ? 'in_place_confirmation_required' : 'permission_confirmation_required'`；写 blocked 审计（含 `permissionMode`、`workdirMode`、`workdirPath`）并返回 `{ status: 'blocked', reason }`。**不进入 `withIdempotency`**。
    5. 预检通过后进入幂等与插入：
       ```ts
       return withIdempotency(this.host.db, { workspaceId, requestId, action: 'chat.send' }, () => {
         const now = new Date().toISOString();
         const run = this.insertRun({
           workspaceId,
           issueId: null,
           agentId: agent.id,
           runtimeId: agent.runtime_id!,
           squadId: null,
           triggerType: 'chat',
           triggerId: input.conversationId,
           triggerMemberId: this.options.workspaces.localMember(workspaceId)?.id ?? null,
           prompt: input.text,
           attempt: 1,
           retryOf: null,
           providerSessionId: null,
           continuity: 'new',
           workdirMode: agent.workdir_mode,
           workdirPath,
           permissionMode: agent.permission_mode,
           model: agent.model ?? null,
           reasoningEffort: agent.reasoning_effort ?? null,
           modelSnapshotSource: 'agent',
           authorizedAt: input.authorized || input.inPlaceAuthorized || (needsAutonomy && this.options.isolatedAutonomy) ? now : null,
           authorization: {
             autonomy: needsAutonomy && (this.options.isolatedAutonomy || input.authorized === true),
             inPlace: needsInPlace && input.inPlaceAuthorized === true,
           },
         });
         return { status: 'queued' as const, runId: run.id, conversationId: input.conversationId, run };
       });
       ```
       - 这里复用了 `insertRun` 全部现成逻辑：写 `agent_audit`（当 `authorizedAt` 非空时，`action='run.authorized'`，`details.inPlace/autonomy` 正确），使 `RunPermissionService.hasApproval` 启动时直接放行不再二次确认；`in_place` 每轮是新 `run.id`，新审计行只属于本轮，不会跨轮复用；写 `run.queued` outbox；不写 `issue_activities`（因 `issueId` 为 null）。
       - **边界说明**：若智能体 `in_place` 但宿主 `allowInPlace === false`，`sendChatNow`/`dispatchNow` 在步骤 4 直接返回 `in_place_disabled`（即使前端传了 `inPlaceAuthorized: true` 也一样），`run.retry`/`steer` 同样以此码拒绝；前端 `permissionScope('in_place_disabled')` 为 null，不弹单次确认框而直接展示 `runOutcomeMessage` 的 `in_place_disabled` 可操作文案（提示开启 `allowInPlace` 或改 `worktree`），保留草稿且不产生多余授权重发；只有 `allowInPlace=true` 未确认时的 `in_place_confirmation_required` 才弹确认框（见 D-13）。
- **返回类型**与既有 `RunOutcome` 兼容：`{ status: 'queued', runId, conversationId, run }` 与 `{ status: 'blocked', reason }`。`runOutcomeMessage(locale, outcome)` 读取 `outcome.status`/`outcome.reason` 可直接工作（`outcome` 上多出的 `conversationId/run` 字段被忽略，client 侧定义 `ChatSendOutcome` 类型承载）。

**2. `chat.history`**：
- zod `input`：`z.object({ conversationId: idSchema, runLimit: z.number().int().min(1).max(100).default(50) }).strict()`，`workspaceRequired: true`。
- 实现：新增 `RunService.chatHistory(workspaceId, input)` 与 `RunRepository.chatRuns(workspaceId, conversationId, limit)`，整体放在一次 `this.host.read((db) => ...)` 只读快照内完成（`HostDatabase.read` 与 `eventsPullAction` 中用法一致）：
  - 查 runs（**取最近 `runLimit` 轮，再按时间升序输出**，避免升序 `LIMIT` 永远只拿最早几轮导致新轮不可见）：
    ```sql
    SELECT * FROM runs WHERE id IN (
      SELECT id FROM runs
      WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=?
      ORDER BY created_at DESC, id DESC LIMIT ?
    ) ORDER BY created_at ASC, id ASC
    ```
    行结果用 `repository` 既有 `mapRun` 映射为 `RunView[]`。
  - 每轮事件：对该页每个 run 调 `RunRepository.events(workspaceId, run.id, 0, 500)`（取 `sequence > 0` 升序的前 500 条规范化事件），并额外执行 `SELECT count(*) AS count FROM run_events WHERE workspace_id=? AND run_id=?` 得 `totalEvents`，计算唯一截断字段 `omittedEvents = Math.max(0, totalEvents - events.length)`（表示该轮尚未返回的后续事件条数，不含猜测）。`eventsByRun` 的值类型固定为 `{ events: RunEvent[]; omittedEvents: number }`。
  - 单轮超过 500 事件的极端长工具链场景由前端按需调既有 `run.events` action 分页补齐（见 D-10「加载完整过程」），默认历史请求保持有界、轻量。
  - 返回形状（固定）：
    ```ts
    {
      conversationId: string,
      runs: RunView[], // 按 (createdAt, id) 升序
      eventsByRun: Record<string, { events: RunEvent[]; omittedEvents: number }>,
    }
    ```
  - 空会话返回 `{ conversationId, runs: [], eventsByRun: {} }`；跨工作区 `conversationId` 因 `WHERE workspace_id=?` 天然返回空。

**3. `chat.threads`**：
- zod `input`：`z.object({ agentId: idSchema.optional(), runtimeId: idSchema.optional(), limit: z.number().int().min(1).max(50).default(20) }).strict()`，`workspaceRequired: true`。
- SQL 聚合（`RunRepository.chatThreads(workspaceId, filter)` 中实现）：
  - 先聚合会话主表（按 `MAX(updated_at)` 或 `MAX(created_at)` 排序；用子查询取每会话统计避免 SQLite 非聚合列歧义）：
    ```sql
    SELECT r.trigger_id AS conversation_id,
           COUNT(*) AS run_count,
           MIN(r.created_at) AS created_at,
           MAX(r.created_at) AS last_run_at
    FROM runs r
    WHERE r.workspace_id = ? AND r.trigger_type = 'chat' AND r.trigger_id IS NOT NULL
      ${agentId ? 'AND r.agent_id = ?' : ''}
      ${runtimeId ? 'AND r.runtime_id = ?' : ''}
    GROUP BY r.trigger_id
    ORDER BY last_run_at DESC, r.trigger_id DESC
    LIMIT ?
    ```
    （注意外层 `ORDER BY` 引用 `r.trigger_id` 在 GROUP BY 中合法，SQLite 支持；`updated_at` 会在状态变化时更新但 `last_run_at` 用 `MAX(r.updated_at)` 更贴近“最近活跃”——改为 `MAX(r.updated_at) AS last_active_at` 排序。）
  - 对每个会话页（最多 50 个，页内再查 N 次小 SQL 或一次 `IN (...)` 查 runs 后在 JS 分组——**选定一次查这些 conversationId 的全部 runs（按 created_at ASC, id ASC）在 JS 分组计算**，最多 `limit * 平均轮数` 行，加防御上限如最多扫最近 2000 行；实现简单且能准确拿到首条 `prompt` 作标题、`agentId`/`runtimeId`（同一会话目标 agentId 固定，若用户中途切了 runtime 或改绑则以首轮/最近轮为准——取**最近一轮的 `agentId`/`runtimeId`** 与**首轮 `prompt` 作 title**）：
    - `title = deriveThreadTitle(第一轮.run.prompt)`（纯前端/Host 共用的截断函数：trim 后把换行替换为空格，超 40 字符截断加 `…`；若服务端写进 DTO 避免前端重复算，服务端直接算好 `title` 字符串——标题本身是用户输入内容非英文标签，i18n 契约测试不拦截动态字符串）。
    - `updatedAt = 各轮最大 updatedAt`（用 `runs.updated_at` 最大值，反映最后一轮完成时间）；`lastStatus = 按 (createdAt, id) 最后一轮的 status`（用 `updatedAt` 最新的轮可能因并行而歧义，会话内串行所以最后一轮即 `(createdAt, id)` 最大轮）。
  - 返回：`{ threads: Array<{ conversationId: string; agentId: string; runtimeId: string; title: string; createdAt: string; updatedAt: string; runCount: number; lastStatus: RunStatus }> }`（外层包 `{ threads: [...] }` 对象而非裸数组，与多数 list 接口风格及演进兼容；`chat.history` 也是对象）。在 design 与 tasks 中固定这两个返回形状，前后端一次对齐。

### D-10 前端 Chat 数据 hooks 与缓存失效

在 `src/client/api/chat-data.ts` 新增（加入 `clientSupportFiles`）：

```ts
export function useChatHistory(call: HostCall, workspaceId: string | undefined, conversationId: string | null) {
  return useQuery({
    queryKey: ['runs', workspaceId, 'chat-history', conversationId],
    queryFn: ({ signal }) => call<ChatHistoryResult>('chat.history', { conversationId: conversationId! }, { workspaceId, signal }),
    enabled: Boolean(workspaceId && conversationId),
    // 会话有活跃轮时不必另起 setInterval 轮询：run.* outbox 事件已由 Shell 全局事件源失效本 queryKey
  });
}

export function useChatThreads(call: HostCall, workspaceId: string | undefined, filter: { agentId?: string; runtimeId?: string }) {
  return useQuery({
    queryKey: ['runs', workspaceId, 'chat-threads', filter.agentId ?? null, filter.runtimeId ?? null],
    queryFn: ({ signal }) => call<{ threads: ChatThreadSummary[] }>('chat.threads', {
      ...(filter.agentId ? { agentId: filter.agentId } : {}),
      ...(filter.runtimeId ? { runtimeId: filter.runtimeId } : {}),
      limit: 20,
    }, { workspaceId, signal }),
    enabled: Boolean(workspaceId),
  });
}
```

- **为何不用 `useRunEvents` 且流式能自动刷新**：
  - 既有 `useRunEvents`（`run-data.ts:16`）为每个 runId 各起一个 `EventSource` 或轮询器，多轮会话会同时挂 N 个订阅；本方案禁止在 Chat 面板使用它逐轮订阅。
  - 已核实 `RunService.appendEvent`（`service.ts:305-318`）每写一条规范化事件都会 `appendOutbox` 一条 `type: 'run.event'`（`entityId = runId`）。Shell 全局 `useMulticaEvents`（`pollMs` 默认 `eventPollMs = 1000`）拉到 `run.event` / `run.queued` / `run.status` / `run.completed` 后，`applyEventToQueryCache` 因 `type.startsWith('run.')` 自动失效 `['runs']` 根键。
  - 由于 `useChatHistory` 与 `useChatThreads` 的 queryKey 都以 `['runs', workspaceId, ...]` 开头，它们会随全局事件自动 refetch：运行中有新事件时约 1 秒内刷新出流式文本，会话空闲时没有任何新 outbox 事件 → 不发生 refetch（无后台空转轮询）。`event-source.ts` 零改动。
- **请求体大小与历史窗口控制**：`useChatHistory` 调用时显式传 `runLimit: 20`（`chat.history` schema 默认 50 满足 spec，UI 传 20 控制单次拉取量）；用户点击「加载更早消息」时把本地 `runLimit` 状态加 20（上限 100），`chat.history` 按“最近 N 轮”语义返回（见 D-09 修正后的 SQL）。每轮事件默认最多返回 500 条并带 `omittedEvents` 计数。
- **按需加载完整单轮过程**：`AgentChatPanel` 维护 `extraEventsByRun: Record<string, RunEvent[]>`（本地 state）。当某轮 `eventsByRun[runId].omittedEvents > 0` 时，该轮底部渲染「加载完整过程」`Button`；点击后循环调用既有 `run.events`（`afterSequence` 取当前该 run 已知最大 `sequence`，`limit: 500`，直到单批返回条数 `< limit`），把拉到的 `RunEvent[]` 存入 `extraEventsByRun[runId]`。计算 `buildChatTurns` 输入时，对该 run 把 `history.events` 与 `extraEventsByRun[runId]` 合并并按 `sequence` 去重排序，从而避免后续 `chat.history` refetch 把已展开的完整事件截断回前 500 条。
- **发送后立即刷新**：`chat.send` 返回 `status: 'queued'` 后，在 `onSuccess` 中 `await queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] })`（同时覆盖 `chat-history` 与 `chat.threads` 以及既有运行列表），用户消息与排队状态立即上屏，无需等下一个 `eventPollMs` 周期。取消运行（`run.cancel`）与手动 `run.retry` 后同样失效 `['runs', workspaceId]`。
- **`chat.send` 的 `requestId` 生成与重用规则**（与 D-13 权限确认配合）：
  - 每次用户在输入框点击发送时，若草稿内容未变且处于「权限预检 → 确认 → 带授权重发」流程中，**必须沿用同一个 `requestId`**；一旦请求成功入队（`queued`）或用户取消确认/修改了文本/开始全新一次手动发送，则生成新的 `crypto.randomUUID()`。
  - 若因网络超时/`host_unavailable` 导致请求结果未知，界面在输入框上方显示可重试错误 Notice（含「重试发送」按钮），重试时使用**同一 `requestId`** 和相同文本再次调 `chat.send`，由 `withIdempotency` 保证不会重复建 Run（防「超时报错后用户再点一次变成两条消息」）。

### D-11 Host 会话内串行调度、认领时 session 解析、结算隔离与禁自动重试

**选择**：改动集中在 `src/host/modules/run/service.ts`、`scheduler.ts`、`retry-policy.ts`（或仅 `service.ts` 调用处判断），不改变 `runs` 表结构与 `run.dispatch`/`run.retry` 既有对外契约。

1. **`finalize` 的 Issue 副作用守卫与 chat 禁自动重试**（`service.ts`）：
   - `shouldRetry` 计算改为：`initial.triggerType === 'chat' ? false : automaticRetryEligible({ ... })`。这样 `chat` Run 即使 `failureReason`/`retryable`/`automaticRetry` 满足自动重试条件也不会插入 `insertRetry` 子 Run（`retryRun` 恒为 `null`），也不会因 `process_cleanup_unconfirmed` 卡重试队列；用户重发通过 `chat.send` 入队新轮。`run.retry` 手动接口本身不改签名与校验（外部若直接对手动选中的 chat Run 调 `run.retry`，`insertRetry` 继承 `triggerType='chat'` 与 `triggerId`，会作为该会话队尾新轮参与同一套串行与认领时 session 解析，依然安全）。
   - 事务内副作用分支改为严格按 `initial.issueId` 非空判定：
     - `if (status === 'completed') { if (initial.issueId) { comments.addInTransaction(...); this.updateIssueStatus(..., 'in_review', ...); } }`
     - `else if (status === 'failed') { if (!shouldRetry && initial.issueId) { inbox.notifyRunFailure(...); this.updateIssueStatus(..., 'todo', ...); } }`（去掉原有的非空断言 `initial.issueId!` 裸调用；`!shouldRetry` 对无 Issue chat 本就恒 true，守卫后直接跳过）
     - `else if (status === 'cancelled' && initial.issueId)` 保持原样（已有守卫）。
     - `fresh-fallback` 的 `issue_activities` 与 `run.continuity` outbox 段（`service.ts:378`）：`issue_activities` 写入已由 `if (result.continuity === 'fresh-fallback' && initial.issueId)` 守卫；`appendOutbox(... type: 'run.continuity')` 目前在 `if` 内——确认该段整体在 `if (... && initial.issueId)` 块内（是的，`378-391` 整块都在 if 内），因此 chat Run `fresh-fallback` 只更新 `runs.continuity` 字段并正常发 `run.completed` outbox，不污染 `issue_activities`。前端读取 `run.continuity` 即可展示降级提示。
   - `completed && !output.trim()` 转 `failed`（`failureReason: 'empty_or_unparseable_output'`）对所有 Run 保留（chat 空输出视为失败并可在 UI 手动重发，符合聊天直觉）。`transition(..., 'running')` 中 `if (target === 'running' && current.issueId) updateIssueStatus('in_progress')` 已有守卫无需改；`insertRun` 中 `issue_activities` 已有 `if (input.issueId)` 守卫无需改。

2. **`RunScheduler.claimNext` 的会话 FIFO 与认领时 session 解析**（`scheduler.ts:33-82` 的 `host.write` 回调内）：
   - 在既有 `if (fresh.retryOf)` 检查之后、`in_place` 路径互斥检查之后、`UPDATE runs SET status='dispatched'` 之前插入 chat 会话规则：
     ```ts
     let resolvedSessionId: string | null = null;
     let resolvedContinuity: 'new' | 'resumed' = 'new';
     if (fresh.triggerType === 'chat' && fresh.triggerId) {
       const activeSibling = db.prepare(`SELECT id FROM runs
         WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? AND id<>?
           AND status IN ('dispatched','running') LIMIT 1`).get(fresh.workspaceId, fresh.triggerId, fresh.id);
       if (activeSibling) return null; // 跳过该候选，继续 for 循环看下一个候选会话
       const earlierQueued = db.prepare(`SELECT id FROM runs
         WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? AND id<>?
           AND status='queued' AND (created_at < ? OR (created_at = ? AND id < ?)) LIMIT 1`)
         .get(fresh.workspaceId, fresh.triggerId, fresh.id, fresh.createdAt, fresh.createdAt, fresh.id);
       if (earlierQueued) return null;
       const prevSession = db.prepare(`SELECT provider_session_id AS sid FROM runs
         WHERE workspace_id=? AND trigger_type='chat' AND trigger_id=? AND id<>?
           AND provider_session_id IS NOT NULL AND provider_session_id<>'' AND status IN ('completed','failed','cancelled')
         ORDER BY created_at DESC, id DESC LIMIT 1`).get(fresh.workspaceId, fresh.triggerId, fresh.id) as { sid: string } | undefined;
       const capsRow = db.prepare('SELECT capabilities_json FROM runtimes WHERE id=? AND workspace_id=?').get(fresh.runtimeId, fresh.workspaceId) as { capabilities_json: string } | undefined;
       let canResume = false;
       try { canResume = capsRow ? (JSON.parse(capsRow.capabilities_json) as { resume?: unknown }).resume === true : false; } catch { canResume = false; }
       if (prevSession?.sid && canResume) { resolvedSessionId = prevSession.sid; resolvedContinuity = 'resumed'; }
     }
     ```
   - 清理未确认持久守卫（在事务外先检查、事务内复查计数，避免把 async 进程检查放进 SQLite 写事务）：SchedulerOptions 增加可选 `processInspector?: ProcessInspector`（默认 `new LocalProcessInspector()`）。对 chat candidate，先查同会话 `process_cleanup_confirmed=0` 的历史行，逐一 `await inspector.inspect(run)`：全部返回 `state==='dead'` 时在 `host.write` 中把这些行 `process_cleanup_confirmed` 更新为 1；任一返回 `alive`/`unknown`/`mismatch` 则 `continue` 跳过该 candidate（后续轮保持 queued，UI 可取消 queued 轮）。随后 `host.write` 的 chat 分支仍复查 `process_cleanup_confirmed=0` 存在即 `return null`，再执行 activeSibling、earlierQueued 与 session 检查。该守卫同时覆盖用户取消与 `RunRecoveryService.recoverWorkspace` 产生的 `processCleanupConfirmed=false`。
     要点：
     - **会话串行与同 runtime/agent 并发参数的关系**：现有 `scheduler.ts:63` 还有 `currentActive.filter(run => run.agentId === fresh.agentId).length >= agent.max_concurrent_tasks`（默认每 Agent 并发上限）。若某 Agent `max_concurrent_tasks` 默认是 1，则同 Agent 不同会话也只能串行；若默认大于 1，则不同会话可并发。spec 写的是「不同会话之间仍可并发且继续受全局、运行时与智能体并发上限约束」——与该判断完全兼容（spec 措辞保留了 `max_concurrent_tasks` 限制），所以不改 `:63` 的 Agent 并发检查。
     - 同会话串行检查**放在 `:64` `retryOf` 检查之后或合并均可**，关键是 `return null` 发生在 `host.write` 事务回调内表示跳过该候选、进入外层 `for` 下一个 candidate（与 `:57`/`:59` 等现有 return null 语义一致，外层 `for` 继续）。
     - **认领 UPDATE 一并写 session**：把 `:70` 的 UPDATE 改为：
       ```ts
       const result = db.prepare(`UPDATE runs SET status='dispatched',lease=?,revision=revision+1,updated_at=?,
         provider_session_id=CASE WHEN ?='chat' AND ? IS NOT NULL THEN ? WHEN ?='chat' THEN NULL ELSE provider_session_id END,
         continuity=CASE WHEN ?='chat' THEN ? ELSE continuity END
         WHERE id=? AND workspace_id=? AND status='queued'`)
         .run(lease, now, fresh.triggerType, resolvedSessionId, resolvedSessionId, fresh.triggerType, fresh.triggerType, resolvedContinuity, fresh.id, fresh.workspaceId);
       ```
       （或拆成两条更直白的分支 SQL：chat 分支 `UPDATE ... SET status='dispatched', lease=?, provider_session_id=?, continuity=?, revision=revision+1, updated_at=?`，非 chat 分支走原 SQL——**选定拆两个分支 SQL 更清晰、零误伤非 chat 列**。）
     - 认领后 `this.runs.get(fresh.workspaceId, fresh.id)` 返回最新 `RunView`，`supervisor.execute` 拿到的 `current.providerSessionId` 即为认领时刻解析出的 session，`adapter.execute({ sessionId: current.providerSessionId, ... })` 直接续跑。
     - **为什么入队时不快照 session 而是认领时解析**：`insertRun` 入队写 `providerSessionId: null, continuity: 'new'`，避免「第 1 轮还在 running 时第 2 轮入队快照到 null」导致后续丢上下文；即使手动 `run.retry` 经由 `insertRetry` 预填了 `original.providerSessionId`，chat 分支认领 UPDATE 也会用最新会话 session 覆盖它，保持会话一致。

### D-12 工作目录跨轮复用、Bridge 跳过与错误映射

1. **`WorkdirService.prepare` 的 chat worktree 复用**（`src/host/agent/workdir.ts`）：
   - `prepare(run, confirmation)` 开头现有逻辑 `const existing = this.existing(run.workspaceId, run.id); if (existing) return existing;` 保留（重试/恢复同一 Run 幂等）。
   - 在 `if (run.workdirMode === 'in_place')` 分支之后、`let root: string` 执行 `canonicalDirectory(run.workdirPath)` 之前，插入 chat 会话分支（注意 `canonicalDirectory(run.workdirPath)` 目前位于 `:129` 在 `in_place` 判断之前！**必须把 chat worktree 复用检查放在 `canonicalDirectory(run.workdirPath)` 之前**，避免 `run.workdirPath` 若因某种原因指向已不存在路径时提前抛错，并让复用分支自己 canonicalize 首个 `original_path`）：
     ```ts
     if (run.triggerType === 'chat' && !run.issueId && run.triggerId && run.workdirMode === 'worktree') {
       const first = this.host.db.prepare(`SELECT rw.original_path, rw.actual_path, rw.base_commit, rw.branch
         FROM run_workdirs rw JOIN runs r ON r.id = rw.run_id AND r.workspace_id = rw.workspace_id
         WHERE rw.workspace_id=? AND r.trigger_type='chat' AND r.trigger_id=?
         ORDER BY r.created_at ASC, r.id ASC, rw.rowid ASC LIMIT 1`)
         .get(run.workspaceId, run.triggerId) as { original_path: string; actual_path: string; base_commit: string | null; branch: string | null } | undefined;
       if (first) {
         if (!existsSync(first.actual_path)) {
           throw new WorkdirError('conversation_workdir_missing', `Conversation worktree no longer exists: ${first.actual_path}`, false);
         }
         const actualPath = canonicalDirectory(first.actual_path);
         const managedRoot = realpathSync(path.join(this.stateDir, 'worktrees'));
         const relative = path.relative(managedRoot, actualPath);
         if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
           throw new WorkdirError('unsafe_workdir', `Conversation worktree escapes managed root: ${actual_path}`, false);
         }
         return await this.record(run, {
           originalPath: canonicalDirectory(first.original_path),
           actualPath,
           mode: 'worktree',
           baseCommit: first.base_commit,
           branch: first.branch,
           authorized: false,
         });
       }
     }
     ```
     - 若 `first` 不存在（会话首轮）：继续走原有 `canonicalDirectory(run.workdirPath)` → `git rev-parse --show-toplevel` → `git worktree add -b multica/run/<runId> <stateDir>/worktrees/<ws>/run/<runId> <baseCommit>`（`issueComponent` 对无 issue 已是 `'run'`，`target` 目录含 `run.id`，首轮 target 唯一不会撞 `worktree_exists`）。
     - 后续轮复用首个 `actual_path`（branch 沿用首个 `branch`，`baseCommit` 用首个 `base_commit`），**不执行 `git worktree add`**。每轮各自调 `this.record` 写自己 `run_id` 的 `run_workdirs` 行与 `run.workdir_prepared` 审计，并 `UPDATE runs SET workdir_path=actualPath, base_commit=..., branch=...`。
     - 跨会话/跨轮安全：因调度器保证同会话同时最多 1 个活跃 Run，同一 worktree 目录不会被同会话两轮并发写。若外部进程修改了同一 worktree 或手动 `run.retry` 触发了不同会话的并行（`triggerId` 不同则各自不同会话目录，互不影响），不会共享目录。
     - `diff_summary` 口径：`summarize` 用该轮 `run_workdirs.base_commit` 跑 `git diff`，后续轮 `base_commit` 为首轮基准，因此 `diff_summary` 是**会话累计变更**（如实说明，Chat 面板本期不展示 diff 统计数字，不误导用户以为只是单轮增量）。
     - `WorkdirError` 第三个参数 `retryable`：查 `workdir.ts` 的 `WorkdirError` 构造函数签名确认参数顺序（`in_place` 分支用过 `new WorkdirError('workdir_locked', ..., true)`，说明第三参是 `retryable: boolean`）——`conversation_workdir_missing` 必须传 `false`（非 retryable），否则 supervisor 会走 `requeue` 死循环重排！**这是必须写进实施注意点的一条**：`new WorkdirError('conversation_workdir_missing', message, false)`（或省略第三参用默认 false，先读 `WorkdirError` class 定义确认默认值）。
     - `conversation_workdir_missing` 失败后 `supervisor` catch 会把 `message` 经 `redactText` 后写入 `run.error` 并 append `error` 事件、`finalize` failed（`chat` 不自动重试），前端按 D-08 规则匹配错误文本含 `conversation_workdir_missing` 或 `WorkdirError` code 时展示 `locale.errorMessage({ code: 'conversation_workdir_missing' })` 本地化文案，并把原始路径放详情折叠里。
     - 确认 `src/host/routes/api.ts` 的 `WorkdirError` 捕获：若 `prepare` 在 supervisor 内调用异常不会走 HTTP `api.ts`（supervisor 已 catch finalize），所以 `api.ts` 的 `domainStatus` 无需为 `conversation_workdir_missing` 特判；`domainStatus` 既有规则已对 `_not_found` 返 404、权限类返 409，无需改 `api.ts`（除非 `sendChat` 预检抛 `DomainError`——本设计 `sendChat` 预检全走 `{ status: 'blocked', reason }` 正常返回，只有 zod 参数错误由路由返回 `invalid_payload`，因此 **`src/host/routes/api.ts` 零改动**）。

2. **Bridge 跳过**（`src/host/agent/supervisor.ts:119-129`）：
   - 把 `if (this.options.bridge)` 改为 `if (this.options.bridge && current.triggerType !== 'chat')`。
   - 结果：`chat` 运行不调用 `bridge.start(current.id)`、不注入 `DSH_MULTICA_BRIDGE_SOCKET`/`TOKEN`/`RUN_ID`/`WORKSPACE_ID`/`AGENT_ID`（这些 env 本来就都在该 if 块内，仅服务 bridge CLI 调用）；`adapter.execute` 仍通过显式参数拿到 `runId`、`issueId: null`、`sessionId` 等；`loadSecrets(current.agentId)` 在 bridge 块之前执行，故 `secrets = Object.values(env)` 仍包含全部 Agent 密钥用于事件与错误日志脱敏（`supervisor.ts:130` `secrets = Object.values(env)` 在 bridge 块外，保留不动）。
   - 不改 `src/host/bridge/service.ts`（保留无 Issue `issue_scope_mismatch` 守卫作为纵深防御）；supervisor `finally` 里的 `bridge.stopAll` / 清理逻辑若有按 runId 清理也无害（未 start 的 runId stop 是 no-op，先确认 `supervisor.ts` 240–255 行 cleanup 块对未启动 bridge 的处理安全——实施时读该段确认，若 `bridge.stop` 对未启动 id 抛错则同样加 `triggerType !== 'chat'` 守卫）。

### D-13 团队对话容器 `AgentChatPanel` 与智能体/运行时详情集成

**共享草稿与临时会话状态**：新建 `src/client/app/chat-drafts.ts`（基于已声明依赖 `zustand@^5`，无新依赖）：

```ts
interface ChatDraftState {
  drafts: Record<string, string>;                        // key: `${workspaceId}:${conversationId}`
  setDraft: (workspaceId: string, conversationId: string, value: string) => void;
  clearDraft: (workspaceId: string, conversationId: string) => void;
}
export const useChatDraftStore = create<ChatDraftState>((set) => ({ ... }));
```

- 草稿存在模块级 store 而非组件 `useState`，因此内嵌 `AgentChatPanel` 与从它打开的 `AgentChatDialog`（也是 `AgentChatPanel`）同时挂载或先后切换时读写同一份草稿；两个视图共用 `conversationId` 与 React Query 缓存，关闭弹窗后内嵌面板自然显示最新草稿与消息（满足 spec「内嵌与弹窗共享消息和草稿」）。
- 当前选中的 `conversationId` 用组件 state（`AgentChatPanel` 内部 state 提升到共享容器或 store？需求说「内嵌与弹窗共享会话切换」，所以**当前 `conversationId` 也应由同一个可控 owner 管理**：设计 `AgentChatPanel` 支持可选受控 props `conversationId?: string`、`onConversationChange?: (id: string) => void`，非受控时内部 state 默认初始会话。然后在 `AgentDetail` / `RuntimeDetail` 侧用一个小组件 `AgentConversationHost`（或直接由 `AgentChatPanel` 内置弹窗按钮，让弹窗挂在 `AgentChatPanel` 内部！）。
  - **最简且天然同步的结构**：`AgentChatPanel` **自己内部持有 `dialogOpen` state，并在内部渲染 `{dialogOpen && <Modal size="full" bodyLayout="fixed" ...><AgentChatSurface .../></Modal>}`**，即**内嵌面板和弹窗共享同一个 `AgentChatPanel` 实例的 `conversationId` state、`runLimit` state、`extraEventsByRun` state 和 zustand 草稿**！这样根本不需要受控提升 `conversationId`，弹窗只是同一个组件树里的放大视图，所有状态天然 100% 同步！
  - 采用该结构：`AgentChatPanel` 内部拆出纯视图组合 `renderConversationBody()`（返回 `<ChatView .../> + 底部状态/Composer`），内嵌时渲染在 `.multica-chat-panel`（带工具栏：会话标题、「最近会话」下拉/弹层、「新对话」按钮、「在弹窗中打开」按钮）中；`dialogOpen` 为 true 时再渲染 `<Modal size="full" bodyLayout="fixed" title={agent.name} description={...} onClose={() => setDialogOpen(false)}>{renderConversationBody()}</Modal>`（Modal 内部容器 `.multica-chat-dialog-content` 设 `flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;` 复用同一 `renderConversationBody()` 的 DOM 与 hooks——**注意**：`ChatView` 的滚动 DOM 在内嵌与弹窗中不能同时渲染两份而产生两个焦点/两个 textarea id 冲突！
    - **处理**：当 `dialogOpen === true` 时，内嵌位置渲染一个占位提示（如「对话已在弹窗中打开」或直接复用同一份内容只在弹窗中渲染），即 `{dialogOpen ? <div className="multica-chat-inline-placeholder">{t('chat.openInDialogHint')}</div> : renderConversationBody()}`，同时 `<Modal ...>{renderConversationBody()}</Modal>`。这样任一时刻 `renderConversationBody()` 只挂载一份 DOM！草稿在 zustand 里、消息在 React Query 里、会话 id 在组件 state 里，切换挂载零丢失，也避免重复 `id` 与屏幕阅读器重复朗读。内嵌草稿输入到一半点「在弹窗中打开」→ 内嵌卸载 Composer、弹窗挂载 Composer 读取同一 zustand 草稿 → 文本原样出现（满足 spec Scenario「内嵌与弹窗共享草稿」）。这个方案非常干净，写死进 design。）

**`AgentChatPanel` props 与内部状态**（文件 `src/client/app/AgentChatPanel.tsx`，登记 `clientSupportFiles`）：

```ts
export interface AgentChatPanelProps {
  call: HostCall;                     // 与团队页一致的 HostCall 类型
  workspaceId: string;
  agent: AgentView;                   // 当前对话目标智能体（含 runtimeId、archivedAt、workdirMode、permissionMode、model 等）
  runtime?: RuntimeView | null;       // 调用方已加载的运行时对象（用于在线/离线判断；缺省时内部可用 useRuntimes 或由父级保证传入）
  onEditAgent?: () => void;           // 「编辑智能体」入口（未绑定 runtime 提示使用）
}
```

内部状态与数据流：
1. **会话选择与历史**：
   - `const threadsQuery = useChatThreads(call, workspaceId, { agentId: agent.id });`
   - `conversationId` state（字符串，初始 `null` 表示尚未选定）：首次拿到 `threadsQuery.data` 后若本地 `conversationId === null` 且未标记「用户主动点了新对话」（`forceNewRef`）：若 `threads[0]` 存在则设 `conversationId = threads[0].conversationId`（默认打开最近会话，继续多轮对话）；否则设 `conversationId = crypto.randomUUID()`（本地生成，**此时不发任何请求创建会话记录**；`useChatHistory` 对该 UUID 返回空 `runs`）。
   - 「新对话」按钮：生成 `crypto.randomUUID()` 设为新 `conversationId`（不同 `conversationId` 的草稿 key 不同，互不覆盖；`ChatView` 以 `key={conversationId}` 重置滚动跟随到顶部/底部空态）。
   - 「最近会话」切换器：用 `Popover`（`role="menu"` 或列表弹层）列出 `threadsQuery.data?.threads`（每项显示 `thread.title`、`runCount`（本地化「{count} 轮」）、`updatedAt` 本地时间格式化、状态点），点击后设 `conversationId = thread.conversationId` 并关闭 Popover。为空时菜单内显示本地化「暂无历史对话」文本。
   - 外层 `AgentChatPanel` 挂载或 `agent.id` 变化时重置上述 per-agent 状态：`AgentChatPanel` 内部用一个子组件 `<AgentChatSession key={`${workspaceId}:${agent.id}`} ... />` 承载会话 state，切换目标 Agent 时 React 自动卸载旧 key 子树、挂载全新 state 子树（草稿因在 zustand 按 `conversationId` 存而互不污染，新 Agent 初始自动选它自己的最近会话或新 UUID）——**这是保证「切换目标不串会话」最简单可靠的 React 机制，写进 design**。
2. **历史与投影**：`useChatHistory(call, workspaceId, conversationId)` 显式传 `runLimit`（初始 20）；`turns = useMemo(() => buildChatTurns(data.runs, mergedEventsMap), [data, extraEventsByRun, runLimit])`。加载中显示内嵌 skeleton/文本状态（`role="status"` 本地化「加载对话中」），查询错误显示 `Notice tone="error"` + 重试按钮（`refetch()`）。
3. **发送与权限确认状态机**：
   - `sendText(rawText?: string, overrideConversationId?: string)`：
     - 取 `text = (rawText ?? draft).trim()`；若为空或 `sending` 或 `agent.archivedAt` 为真或无 `agent.runtimeId` → 忽略。
     - 确定本次 `requestId`：`pendingAttemptRef` 存 `{ text, requestId }`；若复用条件（上一次因 `host_unavailable` 网络未知失败且文本未变）沿用旧 `requestId`，否则 `crypto.randomUUID()`。
   - **发送前 UI 权限预判**（让权限弹窗在 `chat.send` 之前就出现，减少一次空跑 HTTP；同时保留后端 blocked 兜底）：
     - `needsInPlace = agent.workdirMode === 'in_place'`：无论任何轮次都先弹 `ConfirmDialog`（`tone="primary"`，标题 `t('chat.confirmInPlaceTitle')`，正文 `t('chat.confirmInPlaceBody')`，确认按钮文案 `t('chat.confirmSend')`）。用户点确认 → 调 `doSend({ inPlaceAuthorized: true }, requestId)`；用户取消 → 关闭 ConfirmDialog、不发请求、**不清草稿**（注意：只有 `doSend` 返回 `status === 'queued'` 后才 `clearDraft`！）。
     - `needsAutonomy = agent.permissionMode === 'isolated-autonomous'`：UI 不知道宿主 `isolatedAutonomy` 全局配置是否已放开，处理策略：**不预先盲弹 autonomy 弹窗（若宿主 `isolatedAutonomy=true` 会直接放行，盲弹会让用户多确认一次）**，而是直接先发 `chat.send`（带 `inPlaceAuthorized` 若已确认 in_place）；若返回 `status === 'blocked' && reason === 'permission_confirmation_required'`，弹出 `ConfirmDialog`（说明自主执行权限），确认后带 `authorized: true` 与**同一 `requestId`** 重发；若仍 blocked 则按下面 blocked 兜底显示原因、不再弹窗。这样 `isolatedAutonomy=true` 时零打扰，`false` 时弹一次确认，体验与后端配置精确对齐。
     - `in_place` 为什么不也用「先直接发，收到 blocked `in_place_confirmation_required` 再弹窗」的统一兜底模式？——**统一用后端预检驱动最干净！** 若 UI 先盲弹 `in_place` 再发，逻辑也对（`in_place` 每次必弹），但还有「宿主 `allowInPlace=false` 时先弹窗、确认后仍 blocked」的多余弹窗。所以统一改为：
       - **统一发送流程**：首次点击发送（或失败重发、或 queue 后补发）→ 直接调 `chat.send`（仅传 `{ agentId, conversationId, text }`，`requestId` 本次新 UUID，HTTP 请求挂起期间 `sending=true` 禁重复点击，不预弹任何框）。
       - 若返回 `status === 'blocked'` 且 `reason === 'in_place_confirmation_required'` → 弹 `ConfirmDialog`（`t('chat.confirmInPlaceTitle/Body')`），确认后以**同一 `requestId`** 发 `{ ..., inPlaceAuthorized: true }`；取消则保留草稿不发。
       - 若返回 `status === 'blocked'` 且 `reason === 'permission_confirmation_required'` → 弹 `ConfirmDialog`（`t('chat.confirmAutonomyTitle/Body')`），确认后以**同一 `requestId`** 发 `{ ..., authorized: true }`（若该轮同时也缺 `inPlaceAuthorized` 则一并带上已确认的 `inPlaceAuthorized: true`）。
       - 若返回 `in_place_disabled`（宿主 `allowInPlace=false`）→ 直接走下方非确认类 blocked 兜底，不弹确认框也不发带 `inPlaceAuthorized` 的重发。
       - 若带授权重发后仍返回 `status === 'blocked'`（例如 `runtime_unavailable` 或 `agent_unavailable`）→ **不再弹确认框**，直接 `setSendError(runOutcomeMessage(locale, result))`（用 `Notice tone="warning"`/`error` 展示在输入框上方），草稿保留，`sending` 复位。
       - 若返回 `status === 'queued'` → `clearDraft(workspaceId, conversationId)`、`setSendError(null)`、`invalidateQueries({ queryKey: ['runs', workspaceId] })`，界面立即出现该轮用户气泡与排队状态。
     - 这套「先发 → blocked 驱动确认 → 同 `requestId` 带授权重发 → 再 blocked 则显示 `runOutcomeMessage` 停住」的状态机同时满足 spec 的「每次发送前（实际执行前）弹确认、`in_place` 每轮确认、取消保留草稿、授权后仍被拒不死循环」所有 Scenario（spec 表述「发送前弹出确认，确认后才携带 `inPlaceAuthorized` 发起带确认的 `chat.send`」与「用户确认后才携带 `inPlaceAuthorized: true` 发起执行请求」完全吻合：首次探测请求不带授权被后端 blocked 拦截、不建任何 Run、不产生任何副作用，真正的执行运行只在确认后才创建）。在 design 中明确写出这一理由，消除读者对「先探测一次再确认」的疑惑（探测请求不创建 Run、不占幂等键，只写 blocked 审计）。
   - **并发/排队中发送**：当会话已有 `queued` 或 `running` 轮时，Composer 保持可用（用户可连续输入下一轮，入队后由 Host 会话 FIFO 串行执行），按钮文案仍是「发送」并在发送后立即可见新轮排在队尾。这与「运行中停止」并存：停止按钮在 `ChatView` 当前活跃轮的元信息行（取消该活跃 `runId`）。
4. **离线 Runtime 与排队取消**：
   - `runtimeStatus` 取自 `runtime?.status`（由详情页传入，详情页本就有 `useRuntimes`/`useAgent` 数据；若 `runtime` 未传则内部用 `useRuntimes(call, workspaceId)` 按 `agent.runtimeId` 找，避免 N+1 请求——优先由父级传 `runtime`，找不到时兜底 hook）。
   - 当 `agent.runtimeId` 非空且 `runtime && runtime.status !== 'online'`：在 Composer 上方渲染 `<Notice tone="warning">{t('chat.runtimeOfflineQueueHint')}</Notice>`（正文说明运行时将离线、消息排队、上线后自动执行）。发送仍允许（后端允许入队 queued）。
   - 当 `!agent.runtimeId`：渲染 `<Notice tone="warning" actions={<Button size="sm" onClick={onEditAgent}>{t('chat.editAgent')}</Button>}>{t('chat.runtimeUnboundHint')}</Notice>`（`onEditAgent` 由详情页传入切换到 `ManualCreateAgentPage` 编辑态的回调），Composer `disabled`。
   - 当 `agent.archivedAt`：渲染 `<Notice tone="info" actions={<Button size="sm" busy={restoring} onClick={handleRestore}>{t('chat.restoreAgent')}</Button>}>{t('chat.agentArchivedHint')}</Notice>`，`handleRestore` 调 `call('agent.restore', { id: agent.id })`（参数名先核对 `team/actions.ts:44` 的 input schema 是 `{ id }` 还是别的，实施时对齐），成功后 `invalidateTeam(queryClient)`；Composer `disabled` 且 `placeholder` 显示归档只读提示。历史会话切换与浏览保持可用。
5. **重新发送（失败/取消轮）**：`onResendTurn(turn)` 取 `turn.userText` 调上述同一 `chat.send` 流程（生成**新的** `requestId`、以新 Run 入队到当前 `conversationId` 队尾，因为 `retry_of` 为 null 不影响 FIFO）；不改动输入框中正在编辑的 `draft`（`onResendTurn` 不调 `clearDraft`，发送成功后也只清「该 turn.userText 与当前草稿完全相等」的情况——**最稳规则：重发按钮不清草稿，只有从 Composer 主动发送成功才清草稿**，完全满足 spec「重新发送保留输入框草稿」）。
6. **停止/取消运行**：`onCancelRun(runId)` 调 `call('run.cancel', { id: runId })`，失败用 `Notice`/`sendError` 展示 `locale.errorMessage(err)`，成功后 `invalidateQueries({ queryKey: ['runs', workspaceId] })`；取消 queued 立即变 cancelled，取消 running 由后端中断进程并确认清理后落 cancelled。取消当前轮后同会话后续排队轮由调度器自动按 FIFO 继续（符合 spec）。

**智能体详情集成**（`overlays/packages/views/agents/components/agent-detail-page.tsx` 与 `agents-page.tsx`）：
- 在详情页操作区与既有属性 `Section` 之后挂载 `<AgentChatPanel key={agent.id} call={call} workspaceId={workspaceId} agent={agent} runtime={runtime} onEditAgent={...} />`。外层包 `<Section title={t('chat.sectionTitle')}>...</Section>` 或直接 `AgentChatPanel` 自带 `.multica-chat-panel-header`（自带更内聚：标题显示当前 Agent 名/对话标题 + 操作按钮组，详情页不再套两层标题）。
- 内嵌面板高度有界：`.multica-chat-panel { display: flex; flex-direction: column; height: clamp(360px, 52vh, 560px); min-height: 0; border: 1px solid var(--multica-border); border-radius: var(--multica-radius-1); background: var(--multica-surface); overflow: hidden; }`（有外框是合理的，因为它是一个内嵌应用面板/工作表面，内部 header/body/composer 之间只用分隔线）；内部 `.multica-chat-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; }`，Composer 固定底部。详情页整体滚动容器可继续滚动查看运行记录等下方分区。
- `onEditAgent`：从 `agent-detail-page.tsx` 透传或回调到 `agents-page.tsx` 的 `mode='edit'` 状态（查看 `agents-page.tsx:49` 现有 `mode === 'edit' && selected` 渲染 `ManualCreateAgentPage` 的机制——若 `AgentDetailPage` 拿不到切 mode 的回调，可在 `AgentChatPanel` 的未绑定提示按钮点击时通过新增可选 `onEditAgent` prop 由 `agents-page.tsx` 提供；先读 `agents-page.tsx` 与 `agent-detail-page.tsx` 的 props 连接关系再接线）。

**运行时详情集成**（`overlays/packages/views/runtimes/components/runtime-detail-page.tsx`）：
- 在运行时详情中新增「智能体与对话」区域（`Section` 或两栏布局）：
  - 用 `useAgents(call, workspaceId, true)` 获取当前工作区智能体列表（`team-data.ts:19` 已存在，`includeArchived=true` 返回含归档的全部，再客户端过滤 `a.runtimeId === runtime.id`；若 `useAgents` 第三个参数默认行为不同以源码为准），拆为 `activeBoundAgents = bound.filter(a => !a.archivedAt)` 与 `archivedBoundAgents = bound.filter(a => a.archivedAt)`。
  - 渲染绑定智能体列表：每行显示名称、模型（若有）、状态/归档 `Badge` 与「对话」`Button`（点击设置 `selectedChatAgentId = agent.id` 并聚焦对话区输入框——可用一个递增的 `focusNonce` state 传给 `AgentChatPanel` 或在切换后用 `document.querySelector` 之外的方式：给 `AgentChatPanel` 加可选 `autoFocusKey?: string` prop，值变化时若未归档且可用则聚焦内部 textarea）。默认选中：进入详情或切换 runtime 时，若 `selectedChatAgentId` 不属于当前 runtime 的未归档列表，则自动选第一个未归档智能体（`activeBoundAgents[0]?.id ?? null`）。
  - 已归档绑定智能体在列表中以「已归档」`Badge` 标出，点击「查看历史」也可选中查看（`AgentChatPanel` 归档只读态），但不作为默认目标。
  - `selectedChatAgentId` 有对应 Agent 时渲染 `<AgentChatPanel key={`${workspaceId}:${agent.id}`} ... agent={selectedAgent} runtime={runtime} />`。
  - 三种空/归档状态：完全无绑定 Agent 时渲染 `<EmptyState ...>` 与「新建智能体」主按钮；仅有已归档 Agent 时仍渲染归档列表，默认选中 `archivedBoundAgents[0]` 以只读历史模式展示 `AgentChatPanel`，并在分区头部提供「新建智能体」按钮；有未归档 Agent 时默认第一个未归档 Agent。`selectedChatAgentId` 有效时始终渲染对应 `AgentChatPanel`（归档走只读分支）。
    - 已核实 `ManualCreateAgentPage` 根 JSX 自带 `<Modal size="wide">`（`manual-create-agent-page.tsx:116-118`），`AgentsPage` 也是叠加挂载而非页内替换。因此 `createOpen` 时**直接条件挂载** `<ManualCreateAgentPage ... defaultRuntimeId={runtime.id} />`，不得再外包 Modal，也不隐藏运行时详情；`onClose` 仅 `setCreateOpen(false)`，`onSaved(newAgent)` 执行 `setCreateOpen(false); setSelectedChatAgentId(newAgent.id); await invalidateTeam(queryClient)`。
- `ManualCreateAgentPage` 的 `defaultRuntimeId` 仅作为 `useState` 初始值（`useState(agent?.runtimeId ?? defaultRuntimeId ?? runtimes[0]?.id ?? '')`）：当组件用 `key` 或条件挂载打开时初始生效，不在后续 `defaultRuntimeId` prop 变化时覆盖用户已手动改选的 runtime（避免后台 runtimes 刷新重置表单选择）。

### D-14 多语言词典与类型补充

在 `locale/zh-CN.json` 与 `locale/en.json` **同步**新增以下键（两边键集合、占位符必须完全一致，通过 `i18n-contract.test.ts`；值中不出现未配对的 `_one`/`_other` 单复数陷阱——计数文案如带 `{count}` 不使用复数后缀键就不受 `_one`/`_other` 规则约束，若用 `_one` 必须同时加 `_other` 且占位符一致。为简单起见统一用普通键 + `{count}` 插值，不加 `_one`/`_other`）：

1. **枚举与错误码**：
   - `enum.trigger.chat`：`直接对话` / `Direct chat`（若运行记录按 `triggerType` 查 `enum.trigger.${triggerType}` 展示，该键自动生效）。
   - `error.code.conversation_workdir_missing`：`该对话的工作目录已不存在，请新建对话后再试。` / `This conversation's working directory no longer exists. Start a new conversation to continue.`
   - `run.outcome.reason.conversation_target_mismatch`：`该会话已绑定其他智能体或运行时，请新建对话。` / `This conversation belongs to another agent or runtime. Start a new conversation.`
2. **Chat 相关键（统一 `chat.*` 前缀，约 35 个键）**：列出必须覆盖的语义清单（具体 key 名在 tasks 给出固定表，实施一次写全）：
   - 面板/工具栏：`chat.panelTitle`（对话）、`chat.newChat`（新对话）、`chat.recentChats`（最近对话）、`chat.noRecentChats`（暂无历史对话）、`chat.openInDialog`（在弹窗中打开）、`chat.openInDialogHint`（对话已在弹窗中打开，关闭弹窗后在此处继续）、`chat.loadOlder`（加载更早消息）、`chat.loading`（正在加载对话…）、`chat.loadFullTrace`（加载完整过程）、`chat.turnsCount`（`{count} 轮对话` / `{count} turns`）。
   - 消息流与状态：`chat.emptyTitle`（开始与 {name} 对话——含 `{name}` 占位符两边一致）、`chat.emptyBody`（直接输入消息即可发起多轮对话，无需创建任务）、`chat.thinking`（思考过程）、`chat.toolInput`（调用参数）、`chat.toolOutput`（返回结果）、`chat.toolRunning`（执行中）、`chat.continuityFallback`（上次会话无法续接，本轮已作为新会话继续，上下文可能不完整）、`chat.backToBottom`（回到底部）、`chat.runFailed`（运行失败）、`chat.errorDetails`（错误详情）、`chat.cancelledTurn`（已停止）、`chat.queuedHint`（排队中，前面的对话完成后自动执行）。
   - Composer 与状态：`chat.composerPlaceholder`（输入消息，Enter 发送，Shift+Enter 换行）、`chat.send`（发送）、`chat.stop`（停止）、`chat.cancel`（取消）、`chat.retrySend`（重新发送）、`chat.sendFailed`（发送失败，点击重试）、`chat.retry`（重试）。
   - 权限确认：`chat.confirmInPlaceTitle`（确认写入原目录）、`chat.confirmInPlaceBody`（该智能体将直接在你的工作目录中执行本次对话请求，修改可能立即影响本地文件。确认继续发送吗？）、`chat.confirmAutonomyTitle`（确认自主执行权限）、`chat.confirmAutonomyBody`（该智能体使用自主权限模式，可能自动执行工具与命令。仅在信任本次请求时继续。）、`chat.confirmSend`（确认并发送）。
   - 状态与运行时：`chat.agentArchivedHint`（该智能体已归档，可查看历史对话；恢复后才能继续发送。）、`chat.restoreAgent`（恢复智能体）、`chat.restoring`（正在恢复…）、`chat.runtimeUnboundHint`（该智能体未绑定运行时，暂时无法对话。请编辑智能体绑定运行时。）、`chat.editAgent`（编辑智能体）、`chat.runtimeOfflineQueueHint`（当前运行时不在线。发送的消息会排队保留，待运行时上线后自动执行；你也可以取消排队。）。
   - 运行时详情绑定列表：`chat.boundAgentsTitle`（绑定智能体与对话）、`chat.boundAgentsEmpty`（该运行时下还没有智能体）、`chat.startChat`（对话）、`chat.viewHistory`（查看历史）、`chat.noRuntimeAgentsTitle`（暂无可对话的智能体）、`chat.noRuntimeAgentsBody`（为该运行时新建一个智能体后即可直接开始对话，不会自动创建隐式智能体。）、`chat.createAgentForRuntime`（新建智能体）、`chat.selectChatTarget`（选择对话智能体）、`chat.archivedBadge`（复用已有 `enum` 或现有归档文案键——若已有 `team.archived` 等键直接复用不重复造键）。
   - 页头副标题：`team.agentsSubtitle`（管理智能体、模型与运行环境，直接发起对话）等替换误用的 `noAgentsBody`（先查现有 `team.*` 词典是否已有合适描述键，有则复用、无则新增）。
3. **公共组件通用键**：先检查 `common.confirm`、`common.cancel`、`common.closeDialog`、`common.back` 是否已存在（`Modal.tsx` 用了 `common.closeDialog` 与 `common.close`，`common.cancel` 大概率已有——实施时先 grep，只补确实缺的键，如 `common.confirm` 若缺则补 `确认`/`Confirm`）。

### D-15 测试策略与既有断言迁移

**测试分层**（全部不依赖真实外部模型 CLI）：

1. **纯函数与 Host 单元/集成测试**（`node --test`，放 `MulticaPlugin/test/`）：
   - `test/chat-model.test.ts`：直接测 `buildChatTurn`/`buildChatTurns`/`summarizeToolInput`/`deriveThreadTitle`。覆盖：连续 `delta:true` 合并；随后 `delta:false` 全量相等/前缀超集去重替换；无 delta 多段 message 各自成块；工具调用打断文本连续性；`tool_use`/`tool_result` 按 `callId` 配对（乱序结果、orphan result、同 callId 重复）；thinking 合并且默认折叠标记；completed 无 text 块用 `run.output` 兜底；空 output 但 completed（理论被后端转 failed，纯函数仍安全）不崩；`error` 事件与 `run.error` 去重；`cancelled` 不生成红色 `errorText`；`fresh-fallback` 字段透出；不同 `run` 的 events 不串轮。
   - `test/chat-host.test.ts`：基于现有 Host 测试 fixture（参考 `issue-execution.test`/`five-providers-integration.test.ts`/`permissions.test.ts` 的建库与 `createApiHandler` 或直接 `RunService`/`RunScheduler` 实例化方式），用 fake provider adapter 测：
     - `chat.send` zod 严格性（空白/超长/非 UUID/多余字段 400 `invalid_payload` 且无新 Run）；合法发送字段断言（`issueId=null, triggerType='chat', triggerId=conversationId, retryOf=null, squadId=null, prompt=text, continuity='new'` 入队时 `providerSessionId=null`）。
     - 跨工作区/归档/不存在 Agent → `blocked` `agent_unavailable`；`runtime_id` 空 → `blocked` `runtime_unavailable`；无 workdir → `blocked` `local_directory_required`；同 `conversationId` 换 Agent 或 Runtime → `conversation_target_mismatch` 且 0 新 Run、0 幂等键。
     - `in_place` 预检：首次无 `inPlaceAuthorized` 同 `requestId` blocked 且写 blocked 审计、0 新 Run、0 幂等键；同 `requestId` 带 `inPlaceAuthorized: true` 重发成功 1 条 Run 且写 `run.authorized`（`inPlace: true`）；随后直接走 `RunPermissionService.confirmAndStart`（`confirm` callback 设为抛错/spy）验证**启动阶段不再触发二次 confirm**。
     - `isolated-autonomous` 在 `isolatedAutonomy=false` 时 blocked `permission_confirmation_required` → 同 `requestId` 带 `authorized:true` 入队成功；`isolatedAutonomy=true` 时不传 `authorized` 也直接入队。
     - 幂等：同 `requestId` 成功请求并发/连续两次返回同 `runId`、`runs` 仅 1 行；预检 blocked 不缓存（见上）。
     - `chat.history`：新 `conversationId` 返回空 `runs`；跨 workspace 查不到；`runLimit` 取最近 N 轮且按 `(createdAt,id)` 升序；`omittedEvents` 在超过 500 事件时计数正确（可插 501 条轻量事件测）；`chat.threads` 聚合 `runCount`/`lastStatus`/`title`/`updatedAt` 倒序、过滤 `agentId`/`runtimeId`、排除非 chat 运行（同 Agent 的手动 `run.dispatch` 不出现在 `chat.threads`）。
     - `finalize` 守卫：无 Issue chat Run 分别以 completed（非空 output）、failed（不可重试 + retryable/automaticRetry 尝试触发自动重试两种）、cancelled 结算 → 状态正确落库，不抛 `issue_not_found`，`comments` 行数不变、`issue_activities` 无新增、`inbox` 无新增失败通知、无自动 `retryRun`；绑定真实 Issue 的普通 Run 走 completed/failed/cancelled 回归断言原行为不变。
     - 调度 FIFO 与 session 认领：清理未确认且 inspector 非 dead 时后续轮保持 queued，确认 dead 后放行；同会话先入队 R1 再入队 R2（R1 尚未回填 session 时 R2 入队）→ tick 只认领 R1（R2 仍 queued）→ R1 运行中 mock 写 session `'S1'` 并 finalize completed → 再 tick 认领 R2，断言 R2 认领后 `providerSessionId === 'S1'` 且 `continuity === 'resumed'`（runtime `capabilities_json` 含 `resume: true`）；把 runtime `capabilities_json.resume` 设 false 时 R2 认领后 `providerSessionId === null`、`continuity === 'new'`；不同 `triggerId` 两会话在并发上限允许时可同时 claimed；`globalMaxConcurrentRuns`/`agentMaxConcurrentTasks` 限制仍生效。
     - worktree 复用：在临时 git repo（`git init` + 初始 commit）上跑真实 `WorkdirService.prepare`：会话第 1 轮 prepare 建 worktree 并在其中写未提交文件 → finalize → 第 2 轮 prepare 后 `actualPath` 与第 1 轮相同、未提交文件存在、`run_workdirs` 有 2 行（每轮各 1 行）且未新建分支/worktree；删掉该目录后第 3 轮 prepare 抛 `WorkdirError` code `'conversation_workdir_missing'` 且 `retryable` 为 false；`in_place` chat Run 走原目录且受 `inPlaceOwners` 锁保护。
     - Bridge 跳过：构造带 spy `bridge.start` 的 `AgentSupervisor` 跑 chat Run（fake adapter 记录 `input.env` 与 `sessionId`）→ `bridge.start` 调用次数 0、`env` 无 `DSH_MULTICA_BRIDGE_*`；有 Issue 非 chat Run → `bridge.start` 调用 1 次且 env 注入正常。
     - 模型工具面不变：断言 `registerMulticaTools` 生成工具的 action enum 与变更前快照一致（可复用现有 `api-compatibility.test.ts` 思路）。
     - 真实 HTTP E2E 脚本 `scripts/e2e-chat.mjs`（新增，登记进 `package.json` `scripts` 如 `"test:e2e:chat": "node scripts/e2e-chat.mjs"`，并在 manifest 合适 feature `tests` 或脚本检查清单中按既有 e2e 脚本登记惯例处理——先查 `e2e-team-polish.mjs` 是否登记在 `manifest.files`，照其模式登记）：启动真实 Host 路由 + fake CLI provider（复用 `e2e-host-run.mjs`/`e2e-runs.mjs` 的 fake CLI fixture 机制），通过 HTTP POST `/api/multica` 跑「`chat.send` 首轮 → 等待 completed → `chat.history` 有 prompt/output → `chat.send` 第二轮同 `conversationId` 续跑（fake CLI 断言收到 resume session）→ 运行中第三轮排队 FIFO → 取消 queued 轮 → Inbox 与 Issue 评论零污染」。脚本创建并跑通后再登记 manifest，避免 `checkExisting` 失败。
   - 新测试文件加入 `manifest` 对应 feature `tests` 数组（文件创建后登记），`npm test` 本身 `node --test test/*.test.ts` 会自动执行它们。
2. **UI / jsdom 组件测试**（参考 `shared-ui.test.ts` 用 esbuild 打包测试入口 + `LocaleProvider` 包裹 + `QueryClientProvider` 的方式——实施时先读 `shared-ui.test.ts` 的 `loadComponents` 与 `Harness` 写法沿用同一 harness）：
   - 扩充或新增 `test/chat-ui.test.tsx`（注意 `npm test` glob 是 `test/*.test.ts`，**不以 `.tsx` 结尾的文件不会被 `npm test` 匹配**！现有测试如 `shared-ui.test.ts` 都是 `.ts` 后缀内部用 `React.createElement` 或 esbuild 动态构建 `.tsx` 源码。**所以新测试文件必须命名为 `test/*.test.ts`**，例如 `test/chat-ui.test.ts`，内部用 esbuild `build` 把被测 `.tsx` 打包到临时文件再 import，与 `shared-ui.test.ts` 一致——严格遵守 `.test.ts` 后缀！）。
   - 覆盖：`ConfirmDialog`（onConfirm reject 留窗显错、resolve `false` 留窗、resolve `undefined` 关闭、busy 时 Escape/背板不关且按钮 disabled、默认聚焦取消按钮）；`Modal` 新 props（ReactNode title + description 的 `aria-describedby`、`headerExtra` 渲染、`bodyLayout="fixed"` 类名、`initialFocusRef` 聚焦、嵌套 owner Popover Escape 只关 Popover）；`Popover`（`computePopoverPosition` 翻转与边界 clamp、Escape 归还焦点、外点关闭、menu 方向键循环）；`FormField`/`TextField`/`Select` label 点击聚焦对应 id；上传按钮键盘可达且 `.multica-upload input[type="file"]` 存在；`ChatComposer`（Enter 发送、Shift+Enter 换行、composition 中 Enter 不发送、纯空白禁用）；`ChatView`（delta 合并渲染不翻倍、工具卡配对折叠、回到底部显隐、失败重发回调参数）；`AgentChatPanel`（stub `call` mock Host：发送→blocked in_place→ConfirmDialog 确认→同 requestId 带 `inPlaceAuthorized` 重发→成功后清空草稿并 invalidate；取消确认草稿保留；重发仍 blocked 不再弹框显原因；归档禁用+恢复调用；离线提示+排队取消；切换 Agent key 重建不串会话）。
   - 既有测试迁移：`TEST-33b`（先 grep 在哪个测试文件，确认 Squad 归档失败留窗断言）、`issue-delete.test.ts` / `issue-execution-ui.test.ts` 中删除确认断言（去掉依赖旧 `.multica-delete-confirm` 内部类的部分或确保类名兼容）、`team-ui.test.ts`、`inbox-ui.test.ts`（Snooze 角色改 `menuitem` 后的查询）、`multi-select.test.ts`、`model-picker.test.ts`、`client-hardening.test.ts` / `client-shell.test.ts`（若有裸控件或类名静态断言，同提交更新并保持断言强度）。每次重构组件后先跑 `npm test` 看具体失败再修，**禁止通过删除断言来凑绿**。

3. **真实 Chrome 视觉与交互验收**（`scripts/visual-check.mjs`、`scripts/visual-interactions.mjs`、`scripts/e2e-team-polish.mjs`）：
   - 现有 visual harness 通过拦截 `/api/multica` 提供 fixture 数据（`visual-check.mjs` 里 mock `issue.update` 等在 `improve-multica-workbench-usability` 1.2 已修）。扩充 mock：支持 `chat.threads`、`chat.history`、`chat.send`（维护内存 Map 模拟 Run 状态从 `queued`→`running`→`completed` 并产生 delta/final message 事件或直接返回组装好的 runs/events）、`agent.archive`（提供可切换「下一次归档失败返回 500/409」的开关用于测试 `ConfirmDialog` 留窗）。注意 visual harness 若走真实 Host 而非 route stub 则按其架构接入——实施时先读 `visual-check.mjs` 的 mock 层结构。
   - 新增/扩充场景（深浅主题 × 中英语言 × 375/520/640/900/1280px）：
     1. Inbox 未选中态（断言 `.multica-inbox-detail-empty` 与列表无上下堆叠、宽屏在右侧或窄屏互斥，`scrollWidth <= innerWidth + 1`）。
     2. Members 多成员超高态（断言成员容器可滚动且滚到底后最后操作按钮在视口内）。
     3. Modal 左边界对齐抽样（打开智能体编辑或工作区弹窗，断言 header 标题 `getBoundingClientRect().left`、body 内字段 label left、footer 第一个按钮所在 footer 的文本/按钮左缘与 inset 差值 ≤1px——注意按钮文字在按钮 padding 内，比较容器 left 更准：断言 header 的 h2 left、body 第一个 `.multica-field` 的 left、Notice 的 left 三者相等）。
     4. 子任务 `.multica-related-link` 相邻行计算样式 `borderTopWidth` 不为 1px 外框叠加（断言相邻两行 border 宽度之和小于 2 或 border-top 为 0）。
     5. 确认弹窗失败留窗（mock 归档接口第一次返回失败）：点击归档 → ConfirmDialog → 确认 → 断言弹窗仍在、错误 `role="alert"` 文本可见、busy 解除；再次点击确认 mock 成功 → 弹窗关闭。
     6. 智能体详情内嵌对话（stub `chat.history`/`chat.send`）：输入文本 Enter 发送 → 断言出现用户气泡与回复气泡（模拟流式 delta + final 去重序列渲染后只出现一次文本）、内嵌面板有界高度且详情下方分区仍可滚动；点击「在弹窗中打开」→ 弹窗 `role="dialog"` 内显示同一消息与输入框草稿 → Escape 关闭弹窗回到内嵌。
     7. 运行时详情绑定智能体对话与无智能体预填创建（stub 空列表场景点击「新建智能体」→ `ManualCreateAgentPage` 的运行时 select `value === runtime.id`）。
     8. 下拉箭头 SVG path 检查（`.multica-multi-trigger svg path` 或 ModelPicker 触发器 path 含向下 chevron `m5 7.5` 或 `getBBox`/旋转矩阵验证视觉向下——直接断言使用新 `chevron-down` 图标对应的 path 字符串最简单可靠）。
   - 对比度断言沿用 `visual-check.mjs` 已有的计算样式对比度函数：补充对 `.multica-badge-info`、`.multica-badge-warning`、`.multica-banner-warning`、`.multica-chat-bubble-user`、`.multica-chat-bubble-assistant`、`.multica-priority-indicator`、暗色 `--multica-red-soft`/`--multica-amber-soft` 组合在浅/深色下的抽样，阈值正文 4.5:1。

### D-16 `clientSupportFiles`、manifest 与样式/测试门禁同步清单

- **新增 `src/client` 文件全部加入 `manifest.clientSupportFiles`**（去重排序保持文件原有风格——先看原数组是否大致分组有序，追加在末尾或按分组插入均可，`upstream-core` 只检查覆盖不强制顺序）：
  - `src/client/ui/ConfirmDialog.tsx`
  - `src/client/ui/Popover.tsx`
  - `src/client/ui/FormField.tsx`
  - `src/client/ui/TextField.tsx`（含 `TextField`、`TextAreaField`、`SearchInput`）
  - `src/client/ui/SegmentedControl.tsx`
  - `src/client/ui/PageHeader.tsx`
  - `src/client/ui/Section.tsx`（含 `Section`、`PropertyGrid`）
  - `src/client/ui/MasterDetail.tsx`（含 `MasterDetail`、`SelectableList`）
  - `src/client/ui/PriorityIndicator.tsx`
  - `src/client/ui/ChatView.tsx`（含 `ChatView`、`ChatComposer`）
  - `src/client/app/chat-model.ts`
  - `src/client/app/chat-drafts.ts`
  - `src/client/app/AgentChatPanel.tsx`
  - `src/client/api/chat-data.ts`
- **Host 新文件登记**：已核实 `src/host/modules/run/actions.ts` 不在 manifest；将 `src/host/modules/run/chat-actions.ts` 加入 `id: 'backend.run'` 的 `pluginEntries`（与 `src/host/modules/run/service.ts` 同组），不虚构 `files` 映射。
- **修改的 overlay 文件重算 `overlaySha256`**：写一个一次性内联 node 命令（不新增仓库脚本文件）读取 `upstream/manifest.json`，对每个 `mode === 'overlay'` 且 `overlays/<path>` 存在且哈希不同的条目，计算 `crypto.createHash('sha256').update(readFileSync(overlayPath)).digest('hex')` 写回 `overlaySha256`；随后 `npm run upstream:check` 验证 0 错误。同时确认 `thirdparty/multica` 与 `upstream/` 镜像文件 `git status` 无改动。
- **样式契约测试兼容检查**：实施改完 `styles.css` 后单独先跑 `node --test test/visual-contract.test.ts`，对照「Context」列出的禁项逐条修（特别是别在组件区写 `border-radius: 12px`、`gap: 14px`、`.multica-primary-button`、硬编码 z-index，别漏 `.multica-activity-kind {` 独立选择器与 narrow `.multica-team-split`、`.multica-form-grid` 正则、`darkBlocks` 三个 alias 变量）。如确有新增类与旧测试禁止项冲突（例如测试禁止 `.multica-upload-button` 是防旧按钮变体复活，我们用的是 `.multica-upload` 容器类所以不冲突），不削弱测试断言。
- **构建产物与 `npm pack --dry-run`**：`npm run build` 重新生成 `lib/`，确认 `lib/client.js` 包含新组件与 `chat.*` 调用、`lib/index.js` 包含 `chat.send` 路由；`npm run check:build` 与 `npm run check:bundle` 通过；`npm pack --dry-run` 检查 `files` 包含 `lib/`、`locale/`（含新键的 zh-CN/en JSON）、`upstream/manifest.json`、`cordis.patch.yml` 等，无多余临时文件混入。

## Platform Boundaries and Verification

本节逐条落实 `openspec/config.yaml` 要求的六项设计约束。

### 1. 插件目录与 Bundle 形态

- 插件目录保持 `MulticaPlugin/`（包名 `dsh-multica-plugin`），不迁布局、不改仓库根结构。Bundle 声明保持 `package.json` 的 `dsh.bundle.patch: "./cordis.patch.yml"`、`dsh.client`（`platform: "web"`、`immediately: true`、既有三项 `inject`）与 `type: "module"`；`main` 仍为 `./lib/index.js`，client 入口仍为 `./lib/client.js`（源码入口 `src/client/index.tsx`）。
- 新增 UI/Chat 组件代码只写在 `MulticaPlugin/src/client/`；对上游视图的定制只改 `MulticaPlugin/overlays/packages/views/` 下已登记 overlay；Host 逻辑只写在 `MulticaPlugin/src/host/`。绝不改 `upstream/` 镜像与 `thirdparty/multica`，也不改 `docs/how-to-build-a-dsh-plugin.md`。
- `cordis.patch.yml` 插件行配置结构不变；发布物 `files` 列表不变（新增源码经 `scripts/build.mjs` 编译进 `lib/`；词典改动落在已随包发布的 `locale/`；manifest 改动落在已随包发布的 `upstream/manifest.json`）。
- 构建与门禁命令都在 `MulticaPlugin/` 目录内执行（根目录无 `package.json`）：`npm run build`、`npm run typecheck`、`npm run upstream:check`、`npm run check:build`、`npm run check:bundle`、`npm test`、`npm run verify`。

### 2. 外部/本地服务客户端边界

- 插件运行架构不变：Host 侧 Cordis 插件在 DSH 进程内通过本地 HTTP `/api/multica` 对插件自有 Web Client 暴露 action；Agent 执行通过 Host 已有的 `ProviderAdapter` 以**本机外部 CLI 子进程客户端**方式调用本机已安装的 Claude/Codex/Kimi/Antigravity/DSH 等 CLI，工作目录为本地目录或受管 Git worktree。
- 本次新增的 `chat.send`/`chat.history`/`chat.threads` 只是 UI 与插件自身 Host 之间的内部 action（与既有 `run.list`/`run.dispatch` 同级），**不新增任何外部网络服务依赖、不内嵌任何模型 CLI/ComfyUI/motion-anything 运行时或 Studio、不把上游 Studio 打进 Electron**。
- 直接对话不启动 Multica Issue Bridge（本地 Unix socket bridge 仅服务于任务内 Agent 回调工具），因此无 Issue 对话不会引入额外本地 socket 生命周期负担；既有有 Issue 运行的 bridge 行为保持不变。
- 跨机器/远程 Runtime 不在本期范围；所有文件路径与 worktree 操作限定在本机 `stateDir` 与已授权本地目录内（`workdir.ts` 原有 `realpath` 与 `stateDir` 逃逸检查全部保留）。

### 3. 工具面

- **DSH 模型工具零变化**：`registerMulticaTools`（Host 侧注册给模型的 `multica_*` 工具）的函数签名、`defineTool` schema、action 枚举和 `inject: ['tools']` 依赖完全不动；`chat.*` 不加入模型可调用的 action 白名单/enum。模型仍通过既有 Issue/任务/评论工具工作。
- **UI → Host action 面增量**：仅在 `createApiHandler({ actions })` 的 `actions` 映射新增 `'chat.send'`、`'chat.history'`、`'chat.threads'` 三项；`run.dispatch`、`run.steer`、`run.retry`、`run.cancel`、`run.list`、`run.events` 等既有 action 的输入 schema 与返回语义保持不变（`run.cancel` 被 Chat 直接复用，`run.events` 被「加载完整过程」按需复用）。`CONTRACT_VERSION` 不变（新增 action 向后兼容，旧客户端不调用即无感知）。所有新 action 均 `workspaceRequired: true` 并走既有 envelope 校验、`workspaceExists` 校验与统一错误封装。
- **Web Client 与 DSH UI 集成**：不新增未证实的 DSH slot/API；只在现有 Multica 页面容器（Team 的 Agents 与 Runtimes 详情）内渲染自有 React 组件；Host 工具 `presentCall`/`presentResult` 或 `MulticaToolView` 若展示运行 `triggerType === 'chat'`，只需确保 `enum.trigger.chat` 词典键存在使其不显示原始枚举 key，不改变工具卡片结构。

### 4. 长任务与取消

- 对话轮本质是时长可达分钟级的 `Run`（后台子进程执行），入队与执行**完全异步化**：`chat.send` 只做同步 DB 预检与插入 queued Run（毫秒级返回，不同步等待模型输出），因此不会阻塞 Host HTTP 请求或触发 `exec.signal` 长耗时工具问题（`chat.send` 不是模型工具）。
- 执行生命周期复用 `RunScheduler` → `AgentSupervisor` → `ProviderAdapter`：
  - 全局并发上限 `globalMaxConcurrentRuns`、Runtime `max_concurrent_tasks`、Agent `max_concurrent_tasks` 以及 `runTimeoutMs`（若配置）超时中止全部继续生效。
  - 同一会话通过 D-11 的 `dispatched/running` 互斥与更早 `queued` 跳过规则保证严格一次一轮，避免同 session 并发恢复与 worktree 并发写。
- **取消语义**（全部复用 `run.cancel` → `RunService.cancel` → `finalize`）：
  - 取消 `queued` 轮：直接终态 `cancelled`，写 `run.completed` outbox（`payload.status='cancelled'`），不写 Issue 评论/状态/通知；UI 立即失效 `['runs', workspaceId]` 刷新。
  - 取消 `dispatched`/`running` 轮：调用 `options.interrupt`（supervisor 中断进程树）并检查清理确认；清理未确认按既有逻辑转 `failed`（`failureReason: 'cleanup_unconfirmed'`，`processCleanupConfirmed: false`），防止未死进程与新轮并发写目录；确认清理后落 `cancelled`。同样无 Issue 副作用。
  - 排队轮各自有独立「取消」入口（`queued`/`dispatched` 状态行提供取消按钮），运行中轮有「停止」按钮；停止当前轮后用户其他未取消的排队轮按 FIFO 继续执行，用户也可逐个取消。
- **关闭/离开页面不丢任务**：对话状态持久化在 SQLite `runs`/`run_events` 中，关闭详情页或弹窗只是卸载视图，后台 Run 继续执行；重新进入同一智能体详情通过 `chat.threads` 找回最近会话并加载最新状态与历史消息。Host 插件 dispose 与重启恢复沿用既有 `scheduler.stopClaiming()`、`supervisor.stopAll()` 与 `RunRecoveryService.recoverWorkspace`（恢复结算走同一个已加 `issueId` 守卫的 `finalize`，所以 Host 重启把崩溃 chat Run 标记 failed 时也不会因无 Issue 而崩）。

### 5. 配置项

- **不新增任何 `cordis.patch.yml` / `config.ts` 配置项**，不改动 `cordis.patch.yml` 内容，因此不涉及配置迁移或默认值变化。
- 直接对话完整复用以下既有配置与数据（在 design/用户文档中说明其行为来源）：
  - `allowInPlace`（默认 false）与 `isolatedAutonomy`（默认 false）：控制 `in_place` 与 `isolated-autonomous` 是否允许执行及是否需每轮确认（`chat.send` 预检沿用 `dispatchNow` 表达式；`allowInPlace=false` 时 `in_place` 智能体始终 blocked 并在 UI 显示明确原因提示用户调整设置或修改 Agent 模式）。
  - `globalMaxConcurrentRuns`、`runtimeMaxConcurrentRuns`（或 DB `runtimes.max_concurrent_tasks`）、`agentMaxConcurrentTasks`：并发与排队节流。
  - `eventPollMs`（默认 1000）、`hiddenEventPollMs`（默认 5000）、`eventBatchLimit`（默认 200）：Shell 全局 outbox 拉取节奏与批量，决定流式消息上屏延迟；页面隐藏时沿用宿主 slower poll，回到前台立即刷新。
  - `defaultWorkdir`（`index.ts:77` 既有默认目录解析函数）：无 Issue 对话工作目录解析的最后一环。
  - Agent 自身配置：`model`、`reasoningEffort`、`instructions`（provider prompt 既有拼接 `instructions + '\n\n' + input.prompt`）、`custom_args_json`、`permission_mode`、`workdir_mode`、`workdir_path`、`max_concurrent_tasks` 全部沿用，不在 Chat 中另造一套模型/参数覆盖体系（本期对话面板不改模型选择器，模型沿用 Agent 配置；后续如需会话级模型覆盖再单独立项）。
- UI 本地持久化：不新增 localStorage 键（会话草稿只存内存 zustand store，刷新页面后未发送草稿清空、已发送历史持久化在 DB——避免 localStorage 无限膨胀敏感草稿；会话切换不做跨刷新记忆或复用既有非敏感选中键，非必需不加）。`multica.team-section.v1` 等既有键保持不变。

### 6. 分阶段验收

验收按四个阶段推进，每阶段有独立可运行的通过判据，前一阶段未绿不进入下一阶段收尾（详细任务顺序见 `tasks.md`）：

- **阶段 A：基线确认与失败复现（RED）**
  - 记录实施前 `npm run typecheck`、`npm run upstream:check`、`npm test` 基线结果；核对 `git status` 确认 `thirdparty/`、`upstream/` 无改动。
  - 先写/补充针对本次关键行为的测试与脚本断言并在未改实现时运行确认按预期失败：Host `chat.send` 不存在/`finalize` 无 Issue 失败、`chat` FIFO 与续跑认领、worktree 复用、bridge 跳过；UI `ConfirmDialog` 失败留窗、`Popover` Escape/方向键、上传键盘可达、Chat 投影 delta 去重与 Composer 输入法保护；视觉脚本中的 Inbox 未选中双行、Modal 左边界不一致、归档失败误关窗等真实 Chrome 断言。允许基线原本就绿的旧断言不强行变红，只要求新增行为断言在旧代码上红且原因对应缺陷本身（不是 fixture 崩溃）。

- **阶段 B：Host 对话与运行层闭环**
  - 完成 `chat-actions.ts`、`RunService.sendChat/chatHistory/chatThreads`、`RunRepository` 查询扩展、`finalize` 守卫与 chat 禁自动重试、`scheduler` 会话 FIFO 与认领时 session 解析、`workdir` chat worktree 复用与 `conversation_workdir_missing`、`supervisor` bridge 跳过。
  - 通过判据：`npm run typecheck` 通过；`test/chat-host.test.ts`（含权限 `confirmAndStart` 不二次确认、幂等、FIFO、session 认领、worktree 真实 git 复用、bridge spy、finalize 有/无 Issue 对照、模型工具 enum 不变）与全部既有 Host/运行相关测试通过。

- **阶段 C：视觉令牌、公共组件、全站复用与团队对话接入**
  - 完成 `styles.css` 令牌/死 CSS/边框/Modal/Badge/Chat 样式收口；完成 `Modal` 增强与全部新公共组件；完成 D-07 各 overlay 与 `WorkspaceCreateDialog` 的实际迁移；完成 `chat-model.ts`、`ChatView`/`ChatComposer`、`AgentChatPanel`、`chat-data.ts` 与智能体/运行时详情接入、`ManualCreateAgentPage` 的 `defaultRuntimeId`；双语词典键补齐；manifest `clientSupportFiles`/host 新文件/测试登记与全部改动 overlay 的 `overlaySha256` 重算。
  - 通过判据：`npm run verify`（`typecheck` + `upstream:check` + `check:build` + `check:bundle` + 全部 `node --test`）一次性全绿，无 i18n/visual-contract 回归，无未登记 client 文件。

- **阶段 D：真实浏览器矩阵、Host E2E 与发布核对**
  - 运行真实 Chromium 视觉与交互脚本：`npm run test:e2e:workbench`（扩展后的 `visual-check.mjs --interactions`）以及团队相关 `npm run test:e2e:team-polish`（必要时 `test:e2e:team`）；新增场景覆盖深浅×中英×375/520/640/900/1280，对比度与无横向溢出、确认失败留窗、Inbox 未选中、Members 滚动、内嵌/弹窗对话、运行时预填创建断言全过。若 visual 脚本需要本地 Chrome 路径，使用仓库既有 `e2e-helpers.mjs` 解析方式，不硬编码个人路径。
  - 运行新增 Host HTTP E2E：`npm run test:e2e:chat`（Host + fake CLI 全链路多轮、续跑、排队、取消、无任务污染断言通过）并跑通既有 `test:e2e:runs` / `test:e2e:issue-execution` 确保有 Issue 链路不回归（若这些 e2e 依赖特定本地环境且实施前基线不可运行，先记录基线阻塞原因，不把环境阻塞冒充通过，也不因环境阻塞跳过新增 Host fake-CLI 集成测试——`chat-host.test.ts` 必须无条件在 `npm test` 中绿）。
  - 按 AGENTS.md 4.1 发版核对：版本 `0.8.0` → `0.9.0`（MINOR，新增用户可见直接对话能力与通用组件库），同步 `package.json` `version`、`package-lock.json` 顶层 `version` 与 `packages[""].version`（用 `npm install --package-lock-only --ignore-scripts` 或等效方式同步，不同步升级无关依赖——执行后检查 lock diff 只有 version 变化；若 npm 改动无关项则手工精确改这三处 version 并校验 JSON 合法），更新 `MulticaPlugin/README.md` 中版本与直接对话/公共组件说明；运行 AGENTS.md 4.1 根目录三插件版本扫描脚本确认 `MyCreatorPlugin` 与 `Star500Plugin` 未被误 bump；复核 `docs/dsh-market-submission.md` 是否含 Multica 版本引用（当前无则不改）；`npm pack --dry-run` 核对发布物清单。
  - 真实外部模型 smoke（`smoke:claude` 等）默认不执行；最终报告明确写「真实外部模型 smoke：not-tested」，区分源码/自动化测试已证实项与真实模型待人工验收项。

## Risks / Trade-offs

- [Host 重启恢复或异常路径下遗留无 Issue Run 进入旧版 `finalize` 导致 `issue_not_found` 回滚] → 本次已在 `finalize` 统一按 `initial.issueId` 守卫所有评论/Inbox/任务状态写入，覆盖 supervisor 正常结束、异常 catch、取消、`RunRecoveryService` 恢复与 `requeue` 后失败全部入口，并补对应单测。
- [会话排队轮在前轮失败后继续执行，可能基于不完整上下文继续回答] → 产品语义上符合消息队列 FIFO（用户连续发多条消息时希望按序处理）；UI 在每轮失败气泡上提供明确「重新发送」，用户可先取消排队轮再重发。后续如用户反馈希望“失败即暂停会话队列”再单独立项加开关，不在本期暗改。
- [会话级 worktree 复用使用户本地修改与 agent 修改混在同一个分支目录，跨会话不复用导致磁盘 worktree 累积] → 复用仅限同一 `conversationId`，不同对话天然隔离；`release` 原本就不删 worktree（与既有 Issue worktree 生命周期一致），不在本期引入后台自动清理删除用户未提交文件的风险操作；`diff_summary` 口径在文档注明为相对首轮基准的累计 diff。
- [运行时的 `resume` 能力标记与实际 CLI 续跑兼容性存在差异（如 session 过期、CLI 升级后 resume 被拒）] → 认领时只在 `capabilities.resume === true` 且有最近 `provider_session_id` 时传 `sessionId`；provider 自身的 `fresh-fallback` 机制（Claude/Codex/DSH 已有）在 resume 被拒时回退新会话并写 `continuity='fresh-fallback'`，UI 用本地化 Notice 告知用户上下文降级而非静默失败；真实五 Provider 的 resume 表现列入待实测项。
- [通用 `Modal` 默认 body 样式改动可能影响未逐个排查到的弹窗布局（如内部绝对定位、`height:100%` 子元素）] → 默认 `bodyLayout: 'scroll'` 保持 block 布局避免 flex item 副作用，间距用 `> * + *` 相邻兄弟 margin 且不污染定高子元素；只把明确需要的转录/对话弹窗切到 `bodyLayout="fixed"`；真实 Chrome 视觉矩阵覆盖 Workspace 弹窗、模型/多选弹窗、运行记录、转录与确认弹窗。
- [把 `Select` 外层 `<label>` 改为 `<div>` 或调整 `FormField` 结构导致既有测试用 `getByLabelText`/文本祖先查询失败] → `htmlFor` 与 `id` 关联保留甚至增强；实施时先跑 `multi-select.test.ts`、`shared-ui.test.ts`、`team-ui.test.ts`、`issue-execution-ui.test.ts` 等既有测试，逐一核对失败用例的查询方式并优先保持原 label 文本可访问名不变。
- [Popover 在极窄视口（375px）或滚动容器内定位偏移/被裁剪] → Popover 一律 portal 到 `document.body` 且 `position: fixed`，不受祖先 `overflow: hidden` 裁剪；`computePopoverPosition` 做视口 8px 边距 clamp 与宽度 `min(preferredWidth, viewportWidth - 16)` 约束；在 375px 真实 Chrome 下断言浮层 bounding box 不超出视口。
- [manifest 哈希、`clientSupportFiles` 或测试 `checkExisting` 漏登记导致 `upstream:check` / `check:build` 失败] → 所有新文件路径集中在 D-16 列出，tasks 中设独立核对任务；每次改完 overlay 用统一脚本重算 `overlaySha256` 后立即跑 `npm run upstream:check`，不手填 sha256。
- [旧版插件回滚后，数据库中残留的 queued/running `trigger_type='chat'` 被旧版调度器认领并在结算时因 `issue_id` 为 null 触发旧 `finalize` 缺陷] → 见下方 Migration Plan 的回滚前置步骤：回滚代码前必须先通过 UI 或 SQL/脚本把所有 `trigger_type='chat'` 的非终态 Run 取消并等待终态。

## Migration Plan

- **数据库**：零 schema 变更、零迁移文件；新功能直接使用现有 `runs.trigger_type = 'chat'` 与可空 `issue_id`。应用启动时现有 migration runner 检测到已是最新版本，不执行任何 DDL。
- **上线步骤**：
  1. 在插件目录完成实现、重建 `lib/`、跑通 `npm run verify` 与阶段 D 的浏览器/E2E 验收。
  2. 按 4.1 bump `0.9.0` 并同步 lockfile 与 README（发布说明注明：新增智能体/运行时详情直接对话、通用 Chat/Modal/公共组件与全站视觉收口；无配置迁移，无 breaking change 给模型工具或 Issue 协议）。
  3. 通过既有 DSH 插件安装/升级流程更新 `dsh-multica-plugin`（`dsh plugin --profile <name> add ./MulticaPlugin` 或设置 → 插件页更新，具体按 `docs/how-to-build-a-dsh-plugin.md` 与本机 DSH 实测，桌面 `desktop` profile 不直接 CLI 改）。
- **回滚策略（重要顺序，不可颠倒）**：
  1. **先取消活跃对话运行**：在回滚到不含本变更的旧版本之前，在当前版本 UI 中停止/取消所有进行中和排队中的对话轮；若无法进入 UI，用 sqlite 客户端（或先停插件后用只读确认 + 取消 SQL）检查 `SELECT id FROM runs WHERE trigger_type='chat' AND status IN ('queued','dispatched','running')`，优先通过 `run.cancel` action 优雅停止；极端情况下确认无对应子进程存活后将残留 `queued` 直接置为 `cancelled`（含 `completed_at`、`lease=NULL`），确保旧代码启动恢复/调度器不会再捡到 `issue_id IS NULL` 的活跃 Run。
  2. 再回滚插件代码到旧版本 `0.8.0`（此时旧代码的 `finalize` 不会再收到新的无 Issue Run；历史已终态的 `chat` Run 只是静态 `runs` 行，旧 `run.list` 查询在 UI 运行列表中可能显示这些 `trigger_type='chat'` 记录——旧 UI 若无 `enum.trigger.chat` 键会回退显示原始 `chat` 字符串，不影响任务与评论数据；如需彻底清理，可在回滚前通过 SQLite 删除这些终态 chat Run 及其 `run_events`/`run_workdirs` 行，非必需）。
  3. 本变更不修改 `run.dispatch`、Issue 评论、`agent_audit` 结构、模型工具或配置键，因此回滚代码无需回滚任何配置或迁移。
