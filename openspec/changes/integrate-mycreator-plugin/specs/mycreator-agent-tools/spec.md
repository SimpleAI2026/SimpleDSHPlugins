# Spec Delta

## Purpose

规定 MyCreatorPlugin 面向模型的 Host 工具面、Host↔Client UI 联动与状态探测机制、`defineTool` 契约、取消语义、MiniMax/兼容渠道调用、付费审批门禁、项目工作区工具以及配置与密钥安全边界。

## ADDED Requirements

### Requirement: 打开与关闭创作台工具

插件 MUST 注册 Host 工具（`mycreator_open` / `mycreator_close`），其中 `mycreator_open` 的 `mode` 参数仅支持 `image`、`video`、`game`、`novel`，通过 Host 意图状态（单调 `seq`）与 `presentationMeta` 驱动 Client `tool.call.toolview` 在实时完成态调用 `ctx.layout` 切换主区与模式；并基于 Client 心跳检测 `mainSlotReady` 与 `layoutAvailable` 状态。

#### Scenario: Web Client 已就绪时打开工具生效

- **WHEN** Web Client 已连接且心跳显示 `mainSlotReady: true` 与 `layoutAvailable: true`，宿主调用 `mycreator_open`（如 `mode: "image"`）
- **THEN** Host 更新意图序列并同步到 Client，主区切换为工作台对应模式，工具返回包含 `ok: true`、`clientReady: true`、`seq` 的结构化结果

#### Scenario: Headless 或 Client 未就绪时诚实返回

- **WHEN** 在 CLI headless profile 或无活跃 Web Client 时调用 `mycreator_open`
- **THEN** 工具返回明确的可操作状态/错误说明（`clientReady: false`），不假装已替代聊天主区

### Requirement: 基于 defineTool 的工具契约与纯函数展示

所有 Host 工具（`mycreator_open`、`mycreator_close`、`mycreator_models`、`mycreator_image`、`mycreator_video`、`mycreator_task`、`mycreator_project`）MUST 使用 `@deepseek-ai/dsh-tools` 的 `defineTool` 注册，声明完整的 `parameters`、`output.schema`（规范 JSON 值）与 `output.render`，并为需富展示的工具提供 `presentationMeta` 与纯函数 `presentCall` / `presentResult`（禁止 I/O、读会话状态、`Date.now()` 或随机数）。

#### Scenario: 图片生成工具声明完整契约

- **WHEN** 模型查看 `mycreator_image` 工具 schema
- **THEN** 能看到提示词、渠道/模型、比例/清晰度/张数、参考图及 `wait_seconds` 等字段，且 `output.schema`、`output.render` 与 `presentationMeta` 均已定义

### Requirement: 媒体生成、取链轮询与严格取消信号

核心媒体工具（`mycreator_models`、`mycreator_image`、`mycreator_video`、`mycreator_task`）MUST 支持 MiniMax 官方接口（`POST /v1/image_generation`、`POST /v1/video_generation`、`GET /v1/query/video_generation`、`GET /v1/files/retrieve`）及 OpenAI 兼容驱动，采用 `prepare → generate → status` 持久化幂等提交语义（多图 `n > 1` 拆分为独立 `submissionId`），并严格响应 `exec.signal` 中止底层 `fetch` 与轮询；当 `confirmSpending: true` 且宿主存在 `approval` 服务时，提交付费请求前 MUST 请求用户审批确认。

#### Scenario: 长任务严格响应 exec.signal 取消

- **WHEN** `mycreator_image`、`mycreator_video` 或 `mycreator_task` 的提交请求或轮询等待正在进行且 `exec.signal` 被中止
- **THEN** 工具立即中止底层 `fetch` 与可取消 `sleep` 并返回中止/取消类结构化结果，不出现无限挂起

#### Scenario: MiniMax 视频完成后自动取链

- **WHEN** `mycreator_task` 轮询 MiniMax 视频任务返回状态 `Success` 与 `file_id`
- **THEN** Host 驱动调用 `/v1/files/retrieve?file_id=...` 解析真实可下载视频 URL 并支持落盘保存

#### Scenario: 开启付费确认时触发 approval 门禁

- **WHEN** 配置 `confirmSpending: true` 且 `approval.request` 返回拒绝
- **THEN** `mycreator_image` 或 `mycreator_video` 中止提交且不向上游渠道发送付费请求

### Requirement: 项目工具与工作区上下文解析

`mycreator_project` MUST 仅面向 `game` 与 `novel` 模式提供 `scan`、`preflight`、`scaffold`、`build_game` 四个动作；当未显式传入 `workspace` 时，MUST 依次回退 `exec.agent.session.header.cwd`、`ctx.get('workingDirectory')?.ensure(...)` 与默认工作区解析（不得直接无参调用需要 `Session` 参数的 `workingDirectory.current`）。

#### Scenario: 未传 workspace 时绑定当前会话工作区

- **WHEN** 会话具备 `exec.agent.session.header.cwd` 且模型调用 `mycreator_project`（如 `action: "scan", mode: "novel"`）
- **THEN** 工具自动定位该工作区并返回扫描结果，不因 `workingDirectory.current()` 缺少参数而报错

### Requirement: Host 可选服务容错与生命周期清理

Host 入口 MUST 仅将 `['tools']` 列为顶层强依赖 `inject`，其他可选服务（`skills`、`connection`、`webServer`、`workingDirectory`、`workspaceRegistry`、`credentials`、`approval`、`configEditor`、`agents`、`sessionController`、`llm`）MUST 通过 `ctx.get(...)` 与 `ctx.inject([...], ...)` 可选挂载并绑定清理。

#### Scenario: 缺少 webServer 或 agents 时 Host 工具仍可加载

- **WHEN** 在不含 `webServer` 或 `agents` 的测试 profile 加载 `MyCreatorPlugin` Host 入口
- **THEN** 插件正常进入 `ACTIVE` 状态，核心媒体/工作台控制工具正常注册且可被调用

### Requirement: 不编造上游 API 与配置/密钥安全边界

工具与配置 MUST NOT 要求聊天贴密钥，MUST NOT 注册指向未核实第三方接口的「即梦官方」工具。Host 入口 MUST 导出 `@deepseek-ai/schemastery` 的 `Config` schema（加载期 fail loudly）；支持从配置、`ctx.credentials` 与环境变量（`MINIMAX_API_KEY`、`OPENAI_API_KEY`、`SILICONFLOW_API_KEY`、`ZHIPU_API_KEY`）读取密钥；HTTP 与工具返回 MUST 脱敏（仅返回 `configured: boolean`），空 `apiKey` 保存时保留既有密钥，仅当 `configEditor` 真实可用时才标记 `canEditConfig: true`。

#### Scenario: 缺少密钥时失败可见

- **WHEN** 图片/视频渠道未配置有效凭证且用户或模型发起生成
- **THEN** 返回明确的配置缺失错误（含渠道设置/Config 指引），且不发送空鉴权付费请求

#### Scenario: 非法 Config 在加载期失败

- **WHEN** 用户在 `cordis.patch.yml` 写入格式非法的 `baseUrl`、`pollIntervalMs` 或含空白的 `trustedHosts`
- **THEN** 插件加载期校验失败并给出可操作报错，不静默吞错继续运行

### Requirement: 可选 LLM 服务上的单次文本生成

Host MUST 通过可选 `llm` 服务提供文本模型目录与单次文本生成动作，复用已注册 provider 的鉴权和模型适配器，不得读取或向前端暴露凭据。单次生成 MUST 不创建 Session、不执行工具，聚合文本与用量结果并响应 HTTP 请求取消；缺少服务、空响应、终态失败或模型请求工具调用时 MUST 返回明确错误。

#### Scenario: 直接生成不经过会话

- **WHEN** Client 提交有效 provider、model 与提示词
- **THEN** Host 调用对应模型适配器的单次流式请求并返回聚合文本，不创建 Session，也不调用 Agent 工具循环

#### Scenario: 缺少 LLM 服务时核心插件仍可用

- **WHEN** 当前 profile 未挂载 `llm` 服务
- **THEN** 文本模型目录返回不可用状态，媒体与工作台既有能力继续加载，单次文本请求不伪造结果

#### Scenario: 取消与异常终态可见

- **WHEN** 用户中止请求，或模型流以 error、aborted、空文本或 tool-calls 结束
- **THEN** Host 中止本次模型流或返回结构化错误，不声称生成成功，不执行任何工具调用
