# Spec Delta

## Purpose

规范 MulticaPlugin 智能体与运行时详情中，与本地智能体直接对话的界面行为：复用 SimpleChat 呈现，执行与数据仍由插件 Host 负责。

## ADDED Requirements

### Requirement: 本地智能体对话无需模型配置
智能体详情、运行时详情与对话弹窗中的对话界面 SHALL 由 SimpleChat 呈现，并 MUST NOT 要求或展示 Base URL、API Key、Model、Provider、系统提示词等配置。消息发送 MUST 仅经 Host 的 `chat.send`，浏览器 MUST NOT 直接调用模型，对话历史 MUST NOT 写入浏览器存储。

#### Scenario: 全新环境直接对话
- **WHEN** 从未配置过任何 API 的用户打开一个已绑定运行时的智能体并发送消息
- **THEN** 消息以该智能体为目标入队执行，界面不出现设置入口或配置提示

### Requirement: 执行过程与回合状态完整呈现
对话 SHALL 按事件顺序呈现用户消息、回复文本、思考内容与工具调用（含摘要、输入、输出、状态），并呈现排队、运行、失败、取消状态及会话连续性降级提示。回合操作 MUST 保留：取消排队、停止运行、失败重发、加载完整轨迹。

#### Scenario: 停止运行
- **WHEN** 用户点击运行中回合的停止操作
- **THEN** 插件对该运行调用取消接口，回合随后显示已取消

#### Scenario: 轨迹被截断
- **WHEN** 某运行存在未返回的事件并点击「加载完整轨迹」
- **THEN** 补齐事件并按顺序显示，不重复

### Requirement: 会话、草稿与排队行为保持
对话 SHALL 支持新对话、最近会话切换、加载更早记录；草稿按工作区与会话隔离，在内嵌与弹窗间一致。已有回合运行时 MUST 仍可发送下一条。

#### Scenario: 切换智能体不串数据
- **WHEN** 在智能体 A 留有草稿后切换到 B 再切回 A
- **THEN** B 中不出现 A 的消息与草稿，A 的草稿恢复

#### Scenario: 弹窗连续
- **WHEN** 在弹窗中发送消息后关闭弹窗
- **THEN** 内嵌面板显示同一会话与该消息

### Requirement: 权限确认与异常状态保持
发送被 Host 以需确认原因拒绝时 SHALL 弹出既有确认框，确认后携带对应授权重发；取消或其他拒绝时 MUST 保留草稿。运行时离线、未绑定运行时、智能体归档、网络失败重试的提示与操作 MUST 与现状一致。

#### Scenario: 原目录模式取消确认
- **WHEN** 发送后在确认框点击取消
- **THEN** 不创建运行，输入框文本保留

#### Scenario: 智能体已归档
- **WHEN** 打开已归档智能体
- **THEN** 可查看历史、输入禁用，并提供恢复操作

### Requirement: 主题与语言跟随工作台
对话界面 SHALL 跟随 DSH 深浅主题与 Multica 设计令牌，全部文案随界面语言切换中文或英文。

#### Scenario: 英文深色
- **WHEN** 界面语言为英文且为深色主题
- **THEN** 对话区使用深色令牌，不出现中文界面文字

### Requirement: 键盘与焦点在弹窗中正确
对话弹窗 SHALL 让 Tab 在弹窗内全部可聚焦控件（含 SimpleChat 内部控件）间循环，Escape 在无内部浮层时关闭弹窗；输入法组合期间 Enter MUST NOT 发送；输入时 MUST NOT 触发 DSH 宿主快捷键。

#### Scenario: Tab 循环
- **WHEN** 在弹窗中连续按 Tab
- **THEN** 焦点依次经过对话内部与弹窗控件，不逃逸到背后页面

### Requirement: vendor 产物可追溯且互不干扰
仓库中的 SimpleChat 产物 SHALL 附带版本、源提交与 SHA-256，且构建检查能发现与记录不符的改动。产物 MUST NOT 内联任何环境变量或密钥。Multica MUST 使用自有元素标签名。

#### Scenario: 产物被手工修改
- **WHEN** `simplechat.min.js` 内容与记录的哈希不一致时运行插件的验证命令
- **THEN** 验证失败并指出该文件

### Requirement: 回复中的远程图片不自动加载
智能体回复内容不可信，对话界面 MUST NOT 依据回复中的 Markdown 或 HTML 图片写法创建图片元素或向外部地址发起请求；代码块中的原文 MUST 保持不变。

#### Scenario: 回复包含远程图片
- **WHEN** 回复含 `![a](https://example.invalid/x.png)` 或 `<img src="https://example.invalid/y.png">`
- **THEN** 界面不出现图片元素，打开对话不请求该地址

#### Scenario: 代码块原样显示
- **WHEN** 回复的代码块含 `vec![1]` 或 `<img>`
- **THEN** 显示与复制的内容与原文一致
