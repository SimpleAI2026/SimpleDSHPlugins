[中文](#cn-v0.3.0-alpha.1) | [English](#en-v0.3.0-alpha.1)

<h3 id="cn-v0.3.0-alpha.1">新增功能</h3>

- 支持导入已登录的 DeepSeek 账号的 DeepSeek 会话，并提供 "聊天模式" 对话体验，详见 [导入 DeepSeek 对话指南](https://deepseek-harness.github.io/deepseek-harness/guide/deepseek-chat-import)。 @LegGasai
- 支持在设置的远程连接中查看和管理已登录设备与在线状态。 @EricMoin

### 体验优化

- 统一会话面板进信息呈现结构，支持自动折叠、悬停详情与停止操作，同时优化会话岛进行中状态效果。 @Tuyixiang
- 改进代码评审：评论跟随代码行定位，评审列表支持条件筛选，优化移动端布局。 @LegGasai, @imccyu, @turtle2099, @ZiyaZhang
- 改进侧栏终端：用户接管 Agent 终端后可点击“交还给 Agent”恢复 Agent 的输入权。 @LegGasai
- 改善首页及插件页面启动速度，会话初始化及流式更新速度，工作区文件搜索速度。 @turtle2099, @yudshj, @imccyu
- 优化列出子智能体的速度，避免重复读取会话日志。 @Dudu-0223
- 支持将会话从侧栏拖到输入框，在当前光标处插入该会话的引用。 @turtle2099, @liukx0205, @mektpoy

### 问题修复

- 修复回复中的多列表格超出正文宽度的问题：优先在正文内换行，仍放不下时在表格内横向滚动。 @turtle2099, @ZiyaZhang
- 修复在多协议内置模型提供商中手动添加目录外模型时的报错，改为说明原因并引导使用自定义模型 API。 @LegGasai
- 修复回复持续输出时访问模式菜单向上偏移甚至移出窗口的问题。 @turtle2099, @imccyu
- 修复在工作树中合并或变基基准分支后，本地变更把基准分支的提交算作自身改动的问题。 @LegGasai
- 修复飞书机器人长连接进入半开状态后无法自动检测并重连的问题；QQ 机器人心跳未确认时也会立即重连。 @std-microblock
- 修复设置页无法保存被 home patch 覆盖的配置项的问题，保存时会更新该覆盖，重置后回到当前配置组合继承的值。 @turtle2099, @LegGasai, @turtle1999
- 修复左侧留白足够时历史跳转条仍隐藏的问题，现在会根据可用空间自动显示或隐藏。 @turtle2099, @Magolor, @Yifffan
- 修复 Windows 上损坏的 PDF 或 Office 文档导致渲染卡住的问题。 @yudshj
- 修复会话重新出现在 Host 列表后输入框仍锁定为“会话不可用”、需刷新页面的问题。 @turtle2099
- 调整 grep / glob 在部分路径无法读取时的行为，由丢弃已找到结果调整为返回部分结果并标注搜索不完整。 @turtle2099
- 修复自定义 Anthropic 路由在工具列表变化后因 thinking 签名失效被拒绝的问题。 @LegGasai
- 修复选区跨过行内代码时引用按钮偏离选区中心的问题。 @turtle2099, @Yifffan, @lsdsjy
- 修复设置窗口中的“插件管理”入口会关闭窗口并跳转插件页的问题，现移除该入口，可从左侧栏进入插件页。 @turtle2099, @Yifffan, @ZiyaZhang, @turtle1999
- 修复开启配置热重载时，修改人设或沙箱配置会导致插件重启、SDK 连接握手丢失以及已打开会话不可用的问题。 @LegGasai
- 修正提问卡片提前关闭时已填写的答案丢失、编辑中的排队消息被取走时修改丢失的问题，丢失内容暂存至草稿框 @turtle2099, @liukx0205, @mektpoy
- 修复 pi-ai 路由在压缩与工具结果保留时未估算图片 token 的问题。 @Dudu-0223
- 改进连接器页面：未安装的官方连接器可打开详情页查看介绍与功能预览并直接安装。 @grllll
- 修复 Desktop 中放大 Office 文档或拖宽右侧面板后，文档预览会退回简化渲染、显示效果变差的问题。 @yudshj
- 修复 run_code 超时或中断时取消操作未及时传给进行中的工具调用的问题。 @kermanx

### 其他变更

- 移除 `agent-loop` 工厂方法和声明式 `agents` 配置，统一经 `ctx.agents` 创建与恢复 Agent，相关插件需按升级指南适配。 @Dudu-0223
- 拆分 dsh-session-projection 相关运行时状态管理至 SessionData，相关插件需按升级指南适配。 @imccyu, @mektpoy
- 调整（实验性）侧栏对话功能：支持重命名、归档等操作，优化会话面板内容。 @liukx0205
- 调整（实验性） 开发者工具：新增主线程卡顿检测能力，并支持配置参数。 @turtle1999
- 调整（实验性）开发者工具：新增 Slot 声明、注册项、元素布局定位能力。 @imccyu
- 调整（实验性）Computer Use：支持持久化应用单次授权，优化操作行为指南，改进后台输入、窗口活动提醒与应用启动，并修复应用辅助功能树读取失败和旧连接清理后的恢复问题。 @CreatixChu, @Tuyixiang, @Dudu-0223, @ZiyaZhang, @huoyaoyuan, @koalazf99, @yudshj
- Computer Use 支持在桌面端以浮窗形式预览当前回合 Computer Use 最近操作的系统窗口。 @yudshj
- 调整请求标识：使用 DeepSeek 账号发起的请求会携带客户端平台与版本。 @turtle2099, @LegGasai, @lsdsjy
- 调整会话日志与反馈遥测的环境字段一致性：操作系统版本、架构。 @kurisu-2002
- 移除会话日志遥测逐事件上报配置，仅保留按批次上报。 @kurisu-2002
- 支持从 Codex 和 Claude Code 导入 MCP 服务器。 @grllll
- 更新并适配企业微信、钉钉、飞书与腾讯会议连接器固定的 CLI 与技能指南版本。 @grllll
- 添加“文件预览” CodeMirror 实现，开启后代码文件预览支持文件内查找、匹配导航与一键复制。 @turtle1999
- SDK 添加 `sdk-preset` profile，适配与 Web 相同的 Agent 预设，并支持配置热重载。 @LegGasai
- PTC 运行时支持禁用 Node API，仅保留标准 JavaScript 能力与显式绑定的模块，通过 disableNodeApi 显式开启。 @kermanx
- 支持 Linux 桌面版 x64 AppImage 打包与应用内更新。 @winewill
- 升级 pi-ai 适配器至 1.9.0，更新模型目录。 @LegGasai

<h3 id="en-v0.3.0-alpha.1">New Features</h3>

- Import DeepSeek conversations from your signed-in DeepSeek account and use the built-in Chat mode; see the [Import DeepSeek chats guide](https://deepseek-harness.github.io/deepseek-harness/en/guide/deepseek-chat-import). by @LegGasai
- View and manage signed-in devices and their online status in Remote Connection settings. by @EricMoin

### Improvements

- Unify how the session panel presents information, with auto-collapse, hover details, and stop actions, and refine the session island's in-progress state. by @Tuyixiang
- Improve code review: comments follow their code lines, review lists support filters, and mobile layouts are more compact. by @LegGasai, @imccyu, @turtle2099, @ZiyaZhang
- Improve the sidebar terminal: hand a taken-over Agent terminal back to the Agent to restore its input control. by @LegGasai
- Speed up the home page and plugin pages, session initialization and streaming updates, and workspace file search. by @turtle2099, @yudshj, @imccyu
- Speed up listing subagents by avoiding repeated Session log reads. by @Dudu-0223
- Drag a Session from the sidebar onto the composer to insert a reference at the cursor. by @turtle2099, @liukx0205, @mektpoy

### Bug Fixes

- Fix multi-column tables in replies overflowing the message width: they now wrap within the text and scroll horizontally inside the table only when still too wide. by @turtle2099, @ZiyaZhang
- Fix the error when adding an uncataloged model to a built-in provider that offers multiple protocols; it now explains the reason and points to the custom model API. by @LegGasai
- Fix the access mode menu drifting upward or off screen while replies keep streaming. by @turtle2099, @imccyu
- Fix local changes in a created worktree counting base-branch commits after the base branch is merged or rebased in. by @LegGasai
- Fix Feishu/Lark bots failing to detect and reconnect a half-open connection; QQ bots now also reconnect immediately when a heartbeat is not acknowledged. by @std-microblock
- Fix settings forms being unable to save entries whose config is overridden by a home patch. Saving now updates that override, and resetting returns to the value inherited by the current profile. by @turtle2099, @LegGasai, @turtle1999
- Fix the history turn rail staying hidden when there is enough gutter space; it now shows or hides according to the available space. by @turtle2099, @Magolor, @Yifffan
- Fix corrupted PDF or Office documents stalling rendering on Windows. by @yudshj
- Fix the composer staying locked as Session unavailable after the Host lists a Session again, which required a page reload. by @turtle2099
- Update grep and glob so unreadable paths no longer discard matches: return partial results and mark the search incomplete. by @turtle2099
- Fix custom Anthropic routes being rejected when tool-list changes invalidate the thinking signature. by @LegGasai
- Fix the quote button missing the center of a selection that spans inline code. by @turtle2099, @Yifffan, @lsdsjy
- Fix the Plugin management entry in Settings closing the window and navigating to the Plugins page; the entry is removed from Settings, and Plugins remains available from the sidebar. by @turtle2099, @Yifffan, @ZiyaZhang, @turtle1999
- Fix live configuration reloads restarting plugins and invalidating SDK handshakes or open Sessions when persona or sandbox settings change. by @LegGasai
- Fix typed answers being lost when a question card closes early and edits being lost when a queued message is taken; the lost content is now kept in the composer draft. by @turtle2099, @liukx0205, @mektpoy
- Fix pi-ai routes not estimating image tokens when compacting context or retaining tool results. by @Dudu-0223
- Improve the Connectors page: uninstalled official connectors now open a detail page with an overview and feature previews and can be installed there. by @grllll
- Fix Desktop Office previews switching to a simplified view after zooming in or widening the side panel. by @yudshj
- Fix run_code timeouts and interruptions not promptly cancelling in-flight tool calls. by @kermanx

### Chores

- Remove the `agent-loop` factory methods and declarative `agents` config; Agent creation and resumption now go through `ctx.agents`, and plugins should follow the upgrade guide. by @Dudu-0223
- Move runtime state management for `dsh-session-projection` into SessionData; affected plugins must follow the upgrade guide. by @imccyu, @mektpoy
- Update side conversations (experimental): support renaming, archiving, and other actions, and refine the session panel. by @liukx0205
- Update the experimental developer tools: add main-thread stall detection and support configuring its parameters. by @turtle1999
- Update Developer tools (experimental): add Slot declarations, registration inspection, and element layout targeting. by @imccyu
- Update Computer Use (experimental): support persisted app authorization choices, refine operation guidance, improve background input, window activity reminders, and app launch, and fix accessibility-tree read failures and recovery after stale connection cleanup. by @CreatixChu, @Tuyixiang, @Dudu-0223, @ZiyaZhang, @huoyaoyuan, @koalazf99, @yudshj
- Computer Use previews the system window it most recently operated in the current turn as a floating window on desktop. by @yudshj
- Adjust request identification: requests made with a DeepSeek account now carry the client platform and version. by @turtle2099, @LegGasai, @lsdsjy
- Make environment fields consistent in session logs and feedback telemetry, including OS version and architecture. by @kurisu-2002
- Remove the per-event reporting option from session-log telemetry, keeping only batched uploads. by @kurisu-2002
- Import MCP servers from Codex and Claude Code. by @grllll
- Update and adapt the pinned CLI and skill-guide versions for the WeCom, DingTalk, Lark, and Tencent Meeting connectors. by @grllll
- Add an optional CodeMirror file preview: once enabled, code previews gain in-file search, match navigation, and one-click copy. by @turtle1999
- Add an `sdk-preset` profile to the SDK with the same Agent presets as Web and live configuration reloads. by @LegGasai
- The PTC runtime can now disable Node APIs, keeping only standard JavaScript capabilities and explicitly bound modules; enable it with `disableNodeApi`. by @kermanx
- Support Linux desktop x64 AppImage packaging and in-app updates. by @winewill
- Upgrade the pi-ai adapter to 1.9.0 and update the model catalog. by @LegGasai

Full Changelog: https://github.com/deepseek-ai/deepseek-harness/compare/dsh-v0.2.3-alpha.4...dsh-v0.3.0-alpha.1