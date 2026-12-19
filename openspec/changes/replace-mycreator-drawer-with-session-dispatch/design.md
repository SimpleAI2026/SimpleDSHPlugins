# Design

## Context

当前 MyCreator 客户端在 `ConsoleShell` 中维护 `AgentDrawer` 开关、目标会话和待发送文本，通过 Host `chat_send` 把消息发到目标会话，并在抽屉内保留一套只读对话镜像与会话 retain 订阅。媒体提示词的「DeepSeek 润色」与游戏/小说 AI 按钮都通过 `onAskAgent` / `onDispatchAgent` 打开该抽屉；草稿中的参考图与首尾帧只保存在浏览器（上传图是 data URL，作品图是插件资产 URL），没有进入发给会话的提示词。Host `chat_send` 优先调用 `ctx.sessionController.prompt`，控制器不可用时回退 `ctx.agents.get(sessionId).followup`。

已核对的 DSH 0.3.0-rc.2 能力：Host `ctx.sessionController.create({ workspaceId?, cwd?, sessionId?, agentPreset? }) → { sessionId }`、`prompt(request, signal)`（返回 `{ accepted: true }`，仅代表受理）、`state(request, signal)`（被动状态与 cursor）、`wait({ sessionId, timeoutMs?, afterSeq?, maxMessages? }, signal)`（等待空闲、待输入或超时，并返回有界助手消息）；`ctx.workspaceRegistry.resolveByPath(path)`；Client `useSessions` 会话快照、`ctx.uiWorkspace.openSession(sessionId)`（选中会话并显示原生 Conversation），以及现有 `ctx.layout.selectPanel(null)`。`uiWorkspace` 和 `sessionController` 按可选服务探测，不假定所有组合都挂载。

本仓库 `openspec/specs/` 尚无已归档能力；本 change 以新增能力承载增量，不与既有未归档 change 的 Requirement 混写。跨 change 冲突见 D6。

## Goals / Non-Goals

**Goals:**

- 完整移除工作台页内协作抽屉及其镜像、快捷指令、样式、词典、状态和测试依赖。
- 所有现有 AI 动作统一走一个会话选择弹窗；用户可明确选择已有会话或新建会话，确认后才投递。
- 会话创建、状态读取、投递与等待都使用 DSH 公开的 `ctx.sessionController` API，提示词真实进入目标会话。
- 提示词受理后等待所选会话完成（最长 120 秒），返回最终助手文本；等待期间在媒体提示词或游戏输入/预览区覆盖灰色 loading 遮罩，并在遮罩中提供打开目标会话的按钮；小说流水线以阶段卡片的等待态与「查看对话」入口呈现。媒体结果回填到对应输入，小说阶段产物由 Host 校验后推进账本，游戏动作完成后刷新项目与预览。
- 媒体润色的关联图片先落盘为本地文件，再以绝对路径写入提示词。
- 媒体 AI 润色提示词末尾追加只输出润色提示词的约束；小说流水线阶段指令与游戏动作不追加。
- AI 等待、媒体生成、游戏构建/导出/新建与小说保存等操作互斥，会发起同类操作的主按钮原生禁用、置灰且不可点击。
- 等待完成后留在工作台，并通过 `uiWorkspace.openSession` 提供查看对话入口。
- 失败、取消、重试不产生伪造成功或重复会话；不误伤返回对话与交接状态。

**Non-Goals:**

- 不实现新的聊天面板、镜像投影或抽屉替代品。
- 不把图片作为 DSH 会话的图片内容块上传；本次只写文本路径。
- 不改变媒体生成、游戏构建、小说保存/草稿机制或模型配置；只把 AI 最终文本写回媒体提示词、刷新游戏视图，小说另走专用流水线契约。
- 不提供无限等待或自动取消 Agent 的选项；等待上限为 120 秒，不调用 `sessionController.cancel`。
- 不为游戏动作新增结果文本框；游戏动作完成后刷新项目与预览。
- 不迁移抽屉的快捷指令，不修改 `llm_models` / `llm_generate` 的保留状态。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`。

## Decisions

### D1：删除抽屉及其镜像，不保留隐藏实现

- 删除 `src/client/features/agent/AgentDrawer.tsx`、`src/client/features/agent/mirror.ts`，并移除 `ConsoleShell` / `index.tsx` 中的抽屉状态、`MirrorSource`、`sendToSession`、会话 retain 订阅与 `AgentDrawer` 渲染。
- 删除抽屉专属 CSS（`.mc-drawer*`、`.mc-mirror*`、抽屉遮罩等）、双语文案（`agentDrawer*`、`agentMirror*`、抽屉快捷指令等）及依赖它们的测试；仍被其他组件使用的键（例如通用发送失败文案）按引用保留或替换为新弹窗文案。
- 保留「返回对话」按钮与 `ctx.layout.selectPanel(null)`。保留会话快照读取，因为新的选择弹窗仍需要会话列表。
- 不保留 `AgentDrawer` 的隐藏/开关模式。替代方案「仅隐藏入口」会留下镜像订阅、样式和状态死代码，不符合用户要求，故不采用。

### D2：所有 AI 入口共用一个会话选择弹窗

- 在 `ConsoleShell` 增加统一的 AI 动作意图与分发函数，替换各功能的 `onAskAgent` / `onDispatchAgent`。意图至少区分来源、待发送文本与图片附件；媒体润色额外携带原提示词和 `image` / `video` 类型。`onAiDispatch(intent)` 返回一个 Promise，最终解析为 `completed`（带最终助手文本和 sessionId）、`incomplete`（超时/需要审批或提问/读不到文本）、`cancelled` 或 `busy`；意图同时携带客户端 `onAdmitted` 回调，供发起组件在提示词受理后取得目标会话标识。发起组件在等待期间禁用自己的发起按钮，并在结果目标区域显示输入 loading 遮罩与对话跳转入口，在 `completed` 后应用结果。
- 新弹窗组件只负责选择目标、展示错误/进行中状态和确认/取消。使用现有 `useDialogFocus` 焦点陷阱；`Escape`、遮罩点击和取消按钮关闭弹窗并中止在途请求，确认发送期间禁止重复确认。会话选择可复用 `JimengSelect` 的组合、搜索和键盘能力，并提供「新建会话」特殊选项。
- 会话列表直接读取 `useSessions` 的当前快照（与 DSH 对话空间同源），不得自建会话缓存或编造 ID；列表为空时仍允许新建会话。弹窗不保存选择结果到 localStorage，不展示聊天内容，也不编辑提示词。
- 未选中任何会话时确认按钮不可用。取消时不创建会话、不抓取/落盘图片、不调用 `sessionController`，并给出「未发送」的轻量提示，保证复合动作（例如游戏创建）的取消有明确反馈。
- 游戏「DeepSeek 创建游戏」在脚手架完成后打开会话弹窗，新建游戏弹窗保持打开，玩法需求输入区在等待期间显示灰色 loading 遮罩与对话跳转入口，发起按钮只禁用不显示 loading；等待结束或取消后再关闭新建弹窗并刷新项目。游戏修复/升级在预览区显示遮罩，详情弹窗保持打开直到结束。其余按钮只是打开同一弹窗。`ConsoleShell` 同一时间只维护一个等待中的 AI 动作，新的发起请求返回 `busy` 并给出提示，避免覆盖前一个目标或结果。

### D3：Host 侧 APIs 与调用顺序

采用四个新的 Host 路由动作，并删除只服务旧抽屉的 `chat_send`：

1. `session_prepare_images`：`{ workspace?, images: [{ role, name?, url }] }` → `{ images: [{ role, name?, path }] }`。只允许 `data:image/...`（上传图）与插件自有资产 URL（作品图，按 `ASSET_PATH` 的 `path` 参数映射到 `media.resolveOutputDir()`）；对后者做真实路径包含校验。不抓取任意外部 URL。上传图沿用现有 2 MiB 上限并在 Host 复验；文件内容用 `sniffMime` 验证为图片。
2. `session_create`：`{ workspace? }` → `{ sessionId }`。Host 先尝试 `ctx.workspaceRegistry.resolveByPath(workspace)`；解析到工作区时调用 `ctx.sessionController.create({ workspaceId })` 让新会话归入该工作区，未解析到或解析抛错时继续用 `cwd`（有工作区时）或省略位置参数使用 Host 默认位置。只创建普通会话，不传 `sessionId`，不复用空白会话。
3. `session_prompt`：`{ sessionId, prompt, requestId }` → `{ accepted: true, sessionId, requestId, beforeSeq }`。调用前先用 `ctx.sessionController.state({ sessionId }, request.signal)` 记录当前 cursor 为 `beforeSeq`，再严格调用 `ctx.sessionController.prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] }, request.signal)`；`prompt` 空白时拒绝；`requestId` 由客户端传入，缺失时由 Host 生成 UUID 兜底。`accepted` 仍只表示受理；`beforeSeq` 只用于后续等待时排除受理前的历史助手消息。
4. `session_wait`：`{ sessionId, afterSeq }` → `{ completed: true, text }` 或 `{ completed: false, reason }`。调用 `ctx.sessionController.wait({ sessionId, afterSeq, timeoutMs: 120000, maxMessages: 1 }, request.signal)`；仅当 `reason === 'idle'` 且 `output.records` 中最新的 `assistant/message` 含有非空可见文本时，返回 `completed: true` 与 trim 后的最终文本。`input-required`、`timeout`、空文本均返回 `completed: false`；不调用 `ctx.sessionController.cancel`。`wait` 缺失或读取失败时返回可读错误。最终文本取该消息 `content` 中 `type === 'text'` 块按原顺序拼接，不包含 reasoning/tool 块。

客户端按固定顺序执行：

1. 用户确认后，若意图带图片且尚未准备，先调用 `session_prepare_images`；失败即停在弹窗，不创建会话、不投递。
2. 若用户选「新建会话」且本次意图尚未创建过会话，调用 `session_create`；失败停在弹窗。成功后记下 `sessionId`。
3. 用已获得的图片路径拼出最终文本，调用 `session_prompt`；失败停在弹窗并保留已创建的会话、已落盘的路径和目标选择。
4. `session_prompt` 返回 `accepted` 后即关闭会话选择弹窗，客户端在目标输入区域维持灰色 loading 遮罩；客户端以 `beforeSeq` 调用 `session_wait` 等待 Agent 完成。等待返回 `completed: true` 后显示成功提示、移除遮罩并按模式回填/刷新；返回 `completed: false` 或等待调用失败时移除遮罩，显示含「查看对话」入口的提示，不自动重发、不调用 `cancel`。

拆分四个动作的原因：图片失败必须发生在创建新会话之前；新会话已创建而受理失败时，客户端能可靠保留并复用 `sessionId`；受理与等待分离后，弹窗可在受理成功时关闭，目标输入遮罩可在等待期间显示，同时保留受理前的弹窗重试语义。等待阶段不再携带图片或会话创建状态，只需 `sessionId` 与 `beforeSeq`。取消或中止在受理前通过 `AbortController` 传到 `session_prompt` 的 `request.signal`；受理后的等待中止只停止请求，不取消 Agent。受理前失败重试在同一意图、同一目标、同一文本下复用已创建的会话、已落盘的路径和 `requestId`，不重复入队；等待未完成不会自动重发。目标或文本改变、弹窗关闭或成功/未完成后重新发起则属于新的意图。

服务缺失时，`ctx.sessionController` 或其 `create` / `state` / `prompt` / `wait` 方法不存在会返回明确错误（不静默回退到 `agents.followup`，因为本流程要求经由会话控制器并保证会话可见）。`session_create` 若解析到 DSH 工作区会绑定工作区；只提供未注册的 `cwd` 时该会话仍会作为普通会话出现（可能位于 DSH 的未分组区域），不伪造工作区成员关系。

### D4：关联图片落盘与提示词合成

- 图片目录：传入了当前工作区时使用 `<workspace>/.mycreator/attachments/`；没有工作区时使用插件 state 目录下的 `attachments/`。目录不存在则创建。文件名由 Host 生成（角色前缀 + 随机 ID + 校验得到的扩展名），不接受客户端提供的目标文件名；不覆盖已有文件。
- 角色顺序固定为参考图（`refs` 顺序）→ 首帧 → 末帧；参考图、首帧、末帧的文件名带对应角色前缀，使提示词中只看路径也能区分。每个草稿图片都生成一个文件。
- 媒体润色且存在图片时，客户端在拿到路径后生成：
  ```text
  关联图片：<路径1>,<路径2>，基于 “<原提示词>” 提示词优化
  ```
  路径之间用半角逗号分隔、不加空格，原提示词使用中文引号。与用户给出的格式保持一致。没有图片时沿用现有 `polishAskImage` / `polishAskVideo` 指令加提示词文本，不生成空的「关联图片：」行。
- 媒体润色无论是否带图，都在完整文本末尾追加本地化的输出约束 `polishOutputOnly`：中文为「最后只需要给出润色提示词，不需要其他信息。」，英文界面使用等义英文。约束由 `AiDispatchIntent.finalInstruction` 传入，`composeAiDispatchPrompt` 在图片分支或无图分支之后统一追加；小说流水线阶段指令与游戏 AI 动作不设置该字段。
- 路径在弹窗确认后的准备阶段生成；图片准备成功但会话创建或投递失败时保留这些文件，重试复用同一批路径。图片文件不会自动清理，因为会话可能按路径回看；删除由用户或后续独立清理功能负责。
- 失败路径：URL 不受支持、内容不是图片、路径穿越、目录无权限、写入失败、超出上传上限都会阻止会话创建/投递并把原因显示在弹窗中。

### D5：等待完成、输入 loading 遮罩、成功提示与查看对话

- `ConsoleShell` 为一次 AI 发起动作保存一个 Promise 结果（`completed` / `incomplete` / `cancelled` / `busy`）和唯一的等待状态。`onAiDispatch` 打开会话选择弹窗；意图的 `onAdmitted` 回调在提示词受理后把目标 `sessionId`、`requestId` 和会话标题/标识交给发起组件。组件消费该 Promise，并在结果目标区域显示灰色 loading 遮罩；`ConsoleShell` 同时把 `handleOpenConversation` 传给各工作台，供遮罩中的「打开 DeepSeek 对话」和完成/未完成提示复用。会话选择弹窗在提示词受理后关闭；`session_wait` 期间发起按钮只保留禁用态，不显示 loading，其他发起请求被拒绝为 `busy` 并提示正在等待。
- `AiWaitVeil` 作为共享 UI 组件渲染灰色遮罩、spinner、等待文案和目标会话跳转按钮；媒体覆盖提示词 textarea，游戏创建覆盖玩法需求 textarea，游戏修复/升级覆盖主预览区，详情升级覆盖详情预览区。遮罩出现时目标文本框只读；遮罩本身接收指针事件，跳转按钮保持可点击。等待未完成或取消后移除遮罩。
- 同一时间只允许一个 AI 等待；这样不会覆盖前一个目标、图片路径或 `requestId`。受理前的图片准备、会话创建或提示词受理失败仍留在弹窗，允许取消或重试；Promise 未结束前发起按钮保持禁用并保留目标输入遮罩。
- 等待完成并取得文本后，`ConsoleShell` 显示带目标会话标题/标识和「查看对话」的持久成功提示；等待未完成（超时、`input-required`、读取失败或空文本）时不显示成功提示，改为显示带「查看对话」入口的持久提示。前置错误仍留在弹窗内。
- 点击「查看对话」或遮罩中的「打开 DeepSeek 对话」时，由客户端插件调用 `ctx.get('uiWorkspace')?.openSession(sessionId)`；该 API 内部负责选中会话并显示原生 Conversation。客户端插件通过 bridge 把它暴露给 `ConsoleShell`，并由 `ConsoleShell` 传给各工作台。如果 `uiWorkspace` 不可用，则回退到现有 `layout.selectPanel(null)` 并明确提示目标会话标识和要求手动选择，不声称已定位会话。
- 保留现有交接约定：`mycreator_open` / `mycreator_close` 的返回字段与 heartbeat 形状不变。`ConsoleShell` 保留 `handoffSessionId`（从 handoff 初始化；提示词受理成功即更新为实际会话），移除旧抽屉的「加载后自动选第一个会话」逻辑；「返回对话」仍调用 `layout.selectPanel(null)`。不改变交接快照的其他字段。
- 结果应用：媒体润色按发起时的 `kind` 覆盖该模式提示词，保留参考图/首尾帧/模型/比例等草稿字段；小说流水线不将助手文本写回编辑器，Host 只校验 run 目录阶段产物并推进阶段账本，切换章节或工作区不影响已落盘账本并可重开恢复；游戏在完成后重新扫描动作针对的项目并加载预览，若工作区或项目已切换则不覆盖当前视图并提示，游戏动作不新增文本框。等待未完成时不回填或刷新。若用户在等待期间离开发起模式或关闭工作台，结果不会写入其它模式，只保留在目标会话的助手回复中。
- `uiWorkspace` 缺失只影响查看对话跳转，不影响已经完成的等待结果；不得为此回滚会话或重复发送。

### D6：清理边界与进行中 change 的协调

- 删除旧的 `chat_send` 路由、其 `agents.followup` 回退和相关测试；保留 `llm_models` / `llm_generate` 的 Host 路由与测试，它们不属于本 change 的控制台交互。
- 更新 `MyCreatorPlugin/README.md`、生成的游戏/小说项目模板文案（其中仍写着「唤起 DeepSeek 协作抽屉续写」），以及 `i18n.ts` 中抽屉专属键。不修改 `config` schema 或 `stateDir` 含义。
- `integrate-mycreator-plugin`、`polish-mycreator-workbench-runtime` 与 `polish-mycreator-ui-theme-channels` 中曾有条款要求保留抽屉/智能体控制台；这些 Requirement、相关场景与已勾选的抽屉任务描述已按 tasks 4.1 修订，`mycreator-chat-handoff` 只剩返回对话与交接条款。

### D7：bundle、工具、服务与生命周期边界

- **插件与 bundle 形态**：仍是 `MyCreatorPlugin` 的 Host + Client 双入口，无新依赖，`engines.dsh` 与 peerDependencies 不因本 change 改变。实施后重新生成 `lib/index.js`、`lib/client.js` 并运行 `check:bundle`。
- **服务边界**：创建、状态读取、投递与等待只通过 Host `ctx.sessionController`；查看对话通过 Client `ctx.uiWorkspace`；会话列表来自现有 `useSessions` 快照；没有新增 DeepSeek HTTP 客户端、密钥或外部网络请求。
- **工具面**：不新增/删除 `mycreator_*` Host 工具；`mycreator_open` / `mycreator_close` 的输出字段保持兼容。提示词受理成功后更新 heartbeat 中的目标会话，使既有返回字段仍可报告会话标识。
- **长任务与取消**：等待由 `session_wait` 在有界 HTTP 请求中调用 `ctx.sessionController.wait`，上限 120 秒，不新增 `ctx.jobs` 长任务；受理前取消把请求取消信号传入 `ctx.sessionController.prompt`，受理后中止等待只停止等待，不调用 `cancel` 取消 Agent。媒体生成仍是既有的独立任务流程，未被本 change 改变。
- **配置项**：不新增配置项；附件目录由当前工作区或 `stateDir` 派生，不写入渠道配置，也不影响密钥存储与连接验证。

### D8：嵌套模态的键盘与焦点归属

- 游戏新建弹窗和游戏详情弹窗在会话选择及等待期间保持打开，形成嵌套模态。`useDialogFocus` 必须按打开顺序只让最上层弹窗处理 Escape 与 Tab 焦点循环，否则背景弹窗会先截获按键，顶层的关闭、焦点陷阱和键盘可达性都会失效。
- 实现为模块级的打开栈：打开时压栈，只有栈顶处理键盘，卸载时出栈，并继续把焦点还给触发元素。背景弹窗保留节点和状态，等顶层关闭后恢复交互。
- 该修复同样覆盖设置弹窗、目录选择器与游戏详情等现有嵌套场景；不能用 `z-index` 或视觉遮挡代替键盘归属判定。

### D9：生成、构建与 AI 动作互斥禁用

- 媒体 AI 等待时，「立即生成」、作品卡片上的继续提交/重试和 AI 发起按钮使用原生 `disabled` 置灰并不可点击；媒体生成请求进行时，「DeepSeek 润色」同样原生禁用。键盘 `Ctrl/Cmd+Enter` 与提交函数也拒绝并发调用，避免只禁用按钮却仍从快捷入口入队。
- 游戏 AI 创建/修复/升级等待期间，新建项目、构建、导出 HTML/ZIP、详情弹窗内对应按钮以及详情关闭按钮与遮罩关闭不可用，详情保持打开；游戏构建/导出期间，AI 入口原生禁用。小说流水线运行中（queued/running）、等待作者裁决、投影待修复或保存期间，输入卡提交按钮原生禁用；未要求把小说保存本身加入 AI 等待锁，以免阻止用户在等待前保存已有修改。
- 操作锁只约束会发起生成、构建、导出、保存或另一个 AI 动作的入口；模式、章节、项目切换与「打开 DeepSeek 对话」等导航入口保持可用，并继续遵守目标保护。按钮置灰以原生 `:disabled` 样式为准，`aria-disabled` 只作补充且不得覆盖原生禁用样式。

## Risks / Trade-offs

- **旧 change 抽屉 Requirement** → 已按 D6 修订本条 change 涉及的三组 change；归档前仍需复核主 specs 不出现矛盾。
- **新会话没有归入已注册工作区**：仅用未注册 `cwd` 创建时会出现在 DSH 的未分组区域。缓解：优先经 `workspaceRegistry.resolveByPath` 使用 `workspaceId`；不伪造工作区归属。
- **「查看对话」服务在不同组合可能缺失** → 已保留能力探测和显式降级，成功率不依赖强制跳转。
- **图片落盘失败或路径过大** → 先准备图片再创建/投递，失败前置；只接受上传 data URL 与插件自有资产 URL，不发起任意外部抓取。上传图在客户端已有 2 MiB 上限，Host 复验。
- **等待覆盖会话的整个队列** → `wait` 等待会话空闲，可能包含目标会话已有任务；审批/提问会返回 `input-required`。缓解：等待上界 120 秒，只读取受理边界后的最新助手消息，不完整时提示去对话查看，不取消 Agent、不自动重发。
- **助手回复格式不可控** → 回填使用最后一条助手消息的可见文本，不剥离 Markdown 或解释文字。用户可以在提示词/编辑器中继续修改；若后续需要严格模板，应另行约定提示词或后处理。
- **响应丢失或重复确认** → 受理前的失败重试复用已创建会话、已落盘路径和 `requestId`，利用 Host 去重；等待超时/不完整不会自动重发。受理后重新发起仍可能产生第二条消息——这是用户重新发起动作的语义。
- **等待期间切换上下文** → 媒体/游戏按发起时目标记录上下文，完成时校验后才写回；小说流水线产物落盘于 run 目录，切换章节/工作区后可重新进入恢复，不覆盖其它目标。
- **等待期间离开发起模式或点击遮罩内的对话入口** → 发起组件会卸载，结果不会自动写回其它模式；等待请求中止但 Agent 不取消，完整回复仍保留在目标会话，可通过「查看对话」读取。若后续需要跨模式继续编辑结果，需要把回填目标提升到工作台共享状态。
- **同一时间只允许一个等待** → 防止全局 `requestId`、目标会话和成功提示彼此覆盖；并发发起会收到忙碌提示。后续如需并行，需要把分发状态与结果提示改为按请求分隔。
- **附件持续累积** → 为保持会话可按路径回看，不自动删除；后续若需清理应单独设计，避免删除正在被会话引用的文件。
- **抽屉内快捷指令随抽屉下线** → 这是明确范围；素材来源入口、游戏按钮仍保留其各自提示词，小说输入卡保留写作要求草稿，但先前只存在于抽屉的快捷指令不会出现。

## Migration Plan

1. 先按 D6 修订相关进行中 change 的抽屉条款，或在归档说明中记录替换关系；确认本 change 的 `openspec validate --strict` 通过。
2. 实施 Host 侧：新增图片落盘辅助与四个路由动作（准备图片、创建、受理、等待），移除 `chat_send`；补齐 Host 契约测试，覆盖服务缺失、图片路径校验、创建/受理/等待顺序、`beforeSeq` 与最终文本提取、等待超时/需要输入和重试复用。
3. 实施 Client 侧：新增会话选择弹窗、Promise 式分发结果、输入 loading 遮罩与目标会话跳转、结果回填/游戏刷新与成功/未完成提示，删除 `AgentDrawer`、`mirror`、抽屉样式/词典；为嵌套模态补充顶层键盘归属；改造 `MediaStudio`、`GameWorkbench`、`NovelWorkbench` 与 `ConsoleShell` 的回调；补齐 Client 契约测试。
4. 运行 `npm --prefix MyCreatorPlugin run build` 与 `npm --prefix MyCreatorPlugin run verify`；按 AGENTS 4.1 更新 `MyCreatorPlugin` 版本、lockfile 和发布文档版本引用（Star500Plugin 无改动不 bump）。
5. 在真实 DSH Desktop 手工验收：媒体润色（无图/上传图/作品图/无工作区）的输入遮罩、等待中跳转目标会话与提示词回填、小说阶段卡片等待态与产物校验、游戏创建/修复/升级后的项目刷新、选择已有会话与新建会话、等待超时/需要输入提示、查看对话跳转、受理失败重试与取消；记录证据后再归档。
6. 回滚策略：回退本 change 的提交即可恢复旧抽屉与 `chat_send`；已写入的会话历史与 `.mycreator/attachments/*` 文件不回滚，作为用户操作产生的持久数据保留。无 localStorage/schema 迁移。
