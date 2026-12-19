# Proposal

## Why

MyCreator 工作台的 AI 动作目前都先打开页内的「DeepSeek 协作」抽屉，再由抽屉选择会话、渲染只读对话镜像并发送消息。这条路径与 DSH 原生对话空间重复：用户在工作台看到的是次级镜像，真正要继续的对话却在原生对话里；抽屉还带来一套会话 retain 订阅、快捷指令、样式和状态逻辑。与此同时，「AI 润色」只发送提示词文本，草稿里的参考图、首帧和末帧没有进入会话上下文，DeepSeek 实际看不到这些图片。

用户希望删除页内协作抽屉，将 AI 润色以及其他 AI 入口统一改为「先选择已有会话或新建会话，再投递到该会话」，发送后仍在工作台，并通过一个入口跳回 DSH 原生对话空间继续查看。图片应作为真实文件路径进入提示词，而不是以浏览器 data URL 或只读镜像存在。

进一步地，当前「DeepSeek 润色」等动作只等到提示词被受理，用户仍需切到对话查看模型回复。用户希望从发起动作到得到回答形成一次完整的等待：在等待目标输入区显示灰色 loading 遮罩，遮罩旁提供跳到所选 DeepSeek 会话的按钮，所选会话完成后把最终助手文本写回当前媒体提示词，小说流水线由此校验阶段产物并推进账本；游戏动作完成后刷新项目与预览。`ctx.sessionController.prompt` 本身只确认受理，因此等待必须通过 `ctx.sessionController.wait` 完成。

## What Changes

- **移除页内协作抽屉（BREAKING）**：删除顶栏「DeepSeek 协作」入口、`AgentDrawer`、只读对话镜像、会话 retain 订阅、抽屉专属快捷指令，以及抽屉的样式、词典、状态和测试；保留「返回对话」与现有交接快照。抽屉内快捷指令不迁移、直接下线。
- **所有 AI 入口统一选择会话**：媒体提示词的 AI 润色（当前按钮文案「DeepSeek 润色」）、游戏「DeepSeek 创建游戏」「让 DeepSeek 修复」「让 DeepSeek 升级」、小说输入卡提交任一写作动作在启动前都打开同一个会话选择弹窗。弹窗列出当前 DSH 对话会话，并提供「新建会话」；确认前不发送、不创建会话。
- **经 `ctx.sessionController.prompt` 投递**：Host 使用 `ctx.sessionController.prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, signal)` 投递，使用调用方提供的 `AbortSignal`。选择已有会话时直接投递到该 `sessionId`；选择新建时先由 Host 调用 `ctx.sessionController.create` 创建普通会话，再投递并返回实际 `sessionId`，使新对话出现在 DSH 的对话空间。
- **等待模型回复并回填结果**：提示词受理后由 Host 调用 `ctx.sessionController.wait`，以 120 秒为上限等待目标会话空闲，并返回最后一条已提交 `assistant/message` 的可见文本。会话选择弹窗在提示词受理后关闭；等待期间 AI 发起按钮保持禁用但不显示 loading，媒体提示词、游戏创建玩法需求或游戏修复/升级预览区覆盖灰色 loading 遮罩（小说流水线以阶段卡片等待态呈现），遮罩中提供打开所选 DeepSeek 会话的按钮。完成后媒体润色文本覆盖当前媒体提示词，小说流水线的阶段产物由 Host 校验并推进账本，游戏动作刷新项目与预览。等待需要审批/提问或超时时只停止等待并提示去对话查看，不取消 Agent、不自动重发。
- **操作互斥与润色输出约束**：AI 等待、媒体生成、游戏构建/导出/新建与小说保存等操作进行时，会发起另一项生成、构建、导出或 AI 动作的入口必须原生禁用、置灰且不可点击，媒体 AI 等待时「立即生成」等按钮必须禁用，媒体生成时 AI 润色入口必须禁用；按钮处理函数与键盘快捷入口同步拒绝并发调用。媒体 AI 润色的投递文本末尾追加「最后只需要给出润色提示词，不需要其他信息。」（英文界面使用等义英文），带图与无图都生效，小说流水线阶段指令与游戏动作不追加。
- **图片以本地引用路径进入润色提示词**：媒体 AI 润色时，把草稿中关联的参考图、首帧和末帧统一由 Host 落盘到当前工作区 `.mycreator/attachments/`；没有当前工作区时回退到插件 state 目录。发给会话的文本包含所有图片的绝对路径，按 `关联图片：<路径1>,<路径2>，基于 “<原提示词>” 提示词优化` 的形式组织（可保留模式对应的润色指令）。任一图片无法落盘时阻止发送并返回原因。
- **等待完成后的工作台与查看对话**：等待完成后不自动跳转，显示带「查看对话」入口的成功提示。点击后通过客户端 `ctx.uiWorkspace.openSession(sessionId)` 打开并选中目标会话；服务不可用时显示可读降级信息并按能力回退到返回对话。提示词受理前的失败保留弹窗、目标选择、已创建会话和提示文本以便重试；受理后等待未完成不重发、不取消 Agent，并提示到对话查看。
- **入口、文档、测试与发布物同步**：清理依赖抽屉的 i18n、样式、README、项目模板文案和契约测试；增加会话选择、已有会话/新建会话投递、图片路径、查看对话、失败与取消的自动化覆盖。按 AGENTS 4.1 更新 `MyCreatorPlugin` 的版本、lockfile 和相关发布说明，Star500Plugin 无变更不 bump。

## Capabilities

### New Capabilities

- `mycreator-ai-session-dispatch`：MyCreator 工作台内所有 AI 动作的会话选择、经 `ctx.sessionController.prompt` 的提示词投递、`ctx.sessionController.wait` 的有界等待与结果回填、图片路径引用、完成后查看对话，以及页内协作抽屉的完整下线。

### Modified Capabilities

- 无。`openspec/specs/` 当前为空；本 change 以新能力承载增量，不改写进行中 change 的 Requirement 文本。

### 与进行中 change 的协调

以下未归档 change 的 Requirement 直接要求保留本 change 要删除的协作抽屉 / 智能体控制台：

- `integrate-mycreator-plugin` 的 `mycreator-workbench-ui`：`主区全部为工作台与对话抽屉诚实边界`、`Agent 单模式智能体控制台与冷 Session 发送`，以及 `即梦 AI 风格界面与自定义悬浮下拉组件` 等条目中的「协作抽屉」字样。
- `polish-mycreator-workbench-runtime` 的 `mycreator-chat-handoff`：`对话镜像的数据来源`、`对话展示与 DSH 观感一致`、`抽屉发送与失败处理`、`诚实降级路径`；`mycreator-visual-system` 中抽屉层级、抽屉关闭焦点与抽屉文案条款；`mycreator-project-workbench` 中「交给 DeepSeek 协作」的表述。
- `polish-mycreator-ui-theme-channels` 的 `mycreator-theme-appearance`：将「协作抽屉文本框」列为输入样式的场景。

归档本 change 前必须先修订或替换这些条款，并同步 `polish-mycreator-workbench-runtime` 的已完成抽屉任务/验收项，避免主 specs 同时保留「必须有抽屉」与「必须无抽屉」两种契约。

## Non-Goals（明确不做）

- 不在工作台内新增任何形式的对话面板、只读镜像、迷你聊天或替代抽屉。
- 不恢复或迁移抽屉里的快捷协作指令；这些指令随抽屉一并移除。
- 不删除或改变「返回对话」、`mycreator_open` / `mycreator_close` 的模式与工作区交接语义。
- 不改变媒体生成、游戏构建、小说保存/草稿机制和模型配置；本 change 只将 AI 最终文本写回媒体提示词并刷新游戏视图（小说走升级后的流水线契约）。
- 不提供无限等待或自动取消 Agent 回合的开关；等待上限固定为 120 秒，超时后由用户到对话中继续处理。
- 不为游戏动作新增结果文本框；游戏动作完成后只刷新项目和预览。
- 不把参考图作为对话图片内容块发送；本 change 只按用户要求把本地引用路径写入提示词文本。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有样例或 Star500Plugin；不在用户批准前写插件业务实现源码。

## Impact

- **Client**：`MyCreatorPlugin/src/client/app/ConsoleShell.tsx`、`src/client/index.tsx`、`src/client/features/media/MediaStudio.tsx`、`src/client/features/game/GameWorkbench.tsx`、`src/client/features/narrative/NovelWorkbench.tsx`、`src/client/domain/ai-dispatch.ts`、`src/client/i18n.ts`、`src/client/styles/style.css`、`src/client/ui/useDialogFocus.ts` 与新增的会话选择弹窗组件；删除 `src/client/features/agent/AgentDrawer.tsx`、`src/client/features/agent/mirror.ts`。
- **Host**：`src/host/routes/api.ts` 新增 `session_prepare_images` / `session_create` / `session_prompt` / `session_wait` 动作，移除 `chat_send`；新增会话投递与附件落盘辅助模块；`src/host/workspace/projects.ts` 中提及「DeepSeek 协作抽屉」的项目模板文案；`src/host/index.ts` 仅做必要装配。依赖 DSH 已公开的 `ctx.sessionController.create` / `prompt` / `state` / `wait`、`ctx.workspaceRegistry.resolveByPath`（若当前组合存在），不新增自造 DSH API。
- **测试**：`MyCreatorPlugin/test/client-contract.test.mjs` 与 `test/host-contract.test.mjs` 删除抽屉/镜像相关断言，新增会话选择弹窗、已有/新建会话投递、图片路径、等待与结果回填、输入 loading 遮罩与遮罩内目标会话跳转、操作互斥禁用、润色输出约束、超时/需要输入、完成后的查看对话以及失败重试与取消场景。
- **文档与发布**：`MyCreatorPlugin/README.md`、中英文词典、`MyCreatorPlugin/package.json`、`package-lock.json` 及 `docs/dsh-market-submission.md` 中涉及该插件版本/发布内容的引用。构建产物 `lib/index.js`、`lib/client.js` 需重新生成。
- **依赖与兼容**：不新增运行时依赖。需要 DSH 的 `sessionController` 服务（Web/Desktop 组合已挂载）；`ctx.uiWorkspace` 仅用于「查看对话」跳转，缺失时按能力降级。
