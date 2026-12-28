# Proposal

## Why

MulticaPlugin 已具备三层主题令牌与基础共享控件，但当前样式靠文件末尾高特异性覆盖和多处裸控件补丁维持：模态框内同时存在 0px / 16px / 20px 三种左边界、同类控件间距互相叠加、子任务链接被误套全宽边框、下拉框箭头方向画反，且存在 Inbox 未选中双行堆叠、Members 页超高裁切、转录 Modal 滚动容器断裂风险等布局缺陷。同时“团队”的智能体与运行时详情只有只读属性，无法直接发起和续跑对话；而 Host 现有 Run 结算逻辑对 `issue_id` 为空的 Run 会把成功结果误判为失败。

详细逐项证据（含文件与行号、间距/边框对照表、断点根因）见同目录 `audit-findings.md`。

## What Changes

- **间距与对齐统一**：收敛控件尺寸档位（sm 28 / md 32 / lg 36 / touch 44）与间距刻度（`--multica-space-*`），清除末尾高特异性字号补丁、重复 grid 规则与死 CSS；Modal 的 header/body/footer/Notice 共用一个水平内边距令牌；字段标签、提示与错误间距由组件自身类决定；修正 Notice 外边距与 grid `gap` 叠加、Inbox 筛选与批量操作上下 padding 不齐、详情属性栏与描述区双线夹空白等问题。
- **页面布局与滚动修正**：修复 Inbox 未选中时列表与空态在单列 grid 上下叠两行的问题；让 Members 页内容区拥有自身滚动容器不再被 `overflow: hidden` 裁切；区分 Team 页头与详情头层级、消除双 `h1` 同字号双线并修正页头副标题误用空态文案；Team 窄屏统一为主从前进/后退导航（与 Issue/Inbox 一致并保留返回入口）；修正转录 Modal 内滚动 flex 链与多横线堆叠；明确看板列与卡片表面层级；保留已验收的 900px 任务并排与五列表格基线。
- **边框与状态视觉收口（承接“视觉减法与反模板化”）**：输入控件、次要按钮、浮层与非全屏 Modal 保留 1px 弱边框，chrome 结构只用分隔线；分组 Section、列表选中项、子任务/关联链接行不再加包围边框盒，选中态统一用浅底背景 + 字重表达；胶囊只用于状态与计数（优先级改为图标+文字），Badge 补齐并统一 tone、Notice 改浅底状态色表达、暗色补齐 soft 背景令牌与弱边框；修复 `<label class="multica-btn"><input hidden>` 导致的附件上传键盘不可达与下拉箭头使用 `>` 图标的问题。
- **增强通用 Modal（向后兼容）**：在保留现有 `Modal` API、`useModalOwner` 与 DOM 类名契约前提下，支持 ReactNode 标题、`description`、`headerExtra`、大尺寸 `size`（替代转录 `:has()` 尺寸 hack）、`bodyLayout: 'scroll' | 'fixed'`（fixed 模式 body 不滚动、由内部列表独占滚动）与 `initialFocusRef`；统一水平 inset 与页脚间距，继续保证嵌套 Escape 只关最顶层、焦点不逃逸到宿主、busy 关闭门禁与焦点归还。
- **抽象并全站复用公共组件**：新增 `ConfirmDialog`（失败留在弹窗内可见、默认聚焦取消、busy 门禁，修复 Agent 归档失败/任务删除失败误关确认窗）、`Popover`/浮层定位原语（收敛 MultiSelect/ModelPicker 重复定位与外点关闭代码，并让 Inbox Snooze 成为支持 Escape/外点关闭/方向键的真浮层菜单）、`TextField`/`TextAreaField`/`SearchInput`/`FormField`（统一 label/hint/error 关联，修正 Select label 被容器劫持）、`SegmentedControl`、`PageHeader`/`Section`/`PropertyGrid`、`SelectableList` 与团队主从分栏组件、状态 Badge 收敛、单源扩充 `Icons`（补 `chevron-down`、发送、停止、思考、工具、复制等）。在 Inbox、Issues、Team 四个分区、Workspace 弹窗与转录弹窗中实际替换裸控件和重复结构。新增 Chat 展示组件（消息气泡、Markdown、流式文本合并展示、工具调用/思考折叠卡、运行/排队/失败/连续性降级状态、停止/重试、回到底部、防输入法误发 Composer）。
- **团队智能体与运行时详情直接对话**：
  - 智能体详情直接展示可对话面板（复用通用 `ChatView` 与统一 `AgentChatPanel` 容器），并提供在大型对话 Modal 中打开的入口；归档 Agent 只读历史并提示恢复，离线 Runtime 明确提示排队语义且可取消排队。
  - 运行时详情展示绑定在该 Runtime 上的智能体列表，支持选择对话目标 Agent 并直接对话（切换目标不串会话）；该 Runtime 无可用 Agent 时不创建隐式 Agent，提供预填该 Runtime 的“新建智能体”表单入口（`ManualCreateAgentPage` 支持 `defaultRuntimeId`）。
  - Host 新增面向 UI 的 `chat.send` / `chat.history` / `chat.threads` action：以 `issue_id = NULL`、`trigger_type = 'chat'`、`trigger_id = conversationId` 持久化在现有 `runs` 表（无需数据库迁移）；用户消息落库于 `runs.prompt`，按 envelope `requestId` 幂等；权限预检在幂等记录前完成，支持 `in_place` 每次确认与自主模式授权并写审计。
  - 修正无 Issue Run 结算与调度：`finalize` 仅在 `issueId` 非空时写 Issue 评论、迁移 Issue 状态或发 Inbox 失败通知（有 Issue Run 行为不变）；`chat` Run 不参与自动重试（保留手动 `run.retry`）；调度认领时按会话串行（同会话最多 1 个执行中 Run 且只认领最早排队轮）并在认领时刻解析最新 `provider_session_id` 续跑；同一会话后续轮复用首个 `run_workdirs` 的 worktree 目录以保留未提交修改；无 Issue 对话不启动无用途的 Issue Bridge；历史查询复用 Shell 全局事件源失效，不新增 per-run 轮询器。

### 明确不做（范围边界）

- 不修改 `thirdparty/multica`、`upstream/` 镜像或 `docs/how-to-build-a-dsh-plugin.md`；不把任何外部重型运行时内嵌进 Electron。
- 不把 Issue 评论/活动流替换为 Run 对话，不改 `issue.comment` / `@mention` 分派协议；不推翻已验收的 900px 任务并排、≥720px 五列任务表基线。
- 不新增或扩展面向 DSH 模型的工具（`multica_*` tool 的 action enum 保持不变）；不新增远程 Runtime、多人成员/presence 或跨设备云同步。
- 不新增 SQLite 表或迁移文件；不自动创建隐式 Agent；不调用真实外部模型作为默认测试前提（真实 smoke 未跑一律标 `not-tested`）。

## Capabilities

> `openspec/specs/` 当前无已归档主规格，以下沿用仓库既有活动 capability 路径并以 `## ADDED Requirements` delta 补充（与 `improve-multica-workbench-usability` 等既有变更一致）。

### New Capabilities

- `multica-dsh-workbench`：间距/布局/边框与令牌收口、通用 Modal 扩展契约、公共组件库（ConfirmDialog、Popover、表单字段、SegmentedControl、Header/Section/PropertyGrid、列表与主从布局、Badge/Icons）及全站复用、通用 Chat 展示组件与可访问性/响应式/i18n/视觉验收。
- `multica-team-management`：团队智能体详情内嵌与弹窗对话、运行时详情的绑定智能体列表与对话目标选择、无可用 Agent 时的预填创建入口、归档/离线状态下的可见反馈与恢复路径。
- `multica-agent-execution`：无 Issue 直接对话 Run 的创建、幂等与权限审计，会话内串行调度与会话 ID 认领时解析，worktree 跨轮连续性，无 Issue Run 不触发 Issue 评论/状态/Inbox 副作用，以及基于 Run 事件的消息投影（delta 合并与工具配对）约束。

### Modified Capabilities

- （无；理由同上，`openspec/specs/` 尚无归档基线，既有行为的细化以 `ADDED` delta 表达并在文本中写明承接与边界。）

## Impact

- **Client**：`MulticaPlugin/src/client/styles.css`、`src/client/ui/*`（Modal/Button/Select/Badge/Notice/EmptyState/Icons/MultiSelect/ModelPicker 增强 + 新组件）、`src/client/app/*`（Shell 布局接入、AgentChatPanel、chat 消息投影纯函数等）、`src/client/api/*`（chat 查询 hooks 与事件失效键映射）；`overlays/packages/views/**` 下 Issues、Inbox、Agents、Runtimes、Squads、Members、Common task-transcript、Modals 等适配文件改为消费公共组件。
- **Host 与共享层**：`src/host/modules/run/{actions,service,scheduler,repository}.ts`（或独立 chat 模块路由/服务接入，不改动既有 `run.dispatch` 语义）、`src/host/agent/{workdir,supervisor}.ts`、`src/host/index.ts` / 路由注册与错误码映射（`src/host/routes/api.ts`）、`src/shared` 如需补充 chat DTO 类型（不改 `CONTRACT_VERSION` 破坏性结构，新增可选 action 不影响旧请求）。DSH 模型工具面保持不变。
- **配置与依赖**：不新增 `cordis.patch.yml` 配置项；复用既有 `allowInPlace`、`isolatedAutonomy`、`globalMaxConcurrentRuns`、`runtimeMaxConcurrentRuns`、`agentMaxConcurrentRuns`、`eventPollMs` 等；不新增 npm 依赖（继续使用 React、`@tanstack/react-query`、`react-markdown`、zod 等已声明依赖）；不修改 `engines.dsh`（实测基线 `0.3.0-rc.5`）。`MyCreatorPlugin` 与 `Star500Plugin` 不涉及 DSH 基线或共享依赖变化，不 bump。
- **上游与发布门禁**：修改 overlay 后重算 `upstream/manifest.json` 的 `overlaySha256`；新增 `src/client/**/*.ts(x)` 全部登记到 `clientSupportFiles`；保持 `thirdparty/multica` 与 `upstream/` 镜像哈希与内容不变，`npm run upstream:check` 通过。`locale/zh-CN.json` 与 `en.json` 同步新增 key 与 `enum.trigger.chat`、`error.code.*`。
- **测试与构建**：扩充 jsdom 组件测试、Host 单元/集成测试（fake provider / 真实 Host HTTP）、`scripts/visual-check.mjs` 与 `scripts/visual-interactions.mjs` 的场景与交互断言；新增直接对话 Host+fake CLI 端到端脚本并在 `manifest` 相应映射/feature `tests` 中登记；重建 `lib/` 并保证 `check:build`、`check:bundle` 通过。
- **版本与发布说明**：本次含新增用户可见能力，按 AGENTS.md 4.1 升 MINOR：`dsh-multica-plugin` `0.8.0` → `0.9.0`，同一变更内同步 `MulticaPlugin/package.json`、`package-lock.json`（顶层 `version` 与 `packages[""].version`）与 `MulticaPlugin/README.md` 的版本及能力说明；`docs/dsh-market-submission.md` 当前无 Multica 条目，无需改动（实施时复核）。
- **已证实 vs 待实测**：本提案中的间距/边框级联冲突、Inbox 网格结构、Members 溢出隐藏、确认失败关窗逻辑、`finalize` `issueId` 空指针链路、steer 不落用户文本与无幂等、workdir 路径改写均为**源码已证实**；转录内层滚动的真实浏览器几何表现、新配色的对比度数值、五 Provider 对续跑/取消的真实 CLI 行为属于**待实施阶段在真实 Chrome 与 fake/真实 CLI 下验收项**，不以 jsdom 或模型自述替代。
