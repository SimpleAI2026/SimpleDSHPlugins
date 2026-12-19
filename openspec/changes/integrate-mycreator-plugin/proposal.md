# Proposal

## Why

用户需要将 DeepSeek Harness（DSH）打造成类似即梦 AI 的创作者 DeepSeek 控制台，聚焦 **图片、视频、游戏与小说** 四大高频创作场景。社区已有三个 MIT 开源 DSH 插件分别覆盖媒体生成（`dsh-mote-media`）、游戏工作室（`dsh-game-studio`）与小说/叙事工作台（`oh-story-dsh`），但存在彼此割裂（三个独立侧栏入口、各自注册技能与钩子）、默认配置依赖第三方中转 `platform.sgt.site`、包根目录明文写密钥、轮询忽略取消信号、全局写拦截污染其他项目等架构与安全缺陷。

因此需要将其融合并重构为单一 DSH 双端插件 `MyCreatorPlugin`（包名 `dsh-mycreator-plugin`）：在激活创作模式时以统一工作台整体**替代**默认聊天主区；默认内置 MiniMax 官方图片/视频渠道（`https://api.minimaxi.com`）与常见兼容厂商预设；彻底裁剪短剧与视频解说功能；全面采用即梦 AI 风格自定义组件（`JimengSelect` 等）与极光毛玻璃布局；并深化游戏沙箱试玩/导出与小说阅读/写作体验。

最新验收要求进一步收敛未完成能力的默认入口与控制台交互：游戏和小说默认隐藏且可按需开启，媒体输入区需要更充足的高度，智能体控制台只保留 Agent；同时修复客户端已列出但 Host 尚未激活的 Session 无法接收消息的问题。

## What Changes

- **上游只读留档（`thirdparty/`）**：
  - 保留 `thirdparty/dsh-mote-media`、`thirdparty/dsh-game-studio`、`thirdparty/oh-story-dsh` 三份只读对照工作树并在 `thirdparty/README.md` 登记；不修改其业务代码。
- **单一双端 Bundle（`MyCreatorPlugin/`）**：
  - **四模式精简**：保留**图片（`image`）、视频（`video`）、游戏（`game`）、小说（`novel`）**；彻底移除**短剧（`drama`）**与**视频解说（`recap`）**相关页面、工具参数、技能目录及重依赖。
  - **默认渠道与驱动**：默认内置 MiniMax 官方平台（`https://api.minimaxi.com` / `https://api.minimax.io`，`image-01`、`image-01-live` 生图与 `MiniMax-Hailuo-2.3` 等视频生成）及 OpenAI Images / SiliconFlow / 智谱 CogView 预设，彻底移除 `https://platform.sgt.site`。
  - **即梦 AI 风格工作台与自定义组件**：使用自定义悬浮 Popover 选择器（`JimengSelect`）替换全部原生 `<select>`；提供极光毛玻璃顶栏、居中/可收起问候、磨砂输入卡、参考图/首尾帧、动态模型参数胶囊、灵感标签、1–4 列瀑布流与灯箱、可选收起的 DeepSeek 协作抽屉（`AgentDrawer`）以及渠道设置弹窗（`SettingsDialog`）。
  - **默认模式可见性与媒体输入区**：保留四种创作模式及既有数据，但在「渠道与控制台设置 → 外观」提供独立的游戏、小说开关且默认关闭；关闭时隐藏对应 Tab，保存模式、交接快照或外部命令指向隐藏模式时回退图片。图片与视频提示词输入框默认最小高度由 `74px` 增至 `111px`（增加 50%），不影响其他编辑区。
  - **Agent 单模式智能体控制台（BREAKING）**：协作抽屉移除「快速生成 / Agent 协作」Tab、快速生成模型选择和结果区，只保留目标 Session、只读镜像、创作快捷指令、发送/重试与完整对话入口；Client 不再调用 `llm_models` / `llm_generate`。
  - **冷 Session 发送修复**：`chat_send` 优先通过文档已公开的 `ctx.sessionController.prompt` 解析或恢复目标 Session 后受理提示词，保留已激活 Agent 的兼容路径；不再把 `ctx.agents.get(sessionId)` 中不存在直接等同于不可发送，真实失败仍保留草稿并显示原因。
  - **游戏与小说深度工作台**：游戏模式接入 `collector` 与 `arcade` 双模板、自适应/16:9/9:16 视口模拟器、`<iframe sandbox="allow-scripts">` `postMessage` 实时遥测、资产槽位缩略图与单文件 HTML / ZIP 导出；小说模式采用对话框式工作台与七阶段单章流水线：细化目录契约（`设定/`、`大纲/细纲_第NNN章.md`、`正文/`、`追踪/state.json` 与派生视图、`.novel/` 运行产物），章节/流水线卡片画廊、审稿证据与作者裁决、显式初始化、`MarkdownReader` 阅读排版与上下章切换（可展开文件面板），以及按章细纲与状态前置校验的 `outline-guard` 写守卫（契约以 `upgrade-mycreator-novel-pipeline` 为准）。
  - **Host 工具与安全隔离**：7 个基于 `defineTool` 的 Host 工具（`mycreator_open`、`mycreator_close`、`mycreator_models`、`mycreator_image`、`mycreator_video`、`mycreator_task`、`mycreator_project`），支持 `exec.signal` 严格取消、`approval` 付费门禁、`$DSH_HOME/plugins/dsh-mycreator-plugin/` 状态隔离、`realpathSync` 防穿越与回环探针保护。

## Non-Goals（明确不做）

- 不保留「短剧」或「视频解说」模式、工具枚举及 `ffmpeg`/`python3` 知识包重依赖。
- 不保留 `https://platform.sgt.site` 默认配置，不向未核实第三方接口编造「即梦官方」API 工具。
- 不把三份 `thirdparty/` 上游整树或 `playwright-core` 浏览器二进制打进插件默认发布物，不修改 `docs/how-to-build-a-dsh-plugin.md`。
- 不在未初始化的游戏/小说空工作区静默写入模板文件，不在全局范围无差别拦截非小说项目的写工具。
- 不删除游戏、小说业务源码、模板、作品或工作区文件；默认关闭只控制入口可见性，不代表对应模式已完成验收。
- 不在智能体控制台保留快速生成兼容入口，不另建替代页面；Host 既有可选 LLM 路由不属于本次控制台 UI 的展示面。
- 不自造会话选中、消息注入或审批 API，不伪造发送成功，不等待 Agent 执行完成才返回提示词受理结果。

## Capabilities

### New Capabilities

- `mycreator-workbench-ui`：创作模式开关与布局契约（`main` 替代聊天、`ctx.layout.selectPanel(null)` 返回对话）、`root` 作用域工作区绑定与切换清理、即梦式自定义下拉组件（`JimengSelect`）、`MediaStudio` / `SettingsDialog` / `GameWorkbench` / `NovelWorkbench` / `AgentDrawer` 交互界面、`--dsw-alias-*` 主题、`ctx.locale` 与 `tool.call.toolview`。
- `mycreator-creation-modes`：四大创作模式（图片、视频、游戏、小说）能力边界、三上游借鉴映射与缺陷剔除、Bundled Skills 四件套、游戏双模板/沙箱遥测/HTML&ZIP 导出，以及小说细化目录契约、对话框式工作台、七阶段流水线与按章细纲/状态守卫（与 `upgrade-mycreator-novel-pipeline` 对齐）。
- `mycreator-agent-tools`：面向模型的 Host 工具面（`defineTool`、`mycreator_open`/`close`/`models`/`image`/`video`/`task`/`project`）、MiniMax 与 OpenAI 兼容渠道驱动、幂等提交、`exec.signal` 取消、`confirmSpending` 审批门禁、纯函数展示与配置/密钥安全边界。
- `mycreator-dsh-bundle`：`MyCreatorPlugin` 双端 Bundle 包装、`window.__ModuleLoader__.load` + 纯度门禁、`engines.dsh`、`$DSH_HOME` 状态隔离、Host↔Client 路由与回环探针安全、交付校验门禁及 CLI/桌面安装边界。

### Modified Capabilities

- （无）

## Impact

- 交付产物收敛至 `MyCreatorPlugin/`（包名 `dsh-mycreator-plugin`）；既有功能已通过 `tsc`、bundle 纯度门禁、Host/Client 契约单测及本地 `dsh` CLI 实机验证，本次新增的外观开关、输入高度、Agent 单模式与冷 Session 修复也已通过构建、契约测试和 DSH Web Client 实机验证。
- 许可证：三上游均为 MIT，本插件采用 MIT（`MyCreatorPlugin/LICENSE`）并在 `MyCreatorPlugin/NOTICE` 完整保留三上游版权与许可声明。
