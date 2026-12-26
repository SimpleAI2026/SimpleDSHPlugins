# Proposal

## 原始需求（用户原文）

> 增加其他几个事项：做一个类似 obsidian 的DeepSeek 插件，管理整体的知识库和笔记的能力，做一个类似写公众号文章，md 转换为公众号文章，mermaid 等都支持的能力，先调研开源市场 github，star 超过 1000 的类似的项目，写连个详细的 openspec + 调研的信息信息和原始需求也放到 openspec 中

「写连个」按「写两个」理解。本变更对应第二个事项：做一个类似写公众号文章的能力，把 Markdown 转换为公众号文章，并支持 mermaid 等。第一个事项单独放在 `openspec/changes/add-knowledge-base-notes-plugin/`。

## Why

写公众号文章时，直接把 Markdown 粘贴进公众号编辑器会丢失样式，Mermaid 等图表也无法直接显示，用户通常要借助第三方排版工具再复制。DSH 会话可以帮用户写稿，但目前仓库内的插件没有把 Markdown 转成公众号可用格式的能力。调研（见 `research.md`）显示，GitHub 上 Stars > 1000 的公众号 Markdown 排版项目（doocs/md、mdnice、WeMD、raphael-publish、gzh-design-skill 等）普遍采用样式内联、主题、一键复制、图片处理和微信兼容修复；doocs/md 与 WeMD 明确支持 Mermaid。这些做法可以作为 DSH 插件的参照。

本变更只交付 **调研 + 可供审批的 OpenSpec**。按仓库 `AGENTS.md` 第 2.5 条，用户批准前不写插件业务实现源码、不安装依赖、不提交、不推送。

## What Changes

- 新增调研文档 `research.md`（位于本变更目录）：收录 58 个 GitHub Stars > 1000 的相关仓库，包括公众号排版工具、Markdown 编辑器、Mermaid 及支持 Mermaid 的编辑/渲染项目、Markdown 转换基础库，记录 Stars、Description、Topics、与本需求的关系、可借鉴点，并列出排除项及理由。Stars 读取时间为 2026-12-25 12:20:00 至 12:21:42（北京时间）。
- 规划一个新的根目录插件 `WechatArticlePlugin/`（包名 `dsh-wechat-article-plugin`），交付 Host + Web Client 双端 Bundle：
  - **Markdown 转公众号 HTML**：解析 Markdown（标题、段落、列表、引用、代码块、表格、图片、链接、分割线等），输出样式全部内联的 HTML，适配公众号编辑器。
  - **复用开源内容内核**：Host/Client 的 Markdown、主题、代码高亮和 MathJax 公式采用 `@wenyan-md/core` 3.0.14（Apache-2.0，Wenyan 项目官方内核）主入口，不重写通用解析/排版算法；不使用上游的发布、微信凭据和 HTTP 接口，也不导入带全局配置副作用的 `./wrapper`。
  - **主题**：复用 Wenyan Core 及已核对许可证的公开主题内容，首期暴露至少 3 套；支持调整主色、字号等基础参数。主题变量与参数内联由本插件适配（不直接信任上游有缺陷的修改 API）；首期不做自定义 CSS 和 PlantUML。
  - **图表与扩展语法**：文章面板使用 Wenyan Core 的浏览器 Mermaid 渲染器和逐块隔离适配器；数学公式与代码高亮也在首期。Host 只做不含 Mermaid 的转换并显式标记图表待面板渲染，保留源码；不得为了补齐图表而导入上游 `./wrapper`、伪造 SVG 或宣称已渲染。
  - **预览**：按手机宽度预览公众号效果，修改 Markdown 或主题后刷新预览。
  - **复制与导出**：复制带格式的富文本到剪贴板，并支持导出 HTML 文件。文本排版以粘贴到公众号为目标；含本地图片/图表的整篇“一键粘贴”只在真实公众号验收合格后启用，否则保留逐张复制 PNG 和手动上传的降级路径。
  - **图片**：只读取用户授权的本地范围；网络图片提示公众号可能无法显示，Host 转换器不抓取网络图片；导出可以自包含本地图片。
  - **智能体工具面**：注册转换、主题和检查工具。转换工具只负责写 HTML 输出，检查与主题列表只读；工具只读取会话目录或为模型单独配置的输入目录，输出只能写到允许目录且从不覆盖已有文件；每次写盘都经 DSH 单次审批，取消不留半成品。面板中用户临时选择的目录不会自动变成模型可读的目录。
- 文章来源：支持直接输入 Markdown、打开本地 `.md` 文件；与知识库笔记插件的联动（从笔记转为公众号文章）列为可选后续。

## Non-Goals（明确不做）

- 首期不自动发布或保存到公众号草稿箱，不保存公众号 AppID/Secret；如需该能力，另开变更并确认凭据处理方式。
- 首期不把 Wenyan Core 的发布、凭据获取或 HTTP 客户端模块暴露给插件用户；不把任意 raw HTML 原样透传，所有输出经过允许列表消毒。
- 不依赖第三方付费排版服务。
- 不复制 md2wechat 等 source-available 项目的源码或主题。
- 不做选题、自动写作、配图生成、多平台分发等完整运营流程。
- 不做公众号文章下载或转 Markdown。
- 不做可执行脚本、外部字体/样式表、自定义 CSS 主题和 PlantUML。
- 本阶段不创建 `WechatArticlePlugin/` 目录或任何插件源码，不创建 `plan/`，不归档。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有内容、Star500Plugin、已有 docs 表格和已有 OpenSpec 变更。

## Capabilities

### New Capabilities

- `wechat-article-conversion`：Markdown 转公众号兼容 HTML，包括样式内联、列表/表格兼容、链接处理、front matter。
- `wechat-article-themes`：内置主题、主题参数调整与预览。
- `wechat-article-diagrams`：Mermaid 等图表和数学公式、代码高亮的渲染与嵌入。
- `wechat-article-dsh-plugin`：DSH Bundle 形态、文章面板、复制与导出、图片处理、智能体工具面、配置与生命周期。

### Modified Capabilities

- （无；不改动已有能力。）

## Impact

- 本次规划修改仅位于 `openspec/changes/add-wechat-article-markdown-plugin/`。
- 批准后实施时才会新增 `WechatArticlePlugin/`，包括 `package.json`、`cordis.patch.yml`、Host/Client 源码、构建产物、测试与 README；届时按 `AGENTS.md` 4.1 处理版本与依赖。
- 直接依赖计划为 `@wenyan-md/core@3.0.14`、`jsdom`、`DOMPurify`、`css-tree`，由 core 带来的 `marked`、`highlight.js`、`mathjax-full`、`mermaid` 等一并锁定；实施前核对发布包名/`exports`、许可证、体积、按需加载和真实 DSH 兼容性，不复制 GPL/AGPL/source-available 项目的源码或来源不明的主题。`./wrapper` 仅作对照、不进入加载路径，因此也不需要它的发布专用 peer 依赖。
- DSH 能力以本机 0.3.0-rc.5 实测和现有 0.3.x 插件为准：Bundle（`dsh.bundle.patch`、`dsh.client`）、`ctx.tools.register(defineTool(...))`、`tools/pre-execute` 的原生单次审批、Client `main` / `sidebar.panellist` slot、`connection.fetch.register` 精确 Fetch 路由、`ctx.storageDomain` 本地状态、Client 的 `ctx.uiWorkspace.pickDirectory()`、Host 的 `ctx.fs` 原子写入与版本守卫。细节见 `design.md`，审查结论见 `review.md`。
