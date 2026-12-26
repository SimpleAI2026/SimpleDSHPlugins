# Design

## Context

`MulticaPlugin`（`dsh-multica-plugin`，审计快照版本 `0.6.0`）在审计时门禁全绿：`npm run typecheck` 通过、`npm test` 243 项全过、`upstream:check` / `check:build` / `check:bundle` 通过。缺陷不在已断言的路径上，而在未被断言覆盖的路径上，因此本变更的核心不是"改行为让测试变红再变绿"，而是**先补能捕获缺陷的断言，再改行为**。

审计覆盖三层：`overlays/packages/**`（随包发布的页面）、`src/client/**`（外壳、共享控件、样式与数据层）、`src/host/**`（上游 Go 服务的 TypeScript 重写）。每条缺陷都经过独立复核：复核逐条判定 CONFIRMED / PARTIALLY CORRECT / REFUTED，并要求按当前文件内容重新取证；被修正的措辞与严重度以复核结论为准，详见 `audit-findings.md`。

审计期间工作区被并发修改：`refine-multica-header-workspace` 正在实施（版本升到 `0.6.0`、新增 `scripts/e2e-workspace.mjs`、改写 `README.md` / `styles.css` / `MulticaShell.tsx` / `locale/*.json` 等）。本变更的所有 `path:line` 证据来自 2026-12-25 09:17–09:30 的快照，实施前必须逐条重新定位。

## Goals / Non-Goals

**Goals:**

- 让已核实的功能缺陷在行为上确定：Host 数据可删除、权限不可绕过、管道错误不拖垮 Host、DSH 执行路径与探测一致、意图不丢失、事件刷新与 Host 事件一致、页面动作生效且不产生重复数据。
- 让样式回到声明的令牌分层与刻度，并让样式契约测试真正覆盖令牌区；按用户选择只做一致性修复。
- 为每条已核实缺陷提供能捕获它的回归断言，并修正已知的假绿测试。
- 与正在实施的 `refine-multica-header-workspace` 明确合并顺序，避免互相覆盖版本号、门禁结果与视觉基线。

**Non-Goals:**

- 不做视觉重设计、不改信息架构、不新增设计语言。
- 不新增 DSH API、前端框架、CSS 运行时或第三方依赖；不改变 bundle 形态、六个 `defineTool` 工具的名称与输入 schema、配置项集合与数据库表结构（删除清理优先用事务内显式删除，不改历史迁移）。
- 不改变 Run 调度语义、并发额度、Provider 集合、权限模式定义、worktree 策略与跨机协作边界。
- 不执行真实外部模型 smoke，不以 fake 闭环替代真实 smoke 结论。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 既有文件；不修改 `upstream/` 镜像来绕过 overlay。

## Decisions

### 1. 先补断言再改行为

每条缺陷在实施时先写一个在当前实现下会失败的断言，再改实现使其通过。已知的假绿用例（`test/issue-execution-ui.test.ts` 的 `create another preserves prior outcomes and opens a run without dispatching again`：点击的是详情面板的 `Open run` 按钮，且 `[role="dialog"]` 断言在点击前已由仍打开的创建对话框满足）必须先改为能区分"转录弹窗已打开"的断言（断言转录弹窗的可访问名称或关闭按钮），否则该缺陷修好后测试仍无法证明。

### 2. 与 `refine-multica-header-workspace` 的合并顺序

两个 change 触及同一批文件（`MulticaShell.tsx`、`styles.css`、`locale/*.json`、`package.json`、`README.md`、`scripts/visual-check.mjs`、`upstream/manifest.json`）。约定：

- 实施前先确认 `refine-multica-header-workspace` 的 3.3 与 4.1–4.4 状态；若其仍未完成，本变更只在其已落地的基础上做增量，不回退其行为，也不重复其视觉矩阵场景。
- 版本号只由**最后一个进入发布的 change** 递增一次；本变更不预先 bump，也不覆盖对方已写入的版本与 lockfile。
- 视觉矩阵基线以两者合并后的场景数为准，重跑后再更新 README 的矩阵描述。

### 3. 任务删除的清理方式

选择**在 `issue.delete` 的同一事务内显式删除 `run_workdirs` 行**，而不是新增迁移把外键改为 `ON DELETE CASCADE`：历史迁移已被应用，改写历史迁移不可重放；新增 CASCADE 迁移会改变既有表的约束语义并需要额外的数据校验。磁盘上的附件文件与 worktree 目录在事务提交后清理，清理失败只记录并提示，不回滚已提交的数据删除。

备选方案是新增 `ON DELETE CASCADE` 迁移；它更简洁但改变 schema 约束且需要处理已存在违规数据，本轮不采用。

### 4. 桥接幂等记录真实响应

`issue.status` 分支当前把 `issues.update(...)` 的 Promise 直接交给同步的 `withIdempotency`，导致幂等表存 `{}`。选择**让桥接在单个 `host.write` 事务内完成状态更新并记录幂等**（复用 Issue 服务的事务内方法，与 `issue.comment` 分支一致），而不是先 `await` 外部 `update` 再记录——后者会让"写数据"与"记幂等"落在两个事务里，重放语义不再原子。

### 5. 事件失效映射改为按完整事件类型

`EVENT_QUERY_ROOTS` 以 `event.type.split(/[._]/)[0]` 为键，导致 `issue.commented` 只失效 `issues/issue`、`comment` 成为死键、`attachment`/`project`/`label` 无映射。改为**按完整事件类型（或明确前缀）映射**：`issue.commented` / `issue.mentioned` → `activity`；`attachment.*` → `attachments`；`project.*` → `projects`；`label.*` → `labels`；`issue.*` → 追加 `inbox`（收件箱行投影任务状态）。删除死键，并加一条"映射键必须对应 Host 实际事件"的契约测试。

### 6. 运行打开意图改为显式状态

`openRun` 目前写 `localStorage` 的 `multica.run.intent.<workspaceId>`，由 `ExecutionLogSection` 的 `[runs, workspaceId]` effect 消费；目标任务已选中时 `setSelectedId` 是空操作、`runs` 引用不变，意图不被消费。改为**由 `IssueSurface` 持有 `selectedRunId` 并作为 prop 传给 `ExecutionLogSection`**，effect 依赖包含该 prop；Shell 的 `intent.runId` 也走同一显式通道，不再写 `localStorage`。

备选方案是订阅 `storage` 事件或把 runId 放进 URL；前者仍是隐式总线且在同文档写入时不触发，后者会引入路由语义变化，本轮不采用。

### 7. UI 意图的生命周期

- `index.tsx` 在 `apply` 闭包内维护 `pendingIntents` 队列；`navigate` 赋值（工作台挂载）后按到达顺序 flush。
- `consume()` 拆成"应用去重"与"确认重试"：已应用的 key 不再重复应用，但仍会为未确认的意图重发 ack，直到 Host 不再返回该意图。
- `heartbeat` 在 `await` 返回后重新检查 `stopped`，停止后丢弃在途响应、不选择面板、不发 ack；`stop()` 使在途 `inFlight` 失效。

### 8. 事件源与运行事件的取消语义

- `createEventSource` 的 catch 在 `stopped` 或 `signal.aborted` 时不调用 `onError`。
- `useRunEvents` 用本次 effect 的局部 `AbortController` 与 generation 判断，旧请求不得 `setError`、也不得在 `finally` 清掉新请求的 `pending`。
- `optimisticUpdate` 在 `snapshot === undefined` 时用 `removeQueries`（或等价重置）回滚，而不是 `setQueryData(undefined)`（TanStack Query 会跳过 `undefined` 写入）。
- `useMulticaEvents` / `useRunEvents` 传入基于 `document.visibilityState` 的 `isVisible`，使隐藏轮询间隔真正生效。

### 9. Host 错误契约（BREAKING）

- `routes/api.ts` 识别 `DomainError` 并按 code 映射：`confirmation_required` → 409、`*_not_found` → 404、校验类 → 400、`revision_conflict` → 409，保留 `retryable`；未知错误只返回通用消息与 `internal_error`，内部细节写日志。
- 请求体上限在读取完整请求体之前生效（`content-length` 预检或流式计数）。
- 客户端 `errorMessage` 补齐高频 code，未命中时回退到脱敏后的 Host 消息或网络/响应错误；`host-client` 包裹 `transport` 与 `response.json()`，把网络失败与非 JSON 响应映射为可重试的宿主不可用错误。
- 工作区 slug 冲突改为结构化错误码（`workspace_slug_conflict` + `slug` 字段），客户端不再正则匹配 Host 英文文案。

### 10. 安全收口

- `filterClaudeArgs` 屏蔽 `--dangerously-skip-permissions`、`--allow-dangerously-skip-permissions`、`--allowedTools`、`--add-dir` 等提权或扩大权限面的标志，并加"各 Provider 屏蔽集合覆盖同类提权能力"的一致性测试。
- `tools/run.ts` 不再直通 `recoveryConfirmed`；重试统一走 `RunRecoveryService` 的进程检查，API 与工具一致。
- `Markdown` 自定义 `a` 与 `img`：外链不以宿主窗口顶层导航打开，远程图片不自动加载（复用 `react-markdown` 自带 `components` / `urlTransform`，不新增依赖）。

### 11. 样式一致性（不做重设计）

- `--multica-text-muted` 与暗色 `danger`/`warning` 改为 `var(--dsw-alias-*, fallback)`；`.multica-tool-view` 不再直接引用 `--dsw-alias-*`。
- 收敛到既有字号/间距/圆角刻度与 `--multica-z-*` 层级令牌；删除被覆盖的死声明与重复规则；合并 `.multica-btn*` 与 `.multica-*-button` 两套类族（保留一套，`Button.tsx` 的 legacy 映射随之移除）。
- 窄布局规则从视口 `@media` 改为容器 `data-layout`（或容器查询），使窄面板在宽窗口下也折叠分栏、表单与弹窗。
- `@media (pointer: coarse)` 同时设置图标按钮的宽度与最小高度。
- 图标收敛到 `UiIcon` 单一来源，删除 `AreaIcon` / `PanelIcon` 的重复路径。
- `MultiSelect` portal 不再挂 `.multica-plugin` 根布局类（或为其显式 `height: auto`），避免继承 `height: 100%` 造成固定高度与翻转误判。
- `Notice` / `Modal` 的默认可访问标签改为从 locale 取值。
- `visual-contract` 的"无硬编码色"断言扩展到令牌定义区与暗色覆盖块。
- 补齐 `.multica-activity-kind` 样式。

### 12. 长任务、取消与工具面保持不变

本变更不引入新的长任务或后台 job：Run 仍以 SQLite 为权威、取消语义与 `exec.signal` 行为不变；六个 `defineTool` 工具的名称与输入 schema 不变（`run.retry` 只是不再接受模型自证的清理确认）。桥接协议的动作集合不扩展。

### 13. 视觉减法（去 AI 味）在现有令牌体系内完成

用户选择"在现有令牌体系内做减法"并入本 change，取证为静态审查。原则：**只减不加**——去掉装饰性渐变、胶囊滥用、处处盒子、彩色侧边条、微字层级、零偏移阴影与 Unicode 冒充图标；不引入新设计语言、新依赖或新装饰效果，不改信息架构与交互。

- 令牌层：主操作改纯色 accent，删除 `--multica-cta-to` 与仅供渐变使用的色相；强调色收敛为一个，状态色只在状态语义使用；控件圆角并入单一族，胶囊只留给状态与计数；字号并入模数且不低于 12px；阴影加偏移、降低不透明度或扁平化为边框 + 表面色。
- 组件层：分组改用间距/分隔线/表面色；选中态用背景或字重；悬停只用表面色变化；空状态图标去盒并改中性色；Unicode 勾选与移除字符改用 `UiIcon`。
- 顺序：先改令牌与控件基础（DAI-01/02/05/06/13/14），再改容器与层次（DAI-03/04/07/08/11），最后打磨（DAI-09/10/12）；与 `style-checklist.md` 的 STY 项同批处理，避免两次改动同一选择器。
- 验证：`audit_counts.py` 与 `contrast.py` 复跑（hex ≤ ~12、字号 ≤ 6–8 档且无低于 12px、圆角 ≤ 3 族、阴影 ≤ 3 档且有偏移、对比度仍全部 AA），再重跑 `runVisualCheck({ requireMatrixPass: true })`；减法后不得减少状态覆盖（hover/focus/active/disabled/loading/empty/error）。

备选方案是重设计视觉方向（配色/字体/层级重做）；它超出用户选择的深度，且会与正在实施的 `refine-multica-header-workspace` 视觉基线冲突，本轮不采用。

## Risks / Trade-offs

- [审计快照与并发修改导致行号漂移] → 实施前逐条重新定位；`audit-findings.md` 记录快照时间与"实施前复核"要求；不依赖记忆中的行号。
- [overlay 修改必须可重放] → 保留上游来源与修改声明，修改后同步 `upstream/manifest.json` 哈希与测试映射并跑 `npm run upstream:check`；不修改 `upstream/` 镜像。
- [Host 错误契约是破坏性变更] → 客户端 `errorMessage` 与 `host-client` 同步改造；补 API 状态码与错误码断言；对依赖旧 500 形状的调用方在 README 说明。
- [样式一致性修复会改变视觉基线] → 变更后重跑 `runVisualCheck({ requireMatrixPass: true })` 全矩阵并更新 README 的矩阵描述，不以旧截图作为通过依据。
- [两个 change 同时改同一批文件] → 按 Decisions 2 的顺序合并；任一 change 未完成验收时，另一方不得覆盖其版本号、lockfile 与门禁结论。
- [删除清理涉及磁盘副作用] → 磁盘清理在事务提交后执行，失败只记录与提示；不因磁盘清理失败回滚已提交的数据删除。
- [安全修复可能影响既有 Agent 配置] → 被屏蔽的提权标志在保存时过滤并提示已屏蔽项；不静默改写用户其他参数。
- [真实 DSH 验收成本高] → 单测覆盖行为与契约，真实 DSH 只用于几何、主题与端到端闭环；不以单测替代真实视觉验收。

## Migration Plan

1. **基线与断言**：确认 `refine-multica-header-workspace` 状态；逐条重新定位证据；先补会失败的回归断言（含假绿修正）。
2. **Host 数据与安全**：任务删除清理、桥接幂等、stdin 错误隔离、DSH 可执行路径、重试清理验证、终态与修订、活跃运行查询、outbox 保留、dispose 顺序、秘密单一真源、模型目录并发写回、错误契约、提权标志屏蔽。
3. **客户端数据层与意图**：事件失效映射、事件源取消语义、乐观回滚、隐藏轮询、意图队列与 ack 重试、工作区切换与意图解析、错误信息本地化、Markdown 限制。
4. **页面行为**：运行打开意图、创建部分成功、父任务选择器、跨任务状态隔离、名称解析、列表截断、写操作错误、失效键、收件箱撤销/偏好/类型/键盘、团队编辑会话/确认/持久化/列表语义/加载失败/枚举本地化。
5. **样式一致性**：令牌、刻度、层级、类族、容器断点、粗指针、图标、默认标签、样式契约测试、`multica-activity-kind`、MultiSelect portal。
6. **发布同步**：`upstream/manifest.json`、`lib/`、README、版本与 lockfile（按 Decisions 2 只 bump 一次）、门禁与真实 DSH 验收。
7. **回滚**：各阶段可独立回滚；错误契约与删除清理的回滚需同时回滚客户端与 Host，数据库无 schema 变更（采用事务内显式删除），因此不存在需要回滚的迁移。

## Phased Verification

- **断言阶段**：新增/修正的断言在未修复实现下失败、修复后通过；`npm run typecheck` 与 `npm test` 保持全绿且用例数增加。
- **Host 阶段**：覆盖删除清理（含 `run_workdirs` 与磁盘产物）、桥接重放、stdin 写入已退出进程、DSH 磁盘回退路径执行、重试清理验证、并发终态修订、>200 运行下的活跃查询、outbox 保留、dispose 异常路径、秘密混合持久化、模型目录并发写回、错误码与状态码映射。
- **客户端阶段**：事件类型映射、abort 不报错、跨 run 竞态、无快照回滚、隐藏轮询、意图早到与 ack 失败、切换失败、错误文案与 slug 冲突码、Markdown 外链与远程图片。
- **页面阶段**：已挂载详情打开转录、创建部分成功不重复创建、父任务受控值、跨任务状态隔离、看板与评论作者名称、列表截断、写操作错误、附件重传、收件箱撤销恢复选中与偏好/类型/正文本地化、键盘焦点连续性、团队编辑会话与危险确认。
- **真实 DSH 阶段**：`runVisualCheck({ requireMatrixPass: true })` 覆盖合并后的全部场景 × 深浅主题 × 中英文 × 375/520/640/900/1280px，断言 failures 为空，并抽查令牌一致性修复后的明暗对比度、粗指针按钮与窄面板折叠。
- **发布阶段**：`npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`、`npm pack --dry-run`；确认未修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有文件与 `upstream/` 镜像。
