# Proposal

## Why

用户需要将 DeepSeek Harness（DSH）打造成类似即梦 AI 的创作者 DeepSeek 控制台，聚焦 **图片、视频、游戏与小说** 四大高频创作场景。社区已有三个 MIT 开源 DSH 插件分别覆盖媒体生成（`dsh-mote-media`）、游戏工作室（`dsh-game-studio`）与小说/叙事工作台（`oh-story-dsh`），但存在彼此割裂（三个独立侧栏入口、各自注册技能与钩子）、默认配置依赖第三方中转 `platform.sgt.site`、包根目录明文写密钥、轮询忽略取消信号、全局写拦截污染其他项目等架构与安全缺陷。

因此需要将其融合并重构为单一 DSH 双端插件 `MyCreatorPlugin`（包名 `dsh-mycreator-plugin`）：在激活创作模式时以统一工作台整体**替代**默认聊天主区；默认内置 MiniMax 官方图片/视频渠道（`https://api.minimaxi.com`）与常见兼容厂商预设；彻底裁剪短剧与视频解说功能；全面采用即梦 AI 风格自定义组件（`JimengSelect` 等）与极光毛玻璃布局；并深化游戏沙箱试玩/导出与小说阅读/写作体验。

## What Changes

- **上游只读留档（`thirdparty/`）**：
  - 保留 `thirdparty/dsh-mote-media`、`thirdparty/dsh-game-studio`、`thirdparty/oh-story-dsh` 三份只读对照工作树并在 `thirdparty/README.md` 登记；不修改其业务代码。
- **单一双端 Bundle（`MyCreatorPlugin/`）**：
  - **四模式精简**：保留**图片（`image`）、视频（`video`）、游戏（`game`）、小说（`novel`）**；彻底移除**短剧（`drama`）**与**视频解说（`recap`）**相关页面、工具参数、技能目录及重依赖。
  - **默认渠道与驱动**：默认内置 MiniMax 官方平台（`https://api.minimaxi.com` / `https://api.minimax.io`，`image-01`、`image-01-live` 生图与 `MiniMax-Hailuo-2.3` 等视频生成）及 OpenAI Images / SiliconFlow / 智谱 CogView 预设，彻底移除 `https://platform.sgt.site`。
  - **即梦 AI 风格工作台与自定义组件**：使用自定义悬浮 Popover 选择器（`JimengSelect`）替换全部原生 `<select>`；提供极光毛玻璃顶栏、居中/可收起问候、磨砂输入卡、参考图/首尾帧、动态模型参数胶囊、灵感标签、1–4 列瀑布流与灯箱、可选收起的 DeepSeek 协作抽屉（`AgentDrawer`）以及渠道设置弹窗（`SettingsDialog`）。
  - **直接与 Agent 混合创作**：协作抽屉提供「快速生成 / Agent 协作」双模式。轻量文本通过 Host 可选 `llm` 服务在控制台内直接生成，不创建 Session、不执行工具；复杂自主任务继续经既有 `chat_send` 交给目标 Agent，保留审批、工具轨迹与工作区执行能力。
  - **游戏与小说深度工作台**：游戏模式接入 `collector` 与 `arcade` 双模板、自适应/16:9/9:16 视口模拟器、`<iframe sandbox="allow-scripts">` `postMessage` 实时遥测、资产槽位缩略图与单文件 HTML / ZIP 导出；小说模式提供 `大纲/`、`设定/`、`正文/`、`追踪/` 四分组目录、字数统计、`MarkdownReader` 阅读排版、上下章切换、编辑保存、AI 写作快捷指令及作用域化 `outline-guard` 写守卫。
  - **Host 工具与安全隔离**：7 个基于 `defineTool` 的 Host 工具（`mycreator_open`、`mycreator_close`、`mycreator_models`、`mycreator_image`、`mycreator_video`、`mycreator_task`、`mycreator_project`），支持 `exec.signal` 严格取消、`approval` 付费门禁、`$DSH_HOME/plugins/dsh-mycreator-plugin/` 状态隔离、`realpathSync` 防穿越与回环探针保护。

## Non-Goals（明确不做）

- 不保留「短剧」或「视频解说」模式、工具枚举及 `ffmpeg`/`python3` 知识包重依赖。
- 不保留 `https://platform.sgt.site` 默认配置，不向未核实第三方接口编造「即梦官方」API 工具。
- 不把三份 `thirdparty/` 上游整树或 `playwright-core` 浏览器二进制打进插件默认发布物，不修改 `docs/how-to-build-a-dsh-plugin.md`。
- 不在未初始化的游戏/小说空工作区静默写入模板文件，不在全局范围无差别拦截非小说项目的写工具。

## Capabilities

### New Capabilities

- `mycreator-workbench-ui`：创作模式开关与布局契约（`main` 替代聊天、`ctx.layout.selectPanel(null)` 返回对话）、`root` 作用域工作区绑定与切换清理、即梦式自定义下拉组件（`JimengSelect`）、`MediaStudio` / `SettingsDialog` / `GameWorkbench` / `NovelWorkbench` / `AgentDrawer` 交互界面、`--dsw-alias-*` 主题、`ctx.locale` 与 `tool.call.toolview`。
- `mycreator-creation-modes`：四大创作模式（图片、视频、游戏、小说）能力边界、三上游借鉴映射与缺陷剔除、Bundled Skills 四件套、游戏双模板/沙箱遥测/HTML&ZIP 导出，以及小说四分组/阅读排版/作用域化大纲守卫。
- `mycreator-agent-tools`：面向模型的 Host 工具面（`defineTool`、`mycreator_open`/`close`/`models`/`image`/`video`/`task`/`project`）、MiniMax 与 OpenAI 兼容渠道驱动、幂等提交、`exec.signal` 取消、`confirmSpending` 审批门禁、纯函数展示与配置/密钥安全边界。
- `mycreator-dsh-bundle`：`MyCreatorPlugin` 双端 Bundle 包装、`window.__ModuleLoader__.load` + 纯度门禁、`engines.dsh`、`$DSH_HOME` 状态隔离、Host↔Client 路由与回环探针安全、交付校验门禁及 CLI/桌面安装边界。

### Modified Capabilities

- （无）

## Impact

- 交付产物收敛至 `MyCreatorPlugin/`（包名 `dsh-mycreator-plugin`），已通过 `tsc`、bundle 纯度门禁、Host/Client 契约单测及本地 `dsh` CLI 实机验证。
- 许可证：三上游均为 MIT，本插件采用 MIT（`MyCreatorPlugin/LICENSE`）并在 `MyCreatorPlugin/NOTICE` 完整保留三上游版权与许可声明。
