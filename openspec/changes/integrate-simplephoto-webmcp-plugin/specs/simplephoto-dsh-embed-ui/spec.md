# Spec Delta

## Purpose

规定 DSH 插件如何呈现「左边对话、弹出 SimplePhoto Web」，以及如何作为 WebMCP **消费端**驱动该 Web 完成画图。诚实覆盖官方能力缺口：插件不能随意重写整个壳布局；DSH MCP 客户端 ≠ WebMCP。

## ADDED Requirements

### Requirement: 左对话 + 弹出 SimplePhoto Web

`SimplePhotoPlugin` SHALL 保持 DSH 默认会话对话为主对话区（「左边对话」语义：用户继续在会话中聊天）。插件 SHALL 提供打开 SimplePhoto Web 的呈现方式，至少一种：**浮动窗 / 右侧停靠面板 / 会话内弹出层**（实施时按已文档化的 Client slots 或等价双端方案选型，参照官方 Web Client Slots 与 `tool.call.toolview`；不得假设可任意替换整个 `ui-sidebar` 壳）。弹出内容 MUST 加载经 patch 的 SimplePhoto **独立 Web**（优先本机静态服务或插件托管的同源/受控源 URL），而不是把 Chrome 扩展运行时嵌入 Electron。

#### Scenario: 用户或工具打开画布面板

- **WHEN** 用户点击插件入口或模型调用「打开画布」类 Host 工具
- **THEN** SimplePhoto Web 在对话旁以弹出/停靠方式可见，会话对话仍可用

#### Scenario: 不改写整个应用壳

- **WHEN** 插件激活
- **THEN** 不得卸载或替换 DSH 核心会话布局为自定义整页；仅通过文档化槽位/面板增量嵌入

### Requirement: Host 工具经 WebMCP 桥驱动画布

插件 SHALL 在 Host 侧以 `defineTool` 注册模型可调用工具（名称可与 WebMCP 工具对应或加 `photo_` 前缀），其执行路径 MUST 落到已打开（或按需打开）的 SimplePhoto Web 的 WebMCP 工具上。因官方 `@deepseek-ai/dsh-mcp-client` **不是** WebMCP 消费端，本插件 MUST 自建消费桥，例如：Client 半身在受控 iframe/同页上下文调用 `document.modelContext.getTools` / `executeTool`（含 `fromOrigins` 策略），再经 Host↔Client 既有通道回传结果。MUST NOT 将「已配置 Streamable HTTP MCP」宣传为「已支持 WebMCP」。

#### Scenario: 模型调用导出工具

- **WHEN** 画布面板已加载且 WebMCP 工具注册完成，模型调用 Host 导出工具
- **THEN** 桥接调用页内对应 WebMCP 工具并返回规范结果；失败时区分「面板未开 / WebMCP 不可用 / 页内执行失败」

#### Scenario: 面板未打开时的行为

- **WHEN** 模型调用画图工具但 SimplePhoto Web 尚未打开
- **THEN** 插件按 design 策略自动打开面板并等待工具就绪（尊重超时），或返回明确要求先打开画布的错误——不得空转成功

### Requirement: 安全与源策略

嵌入与 WebMCP 消费 MUST 默认限制在本机回环或插件自托管源；跨源 `fromOrigins` MUST 显式配置。MUST NOT 默认把任意远程页面的 WebMCP 工具抬进受信任的 DSH 工具表。密钥与文件系统访问 MUST 遵循最小权限；商店扩展零权限约束不得被本插件默认路径破坏。

#### Scenario: 默认拒绝任意远程 WebMCP 页

- **WHEN** 配置指向非允许列表的远程 origin
- **THEN** 加载或调用失败，并提示需显式允许的配置项名称
