# Proposal

## 原始需求（用户原文）

> 增加其他几个事项：做一个类似 obsidian 的DeepSeek 插件，管理整体的知识库和笔记的能力，做一个类似写公众号文章，md 转换为公众号文章，mermaid 等都支持的能力，先调研开源市场 github，star 超过 1000 的类似的项目，写连个详细的 openspec + 调研的信息信息和原始需求也放到 openspec 中

「写连个」按「写两个」理解。本变更对应第一个事项：做一个类似 Obsidian 的 DeepSeek Harness（DSH）插件，具备管理整体知识库和笔记的能力。第二个事项单独放在 `openspec/changes/add-wechat-article-markdown-plugin/`。

## Why

DSH 会话可以读写文件，但用户目前没有一个在 DSH 内集中管理知识库和笔记的界面：浏览目录、编辑 Markdown、沿双链跳转、查看反向链接、全文检索，以及让当前会话中的智能体基于整个知识库查找和整理笔记。调研（见 `research.md`）显示，GitHub 上 Stars > 1000 的类似 Obsidian 的开源项目很多，思源笔记、Logseq、Trilium、Foam、Dendron、MiaoYan 等都以本地 Markdown / 纯文本为核心，并普遍提供双链、反向链接、层级目录和搜索；这些能力可以作为 DSH 插件的参照。

本变更只交付 **调研 + 可供审批的 OpenSpec**。按仓库 `AGENTS.md` 第 2.5 条，用户批准前不写插件业务实现源码、不安装依赖、不提交、不推送。

## What Changes

- 新增调研文档 `research.md`（位于本变更目录）：收录 62 个 GitHub Stars > 1000 的知识库/笔记类仓库，记录 Stars、Description、Topics、与本需求的关系、可借鉴点，并列出排除项及理由。Stars 读取时间为 2026-12-25 12:20:00 至 12:21:42（北京时间）。
- 规划一个新的根目录插件 `KnowledgeNotesPlugin/`（包名 `dsh-knowledge-notes-plugin`），交付 Host + Web Client 双端 Bundle：
  - **知识库**：用户指定一个或多个本地文件夹作为知识库；笔记就是其中的 Markdown 文件，插件不引入私有数据库格式作为权威数据。
  - **笔记管理**：目录树浏览、新建、重命名、移动、删除（移入知识库内的 `.foam/trash/` 隐藏回收目录，不自动清空，可恢复）、Markdown 编辑与预览、带版本校验的自动保存。
  - **双链**：识别 `[[笔记名]]`、`[[笔记名|别名]]` 和 `[[笔记名#标题]]`，点击跳转；显示当前笔记的反向链接和未创建的链接。
  - **组织与检索**：标签（正文 `#标签` 与 YAML front matter `tags`）、全文搜索、按标题快速打开。
  - **整体视图**：知识库统计（笔记数、链接数、标签数）、孤立笔记、失效链接，作为「管理整体知识库」的入口；关系图谱列为后续阶段。
  - **智能体工具面**：向 DSH 会话注册笔记工具（搜索、读取、列出、创建、追加/更新、查看反向链接）。工具只接受用户已登记的知识库和相对路径；写入工具在每次调用前经 DSH 的用户审批，并以读取时得到的文件版本为前置条件，防止覆盖外部修改。
- 数据兼容：尽量兼容 Obsidian 库的常见写法（`[[双链]]`、`#标签`、front matter、附件相对路径），可以直接打开已有 Obsidian 库；不承诺支持 Obsidian 插件语法（如 Dataview 查询）。
- **核心复用**：Host 侧复用 MIT 开源的 `foam-core` 作为 Markdown 资源、链接图、标签和重命名规划内核；正文全文搜索复用 `minisearch`。本插件实现 DSH bundle、路径/权限/版本边界、UI 和策略适配，不重写通用 Markdown 解析/图内核。

## Non-Goals（明确不做）

- 不复制或内嵌 Obsidian、思源、Logseq 等上游应用，不把它们的源码 vendor 进插件；只借鉴交互和数据模型。
- 首期不做多端同步、云端账号、多人协作、端到端加密。
- 首期不做 Obsidian 插件系统兼容、Canvas 白板、数据库视图（Bases）、PDF 标注。
- 首期不做系统回收站、自定义编辑器 WYSIWYG、关系图、日记、模板，也不和已有 DSH 笔记插件的数据库兼容。
- 不做向量检索 / RAG 问答作为首期能力；全文搜索优先。
- 不自动修改用户知识库以外的文件。
- 本阶段不创建 `KnowledgeNotesPlugin/` 目录或任何插件源码，不创建 `plan/`，不归档。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有内容、Star500Plugin、已有 docs 表格和已有 OpenSpec 变更。

## Capabilities

### New Capabilities

- `knowledge-base-management`：知识库的选择、切换、目录树、整体统计与一致性检查（孤立笔记、失效链接）。
- `markdown-notes-editing`：笔记的新建、编辑、预览、保存、重命名、移动、删除与外部修改处理。
- `note-links-and-search`：双链解析与跳转、反向链接、标签、全文搜索与快速打开。
- `knowledge-notes-dsh-plugin`：DSH Bundle 形态、工作台入口、智能体工具面、路径安全、配置与生命周期。

### Modified Capabilities

- （无；不改动已有能力。）

## Impact

- 本次规划修改仅位于 `openspec/changes/add-knowledge-base-notes-plugin/`。
- 批准后实施时才会新增 `KnowledgeNotesPlugin/`，包括 `package.json`、`cordis.patch.yml`、Host/Client 源码、构建产物、测试与 README；届时按 `AGENTS.md` 4.1 处理版本与依赖，不影响 MyCreatorPlugin、Star500Plugin、MulticaPlugin。
- DSH 能力以本机 DSH 0.3.0-rc.5 的实测和现有 0.3.x 插件为准：Bundle（`dsh.bundle.patch`、`dsh.client`）、`ctx.tools.register(defineTool(...))` 与 `tools/pre-execute` 的原生审批、Client `main` / `sidebar.panellist` slot、`connection.fetch.register` 的精确 Fetch 路由、`ctx.fs` 的路径/版本/原子写、`ctx.storageDomain` 的本地持久化、`ctx.directoryPicker` 的目录选择和 `ctx.approval` 背后的 DSH 审批管线。更细的边界与取舍见 `design.md`，审查结论见 `review.md`。
