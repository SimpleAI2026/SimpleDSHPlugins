# Proposal

## Why

MyCreator 小说模式目前只有「作品目录树 + 分栏 Markdown 编辑器 + 一句 AI 续写」的外壳：交互上与图片/视频模式的即梦式输入卡不一致，目录契约只到 `大纲/`、`设定/`、`正文/`、`追踪/` 四目录，`追踪/` 只有一份时间线 Markdown，没有权威状态、细纲约定和可恢复的写作流程；`outline-guard` 只检查整本大纲是否满 40 字；AI 续写结果只是往编辑器插入一段文本，无法保证长篇一致性、无法验证审稿证据、也不能在中断后继续。

`thirdparty/` 中 14 个 AI 小说项目的共同结论是：长篇小说 AI 的核心不是生成文本，而是**状态管理 + 合同化章节循环 + 分层质量门禁 + 事务化提交与可恢复运行**。因此需要把小说模式从「文件编辑器」升级为「对话框式创作工作台 + 单章写作流水线」：UI 对齐图片生成模式，目录契约细化为 `细纲 + 追踪/state.json + .novel/`，守卫升级为按章细纲与状态前置校验，并打通「细纲 → 上下文包 → 起草 → 确定性检查 → 带证据审稿 → 状态提交 → 投影」的单章链路。

## What Changes

- **小说工作台改为图片生成式对话框布局（BREAKING）**：顶部沿用 `mc-hero` + `mc-composer` + `mc-ai-input`（多行对话框）+ `mc-composer-bar`（`JimengSelect` 选择器 + `mc-send-circle`）+ 上下文引用条；底栏提供动作（写下一章 / 重写本章 / 审校）与目标章节选择，用户可在对话框输入写作要求；下方以卡片画廊展示章节卡片与当前 run 的七阶段流水线卡片、审稿证据与作者裁决入口。现有目录树与编辑器降为可展开的文件面板，保留阅读/编辑、未保存保护、本地草稿与冲突提示。
- **细化目录契约**：`大纲/细纲_第NNN章.md`；`追踪/state.json` 为唯一权威状态（`schema_version`、`state_revision`、`last_chapter`、角色快照、伏笔、时间线、约束、下一章承诺、章节摘要）；`追踪/*.md` 为派生视图；`.novel/runs/<runId>/` 存运行产物（上下文包、草稿、检查报告、审稿报告、修订候选），`.novel/commits/` 存提交记录，`.novel/index.json` 为可重建索引；`.novel/` 与 `tracking/state.json` 不计入字数。
- **升级大纲守卫**：仅作用于小说工作区（含 `大纲/`、`追踪/` 或 `.novel/`）；拦截代理新建 `正文.md` / `正文/第N章…` 时，要求该章非空壳细纲（去标题与占位后 ≥ 40 字）且 `追踪/state.json` 合法存在；缺失时 deny 并给出可操作提示；不拦截已有章节编辑、非小说工作区或 `apply_patch`。
- **单章七阶段流水线**：提交后创建带 `runId` 的运行并顺序执行「细纲 → 上下文包 → 起草 → 确定性检查 → 带证据审稿 → 状态提交 → 投影」；AI 阶段（起草、审稿、修订）沿用现有统一会话选择与会话派发（`ctx.sessionController` / `onAiDispatch`），产物全部写入 run 目录，提交前不改 `正文/` 与 `state.json`；确定性阶段由 Host 脚本执行（字数、截断、重复退化、占位/工程词、细纲章号一致）；审稿 Findings 必须带原文引用并由 Host 校验逐字命中；提交采用 `expected_state_revision` 乐观并发与类型化 `delta`，成功后原子写入正文、递增 `state_revision`、生成派生视图与可重建索引；run 账本持久化阶段状态，支持失败重试、恢复与取消。
- **显式初始化与兼容**：空工作区仍仅显示只读引导与显式初始化按钮；初始化补齐 `大纲/总纲.md`、`大纲/细纲_第001章.md`、`设定/文风基准.md`、`追踪/state.json` 及派生视图，不生成正文、不覆盖已有文件；既有四目录工作区保持只读兼容，仅显式初始化/迁移补齐缺失结构。
- **测试、文档与发布物**：新增 Host 契约测试（状态 schema、CAS 提交、检查规则、证据校验、投影重建、run 恢复、守卫升级）、Client 契约测试（对话框式布局、阶段卡片、作者裁决、目录分组）；更新 README、双语文案与项目模板；按 AGENTS 4.1 同步 `MyCreatorPlugin` 版本、lockfile、构建产物与发布说明。

## Capabilities

### New Capabilities

- `mycreator-novel-workbench`：小说模式的图片生成式对话框工作台（输入卡、选择器、上下文引用条、发送按钮）、章节与流水线卡片画廊、审稿证据与作者裁决界面、细化目录分组的文件面板、显式初始化引导，以及 AI 阶段等待与结果边界。
- `mycreator-novel-pipeline`：细化小说目录契约、升级后的大纲守卫、单章七阶段流水线、上下文包组装、确定性检查、带证据审稿校验、事务化状态提交、可重建投影、run 账本恢复与取消，以及既有工作区兼容。

### Modified Capabilities

- 无。`openspec/specs/` 当前为空，本 change 以新增能力承载增量，不改写进行中 change 的 Requirement 文本；与进行中 change 的冲突见下节。

### 与进行中 change 的协调

- `integrate-mycreator-plugin` 的 `mycreator-creation-modes` 要求小说目录为 `大纲/`、`设定/`、`正文/`、`追踪/` 四分组、`outline-guard` 仅在无可用大纲（不足 40 字）时拒绝新建正文；`mycreator-workbench-ui` 描述小说工作台为工作区选择 + 四分组树 + 字数。这些条款被本 change 的细化目录契约、五类分组与按章守卫取代。
- `polish-mycreator-workbench-runtime` 的 `mycreator-project-workbench` 描述小说扫描/打开/保存/草稿/冲突与章节导航；本 change 保留这些保护但将其移入可展开文件面板，需同步扫描口径（排除 `.novel/`、`state.json`）与新界面描述。
- `replace-mycreator-drawer-with-session-dispatch` 的 `mycreator-ai-session-dispatch` 描述小说「让 DeepSeek 续写/审校」按钮与章节内容区等待遮罩；本 change 将其替换为对话框提交与阶段卡片等待态，AI 阶段仍复用其会话选择与 `ctx.sessionController.prompt` / `wait` 契约。
- 归档本 change 前必须修订上述进行中 change 的相关 Requirement/场景，避免主 specs 同时保留旧四分组/旧守卫/旧按钮与新的契约。

## Non-Goals（明确不做）

- 不把小说模式改成独立桌面应用或引入独立数据库服务：权威状态仍是书目录内的文件，`.novel/` 可删可重建。
- 不在本次实现批量多章自动连载、定时任务、向量检索/FTS 索引、拆书/扫榜/导入旧稿、导出 EPUB 或小说→短剧改编。
- 不把自由多 Agent 协作编排作为主路径；不引入 AGPL/GPL/无许可上游代码，不修改 `thirdparty/`、`docs/how-to-build-a-dsh-plugin.md` 或 Star500Plugin。
- 不修改图片/视频/游戏模式与模型渠道配置；不在未显式初始化时自动写入任何小说目录文件。
- 不自造未在文档或实测中确认的 DSH API；会话创建、投递与等待继续使用既有会话派发链路与已验证的 `ctx.sessionController` 能力。
- 不承诺消除所有语义不一致：LLM 审稿和作者裁决仍是软检查，硬约束仅覆盖可确定性验证的规则。

## Impact

- **Client**：`src/client/features/narrative/NovelWorkbench.tsx`（重构为对话框 + 画廊 + 可展开文件面板）、新增小说流水线卡片/审稿面板/上下文引用条组件、`src/client/styles/style.css`、`src/client/i18n.ts`、`src/client/domain/ai-dispatch.ts`（接入小说阶段等待）、`src/client/app/ConsoleShell.tsx`（如需传递新回调）。
- **Host**：新增小说领域模块（`src/host/novel/`：schema、状态读写、扫描/初始化、上下文包、确定性检查、审稿校验、提交/投影、run 账本）、路由动作（`novel_*`）与基于 `defineTool` 的小说工具、`src/host/workspace/projects.ts`（细化目录契约与脚手架）、`src/host/workspace/views.ts`（新分组）、`src/host/hooks/outline-guard.ts`（升级守卫）、`src/host/index.ts`（装配）。
- **数据兼容**：既有四目录小说工作区可读、不自动改写；`追踪/` 下既有 `时间线.md` 等文件保留，派生视图生成时注明保留文件不被覆盖（具体迁移策略见 design）。
- **测试**：`test/host-contract.test.mjs`、`test/client-contract.test.mjs` 新增/更新；守卫纯函数单元测试覆盖细纲空壳、state 缺失/非法、已有正文放行等。
- **文档与发布**：`MyCreatorPlugin/README.md`、`skills/story/SKILL.md`（补充流水线约定）、`locale/*.json`、`package.json`、`package-lock.json`、`docs/dsh-market-submission.md` 版本引用（如有）、重新生成 `lib/`。
- **依赖**：不新增运行时依赖；不改变 `engines.dsh`。
