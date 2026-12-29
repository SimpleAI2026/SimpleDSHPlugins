# Proposal

## 原始需求（用户原文）

> 在 libs 中引入 mermaid 美化后的插件能力？搜索 github 上是否开源项目，可以自己调整样式等开源项目

> 先调研然后写 openspec

## 用户决定（2026-12-28）

> 采用推荐线路：在 libs/diagram/ 自己写轻量的主题、SVG 样式处理和调整界面，借鉴 beautiful-mermaid 的配色方式和 modern_mermaid 的主题配置，先不更新其他 WechatArticlePlugin

据此确定：采用推荐路线，在 `libs/diagram/` 自写轻量主题、SVG 样式处理和调整界面；借鉴 beautiful-mermaid 的配色方式和 modern_mermaid 的主题配置；保持 `libs/` 只能依赖 react、react-dom。本期不接入、不修改 WechatArticlePlugin、KnowledgeNotesPlugin 或其他任何插件。

这条回复只确定了路线和范围，不表示用户已经批准开始实现。用户明确批准实施前，仍不写实现源码。

## Why

WechatArticlePlugin 目前用 Mermaid 默认外观渲染图表，用户不能调整配色、字体或布局，其他插件也没有可复用的图表界面。调研（见 [research.md](./research.md)）表明，可以在不改变 `libs/` 依赖规则的前提下，基于官方 Mermaid 的配置接口提供统一、可自定义的美化能力。

## What Changes

本期范围仅限公共库：

- 在根目录 `libs/diagram/` 新增公共 Mermaid 美化源码：内置主题预设、样式参数校验、生成 Mermaid 配置的纯函数、SVG 样式内联与圆角处理、受控的样式调整面板和图表预览组件。
- 配色借鉴 beautiful-mermaid：以背景色和前景色为基础，派生节点、边框、文字、连线和分组颜色，并允许单独覆盖。配置借鉴 modern_mermaid：输出官方 Mermaid 的 `theme: 'base'`、`themeVariables` 及受限的样式配置。
- 公共图表界面的 CSS 按 `libs/README.md` 的现有规则，放在 `libs/ui/diagram.css`，并从 `libs/ui/styles.ts` 单独导出；同时在 `libs/README.md` 登记新增模块。
- 保持 `libs/README.md` 的依赖规则不变。`libs/` 只定义结构化的渲染回调接口，由将来的使用方插件注入实际渲染器。
- 不新增 DSH API。本期不接入任何插件，因此现有插件的界面和产物保持不变。

## Non-Goals（明确不做）

- 本期不接入、不修改 WechatArticlePlugin、KnowledgeNotesPlugin、Star500Plugin、MyCreatorPlugin、MulticaPlugin，包括其源码、测试、文档、构建产物和版本号。
- 不把 mermaid、beautiful-mermaid、pele、elkjs 或其他 npm 包直接引入 `libs/`，不修改 `libs/` 依赖规则，不引入 ELK 布局。
- 不在 Host 启用 Mermaid，不新增智能体工具，不使用 CDN、外部字体或在线渲染服务。
- 不提供任意 CSS 编辑器、单节点可视化编辑或 AI 生成图表。
- 不修改用户的 Markdown 源码。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 和 `thirdparty/`。

## 后续阶段

后续可接入 WechatArticlePlugin，再考虑 KnowledgeNotesPlugin 等其他插件。原先计划的文章插件接入设计、行为和任务保留在 [future-wechat-article-integration.md](./future-wechat-article-integration.md)，不属于本期交付和验收范围。任何插件接入前，都需要用户另行决定，并另行编写或修订 OpenSpec。

## Capabilities

### New Capabilities

- `shared-mermaid-theming`：插件共用的 Mermaid 主题、样式调整、注入式渲染和自包含 SVG 输出。

### Modified Capabilities

无。`openspec/specs/` 当前为空。

## Impact

- 提案阶段只修改 `openspec/changes/add-shared-mermaid-theming/`。
- 批准实施后：新增 `libs/diagram/` 和 `libs/ui/diagram.css`，在 `libs/ui/styles.ts` 增加独立导出，更新 `libs/README.md`。
- 依赖：不新增 npm 依赖。
- 版本：本期不修改插件。只读检查应确认现有插件产物不变，因此不升级任何插件版本。若检查发现产物变化，停止并修正公共库，不得借此修改插件。
- 依赖前置：`libs/` 由尚未提交的 `fix-and-polish-notes-article-plugins` 创建，实施时须基于当时的工作区，保留已有未提交改动。

## 决定状态

1. 路线：**已决定**。`libs/` 放自写的主题、SVG 处理和界面，将来的使用方插件提供官方 Mermaid 渲染。
2. 本期接入范围：**已决定**。本期不接入任何插件；WechatArticlePlugin 和其他插件的接入留到后续阶段，接入前由用户另行决定。
3. 文章面板是否默认启用美化主题：**未决定**，留到后续接入 WechatArticlePlugin 时再定。
4. 文章插件的图表样式是否随草稿保存：**未决定**，留到后续接入 WechatArticlePlugin 时再定。

