# Spec Delta

## Purpose

规定 MyCreator 工作台与 DeepSeek 原生对话之间的交接行为：返回对话时的状态持久化与目标会话绑定、侧栏入口默认开启与状态恢复，以及 `mycreator_close` 的交接信息报告。

## ADDED Requirements

### Requirement: 返回对话的状态交接与目标会话

「返回对话」MUST 按序完成：持久化当前模式、工作区与目标会话标识 → 通过布局服务切回原生对话主区 → 尝试把主区会话切到与当前工作区绑定的会话。任一步失败 MUST 返回可读原因并保留已持久化的状态，MUST NOT 让用户停在空白主区。

#### Scenario: 返回对话后进入工作区对应会话

- **WHEN** 用户在游戏模式、工作区 `/tmp/demo-game` 下点击「返回对话」，且存在以该目录为工作目录的会话
- **THEN** 主区切回原生对话并选中该会话，会话头部显示的工作目录为 `/tmp/demo-game`

#### Scenario: 无匹配会话时给出提示

- **WHEN** 不存在与当前工作区绑定的话题会话
- **THEN** 主区切回原生对话的默认会话，并提示「未找到该工作区的会话，可在对话中选择工作目录」

#### Scenario: 布局服务不可用时可见失败

- **WHEN** 运行环境缺少布局切页接口
- **THEN** 界面显示通栏警告说明无法返回对话，工作台内容保持不变

### Requirement: 侧栏入口默认开启与状态恢复

返回对话后，MyCreator 侧栏入口 MUST 保持可见可用（默认开启），MUST 携带上次模式与工作区；再次从该入口进入工作台 MUST 恢复上次模式、工作区与作品列表，MUST NOT 回到默认图片模式与空工作区。

#### Scenario: 重新进入恢复上次状态

- **WHEN** 用户在小说模式、工作区 B 返回对话后再次点击侧栏入口
- **THEN** 工作台以小说模式打开且工作区为 B，目录树按 B 加载

#### Scenario: 工具打开复用交接快照

- **WHEN** 返回对话后由 DeepSeek 调用 `mycreator_open` 且未传模式与工作区
- **THEN** 工作台使用上一次交接保存的模式与工作区打开

### Requirement: `mycreator_close` 的交接信息

`mycreator_close` MUST 在返回体中报告交接的模式、工作区与目标会话标识，并在客户端未连接时如实返回 `clientReady: false`；Host 与 Client MUST 对「返回对话后处于哪个工作区」保持一致。

#### Scenario: 关闭结果包含工作区

- **WHEN** DeepSeek 调用 `mycreator_close` 且客户端已连接
- **THEN** 返回体包含模式、工作区与目标会话标识，客户端按同一值完成跳转

#### Scenario: 未连接时如实报告

- **WHEN** 在无浏览器客户端的 CLI 环境中调用 `mycreator_close`
- **THEN** 返回 `clientReady: false` 与原因，不报告成功跳转
