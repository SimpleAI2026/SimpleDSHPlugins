# Spec Delta

## Purpose

规定 MyCreator 工作台内 AI 动作的会话选择与投递、等待完成与结果回填、图片引用路径、完成后的查看对话入口，并规定页内协作抽屉及其镜像、快捷指令和样式下线的行为。

## ADDED Requirements

### Requirement: 页内协作抽屉下线

MyCreator 工作台 MUST NOT 渲染「DeepSeek 协作」入口、页内协作抽屉、只读对话镜像或抽屉专属快捷指令；它们的组件、样式、双语词典键、镜像订阅与相关状态 MUST 一并移除。工作台 MUST 保留「返回对话」入口及通过 `ctx.layout.selectPanel(null)` 返回原生对话的行为。

#### Scenario: 工作台不再出现协作抽屉

- **WHEN** 用户进入图片、视频、游戏或小说中的任一工作台模式
- **THEN** 页面不存在「DeepSeek 协作」按钮、抽屉、遮罩、镜像节点或抽屉专属快捷指令，无法在工作台打开页内对话，打包样式中不存在抽屉专属样式

#### Scenario: 返回对话仍可退出工作台

- **WHEN** 用户点击工作台顶栏的「返回对话」
- **THEN** 插件通过 `ctx.layout.selectPanel(null)` 切回原生对话主区

### Requirement: 所有 AI 动作先选会话

工作台的媒体提示词润色、游戏 AI 创建/修复/升级、小说 AI 续写/审校等 AI 动作 MUST 在发送前打开会话选择弹窗。弹窗确认前 MUST NOT 创建会话或调用 `ctx.sessionController.prompt`；各入口原有提示词 MUST 作为待发送内容保留，不得因移除抽屉而丢失。

#### Scenario: 媒体提示词润色先打开弹窗

- **WHEN** 用户在图片或视频提示词非空时点击「DeepSeek 润色」
- **THEN** 打开会话选择弹窗，尚未创建会话，也未发送提示词

#### Scenario: 游戏和小说入口复用同一弹窗

- **WHEN** 用户点击游戏的「DeepSeek 创建游戏」「让 DeepSeek 修复」「让 DeepSeek 升级」或小说的「让 DeepSeek 续写/审校」
- **THEN** 打开同一个会话选择弹窗并携带对应功能的提示词，不直接发送，也不打开任何页内抽屉

### Requirement: 会话选择弹窗内容与取消

弹窗 MUST 列出当前 DSH 对话空间中可投递的会话，至少显示会话标题或标识，并提供「新建会话」选项；会话 ID MUST 来自 DSH 会话数据，不得编造。用户 MUST 显式选择已有会话或新建会话后才能确认；取消、Escape 或关闭遮罩 MUST 关闭弹窗且不创建会话、不发送消息。

#### Scenario: 列出已有会话和新建入口

- **WHEN** 用户打开会话选择弹窗且 DSH 至少有一个已有会话
- **THEN** 弹窗列出这些会话及「新建会话」选项，确认按钮在用户做出选择前不可用

#### Scenario: 取消不产生副作用

- **WHEN** 用户在弹窗中按 Escape、点击遮罩或点击取消
- **THEN** 弹窗关闭，不创建新会话、不发送提示词；前置步骤已完成的本地成果按「复合动作取消保留已完成成果」处理

#### Scenario: 会话列表为空时仍可新建

- **WHEN** 当前没有可选的已有会话
- **THEN** 弹窗明确说明没有已有会话，同时仍允许选择「新建会话」

### Requirement: 会话创建与投递

确认选择后，已有会话 MUST 使用所选 `sessionId` 投递；新建会话 MUST 先通过 `ctx.sessionController.create` 创建普通 DSH 会话，再以返回的实际 `sessionId` 投递。投递 MUST 调用 `ctx.sessionController.prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, signal)` 并传播取消信号。新会话 MUST 使用当前工作区（可解析时绑定工作区），没有工作区时使用 Host 默认位置，并出现在 DSH 对话空间。

`sessionController.prompt` 返回的 `{ accepted: true }` 只表示受理；完成等待与助手文本读取 MUST 按下述等待要求执行。

#### Scenario: 投递到已有会话

- **WHEN** 用户选择已有会话并确认
- **THEN** Host 调用 `ctx.sessionController.prompt`，请求包含该会话的 `sessionId`、新请求标识、`mode: 'queue'`、文本内容和调用方信号，目标会话的 DSH 对话空间收到该提示词

#### Scenario: 新建会话后投递

- **WHEN** 用户选择「新建会话」并确认
- **THEN** Host 先调用 `ctx.sessionController.create` 创建普通会话，再用返回的 `sessionId` 调用 `ctx.sessionController.prompt`，新会话随后出现在 DSH 对话列表并可被打开

### Requirement: 等待会话完成并取得最终助手文本

提示词被 `ctx.sessionController.prompt` 受理后，Host MUST 在受理前记录会话序列边界，并调用 `ctx.sessionController.wait({ sessionId, timeoutMs: 120000, afterSeq, maxMessages: 1 }, signal)` 等待目标会话空闲；从该边界之后读取最后一条已提交 `assistant/message` 的可见文本作为结果。等待 MUST NOT 把 `input-required`、`timeout`、空文本或读取失败当作完成，MUST NOT 调用 `ctx.sessionController.cancel` 取消 Agent 回合，MUST NOT 自动重发已受理的提示词。等待未完成时，客户端 MUST 停止 loading，显示目标会话标识和「查看对话」入口；Agent 继续运行。

#### Scenario: 会话完成后返回最终助手文本

- **WHEN** 提示词受理后目标会话进入空闲，且受理边界之后存在已提交的助手消息
- **THEN** Host 返回最后一条助手消息的可见文本，发起按钮停止 loading 并回填对应结果

#### Scenario: 等待超时或需要审批/提问

- **WHEN** 等待达到 120 秒上限，或等待结果为 `input-required`
- **THEN** Host 报告未完成而不是成功，不取消 Agent、不自动重发，界面显示去对话查看的提示

#### Scenario: 等待服务或读取失败

- **WHEN** `sessionController.wait` 不存在或读取失败
- **THEN** Host 返回可读错误，界面不得编造回复、不得显示成功提示

### Requirement: 发起按钮 loading 与会话弹窗关闭时机

AI 动作被触发后，原发起按钮 MUST 进入禁用并显示 loading，直到这次动作最终成功、等待未完成或用户取消；图片准备、会话创建或提示词受理失败时 MUST 保持弹窗和 loading 状态并允许重试，而不是提前恢复按钮。会话选择弹窗 MUST 在提示词受理后关闭。游戏新建流程 MUST 保持新建弹窗和原「DeepSeek 创建游戏」按钮可见并显示 loading，直到这次 AI 等待结束；从游戏详情发起的升级也 MUST 保持原按钮 loading。同一时间 MUST 只允许一个 AI 等待，等待期间发起另一个 AI 动作 MUST 被拒绝并给出正在等待的可读提示。

#### Scenario: 受理后关闭弹窗并在原按钮显示 loading

- **WHEN** 用户确认会话选择且提示词被受理
- **THEN** 会话选择弹窗关闭，原发起按钮保持禁用和 loading，直到目标会话完成或等待结束

#### Scenario: 受理前失败仍留在弹窗

- **WHEN** 图片准备、会话创建或提示词受理失败
- **THEN** 会话选择弹窗保持打开并显示原因和重试入口，原按钮保持 loading

#### Scenario: 游戏新建期间保持发起按钮可见

- **WHEN** 游戏脚手架创建成功并确认会话后开始等待 AI
- **THEN** 新建游戏弹窗保持打开，原「DeepSeek 创建游戏」按钮显示 loading，直到等待完成或取消

### Requirement: AI 结果回填与工作台刷新

等待完成后，不同发起动作 MUST 按以下方式消费最终助手文本：媒体 AI 润色 MUST 用文本覆盖发起时的该模式提示词输入框，保留该草稿的参考图、首尾帧、模型、比例等其它字段；小说续写/审校 MUST 把文本插入发起时当前章节编辑器的光标位置，保留原正文并标记未保存，若发起时没有可用的编辑器光标则插入章节末尾，若章节或工作区已切换则 MUST NOT 写入其它章节并给出提示；游戏 AI 创建/修复/升级 MUST 重新扫描并加载该次动作所针对的项目与当前预览，MUST NOT 新增结果文本框或把助手文本写入玩法需求；若用户已切换到其它工作区或项目则 MUST NOT 覆盖当前视图并给出提示。等待未完成、超时或需要用户处理时 MUST NOT 回填或刷新为完成状态。若用户在等待期间离开发起时的模式或关闭工作台，MUST NOT 把结果写入其它模式；结果以助手回复形式保留在目标会话中。

#### Scenario: 媒体润色完成后覆盖提示词

- **WHEN** 图片或视频提示词 AI 润色等待完成并返回最终文本
- **THEN** 发起时对应模式的提示词输入框内容变为该文本，参考图等其它草稿字段保持不变

#### Scenario: 小说结果插入当前章节光标处

- **WHEN** 用户在小说编辑器光标处发起续写/审校并等待完成，且期间未切换章节或工作区
- **THEN** 最终助手文本插入原光标位置，原有正文保留，编辑器进入未保存状态

#### Scenario: 上下文切换后不写错目标

- **WHEN** 小说等待期间切换了章节或工作区
- **THEN** 结果不写入新章节，界面提示结果未写入

#### Scenario: 游戏完成后刷新项目与预览

- **WHEN** 游戏创建、修复或升级的 AI 等待完成，且仍位于对应工作区和项目
- **THEN** 工作台重新扫描并加载该项目与预览，不显示新文本框

### Requirement: 媒体润色的图片落盘

媒体 AI 润色在发送前 MUST 将当前草稿关联的全部图片（参考图、首帧、末帧）落盘为本地文件。存在当前工作区时 MUST 保存到其 `.mycreator/attachments/` 目录，没有工作区时 MUST 回退到插件 state 目录。任一图片无法落盘时 MUST 阻止创建新会话和投递，并返回可读原因；MUST NOT 用 data URL 或其他占位内容替代。

#### Scenario: 上传参考图与本地作品图均落盘

- **WHEN** 图片草稿包含一张浏览器上传的图片和一张作品库图片，用户发起润色
- **THEN** 两张图片都被保存为 `.mycreator/attachments/` 下的本地文件，发送前两张文件均存在且内容可读

#### Scenario: 无当前工作区时使用 state 目录

- **WHEN** 用户在没有已选工作区的条件下发起带图片的润色
- **THEN** 图片被保存到插件 state 目录，且提示词使用其绝对路径

#### Scenario: 图片落盘失败不发送

- **WHEN** 任意关联图片因权限、来源不可读或大小限制无法落盘
- **THEN** 弹窗显示可读失败原因，不创建新会话、不调用 `ctx.sessionController.prompt`

### Requirement: 润色提示词包含图片路径

当草稿存在关联图片时，发给会话的文本 MUST 包含所有图片的绝对路径和原提示词，并按形如 `关联图片：<路径1>,<路径2>，基于 “<原提示词>” 提示词优化` 的文本组织；MUST NOT 以 data URL 代替路径。没有关联图片时 MUST 沿用原有的模式润色指令和提示词文本。

#### Scenario: 多张图片与原提示词写入文本

- **WHEN** 草稿带有两张已落盘图片和提示词「一只猫」
- **THEN** 投递文本包含两张图片的绝对路径，并包含 `基于 “一只猫” 提示词优化`，不包含任何 data URL

#### Scenario: 无图片时保持原润色文本

- **WHEN** 草稿没有关联图片，用户点击润色
- **THEN** 投递文本沿用当前模式原有的润色指令与提示词，不出现空的「关联图片：」条目

### Requirement: 等待完成后的成功提示与查看对话

等待 Agent 完成并返回最终助手文本后，工作台 MUST 保持当前模式，MUST NOT 自动离开；除约定的结果回填或项目刷新外，不改变工作台其它内容。界面 MUST 显示成功提示并提供「查看对话」入口；成功提示 MUST 只在等待完成后出现。点击入口 MUST 通过客户端 `ctx.uiWorkspace.openSession(sessionId)` 打开并选中目标会话的原生对话。该服务不可用时 MUST 显示可读说明或能力允许的返回对话行为，MUST NOT 伪造已打开对话。等待未完成时 MUST NOT 显示成功提示，应显示含目标会话与「查看对话」入口的可读提示。

#### Scenario: 等待完成并可查看目标会话

- **WHEN** 提示词等待成功并完成结果回填或项目刷新
- **THEN** 工作台仍在当前模式并显示成功提示，「查看对话」入口以目标 `sessionId` 调用 `ctx.uiWorkspace.openSession` 后打开原生对话并选中该会话

#### Scenario: 查看对话服务不可用

- **WHEN** 等待完成后客户端没有可用的 `uiWorkspace.openSession` 能力
- **THEN** 界面显示目标会话标识和无法打开对话的可读说明，工作台保持不变，不显示已打开对话

### Requirement: 投递失败、取消与重试

图片准备、会话创建或提示词受理失败时，弹窗 MUST 保留目标选择、已创建的新会话、已落盘图片路径和待发送文本，显示可读原因并允许重试；MUST NOT 显示为已发送。同一投递意图内、目标与文本不变的重试 MUST 复用已创建会话、已落盘图片路径和 `requestId`，不得重复创建会话或重复入队同一提示词。受理前用户取消或中止 MUST 传播取消信号且不产生成功提示。提示词受理后的等待超时、需要审批/提问或读取失败 MUST NOT 自动重发；中止等待请求 MUST 只停止等待并传播请求信号，MUST NOT 取消 Agent 回合或产生成功提示。等待未完成 MUST 显示可读原因与「查看对话」入口。`ctx.sessionController` 或等待能力不可用时 MUST 如实报错，不得编造会话标识或回复文本。

#### Scenario: 受理失败保留状态并重试

- **WHEN** 选定会话后 `ctx.sessionController.prompt` 失败
- **THEN** 弹窗保持打开，显示失败原因，保留所选会话与文本；重试成功前不显示成功提示

#### Scenario: 新会话创建后受理失败复用会话

- **WHEN** `ctx.sessionController.create` 已返回新会话，但随后的提示词受理失败
- **THEN** 重试只重新调用 `prompt` 并使用同一 `sessionId`，不再次创建会话

#### Scenario: 同一意图的重复确认与重试不重复入队

- **WHEN** 用户快速重复点击确认，或在目标与文本不变时重试一次失败的受理
- **THEN** 只发起一次会话创建和一次提示词入队，重试复用同一 `sessionId` 与 `requestId`，失败或取消时不显示发送成功

#### Scenario: 受理前中止传播取消信号

- **WHEN** 用户在提示词受理前取消或中止
- **THEN** 取消信号传播到 Host 的提示词受理，且不显示发送成功

#### Scenario: 等待未完成不重发、不取消 Agent

- **WHEN** 提示词受理后等待超时、需要审批/提问或读取失败
- **THEN** 不自动重发提示词，不调用 `cancel` 取消 Agent，不显示成功提示，界面提示到目标会话查看

### Requirement: 复合动作取消保留已完成成果

对于先完成本地创建再等待用户选择会话的复合动作（例如游戏「DeepSeek 创建游戏」），用户取消会话选择时 MUST 保留已完成的本地项目或文件，MUST NOT 报告提示词已发送或回滚这些成果，并 MUST 明确说明 AI 指令未发送。

#### Scenario: 取消游戏 AI 创建不丢项目

- **WHEN** 游戏项目已完成脚手架创建，用户在随后打开的会话选择弹窗中取消
- **THEN** 已创建的项目和文件保留，界面提示项目已创建但 AI 指令未发送，不显示「已发送」提示
