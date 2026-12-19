# Tasks

> 用户已明确批准本 change 及其实施中的等待/回填、输入 loading 遮罩、对话跳转、操作互斥与润色输出约束增量；每个任务完成时须附列出的验证证据。

## 1. Host：会话与图片准备 API

- [x] 1.1 新增 Host 图片落盘辅助并接入 `session_prepare_images` 路由动作：支持上传 `data:image/...` 与插件资产 URL，拒绝任意外部 URL；校验图片 MIME/上传大小，按参考图、首帧、末帧生成角色前缀的随机文件名；有当前工作区时写入 `<workspace>/.mycreator/attachments/`，无工作区时写入插件 `stateDir/attachments/`；返回绝对路径。验证：Host 契约测试覆盖两类来源、两种目录、图片失败不创建会话/不投递、路径穿越/不支持来源/非图片输入被拒绝。
- [x] 1.2 新增 `session_create` 路由动作：优先通过 `workspaceRegistry.resolveByPath(workspace)` 解析已注册工作区并使用 `workspaceId`，否则有工作区时传 `cwd`、无工作区时使用 Host 默认位置；仅调用 `ctx.sessionController.create`，返回实际 `sessionId`。验证：Host 契约测试覆盖工作区解析成功、解析失败回退 `cwd`、无工作区、`create` 抛错和 `sessionController` 缺失，且确认请求不同时传 `workspaceId` 与 `cwd`。
- [x] 1.3 新增 `session_prompt` 路由动作并删除旧 `chat_send` 动作及其 `agents.followup` 回退：拒绝空文本；调用 `ctx.sessionController.prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, request.signal)`，`requestId` 缺失时才由 Host 生成 UUID。验证：Host 契约测试断言传入的 `sessionId`、`mode`、文本、`requestId` 与 `AbortSignal`，覆盖服务缺失、拒绝/异常透传、`requestId` 去重路径；旧 `chat_send`/回退测试替换为上述用例。
- [x] 1.4 更新 Host 路由测试基座与现有抽屉相关测试，保留 `llm_models` / `llm_generate` 契约测试不变。验证：`npm --prefix MyCreatorPlugin test` 中 Host 契约测试全通过，测试中不再存在 `chat_send` 调用或 `agents.followup` 回退断言。

## 2. Client：会话选择弹窗与投递

- [x] 2.1 新增会话选择弹窗组件与中英文词典：展示来自当前 `useSessions` 快照的会话（标题或标识）和「新建会话」选项，未选择时禁用确认，支持取消/Escape/遮罩关闭、焦点陷阱、进行中与错误展示；不渲染、不编辑聊天内容。验证：Client 契约测试覆盖打开弹窗、已有会话列表、空列表仍可新建、取消不调用任何 Host 会话动作、键盘/Escape 行为，以及不存在原生 `<select>`。
- [x] 2.2 在 `ConsoleShell` 与客户端 bridge 中实现投递编排：确认后按「准备图片 → 需要时创建会话 → 投递」顺序调用 Host；客户端生成并保留 `requestId`；失败保留选择、图片路径和已创建会话，重试不重复准备或创建；重复点击、取消/中止与关闭弹窗不产生成功提示。验证：Client 契约测试断言调用顺序、`sessionId` 与 `requestId` 复用、图片准备失败时不调用 `session_create`/`session_prompt`、提示词失败后可重试，以及投递中取消会中止请求。
- [x] 2.3 增加「查看对话」能力与持久成功提示：投递成功后工作台保持不变，显示带按钮的成功提示；按钮经 bridge 探测并调用 `ctx.uiWorkspace.openSession(sessionId)`，缺失时回退到 `layout.selectPanel(null)` 并显示手动选择提示；成功投递后更新交接目标会话但不自动选第一个会话。验证：Client 契约测试覆盖成功提示、按钮调用参数、`uiWorkspace` 缺失回退、`returnToChat` 与 handoff 回归；已成功投递的会话不因缺少跳转能力而回滚。
- [x] 2.4 改造 `MediaStudio` 的图片/视频润色：打开统一弹窗时携带当前草稿的参考图、首帧和末帧；图片准备成功后按固定顺序拼接绝对路径，存在图片时发送 `关联图片：<路径>,<路径>，基于 “<原提示词>” 提示词优化`，没有图片时保留原模式润色指令与提示词。验证：Client 契约测试覆盖无图文本、单图/多图、上传图与作品图、角色顺序、无工作区路径和图片名不含 data URL。
- [x] 2.5 将 `GameWorkbench` 与 `NovelWorkbench` 的 AI 入口改用统一弹窗：创建游戏不再自动发送，取消时保留已创建项目并提示 AI 指令未发送；修复/升级与小说流水线输入卡提交在启动前打开同一弹窗，不再使用抽屉或自动派发。验证：Client 契约测试覆盖游戏创建成功/取消、修复/升级、小说输入的弹窗打开与零自动发送，并移除此前的「已发送」文案断言。
- [x] 2.6 完整删除抽屉实现：删除 `src/client/features/agent/AgentDrawer.tsx`、`src/client/features/agent/mirror.ts`，移除 `ConsoleShell`/`index.tsx` 的抽屉状态、镜像、`sendToSession`、会话 retain 订阅、`.mc-drawer*`/`.mc-mirror*` 样式、抽屉专属 i18n 键及对应测试；保留 `returnToChat` 与会话列表读取。验证：`MyCreatorPlugin/src` 与构建产物无 `AgentDrawer` / `.mc-drawer*` / `.mc-mirror*` 实现引用，README 与契约测试仅保留「已移除/不存在」的说明与反向断言；`useDialogFocus` 注释同步去除抽屉指代，相关 Client 测试替换为新弹窗用例后通过。

## 3. 文档、构建与发布物

- [x] 3.1 更新 `MyCreatorPlugin/README.md` 与 `src/host/workspace/projects.ts` 中提及「DeepSeek 协作抽屉」的生成模板文案，记录新会话选择、图片路径与查看对话行为，并保留「返回对话」说明。验证：文档/模板中不再出现「协作抽屉」旧描述，README 的用户可见流程与实现一致。
- [x] 3.2 按 AGENTS 4.1 递增 `MyCreatorPlugin` 的 MINOR 版本（0.x 阶段含移除旧入口的破坏性变化），同步 `package.json`、`package-lock.json` 顶层与 `packages[""].version`，并检查 `docs/dsh-market-submission.md` 等发布说明版本引用；Star500Plugin 未受影响不 bump。验证：仓库根版本扫描脚本显示 MyCreator 的 package/lock/engines 一致，`git diff -- '*/package.json' '*/package-lock.json' docs/dsh-market-submission.md README.md` 的人工复核通过。
- [x] 3.3 运行 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/index.js`、`lib/client.js`，再运行 `npm --prefix MyCreatorPlugin run verify`。验证：`typecheck`、`check:build`、`check:bundle` 和 Client/Host 契约测试全通过，`lib/client.js` 中存在新会话弹窗且不存在抽屉组件/样式。

## 4. 跨 change 协调与验收

- [x] 4.1 修订仍要求保留抽屉的进行中 change：在 `integrate-mycreator-plugin` 的 `mycreator-workbench-ui`、`polish-mycreator-workbench-runtime` 的 `mycreator-chat-handoff` / `mycreator-visual-system` / `mycreator-project-workbench`、`polish-mycreator-ui-theme-channels` 的 `mycreator-theme-appearance` 中删除或替换协作抽屉 Requirement 与对应场景，并在 `polish-mycreator-workbench-runtime/tasks.md` 标注抽屉任务/验收由本 change 取代。验证：逐个修订后的 change `openspec validate --strict` 通过，且这些 change 中不再有要求抽屉存在的条款。
- [x] 4.2 运行 `openspec validate replace-mycreator-drawer-with-session-dispatch --strict` 与 `openspec validate --all --strict`，并在提交前执行 AGENTS 4.1 的全部插件版本/依赖扫描。验证：两个校验通过，输出记录到该 change 的校验文件（若沿用仓库既有做法）。
- [ ] 4.3 在真实 DSH Desktop 做人工验收：分别在图片/视频模式验证无图与带图润色（上传图、作品图、无工作区）、选择已有会话、新建会话、查看对话跳转；验证媒体提示词、游戏创建玩法需求和游戏修复/升级预览区的灰色 loading 遮罩与小说流水线阶段卡片的等待态/「查看对话」入口，遮罩或阶段卡片中的入口能跳到目标会话，发起按钮本身不显示 loading；验证 AI 等待时立即生成/卡片继续提交/重试/新建/构建/导出等互斥按钮置灰不可点击，媒体生成时 DeepSeek 润色入口置灰，小说运行中或保存时提交入口置灰；验证润色提示词末尾出现「最后只需要给出润色提示词，不需要其他信息。」且带图路径仍存在；验证等待超时/需要输入提示、媒体提示词回填、小说阶段卡片等待态与产物校验、游戏创建/修复/升级后的项目刷新；验证游戏创建取消仍保留项目、修复/升级与小说入口；验证受理失败重试和取消无成功提示。记录截图/操作结果；如涉及真实模型消耗，事先取得用户同意。

## 5. 等待完成、loading 与结果回填（对 1.3 与 2.2–2.5 的增量）

> 5.1–5.8 记录初始等待实现；其中 5.2–5.5、5.7 的「按钮显示 loading」细节已由用户后续要求替换为第 6 节的输入遮罩与遮罩内会话跳转。

- [x] 5.1 Host：`session_prompt` 在调用 prompt 前通过 `ctx.sessionController.state` 记录 cursor 并返回 `beforeSeq`；新增 `session_wait` 动作，调用 `ctx.sessionController.wait({ sessionId, afterSeq, timeoutMs: 120000, maxMessages: 1 }, request.signal)`，从最新 `assistant/message` 的可见 text block 提取文本并返回 `{ completed, text }` 或 `{ completed: false, reason }`；超时、`input-required`、空文本、服务缺失或读取失败不视为成功、不调用 cancel、不自动重发。验证：Host 契约测试覆盖 `beforeSeq`/afterSeq、最终文本提取、`reason` 透传、120 秒参数、abort signal、服务缺失以及等待失败时不调用 cancel 或重复 prompt。
- [x] 5.2 Client 分发：`onAiDispatch` 返回 Promise 结果；提示词受理后关闭会话选择弹窗并保持原发起按钮 loading，`session_wait` 完成后解析 `completed`/`incomplete`/`cancelled`；同一时间只允许一个 AI 等待，新发起返回 `busy`；受理前失败仍留在弹窗重试；等待未完成时显示「查看对话」提示且不显示成功；提示词受理成功更新 handoff 目标会话。验证：Client 契约测试覆盖 loading 时序、弹窗关闭时机、等待调用顺序、成功/未完成提示、单并发与取消/失败路径。
- [x] 5.3 媒体：`DeepSeek 润色` 按钮显示 loading 并禁用；等待完成后把最终助手文本覆盖发起时的图片/视频草稿提示词，保留其它草稿字段；未完成时不回填。验证：Client 契约测试覆盖按钮 loading、`session_wait` 后提示词更新、资料字段保留与未完成不更新。
- [x] 5.4 小说：改由对话框提交，确认会话后经 `novel_run_start` 启动 Host 七阶段流水线；阶段卡片显示等待态与「查看对话」入口，AI 文本不得插入编辑器，阶段产物写入 run 目录并由 Host 校验后推进账本（契约见 `upgrade-mycreator-novel-pipeline`）。验证：Client 契约测试覆盖会话选择→novel_run_start、阶段卡片等待态/查看对话、切章后从磁盘恢复。
- [x] 5.5 游戏：创建、修复、升级按钮显示 loading；创建弹窗与详情弹窗在会话受理和等待期间保留原按钮，等待结束后关闭/刷新；完成后按目标工作区和项目重新扫描并刷新预览，不新增文本框；项目/工作区切换后不覆盖并提示。验证：Client 契约测试覆盖创建按钮 loading 与弹窗留存、修复/升级 loading、扫描刷新、切换目标保护及取消保留项目。
- [x] 5.6 嵌套模态：修改 `useDialogFocus` 为打开栈，只有顶层弹窗处理 Escape/Tab，关闭后回焦；确保游戏新建/详情弹窗叠加会话选择弹窗时键盘可达且不误关背景弹窗。验证：Client 契约测试覆盖会话弹窗叠在游戏弹窗上时的 Escape、Tab 焦点循环与焦点归还。
- [x] 5.7 词典与样式：新增 AI 处理中 loading、等待超时/需要输入/空文本/读取失败、等待忙碌、目标切换提示等中英文条目并保持键/占位符对齐；增加按钮 spinner 样式与可访问状态（`aria-busy`），不新增原生 `<select>`。验证：Client 契约测试覆盖中英文键一致与新增 loading/提示文案渲染。
- [x] 5.8 文档与校验：更新 README 的等待、loading、回填与超时/取消语义；运行 `npm --prefix MyCreatorPlugin run build`、`verify`、`openspec validate --all --strict` 和版本扫描，重新生成校验文件。验证：构建与 210+ 测试通过、校验通过、版本扫描一致；未执行 commit/push/archive。

## 6. 等待态输入遮罩与深链跳转（取代 5.x 的按钮 loading 细节）

- [x] 6.1 分发接口与跳转通道：`AiDispatchIntent` 增加受理回调，在提示词受理后把目标 `sessionId`、`requestId` 与会话标题/标识交给发起组件；`ConsoleShell` 把既有的 `handleOpenConversation` 传给媒体、小说、游戏工作台。AI 发起按钮去掉 spinner、loading 文案和 `aria-busy`，保留禁用与防重复发起。验证：Client 契约测试确认等待期间按钮标签不变且不含 spinner；等待中可取得目标会话标识；受理失败取消、单并发与现有回填流程不回归。
- [x] 6.2 共享输入遮罩：新增 `AiWaitVeil` 组件与灰色遮罩样式，覆盖目标输入/预览区并阻止编辑，显示 spinner、等待文案；会话确定并受理后显示目标会话标识与「打开 DeepSeek 对话」按钮，按钮点击调用目标 `sessionId`。遮罩过程移除时恢复输入。验证：Client 契约测试覆盖遮罩挂载/卸载、按钮调用正确会话、遮罩期间目标文本框只读、中英文词典与主题样式一致。
- [x] 6.3 媒体与小说：媒体在提示词输入框上显示遮罩；小说流水线在阶段卡片显示等待态与「查看对话」入口，不覆盖章节编辑器，AI 结果不插入编辑器；等待完成后移除等待态并由 Host 推进阶段账本。验证：Client 契约测试覆盖媒体遮罩 DOM 与目标输入关联、小说阶段卡片等待态、执行中跳转目标会话、完成/未完成时状态切换与已有保存保护不回归。
- [x] 6.4 游戏：新建时在玩法需求输入框显示遮罩并保留新建弹窗；修复/升级在主预览区显示遮罩，详情升级在详情预览区显示遮罩并保持详情弹窗；发起按钮不再 loading，模板单独创建仍保留其自身忙碌反馈。验证：Client 契约测试覆盖新建/修复/升级/详情遮罩位置、等待中跳转会话、结束后遮罩移除、扫描刷新和取消保留项目。
- [x] 6.5 契约测试回归：更新既有把 loading 断言放在发起按钮上的用例，补充按钮无 loading、输入遮罩显示/移除、遮罩内跳转到目标会话的断言，覆盖已有会话与新建会话。验证：`npm --prefix MyCreatorPlugin test` 全通过。
- [x] 6.6 文档与校验：更新 README 中等待期间输入遮罩、按钮禁用不显示 loading、遮罩内打开 DeepSeek 对话、离开工作台后的结果语义；运行 `build`、`verify`、`openspec validate --all --strict`、版本扫描并重新生成校验文件。验证：构建与全部测试通过、13 个 change 严格校验通过、MyCreator 版本与 lockfile 一致且未执行 commit/push/archive。

## 7. 操作互斥与润色输出约束

- [x] 7.1 媒体操作互斥：AI 润色等待时原生禁用媒体页「立即生成」、作品卡片「继续提交」与重试，以及原 AI 发起按钮；媒体生成进行时原生禁用「DeepSeek 润色」。按钮处理函数与 `Ctrl/Cmd+Enter` 等键盘入口拒绝并发。验证：Client 契约测试覆盖 AI 等待时立即生成置灰且点击不发起提交、媒体生成进行时 AI 入口置灰且点击不打开会话弹窗，生成结束后恢复。
- [x] 7.2 游戏与小说操作互斥：游戏 AI 等待时原生禁用新建项目、构建、导出 HTML/ZIP 和详情弹窗中的构建/导出/升级/关闭与遮罩关闭，详情保持打开；游戏构建/导出时禁用 AI 入口；小说运行中/等待作者裁决/投影待修复/保存时禁用输入卡提交。处理函数与键盘入口同样拒绝并发，导航仍遵守目标保护。验证：Client 契约测试覆盖游戏修复/升级等待时项目操作按钮禁用、详情关闭禁用、遮罩显示，以及小说运行与保存期间提交按钮禁用。
- [x] 7.3 润色提示词输出约束：媒体图片/视频 AI 润色在无图、带图和获取路径后都以本地化输出约束结尾；中文追加「最后只需要给出润色提示词，不需要其他信息。」，英文使用等义英文；小说流水线阶段指令与游戏意图不追加。实现通过 `AiDispatchIntent.finalInstruction` 在 `composeAiDispatchPrompt` 统一追加。验证：Client 契约测试覆盖无图、带图（路径仍存在）的完整投递文本结尾，以及非润色动作不追加该约束。
- [x] 7.4 文档与校验：更新 README 的互斥禁用和润色输出约束说明；运行 `npm --prefix MyCreatorPlugin run build`、`verify`、`openspec validate --all --strict`、版本扫描并重新生成校验文件。验证：构建与全部测试通过、13 个 change 严格校验通过、版本扫描一致；未执行 commit/push/archive。

## Workflow follow-up

- 用户确认实现与验收通过后，归档本 change：`openspec archive replace-mycreator-drawer-with-session-dispatch`，并核对归档后的主 specs 与 4.1 修订后的旧 change 条款一致。
- 在用户明确指示前，不执行 `git commit` / `git push`。
