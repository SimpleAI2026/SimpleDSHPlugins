# Proposal

## 原始需求（用户原文）

> 其中 KnowledgeNotesPlugin 使用了知识图片，不需要重新实现，调研各个相关的 github 项目，知识图谱 ts 的控件有哪些，放到 libs 中，然后我来引入

## 用户决定（2026-12-29）

> 用 force-graph 在 libs/graph/ 新增适配层（使用方传入引擎）

据此确定：在 `libs/graph/` 新增基于 `force-graph` 的可选适配层；`force-graph` 由使用方插件自行安装，并在使用时传入适配层；保持 `libs/` 只能依赖 react、react-dom。本期不接入、不修改 KnowledgeNotesPlugin 或其他任何插件，插件接入由用户之后自己完成。

这条回复只确定了路线，不表示用户已经批准开始实现。**用户明确批准本 OpenSpec 之前，不写 `libs/graph/` 源码、样式或插件代码。**

## Why

`KnowledgeNotesPlugin` 已经通过 `libs/graph/` 提供知识图谱：`GraphView.tsx` 是自研的 Canvas 2D 力导图（`layout.ts` 用 Barnes-Hut 四叉树计算斥力），没有第三方依赖，已用于全库图谱和当前笔记的局部图谱。按用户要求，这部分不重新实现。

用户希望在 `libs/` 中另外放入成熟的开源 TypeScript 知识图谱控件，之后由用户自己引入到插件。调研（见 [research.md](./research.md)）表明，`force-graph`（MIT，Canvas 2D）是 Obsidian 式知识图谱最常用的选择：Foam、Trilium、SilverBullet 都在使用。但它是第三方 npm 包，不能直接成为 `libs/` 的依赖。因此采用与 `libs/diagram/` 相同的依赖注入方式：`libs/graph/` 只写适配层和最小的结构化类型，引擎由使用方传入。

## What Changes

本期范围仅限 `libs/graph/` 和 `libs/README.md` 的登记：

- 新增 `libs/graph/force-graph-types.ts`：`force-graph` 的最小结构化类型 `ForceGraphFactory`、`ForceGraphInstance` 及数据对象类型。`libs/graph/` 内不出现 `import ... from 'force-graph'`，未安装 `force-graph` 时也能通过类型检查。
- 新增 `libs/graph/force-graph-data.ts`：把现有 `GraphViewNode` / `GraphViewEdge` 数据克隆为交给 `force-graph` 的数据，过滤无效边，并在增量更新时按节点 id 保留位置和固定状态。
- 新增 `libs/graph/ForceGraphView.tsx`：可选的图谱组件。属性与现有 `GraphView` 兼容，另加 `createForceGraph` 传入引擎，以及方向箭头、拖动后固定、标签显示方式等可选增强。
- 新增 `libs/graph/index.ts`：统一导出 `GraphView`、`layout.ts`、`graphCss` 和新增的适配层。现有按文件路径的导入方式保持可用。
- 新增 `libs/graph/force-graph.css`，并从 `libs/graph/styles.ts` 新增独立导出 `forceGraphCss(scope)`。所有规则位于 `:where([data-dshx="__SCOPE__"])` 内。现有 `graph.css` 和 `graphCss(scope)` 的输出不变。
- 新增 `libs/graph/README.md` 使用手册，说明如何安装并传入 `force-graph`、属性说明、与 `GraphView` 的差异和参考项目；在 `libs/README.md` 登记新增内容。

## Non-Goals（明确不做）

- 不删除、不替换、不改变现有 `GraphView.tsx`、`layout.ts`、`graph.css` 的行为和 `graphCss(scope)` 的输出。
- 不修改 KnowledgeNotesPlugin、WechatArticlePlugin、Star500Plugin、MyCreatorPlugin、MulticaPlugin，包括其源码、测试、文档、构建产物、依赖和版本号。插件接入由用户之后自己完成。
- 不把 `force-graph`、`react-force-graph` 或其他图谱库加入 `libs/` 的依赖，不复制第三方源码，不 vendor 第三方运行时。`libs/` 仍只依赖 react、react-dom。
- 不引入 3D 图谱（`3d-force-graph`）、WebGL 渲染、DAG 布局或图谱编辑功能。
- 不新增 DSH API、Host 路由或智能体工具。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 和 `thirdparty/`。

## 与 add-notes-knowledge-graph 的关系

`add-notes-knowledge-graph` 新增了 `libs/graph/`，并约定「不引入图谱或编辑器类第三方依赖」。本变更与之兼容：

- 现有 `GraphView` 继续作为零依赖的默认图谱组件，`KnowledgeNotesPlugin` 继续使用它，行为不变。
- `ForceGraphView` 是可选的适配层。只有使用方插件自己安装 `force-graph` 并传入时才会用到该引擎；`libs/` 本身仍不依赖任何图谱库。
- 未引入适配层的插件不会打包适配层代码或 `force-graph`。

## Capabilities

### New Capabilities

- `libs-force-graph-adapter`：`libs/graph/` 中由使用方传入 `force-graph` 引擎的可选知识图谱组件。

### Modified Capabilities

无。`openspec/specs/` 当前为空。

## Impact

- 提案阶段只新增 `openspec/changes/add-libs-force-graph-adapter/`。
- 批准实施后：在 `libs/graph/` 新增 `force-graph-types.ts`、`force-graph-data.ts`、`ForceGraphView.tsx`、`index.ts`、`force-graph.css`、`README.md`，在 `libs/graph/styles.ts` 增加独立导出 `forceGraphCss(scope)`，更新 `libs/README.md`。
- 依赖：`libs/` 不新增 npm 依赖。将来接入的插件需要自行安装 `force-graph`（MIT），并保留其许可证声明。
- 现有插件产物：本期不重建、不写入任何插件产物。
