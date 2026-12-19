# Tasks

> 待用户批准本 change 后实施。每个任务完成时须附列出的验证证据；未批准前不得写插件业务实现源码。

## 1. 目录契约、数据模型与守卫

- [x] 1.1 在 `MyCreatorPlugin/src/host/novel/` 新增状态与校验模块：定义 `追踪/state.json` v1 结构（`schema_version`、`state_revision`、`last_chapter`、`book`、`character_snapshots`、`foreshadows`、`timeline_events`、`constraints`、`next_chapter_commitments`、`chapter_summaries`）、细纲章号解析（`细纲_第NNN章.md`，前导零规范化、歧义检测）与轻量 schema 校验器（不新增依赖）。验证：新增 Node 单元测试覆盖合法状态、缺字段/错类型/非法枚举拒绝、多种前导零章号匹配与同章多文件歧义拒绝。
- [x] 1.2 实现小说状态读取/原子写入与目录工具：`resolveInsideRoot` 路径防穿越、temp+rename 原子写、内容 hash（`sha256-12`）、章节文件命名与扫描规则（识别 `正文/第N章*.md`、排除 `.novel/`、`state.json` 与派生视图的字数统计）。验证：Host 契约测试在临时目录验证读写、原子写失败回退、路径穿越拒绝、字数统计口径。
- [x] 1.3 升级 `src/host/workspace/views.ts`、`projects.ts` 的扫描与 `workspace_scaffold` 小说初始化：新增 `设定/文风基准.md` 与 `大纲/细纲_第001章.md` 模板、`追踪/state.json` 初始状态（revision 0、last_chapter 0）与派生视图骨架，不创建 `正文/`；显式初始化只补齐缺失项、不覆盖已有文件；旧同名文件冲突时返回清单与确认分支。验证：Host 契约测试覆盖空工作区初始化返回 created 清单且无正文文件、重复初始化不覆盖内容、既有旧工作区仅显式迁移补齐、冲突分支不静默覆盖。
- [x] 1.4 升级 `src/host/hooks/outline-guard.ts`：守卫工作区判定扩展为含 `大纲/`、`追踪/` 或 `.novel/`；拦截新建 `正文.md`（视为第 1 章，允许 `细纲.md` 候选）或 `正文/第N章…` 时校验目标章非空壳细纲（去标题与占位 ≥ 40 字）与合法 `追踪/state.json`；保持已有文件编辑、非小说工作区、`apply_patch` 放行。验证：纯函数单元测试与 Host 契约测试覆盖缺细纲、空壳细纲、state 缺失/非法 JSON、前置齐备放行、已有正文放行、非小说工作区放行、多种前导零与歧义场景。
- [x] 1.5 为小说状态/契约组编写必要代码注释与 `skills/story/SKILL.md` 约定更新（目录契约、细纲与状态文件、不得绕过提交流程直接改正文/状态）。验证：`skills/story/SKILL.md` 与 `README.md` 中目录契约描述与实现一致，原有 MIT 摘录归属说明保留。

## 2. 确定性流水线阶段（上下文包、检查、审稿证据）

- [x] 2.1 实现上下文包组装器：按 P0 用户要求 → P1 本章细纲 → P2 硬事实（文风基准、角色快照、约束、未回收伏笔、下一章承诺、设定摘要）→ P3 上一章结尾与最近摘要 → P4 可选片段组装；字符预算默认 12000 可读 `state.json` 覆盖；生成 `context-pack.json`（manifest：来源路径、hash、优先级、是否纳入、字数、省略/缺失原因、漂移警告）与 `context-pack.md`。验证：单元测试覆盖正常组装、超预算按优先级省略并记录 omitted、缺失可选来源标 missing、禁止整读卷纲/全部正文、忽略时间戳后输出确定性一致。
- [x] 2.2 实现确定性检查器并输出 `checks.json`：`length`（默认最小 2000 字）、`truncation`（结尾标点与未闭合引号/括号）、`repetition`（≥20 字重复段落或 12-gram 重复率 > 0.15）、`placeholder_leak`、`brief_contract`、`file_tamper`、`state_drift` 警告及证据位置。验证：单元测试逐规则构造正反样例，核对 `errors`/`warnings` 规则 id、级别与证据位置，确认纯函数无 LLM 调用。
- [x] 2.3 实现审稿与 delta 校验器：校验 `review.json`（schema、必填字段、`severity`/`category` 枚举、id 去重）与 `delta.json`（类型化字段与合并前校验）；对 `evidence.quote` 统一 CRLF→LF 与 trim 后逐字 `indexOf` 命中并记录行号/偏移，未命中标 `source_mismatch` 且不计阻断；输出 `review-verified.json`。验证：单元测试覆盖逐字命中（含跨行）、标点/字词改动未命中、重复 id、非法枚举、围栏包裹 JSON 处理与阻断计算不包含 `source_mismatch`。
- [x] 2.4 建立阶段产物与受保护文件比对：在阶段进入/退出时记录并校验 `正文/`、`追踪/`、`大纲/`、`设定/` 的 hash，检测到模型越界修改时以 `file_tamper` 判定阶段失败。验证：Host 契约测试模拟 Agent 改 `draft.md`（审稿阶段）或改 `正文/` 被拒绝并保留原文件，正常只写 run 目录产物时通过。

## 3. 运行账本、提交、投影与 Host 能力面

- [x] 3.1 实现 `run.json` 账本与状态机：七阶段（`brief`、`context_pack`、`draft`、`checks`、`review`、`commit`、`projection`）与运行状态（`queued`/`running`/`awaiting_commit`/`succeeded`/`failed`/`cancelled`/`projection_pending`），每次状态变化原子写盘；实现 `novel_run_start`、`novel_run_status`、`novel_run_resume`、`novel_run_cancel` 路由动作，后台执行器优先使用 `ctx.jobs.start`（缺失时插件内管理器降级，使用任务自有取消信号）。验证：Host 契约测试（临时工作区 + 假会话控制器）覆盖正常七阶段、细纲失败不入后续阶段、失败恢复复用已完成产物且不重复调用 AI 阶段、取消不改正文与状态、`projection_pending` 仅重跑投影、进程重开可由磁盘恢复列表。
- [x] 3.2 接入 AI 阶段会话派发：在 `draft`、`review`（及修订）阶段调用既有会话派发辅助（`sessionController.state` 记录 cursor → `prompt({ requestId, sessionId, mode: 'queue', content: [...] }, signal)` → `wait({ sessionId, afterSeq, timeoutMs: 120000, maxMessages: 1 }, signal)`），阶段 prompt 携带 run 目录路径、产物文件名与 JSON 契约；等待超时、`input-required`、空文本或异常记阶段失败，不取消 Agent、不自动重发。验证：Host 契约测试断言 prompt 文本含 run 路径与产物路径、等待参数、超时/`input-required` 失败不写正文/状态、`sessionController` 缺失返回可读错误。
- [x] 3.3 实现事务化状态提交（`novel_commit` 路由与必要 Host 工具）：校验 run 状态、`expected_state_revision === state.state_revision`、检查无 error、无未豁免有效 blocker、delta 合法与路径安全；按「正文 → `追踪/state.json` → `.novel/commits/<commitId>.json`」顺序 temp+rename 写入，失败回滚；确定性 `commitId` 幂等；写入 `waivers`、`findingsSummary`、`contentHash`、`previousRevision`/`newRevision`、`retconOfChapter`。验证：Host 契约测试覆盖提交成功递增 revision 且记录完整、revision 冲突零写入、未豁免 blocker/非法 delta/检查 error 拒绝、写入中途失败回滚且重试不重复递增、重放同 runId 幂等返回既有记录。
- [x] 3.4 实现状态投影与重建（`novel_project_rebuild` 路由/工具）：从 `state.json` 与已提交章节生成 `追踪/上下文.md`、`追踪/伏笔.md`、`追踪/时间线.md`（带 `state_revision` 与只读提示）与 `.novel/index.json`；投影失败把 run 置 `projection_pending` 且不改权威状态；重建不递增 revision；手改派生文件后重建覆盖且不回写 state。验证：Host 契约测试覆盖派生内容与 state 一致、删除派生文件/索引后重建恢复、投影写入失败标记与重试、手改派生视图后重建不影响 `state.json`。
- [x] 3.5 注册面向模型的 `defineTool` 小说工具（状态查询、运行启动/查询/恢复/取消、投影重建或读取细纲/状态摘要）并声明参数/输出 schema，使用 `exec.signal` 传播取消；失败返回结构化错误，不报告伪造成功。验证：Host 契约测试验证工具注册、schema 校验、缺前置返回结构化错误、取消后运行保留可恢复/已取消状态；`npm --prefix MyCreatorPlugin run typecheck` 通过。

## 4. Client 对话框式工作台与流水线界面

- [x] 4.1 重构 `src/client/features/narrative/NovelWorkbench.tsx` 顶部为图片生成式输入卡：上下文引用条（书目录、第N章、rev、未回收伏笔、细纲状态）、`mc-ai-input` 文本框（按工作区持久化提示草稿）、`mc-composer-bar` 的动作与章节 `JimengSelect`、状态提示与 `mc-send-circle` 提交按钮；继承 `mc-hero`、`mc-ideas` 快捷提示与窄宽度单列布局；无原生 `<select>`；输入不满足条件时提交禁用。验证：Client 契约测试（JSDOM + `lib/client.js`）覆盖对话框结构、无原生 `<select>`、空输入禁用、Cmd/Ctrl+Enter 与点击统一提交、上下文条显示进度/细纲状态、缺细纲阻止提交并提示、提示草稿按工作区恢复；`npm --prefix MyCreatorPlugin run build` 后断言产物同步。
- [x] 4.2 实现流水线画廊与运行交互：章节卡片画廊与 run 卡片（七阶段状态、失败原因、产物只读查看、重试/取消、历史运行摘要）；运行中轮询 `novel_run_status`（带 `AbortController`、卸载中止、终态停止），刷新或重开可从磁盘恢复；AI 阶段等待时卡片显示等待态与「查看对话」入口。验证：Client 契约测试覆盖阶段卡片顺序更新、失败重试调用恢复动作、取消调用、轮询在终态/卸载停止、重开恢复 run 视图、等待态点击「查看对话」回调参数。
- [x] 4.3 实现统一会话选择接入与提交编排：点击发送先打开既有会话选择弹窗（选择已有或新建会话），确认后调用 `novel_run_start({ workspace, action, chapter, instruction, sessionId })`；取消不创建会话、不启动运行；提交中与运行中禁用其他 AI/写入入口；沿用既有 `session_create` 处理「新建会话」。验证：Client 契约测试覆盖弹窗打开与取消零副作用、已有/新建会话参数传递、动作/章节/指令内容正确、运行中互斥禁用、失败保留可重试提示。
- [x] 4.4 实现审稿证据与作者裁决面板：展示 Finding 等级/类别/说明/建议与原文引用（命中高亮到草稿对应位置，`source_mismatch` 标「来源不匹配」）；支持采纳 `draft.md` 或 `revision.md`、填写豁免原因与选填备注、显示确定性检查摘要；存在 error 或未豁免 blocker 时禁用「确认提交」；点击调用 `novel_commit({ workspace, runId, expectedStateRevision, acceptedArtifact, waivers })`，成功后刷新状态与画廊，冲突时展示原因不覆盖。验证：Client 契约测试覆盖 blocker 阻断、填写原因可豁免并随提交参数发送、丢弃修订候选、`source_mismatch` 展示且不阻断、检查 error 禁用、提交成功刷新、冲突错误提示。
- [x] 4.5 文件面板与显式初始化：将原目录树 + 阅读/编辑 + 未保存保护/本地草稿/冲突处理迁入可展开文件面板；分组为设定、大纲（含逐章细纲）、正文、追踪（state.json 与派生视图只读）、运行产物（只读）；空工作区仅显示只读引导与「初始化小说目录」按钮；初始化调用 `workspace_scaffold` 并刷新状态。验证：Client 契约测试覆盖文件面板展开、分组与只读标记、未保存确认/草稿恢复/冲突流程保留、空工作区不显示可提交输入且初始化按钮调用、初始化后展示进度与细纲状态。
- [x] 4.6 补齐全部新增文案的中英文 `i18n.ts` 词典与 `.mc-*` 样式（复用既有输入卡/画廊/提示令牌，不新增硬编码色值与原生 `<select>`），保证视觉体系 change 的语义边框/层级/间距约定。验证：Client 契约测试断言中英文界面关键文案存在且无硬编码中文回退；`npm --prefix MyCreatorPlugin run check:bundle` 通过。

## 5. 文档、构建与发布物

- [x] 5.1 更新 `MyCreatorPlugin/README.md`（小说模式对话框式工作台、细化目录契约、守卫规则、七阶段流水线、提交与投影、兼容迁移说明）与必要的模板/技能文案，保留 MIT 上游归属及剔除缺陷说明。验证：README 描述与规范/实现一致，不再把小说模式描述为仅有四分组树编辑器，`skills/story/SKILL.md` 与模板文案同步。
- [x] 5.2 按 AGENTS 4.1 递增 `MyCreatorPlugin` 版本（新增用户可见能力与流程，MINOR），同步 `package.json`、`package-lock.json` 顶层与 `packages[""].version` 及 `docs/dsh-market-submission.md` 等发布说明版本引用；Star500Plugin 未受影响不 bump。验证：仓库根版本扫描脚本显示 `MyCreatorPlugin` 的 package/lock/engines 一致，`git diff -- '*/package.json' '*/package-lock.json' docs/dsh-market-submission.md README.md` 人工复核通过。
- [x] 5.3 运行 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/index.js`、`lib/client.js`，再运行 `npm --prefix MyCreatorPlugin run verify`（含新增 Host/Client 契约测试与单元测试）。验证：`typecheck`、`check:build`、`check:bundle`、`test` 全部通过并保留测试输出证据。

## 6. 跨 change 协调与最终验收

- [x] 6.1 修订进行中 change 的冲突条款：`integrate-mycreator-plugin`（`mycreator-creation-modes` 的小说目录契约/守卫与 `mycreator-workbench-ui` 的小说工作台交互/作品卡片描述）、`polish-mycreator-workbench-runtime`（`mycreator-project-workbench` 的小说扫描统计口径与文件面板语境）、`replace-mycreator-drawer-with-session-dispatch`（`mycreator-ai-session-dispatch` 中小说按钮、章节 loading 遮罩与回填改为对话框提交与阶段卡片等待态，保留会话选择与派发契约）。验证：逐个 change 运行 `openspec validate <change-id> --strict` 通过，且这些 change 中不存在要求旧四分组守卫或旧小说按钮/遮罩的冲突条款。
- [x] 6.2 运行 `openspec validate upgrade-mycreator-novel-pipeline --strict` 与 `openspec validate --all --strict`，并按 AGENTS 4.1 扫描所有插件版本/lockfile/发布说明一致性。验证：两个校验命令均通过，保存输出到该 change 的校验记录文件（若沿用仓库既有做法）。
- [ ] 6.3 在真实 DSH Desktop 做人工验收：空工作区初始化细化骨架（不生成正文）；旧四目录工作区只读打开与显式迁移；对话框输入要求并选会话启动「写下一章」；验证七阶段卡片、阶段产物查看、AI 阶段等待态与「查看对话」；构造 blocker 审稿证据（命中与不命中）、豁免后确认提交、revision 冲突拒绝、投影重建；验证取消/失败重试复用产物且正文与 `state.json` 不被污染；记录截图/操作结果（如涉及真实模型消耗，事先取得用户同意）。验证：人工验收记录包含上述每项结论，未通过项列为阻塞并回退修复。
