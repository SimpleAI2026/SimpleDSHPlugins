# Spec Delta

## Purpose

规定 `creator_api_sdk` 作为可独立导入的图片/视频创作者 SDK 所具有的初始化、模型目录、媒体任务、异步查询、真实非付费连接探测、取消与错误安全契约，并保证 MyCreator Host 与外部 Node.js 调用方复用同一套厂商协议实现。

## ADDED Requirements

### Requirement: 独立 SDK 产物与包导出

插件 MUST 随包交付 `lib/creator_api_sdk/index.js` 及对应类型声明，并提供 `dsh-mycreator-plugin/creator_api_sdk` 导入路径。该 SDK MUST 可直接在 Node.js 22 及以上环境运行，不依赖 DSH Cordis 上下文、浏览器 DOM 或插件 Host 单例；产物 MUST 由构建脚本生成并纳入一致性校验。

#### Scenario: 外部调用方独立导入 SDK

- **WHEN** 调用方在 Node.js 中导入 `dsh-mycreator-plugin/creator_api_sdk` 并创建客户端
- **THEN** 无需初始化 DSH、React 或 Cordis 即可使用模型目录与图片/视频生成接口，类型声明可被 TypeScript 解析

#### Scenario: SDK 产物过期时构建校验失败

- **WHEN** SDK 源码已变化但 `lib/creator_api_sdk/` 未重新生成
- **THEN** `check:build` 明确报告 SDK 产物不一致，不得只校验 Host 与 Client 两个 bundle

### Requirement: 仅凭服务商与 API Key 初始化

SDK 初始化 MUST 仅要求有效的 `provider` 与 `apiKey`，并自动提供该服务商的默认端点、鉴权方式、模型目录、默认模型和官方文档地址。端点、超时、轮询间隔与厂商专用参数 MUST 为可选覆盖项；未知服务商或空密钥 MUST 在发送付费请求前返回可读错误。

#### Scenario: MiniMax 只需 API Key 即可生成

- **WHEN** 调用方选择 `minimax` 并只提供有效 `apiKey`，随后以提示词发起图片生成且未指定端点或模型
- **THEN** SDK 使用 MiniMax 默认官方端点与默认图片模型完成请求，不要求调用方填写 `baseUrl`、驱动名或模型清单

#### Scenario: 不同鉴权头由预设处理

- **WHEN** 调用方分别使用 Vidu、Google Gemini 与其他 Bearer 鉴权服务商
- **THEN** SDK 分别自动使用 `Authorization: Token`、`x-goog-api-key` 与 `Authorization: Bearer`，调用方无需手工构造请求头

#### Scenario: 未知服务商或空密钥失败可见

- **WHEN** 调用方传入未注册的服务商或空白 API Key
- **THEN** SDK 返回可操作的服务商/密钥配置错误，且不向上游发送生成请求

### Requirement: 官方服务商协议与已核实模型范围

SDK MUST 按 `docs/api/` 的已核实 API Key 协议支持 MiniMax、秘塔 AI（Metaso）、火山方舟、阿里云百炼、可灵、智谱、Vidu、腾讯 TokenHub、百度千帆、OpenAI 与 Google Gemini。模型目录 MUST 只暴露已实现请求和结果映射的模型；未核实路径、已关闭模型及需要 AK/SK 的接口 MUST NOT 以可用能力出现。

#### Scenario: 十一家服务商按各自官方路径调用

- **WHEN** 测试桩分别接收十一家服务商的图片或视频请求
- **THEN** 请求方法、路径、鉴权头与请求体符合 `docs/api/` 对应资料，不经过统一中转或改写为另一家厂商协议

#### Scenario: 可灵仅暴露已核实的 4.0 路径

- **WHEN** 调用方查看可灵模型目录
- **THEN** 默认提供已完成适配的 Kling Image 4.0 与 Kling 4.0，不把文档中未逐页核实路径的其他模型标为可生成

#### Scenario: 已关闭或额外凭证能力不出现

- **WHEN** 调用方查看 OpenAI、Google 或火山相关能力
- **THEN** 不出现 OpenAI Sora、Google Imagen/Veo Preview、Genie 实时世界生成或即梦 AK/SK 视觉接口；OpenAI 视频调用明确返回不支持

### Requirement: Metaso 原生异步图片与视频协议

`metaso` MUST 使用独立适配器和 `https://metaso.cn`，不得按模型名复用官方 MiniMax 端点。默认图片/视频模型 MUST 为 `MiniMax-H3-Image` / `MiniMax-H3`，并支持已核实的 HappyWan 与 Seedance 模型。图片和视频 MUST 都按异步任务处理，模型目录可使用 `/api/minimax/v1/models` 探测。

#### Scenario: Metaso 图片创建后异步查询

- **WHEN** 调用方仅提供 Metaso API Key 并发起默认图片生成
- **THEN** SDK 调用 `POST /api/minimax/v2/image_generation`，再通过 `GET /api/minimax/v2/query/image_generation/{taskId}` 查询并从 `task.content.url` 返回图片，不走官方 MiniMax 同步图片接口

#### Scenario: Metaso 视频创建与查询

- **WHEN** 调用方选择 MiniMax-H3、HappyWan 或 Seedance 视频模型
- **THEN** SDK 调用 `POST /api/minimax/v2/video_generation`，通过 `/api/minimax/v2/query/video_generation/{taskId}` 查询并映射对应模型的分辨率、时长和素材限制

### Requirement: Metaso 幂等提交与远端取消

Metaso 图片/视频创建 MUST 支持 UUID `Idempotency-Key`，同一逻辑提交的重试 MUST 复用原键与原参数；默认自动重试禁令保持不变。视频任务 MUST 支持通过原生 `DELETE` 接口请求远端取消，图片取消未在文档核实时 MUST NOT 伪报支持。

#### Scenario: 显式重试复用幂等键

- **WHEN** 调用方以同一提交 ID 再次发起此前超时或失败的 Metaso 创建请求
- **THEN** SDK 复用相同 UUID 和原始参数，使上游可返回同一任务而不是重复扣费；参数变化时返回可读错误而非复用旧键

#### Scenario: 取消 Metaso 视频任务

- **WHEN** 用户取消仍在排队或运行的 Metaso 视频任务
- **THEN** SDK 调用 `DELETE /api/minimax/v2/video_generation/{taskId}`，仅在上游确认后返回 `cancelled`；本地中止等待不冒充远端取消

### Requirement: 统一模型目录与默认模型

每个服务商 MUST 提供带图片/视频类型、同步或异步属性、参数约束、参考素材约束和默认值的模型目录。生成请求省略模型时 MUST 使用当前服务商对应类型的默认模型；请求不支持的能力或不符合模型约束的参数 MUST 在发请求前失败。

#### Scenario: 默认图片与视频模型可直接使用

- **WHEN** 调用方在同时支持图片和视频的服务商上分别省略模型发起两类生成
- **THEN** SDK 使用该服务商预设的默认图片模型和默认视频模型，且返回结果中的模型 ID 与实际请求一致

#### Scenario: 图片专用服务商拒绝视频

- **WHEN** 调用方在 OpenAI 或 SiliconFlow 客户端上发起视频生成
- **THEN** SDK 在发送网络请求前返回视频不受支持的错误，并提供可用图片能力信息

#### Scenario: 特殊视频输入不被伪装成普通提示词

- **WHEN** 调用方使用百度 `ernie-wizshot-me` 但未提供所需人物、分镜、音频或台词结构
- **THEN** SDK 返回缺少结构化输入的可读错误，不发送一个只含普通提示词的无效请求

### Requirement: 统一媒体任务与产物结果

图片和视频生成 MUST 返回统一媒体任务结构，至少包含任务 ID、服务商、模型、类型、状态、产物与错误信息。同步结果 MUST 直接返回成功终态；异步提交 MUST 返回可继续查询的任务。产物 MUST 统一表达 URL 或 Base64 数据、媒体类型和索引，上游临时链接与本地落盘 MUST 保持区分。

#### Scenario: 同步图片统一为成功任务

- **WHEN** OpenAI、Google、MiniMax 或其他同步图片接口返回 URL 或 Base64 图片
- **THEN** SDK 返回 `succeeded` 任务及统一图片产物，调用方无需读取厂商私有响应路径

#### Scenario: 异步视频返回可查询任务

- **WHEN** 火山方舟、智谱、Vidu、腾讯或其他异步接口返回任务 ID
- **THEN** SDK 返回 `queued` 或 `running` 的统一任务，后续查询同一任务可获得终态与视频产物

#### Scenario: 部分成功保留结果与告警

- **WHEN** 上游多项图片结果中部分成功、部分失败
- **THEN** SDK 返回成功产物及逐项告警；全部失败时返回错误且不伪造成功任务

### Requirement: 异步查询、等待与取消语义

SDK MUST 为异步任务提供单次查询与可取消等待，按服务商真实状态映射为 `queued`、`running`、`succeeded`、`failed` 或 `cancelled`。网络请求、Base64 处理和轮询等待 MUST 响应 `AbortSignal`；等待超时可返回仍在进行的任务，MUST NOT 把本地等待取消宣称为上游任务已取消。

#### Scenario: 查询成功后映射真实产物

- **WHEN** MiniMax V2、Vidu、腾讯或其他异步查询到达成功终态
- **THEN** SDK 从对应官方响应字段提取视频或图片地址并返回统一成功任务，不调用其他服务商的查询路径

#### Scenario: 用户中止轮询

- **WHEN** 调用方在等待异步任务期间中止 `AbortSignal`
- **THEN** 当前网络请求或可取消睡眠立即终止并返回中止错误，不继续轮询，也不把任务状态改为 `cancelled`

#### Scenario: 本地等待预算结束但任务未完成

- **WHEN** 等待时间达到调用方预算且上游仍在处理
- **THEN** SDK 返回最近一次的进行中任务及可继续查询的任务 ID，不伪报失败或成功

### Requirement: 超时、重试与密钥安全

付费提交 MUST 默认不自动重试，避免重复计费；H3 图片请求 MUST 保持不低于 600 秒超时。查询请求的安全重试 MUST 响应取消。API Key MUST NOT 出现在返回任务、日志、错误消息、序列化配置或文档链接中；上游错误 MUST 保留可定位的状态码与脱敏后的信息。

#### Scenario: 上游错误不包含密钥

- **WHEN** 上游返回包含请求信息的鉴权失败或测试桩抛出含原始请求头的错误
- **THEN** SDK 返回脱敏后的服务商、HTTP/业务状态与可读原因，任何返回字符串均不包含 API Key

#### Scenario: 提交失败不自动重复扣费

- **WHEN** 图片或视频创建请求遇到可重试的网络错误或 HTTP 5xx
- **THEN** SDK 默认不再次提交该付费请求，向调用方返回可判断是否重试的错误

### Requirement: MiniMax 与 OpenAI 迁移保持行为兼容

现有 MiniMax H3、旧版 `image-01`、Hailuo 视频和 OpenAI Images 协议 MUST 迁移到 `creator_api_sdk`，MyCreator Host MUST 复用该实现而非维护平行驱动。迁移 MUST 保持既有渠道 ID、请求路径、默认模型、任务状态、参考素材、部分失败、取消和 Host 持久化行为；`mote` 遗留协议可继续由 Host 适配。

#### Scenario: MiniMax 迁移后既有契约不回归

- **WHEN** 运行现有 H3 图片生成/编辑、H3 视频 V2、旧版 V1 查询取链与取消测试
- **THEN** 全部请求路径、请求体和统一任务结果与迁移前契约一致，Host 不再调用另一份 MiniMax 协议实现

#### Scenario: Host 与独立 SDK 共用实现

- **WHEN** 同一测试桩分别接收 Host 工具与独立 SDK 发起的相同 MiniMax 或 OpenAI 请求
- **THEN** 两者产生一致的上游协议与规范化结果，Host 仅额外负责审批、持久化、作品路由和产物落盘


### Requirement: 真实非付费连接探测

SDK MUST 提供 `probeConnection({ signal })`，使用当前服务商的默认端点与鉴权方式调用已核实的官方轻量接口，并在真实响应成功后返回服务商与可用模型信息。探测 MUST NOT 调用图片/视频生成、创建任务、写入配置或把静态模型目录直接视为连接成功。

#### Scenario: 已支持服务商通过各自轻量接口探测

- **WHEN** 调用方分别对 MiniMax、OpenAI、SiliconFlow 或 Metaso 发起连接探测
- **THEN** MiniMax 调用 `/v1/files/list?purpose=video_generation`，OpenAI/SiliconFlow 调用对应版本的模型目录路径，Metaso 调用 `/api/minimax/v1/models`，鉴权头与生成请求一致且未调用任何付费创建接口

#### Scenario: 静态目录不能伪装连接成功

- **WHEN** 某服务商只有随包内置模型目录而没有已核实的非付费探测接口
- **THEN** SDK 返回 `probe_unsupported` 且不发送生成请求或报告连接成功，调用方可据此展示明确的不支持状态

#### Scenario: 一次探测只产生一次轻量请求

- **WHEN** 调用方发起一次连接探测且上游返回 HTTP 或业务失败
- **THEN** SDK 返回脱敏后的失败结果，不自动提交生成任务、不写入配置，也不以重复请求制造多次成功或失败回调

### Requirement: 探测超时、取消与结果安全

连接探测 MUST 具有有限超时并响应 `AbortSignal`；超时或中止后 MUST 终止当前请求并返回可识别错误。探测结果与错误 MUST 保留服务商、HTTP/业务状态等定位信息，MUST NOT 包含 API Key、完整鉴权头或可还原密钥的序列化内容。

#### Scenario: 用户中止进行中的探测

- **WHEN** 上游探测请求尚未完成时调用方中止 `AbortSignal`
- **THEN** 当前网络请求立即终止并返回中止错误，不继续等待、不返回连接成功，也不改变任何媒体任务状态

#### Scenario: 探测错误不包含密钥

- **WHEN** 上游鉴权失败或测试桩抛出包含原始请求头和 API Key 的错误
- **THEN** 返回错误保留可定位的状态码与脱敏原因，任何结果字符串、日志和序列化错误均不包含真实 API Key
